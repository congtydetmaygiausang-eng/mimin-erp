// Trang quản lý 35 đối tác gia công thật (từ CSV chị Giàu 2026-07-28)
// 7 in/thêu/dập + 4 may quần + 14 may áo tròn + 10 may áo trụ

"use client";

import Link from "next/link";
import { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Users, Search, Phone, MapPin, Building2, CreditCard, FileText,
  CheckCircle2, XCircle, Briefcase, Scissors, Shirt,
  Hash, Banknote, Shield, AlertTriangle, X, Plus, Edit2, Trash2, Star,
  Layers, Wallet, Eye, Printer, Download, ExternalLink, Clock, PackageCheck,
  Calendar, Copy, Check, Factory
} from "lucide-react";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong, type LoaiDoiTac } from "@/lib/doi-tac-gia-cong";
import { buildDoiTacA4PrintHtml } from "@/lib/doi-tac-a4-print";
import { getActiveLoaiGiaCongOptions } from "@/lib/data/reference-master-store";
import { formatVNDShort } from "@/lib/data/real-data";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import {
  buildPartnerCuttingLotsMap,
  collectPartnerLotMonthOptions,
  filterPartnerLotsByMonth,
  formatMonthLabelVi,
  summarizePartnerLots,
  type PartnerCuttingLot,
} from "@/lib/doi-tac-lots-utils";
import { usePermission } from "@/components/PermissionGuard";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import { EntityCard, EntityCardGrid } from "@/components/EntityCard";
import { DanhMucDuLieuTabs } from "@/components/danh-muc-tabs";
import { toast } from "sonner";
import {
  filterOutsourceDirectory,
  matchesPartnerCategory,
  mergeOutsourcePartners,
  normalizeSearchText,
  type PartnerFilterCategory,
} from "@/lib/assignee-search";

import { useDoiTac } from "@/lib/data/doi-tac-store";

const LOAI_TABS: { key: PartnerFilterCategory; label: string; icon: any; color: string }[] = [
  { key: "ALL", label: "Tất cả", icon: Users, color: "bg-slate-500" },
  { key: "GC-IN", label: "In / Thêu / Dập", icon: Scissors, color: "bg-violet-500" },
  { key: "GC-QUAN", label: "May quần", icon: Shirt, color: "bg-blue-500" },
  { key: "GC-TRON", label: "May áo tròn", icon: Shirt, color: "bg-emerald-500" },
  { key: "GC-TRU", label: "May áo trụ", icon: Shirt, color: "bg-amber-500" },
];

function getSpecialtyTone(dt: DoiTacGiaCong) {
  if (dt.ma.startsWith("GC-IN-")) {
    return {
      badge: "bg-violet-50 text-violet-700 border-violet-200",
      avatar: "bg-violet-100 text-violet-700 border-violet-200",
      code: "text-violet-700 bg-violet-50 border-violet-200",
    };
  }
  if (dt.ma.startsWith("GC-QUAN-")) {
    return {
      badge: "bg-blue-50 text-blue-700 border-blue-200",
      avatar: "bg-blue-100 text-blue-700 border-blue-200",
      code: "text-blue-700 bg-blue-50 border-blue-200",
    };
  }
  if (dt.ma.startsWith("GC-TRON-")) {
    return {
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
      avatar: "bg-emerald-100 text-emerald-700 border-emerald-200",
      code: "text-emerald-700 bg-emerald-50 border-emerald-200",
    };
  }
  if (dt.ma.startsWith("GC-TRU-")) {
    return {
      badge: "bg-amber-50 text-amber-700 border-amber-200",
      avatar: "bg-amber-100 text-amber-700 border-amber-200",
      code: "text-amber-700 bg-amber-50 border-amber-200",
    };
  }
  return {
    badge: "bg-teal-50 text-teal-700 border-teal-200",
    avatar: "bg-teal-100 text-teal-700 border-teal-200",
    code: "text-teal-700 bg-teal-50 border-teal-200",
  };
}

