"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  History,
  ShoppingBag,
  FileText,
  CreditCard,
  Search,
  X,
  Calendar,
  Building2,
  TrendingUp,
  Clock,
  ArrowUpRight,
  Filter,
  CheckCircle2,
  Package,
} from "lucide-react";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import { useSupplierRelations, EmptyRelationState } from "../supplier-relations";

type TimelineEvent = {
  id: string;
  type: "giao_dich" | "hop_dong" | "thanh_toan";
  date: string;
  title: string;
  supplier: string;
  detail: string;
  amount?: number;
  badge: string;
  badgeColor: string;
  icon: any;
  iconBg: string;
  link?: string;
};

export default function LichSuNccPage() {
  const { giaoDich, contracts, payments, suppliers } = useSupplierRelations();
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("ALL");

  // Tổng hợp tất cả sự kiện thành dòng thời gian chuẩn hóa
  const allEvents = useMemo<TimelineEvent[]>(() => {
    const list: TimelineEvent[] = [];

    // 1. Giao dịch mua hàng nhập kho
    giaoDich
      .filter((g) => g.loai === "NHAP")
      .forEach((g) => {
        list.push({
          id: `gd-${g.id}`,
          type: "giao_dich",
          date: g.ngay,
          title: `Nhập kho: ${g.tenVT}`,
          supplier: g.nguonNhap || "NCC vãng lai",
          detail: `Số lượng: ${g.soLuong.toLocaleString("vi-VN")} ${g.donVi} · Đơn vị nhập kho sản xuất`,
          amount: g.thanhTien,
          badge: "Nhập mua",
          badgeColor: "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200",
          icon: ShoppingBag,
          iconBg: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
          link: "/nha-cung-cap/giao-dich-mua",
        });
      });

    // 2. Ký hợp đồng
    contracts.forEach((c) => {
      list.push({
        id: `hd-${c.id}`,
        type: "hop_dong",
        date: c.ngayKy || c.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        title: `Ký kết hợp đồng: ${c.soHopDong}`,
        supplier: c.tenDoiTac || c.maNcc,
        detail: `${c.tenHopDong || "Hợp đồng cung ứng"} · Đại diện: ${c.daiDienBenB || "Chưa cập nhật"}`,
        amount: c.giaTri,
        badge: "Hợp đồng",
        badgeColor: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200",
        icon: FileText,
        iconBg: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
        link: "/nha-cung-cap/hop-dong",
      });
    });

    // 3. Thanh toán tiền NCC
    payments.forEach((p) => {
      const sup = suppliers.find((s) => s.ma_ncc === p.maNcc);
      list.push({
        id: `tt-${p.id}`,
        type: "thanh_toan",
        date: p.ngay,
        title: `Thanh toán: ${p.maChungTu || p.id}`,
        supplier: sup?.ten_ncc || p.maNcc,
        detail: `Hình thức: ${p.phuongThuc} · Nội dung: ${p.ghiChu || "Thanh toán công nợ"}`,
        amount: p.soTien,
        badge: "Chi tiền",
        badgeColor: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200",
        icon: CreditCard,
        iconBg: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
        link: "/nha-cung-cap/thanh-toan",
      });
    });

    // Sắp xếp ngày mới nhất lên đầu
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [giaoDich, contracts, payments, suppliers]);

  // Thống kê
  const stats = useMemo(() => {
    const total = allEvents.length;
    const gdCount = allEvents.filter((e) => e.type === "giao_dich").length;
    const hdCount = allEvents.filter((e) => e.type === "hop_dong").length;
    const ttCount = allEvents.filter((e) => e.type === "thanh_toan").length;
    return { total, gdCount, hdCount, ttCount };
  }, [allEvents]);

  // Lọc danh sách
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEvents.filter((e) => {
      const matchQ =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.supplier.toLowerCase().includes(q) ||
        e.detail.toLowerCase().includes(q) ||
        e.date.includes(q);

      const matchT = filterType === "ALL" || e.type === filterType;
      return matchQ && matchT;
    });
  }, [allEvents, search, filterType]);

  return (
    <div className="space-y-6 animate-fade-in pb-12 w-full max-w-full overflow-x-hidden">
      {/* ========================================================================= */}
      {/* 1. HERO COMMAND BANNER (THẺ XANH CHUẨN NHÂN SỰ)                            */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-white backdrop-blur-md border border-white/20">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                Quản Trị Chuỗi Cung Ứng · Nhật Ký Dòng Hoạt Động Đối Tác POLOMIMIN
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
                <History className="w-7 h-7 text-teal-200" />
                Lịch Sử Hoạt Động Nhà Cung Cấp
              </h1>
              <p className="text-xs md:text-sm text-teal-100 max-w-2xl leading-relaxed">
                Dòng thời gian tổng hợp các sự kiện giao dịch nhập mua hàng, ký kết hợp đồng và chi trả thanh toán công nợ.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 pt-1">
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5"><History className="w-4 h-4" /> Tổng sự kiện</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">Toàn bộ</span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">{stats.total} <span className="text-sm font-semibold text-teal-200">sự kiện</span></div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">Nhật ký chuỗi cung ứng</div>
            </div>

            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5"><ShoppingBag className="w-4 h-4 text-emerald-300" /> Phiếu nhập mua</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-medium border border-emerald-300/30">Nhập kho</span>
              </div>
              <div className="text-2xl font-black text-emerald-200 mt-2 tabular-nums">{stats.gdCount} <span className="text-sm font-semibold text-teal-200">phiếu</span></div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">Giao dịch nhập vải & phụ liệu</div>
            </div>

            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5"><FileText className="w-4 h-4 text-cyan-300" /> Hợp đồng ký kết</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">Pháp lý</span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">{stats.hdCount} <span className="text-sm font-semibold text-teal-200">hợp đồng</span></div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">Hồ sơ thỏa thuận hợp tác</div>
            </div>

            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5"><CreditCard className="w-4 h-4 text-amber-300" /> Đợt thanh toán</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-medium border border-amber-300/30">Giải ngân</span>
              </div>
              <div className="text-2xl font-black text-amber-200 mt-2 tabular-nums">{stats.ttCount} <span className="text-sm font-semibold text-teal-200">đợt</span></div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">Thanh toán công nợ NCC</div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. TÌM KIẾM & BỘ LỌC DÒNG THỜI GIAN */}
      <div className="card p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs space-y-3.5">
        <div className="relative w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600" />
          <input
            className="w-full pl-11 pr-10 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            placeholder="Tìm theo sự kiện, tên nhà cung cấp, nội dung giao dịch hoặc ngày..."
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
              { id: "ALL", label: "Tất cả sự kiện", count: stats.total },
              { id: "giao_dich", label: "Mua hàng nhập kho", count: stats.gdCount },
              { id: "hop_dong", label: "Hợp đồng đối tác", count: stats.hdCount },
              { id: "thanh_toan", label: "Thanh toán công nợ", count: stats.ttCount },
            ].map((tab) => {
              const active = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilterType(tab.id)}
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

          <span className="text-xs font-bold text-slate-500">
            Hiển thị: <b className="text-teal-700 font-mono">{filtered.length}</b> sự kiện
          </span>
        </div>
      </div>

      {/* 3. DÒNG THỜI GIAN HOẠT ĐỘNG (CHRONOLOGICAL TIMELINE) */}
      {filtered.length === 0 ? (
        <EmptyRelationState>Chưa có sự kiện hoạt động nào phù hợp điều kiện lọc.</EmptyRelationState>
      ) : (
        <div className="card p-6 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-sm">
          <div className="relative pl-6 sm:pl-8 space-y-6 before:absolute before:left-3 sm:before:left-4 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
            {filtered.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.id} className="relative group">
                  {/* Timeline Node Dot */}
                  <div
                    className={`absolute -left-6 sm:-left-8 top-1.5 w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-xs transition-transform group-hover:scale-110 ${item.iconBg}`}
                  >
                    <Icon className="w-3 h-3 sm:w-4 sm:h-4" />
                  </div>

                  {/* Event Card */}
                  <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs transition">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-400">{item.date}</span>
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] border ${item.badgeColor}`}>
                          {item.badge}
                        </span>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white">{item.title}</h3>
                      </div>

                      {item.amount !== undefined && item.amount > 0 && (
                        <span className="font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatVND(item.amount)}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                      Đối tác NCC: <b className="text-slate-900 dark:text-white font-bold">{item.supplier}</b>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.detail}</div>

                    {item.link && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex justify-end">
                        <Link
                          href={item.link}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-600 hover:text-teal-700"
                        >
                          Xem chi tiết phân hệ <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
