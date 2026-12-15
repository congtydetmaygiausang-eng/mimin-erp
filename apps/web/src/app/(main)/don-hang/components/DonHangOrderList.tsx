"use client";

import React, { useState } from "react";
import {
  ArrowUpDown,
  Calendar,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Edit2,
  Factory,
  FileText,
  Filter,
  Layers,
  MapPin,
  Package,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  Truck,
  User as UserIcon,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import type { KhachHangUI } from "@/lib/data/khach-hang-store";
import { BrandLogoBadge } from "@/components/ui/BrandLogoBadge";
import type {
  LoaiDonHang,
  Order,
  OrderStatus,
  TepKhachHang,
  TrangThaiThanhToan,
} from "@/components/order-detail/types";
import {
  LOAI_DON_HANG_LABELS,
  PHUONG_THUC_VAN_CHUYEN_LABELS,
  TEP_KHACH_HANG_LABELS,
  TRANG_THAI_THANH_TOAN_LABELS,
  TRANG_THAI_VAN_CHUYEN_LABELS,
} from "@/components/order-detail/types";
import {
  detectOrderItemBrand,
  detectTepKhachHang,
  detectThuongHieuOrder,
  type ProductBrandLookup,
} from "@/components/order-detail/helpers";
import type { BrandFilterMode, TimeGranularity } from "../don-hang-analytics";
import { parseOrderDateParts } from "../don-hang-analytics";
import {
  formatIsoDateVN,
  getOrderFinancialBreakdown,
  groupOrderItemsForDisplay,
  resolveEffectiveGroupMode,
  resolveOrderPaymentState,
  type OrderDateGroup,
  type OrderGroupMode,
  type OrderSortBy,
  type PaymentFilterMode,
} from "../don-hang-list-utils";
import {
  calcOrderCompanyVatSupportAmount,
  getCustomerVatCreditSummary,
} from "@/components/order-detail/vat-credit-utils";

interface DonHangOrderListProps {
  groups: OrderDateGroup[];
  totalMatchedCount: number;
  allPeriodsMatchedCount?: number;
  summary: {
    orderCount: number;
    validOrderCount: number;
    totalQty: number;
    totalRevenue: number;
    totalPaid: number;
    totalDebt: number;
  };
  tepCounts: {
    all: number;
    "don-hang-dat": number;
    "don-ban-khach": number;
    "don-san-xuat": number;
  };
  statusCounts: Record<"all" | OrderStatus, number>;
  salesOptions: string[];
  availableYears: number[];
  brandFilter: BrandFilterMode;
  listAllPeriods: boolean;
  onChangeListAllPeriods: (v: boolean) => void;
  granularity: TimeGranularity;
  onChangeGranularity: (g: TimeGranularity) => void;
  year: number;
  onChangeYear: (y: number) => void;
  month: number;
  onChangeMonth: (m: number) => void;
  specificDate: string | null;
  onChangeSpecificDate: (d: string | null) => void;
  groupMode: OrderGroupMode;
  onChangeGroupMode: (m: OrderGroupMode) => void;
  tepFilter: "all" | TepKhachHang;
  onChangeTepFilter: (t: "all" | TepKhachHang) => void;
  statusFilter: "all" | OrderStatus;
  onChangeStatusFilter: (s: "all" | OrderStatus) => void;
  paymentFilter: PaymentFilterMode;
  onChangePaymentFilter: (p: PaymentFilterMode) => void;
  loaiFilter: "all" | LoaiDonHang;
  onChangeLoaiFilter: (l: "all" | LoaiDonHang) => void;
  salesFilter: "all" | string;
  onChangeSalesFilter: (s: "all" | string) => void;
  search: string;
  onChangeSearch: (q: string) => void;
  sortBy: OrderSortBy;
  onChangeSortBy: (s: OrderSortBy) => void;
  onResetFilters: () => void;
  khList: KhachHangUI[];
  spList: ProductBrandLookup[];
  allOrders?: Order[];
  onToggleBrand: (dh: Order, e: React.MouseEvent) => void;
  onCycleTep: (dh: Order, e: React.MouseEvent) => void;
  onAdvanceStatus: (dh: Order) => void;
  onPrintInvoice: (dh: Order) => void;
  onRecordPayment: (dh: Order) => void;
  onUpdateShipping: (dh: Order) => void;
  onPublishMeInvoice: (dh: Order, provider: "misa" | "wininvoice") => void;
  onEdit: (dh: Order) => void;
  onDelete: (dh: Order) => void;
}

const TRANG_THAI_STYLE: Record<
  OrderStatus,
  { color: string; bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  "Mới": { color: "text-sky-700 dark:text-sky-300", bg: "bg-sky-500/15", icon: Plus },
  "Đã duyệt": { color: "text-violet-700 dark:text-violet-300", bg: "bg-violet-500/15", icon: CheckCircle2 },
  "Đang SX": { color: "text-amber-700 dark:text-amber-300", bg: "bg-amber-500/15", icon: Clock },
  "Hoàn thành": { color: "text-emerald-700 dark:text-emerald-300", bg: "bg-emerald-500/15", icon: CheckCircle2 },
  "Đã giao": { color: "text-green-700 dark:text-green-300", bg: "bg-green-500/15", icon: CheckCircle2 },
  "Hủy": { color: "text-red-700 dark:text-red-300", bg: "bg-red-500/15", icon: X },
};

const TEP_STYLE: Record<
  TepKhachHang,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string; bg: string; border: string }