function getPartnerInitials(tenDonVi: string) {
  const clean = (tenDonVi || "").replace(/^(Xưởng may tròn|Xưởng may trụ|Xưởng may|Xưởng thêu|Xưởng in|Xưởng|GC)\s+/i, "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  }
  return (clean || tenDonVi || "GC").slice(0, 2).toUpperCase();
}

async function compressPartnerAvatar(file: File, maxSize = 320, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được file ảnh"));
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl !== "string") {
        reject(new Error("Dữ liệu ảnh không hợp lệ"));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || maxSize) * scale));
        const height = Math.max(1, Math.round((img.height || maxSize) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error("Không xử lý được định dạng ảnh"));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function DoiTacGiaCongPage() {
  const { list: rawList, deletedCodes, themDoiTac, suaDoiTac, xoaDoiTac } = useDoiTac();
  const { dsLenhCat, capNhatCongDoan } = useLenhCat();
  const list = useMemo(
    () => mergeOutsourcePartners(rawList, DOI_TAC_GIA_CONG, deletedCodes),
    [rawList, deletedCodes]
  );

  const partnerLotsMap = useMemo(
    () => buildPartnerCuttingLotsMap(list, dsLenhCat),
    [list, dsLenhCat]
  );

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }, []);

  const monthOptions = useMemo(
    () => collectPartnerLotMonthOptions(partnerLotsMap, currentMonthKey),
    [partnerLotsMap, currentMonthKey]
  );

  const [search, setSearch] = useState("");
  const [loaiFilter, setLoaiFilter] = useState<PartnerFilterCategory>("ALL");
  const [trangThaiFilter, setTrangThaiFilter] = useState<"ALL" | "dang_hop_tac" | "ngung_hop_tac">("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedMa, setSelectedMa] = useState<string | null>(null);
  const [lotModalMa, setLotModalMa] = useState<string | null>(null);
  const [showForm, setShowForm] = useState<{ mode: "add" | "edit"; dt?: DoiTacGiaCong } | null>(null);
  usePermission();

  const selected = useMemo(
    () => (selectedMa ? list.find((d) => d.ma.toUpperCase() === selectedMa.toUpperCase()) ?? null : null),
    [list, selectedMa]
  );
  const lotModalPartner = useMemo(
    () => (lotModalMa ? list.find((d) => d.ma.toUpperCase() === lotModalMa.toUpperCase()) ?? null : null),
    [list, lotModalMa]
  );
  const existingCodes = useMemo(() => list.map((d) => d.ma.toUpperCase()), [list]);

  const handleDeletePartner = async (dt: DoiTacGiaCong): Promise<boolean> => {
    if (!confirm(`Xoá đối tác "${dt.tenDonVi}" (${dt.ma})?`)) return false;
    const ok = await xoaDoiTac(dt.ma);
    if (ok) {
      toast.success(`Đã xoá ${dt.tenDonVi}`);
      if (selectedMa?.toUpperCase() === dt.ma.toUpperCase()) setSelectedMa(null);
      return true;
    }
    toast.error("Lỗi khi xoá đối tác trên Supabase");
    return false;
  };

  const stats = useMemo(() => {
    return {
      tong: list.length,
      inTheuDap: list.filter(d => matchesPartnerCategory(d, "GC-IN")).length,
      mayQuan: list.filter(d => matchesPartnerCategory(d, "GC-QUAN")).length,
      mayTron: list.filter(d => matchesPartnerCategory(d, "GC-TRON")).length,
      mayTru: list.filter(d => matchesPartnerCategory(d, "GC-TRU")).length,
      dangHopTac: list.filter(d => d.trangThai === "dang_hop_tac").length,
      ngungHopTac: list.filter(d => d.trangThai === "ngung_hop_tac").length,
    };
  }, [list]);

  const filtered = useMemo(
    () =>
      filterOutsourceDirectory(list, {
        search,
        category: loaiFilter,
        trangThai: trangThaiFilter,
      }),
    [list, search, loaiFilter, trangThaiFilter]
  );

  const isListView = viewMode === "list" || viewMode === "table";

  const filteredLotsStats = useMemo(() => {
    let totalLots = 0;
    let receivingLots = 0;
    let currentMonthLots = 0;
    for (const d of filtered) {
      const all = partnerLotsMap.get(d.ma.trim().toUpperCase()) || [];
      const monthFiltered = filterPartnerLotsByMonth(all, selectedMonth);
      totalLots += monthFiltered.length;
      receivingLots += monthFiltered.filter((l) => l.isReceiving).length;
      currentMonthLots += filterPartnerLotsByMonth(all, currentMonthKey).length;
    }
    return { totalLots, receivingLots, currentMonthLots };
  }, [filtered, partnerLotsMap, selectedMonth, currentMonthKey]);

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
                type="button"
                onClick={() => {
                  const html = buildDoiTacA4PrintHtml(list);
                  const w = window.open("", "_blank");
                  if (!w) {
                    toast.error("Trình duyệt đang chặn popup, vui lòng cho phép mở cửa sổ in.");
                    return;
                  }
                  w.document.open();
                  w.document.write(html);
                  w.document.close();
                }}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-xs md:text-sm backdrop-blur-sm transition cursor-pointer"
                title="Mở bản in khổ A4 vừa khít toàn bộ đối tác gia công"
              >
                <Printer className="w-4 h-4" />
                In danh sách A4
              </button>
              <a
                href="/downloads/Danh_Sach_Doi_Tac_Gia_Cong_A4.pdf"
                download="Danh_Sach_Doi_Tac_Gia_Cong_A4.pdf"
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-300/20 hover:bg-amber-300/30 text-amber-100 border border-amber-200/35 font-bold text-xs md:text-sm backdrop-blur-sm transition"
                title="Tải file PDF khổ A4 chuẩn để in trực tiếp"
              >
                <Download className="w-4 h-4" />
                Tải PDF A4
              </a>
              <button
                onClick={() => setShowForm({ mode: "add" })}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-teal-50 text-teal-800 font-bold text-xs md:text-sm shadow-md transition-all hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-teal-700 stroke-[3]" />
                Thêm đối tác mới
              </button>
            </div>
          </div>

          {/* Bottom row: 5 Stat Cards kính mờ đồng nhất giao diện (bấm để lọc nhanh) */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4 pt-1">
            {/* KPI 1: Tổng đối tác */}
            <button
              type="button"
              onClick={() => setLoaiFilter("ALL")}
              className={`text-left p-4 rounded-2xl border backdrop-blur-md transition-all shadow-sm cursor-pointer ${
                loaiFilter === "ALL"
                  ? "bg-white/20 border-white/50 ring-2 ring-white/30"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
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
            </button>

            {/* KPI 2: In / Thêu / Dập */}
            <button
              type="button"
              onClick={() => setLoaiFilter("GC-IN")}
              className={`text-left p-4 rounded-2xl border backdrop-blur-md transition-all shadow-sm cursor-pointer ${
                loaiFilter === "GC-IN"
                  ? "bg-white/20 border-violet-300/60 ring-2 ring-violet-300/30"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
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
            </button>

            {/* KPI 3: May quần */}
            <button
              type="button"
              onClick={() => setLoaiFilter("GC-QUAN")}
              className={`text-left p-4 rounded-2xl border backdrop-blur-md transition-all shadow-sm cursor-pointer ${
                loaiFilter === "GC-QUAN"
                  ? "bg-white/20 border-blue-300/60 ring-2 ring-blue-300/30"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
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
            </button>

            {/* KPI 4: May áo tròn */}
            <button
              type="button"
              onClick={() => setLoaiFilter("GC-TRON")}
              className={`text-left p-4 rounded-2xl border backdrop-blur-md transition-all shadow-sm cursor-pointer ${
                loaiFilter === "GC-TRON"
                  ? "bg-white/20 border-emerald-300/60 ring-2 ring-emerald-300/30"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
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
            </button>

            {/* KPI 5: May áo trụ */}
            <button
              type="button"
              onClick={() => setLoaiFilter("GC-TRU")}
              className={`text-left p-4 rounded-2xl border backdrop-blur-md transition-all shadow-sm cursor-pointer ${
                loaiFilter === "GC-TRU"
                  ? "bg-white/20 border-amber-300/60 ring-2 ring-amber-300/30"
                  : "bg-white/10 hover:bg-white/15 border-white/15"
              }`}
            >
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
            </button>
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

          <div className="flex flex-wrap items-center gap-2">
            {/* Bộ lọc Số lô gia công theo tháng */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-0.5">
              <button
                type="button"
                onClick={() => setSelectedMonth(selectedMonth === currentMonthKey ? "all" : currentMonthKey)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                  selectedMonth === currentMonthKey
                    ? "bg-teal-600 text-white shadow-2xs"
                    : "text-teal-700 dark:text-teal-300 hover:bg-teal-100/70"
                }`}
                title="Bấm để lọc nhanh các lô trong tháng hiện tại"
              >
                <Calendar className="w-3.5 h-3.5" />
                Tháng này ({filteredLotsStats.currentMonthLots} lô)
              </button>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Lọc số lô gia công theo tháng"
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
              >
                <option value="all">📅 Tất cả các tháng</option>
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabelVi(m)}
                    {m === currentMonthKey ? " (Hiện tại)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={trangThaiFilter}
              onChange={(e) => setTrangThaiFilter(e.target.value as any)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="dang_hop_tac">🟢 Đang hợp tác</option>
              <option value="ngung_hop_tac">🔴 Ngừng hợp tác</option>
            </select>
            <DataViewToggle value={viewMode} onChange={setViewMode} />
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

      {/* List / Table View & Responsive Cards */}
      {isListView && (
        <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-teal-600"></span>
              Danh sách xưởng & đối tác gia công
              <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-mono text-[11px]">
                {filtered.length} xưởng
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1">
                <Layers className="w-3 h-3" />
                {selectedMonth === "all" ? "Tất cả kỳ" : formatMonthLabelVi(selectedMonth)}: {filteredLotsStats.totalLots} lô
                {filteredLotsStats.receivingLots > 0 ? ` · ${filteredLotsStats.receivingLots} đang nhận` : ""}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Bấm vào dòng để xem hồ sơ chi tiết hoặc bấm vào cột <b className="text-teal-700 dark:text-teal-300">Số lô</b> để lọc chi tiết lô theo tháng
            </div>
          </div>

          {/* Desktop Table */}
          <div className="overflow-x-auto hidden lg:block">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-left border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-2 font-bold w-14">STT</th>
                  <th className="py-3 px-3 font-bold">Xưởng gia công / Liên hệ</th>
                  <th className="py-3 px-3 font-bold">Chuyên môn</th>
                  <th className="py-3 px-3 font-bold">SĐT & Địa chỉ</th>
                  <th className="py-3 px-3 font-bold">Ngân hàng / MST</th>
                  <th className="py-3 px-3 font-bold text-center">
                    Số lô gia công
                    <div className="text-[9.5px] font-semibold normal-case tracking-normal text-teal-700 dark:text-teal-400">
                      {selectedMonth === "all" ? "(Tổng & Tháng này)" : `(${formatMonthLabelVi(selectedMonth)})`}
                    </div>
                  </th>
                  <th className="py-3 px-3 font-bold text-right">Công nợ</th>
                  <th className="py-3 px-3 font-bold text-center">Trạng thái</th>
                  <th className="py-3 pl-3 pr-5 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-slate-500 text-sm">
                      Không tìm thấy đối tác gia công nào phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filtered.map((d, idx) => {
                    const tone = getSpecialtyTone(d);
                    const hasDebt = (d.congNo || 0) > 0;
                    const hasTax = d.maSoThue && d.maSoThue !== "---";
                    const allPartnerLots = partnerLotsMap.get(d.ma.trim().toUpperCase()) || [];
                    const partnerLots = filterPartnerLotsByMonth(allPartnerLots, selectedMonth);
                    const currentMonthCount = filterPartnerLotsByMonth(allPartnerLots, currentMonthKey).length;
                    const receivingCount = partnerLots.filter((l) => l.isReceiving).length;
                    return (
                      <tr
                        key={d.ma}
                        onClick={() => setSelectedMa(d.ma)}
                        className="group hover:bg-teal-50/40 dark:hover:bg-teal-950/20 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 pl-5 pr-2 align-top">
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-xs font-bold">
                            {d.stt ?? idx + 1}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="flex items-start gap-3">
                            {d.avatar ? (
                              <img
                                src={d.avatar}
                                alt={d.tenDonVi}
                                className="w-9 h-9 rounded-xl border border-slate-200 object-cover shrink-0"
                              />
                            ) : (
                              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center font-extrabold text-xs shrink-0 ${tone.avatar}`}>
                                {getPartnerInitials(d.tenDonVi)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-white group-hover:text-teal-700 transition-colors leading-snug">
                                {d.tenDonVi}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${tone.code}`}>
                                  {d.ma}
                                </span>
                                {d.nguoiLienHe && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                    <Users className="w-3 h-3 text-slate-400" /> {d.nguoiLienHe}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${tone.badge}`}>
                            {d.chuyenMon}
                          </span>
                          {d.chuyenMonChiTiet && d.chuyenMonChiTiet.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5 max-w-[180px]">
                              {d.chuyenMonChiTiet.map((tag) => (
                                <span
                                  key={tag}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-top max-w-xs">
                          <div className="space-y-1">
                            {d.sdt ? (
                              <a
                                href={`tel:${d.sdt}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-mono font-bold transition"
                              >
                                <Phone className="w-3 h-3" /> {d.sdt}
                              </a>
                            ) : (
                              <span className="text-xs text-slate-400">Chưa có SĐT</span>
                            )}
                            <div className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1" title={d.diaChi || ""}>
                              <MapPin className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                              <span className="line-clamp-2 leading-relaxed">{d.diaChi || "Chưa cập nhật địa chỉ"}</span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top text-xs">
                          <div className="space-y-1">
                            {d.soTaiKhoan || d.nganHang ? (
                              <div className="text-slate-700 dark:text-slate-300">
                                <span className="font-semibold">{d.nganHang || "STK"}:</span>{" "}
                                <span className="font-mono text-slate-600 dark:text-slate-400">{d.soTaiKhoan || "—"}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">Chưa có TK NH</span>
                            )}
                            <div className="text-[11px] font-mono text-slate-500">
                              MST: {hasTax ? d.maSoThue : "—"}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLotModalMa(d.ma);
                            }}
                            className={`inline-flex flex-col items-center px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer min-w-[92px] ${
                              partnerLots.length > 0
                                ? "bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200"
                                : "bg-slate-50 hover:bg-slate-100 text-slate-400 border-slate-200"
                            }`}
                            title="Bấm để xem danh sách lệnh cắt gia công theo tháng"
                          >
                            <span>
                              {partnerLots.length > 0 ? `${partnerLots.length} lô` : "0 lô"}
                              {selectedMonth !== "all" && allPartnerLots.length !== partnerLots.length
                                ? ` / ${allPartnerLots.length}`
                                : ""}
                            </span>
                            {receivingCount > 0 && (
                              <span className="text-[10px] font-semibold text-amber-600">
                                {receivingCount} đang nhận
                              </span>
                            )}
                            {selectedMonth === "all" && currentMonthCount > 0 && (
                              <span className="mt-0.5 px-1.5 py-0.2 rounded bg-indigo-100/80 text-indigo-700 text-[9.5px] font-bold">
                                T{currentMonthKey.slice(5)}: {currentMonthCount} lô
                              </span>
                            )}
                          </button>
                        </td>

                        <td className="py-3.5 px-3 align-top text-right whitespace-nowrap tabular-nums">
                          {hasDebt ? (
                            <span className="text-xs font-extrabold text-rose-600">
                              {(d.congNo || 0).toLocaleString("vi-VN")} ₫
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">0 ₫</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-top text-center">
                          {d.trangThai === "dang_hop_tac" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Đang hợp tác
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Ngừng
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 pl-3 pr-5 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setSelectedMa(d.ma)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white shadow-2xs transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowForm({ mode: "edit", dt: d })}
                              title="Chỉnh sửa thông tin xưởng"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePartner(d)}
                              title="Xoá đối tác"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Compact List View */}
          <div className="lg:hidden p-3 sm:p-4 bg-slate-50/70 dark:bg-slate-900/50 grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.length === 0 ? (
              <div className="md:col-span-2 p-8 text-center text-slate-500 text-sm bg-white rounded-2xl border border-slate-200">
                Không tìm thấy đối tác gia công nào phù hợp.
              </div>
            ) : (
              filtered.map((d) => {
                const tone = getSpecialtyTone(d);
                return (
                  <div
                    key={d.ma}
                    onClick={() => setSelectedMa(d.ma)}
                    className="bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-2xl p-3.5 shadow-2xs flex flex-col gap-2.5 hover:border-teal-300 transition cursor-pointer"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {d.avatar ? (
                          <img
                            src={d.avatar}
                            alt={d.tenDonVi}
                            className="w-9 h-9 rounded-xl border border-slate-200 object-cover shrink-0"
                          />
                        ) : (
                          <div className={`w-9 h-9 rounded-xl border flex items-center justify-center font-extrabold text-xs shrink-0 ${tone.avatar}`}>
                            {getPartnerInitials(d.tenDonVi)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white leading-snug truncate">{d.tenDonVi}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className={`px-1.5 py-0.2 rounded border font-mono text-[10px] font-bold ${tone.code}`}>{d.ma}</span>
                            <span>• {d.nguoiLienHe || "Chưa rõ người LH"}</span>
                          </div>
                        </div>
                      </div>
                      {d.trangThai === "dang_hop_tac" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          Đang hợp tác
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                          Ngừng
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${tone.badge}`}>{d.chuyenMon}</span>
                      {(() => {
                        const allLots = partnerLotsMap.get(d.ma.trim().toUpperCase()) || [];
                        const lots = filterPartnerLotsByMonth(allLots, selectedMonth);
                        const rec = lots.filter((l) => l.isReceiving).length;
                        const curMo = filterPartnerLotsByMonth(allLots, currentMonthKey).length;
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLotModalMa(d.ma);
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              lots.length > 0
                                ? "bg-teal-50 text-teal-700 border-teal-200"
                                : "bg-slate-50 text-slate-400 border-slate-200"
                            }`}
                          >
                            <Layers className="w-3 h-3" />
                            {lots.length} lô{rec > 0 ? ` (${rec} nhận)` : ""}
                            {selectedMonth === "all" && curMo > 0 ? ` · T${currentMonthKey.slice(5)}: ${curMo}` : ""}
                          </button>
                        );
                      })()}
                      {d.sdt && (
                        <a
                          href={`tel:${d.sdt}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-mono font-bold"
                        >
                          <Phone className="w-3 h-3" /> {d.sdt}
                        </a>
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-700 gap-2">
                      <div className="text-[11px] text-slate-500 flex items-start gap-1 min-w-0">
                        <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                        <span className="line-clamp-1">{d.diaChi || "Chưa có địa chỉ"}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setShowForm({ mode: "edit", dt: d })}
                          className="text-[11px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePartner(d)}
                          className="text-[11px] px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold"
                          title="Xoá đối tác"
                        >
                          Xoá
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMa(d.ma)}
                          className="text-[11px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                        >
                          Chi tiết
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Card view */}
      {viewMode === "card" && (
        filtered.length === 0 ? (
          <div className="rounded-3xl border border-slate-200/90 bg-white p-12 text-center text-slate-500 text-sm shadow-sm">
            Không tìm thấy đối tác gia công nào phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <EntityCardGrid cols={4}>
            {filtered.map((d) => {
              const allLots = partnerLotsMap.get(d.ma.trim().toUpperCase()) || [];
              const partnerLots = filterPartnerLotsByMonth(allLots, selectedMonth);
              const receivingCount = partnerLots.filter((l) => l.isReceiving).length;
              const curMoCount = filterPartnerLotsByMonth(allLots, currentMonthKey).length;
              const lotLabel =
                partnerLots.length > 0
                  ? receivingCount > 0
                    ? `${partnerLots.length} lô (${receivingCount} đang nhận)`
                    : selectedMonth === "all" && curMoCount > 0
                      ? `${partnerLots.length} lô (T${currentMonthKey.slice(5)}: ${curMoCount})`
                      : `${partnerLots.length} lô`
                  : "0 lô";
              return (
              <EntityCard
                key={d.ma}
                name={d.tenDonVi}
                avatarUrl={d.avatar || undefined}
                avatarSize="lg"
                contactPhone={d.sdt}
                badges={[
                  { label: d.chuyenMon, bg: "bg-teal-500/15", color: "text-teal-700" },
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
                  {
                    label: "Số lô gia công",
                    value: lotLabel,
                    icon: Layers,
                    color: partnerLots.length > 0 ? "text-teal-700 dark:text-teal-300" : "text-slate-400",
                    onClick: () => setLotModalMa(d.ma),
                  },
                  { label: "Công nợ", value: d.congNo && d.congNo > 0 ? formatVNDShort(d.congNo) : "—", icon: Wallet },
                ]}
                onView={() => setSelectedMa(d.ma)}
                onEdit={() => setShowForm({ mode: "edit", dt: d })}
                onDelete={() => handleDeletePartner(d)}
              />
              );
            })}
          </EntityCardGrid>
        )
      )}

      {/* Detail Modal */}
      {selected && (
        <DoiTacDetail
          dt={selected}
          lots={partnerLotsMap.get(selected.ma.trim().toUpperCase()) || []}
          initialMonth={selectedMonth}
          currentMonthKey={currentMonthKey}
          monthOptions={monthOptions}
          onOpenLots={(activeMonth) => {
            const ma = selected.ma;
            if (activeMonth) setSelectedMonth(activeMonth);
            setSelectedMa(null);
            setLotModalMa(ma);
          }}
          onClose={() => setSelectedMa(null)}
          onEdit={(dt) => {
            setSelectedMa(null);
            setShowForm({ mode: "edit", dt });
          }}
          onDelete={handleDeletePartner}
        />
      )}
      {lotModalPartner && (
        <PartnerCuttingLotsModal
          dt={lotModalPartner}
          lots={partnerLotsMap.get(lotModalPartner.ma.trim().toUpperCase()) || []}
          initialMonth={selectedMonth}
          currentMonthKey={currentMonthKey}
          monthOptions={monthOptions}
          onCompleteStages={async (lenhId, stageIds, qty) => {
            for (const stId of stageIds) {
              await capNhatCongDoan(lenhId, stId, {
                trangThaiCD: "hoan_thanh",
                soLuongHoanThanh: qty,
                soLuongDatCuoi: qty,
              });
            }
            toast.success(`Đã xác nhận giao về hoàn thành cho lệnh ${lenhId}`);
          }}
          onClose={() => setLotModalMa(null)}
        />
      )}
      {showForm && (
        <DoiTacFormModal
          mode={showForm.mode}
          dt={showForm.dt}
          existingCodes={existingCodes}
          onClose={() => setShowForm(null)}
          onSave={async (newDt, prevMa) => {
            if (showForm.mode === "add") {
              const ok = await themDoiTac(newDt);
              if (ok) {
                toast.success("Thêm đối tác gia công mới thành công (đã lưu Supabase)");
                setShowForm(null);
                return true;
              }
              toast.error("Lỗi khi lưu đối tác mới lên Supabase");
              return false;
            }
            const ok = await suaDoiTac(newDt, prevMa);
            if (ok) {
              toast.success("Cập nhật thành công (đã đồng bộ Supabase)");
              setShowForm(null);
              return true;
            }
            toast.error("Lỗi khi cập nhật đối tác lên Supabase");
            return false;
          }}
        />
      )}
    </div>
  );
}

function DoiTacFormModal({
  mode,
  dt,
  existingCodes,
  onClose,
  onSave,
}: {
  mode: "add" | "edit";
  dt?: DoiTacGiaCong;
  existingCodes: string[];
  onClose: () => void;
  onSave: (d: DoiTacGiaCong, prevMa?: string) => Promise<boolean>;
}) {
  const [saving, setSaving] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const [form, setForm] = useState<any>(
    dt
      ? {
          ...dt,
          congNo: dt.congNo ?? 0,
          daThanhToan: dt.daThanhToan ?? 0,
          conLai: dt.conLai ?? ((dt.congNo || 0) - (dt.daThanhToan || 0)),
          hanMucNo: dt.hanMucNo ?? 0,
          ngayHopTac: dt.ngayHopTac || "",
          thoiHanThanhToan: dt.thoiHanThanhToan ?? 30,
          phuongThucTT: dt.phuongThucTT || "Chuyển khoản",
          rating: dt.rating ?? 4.0,
          avatar: dt.avatar || "",
        }
      : {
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
        }
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMa = (form.ma || "").trim();
    const cleanTen = (form.tenDonVi || "").trim();
    if (!cleanMa || !cleanTen) {
      toast.error("Vui lòng nhập Mã đối tác và Tên xưởng");
      return;
    }
    const cleanUpper = cleanMa.toUpperCase();
    const prevUpper = (dt?.ma || "").trim().toUpperCase();
    const isDuplicate =
      mode === "add"
        ? existingCodes.includes(cleanUpper)
        : cleanUpper !== prevUpper && existingCodes.includes(cleanUpper);
    if (isDuplicate) {
      toast.error(`Mã đối tác "${cleanMa}" đã tồn tại. Vui lòng chọn mã khác.`);
      return;
    }
    setSaving(true);
    try {
      await onSave({ ...form, ma: cleanMa, tenDonVi: cleanTen }, dt?.ma);
    } finally {
      setSaving(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget && !saving) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div className="w-full sm:w-[96%] sm:max-w-3xl rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 min-h-[90vh] sm:min-h-0 max-h-[92vh] sm:max-h-[88vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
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
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const compressed = await compressPartnerAvatar(file);
                      setForm((prev: any) => ({ ...prev, avatar: compressed }));
                    } catch {
                      toast.error("Không thể tải ảnh logo, vui lòng chọn file ảnh khác");
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <div className="text-center sm:text-left space-y-1 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Logo / Ảnh Xưởng Gia Công</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Tải logo biển hiệu xưởng thêu/in hoặc ảnh đại diện chủ xưởng (tự động nén nhẹ & lưu Supabase)</div>
              {form.avatar && (
                <button
                  type="button"
                  onClick={() => setForm((prev: any) => ({ ...prev, avatar: "" }))}
                  className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition"
                >
                  <X className="w-3.5 h-3.5" /> Xoá logo hiện tại
                </button>
              )}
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
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.chuyenMon} onChange={(e) => setForm({ ...form, chuyenMon: e.target.value })}>
                <option value="May áo tròn">May áo tròn</option>
                <option value="May áo trụ">May áo trụ</option>
                <option value="May quần">May quần</option>
                <option value="In – Dập">In – Dập</option>
                <option value="Đa công đoạn">Đa công đoạn</option>
                <option value="In">In</option>
                <option value="Thêu">Thêu</option>
                <option value="Wash">Wash (Giặt)</option>
                <option value="May">May</option>
                <option value="In-Thêu">In + Thêu</option>
                <option value="In-Thêu-May">In + Thêu + May</option>
                <option value="Wash-May">Wash + May</option>
                <option value="Khác">Khác</option>
                {getActiveLoaiGiaCongOptions()
                  .filter((g) => !["May áo tròn", "May áo trụ", "May quần", "In – Dập", "Đa công đoạn", "In", "Thêu", "Wash", "May", "In-Thêu", "In-Thêu-May", "Wash-May", "Khác"].includes(g.ten))
                  .map((g) => (
                    <option key={g.id} value={g.ten}>{g.ten}</option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">SĐT liên hệ</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500" value={form.sdt || ""} onChange={(e) => setForm({ ...form, sdt: e.target.value })} placeholder="0901234567" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Trạng thái hợp tác</label>
              <select
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500"
                value={form.trangThai || "dang_hop_tac"}
                onChange={(e) => setForm({ ...form, trangThai: e.target.value })}
              >
                <option value="dang_hop_tac">Đang hợp tác</option>
                <option value="ngung_hop_tac">Ngừng hợp tác</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
              <input type="email" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="xuonggiacong@example.com" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Địa chỉ xưởng gia công</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.diaChi || ""} onChange={(e) => setForm({ ...form, diaChi: e.target.value })} placeholder="Địa chỉ xưởng gia công..." />
            </div>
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
              disabled={saving}
              onClick={onClose}
              className="w-full sm:w-1/3 py-3.5 rounded-2xl font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-2/3 py-3.5 rounded-2xl font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white shadow-lg shadow-violet-500/25 transition flex items-center justify-center gap-2 text-base disabled:opacity-60"
            >
              {mode === "add" ? <Plus className="w-5 h-5" /> : <Edit2 className="w-5 h-5" />}
              {saving ? "Đang lưu..." : mode === "add" ? "Thêm Đối Tác mới" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}

function DoiTacDetail({
  dt,
  lots = [],
  initialMonth = "all",
  currentMonthKey,
  monthOptions = [],
  onOpenLots,
  onClose,
  onEdit,
  onDelete,
}: {
  dt: DoiTacGiaCong;
  lots?: PartnerCuttingLot[];
  initialMonth?: string;
  currentMonthKey: string;
  monthOptions?: string[];
  onOpenLots?: (activeMonth?: string) => void;
  onClose: () => void;
  onEdit?: (dt: DoiTacGiaCong) => void;
  onDelete?: (dt: DoiTacGiaCong) => void;
}) {
  const [detailMonth, setDetailMonth] = useState<string>(initialMonth || "all");
  const [lotTab, setLotTab] = useState<"all" | "receiving" | "done">("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const tone = getSpecialtyTone(dt);

  useEffect(() => {
    setDetailMonth(initialMonth || "all");
  }, [initialMonth, dt.ma]);

  const monthLots = useMemo(
    () => filterPartnerLotsByMonth(lots, detailMonth),
    [lots, detailMonth]
  );
  const monthSummary = useMemo(() => summarizePartnerLots(monthLots), [monthLots]);
  const currentMonthSummary = useMemo(
    () => summarizePartnerLots(filterPartnerLotsByMonth(lots, currentMonthKey)),
    [lots, currentMonthKey]
  );

  const visibleInlineLots = useMemo(() => {
    if (lotTab === "receiving") return monthLots.filter((l) => l.isReceiving);
    if (lotTab === "done") return monthLots.filter((l) => !l.isReceiving);
    return monthLots;
  }, [monthLots, lotTab]);

  const detailMonths = useMemo(() => {
    const merged = new Set<string>(monthOptions);
    for (const l of lots) {
      if (l.monthKey) merged.add(l.monthKey);
    }
    return Array.from(merged).sort((a, b) => b.localeCompare(a));
  }, [lots, monthOptions]);

  const handleCopy = (key: string, text?: string) => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success("Đã sao chép");
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {}
  };

  const conLai = dt.conLai ?? ((dt.congNo || 0) - (dt.daThanhToan || 0));

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:w-[96%] sm:max-w-4xl rounded-t-3xl sm:rounded-3xl min-h-[85vh] sm:min-h-0 max-h-[97vh] sm:max-h-[92vh] flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Hero Header */}
        <div className="bg-gradient-to-r from-slate-900 via-teal-900 to-teal-800 text-white p-5 sm:p-6 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              {dt.avatar ? (
                <img
                  src={dt.avatar}
                  alt={dt.tenDonVi}
                  className="w-14 h-14 rounded-2xl border-2 border-white/25 object-cover shrink-0 shadow-md"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl border border-white/25 bg-white/15 backdrop-blur-sm flex items-center justify-center font-black text-base text-white shrink-0">
                  {getPartnerInitials(dt.tenDonVi)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/25 font-mono text-[11px] font-bold text-teal-100">
                    {dt.ma}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-300/35 text-[11px] font-bold text-emerald-100">
                    {dt.chuyenMon}
                  </span>
                  {dt.trangThai === "dang_hop_tac" ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[11px] font-bold text-emerald-100">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                      Đang hợp tác
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/30 border border-rose-300/40 text-[11px] font-bold text-rose-100">
                      Ngừng hợp tác
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-black tracking-tight text-white mt-1.5 leading-snug break-words">
                  {dt.tenDonVi}
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-teal-100/90 mt-1">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-teal-200" />
                    Người liên hệ: <b className="text-white">{dt.nguoiLienHe || "—"}</b>
                  </span>
                  {dt.sdt && (
                    <a
                      href={`tel:${dt.sdt}`}
                      className="inline-flex items-center gap-1 font-mono font-bold text-emerald-200 hover:text-white underline-offset-2 hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5" /> {dt.sdt}
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {dt.sdt && (
                <a
                  href={`tel:${dt.sdt}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-sm transition"
                  title="Gọi điện nhanh"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Gọi ngay</span>
                </a>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(dt)}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-white/15 hover:bg-white/25 text-white border border-white/20 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sửa</span>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(dt)}
                  className="p-2 bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 border border-rose-300/30 rounded-xl transition cursor-pointer"
                  title="Xoá đối tác"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4 KPI Cards tổng quan */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mt-4">
            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] text-teal-100 font-semibold flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-teal-200" />
                {detailMonth === "all" ? "Tổng lô gia công" : formatMonthLabelVi(detailMonth)}
              </div>
              <div className="text-lg font-black text-white mt-0.5 tabular-nums">
                {monthSummary.totalLots} lô
              </div>
              <div className="text-[10.5px] text-teal-100/85">
                {monthSummary.receivingLots} đang nhận · {monthSummary.completedLots} xong
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] text-teal-100 font-semibold flex items-center gap-1">
                <Scissors className="w-3.5 h-3.5 text-amber-300" />
                Sản lượng kỳ lọc
              </div>
              <div className="text-lg font-black text-white mt-0.5 tabular-nums">
                {monthSummary.totalQty.toLocaleString("vi-VN")} SP
              </div>
              <div className="text-[10.5px] text-emerald-200">
                Đạt: {monthSummary.completedQty.toLocaleString("vi-VN")} SP
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] text-teal-100 font-semibold flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5 text-emerald-300" />
                Công GC ước tính (kỳ)
              </div>
              <div className="text-lg font-black text-emerald-200 mt-0.5 tabular-nums">
                {monthSummary.estimatedAmount.toLocaleString("vi-VN")} ₫
              </div>
              <div className="text-[10.5px] text-teal-100/85">
                T{currentMonthKey.slice(5)}: {currentMonthSummary.totalLots} lô ({currentMonthSummary.totalQty.toLocaleString("vi-VN")} SP)
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] text-teal-100 font-semibold flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-rose-300" />
                Công nợ ghi nhận
              </div>
              <div className={`text-lg font-black mt-0.5 tabular-nums ${conLai > 0 ? "text-amber-300" : "text-white"}`}>
                {conLai.toLocaleString("vi-VN")} ₫
              </div>
              <div className="text-[10.5px] text-teal-100/85">
                Đã TT: {(dt.daThanhToan || 0).toLocaleString("vi-VN")} ₫
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* 2-Column Profile & Banking/Debt Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Cột trái: Thông tin Xưởng & Liên hệ */}
            <div className="rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Factory className="w-3.5 h-3.5 text-teal-600" />
                  Hồ sơ xưởng & Liên hệ
                </span>
                <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${tone.badge}`}>
                  {dt.chuyenMon}
                </span>
              </div>

              {dt.chuyenMonChiTiet && dt.chuyenMonChiTiet.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {dt.chuyenMonChiTiet.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" /> Điện thoại:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{dt.sdt || "—"}</span>
                    {dt.sdt && (
                      <button
                        type="button"
                        onClick={() => handleCopy("sdt", dt.sdt)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-teal-600 cursor-pointer"
                        title="Sao chép SĐT"
                      >
                        {copiedKey === "sdt" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" /> Địa chỉ:
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-200 text-right leading-relaxed">
                    {dt.diaChi || "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-400" /> Email:
                  </span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{dt.email || "—"}</span>
                </div>

                {(dt.cccd || dt.ngayHopTac) && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    {dt.cccd && (
                      <span>CCCD: <b className="font-mono text-slate-700 dark:text-slate-300">{dt.cccd}</b></span>
                    )}
                    {dt.ngayHopTac && (
                      <span>Hợp tác từ: <b className="text-slate-700 dark:text-slate-300">{dt.ngayHopTac}</b></span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Cột phải: Ngân hàng, MST & Công nợ */}
            <div className="rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                  Tài khoản ngân hàng & Công nợ
                </span>
                {dt.rating !== undefined && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {(dt.rating || 0).toFixed(1)}/5
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700 p-2.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Ngân hàng:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-right">{dt.nganHang || "Chưa cập nhật"}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Số tài khoản:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-extrabold text-indigo-700 dark:text-indigo-300">{dt.soTaiKhoan || "—"}</span>
                    {dt.soTaiKhoan && (
                      <button
                        type="button"
                        onClick={() => handleCopy("stk", dt.soTaiKhoan)}
                        className="p-1 rounded hover:bg-white dark:hover:bg-slate-800 text-slate-400 hover:text-indigo-600 cursor-pointer"
                        title="Sao chép số tài khoản"
                      >
                        {copiedKey === "stk" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Mã số thuế:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{dt.maSoThue && dt.maSoThue !== "---" ? dt.maSoThue : "—"}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">Công nợ</div>
                  <div className="font-mono text-xs font-extrabold text-rose-600 mt-0.5 tabular-nums">
                    {(dt.congNo || 0).toLocaleString("vi-VN")}₫
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">Đã trả</div>
                  <div className="font-mono text-xs font-extrabold text-emerald-600 mt-0.5 tabular-nums">
                    {(dt.daThanhToan || 0).toLocaleString("vi-VN")}₫
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">Còn lại</div>
                  <div className={`font-mono text-xs font-extrabold mt-0.5 tabular-nums ${conLai > 0 ? "text-rose-700" : "text-emerald-600"}`}>
                    {conLai.toLocaleString("vi-VN")}₫
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                <span>TT: <b className="text-slate-700 dark:text-slate-300">{dt.phuongThucTT || "Chuyển khoản"}</b></span>
                {dt.hanMucNo !== undefined && dt.hanMucNo > 0 && (
                  <span>Hạn mức: <b className="font-mono text-slate-700 dark:text-slate-300">{dt.hanMucNo.toLocaleString("vi-VN")}₫</b></span>
                )}
                {dt.thoiHanThanhToan !== undefined && (
                  <span>Kỳ hạn: <b className="text-slate-700 dark:text-slate-300">{dt.thoiHanThanhToan} ngày</b></span>
                )}
              </div>
            </div>
          </div>

          {dt.ghiChu && (
            <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <b>Ghi chú hồ sơ:</b> {dt.ghiChu}
            </div>
          )}

          {/* Danh sách Lô hàng gia công theo Tháng ngay trong Chi Tiết */}
          <div className="rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-teal-600" />
                  Chi tiết lô hàng gia công ({monthLots.length} lô)
                </span>
                <select
                  value={detailMonth}
                  onChange={(e) => setDetailMonth(e.target.value)}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200 focus:outline-none cursor-pointer"
                >
                  <option value="all">📅 Tất cả các tháng ({lots.length})</option>
                  {detailMonths.map((m) => {
                    const cnt = filterPartnerLotsByMonth(lots, m).length;
                    return (
                      <option key={m} value={m}>
                        {formatMonthLabelVi(m)} ({cnt} lô)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: "all" as const, label: `Tất cả (${monthLots.length})` },
                  { id: "receiving" as const, label: `Đang nhận (${monthSummary.receivingLots})` },
                  { id: "done" as const, label: `Hoàn thành (${monthSummary.completedLots})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLotTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      lotTab === t.id
                        ? "bg-teal-600 text-white"
                        : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                {onOpenLots && (
                  <button
                    type="button"
                    onClick={() => onOpenLots(detailMonth)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Mở rộng & Chốt nhanh
                  </button>
                )}
              </div>
            </div>

            {visibleInlineLots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-6 text-center text-xs text-slate-500">
                Không có lô gia công nào trong {detailMonth === "all" ? "danh sách" : formatMonthLabelVi(detailMonth)}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-left text-[10.5px] uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2 px-3 font-bold">Mã Lệnh / SP</th>
                      <th className="py-2 px-3 font-bold">Công đoạn phụ trách</th>
                      <th className="py-2 px-3 font-bold text-center">Kỳ / Hạn</th>
                      <th className="py-2 px-3 font-bold text-right">Sản lượng</th>
                      <th className="py-2 px-3 font-bold text-center">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleInlineLots.map(({ lc, matchedStages, isReceiving, tongSL, hoanThanhSL, monthKey }) => (
                      <tr key={lc.id} className="hover:bg-teal-50/30 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-extrabold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1.5 py-0.5 rounded border border-teal-200/80">
                              {lc.id}
                            </span>
                            {lc.maSP && (
                              <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                                {lc.maSP}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mt-0.5 line-clamp-1">
                            {lc.tenSP}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="flex flex-wrap gap-1">
                            {matchedStages.map((st, idx) => (
                              <span
                                key={`${st.id}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
                              >
                                {st.tenCongDoan}
                                {st.donGia > 0 && (
                                  <span className="font-mono text-teal-700 dark:text-teal-300">
                                    · {st.donGia.toLocaleString("vi-VN")}₫
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top text-center whitespace-nowrap">
                          <div className="font-bold text-indigo-700 dark:text-indigo-300">
                            {formatMonthLabelVi(monthKey)}
                          </div>
                          {lc.hanHoanThanh && (
                            <div className="text-[10.5px] text-slate-400">Hạn: {lc.hanHoanThanh}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-right whitespace-nowrap tabular-nums">
                          <div className="font-mono font-extrabold text-slate-900 dark:text-white">
                            {tongSL.toLocaleString("vi-VN")} SP
                          </div>
                          {hoanThanhSL > 0 && (
                            <div className="text-[10.5px] font-semibold text-emerald-600">
                              Xong: {hoanThanhSL.toLocaleString("vi-VN")}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-center whitespace-nowrap">
                          {isReceiving ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10.5px] font-bold">
                              <Clock className="w-3 h-3" /> Đang nhận
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">
                              <CheckCircle2 className="w-3 h-3" /> Hoàn thành
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const ORDER_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  ChoDuyet: { label: "Chờ duyệt", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  DangCat: { label: "Đang cắt", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  DangSX: { label: "Đang SX", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  HoanThanh: { label: "Hoàn thành", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Huy: { label: "Đã huỷ", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const STAGE_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  cho_giao: { label: "Chờ giao", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  dang_lam: { label: "Đang gia công", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  hoan_thanh: { label: "Hoàn thành", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cham_han: { label: "Chậm hạn", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

function PartnerCuttingLotsModal({
  dt,
  lots,
  initialMonth = "all",
  currentMonthKey,
  monthOptions = [],
  onCompleteStages,
  onClose,
}: {
  dt: DoiTacGiaCong;
  lots: PartnerCuttingLot[];
  initialMonth?: string;
  currentMonthKey: string;
  monthOptions?: string[];
  onCompleteStages?: (lenhId: string, stageIds: string[], qty: number) => Promise<void>;
  onClose: () => void;
}) {
  const [lotMonth, setLotMonth] = useState<string>(initialMonth || "all");
  const [tab, setTab] = useState<"all" | "receiving" | "done">("all");
  const [expandedLotId, setExpandedLotId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  useEffect(() => {
    setLotMonth(initialMonth || "all");
  }, [initialMonth, dt.ma]);

  const modalMonths = useMemo(() => {
    const merged = new Set<string>(monthOptions);
    if (currentMonthKey) merged.add(currentMonthKey);
    for (const l of lots) {
      if (l.monthKey) merged.add(l.monthKey);
    }
    return Array.from(merged).sort((a, b) => b.localeCompare(a));
  }, [lots, monthOptions, currentMonthKey]);

  const monthFilteredLots = useMemo(
    () => filterPartnerLotsByMonth(lots, lotMonth),
    [lots, lotMonth]
  );
  const receivingLots = useMemo(() => monthFilteredLots.filter((l) => l.isReceiving), [monthFilteredLots]);
  const doneLots = useMemo(() => monthFilteredLots.filter((l) => !l.isReceiving), [monthFilteredLots]);
  const totalQty = useMemo(() => monthFilteredLots.reduce((sum, l) => sum + l.tongSL, 0), [monthFilteredLots]);

  const visibleLots = tab === "receiving" ? receivingLots : tab === "done" ? doneLots : monthFilteredLots;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:w-[96%] sm:max-w-3xl rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 min-h-[80vh] sm:min-h-0 max-h-[95vh] sm:max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200 font-mono text-xs font-bold">
                {dt.ma}
              </span>
              <span className="text-xs text-slate-500">{dt.chuyenMon}</span>
            </div>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1 truncate">
              Lệnh cắt & Lô hàng gia công — {dt.tenDonVi}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-teal-600" />
              {lotMonth === "all" ? "Tổng lệnh cắt" : formatMonthLabelVi(lotMonth)}
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{monthFilteredLots.length} lô</div>
          </div>
          <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800 p-3">
            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Đang nhận GC
            </div>
            <div className="text-xl font-black text-amber-700 dark:text-amber-300 mt-0.5">{receivingLots.length} lô</div>
          </div>
          <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800 p-3">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
              <PackageCheck className="w-3.5 h-3.5" /> Đã hoàn thành
            </div>
            <div className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{doneLots.length} lô</div>
          </div>
          <div className="rounded-2xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800 p-3">
            <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1">
              <Scissors className="w-3.5 h-3.5" /> Tổng sản lượng
            </div>
            <div className="text-xl font-black text-teal-700 dark:text-teal-300 mt-0.5">{totalQty.toLocaleString("vi-VN")} SP</div>
          </div>
        </div>

        {/* Filter tabs */}
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={lotMonth}
              onChange={(e) => setLotMonth(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200 focus:outline-none cursor-pointer"
            >
              <option value="all">📅 Tất cả tháng ({lots.length} lô)</option>
              {modalMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabelVi(m)} ({filterPartnerLotsByMonth(lots, m).length} lô)
                </option>
              ))}
            </select>
            {[
              { id: "all" as const, label: `Tất cả (${monthFilteredLots.length})` },
              { id: "receiving" as const, label: `Đang nhận (${receivingLots.length})` },
              { id: "done" as const, label: `Hoàn thành (${doneLots.length})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  tab === item.id
                    ? "bg-teal-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Link
            href="/lenh-cat"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Mở trang Lệnh cắt
          </Link>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {visibleLots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
              Chưa có lệnh cắt nào gắn đối tác gia công này trong mục đang chọn.
            </div>
          ) : (
            visibleLots.map(({ lc, matchedStages, isReceiving, tongSL, hoanThanhSL }) => {
              const orderBadge = ORDER_STATUS_BADGE[lc.trangThai || ""] || {
                label: lc.trangThai || "Đang xử lý",
                cls: "bg-slate-100 text-slate-700 border-slate-200",
              };
              const isExpanded = expandedLotId === lc.id;
              const pendingStageIds = matchedStages
                .filter((st) => st.trangThaiCD !== "hoan_thanh")
                .map((st) => st.id);
              const allStages = lc.phanCong || [];
              return (
                <div
                  key={lc.id}
                  onClick={() => setExpandedLotId(isExpanded ? null : lc.id)}
                  className={`rounded-2xl border p-3.5 transition cursor-pointer ${
                    isExpanded
                      ? "border-teal-500 bg-white dark:bg-slate-900 shadow-md"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-teal-300"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-extrabold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-2 py-0.5 rounded-lg">
                          {lc.id}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${orderBadge.cls}`}>
                          {orderBadge.label}
                        </span>
                        {isReceiving ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold">
                            Đang nhận gia công
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                            Đã xong khâu GC
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white mt-1.5 text-sm">
                        {lc.tenSP || lc.maSP || "Sản phẩm"}
                        {lc.maSP && lc.tenSP && (
                          <span className="ml-2 font-mono text-xs text-slate-500">({lc.maSP})</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                        {tongSL.toLocaleString("vi-VN")} SP
                      </div>
                      {hoanThanhSL > 0 && (
                        <div className="text-[11px] font-semibold text-emerald-600 tabular-nums">
                          Hoàn thành: {hoanThanhSL.toLocaleString("vi-VN")} SP
                        </div>
                      )}
                      {lc.hanHoanThanh && (
                        <div className="text-[11px] text-slate-500 mt-0.5">Hạn: {lc.hanHoanThanh}</div>
                      )}
                    </div>
                  </div>

                  {/* Matched stages + Quick actions */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {matchedStages.map((st, idx) => {
                        const stBadge = STAGE_STATUS_BADGE[st.trangThaiCD || ""] || {
                          label: st.trangThaiCD || "Chờ giao",
                          cls: "bg-slate-100 text-slate-600 border-slate-200",
                        };
                        const doneVal = st.soLuongDatCuoi ?? st.soLuongHoanThanh ?? 0;
                        return (
                          <div
                            key={`${st.id}-${idx}`}
                            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            <span className="font-bold text-slate-800 dark:text-slate-200">{st.tenCongDoan}</span>
                            <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${stBadge.cls}`}>
                              {stBadge.label}
                            </span>
                            {st.donGia > 0 && (
                              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                {st.donGia.toLocaleString("vi-VN")}₫/SP
                              </span>
                            )}
                            {doneVal > 0 && (
                              <span className="font-mono text-[11px] font-bold text-emerald-600">
                                ({doneVal.toLocaleString("vi-VN")} SP)
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {pendingStageIds.length > 0 && onCompleteStages && (
                        <button
                          type="button"
                          disabled={completingId === lc.id}
                          onClick={async () => {
                            if (!window.confirm(`Xác nhận xưởng ${dt.tenDonVi} đã giao về hoàn thành lệnh ${lc.id} (${tongSL.toLocaleString("vi-VN")} SP)?`)) return;
                            setCompletingId(lc.id);
                            try {
                              await onCompleteStages(lc.id, pendingStageIds, tongSL);
                            } finally {
                              setCompletingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {completingId === lc.id ? "Đang cập nhật..." : "Đã giao về hoàn thành"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedLotId(isExpanded ? null : lc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isExpanded ? "Thu gọn" : "Xem lô hàng"}
                      </button>
                      <Link
                        href="/lenh-cat"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-[11px] font-bold transition"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        Xem lệnh cắt
                      </Link>
                      <Link
                        href="/to-may-work"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[11px] font-bold transition"
                      >
                        <Shirt className="w-3.5 h-3.5" />
                        Gia công may
                      </Link>
                    </div>
                  </div>

                  {/* Expanded Lot Detail & Full Sewing/Outsource Stages */}
                  {isExpanded && (
                    <div
                      className="mt-3 pt-3 border-t border-dashed border-teal-200 dark:border-teal-800 space-y-3 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900 p-2.5">
                        <div>
                          <div className="text-[10px] text-slate-500">Thương hiệu / Loại</div>
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {lc.thuongHieu || "Polomimin"} · {lc.loaiLenh === "HangDat" ? "Hàng đặt" : "Hàng nhà"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Tỷ lệ size</div>
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {lc.tiLeSize || "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">SL đặt / thực tế</div>
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {(lc.tongSL || 0).toLocaleString("vi-VN")} / {(lc.tongSLThucTe || lc.tongSL || 0).toLocaleString("vi-VN")} SP
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Số màu</div>
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {(lc.dsMau || []).length} màu
                          </div>
                        </div>
                      </div>

                      {(lc.dsMau || []).length > 0 && (
                        <div>
                          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                            Màu sắc trong lô ({lc.dsMau.length} màu)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {lc.dsMau.map((m, mIdx) => {
                              const mauSL = m.slThucTe || m.slDuKien || 0;
                              return (
                                <span
                                  key={`${m.ten}-${mIdx}`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]"
                                >
                                  <b className="text-slate-800 dark:text-slate-100">{m.ten}</b>
                                  {m.maVai && <span className="font-mono text-slate-500">({m.maVai})</span>}
                                  {mauSL > 0 && (
                                    <span className="font-mono font-bold text-teal-700">
                                      · {mauSL.toLocaleString("vi-VN")} SP
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {allStages.length > 0 && (
                        <div>
                          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                            Chi tiết các khâu gia công may & sản xuất của lệnh {lc.id}
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="bg-slate-100 dark:bg-slate-800 text-left text-slate-600 dark:text-slate-300">
                                  <th className="px-2.5 py-1.5 font-bold">Công đoạn</th>
                                  <th className="px-2.5 py-1.5 font-bold">Xưởng / Người nhận</th>
                                  <th className="px-2.5 py-1.5 font-bold text-right">Đơn giá</th>
                                  <th className="px-2.5 py-1.5 font-bold text-right">SL xong</th>
                                  <th className="px-2.5 py-1.5 font-bold text-center">Trạng thái</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {allStages.map((st, sIdx) => {
                                  const stBadge = STAGE_STATUS_BADGE[st.trangThaiCD || ""] || {
                                    label: st.trangThaiCD || "Chờ giao",
                                    cls: "bg-slate-100 text-slate-600 border-slate-200",
                                  };
                                  const isCurrentPartner = matchedStages.some((ms) => ms.id === st.id);
                                  const doneQty = st.soLuongDatCuoi ?? st.soLuongHoanThanh ?? 0;
                                  return (
                                    <tr
                                      key={`${st.id}-${sIdx}`}
                                      className={isCurrentPartner ? "bg-teal-50/70 dark:bg-teal-950/30 font-semibold" : "bg-white dark:bg-slate-900"}
                                    >
                                      <td className="px-2.5 py-1.5 text-slate-800 dark:text-slate-200">
                                        {st.tenCongDoan}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                                        {st.nguoiTen || st.nguoiMa || "Chưa giao"}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-700 dark:text-slate-300">
                                        {st.donGia > 0 ? `${st.donGia.toLocaleString("vi-VN")}₫` : "—"}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right font-mono text-emerald-700 dark:text-emerald-300">
                                        {doneQty > 0 ? `${doneQty.toLocaleString("vi-VN")} SP` : "—"}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-center">
                                        <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${stBadge.cls}`}>
                                          {stBadge.label}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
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
