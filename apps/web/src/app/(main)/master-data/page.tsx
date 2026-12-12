"use client";
import { useState, useMemo } from "react";
import {
  Building2, Users, Factory, Store, Plus, Edit2, Trash2, Search,
  Phone, Mail, MapPin, DollarSign, Award, AlertCircle, X, FileText, TrendingUp,
  Truck, Package, ChevronRight, FileSpreadsheet, PhoneCall, CheckCircle2, Clock,
} from "lucide-react";
import { DanhMucDuLieuTabs } from "@/components/danh-muc-tabs";
import { NCC_FULL, KH_SI_FULL, XUONG_GIA_CONG, MASTER_DATA_SUMMARY } from "@/lib/master-data-full";
import { ReferenceCatalogsPanel, type CatalogKey } from "./components/ReferenceCatalogsPanel";
import { Layers } from "lucide-react";

type Tab = "ncc" | "kh" | "xuong" | "danh-muc-chuan";

export default function MasterDataPage() {
  const [tab, setTab] = useState<Tab>("danh-muc-chuan");
  const [catalogKey, setCatalogKey] = useState<CatalogKey>("loaiSanPham");
  const [search, setSearch] = useState("");
  const [filterLoai, setFilterLoai] = useState("");

  const fmtVND = (n: number) => n === 0 ? "0" : (n / 1_000_000).toFixed(1) + " tr";
  const fmtFull = (n: number) => n.toLocaleString("vi-VN") + " đ";

  // Filter
  const filteredNCC = useMemo(() => {
    return NCC_FULL.filter((n) => {
      if (search && !(`${n.maNCC} ${n.tenNCC} ${n.nguoiLH}`.toLowerCase().includes(search.toLowerCase()))) return false;
      if (filterLoai && n.loai !== filterLoai) return false;
      return true;
    });
  }, [search, filterLoai]);

  const filteredKH = useMemo(() => {
    return KH_SI_FULL.filter((k) => {
      if (search && !(`${k.maKH} ${k.tenKH} ${k.nguoiLH}`.toLowerCase().includes(search.toLowerCase()))) return false;
      if (filterLoai && k.loai !== filterLoai) return false;
      return true;
    });
  }, [search, filterLoai]);

  const filteredXuong = useMemo(() => {
    return XUONG_GIA_CONG.filter((x) => {
      if (search && !(`${x.maXuong} ${x.tenXuong} ${x.nguoiLH}`.toLowerCase().includes(search.toLowerCase()))) return false;
      if (filterLoai && x.loai !== filterLoai) return false;
      return true;
    });
  }, [search, filterLoai]);

  const loaiNCCSet = Array.from(new Set(NCC_FULL.map((n) => n.loai)));
  const loaiKHSet = Array.from(new Set(KH_SI_FULL.map((k) => k.loai)));
  const loaiXuongSet = Array.from(new Set(XUONG_GIA_CONG.map((x) => x.loai)));

  return (
    <div className="space-y-5 animate-fade-in pb-12 w-full max-w-full overflow-x-hidden">
      {/* Tab navigation chuyển nhanh giữa các trang Danh Mục Dữ Liệu */}
      <DanhMucDuLieuTabs />

      {/* ========================================================================= */}
      {/* 1. HERO HEADER BANNER ĐẲNG CẤP (THẺ XANH CHUẨN NHÂN SỰ)                    */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
        <div className="relative z-10 flex flex-col gap-6">
          {/* Top row: Tiêu đề */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-white backdrop-blur-md border border-white/20">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                Quản Trị Nguồn Dữ Liệu · Dữ Liệu Nguồn Cốt Lõi MIMIN OS
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
                <Building2 className="w-7 h-7 text-teal-200" />
                Master Data - Nhà Cung Cấp, Khách Hàng & Xưởng
              </h1>
              <p className="text-xs md:text-sm text-teal-100 max-w-2xl leading-relaxed">
                Tổng hợp {MASTER_DATA_SUMMARY.tongNCC} NCC · {MASTER_DATA_SUMMARY.tongKHSi} KH sỉ · {MASTER_DATA_SUMMARY.tongXuong} xưởng nội bộ · {MASTER_DATA_SUMMARY.tongDoiTac} đối tác gia công outside.
              </p>
            </div>
          </div>

          {/* Bottom row: 5 Stat Cards kính mờ đồng nhất giao diện */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4 pt-1">
            {/* Card 1: NCC */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Building2 className="w-4 h-4" /> Nhà cung cấp
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">
                  Vật tư
                </span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">
                {MASTER_DATA_SUMMARY.tongNCC} <span className="text-sm font-semibold text-teal-200">NCC</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Vải & phụ liệu
              </div>
            </div>

            {/* Card 2: Khách hàng sỉ */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-300" /> Khách hàng sỉ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-medium border border-emerald-300/30">
                  Đại lý
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-200 mt-2 tabular-nums">
                {MASTER_DATA_SUMMARY.tongKHSi} <span className="text-sm font-semibold text-teal-200">đối tác</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Đại lý & chuỗi shop
              </div>
            </div>

            {/* Card 3: Xưởng sản xuất */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Factory className="w-4 h-4 text-amber-300" /> Xưởng sản xuất
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-medium border border-amber-300/30">
                  Nội bộ
                </span>
              </div>
              <div className="text-2xl font-black text-amber-200 mt-2 tabular-nums">
                {MASTER_DATA_SUMMARY.tongXuong} <span className="text-sm font-semibold text-teal-200">xưởng</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Xưởng may & tổ sản xuất
              </div>
            </div>

            {/* Card 4: Đối tác gia công */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-cyan-300" /> Đối tác gia công
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">
                  Outside
                </span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">
                {MASTER_DATA_SUMMARY.tongDoiTac} <span className="text-sm font-semibold text-teal-200">đối tác</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Vệ tinh liên kết
              </div>
            </div>

            {/* Card 5: Nhân sự */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-purple-300" /> Tài khoản nhân sự
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-400/20 text-purple-200 font-medium border border-purple-300/30">
                  Nhân sự
                </span>
              </div>
              <div className="text-2xl font-black text-purple-200 mt-2 tabular-nums">
                {MASTER_DATA_SUMMARY.tongUser} <span className="text-sm font-semibold text-teal-200">người</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Nhân sự phân xưởng & VP
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Financial Health Ribbon */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-amber-200/70 bg-gradient-to-r from-amber-50 to-orange-50/40 dark:from-amber-950/20 dark:to-orange-950/10 dark:border-amber-900/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">Tổng công nợ Khách Hàng</span>
            <DollarSign className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1 text-xl font-black text-amber-700 dark:text-amber-300">{fmtVND(MASTER_DATA_SUMMARY.tongCongNoKH)}</div>
          <div className="text-[11px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">Tiền hàng khách cần thanh toán</div>
        </div>

        <div className="rounded-2xl border border-rose-200/70 bg-gradient-to-r from-rose-50 to-red-50/40 dark:from-rose-950/20 dark:to-red-950/10 dark:border-rose-900/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">Tổng công nợ Nhà Cung Cấp</span>
            <DollarSign className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-1 text-xl font-black text-rose-700 dark:text-rose-300">{fmtVND(MASTER_DATA_SUMMARY.tongCongNoNCC)}</div>
          <div className="text-[11px] text-rose-600/80 dark:text-rose-400/80 mt-0.5">Tiền nguyên phụ liệu còn nợ NCC</div>
        </div>

        <div className="rounded-2xl border border-emerald-200/70 bg-gradient-to-r from-emerald-50 to-teal-50/40 dark:from-emerald-950/20 dark:to-teal-950/10 dark:border-emerald-900/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Doanh số khách hàng / năm</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">{(MASTER_DATA_SUMMARY.tongDoanhSoKH / 1_000_000_000).toFixed(1)} tỷ VNĐ</div>
          <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">Tổng giá trị đơn hàng thực hiện</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { id: "danh-muc-chuan" as Tab, label: "4 Bảng Tham Chiếu", sub: "Loại SP · Loại NCC · Phụ liệu · Gia công", count: 4, icon: Layers, color: "text-emerald-600", activeBg: "bg-emerald-700 text-white" },
          { id: "ncc" as Tab, label: "Nhà Cung Cấp", sub: "Vải chính, bo cổ, phụ liệu", count: MASTER_DATA_SUMMARY.tongNCC, icon: Building2, color: "text-blue-600", activeBg: "bg-teal-700 text-white" },
          { id: "kh" as Tab, label: "Khách Hàng Sỉ", sub: "Đại lý, chuỗi thời trang", count: MASTER_DATA_SUMMARY.tongKHSi, icon: Users, color: "text-emerald-600", activeBg: "bg-teal-700 text-white" },
          { id: "xuong" as Tab, label: "Xưởng Sản Xuất", sub: "Xưởng may & liên kết", count: MASTER_DATA_SUMMARY.tongXuong, icon: Factory, color: "text-amber-600", activeBg: "bg-teal-700 text-white" },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setFilterLoai(""); }}
              className={`p-4 rounded-2xl text-left transition border cursor-pointer ${
                active
                  ? `${t.activeBg} border-teal-600 shadow-md`
                  : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon className={`w-5 h-5 ${active ? "text-white" : t.color}`} />
                  <span className="font-bold text-sm">{t.label}</span>
                </div>
                <span className={`text-xl font-black ${active ? "text-white" : "text-slate-800 dark:text-white"}`}>{t.count}</span>
              </div>
              <div className={`text-xs mt-1 ${active ? "text-white/80" : "text-slate-500 dark:text-slate-400"}`}>{t.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Search + Filter */}
      {tab !== "danh-muc-chuan" && (
        <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm flex flex-col md:flex-row items-center gap-3">
          <div className="flex-1 relative w-full">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600 dark:text-teal-400" />
            <input
              type="text"
              placeholder={`Tìm theo tên, mã, người liên hệ của ${tab === "ncc" ? "NCC" : tab === "kh" ? "khách hàng" : "xưởng"}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-11 pr-10 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <select
            value={filterLoai}
            onChange={(e) => setFilterLoai(e.target.value)}
            className="px-3.5 py-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-700 dark:text-slate-300 w-full md:w-auto"
          >
            <option value="">-- Tất cả phân loại --</option>
            {tab === "ncc" && loaiNCCSet.map((l) => <option key={l} value={l}>{l}</option>)}
            {tab === "kh" && loaiKHSet.map((l) => <option key={l} value={l}>{l}</option>)}
            {tab === "xuong" && loaiXuongSet.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
      )}

      {/* Content */}
      {tab === "danh-muc-chuan" && (
        <ReferenceCatalogsPanel activeCatalog={catalogKey} onSelectCatalog={setCatalogKey} />
      )}
      {tab === "ncc" && <NCCTab data={filteredNCC} fmtVND={fmtVND} fmtFull={fmtFull} />}
      {tab === "kh" && <KHTab data={filteredKH} fmtVND={fmtVND} fmtFull={fmtFull} />}
      {tab === "xuong" && <XuongTab data={filteredXuong} fmtVND={fmtVND} fmtFull={fmtFull} />}
    </div>
  );
}

function NCCTab({ data, fmtVND, fmtFull }: any) {
  return (
    <div className="space-y-3">
      {data.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500 text-sm">
          Không tìm thấy nhà cung cấp nào phù hợp
        </div>
      ) : (
        data.map((n: any) => (
          <div key={n.id} className="rounded-xl border border-slate-200/80 border-l-4 border-l-blue-500 bg-white p-4 shadow-sm hover:shadow-md transition">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200/60">{n.maNCC}</span>
                  <h3 className="font-bold text-sm text-slate-900">{n.tenNCC}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700">{n.loai}</span>
                  {n.congNo > 50_000_000 && <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-700">⚠️ Dư nợ cao</span>}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs text-slate-600 pt-1">
                  <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{n.diaChi}</span></div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
                    <a href={`tel:${n.sdt}`} className="hover:underline font-semibold text-slate-700">{n.sdt}</a>
                  </div>
                  <div className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{n.email}</span></div>
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3 pt-1">
                  <span>👤 Người LH: <b className="text-slate-700">{n.nguoiLH}</b></span>
                  <span>MST: <b className="text-slate-700 font-mono">{n.mst || "—"}</b></span>
                  {n.donGia && <span className="text-emerald-700 font-semibold">💰 Đơn giá: {n.donGia}</span>}
                </div>
                {n.ghiChu && <div className="text-[11px] text-slate-400 italic pt-0.5">"{n.ghiChu}"</div>}
              </div>
              <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-start w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Dư nợ NCC</div>
                  <div className={`text-base font-black ${n.congNo > 0 ? "text-rose-600" : "text-emerald-600"}`}>{fmtVND(n.congNo)}</div>
                </div>
                <div className="flex gap-1.5 mt-2">
                  <button className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Edit2 className="w-3 h-3" /> Sửa
                  </button>
                  <button className="text-xs px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Trash2 className="w-3 h-3" /> Xoá
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function KHTab({ data, fmtVND, fmtFull }: any) {
  return (
    <div className="space-y-3">
      {data.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500 text-sm">
          Không tìm thấy khách hàng nào phù hợp
        </div>
      ) : (
        data.map((k: any) => (
          <div key={k.id} className="rounded-xl border border-slate-200/80 border-l-4 border-l-emerald-500 bg-white p-4 shadow-sm hover:shadow-md transition">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200/60">{k.maKH}</span>
                  <h3 className="font-bold text-sm text-slate-900">{k.tenKH}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">{k.loai}</span>
                  {k.trangThai === "VIP" && <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 flex items-center gap-0.5"><Award className="w-3 h-3" />VIP</span>}
                  {k.trangThai === "Mới" && <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-blue-100 text-blue-700">Mới</span>}
                  {k.congNoHT > k.hanMucNo && <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-700">⚠️ Vượt hạn mức</span>}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs text-slate-600 pt-1">
                  <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{k.diaChi}</span></div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                    <a href={`tel:${k.sdt}`} className="hover:underline font-semibold text-slate-700">{k.sdt}</a>
                  </div>
                  <div className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{k.email}</span></div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1 text-xs text-slate-500">
                  <div>👤 Đại diện: <b className="text-slate-700">{k.nguoiLH}</b></div>
                  <div>💳 CS: <b className="text-slate-700">{k.chinhSach}</b></div>
                  <div>📦 SP chính: <b className="text-slate-700">{k.spChinh}</b></div>
                  <div>💵 Hạn mức: <b className="text-slate-700">{fmtVND(k.hanMucNo)}</b></div>
                </div>
                {k.ghiChu && <div className="text-[11px] text-slate-400 italic pt-0.5">"{k.ghiChu}"</div>}
              </div>
              <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-start w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Công nợ hiện tại</div>
                  <div className={`text-base font-black ${k.congNoHT > 0 ? "text-rose-600" : "text-emerald-600"}`}>{fmtVND(k.congNoHT)}</div>
                  <div className="text-[11px] text-slate-400 mt-1">Doanh số năm: <b className="text-indigo-600">{fmtVND(k.doanhSoNam)}</b></div>
                </div>
                <div className="flex gap-1.5 mt-2">
                  <button className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Edit2 className="w-3 h-3" /> Sửa
                  </button>
                  <button className="text-xs px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Trash2 className="w-3 h-3" /> Xoá
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function XuongTab({ data, fmtVND, fmtFull }: any) {
  return (
    <div className="space-y-3">
      {data.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500 text-sm">
          Không tìm thấy xưởng nào phù hợp
        </div>
      ) : (
        data.map((x: any) => (
          <div key={x.id} className="rounded-xl border border-slate-200/80 border-l-4 border-l-amber-500 bg-white p-4 shadow-sm hover:shadow-md transition">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold bg-amber-50 text-amber-700 px-2 py-0.5 rounded border border-amber-200/60">{x.maXuong}</span>
                  <h3 className="font-bold text-sm text-slate-900">{x.tenXuong}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">{x.loai}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs text-slate-600 pt-1">
                  <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{x.diaChi}</span></div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                    <a href={`tel:${x.sdt}`} className="hover:underline font-semibold text-slate-700">{x.sdt}</a>
                  </div>
                  <div className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> <span className="line-clamp-1">{x.email}</span></div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 pt-1 text-xs text-slate-500">
                  <div>👤 Quản lý xưởng: <b className="text-slate-700">{x.nguoiLH}</b></div>
                  <div>⚙️ Công suất: <b className="text-slate-700">{x.congSuat}</b></div>
                  <div>💰 Đơn giá TB: <b className="text-emerald-700 font-bold">{x.donGiaTB.toLocaleString("vi-VN")} {x.donVi}</b></div>
                </div>
                {x.ghiChu && <div className="text-[11px] text-slate-400 italic pt-0.5">"{x.ghiChu}"</div>}
              </div>
              <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-start w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${x.trangThai === "Đang hợp tác" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                  <CheckCircle2 className="w-3 h-3" /> {x.trangThai}
                </span>
                <div className="flex gap-1.5 mt-2">
                  <button className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Edit2 className="w-3 h-3" /> Sửa
                  </button>
                  <button className="text-xs px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg font-medium transition flex items-center gap-1">
                    <Trash2 className="w-3 h-3" /> Xoá
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