> = {
  "don-hang-dat": {
    label: "Đơn hàng đặt",
    icon: ClipboardList,
    color: "text-purple-700 dark:text-purple-300",
    bg: "bg-purple-500/10 dark:bg-purple-950/40",
    border: "border-purple-200 dark:border-purple-800",
  },
  "don-ban-khach": {
    label: "Đơn bán khách",
    icon: ShoppingBag,
    color: "text-sky-700 dark:text-sky-300",
    bg: "bg-sky-500/10 dark:bg-sky-950/40",
    border: "border-sky-200 dark:border-sky-800",
  },
  "don-san-xuat": {
    label: "Đơn sản xuất cho khách",
    icon: Factory,
    color: "text-emerald-700 dark:text-emerald-300",
    bg: "bg-emerald-500/10 dark:bg-emerald-950/40",
    border: "border-emerald-200 dark:border-emerald-800",
  },
};

const PAYMENT_BADGE_STYLE: Record<TrangThaiThanhToan, string> = {
  "thanh-toan-du": "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
  "thanh-toan-mot-phan": "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
  "chua-thanh-toan": "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
};

const STATUS_LIST: Array<"all" | OrderStatus> = [
  "all",
  "Mới",
  "Đã duyệt",
  "Đang SX",
  "Hoàn thành",
  "Đã giao",
  "Hủy",
];

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: idx + 1,
  label: `Tháng ${idx + 1}`,
}));

interface SellerOrderCardProps {
  order: Order;
  brandFilter: BrandFilterMode;
  khList: KhachHangUI[];
  spList: ProductBrandLookup[];
  allOrders?: Order[];
  onToggleBrand: (dh: Order, e: React.MouseEvent) => void;
  onCycleTep: (dh: Order, e: React.MouseEvent) => void;
  onAdvanceStatus: (dh: Order) => void;
  onPrintInvoice: (dh: Order) => void;
  onRecordPayment: (dh: Order) => void;
  onUpdateShipping: (dh: Order) => void;
  onPublishMeInvoice: (dh: Order, provider: "misa" | "wininvoice") => void;
  onEdit: (dh: Order) => void;
  onDelete: (dh: Order) => void;
}

