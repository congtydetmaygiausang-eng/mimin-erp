"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { ShoppingCart, Plus, X } from "lucide-react";
import { toast } from "sonner";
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
  const [sortBy, setSortBy] = useState<OrderSortBy>("date_desc");
  const [listAllPeriods, setListAllPeriods] = useState(false);
  const [groupMode, setGroupMode] = useState<OrderGroupMode>("auto");
  // Tách riêng mặc định vào Polomimin để không cộng nhầm doanh thu với Man PJ
  const [brandFilter, setBrandFilter] = useState<BrandFilterMode>("Polomimin");
  const [granularity, setGranularity] = useState<TimeGranularity>("day");
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [specificDate, setSpecificDate] = useState<string | null>(null);
  const [donutMode, setDonutMode] = useState<DonutBreakdownMode>("auto");
  const hasInitializedPeriodRef = useRef(false);

  // Tự động neo tháng/năm thống kê về đơn hàng gần nhất CỦA ĐÚNG THƯƠNG HIỆU ĐANG XEM
  // để tránh đơn ở tháng khác của thương hiệu còn lại kéo sang tháng trống (0 đơn).
  useEffect(() => {
    if (hasInitializedPeriodRef.current || dsOrder.length === 0) return;
    const latest = findLatestPeriodForBrand({
      orders: dsOrder,
      brandFilter,
      khList,
      spList: dsSanPham,
    });
    if (latest) {
      setSelectedYear(latest.year);
      setSelectedMonth(latest.month);
      hasInitializedPeriodRef.current = true;
    }
  }, [dsOrder, brandFilter, khList, dsSanPham]);

  const handleChangeBrandFilter = (nextBrand: BrandFilterMode) => {
    setBrandFilter(nextBrand);
    if (listAllPeriods || dsOrder.length === 0) return;
    const hasInCurrentPeriod = hasOrdersInBrandPeriod({
      orders: dsOrder,
      brandFilter: nextBrand,
      granularity,
      year: selectedYear,
      month: selectedMonth,
      specificDate,
      khList,
      spList: dsSanPham,
    });
    if (!hasInCurrentPeriod) {
      const latest = findLatestPeriodForBrand({
        orders: dsOrder,
        brandFilter: nextBrand,
        khList,
        spList: dsSanPham,
      });
      if (latest) {
        setSpecificDate(null);
        setSelectedYear(latest.year);
        setSelectedMonth(latest.month);
      }
    }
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
    setSortBy("date_desc");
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
    </div>
  );
}
