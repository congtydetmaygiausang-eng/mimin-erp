"use client";

import { useState, useMemo, useEffect } from "react";
import { ShoppingCart, Plus, X, CheckCircle2, ExternalLink, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { formatVNDShort } from "@/lib/data/real-data";
import { useDonHang, calcConLai } from "@/lib/data/don-hang-store";
import { useKhachHang } from "@/lib/data/khach-hang-store";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { usePhanCong } from "@/lib/data/cong-no-store";
import OrderFormModal from "@/components/order-detail/OrderFormModal";
import InvoicePrint from "@/components/order-detail/InvoicePrint";
import QuickPaymentModal from "@/components/order-detail/QuickPaymentModal";
import ShippingModal from "@/components/order-detail/ShippingModal";
import MeInvoicePublishModal from "@/components/order-detail/MeInvoicePublishModal";
import type { LoaiDonHang, Order, TepKhachHang, ThuongHieuOrder } from "@/components/order-detail/types";
import { TEP_KHACH_HANG_LABELS } from "@/components/order-detail/types";
import {
  detectTepKhachHang,
  detectThuongHieuOrder,
  splitOrderRevenueByBrand,
} from "@/components/order-detail/helpers";
import {
  computeOrderDashboardAnalytics,
  findLatestPeriodForBrand,
  hasOrdersInBrandPeriod,
  parseOrderDateParts,
  type BrandFilterMode,
  type DonutBreakdownMode,
  type TimeGranularity,
} from "./don-hang-analytics";
import {
  filterAndSortOrders,
  filterOrdersByBrandAndPeriod,
  formatIsoDateVN,
  groupOrdersByPeriod,
  summarizeOrdersList,
  type OrderGroupMode,
  type OrderSortBy,
  type PaymentFilterMode,
} from "./don-hang-list-utils";
import { DonHangAnalyticsDashboard } from "./components/DonHangAnalyticsDashboard";
import { DonHangReconciliationPanel } from "./components/DonHangReconciliationPanel";
import { DonHangOrderList } from "./components/DonHangOrderList";

type TrangThaiDH = Order["trangThai"];

export default function DonHangPage() {
  const { dsOrder, loading, themOrder, suaOrder, xoaOrder, themThanhToan, capNhatVanChuyen, doiTrangThai } = useDonHang();
  const { list: khList } = useKhachHang();
  const { dsSanPham } = useDanhMucSP();
  const { dsLenhCat } = useLenhCat();
  const { phanCong } = usePhanCong();
  
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | TrangThaiDH>("all");
  const [tepFilter, setTepFilter] = useState<"all" | TepKhachHang>("all");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilterMode>("all");
  const [loaiFilter, setLoaiFilter] = useState<"all" | LoaiDonHang>("all");
  const [salesFilter, setSalesFilter] = useState<"all" | string>("all");
  const [sortBy, setSortBy] = useState<OrderSortBy>("created_desc");
  // Mặc định luôn hiển thị những đơn mới nhất ở Bảng quản lý đơn hàng;
  // Kỳ thống kê phía trên luôn neo đúng Tháng hiện tại (có thể chuyển sang "Theo kỳ đang chọn" 1 chạm).
  const [listAllPeriods, setListAllPeriods] = useState(true);
  const [groupMode, setGroupMode] = useState<OrderGroupMode>("auto");
  // Tách riêng mặc định vào Polomimin để không cộng nhầm doanh thu với Man PJ
  const [brandFilter, setBrandFilter] = useState<BrandFilterMode>("Polomimin");
  const [granularity, setGranularity] = useState<TimeGranularity>("day");
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [specificDate, setSpecificDate] = useState<string | null>(null);
  const [donutMode, setDonutMode] = useState<DonutBreakdownMode>("auto");

  // Đơn hàng đến từ 🛒 Kho Sỉ POLOMIMIN & MAN PJ
  const [showKhoSiModal, setShowKhoSiModal] = useState(false);
  const [localKhoSiOrders, setLocalKhoSiOrders] = useState<Order[]>([]);

  useEffect(() => {
    const readLocalKhoSi = () => {
      try {
        const raw = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]") as Array<Record<string, unknown>>;
        const mapped: Order[] = raw.map((r) => ({
          id: String(r.id || ""),
          maDH: String(r.ma_dh || r.id || ""),
          ngayDat: String(r.ngay_dat || new Date().toISOString().slice(0, 10)),
          ngayGiao: "",
          khachHang: String(r.khach_hang || "Khách sỉ"),
          sdt: String(r.sdt || ""),
          diaChi: "",
          email: "",
          loaiDon: "ban-si",
          loaiDonHang: "ban-si",
          kenhBan: "kho-si-qr",
          sanPham: String(r.san_pham || ""),
          soLuong: Number(r.so_luong || 0),
          donGia: 0,
          thanhTien: Number(r.thanh_tien || 0),
          tongTien: Number(r.tong_tien || 0),
          tienCoc: Number(r.tien_coc || 0),
          tienCuoiKy: Number(r.tong_tien || 0),
          giamGia: 0,
          loHang: "",
          ghiChu: String(r.ghi_chu || ""),
          trangThai: (String(r.trang_thai || "Mới").toLowerCase() === "moi" ? "Mới" : String(r.trang_thai || "Mới")) as TrangThaiDH,
          items: Array.isArray(r.items)
            ? (r.items as Array<Record<string, unknown>>).map((it, idx) => ({
                id: String(it.id || `${r.id}-${idx}`),
                spId: String(it.sp_id || it.ma_sp || ""),
                spTen: String(it.sp_ten || it.ma_sp || ""),
                mauTen: String(it.mau_ten || ""),
                mauCode: String(it.mau_code || it.mau_ten || ""),
                size: String(it.size || `RI×${it.ri || 1}`),
                sku: String(it.sku || ""),
                soLuong: Number(it.so_luong || 0),
                donGia: Number(it.don_gia || 0),
                thanhTien: Number(it.thanh_tien || 0),
              }))
            : [],
          payments: [],
        }));
        setLocalKhoSiOrders(mapped);
      } catch {
        /* ignore */
      }
    };

    readLocalKhoSi();

    const onLocalOrder = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      readLocalKhoSi();
      if (detail) {
        toast.success(
          `🛒 Có đơn mới từ Kho Sỉ POLOMIMIN & MAN PJ: ${String(detail.ma_dh || detail.id)} — ${String(detail.khach_hang || "")}`,
          { duration: 7000 }
        );
      }
    };
    window.addEventListener("mimin-kho-si-order-created", onLocalOrder);

    let ch: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseEnabled && supabase) {
      ch = supabase
        .channel("don-hang-kho-si-realtime")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "don_hang" },
          (payload) => {
            const row = payload.new as Record<string, unknown> | undefined;
            if (!row) return;
            if (row.kenh_ban === "kho-si-qr" || String(row.ma_dh || "").startsWith("SI-")) {
              toast.success(
                `🛒 Đơn hàng mới từ Kho Sỉ POLOMIMIN & MAN PJ: ${String(row.ma_dh || row.id)} — ${String(row.khach_hang || "")} (${Number(row.tong_tien || 0).toLocaleString("vi-VN")}đ)`,
                { duration: 8000 }
              );
              readLocalKhoSi();
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener("mimin-kho-si-order-created", onLocalOrder);
      if (ch && supabase) void supabase.removeChannel(ch);
    };
  }, []);

  const khoSiOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of dsOrder) {
      if (o.kenhBan === "kho-si-qr" || String(o.maDH || "").startsWith("SI-")) {
        map.set(o.id, o);
      }
    }
    for (const o of localKhoSiOrders) {
      if (!map.has(o.id)) map.set(o.id, o);
    }
    return Array.from(map.values()).sort((a, b) => (b.ngayDat || "").localeCompare(a.ngayDat || ""));
  }, [dsOrder, localKhoSiOrders]);

  const moiKhoSiCount = useMemo(
    () => khoSiOrders.filter((o) => String(o.trangThai || "").toLowerCase() === "mới" || String(o.trangThai || "").toLowerCase() === "moi").length,
    [khoSiOrders]
  );

  const latestPeriodForBrand = useMemo(
    () =>
      findLatestPeriodForBrand({
        orders: dsOrder,
        brandFilter,
        khList,
        spList: dsSanPham,
      }),
    [dsOrder, brandFilter, khList, dsSanPham]
  );

  const hasAnyBrandOrdersInPeriod = useMemo(
    () =>
      brandFilter !== "all" &&
      hasOrdersInBrandPeriod({
        orders: dsOrder,
        brandFilter: "all",
        granularity,
        year: selectedYear,
        month: selectedMonth,
        specificDate,
        khList,
        spList: dsSanPham,
      }),
    [dsOrder, brandFilter, granularity, selectedYear, selectedMonth, specificDate, khList, dsSanPham]
  );

  const handleChangeBrandFilter = (nextBrand: BrandFilterMode) => {
    setBrandFilter(nextBrand);
  };
  
  const [showForm, setShowForm] = useState<{ mode: "add" | "edit"; dh?: Order } | null>(null);
  const [showPayment, setShowPayment] = useState<Order | null>(null);
  const [showShipping, setShowShipping] = useState<Order | null>(null);
  const [showInvoice, setShowInvoice] = useState<Order | null>(null);
  const [showMeInvoice, setShowMeInvoice] = useState<{order: Order, provider: "misa" | "wininvoice"} | null>(null);

  const analytics = useMemo(
    () =>
      computeOrderDashboardAnalytics({
        orders: dsOrder,
        khList,
        spList: dsSanPham,
        brandFilter,
        granularity,
        year: selectedYear,
        month: selectedMonth,
        specificDate,
        donutMode,
      }),
    [dsOrder, khList, dsSanPham, brandFilter, granularity, selectedYear, selectedMonth, specificDate, donutMode]
  );

  // Danh sách đơn theo Thương hiệu + Kỳ thời gian (mặc định tách đúng Tháng/Năm hoặc Ngày đang chọn)
  const dsTheoThuongHieuVaKy = useMemo(
    () =>
      filterOrdersByBrandAndPeriod({
        orders: dsOrder,
        khList,
        spList: dsSanPham,
        brandFilter,
        listAllPeriods,
        granularity,
        year: selectedYear,
        month: selectedMonth,
        specificDate,
      }),
    [dsOrder, khList, dsSanPham, brandFilter, listAllPeriods, granularity, selectedYear, selectedMonth, specificDate]
  );

  // KPI tóm tắt khớp chính xác theo kỳ & thương hiệu đang xem
  const periodBannerSummary = useMemo(
    () => summarizeOrdersList({ orders: dsTheoThuongHieuVaKy, brandFilter, khList, spList: dsSanPham }),
    [dsTheoThuongHieuVaKy, brandFilter, khList, dsSanPham]
  );
  const tongDH = periodBannerSummary.validOrderCount;
  const tongDoanhThu = periodBannerSummary.totalRevenue;
  const tongCoc = periodBannerSummary.totalPaid;
  const conLai = periodBannerSummary.totalDebt;
  const tyLeThu = tongDoanhThu > 0 ? Math.min(100, Math.round((tongCoc / tongDoanhThu) * 100)) : 0;
  const dsDangSX = dsTheoThuongHieuVaKy.filter((d) => d.trangThai === "Đang SX" || d.trangThai === "Đã duyệt");

  const dsSapGiao = dsTheoThuongHieuVaKy.filter((d) => {
    const today = new Date();
    const ngayGiao = new Date(d.ngayGiao);
    const diff = (ngayGiao.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
    return d.trangThai !== "Đã giao" && d.trangThai !== "Hủy" && diff <= 7 && diff >= 0;
  });

  // Số lượng đơn theo từng tệp khách hàng (trong phạm vi thương hiệu + kỳ đang chọn)
  const tepCounts = useMemo(() => {
    let countDat = 0;
    let countBan = 0;
    let countSX = 0;
    for (const d of dsTheoThuongHieuVaKy) {
      const tep = detectTepKhachHang(d, khList);
      if (tep === "don-hang-dat") countDat++;
      else if (tep === "don-ban-khach") countBan++;
      else if (tep === "don-san-xuat") countSX++;
    }
    return {
      all: dsTheoThuongHieuVaKy.length,
      "don-hang-dat": countDat,
      "don-ban-khach": countBan,
      "don-san-xuat": countSX,
    };
  }, [dsTheoThuongHieuVaKy, khList]);

  // Danh sách đơn theo tệp đang chọn (dùng cho đếm số lượng từng trạng thái)
  const dsTheoTep = useMemo(() => {
    if (tepFilter === "all") return dsTheoThuongHieuVaKy;
    return dsTheoThuongHieuVaKy.filter((d) => detectTepKhachHang(d, khList) === tepFilter);
  }, [dsTheoThuongHieuVaKy, tepFilter, khList]);

  const statusCounts = useMemo(() => {
    const counts: Record<"all" | TrangThaiDH, number> = {
      all: dsTheoTep.length,
      "Mới": 0,
      "Đã duyệt": 0,
      "Đang SX": 0,
      "Hoàn thành": 0,
      "Đã giao": 0,
      "Hủy": 0,
    };
    for (const d of dsTheoTep) {
      if (d.trangThai in counts) counts[d.trangThai] += 1;
    }
    return counts;
  }, [dsTheoTep]);

  const salesOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of dsOrder) {
      const name = (d.nguoiBan || "").trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [dsOrder]);

  // Lọc đa chiều & sắp xếp danh sách đơn hàng
  const filtered = useMemo(
    () =>
      filterAndSortOrders({
        orders: dsOrder,
        khList,
        spList: dsSanPham,
        brandFilter,
        listAllPeriods,
        granularity,
        year: selectedYear,
        month: selectedMonth,
        specificDate,
        tepFilter,
        statusFilter: filter,
        paymentFilter,
        loaiFilter,
        salesFilter,
        search,
        sortBy,
      }),
    [
      dsOrder,
      khList,
      dsSanPham,
      brandFilter,
      listAllPeriods,
      granularity,
      selectedYear,
      selectedMonth,
      specificDate,
      tepFilter,
      filter,
      paymentFilter,
      loaiFilter,
      salesFilter,
      search,
      sortBy,
    ]
  );

  const orderGroups = useMemo(
    () =>
      groupOrdersByPeriod({
        orders: filtered,
        groupMode,
        granularity,
        listAllPeriods,
        brandFilter,
        khList,
        spList: dsSanPham,
        sortBy,
      }),
    [filtered, groupMode, granularity, listAllPeriods, brandFilter, khList, dsSanPham, sortBy]
  );

  const allPeriodsMatchedCount = useMemo(() => {
    if (listAllPeriods || filtered.length > 0 || dsOrder.length === 0) return 0;
    return filterAndSortOrders({
      orders: dsOrder,
      khList,
      spList: dsSanPham,
      brandFilter,
      listAllPeriods: true,
      granularity,
      year: selectedYear,
      month: selectedMonth,
      specificDate: null,
      tepFilter,
      statusFilter: filter,
      paymentFilter,
      loaiFilter,
      salesFilter,
      search,
      sortBy,
    }).length;
  }, [
    listAllPeriods,
    filtered.length,
    dsOrder,
    khList,
    dsSanPham,
    brandFilter,
    granularity,
    selectedYear,
    selectedMonth,
    tepFilter,
    filter,
    paymentFilter,
    loaiFilter,
    salesFilter,
    search,
    sortBy,
  ]);

  const handleResetFilters = () => {
    setSearch("");
    setFilter("all");
    setTepFilter("all");
    setPaymentFilter("all");
    setLoaiFilter("all");
    setSalesFilter("all");
    setSortBy("created_desc");
    setSpecificDate(null);
    setListAllPeriods(false);
  };

  const handleCycleTep = (dh: Order, e: React.MouseEvent) => {
    e.stopPropagation();
    const orderFlow: TepKhachHang[] = ["don-ban-khach", "don-hang-dat", "don-san-xuat"];
    const currentTep = detectTepKhachHang(dh, khList);
    const currIdx = orderFlow.indexOf(currentTep);
    const nextTep = orderFlow[(currIdx + 1) % orderFlow.length];
    suaOrder(dh.id, { tepKhachHang: nextTep });
    toast.success(`Đơn ${dh.maDH}: đã chuyển sang "${TEP_KHACH_HANG_LABELS[nextTep]}"`);
  };

  const handleToggleThuongHieu = (dh: Order, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentBrand = detectThuongHieuOrder(dh, khList, dsSanPham);
    const nextBrand: ThuongHieuOrder = currentBrand === "Polomimin" ? "ManPJ" : "Polomimin";
    suaOrder(dh.id, { thuongHieu: nextBrand });
    toast.success(`Đơn ${dh.maDH}: đã chuyển sang thương hiệu "${nextBrand === "ManPJ" ? "Man PJ" : "Polomimin"}"`);
  };

  const filteredSummary = useMemo(
    () => summarizeOrdersList({ orders: filtered, brandFilter, khList, spList: dsSanPham }),
    [filtered, brandFilter, khList, dsSanPham]
  );

  const handleSaveForm = (order: Order) => {
    if (showForm?.mode === "add") {
      themOrder(order);
      toast.success(`Đã tạo đơn hàng: ${order.maDH}`);
    } else if (showForm?.mode === "edit") {
      suaOrder(order.id, order);
      toast.success(`Đã cập nhật: ${order.maDH}`);
    }

    // Đồng bộ kỳ & bộ lọc về đúng đơn vừa lưu để nhân sự/admin thấy ngay ở danh sách phía dưới
    const parsedSavedDate = parseOrderDateParts(order.ngayDat);
    if (parsedSavedDate) {
      setSpecificDate(null);
      setSelectedYear(parsedSavedDate.year);
      setSelectedMonth(parsedSavedDate.month);
    }
    if (brandFilter !== "all") {
      const split = splitOrderRevenueByBrand(order, khList, dsSanPham);
      const savedBrand = detectThuongHieuOrder(order, khList, dsSanPham);
      const matchesActiveBrand =
        split.isMixedBrand ||
        (brandFilter === "Polomimin" ? split.polomiminRevenue > 0 || savedBrand === "Polomimin" : split.manpjRevenue > 0 || savedBrand === "ManPJ");
      if (!matchesActiveBrand) {
        setBrandFilter(savedBrand);
      }
    }
    setShowForm(null);
  };

  const handleDelete = (dh: Order) => {
    if (confirm(`Xoá đơn hàng "${dh.maDH}"?`)) {
      xoaOrder(dh.id);
      toast.success(`Đã xoá: ${dh.maDH}`);
    }
  };

  const handleAdvanceStatus = (dh: Order) => {
    const flow: TrangThaiDH[] = ["Mới", "Đã duyệt", "Đang SX", "Hoàn thành", "Đã giao"];
    const idx = flow.indexOf(dh.trangThai);
    if (idx < 0 || idx >= flow.length - 1) {
      toast.info("Đơn hàng đã ở trạng thái cuối");
      return;
    }
    const newTrangThai = flow[idx + 1];
    // Đổi trạng thái tay ở đây KHÔNG đụng đến công nợ/thanh toán (chỉ themThanhToan
    // mới trừ công nợ). Cảnh báo để không hiểu nhầm "Hoàn thành" = đã thu đủ tiền.
    const conLai = calcConLai(dh);
    if (newTrangThai === "Hoàn thành" && conLai > 0) {
      toast.warning(
        `Đơn ${dh.maDH} còn nợ ${formatVNDShort(conLai)} chưa thu. Đánh dấu "Hoàn thành" không tự trừ công nợ khách hàng - chỉ ghi nhận thanh toán mới trừ.`,
        { duration: 8000 }
      );
    }
    doiTrangThai(dh.id, newTrangThai);
    toast.success(`Đã chuyển: ${dh.trangThai} → ${newTrangThai}`);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* HEADER BANNER */}
      <div className="relative overflow-hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 transition-all">
        {/* Glow ambient background accents */}
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-teal-500/10 dark:bg-teal-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-64 h-64 bg-cyan-500/10 dark:bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                Hệ thống Quản lý Đơn hàng MIMIN
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-brand-600 bg-brand-50 border border-brand-200 animate-pulse">
                  <span className="w-3.5 h-3.5 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
                  Đang đồng bộ...
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-teal-600 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-teal-500/20">
                <ShoppingCart className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                  Đơn hàng & Doanh số
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  Theo dõi đơn hàng, dòng tiền thực thu và công nợ khách hàng theo thời gian thực
                </p>
              </div>
            </div>

            {/* Quick summary badges */}
            <div className="flex flex-wrap items-center gap-2 pt-1 font-sans tabular-nums">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {brandFilter === "Polomimin" ? "Polomimin" : brandFilter === "ManPJ" ? "Man PJ" : "2 Thương hiệu"} ·{" "}
                {listAllPeriods
                  ? "Tất cả tháng"
                  : specificDate
                    ? formatIsoDateVN(specificDate)
                    : granularity === "day"
                      ? `T${String(selectedMonth).padStart(2, "0")}/${selectedYear}`
                      : `Năm ${selectedYear}`}
                : {tongDH} đơn
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Doanh thu: {formatVNDShort(tongDoanhThu)}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                Đã thu: {formatVNDShort(tongCoc)} ({tyLeThu}%)
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                Còn thiếu: {formatVNDShort(conLai)}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                Đang SX: {dsDangSX.length} · Sắp giao: {dsSapGiao.length}
              </span>
              {tepFilter !== "all" && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  Lọc tệp: {TEP_KHACH_HANG_LABELS[tepFilter]}
                </span>
              )}
              {specificDate && (
                <button
                  type="button"
                  onClick={() => setSpecificDate(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200 transition"
                >
                  Ngày {specificDate} <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowKhoSiModal(true)}
              className="relative inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-emerald-50 text-[#0A4F3C] border-2 border-[#0A4F3C]/25 font-extrabold text-sm shadow-sm hover:shadow transition-all cursor-pointer"
            >
              <span>🛒 Kho Sỉ POLOMIMIN &amp; MAN PJ</span>
              {khoSiOrders.length > 0 && (
                <span
                  className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-black ${
                    moiKhoSiCount > 0
                      ? "bg-rose-600 text-white animate-pulse"
                      : "bg-[#0A4F3C] text-white"
                  }`}
                >
                  {moiKhoSiCount > 0 ? `${moiKhoSiCount} mới` : khoSiOrders.length}
                </span>
              )}
            </button>

            <button
              onClick={() =>
                setShowForm({
                  mode: "add",
                })
              }
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-teal-600 via-teal-500 to-cyan-600 hover:from-teal-700 hover:via-teal-600 hover:to-cyan-700 text-white font-bold text-sm sm:text-base shadow-lg shadow-teal-500/25 hover:shadow-teal-500/40 hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.5]" />
              Tạo đơn hàng mới
            </button>
          </div>
        </div>
      </div>

      {/* PHÂN TÁCH POLOMIMIN vs MAN PJ & DASHBOARD THỐNG KÊ TIKTOK SHOP SELLER (NGÀY / THÁNG / NĂM) */}
      <DonHangAnalyticsDashboard
        analytics={analytics}
        brandFilter={brandFilter}
        onChangeBrandFilter={handleChangeBrandFilter}
        granularity={granularity}
        onChangeGranularity={setGranularity}
        year={selectedYear}
        onChangeYear={setSelectedYear}
        month={selectedMonth}
        onChangeMonth={setSelectedMonth}
        specificDate={specificDate}
        onChangeSpecificDate={setSpecificDate}
        donutMode={donutMode}
        onChangeDonutMode={setDonutMode}
        latestPeriodForBrand={latestPeriodForBrand}
        hasAnyBrandOrdersInPeriod={hasAnyBrandOrdersInPeriod}
      />

      {/* BẢNG ĐỐI SOÁT 2 THƯƠNG HIỆU: PHÍ ERP MAN PJ (1 SP) + NVL + GIA CÔNG + BÁN CHÉO */}
      <DonHangReconciliationPanel
        orders={dsOrder}
        lenhCats={dsLenhCat}
        phanCongList={phanCong}
        khList={khList}
        spList={dsSanPham}
        granularity={granularity}
        year={selectedYear}
        month={selectedMonth}
        specificDate={specificDate}
      />

      {/* BẢNG QUẢN LÝ ĐƠN HÀNG CHIA THEO NGÀY / THÁNG / NĂM CHUẨN TIKTOK SHOP SELLER */}
      <DonHangOrderList
        groups={orderGroups}
        totalMatchedCount={filtered.length}
        allPeriodsMatchedCount={allPeriodsMatchedCount}
        summary={filteredSummary}
        tepCounts={tepCounts}
        statusCounts={statusCounts}
        salesOptions={salesOptions}
        availableYears={analytics.availableYears}
        brandFilter={brandFilter}
        listAllPeriods={listAllPeriods}
        onChangeListAllPeriods={setListAllPeriods}
        granularity={granularity}
        onChangeGranularity={setGranularity}
        year={selectedYear}
        onChangeYear={setSelectedYear}
        month={selectedMonth}
        onChangeMonth={setSelectedMonth}
        specificDate={specificDate}
        onChangeSpecificDate={setSpecificDate}
        groupMode={groupMode}
        onChangeGroupMode={setGroupMode}
        tepFilter={tepFilter}
        onChangeTepFilter={setTepFilter}
        statusFilter={filter}
        onChangeStatusFilter={setFilter}
        paymentFilter={paymentFilter}
        onChangePaymentFilter={setPaymentFilter}
        loaiFilter={loaiFilter}
        onChangeLoaiFilter={setLoaiFilter}
        salesFilter={salesFilter}
        onChangeSalesFilter={setSalesFilter}
        search={search}
        onChangeSearch={setSearch}
        sortBy={sortBy}
        onChangeSortBy={setSortBy}
        onResetFilters={handleResetFilters}
        khList={khList}
        spList={dsSanPham}
        allOrders={dsOrder}
        onToggleBrand={handleToggleThuongHieu}
        onCycleTep={handleCycleTep}
        onAdvanceStatus={handleAdvanceStatus}
        onPrintInvoice={(dh) => setShowInvoice(dh)}
        onRecordPayment={(dh) => setShowPayment(dh)}
        onUpdateShipping={(dh) => setShowShipping(dh)}
        onPublishMeInvoice={(dh, provider) => setShowMeInvoice({ order: dh, provider })}
        onEdit={(dh) => setShowForm({ mode: "edit", dh })}
        onDelete={handleDelete}
      />
      {/* Modals */}
      {showForm && (
        <OrderFormModal
          open={!!showForm}
          initial={showForm.dh}
          isNewOrder={showForm.mode === "add"}
          onClose={() => setShowForm(null)}
          onSave={handleSaveForm}
        />
      )}

      {showPayment && (
        <QuickPaymentModal
          order={showPayment}
          onClose={() => setShowPayment(null)}
          onSave={(payment) => {
            themThanhToan(showPayment.id, payment);
            toast.success("Đã ghi nhận thanh toán");
            setShowPayment(null);
          }}
        />
      )}

      {showShipping && (
        <ShippingModal
          order={showShipping}
          onClose={() => setShowShipping(null)}
          onSave={(shipping) => {
            capNhatVanChuyen(showShipping.id, shipping);
            toast.success("Đã cập nhật vận chuyển");
            setShowShipping(null);
          }}
        />
      )}

      {showInvoice && (
        <InvoicePrint
          order={showInvoice}
          spList={dsSanPham}
          lenhCatList={dsLenhCat}
          onClose={() => setShowInvoice(null)}
        />
      )}

      {showMeInvoice && (
        <MeInvoicePublishModal
          order={showMeInvoice.order}
          defaultProvider={showMeInvoice.provider}
          onClose={() => setShowMeInvoice(null)}
          onSuccess={() => {
            // Optional: refresh data
          }}
        />
      )}

      {/* MODAL THÔNG BÁO ĐƠN VỀ TỪ 🛒 KHO SỈ POLOMIMIN & MAN PJ */}
      {showKhoSiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full max-h-[88vh] overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
            <div className="bg-gradient-to-r from-[#062E22] to-[#0A4F3C] px-5 py-4 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base md:text-lg font-black">
                  🛒 Đơn hàng về từ Kho Sỉ POLOMIMIN &amp; MAN PJ
                </h3>
                <p className="text-xs text-emerald-200">
                  Tổng {khoSiOrders.length} đơn · {moiKhoSiCount} đơn mới chờ tiếp nhận
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/brand"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Mở Kho Sỉ
                </a>
                <button
                  type="button"
                  onClick={() => setShowKhoSiModal(false)}
                  className="rounded-xl bg-white/15 hover:bg-white/25 p-1.5 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 md:p-5 overflow-y-auto space-y-3 bg-slate-50 dark:bg-slate-950/40">
              {khoSiOrders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  Chưa có đơn hàng nào gửi về từ Kho Sỉ POLOMIMIN &amp; MAN PJ.
                </div>
              ) : (
                khoSiOrders.map((ord) => {
                  const inMainStore = dsOrder.some((x) => x.id === ord.id);
                  const isMoi = String(ord.trangThai || "").toLowerCase() === "mới" || String(ord.trangThai || "").toLowerCase() === "moi";
                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-sm text-[#0A4F3C]">{ord.maDH}</span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border ${
                                isMoi
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                              }`}
                            >
                              {ord.trangThai}
                            </span>
                            <span className="text-[11px] text-slate-400">{ord.ngayDat}</span>
                          </div>
                          <div className="text-sm font-bold text-slate-900 mt-1">
                            {ord.khachHang} {ord.sdt ? `· ${ord.sdt}` : ""}
                          </div>
                          {ord.ghiChu && (
                            <div className="text-xs text-slate-500">{ord.ghiChu}</div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-base font-black text-[#0A4F3C]">
                            {(Number(ord.tongTien) || 0).toLocaleString("vi-VN")}đ
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {ord.soLuong || ord.items.reduce((s, i) => s + (i.soLuong || 0), 0)} cái
                          </div>
                        </div>
                      </div>

                      {ord.items.length > 0 && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-1 text-xs">
                          {ord.items.map((it, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2">
                              <span className="text-slate-700 truncate">
                                <b>{it.spId || it.spTen}</b> · {it.mauTen} · {it.soLuong} cái
                              </span>
                              <span className="font-mono font-bold text-slate-800 shrink-0">
                                {(Number(it.thanhTien) || 0).toLocaleString("vi-VN")}đ
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const approvedOrder: Order = { ...ord, trangThai: "Đã duyệt" };
                            if (!inMainStore) {
                              themOrder(approvedOrder);
                            } else if (isMoi) {
                              doiTrangThai(ord.id, "Đã duyệt");
                            }
                            try {
                              const raw = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]") as Array<Record<string, unknown>>;
                              const nextRaw = raw.map((x) => (x.id === ord.id ? { ...x, trang_thai: "Đã duyệt" } : x));
                              localStorage.setItem("mimin_don_hang_si_v1", JSON.stringify(nextRaw));
                              setLocalKhoSiOrders((prev) => prev.map((x) => (x.id === ord.id ? approvedOrder : x)));
                            } catch { /* ignore */ }
                            toast.success(`Đã tạo đơn ${ord.maDH} & mở phiếu in!`);
                            setShowKhoSiModal(false);
                            setShowInvoice(approvedOrder);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {isMoi || !inMainStore ? "Tạo đơn & In phiếu" : "In phiếu"}
                        </button>
                        {isMoi && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!inMainStore) {
                                themOrder({ ...ord, trangThai: "Đã duyệt" });
                              } else {
                                doiTrangThai(ord.id, "Đã duyệt");
                              }
                              try {
                                const raw = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]") as Array<Record<string, unknown>>;
                                const nextRaw = raw.map((x) => (x.id === ord.id ? { ...x, trang_thai: "Đã duyệt" } : x));
                                localStorage.setItem("mimin_don_hang_si_v1", JSON.stringify(nextRaw));
                                setLocalKhoSiOrders((prev) => prev.map((x) => (x.id === ord.id ? { ...x, trangThai: "Đã duyệt" } : x)));
                              } catch { /* ignore */ }
                              toast.success(`Đã tiếp nhận & duyệt đơn ${ord.maDH}!`);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Tiếp nhận &amp; Duyệt đơn
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowKhoSiModal(false);
                            setShowForm({ mode: "edit", dh: ord });
                          }}
                          className="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Xem / Chỉnh sửa
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