function SellerOrderCard({
  order: d,
  brandFilter,
  khList,
  spList,
  allOrders = [],
  onToggleBrand,
  onCycleTep,
  onAdvanceStatus,
  onPrintInvoice,
  onRecordPayment,
  onUpdateShipping,
  onPublishMeInvoice,
  onEdit,
  onDelete,
}: SellerOrderCardProps) {
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [showRawSizes, setShowRawSizes] = useState(false);
  const [copied, setCopied] = useState(false);

  const statusMeta = TRANG_THAI_STYLE[d.trangThai] || TRANG_THAI_STYLE["Mới"];
  const StatusIcon = statusMeta.icon;
  const tep = detectTepKhachHang(d, khList);
  const tepMeta = TEP_STYLE[tep] || TEP_STYLE["don-ban-khach"];
  const TepIcon = tepMeta.icon;
  const brand = detectThuongHieuOrder(d, khList, spList);
  const finance = getOrderFinancialBreakdown(d, brandFilter, khList, spList);
  const amounts = finance.scoped;
  const payState = resolveOrderPaymentState(d);
  const loai = d.loaiDonHang || d.loaiDon || "ban-le";

  const isPartialBrandScope = finance.isPartialBrandScope;
  const displayTotal = isPartialBrandScope ? amounts.revenue : amounts.fullOrderRevenue;
  const displayPaid = isPartialBrandScope ? amounts.paid : amounts.fullOrderPaid;
  const displayDebt = isPartialBrandScope ? amounts.debt : amounts.fullOrderDebt;
  const displayQty = isPartialBrandScope ? amounts.qty : amounts.fullOrderQty;
  const paidPct = displayTotal > 0 ? Math.min(100, Math.round((displayPaid / displayTotal) * 100)) : 0;
  const vatCongTyChiu = Math.max(0, Number(d.vatCongTyChiu) || 0);
  const tienVatCongTy = calcOrderCompanyVatSupportAmount(d);
  const customerVatSummary =
    allOrders.length > 0 && d.trangThai !== "Hủy"
      ? getCustomerVatCreditSummary(
          allOrders,
          { khachHang: d.khachHang, sdt: d.sdt },
          d.id
        )
      : null;
  const hasPriceExtras =
    finance.vatAmount > 0 ||
    finance.shipFee > 0 ||
    finance.discount > 0 ||
    finance.vatCreditGiamTru > 0 ||
    tienVatCongTy > 0;

  const items = Array.isArray(d.items) ? d.items : [];
  const groupedProducts = groupOrderItemsForDisplay(items, spList, brand);
  const visibleGroups = showAllProducts ? groupedProducts : groupedProducts.slice(0, 3);
  const hiddenGroupCount = Math.max(0, groupedProducts.length - visibleGroups.length);
  const hasMultipleSizesPerProduct = items.length > groupedProducts.length;

  const handleCopyCode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(d.maDH).catch(() => undefined);
    }
    setCopied(true);
    toast.success(`Đã sao chép mã ${d.maDH}`);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs hover:shadow-md hover:border-teal-300/70 dark:hover:border-teal-700/70 transition-all font-sans tabular-nums">
      {/* TikTok Shop Seller Top Strip */}
      <div className="bg-slate-50/90 dark:bg-slate-800/70 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleCopyCode}
            title="Bấm để sao chép mã đơn hàng"
            className="inline-flex items-center gap-1.5 text-sm font-extrabold text-teal-700 dark:text-teal-300 hover:text-teal-900 transition"
          >
            <span>{d.maDH}</span>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 opacity-55" />
            )}
          </button>

          <span className="text-slate-300 dark:text-slate-600">|</span>

          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            Đặt: {formatIsoDateVN(d.ngayDat)}
          </span>

          {amounts.split.isMixedBrand ? (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0"
              title={`Đơn hỗn hợp 2 thương hiệu: Polomimin ${formatVND(amounts.split.polomiminRevenue)} + Man PJ ${formatVND(amounts.split.manpjRevenue)}`}
            >
              Polo + Man PJ
              <span className="text-[10px] font-semibold opacity-80">
                ({formatVNDShort(amounts.split.polomiminRevenue)} / {formatVNDShort(amounts.split.manpjRevenue)})
              </span>
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => onToggleBrand(d, e)}
              className="hover:opacity-80 transition shrink-0"
              title="Click để chuyển thương hiệu (Polomimin ↔ Man PJ)"
            >
              <BrandLogoBadge thuongHieu={brand} size="xs" />
            </button>
          )}

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            <Store className="w-3 h-3" />
            {LOAI_DON_HANG_LABELS[loai] || loai}
          </span>

          <button
            type="button"
            onClick={(e) => onCycleTep(d, e)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${tepMeta.bg} ${tepMeta.color} border ${tepMeta.border} hover:opacity-85 transition shrink-0`}
            title="Click để chuyển phân loại tệp khách hàng"
          >
            <TepIcon className="w-3 h-3" />
            {tepMeta.label}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {d.ngayGiao && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Hạn giao: <b className="text-slate-700 dark:text-slate-200">{formatIsoDateVN(d.ngayGiao)}</b>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${PAYMENT_BADGE_STYLE[payState]}`}
          >
            <CreditCard className="w-3 h-3" />
            {TRANG_THAI_THANH_TOAN_LABELS[payState]}
          </span>

          <button
            type="button"
            onClick={() => onAdvanceStatus(d)}
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusMeta.bg} ${statusMeta.color} hover:brightness-95 transition shrink-0`}
            title="Click để chuyển trạng thái tiếp theo"
          >
            <StatusIcon className="w-3 h-3" />
            {d.trangThai}
          </button>
        </div>
      </div>

      {/* 4-Column TikTok Shop Seller Body */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Col 1: Grouped Product Models + Variant Summary (4 cols) */}
        <div className="lg:col-span-4 space-y-2 min-w-0">
          {groupedProducts.length > 0 ? (
            <>
              {!showRawSizes ? (
                <>
                  {visibleGroups.map((grp) => {
                    const priceLabel =
                      grp.minDonGia <= 0
                        ? ""
                        : grp.minDonGia === grp.maxDonGia
                          ? formatVND(grp.minDonGia)
                          : `${formatVNDShort(grp.minDonGia)}–${formatVNDShort(grp.maxDonGia)}`;
                    const shownColors = grp.colorSummary.slice(0, 4);
                    const extraColors = Math.max(0, grp.colorSummary.length - shownColors.length);

                    return (
                      <div
                        key={grp.key}
                        className="flex items-start justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {grp.thumbImg ? (
                            <img
                              src={grp.thumbImg}
                              alt={grp.spTen}
                              className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                              <Package className="w-5 h-5" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              {grp.spId && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-700 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200 shrink-0">
                                  {grp.spId}
                                </span>
                              )}
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {grp.spTen}
                              </span>
                              {(amounts.split.isMixedBrand || grp.brand !== brand) && (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 ${
                                    grp.brand === "ManPJ"
                                      ? "bg-indigo-100 text-indigo-700"
                                      : "bg-emerald-100 text-emerald-700"
                                  }`}
                                >
                                  {grp.brand === "ManPJ" ? "MPJ" : "Polo"}
                                </span>
                              )}
                            </div>

                            {shownColors.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                {shownColors.map((c) => (
                                  <span
                                    key={c.mauTen}
                                    title={c.sizeSummary ? `${c.mauTen}: ${c.sizeSummary}` : `${c.mauTen}: ${c.qty} SP`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                                  >
                                    <span>{c.mauTen}</span>
                                    <b className="text-slate-800 dark:text-slate-100">×{c.qty}</b>
                                  </span>
                                ))}
                                {extraColors > 0 && (
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    +{extraColors} màu
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Tổng: <b className="text-slate-800 dark:text-slate-100">×{grp.totalQty.toLocaleString("vi-VN")} SP</b>
                              {priceLabel ? ` · ${priceLabel}` : ""}
                              {grp.lineCount > 1 ? ` · ${grp.lineCount} dòng size` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pt-0.5">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {formatVND(grp.totalAmount)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : (
                <div className="max-h-72 overflow-y-auto pr-1 space-y-1.5">
                  {items.map((it) => {
                    const itemBrand = detectOrderItemBrand(it, spList, brand);
                    const variantLabel = [it.mauTen, it.size].filter(Boolean).join(" · ");
                    return (
                      <div
                        key={it.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-slate-800 dark:text-slate-100">{it.spTen}</span>
                          {variantLabel && (
                            <span className="text-slate-500 ml-1.5">({variantLabel})</span>
                          )}
                          {(amounts.split.isMixedBrand || itemBrand !== brand) && (
                            <span
                              className={`ml-1.5 px-1 rounded text-[10px] font-bold ${
                                itemBrand === "ManPJ" ? "bg-indigo-100 text-indigo-700" : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {itemBrand === "ManPJ" ? "MPJ" : "Polo"}
                            </span>
                          )}
                        </div>
                        <div className="shrink-0 font-semibold text-slate-700 dark:text-slate-200">
                          ×{it.soLuong} · {formatVND(it.thanhTien)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pl-1">
                {!showRawSizes && hiddenGroupCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllProducts(true)}
                    className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    + Xem thêm {hiddenGroupCount} mẫu SP ({amounts.fullOrderQty.toLocaleString("vi-VN")} SP tổng)
                  </button>
                )}
                {!showRawSizes && showAllProducts && groupedProducts.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllProducts(false)}
                    className="text-xs font-semibold text-slate-500 hover:underline"
                  >
                    Thu gọn mẫu SP
                  </button>
                )}
                {hasMultipleSizesPerProduct && (
                  <button
                    type="button"
                    onClick={() => setShowRawSizes((v) => !v)}
                    className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {showRawSizes ? "← Quay lại xem gộp theo mẫu" : `Xem chi tiết ${items.length} dòng size`}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="w-12 h-12 rounded-xl bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                <Package className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {d.sanPham || "Đơn hàng tổng hợp"}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Số lượng: <b>{amounts.fullOrderQty.toLocaleString("vi-VN")}</b> SP
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Col 2: Customer & Sales Info (2 cols) */}
        <div className="lg:col-span-2 space-y-1.5 min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white truncate">
            <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate" title={d.khachHang}>{d.khachHang}</span>
          </div>
          {d.sdt && (
            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
              <span>{d.sdt}</span>
            </div>
          )}
          {d.diaChi && (
            <div className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2" title={d.diaChi}>
              <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
              <span>{d.diaChi}</span>
            </div>
          )}
          {d.nguoiBan && (
            <div className="pt-0.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                Sale: {d.nguoiBan}
              </span>
            </div>
          )}
          {tienVatCongTy > 0 && (
            <div className="pt-0.5">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                title={`Đơn này thu đủ ${finance.vatPercent}% VAT. Công ty hỗ trợ ${vatCongTyChiu}% (${formatVND(tienVatCongTy)}) để trừ vào đơn sau.`}
              >
                VAT {finance.vatPercent}% · Cty hoàn {vatCongTyChiu}% ({formatVNDShort(tienVatCongTy)}) đơn sau
              </span>
            </div>
          )}
          {finance.vatCreditGiamTru > 0 && (
            <div className="pt-0.5">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                title={
                  d.vatCreditQuyDoi?.nguonMaDH?.length
                    ? `Nguồn cấn trừ: ${d.vatCreditQuyDoi.nguonMaDH.join(", ")}`
                    : "Đã trừ quỹ VAT 2% từ đơn trước"
                }
              >
                Đã trừ 2% VAT đơn trước (-{formatVNDShort(finance.vatCreditGiamTru)}
                {d.vatCreditQuyDoi?.soLuongAo ? ` · ~${d.vatCreditQuyDoi.soLuongAo} áo` : ""})
              </span>
            </div>
          )}
          {finance.vatCreditGiamTru === 0 &&
            vatCongTyChiu === 0 &&
            customerVatSummary &&
            customerVatSummary.availableBalance > 0 && (
              <div className="pt-0.5">
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                  title={`Nguồn: ${customerVatSummary.sourceOrders.map((s) => s.maDH).join(", ")}`}
                >
                  Cần trừ {formatVNDShort(customerVatSummary.availableBalance)} (2% VAT đơn trước)
                </span>
              </div>
            )}
        </div>

        {/* Col 3: Financials (3 cols - Expanded & Detailed) */}
        <div className="lg:col-span-3 bg-gradient-to-b from-slate-50 to-white dark:from-slate-800/60 dark:to-slate-900/90 rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 dark:border-slate-700/80 shadow-xs space-y-2.5">
          {/* Top Hero Total */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                <span>
                  {isPartialBrandScope
                    ? `Phần ${brandFilter === "ManPJ" ? "Man PJ" : "Polomimin"}`
                    : "Tổng thanh toán"}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-200/75 dark:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 normal-case tracking-normal">
                  {displayQty.toLocaleString("vi-VN")} SP
                </span>
              </div>
              <div
                className={`text-lg sm:text-xl font-black tracking-tight mt-0.5 ${
                  isPartialBrandScope
                    ? brandFilter === "ManPJ"
                      ? "text-indigo-700 dark:text-indigo-300"
                      : "text-emerald-700 dark:text-emerald-300"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {formatVND(displayTotal)}
              </div>
            </div>
          </div>

          {/* 2-Brand Breakdown for Mixed Orders */}
          {amounts.split.isMixedBrand && (
            <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-2 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  Polomimin ({amounts.split.polomiminQty.toLocaleString("vi-VN")} SP)
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatVND(amounts.split.polomiminRevenue)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
                  <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                  Man PJ ({amounts.split.manpjQty.toLocaleString("vi-VN")} SP)
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatVND(amounts.split.manpjRevenue)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  Tổng cả bill ({amounts.fullOrderQty.toLocaleString("vi-VN")} SP)
                </span>
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {formatVND(amounts.fullOrderRevenue)}
                </span>
              </div>
            </div>
          )}

          {/* Price Composition Breakdown (Tiền hàng / VAT / VC / Giảm giá) */}
          {hasPriceExtras && (
            <div className="rounded-xl bg-slate-100/70 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-1.5 space-y-0.5 text-[11px]">
              <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                <span>Tiền hàng ({amounts.fullOrderQty.toLocaleString("vi-VN")} SP)</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">{formatVND(finance.subtotal)}</span>
              </div>
              {finance.vatAmount > 0 && (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>Thuế VAT ({finance.vatPercent}%)</span>
                  <span className="font-semibold text-teal-700 dark:text-teal-300">+{formatVND(finance.vatAmount)}</span>
                </div>
              )}
              {finance.shipFee > 0 && (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>Phí vận chuyển</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">+{formatVND(finance.shipFee)}</span>
                </div>
              )}
              {finance.discount > 0 && (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>Giảm giá</span>
                  <span className="font-semibold text-rose-600">−{formatVND(finance.discount)}</span>
                </div>
              )}
              {finance.vatCreditGiamTru > 0 && (
                <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <span>
                    Trừ 2% VAT đơn trước
                    {d.vatCreditQuyDoi?.soLuongAo ? ` (~${d.vatCreditQuyDoi.soLuongAo} áo)` : ""}
                  </span>
                  <span>−{formatVND(finance.vatCreditGiamTru)}</span>
                </div>
              )}
              {tienVatCongTy > 0 && (
                <div className="flex items-center justify-between gap-2 text-violet-700 dark:text-violet-300">
                  <span>Cty hỗ trợ {vatCongTyChiu}% (trừ đơn sau)</span>
                  <span className="font-semibold">{formatVND(tienVatCongTy)}</span>
                </div>
              )}
            </div>
          )}

          {/* Paid & Debt Section */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Đã thu {finance.paymentCount > 0 ? `(${finance.paymentCount} lần)` : ""}
              </span>
              <span className="text-sm font-extrabold text-sky-700 dark:text-sky-400">
                {formatVND(displayPaid)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Còn nợ</span>
              {displayDebt > 0 ? (
                <span className="text-base font-black text-amber-600 dark:text-amber-400">
                  {formatVND(displayDebt)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" /> Đủ 100%
                </span>
              )}
            </div>

            {isPartialBrandScope && amounts.fullOrderDebt !== displayDebt && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Nợ cả bill ({amounts.split.isMixedBrand ? "Polo + MPJ" : ""})</span>
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {formatVND(amounts.fullOrderDebt)}
                </span>
              </div>
            )}

            <div className="pt-0.5 flex items-center gap-2">
              <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${paidPct >= 100 ? "bg-emerald-500" : "bg-sky-500"}`}
                  style={{ width: `${paidPct}%` }}
                />
              </div>
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 min-w-[34px] text-right">
                {paidPct}%
              </span>
            </div>
          </div>

          {/* Wallet Custody & Cross-Selling Footer */}
          {(finance.paidInPolomiminWallet > 0 || finance.paidInManpjWallet > 0 || finance.crossSelling.direction) && (
            <div className="space-y-1 pt-1 border-t border-dashed border-slate-200 dark:border-slate-700 text-[11px]">
              {(finance.paidInPolomiminWallet > 0 || finance.paidInManpjWallet > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-slate-600 dark:text-slate-300">
                  <span>Ví thực thu:</span>
                  <span className="font-semibold">
                    {finance.paidInPolomiminWallet > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Polo {formatVNDShort(finance.paidInPolomiminWallet)}
                      </span>
                    )}
                    {finance.paidInPolomiminWallet > 0 && finance.paidInManpjWallet > 0 && " · "}
                    {finance.paidInManpjWallet > 0 && (
                      <span className="text-indigo-700 dark:text-indigo-300">
                        MPJ {formatVNDShort(finance.paidInManpjWallet)}
                      </span>
                    )}
                  </span>
                </div>
              )}

              {finance.crossSelling.direction && (
                <div className="px-2 py-1 rounded-lg bg-violet-50/90 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800 text-violet-800 dark:text-violet-200 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {finance.crossSelling.direction === "polo-sold-manpj"
                      ? "Bán chéo: Sale Polo → MPJ"
                      : "Bán chéo: Sale MPJ → Polo"}
                  </span>
                  <span className="font-bold shrink-0">
                    HH {finance.crossSelling.commissionRate}% ({formatVNDShort(finance.crossSelling.commissionAmount)})
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Col 4: Shipping & Actions (3 cols) */}
        <div className="lg:col-span-3 flex flex-col lg:items-end justify-between gap-2.5">
          <div className="flex flex-wrap items-center lg:justify-end gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700">
              <Truck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="font-semibold">
                {d.shipping
                  ? `${PHUONG_THUC_VAN_CHUYEN_LABELS[d.shipping.phuongThuc] || d.shipping.phuongThuc} · ${
                      TRANG_THAI_VAN_CHUYEN_LABELS[d.shipping.trangThai] || d.shipping.trangThai
                    }`
                  : "Chưa giao"}
              </span>
            </span>
            {d.shipping?.maVanDon && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                #{d.shipping.maVanDon}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center lg:justify-end gap-1.5">
            {amounts.fullOrderDebt > 0 && d.trangThai !== "Hủy" && (
              <button
                type="button"
                onClick={() => onRecordPayment(d)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
              >
                <Wallet className="w-3.5 h-3.5" />
                Thu tiền
              </button>
            )}
            <button
              type="button"
              onClick={() => onPrintInvoice(d)}
              className="p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="In hoá đơn"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onRecordPayment(d)}
              className="p-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Ghi thanh toán"
            >
              <Wallet className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateShipping(d)}
              className="p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Vận chuyển"
            >
              <Truck className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onPublishMeInvoice(d, "misa")}
              className="p-2 text-slate-500 hover:text-cyan-600 hover:bg-cyan-50 dark:hover:bg-cyan-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Phát hành HĐĐT MeInvoice"
            >
              <FileText className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onPublishMeInvoice(d, "wininvoice")}
              className="p-2 text-slate-500 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Phát hành HĐĐT WinInvoice"
            >
              <FileText className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(d)}
              className="p-2 text-slate-500 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Sửa đơn"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(d)}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-colors"
              title="Xoá đơn"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DonHangOrderList(props: DonHangOrderListProps) {
  const {
    groups,
    totalMatchedCount,
    allPeriodsMatchedCount = 0,
    summary,
    tepCounts,
    statusCounts,
    salesOptions,
    availableYears,
    brandFilter,
    listAllPeriods,
    onChangeListAllPeriods,
    granularity,
    onChangeGranularity,
    year,
    onChangeYear,
    month,
    onChangeMonth,
    specificDate,
    onChangeSpecificDate,
    groupMode,
    onChangeGroupMode,
    tepFilter,
    onChangeTepFilter,
    statusFilter,
    onChangeStatusFilter,
    paymentFilter,
    onChangePaymentFilter,
    loaiFilter,
    onChangeLoaiFilter,
    salesFilter,
    onChangeSalesFilter,
    search,
    onChangeSearch,
    sortBy,
    onChangeSortBy,
    onResetFilters,
    khList,
    spList,
    allOrders,
    onToggleBrand,
    onCycleTep,
    onAdvanceStatus,
    onPrintInvoice,
    onRecordPayment,
    onUpdateShipping,
    onPublishMeInvoice,
    onEdit,
    onDelete,
  } = props;

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const effectiveGroupMode = resolveEffectiveGroupMode(groupMode, granularity, listAllPeriods, sortBy);

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(specificDate) ||
    tepFilter !== "all" ||
    statusFilter !== "all" ||
    paymentFilter !== "all" ||
    loaiFilter !== "all" ||
    salesFilter !== "all" ||
    listAllPeriods ||
    sortBy !== "created_desc";

  const activePeriodLabel = listAllPeriods
    ? "Tất cả các tháng"
    : specificDate
      ? `Ngày ${formatIsoDateVN(specificDate)}`
      : granularity === "day"
        ? `Tháng ${String(month).padStart(2, "0")}/${year}`
        : `Năm ${year}`;

  return (
    <div className="space-y-4 font-sans tabular-nums">
      {/* PROFESSIONAL FILTER CARD (TikTok Shop Seller + Lệnh cắt style) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3.5">
        {/* TOP BAR: Title, Scope Sync Toggle & Grouping Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-100 dark:border-teal-900 flex items-center justify-center">
              <ShoppingCart className="w-4 h-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Bảng quản lý đơn hàng
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  {activePeriodLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {summary.validOrderCount} đơn hợp lệ ({totalMatchedCount} đơn khớp lọc) ·{" "}
                {summary.totalQty.toLocaleString("vi-VN")} SP · Tổng{" "}
                <b className="text-emerald-600">{formatVNDShort(summary.totalRevenue)}</b> · Đã thu{" "}
                <b className="text-sky-600">{formatVNDShort(summary.totalPaid)}</b> · Còn nợ{" "}
                <b className="text-amber-600">{formatVNDShort(summary.totalDebt)}</b>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period scope toggle: Synced month/year vs All Months */}
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => onChangeListAllPeriods(false)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  !listAllPeriods
                    ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                Theo kỳ đang chọn
              </button>
              <button
                type="button"
                onClick={() => onChangeListAllPeriods(true)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  listAllPeriods
                    ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                Đơn mới nhất (Tất cả)
              </button>
            </div>

            {/* Grouping Switcher */}
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {([
                { id: "day" as const, label: "Nhóm Ngày" },
                { id: "month" as const, label: "Nhóm Tháng/Năm" },
                { id: "flat" as const, label: "Danh sách" },
              ]).map((g) => {
                const isActive =
                  groupMode === g.id || (groupMode === "auto" && effectiveGroupMode === g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onChangeGroupMode(g.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      isActive
                        ? "bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ROW 1: SEGMENTED STATUS TABS (Lệnh Cắt & TikTok Shop Seller style) */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl overflow-x-auto no-scrollbar tab-scroll-mobile">
          {STATUS_LIST.map((st) => {
            const count = statusCounts[st] || 0;
            const active = statusFilter === st;
            const label = st === "all" ? "Tất cả" : st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => onChangeStatusFilter(st)}
                className={`relative px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all shrink-0 inline-flex items-center ${
                  active
                    ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {label}
                <span
                  className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    active
                      ? "bg-teal-50 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* ROW 2: MULTI-FILTER TOOLBAR (Search + Date + Sort, and Tier + Payment + Channel + Sales) */}
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {/* Search */}
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Tìm mã ĐH, KH, SĐT, SP, SKU, vận đơn..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onChangeSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Month / Year / Day direct synced controls */}
            <div className="md:col-span-4 flex items-center gap-1.5">
              <select
                aria-label="Lọc theo tháng đơn hàng"
                value={listAllPeriods ? "all" : granularity === "day" ? String(month) : "year-all"}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "all") {
                    onChangeListAllPeriods(true);
                    return;
                  }
                  onChangeListAllPeriods(false);
                  onChangeSpecificDate(null);
                  if (v === "year-all") {
                    onChangeGranularity("month");
                  } else {
                    onChangeGranularity("day");
                    onChangeMonth(Number(v));
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">Tất cả tháng</option>
                <option value="year-all">Cả năm {year}</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={String(m.value)}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo năm đơn hàng"
                value={year}
                disabled={listAllPeriods}
                onChange={(e) => {
                  onChangeYear(Number(e.target.value));
                  onChangeSpecificDate(null);
                }}
                className="w-24 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <input
                type="date"
                aria-label="Lọc chính xác ngày đặt"
                value={specificDate || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    onChangeSpecificDate(null);
                    return;
                  }
                  const parsed = parseOrderDateParts(val);
                  if (parsed) {
                    onChangeListAllPeriods(false);
                    onChangeGranularity("day");
                    onChangeYear(parsed.year);
                    onChangeMonth(parsed.month);
                    onChangeSpecificDate(parsed.isoDate);
                  }
                }}
                className="w-32 px-2 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            {/* Sort */}
            <div className="md:col-span-3 relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Sắp xếp đơn hàng"
                value={sortBy}
                onChange={(e) => onChangeSortBy(e.target.value as OrderSortBy)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="created_desc">Đơn mới tạo nhất ↓</option>
                <option value="date_desc">Ngày đặt mới nhất ↓</option>
                <option value="date_asc">Ngày đặt cũ nhất ↑</option>
                <option value="deadline_asc">Hạn giao gần nhất</option>
                <option value="amount_desc">Giá trị cao nhất ↓</option>
                <option value="debt_desc">Còn nợ nhiều nhất ↓</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Customer tier filter (Tất cả tệp / Đơn hàng đặt / Đơn bán khách / Đơn sản xuất cho khách) */}
            <div className="relative">
              <Layers className="w-3.5 h-3.5 text-purple-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Lọc theo tệp khách hàng"
                value={tepFilter}
                onChange={(e) => onChangeTepFilter(e.target.value as "all" | TepKhachHang)}
                className={`w-full pl-8 pr-3 py-2 text-xs rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500/20 border transition ${
                  tepFilter !== "all"
                    ? "bg-purple-50 dark:bg-purple-950/40 border-purple-300 dark:border-purple-700 text-purple-800 dark:text-purple-200"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                }`}
              >
                <option value="all">Tất cả tệp ({tepCounts.all})</option>
                <option value="don-hang-dat">Đơn hàng đặt ({tepCounts["don-hang-dat"]})</option>
                <option value="don-ban-khach">Đơn bán khách ({tepCounts["don-ban-khach"]})</option>
                <option value="don-san-xuat">Đơn sản xuất cho khách ({tepCounts["don-san-xuat"]})</option>
              </select>
            </div>

            {/* Payment status filter */}
            <div className="relative">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Lọc trạng thái thanh toán"
                value={paymentFilter}
                onChange={(e) => onChangePaymentFilter(e.target.value as PaymentFilterMode)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">Tất cả thanh toán</option>
                <option value="con-no">Đơn còn công nợ</option>
                <option value="chua-thanh-toan">Chưa thanh toán</option>
                <option value="thanh-toan-mot-phan">Thu một phần</option>
                <option value="thanh-toan-du">Đã thu đủ 100%</option>
              </select>
            </div>

            {/* Channel / Order Type filter */}
            <div>
              <select
                aria-label="Lọc kênh đơn hàng"
                value={loaiFilter}
                onChange={(e) => onChangeLoaiFilter(e.target.value as "all" | LoaiDonHang)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">Mọi kênh</option>
                {(Object.keys(LOAI_DON_HANG_LABELS) as LoaiDonHang[]).map((k) => (
                  <option key={k} value={k}>
                    {LOAI_DON_HANG_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            {/* Sales Rep filter */}
            <div>
              <select
                aria-label="Lọc nhân sự bán hàng"
                value={salesFilter}
                onChange={(e) => onChangeSalesFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="all">Mọi Sale ({salesOptions.length})</option>
                {salesOptions.map((rep) => (
                  <option key={rep} value={rep}>
                    {rep}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Active filter bar */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-amber-700 font-semibold bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                <Filter className="w-3 h-3" /> Đang áp dụng bộ lọc ({totalMatchedCount} đơn)
              </span>
              {tepFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => onChangeTepFilter("all")}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-semibold"
                >
                  Tệp: {TEP_KHACH_HANG_LABELS[tepFilter]} <X className="w-3 h-3" />
                </button>
              )}
              {specificDate && (
                <button
                  type="button"
                  onClick={() => onChangeSpecificDate(null)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-semibold"
                >
                  Ngày {formatIsoDateVN(specificDate)} <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-bold transition-colors"
            >
              <RotateCcw className="w-3 h-3" /> Đặt lại bộ lọc
            </button>
          </div>
        )}
      </div>

      {/* GROUPED TIKTOK SHOP SELLER ORDER LIST */}
      {groups.length > 0 ? (
        <div className="space-y-4">
          {/* Desktop TikTok Shop Seller Column Header Strip */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-4 px-4 py-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div className="col-span-4">Sản phẩm &amp; Phân loại (Gộp theo mẫu / màu)</div>
            <div className="col-span-2">Khách hàng &amp; Sale</div>
            <div className="col-span-3">Tổng đơn &amp; Thanh toán</div>
            <div className="col-span-3 text-right">Vận chuyển &amp; Thao tác</div>
          </div>

          {groups.map((grp) => {
            const isCollapsed = Boolean(collapsedGroups[grp.key]);
            return (
              <section key={grp.key} className="space-y-3">
                {/* Date / Month Group Header */}
                {grp.mode !== "flat" && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleGroupCollapse(grp.key)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleGroupCollapse(grp.key);
                      }
                    }}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-slate-100/90 to-slate-50 dark:from-slate-800/80 dark:to-slate-900 border border-slate-200/80 dark:border-slate-700 cursor-pointer hover:border-teal-300 transition select-none"
                  >
                    <div className="flex items-center gap-2.5">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                      <CalendarRange className="w-4 h-4 text-teal-600" />
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {grp.label}
                      </span>
                      {grp.isToday && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500 text-white">
                          Hôm nay
                        </span>
                      )}
                      {grp.subLabel && !grp.isToday && (
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          ({grp.subLabel})
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200">
                        {grp.orderCount} đơn ({grp.totalQty.toLocaleString("vi-VN")} SP)
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 font-bold text-emerald-700 dark:text-emerald-300">
                        Tổng: {formatVNDShort(grp.totalRevenue)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 font-bold text-sky-700 dark:text-sky-300">
                        Đã thu: {formatVNDShort(grp.totalPaid)}
                      </span>
                      {grp.totalDebt > 0 && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 font-bold text-amber-700 dark:text-amber-300">
                          Còn nợ: {formatVNDShort(grp.totalDebt)}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {!isCollapsed && (
                  <div className="flex flex-col gap-3">
                    {grp.orders.map((dh) => (
                      <SellerOrderCard
                        key={dh.id}
                        order={dh}
                        brandFilter={brandFilter}
                        khList={khList}
                        spList={spList}
                        allOrders={allOrders}
                        onToggleBrand={onToggleBrand}
                        onCycleTep={onCycleTep}
                        onAdvanceStatus={onAdvanceStatus}
                        onPrintInvoice={onPrintInvoice}
                        onRecordPayment={onRecordPayment}
                        onUpdateShipping={onUpdateShipping}
                        onPublishMeInvoice={onPublishMeInvoice}
                        onEdit={onEdit}
                        onDelete={onDelete}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="p-12 flex flex-col items-center justify-center text-slate-500 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center">
          <ShoppingCart className="w-12 h-12 mb-3 text-slate-300 dark:text-slate-600" />
          <div className="text-base font-bold text-slate-700 dark:text-slate-200">
            Không có đơn hàng nào trong {activePeriodLabel}
          </div>
          <div className="text-xs sm:text-sm opacity-80 mt-1 max-w-md">
            {allPeriodsMatchedCount > 0
              ? `Có ${allPeriodsMatchedCount} đơn hàng khớp bộ lọc ở các tháng khác (lưu ý: đơn tạo hôm nay nhưng chọn Ngày đặt thuộc tháng trước sẽ nằm ở tháng của Ngày đặt).`
              : "Bạn có thể chọn tháng khác, chuyển sang \"Cả năm\", hoặc bấm \"Tất cả tháng\" để xem các tháng trước được chia nhóm rõ ràng."}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
            {!listAllPeriods && (
              <button
                type="button"
                onClick={() => onChangeListAllPeriods(true)}
                className="px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 transition"
              >
                {allPeriodsMatchedCount > 0
                  ? `Xem tất cả các tháng (${allPeriodsMatchedCount} đơn)`
                  : "Xem tất cả các tháng (chia theo tháng)"}
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
