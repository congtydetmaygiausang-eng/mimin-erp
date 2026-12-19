"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Database,
  Users,
  Building2,
  Scissors,
  Hammer,
  Search,
  ArrowRight,
  TrendingUp,
  CreditCard,
  Phone,
  MapPin,
  ExternalLink,
  ShieldCheck,
  Award,
  Sparkles,
  Layers,
  ArrowUpRight,
} from "lucide-react";
import { DanhMucDuLieuTabs } from "@/components/danh-muc-tabs";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { useKhachHang } from "@/lib/data/khach-hang-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { useDoiTac } from "@/lib/data/doi-tac-store";
import { useCongNhanGiaCong } from "@/lib/data/cong-nhan-gia-cong";
import { formatVNDShort } from "@/lib/data/real-data";
import { useSession } from "@/components/session-provider";
import { canView, type Module } from "@/lib/permissions";
import { usePermissionRevision } from "@/lib/use-permission-revision";

export default function DanhMucDuLieuPage() {
  const { user } = useSession();
  usePermissionRevision();
  const canViewNhanSu = canView(user?.role, "nhan-su", user);
  const canViewKhachHang = canView(user?.role, "khach-hang", user);
  const canViewNcc = canView(user?.role, "nha-cung-cap", user);
  const { list: dsNhanSu } = useNhanSu();
  const { list: dsKhachHang } = useKhachHang();
  const { list: dsNCC } = useNhaCungCap();
  const { list: dsDoiTac } = useDoiTac();
  const { dsCongNhan } = useCongNhanGiaCong();

  const [search, setSearch] = useState("");

  // Thống kê tổng hợp
  const stats = useMemo(() => {
    const tongNV = dsNhanSu.length;
    const tongKH = dsKhachHang.length;
    const tongNCC = dsNCC.length;
    const tongDoiTac = dsDoiTac.length;
    const tongCongNhan = dsCongNhan.length;

    // Tổng công nợ nhà cung cấp
    const congNoNCC = dsNCC.reduce((s, x) => s + (Number(x.cong_no) || 0), 0);

    // Tổng công nợ khách hàng
    const congNoKH = dsKhachHang.reduce((s, x) => s + (Number(x.congNo) || 0), 0);

    return {
      tongNV,
      tongKH,
      tongNCC,
      tongDoiTac,
      tongCongNhan,
      congNoNCC,
      congNoKH,
      tongDoiTacToanBo: tongDoiTac + tongCongNhan,
    };
  }, [dsNhanSu, dsKhachHang, dsNCC, dsDoiTac, dsCongNhan]);

  // Danh sách các phân hệ trong Danh mục dữ liệu
  const modules = useMemo(() => {
    const items: Array<{
      id: string;
      permModule: Module;
      title: string;
      href: string;
      icon: typeof Users;
      badge: string;
      color: string;
      count: string;
      subtext: string;
      details: Array<{ label: string; value: string }>;
    }> = [
      {
        id: "nhan-su",
        permModule: "nhan-su",
        title: "Nhân Sự & Quản Lý Lao Động",
        href: "/nhan-su",
        icon: Users,
        badge: "Đội ngũ xưởng may",
        color: "from-teal-600 to-emerald-600",
        count: `${stats.tongNV} nhân sự`,
        subtext: "Phân bổ Tổ cắt, Tổ may, Khuy nút, Ủi, Đóng gói, QC & Kho vận",
        details: [
          { label: "Sản xuất trực tiếp", value: `${dsNhanSu.filter((n) => n.boPhan?.toLowerCase().includes("sản xuất") || n.chucVu?.toLowerCase().includes("may") || n.chucVu?.toLowerCase().includes("cắt")).length} người` },
          { label: "Đang làm việc", value: `${dsNhanSu.filter((n) => n.trangThai !== "nghi_viec").length} người` },
        ],
      },
      {
        id: "khach-hang",
        permModule: "khach-hang",
        title: "Khách Hàng & Hệ Thống Đại Lý Sỉ",
        href: "/khach-hang",
        icon: Users,
        badge: "Kênh tiêu thụ",
        color: "from-cyan-600 to-blue-600",
        count: `${stats.tongKH} đối tác`,
        subtext: "Khách sỉ, đại lý cấp 1, cấp 2, shop thời trang và khách xưởng may",
        details: [
          { label: "Công nợ gối đầu", value: formatVNDShort(stats.congNoKH) },
          { label: "Khách hàng VIP", value: `${dsKhachHang.filter((k) => (k.rating || 0) >= 4.5).length} đối tác` },
        ],
      },
      {
        id: "nha-cung-cap",
        permModule: "nha-cung-cap",
        title: "Nhà Cung Cấp & Chuỗi Cung Ứng",
        href: "/nha-cung-cap",
        icon: Building2,
        badge: "Nguyên phụ liệu",
        color: "from-emerald-600 to-teal-700",
        count: `${stats.tongNCC} nhà cung cấp`,
        subtext: "Đối tác sợi, dệt nhuộm, bo cổ dệt, phụ liệu may mặc, bao bì & nhãn mác",
        details: [
          { label: "Tổng công nợ", value: formatVNDShort(stats.congNoNCC) },
          { label: "Dệt / Nhuộm / Bo", value: `${dsNCC.filter((n) => n.loai?.toLowerCase().includes("dệt") || n.loai?.toLowerCase().includes("nhuộm") || n.loai?.toLowerCase().includes("bo")).length} NCC` },
        ],
      },
      {
        id: "doi-tac-gia-cong",
        permModule: "nha-cung-cap",
        title: "Đối Tác Gia Công Outside",
        href: "/doi-tac-gia-cong",
        icon: Scissors,
        badge: "35 Xưởng vệ tinh",
        color: "from-indigo-600 to-cyan-600",
        count: `${stats.tongDoiTac} xưởng gia công`,
        subtext: "Mạng lưới đối tác in/thêu, may quần, may áo tròn và may áo trụ ngoài",
        details: [
          { label: "In / Thêu / Dập", value: `${dsDoiTac.filter((d) => d.ma.startsWith("GC-IN-")).length} đối tác` },
          { label: "May thành phẩm", value: `${dsDoiTac.filter((d) => !d.ma.startsWith("GC-IN-")).length} xưởng` },
        ],
      },
      {
        id: "cong-nhan-gia-cong",
        permModule: "nha-cung-cap",
        title: "Công Nhân Gia Công Dự Phòng",
        href: "/cong-nhan-gia-cong",
        icon: Hammer,
        badge: "Thợ may tự do",
        color: "from-amber-600 to-orange-600",
        count: `${stats.tongCongNhan} thợ dự phòng`,
        subtext: "Lực lượng công nhân may tự do backup khi các xưởng chính thức quá tải",
        details: [
          { label: "Chuyên áo thun/cổ tròn", value: `${dsCongNhan.filter((c) => c.loaiHang?.includes("tròn")).length} người` },
          { label: "Đa dạng / Polo / Trụ", value: `${dsCongNhan.filter((c) => !c.loaiHang?.includes("tròn")).length} người` },
        ],
      },
      {
        id: "master-data",
        permModule: "nha-cung-cap",
        title: "Master Data Toàn Diện",
        href: "/master-data",
        icon: Database,
        badge: "Dữ liệu nguồn",
        color: "from-slate-700 to-slate-900",
        count: "Nguồn dùng chung",
        subtext: "Danh mục mã chuẩn, bảng tra cứu đối tác, liên kết kế hoạch & lệnh cắt",
        details: [
          { label: "Liên kết hệ thống", value: "Tự động 100%" },
          { label: "Đồng bộ Supabase", value: "Realtime" },
        ],
      },
    ];
    return items.filter((item) => canView(user?.role, item.permModule, user));
  }, [stats, dsNhanSu, dsKhachHang, dsNCC, dsDoiTac, dsCongNhan, user]);

  // Lọc theo search
  const filteredModules = useMemo(() => {
    if (!search.trim()) return modules;
    const q = search.trim().toLowerCase();
    return modules.filter((m) =>
      m.title.toLowerCase().includes(q) ||
      m.subtext.toLowerCase().includes(q) ||
      m.badge.toLowerCase().includes(q)
    );
  }, [modules, search]);

  return (
    <div className="space-y-6 animate-fade-in w-full max-w-full overflow-x-hidden pb-12">
      {/* 1. Thanh Tabs chuyển đổi nhanh */}
      <DanhMucDuLieuTabs />

      {/* 2. Header Banner Gradient Teal / Cyan chuẩn như tab Nhân Sự */}
      <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 rounded-3xl p-5 md:p-6 text-white shadow-lg border border-teal-600/30 relative overflow-hidden mb-5">
        <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-cyan-400/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-64 h-64 rounded-full bg-teal-400/15 blur-3xl pointer-events-none" />

        {/* Top row: Title + Badges */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-teal-600/30 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shadow-md border border-white/25 shrink-0">
              <Database className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-teal-900/50 text-teal-200 border border-teal-500/30">
                  Danh Mục Dữ Liệu Cốt Lõi
                </span>
                <span className="text-xs text-teal-100/90 font-medium">· MIMIN ERP System</span>
              </div>
              <h1 className="text-xl md:text-2xl font-black text-white tracking-tight mt-0.5">
                Trung Tâm Quản Trị Danh Mục Dữ Liệu
              </h1>
              <p className="text-xs text-teal-100/80 mt-0.5 hidden sm:block">
                Tổng hợp quản lý Nhân sự, Khách hàng sỉ, Nhà cung cấp phụ liệu, Xưởng gia công outside & Master Data nguồn
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3.5 py-1.5 rounded-xl bg-white/10 text-teal-100 text-xs font-bold border border-white/15 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-300" />
              Đồng bộ Realtime Supabase
            </span>
          </div>
        </div>

        {/* Bottom row: 4 Thẻ KPI Glassmorphism chuẩn tab Nhân Sự */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 pt-5 relative z-10">
          {/* Card 1: Nhân sự */}
          {canViewNhanSu && (
          <Link href="/nhan-su" className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm group">
            <div className="flex items-center justify-between text-teal-200 text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-teal-200" /> Hồ sơ nhân sự
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white/15 text-white border border-white/20">
                Xưởng may
              </span>
            </div>
            <div className="text-2xl font-black text-white mt-2 tabular-nums">
              {stats.tongNV} <span className="text-xs font-medium text-teal-200/90">nhân sự</span>
            </div>
            <div className="text-xs text-teal-100/75 mt-1 font-medium flex items-center justify-between">
              <span>Đội ngũ & Chấm công</span>
              <ArrowRight className="w-3.5 h-3.5 text-teal-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </div>
          </Link>
          )}

          {/* Card 2: Khách hàng */}
          {canViewKhachHang && (
          <Link href="/khach-hang" className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm group">
            <div className="flex items-center justify-between text-teal-200 text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-teal-200" /> Khách hàng sỉ
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white/15 text-white border border-white/20">
                Đại lý
              </span>
            </div>
            <div className="text-2xl font-black text-white mt-2 tabular-nums">
              {stats.tongKH} <span className="text-xs font-medium text-teal-200/90">đối tác</span>
            </div>
            <div className="text-xs text-teal-100/75 mt-1 font-medium flex items-center justify-between">
              <span>Nợ: {formatVNDShort(stats.congNoKH)}</span>
              <ArrowRight className="w-3.5 h-3.5 text-teal-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </div>
          </Link>
          )}

          {/* Card 3: Nhà cung cấp */}
          {canViewNcc && (
          <Link href="/nha-cung-cap" className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm group">
            <div className="flex items-center justify-between text-teal-200 text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-teal-200" /> Nhà cung cấp
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white/15 text-white border border-white/20">
                Vật tư
              </span>
            </div>
            <div className="text-2xl font-black text-white mt-2 tabular-nums">
              {stats.tongNCC} <span className="text-xs font-medium text-teal-200/90">đơn vị</span>
            </div>
            <div className="text-xs text-teal-100/75 mt-1 font-medium flex items-center justify-between">
              <span>Nợ: {formatVNDShort(stats.congNoNCC)}</span>
              <ArrowRight className="w-3.5 h-3.5 text-teal-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </div>
          </Link>
          )}

          {/* Card 4: Gia công Outside */}
          {canViewNcc && (
          <Link href="/doi-tac-gia-cong" className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm group">
            <div className="flex items-center justify-between text-teal-200 text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Scissors className="w-4 h-4 text-teal-200" /> Xưởng gia công
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white/15 text-white border border-white/20">
                Vệ tinh
              </span>
            </div>
            <div className="text-2xl font-black text-white mt-2 tabular-nums">
              {stats.tongDoiTacToanBo} <span className="text-xs font-medium text-teal-200/90">đối tác</span>
            </div>
            <div className="text-xs text-teal-100/75 mt-1 font-medium flex items-center justify-between">
              <span>{stats.tongDoiTac} xưởng + {stats.tongCongNhan} thợ phụ</span>
              <ArrowRight className="w-3.5 h-3.5 text-teal-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </div>
          </Link>
          )}
        </div>
      </div>

      {/* 3. Ô tìm kiếm danh mục nhanh */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm nhanh danh mục (ví dụ: Nhân sự, Khách hàng, Nhà cung cấp, Xưởng may, Master Data...)"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 font-medium"
          />
        </div>
        <div className="text-xs font-bold text-slate-500 shrink-0">
          Hiển thị <span className="text-teal-700 dark:text-teal-400 font-bold">{filteredModules.length}</span> danh mục quản trị
        </div>
      </div>

      {/* 4. Lưới các phân hệ Danh mục dữ liệu (Thẻ card cao cấp) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredModules.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm hover:shadow-xl hover:border-teal-500/50 dark:hover:border-teal-500/50 transition-all group flex flex-col justify-between relative overflow-hidden"
            >
              {/* Top gradient glow */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-teal-500 via-emerald-500 to-cyan-500 opacity-80 group-hover:opacity-100 transition-opacity" />

              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/70 flex items-center justify-center text-teal-700 dark:text-teal-300 shadow-xs group-hover:scale-105 transition-transform">
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {item.badge}
                  </span>
                </div>

                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                  {item.subtext}
                </p>

                {/* KPI mini details */}
                <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                  {item.details.map((d, idx) => (
                    <div key={idx} className="bg-slate-50/80 dark:bg-slate-800/50 p-2.5 rounded-xl border border-slate-200/50 dark:border-slate-700/50">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{d.label}</div>
                      <div className="text-sm font-black text-slate-800 dark:text-slate-200 mt-0.5">{d.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom CTA */}
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-400">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  {item.count}
                </span>
                <span className="flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  Truy cập quản lý <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
