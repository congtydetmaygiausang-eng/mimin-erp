"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Eye,
  X,
  Package,
  FileText,
  UserRound,
  Building2,
  Pencil,
  Trash2,
  Printer,
  Phone,
  MapPin,
  Mail,
  CreditCard,
  Hash,
  Calendar,
  Clock,
  CheckCircle2,
  Truck,
  Layers,
  ChevronRight,
  ExternalLink,
  ArrowUpDown,
  Filter,
  RotateCcw,
  LayoutGrid,
  List,
  AlertTriangle,
  Plus,
  Send,
  Scissors,
  ChevronDown,
  Wrench,
  ZoomIn,
  Copy,
  Camera,
} from "lucide-react";
import { toast } from "sonner";
import type { AppUser } from "@/components/session-provider";
import type { PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "@/lib/data/phieu-dat-ncc";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { useKhachHang } from "@/lib/data/khach-hang-store";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { useWorkspace } from "@/lib/workspace-context";
import { nextStatus, scopeOrders } from "./theo-doi-tien-do";
import { formatVND } from "@/lib/data/real-data";
import { extractPoLenhCatIds } from "@/lib/dieu-phoi-vat-tu";
import { isAccessorySupplierRole } from "@/lib/permissions";
import { MaterialThumbnail } from "./material-thumbnail";
import { ConfirmDialog } from "@/components/ui";
import { consolidatePhieuDatNccOrders } from "@/lib/phieu-dat-bo-helpers";
import { GopDonZaloModal } from "./gop-don-zalo-modal";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { SupplierWpaOrderCard } from "./SupplierWpaOrderCard";
import { SupplierWpaOrderListRow } from "./SupplierWpaOrderListRow";
import { SupplierDefectModal } from "./SupplierDefectModal";
import { DeliveryProofModal } from "./DeliveryProofModal";
import { OrderColorImageLightbox } from "./OrderColorImageLightbox";
import { PhieuDatPrintPreviewModal } from "./PhieuDatPrintPreviewModal";
import { CollarPreviewImg } from "./CollarPreviewImg";
import {
  PHIEU_DAT_STATUS_COLORS,
  formatOrderMaterialShortLabel,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBoSummary,
  getOrderBuyAmount,
  getOrderDefectSummary,
  getOrderLenhCatDetail,
  getOrderProfitAmount,
  getSupplierDisplayStatusLabel,
  getTodayIsoDate,
  isInternalMiminOrder,
  normalizeTextVi,
  readLiveAccessoryVisualLookup,
  resolveOrderColorGallery,
  resolveOrderItemAccessoryVisual,
  type OrderItemVisualGalleryEntry,
  type SupplierDashboardPeriod,
} from "./phieu-dat-ncc-utils";

const ORDER_FILTER_STATUSES: Array<"all" | "overdue" | "defect" | TrangThaiPhieuDatNcc> = [
  "all",
  "overdue",
  "defect",
  "Nháp",
  "Đã gửi NCC",
  "NCC xác nhận",
  "Đã giao",
  "Hoàn thành",
];

type OrderSortOption =
  | "newest"
  | "oldest"
  | "deadline_asc"
  | "deadline_desc"
  | "amount_desc"
  | "amount_asc";

type ListViewMode = "list" | "card";

export function DanhSachDonHang({
  user,
  highlightedMaPhieu,
  externalStatusFilter,
  externalPeriodFilter = "all",
  externalSelectedOrderId,
  onClearExternalSelectedOrder,
  externalDefectOrderId,
  onClearExternalDefectOrder,
  onEdit,
  onCreateNew,
  onShareZalo,
  onShareConsolidatedZalo,
}: {
  user: AppUser | null;
  highlightedMaPhieu?: string;
  externalStatusFilter?: { status: string; seq: number } | null;
  externalPeriodFilter?: SupplierDashboardPeriod;
  externalSelectedOrderId?: string | null;
  onClearExternalSelectedOrder?: () => void;
  externalDefectOrderId?: string | null;
  onClearExternalDefectOrder?: () => void;
  onEdit?: (order: PhieuDatNccPhuLieu) => void;
  onCreateNew?: () => void;
  onShareZalo?: (order: PhieuDatNccPhuLieu) => void;
  onShareConsolidatedZalo?: (mergedOrder: PhieuDatNccPhuLieu, sourceOrderIds: string[]) => void;
}) {
  const { orders, loading, deleteOrder, updateStatus, confirmDeliveryWithProof, upsertDefect } = usePhieuDatNcc();
  const isAccessorySupplier = isAccessorySupplierRole(user?.role);
  const { workspaces } = useWorkspace();
  const { list: nccList } = useNhaCungCap();
  const { list: khachHangList } = useKhachHang();
  const { dsLenhCat } = useLenhCat();

  const [viewMode, setViewMode] = useState<ListViewMode>(() =>
    isAccessorySupplier ? "card" : "list"
  );
  useEffect(() => {
    if (isAccessorySupplier) setViewMode("card");
  }, [isAccessorySupplier]);

  const [query, setQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  useEffect(() => {
    if (externalStatusFilter?.status) {
      setFilterStatus(externalStatusFilter.status);
    }
  }, [externalStatusFilter]);

  const [filterPurpose, setFilterPurpose] = useState<string>("all");
  const [filterNcc, setFilterNcc] = useState<string>("all");
  const [sortBy, setSortBy] = useState<OrderSortOption>("newest");
  const [selectedOrder, setSelectedOrder] = useState<PhieuDatNccPhuLieu | null>(null);
  const [defectModalOrder, setDefectModalOrder] = useState<PhieuDatNccPhuLieu | null>(null);
  const [deliveryProofModal, setDeliveryProofModal] = useState<{
    order: PhieuDatNccPhuLieu;
    mode: "deliver" | "update_proof";
  } | null>(null);
  const [proofZoomState, setProofZoomState] = useState<{
    url: string;
    caption: string;
  } | null>(null);
  const [zoomLightboxState, setZoomLightboxState] = useState<{
    maPhieu: string;
    entries: OrderItemVisualGalleryEntry[];
    index: number;
  } | null>(null);
  const [printPreviewOrder, setPrintPreviewOrder] = useState<{
    order: PhieuDatNccPhuLieu;
    target: "ncc" | "customer";
  } | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showGopModal, setShowGopModal] = useState(false);
  const [pendingDeleteOrder, setPendingDeleteOrder] = useState<{
    id: string;
    maPhieu: string;
    tenNcc: string;
  } | null>(null);

  const todayStr = getTodayIsoDate();
  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [orders]);

  const scopedOrderList = useMemo(
    () => scopeOrders(orders, user, workspaces, nccList),
    [orders, user, workspaces, nccList]
  );

  useEffect(() => {
    if (!externalSelectedOrderId) return;
    const found = scopedOrderList.find((o) => o.id === externalSelectedOrderId);
    if (found) setSelectedOrder(found);
  }, [externalSelectedOrderId, scopedOrderList]);

  useEffect(() => {
    if (!externalDefectOrderId) return;
    const found = scopedOrderList.find((o) => o.id === externalDefectOrderId);
    if (found) setDefectModalOrder(found);
  }, [externalDefectOrderId, scopedOrderList]);

  const liveSelectedOrder = useMemo(
    () => (selectedOrder ? scopedOrderList.find((o) => o.id === selectedOrder.id) || selectedOrder : null),
    [selectedOrder, scopedOrderList]
  );
  const liveDefectOrder = useMemo(
    () => (defectModalOrder ? scopedOrderList.find((o) => o.id === defectModalOrder.id) || defectModalOrder : null),
    [defectModalOrder, scopedOrderList]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: scopedOrderList.length, overdue: 0, defect: 0 };
    for (const order of scopedOrderList) {
      const normalizedBucket = order.trangThai === "Đang dệt" ? "NCC xác nhận" : order.trangThai;
      counts[normalizedBucket] = (counts[normalizedBucket] || 0) + 1;
      if (getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr).isOverdue) {
        counts.overdue += 1;
      }
      if (getOrderDefectSummary(order).totalDefects > 0) {
        counts.defect += 1;
      }
    }
    return counts;
  }, [scopedOrderList, todayStr]);

  const supplierFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const order of scopedOrderList) {
      if (!order.maNcc || map.has(order.maNcc)) continue;
      const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
      map.set(order.maNcc, ncc ? formatSupplierOptionLabel(ncc) : order.maNcc);
    }
    return Array.from(map.entries()).map(([maNcc, label]) => ({ maNcc, label }));
  }, [scopedOrderList, nccList]);

  const visibleOrders = useMemo(() => {
    const normKeyword = normalizeTextVi(query);
    const monthPrefix = todayStr.slice(0, 7);
    return scopedOrderList
      .filter((order) => {
        if (externalPeriodFilter === "today" && !String(order.ngayDat || "").startsWith(todayStr)) {
          return false;
        }
        if (externalPeriodFilter === "month" && !String(order.ngayDat || "").startsWith(monthPrefix)) {
          return false;
        }
        if (filterStatus === "overdue") {
          if (!getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr).isOverdue) return false;
        } else if (filterStatus === "defect") {
          if (getOrderDefectSummary(order).totalDefects === 0) return false;
        } else if (filterStatus === "NCC xác nhận") {
          if (order.trangThai !== "NCC xác nhận" && order.trangThai !== "Đang dệt") return false;
        } else if (filterStatus !== "all" && order.trangThai !== filterStatus) {
          return false;
        }
        if (filterPurpose === "internal" && !isInternalMiminOrder(order)) return false;
        if (filterPurpose === "customer" && isInternalMiminOrder(order)) return false;
        if (!isAccessorySupplier && filterNcc !== "all" && order.maNcc !== filterNcc) return false;

        if (normKeyword) {
          const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
          const kh = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);
          const itemNames = (order.items || [])
            .map((it) => `${it.maVatTu} ${it.tenVatTu} ${it.mauSac}`)
            .join(" ");
          const lcTokens = extractPoLenhCatIds(order).join(" ");
          const match = [
            order.maPhieu,
            lcTokens,
            order.tenSanPhamLC,
            order.maSanPhamLC,
            order.ghiChu,
            order.maNcc,
            ncc?.ten_ncc,
            ncc?.sdt,
            order.maKhachHang,
            kh?.ten,
            kh?.sdt,
            order.tenVatTu,
            order.maVatTu,
            order.mauSac,
            itemNames,
            order.diaChiGiao,
          ].some((value) => normalizeTextVi(value).includes(normKeyword));
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "oldest") {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        if (sortBy === "deadline_asc") {
          return String(a.ngayGiao || "9999-99-99").localeCompare(String(b.ngayGiao || "9999-99-99"));
        }
        if (sortBy === "deadline_desc") {
          return String(b.ngayGiao || "").localeCompare(String(a.ngayGiao || ""));
        }
        if (sortBy === "amount_desc") {
          return getOrderBuyAmount(b) - getOrderBuyAmount(a);
        }
        if (sortBy === "amount_asc") {
          return getOrderBuyAmount(a) - getOrderBuyAmount(b);
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [scopedOrderList, externalPeriodFilter, query, filterStatus, filterPurpose, filterNcc, sortBy, nccList, khachHangList, todayStr]);

  const totalVisibleAmount = useMemo(
    () => visibleOrders.reduce((sum, order) => sum + getOrderBuyAmount(order), 0),
    [visibleOrders]
  );

  const selectableOrders = useMemo(
    () => visibleOrders.filter((o) => o.trangThai !== "Đã hủy"),
    [visibleOrders]
  );

  const visibleSelectedOrders = useMemo(
    () => selectableOrders.filter((o) => selectedIds.has(o.id)),
    [selectableOrders, selectedIds]
  );

  const allVisibleSelected =
    selectableOrders.length > 0 && visibleSelectedOrders.length === selectableOrders.length;

  const toggleSelectOrder = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        for (const o of selectableOrders) next.delete(o.id);
        return next;
      }
      const next = new Set(prev);
      for (const o of selectableOrders) next.add(o.id);
      return next;
    });
  };

  const selectedConsolidationSummary = useMemo(() => {
    if (visibleSelectedOrders.length === 0) return null;
    return consolidatePhieuDatNccOrders({
      selectedOrders: visibleSelectedOrders,
      dsLenhCat,
      staffName: user?.name,
    });
  }, [visibleSelectedOrders, dsLenhCat, user?.name]);

  const hasActiveFilters = Boolean(
    query.trim() ||
      filterStatus !== "all" ||
      filterPurpose !== "all" ||
      filterNcc !== "all" ||
      sortBy !== "newest"
  );

  const resetFilters = () => {
    setQuery("");
    setFilterStatus("all");
    setFilterPurpose("all");
    setFilterNcc("all");
    setSortBy("newest");
  };

  const requestDelete = (id: string, maPhieu: string) => {
    const target = scopedOrderList.find((o) => o.id === id);
    const ncc = target ? nccList.find((n) => n.ma_ncc === target.maNcc) : undefined;
    setPendingDeleteOrder({
      id,
      maPhieu,
      tenNcc: ncc?.ten_ncc || target?.maNcc || "",
    });
  };

  const confirmDeleteOrder = async () => {
    if (!pendingDeleteOrder) return;
    const { id, maPhieu } = pendingDeleteOrder;
    try {
      await deleteOrder(id);
      if (selectedOrder?.id === id) setSelectedOrder(null);
      setPendingDeleteOrder(null);
      toast.success(`Đã xóa thành công phiếu ${maPhieu}`);
    } catch (e: any) {
      toast.error(e?.message || "Lỗi khi xóa phiếu");
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-12 text-center text-xs text-slate-500">
        Đang tải danh sách đơn đặt nhà cung cấp...
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Thanh bộ lọc, tìm kiếm & Chuyển chế độ Danh sách / Dạng thẻ */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
        {/* Hàng 1: Segmented Tabs Trạng thái + Chuyển chế độ xem */}
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl w-full xl:w-auto overflow-x-auto no-scrollbar">
            {ORDER_FILTER_STATUSES.filter((st) => !(isAccessorySupplier && st === "Nháp")).map((st) => {
              const count = statusCounts[st] || 0;
              const active = filterStatus === st;
              const label =
                st === "all"
                  ? "Tất cả"
                  : st === "overdue"
                  ? "Quá hạn giao"
                  : st === "defect"
                  ? "Có lỗi / Xử lý"
                  : st === "Đã gửi NCC"
                  ? "Chờ nhận"
                  : st === "NCC xác nhận"
                  ? "Xác nhận"
                  : st === "Đã giao"
                  ? "Giao hàng"
                  : st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all shrink-0 inline-flex items-center ${
                    active
                      ? st === "overdue" || st === "defect"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  {label}
                  <span
                    className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                      active
                        ? st === "overdue" || st === "defect"
                          ? "bg-white/25 text-white"
                          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                        : (st === "overdue" || st === "defect") && count > 0
                        ? "bg-rose-100 text-rose-700"
                        : "bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 px-1">
              <span>
                Hiển thị <strong className="text-slate-800 dark:text-white">{visibleOrders.length}</strong> /{" "}
                {scopedOrderList.length} đơn
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {formatVND(totalVisibleAmount)}
              </span>
            </div>

            {/* Nút chuyển Dạng Danh Sách / Dạng Thẻ */}
            <div className="p-1 inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === "list"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <List className="w-3.5 h-3.5" /> Danh Sách
              </button>
              <button
                type="button"
                onClick={() => setViewMode("card")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === "card"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Dạng Thẻ
              </button>
            </div>
          </div>
        </div>

        {/* Hàng 2: Ô tìm kiếm + Mục đích + NCC + Sắp xếp (12 cột chuẩn ERP) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          {/* Ô tìm kiếm */}
          <div
            className={
              isAccessorySupplier &&
              !(scopedOrderList.some(isInternalMiminOrder) && scopedOrderList.some((o) => !isInternalMiminOrder(o)))
                ? "lg:col-span-8 relative"
                : "lg:col-span-5 relative"
            }
          >
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm mã phiếu, mã lệnh cắt (LC-...), tên/SĐT NCC, khách hàng, bo/vật tư..."
                className="w-full pl-9 pr-8 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium placeholder:text-slate-400 transition"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Mục đích (tự động ẩn ở cổng NCC nếu toàn bộ đơn cùng một loại mục đích để đỡ rối) */}
          {(!isAccessorySupplier ||
            (scopedOrderList.some(isInternalMiminOrder) &&
              scopedOrderList.some((o) => !isInternalMiminOrder(o)))) && (
            <div className="lg:col-span-3 relative">
              <div className="relative flex items-center">
                <UserRound className="w-3.5 h-3.5 text-emerald-600 absolute left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo mục đích"
                  value={filterPurpose}
                  onChange={(e) => setFilterPurpose(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium text-slate-700 dark:text-slate-200 transition appearance-none cursor-pointer"
                >
                  <option value="all">Tất cả mục đích ({scopedOrderList.length})</option>
                  <option value="customer">Đơn đặt cho khách</option>
                  <option value="internal">Đơn đặt cho MIMIN (Nội bộ)</option>
                </select>
                <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Nhà cung cấp (chỉ hiển thị với nội bộ MIMIN, ẩn hoàn toàn ở cổng NCC) */}
          {!isAccessorySupplier && (
            <div className="lg:col-span-2 relative">
              <div className="relative flex items-center">
                <Building2 className="w-3.5 h-3.5 text-teal-600 absolute left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo nhà cung cấp"
                  value={filterNcc}
                  onChange={(e) => setFilterNcc(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium text-slate-700 dark:text-slate-200 transition appearance-none cursor-pointer"
                >
                  <option value="all">Tất cả NCC ({supplierFilterOptions.length})</option>
                  {supplierFilterOptions.map((opt) => (
                    <option key={opt.maNcc} value={opt.maNcc}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Sắp xếp */}
          <div className={isAccessorySupplier ? "lg:col-span-4 relative" : "lg:col-span-2 relative"}>
            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-3 pointer-events-none" />
              <select
                aria-label="Sắp xếp đơn hàng"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as OrderSortOption)}
                className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium text-slate-700 dark:text-slate-200 transition appearance-none cursor-pointer"
              >
                <option value="newest">Mới nhất ↓</option>
                <option value="oldest">Cũ nhất ↑</option>
                <option value="deadline_asc">Hạn giao gần nhất</option>
                <option value="deadline_desc">Hạn giao xa nhất</option>
                <option value="amount_desc">Giá trị cao nhất</option>
                <option value="amount_asc">Giá trị thấp nhất</option>
              </select>
              <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>
          </div>
        </div>

        {/* Hàng 3: Chọn nhiều đơn để gom & gửi Zalo + Thông báo lọc */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {!isAccessorySupplier && selectableOrders.length > 0 && (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 transition">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#0068FF] focus:ring-[#0068FF] cursor-pointer"
                />
                <span>Chọn tất cả ({selectableOrders.length})</span>
              </label>
            )}

            {!isAccessorySupplier && visibleSelectedOrders.length > 0 && selectedConsolidationSummary && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-50/95 dark:bg-sky-950/50 border border-[#0068FF]/30 shadow-xs">
                <span className="text-xs font-black text-[#0F3D4C] dark:text-sky-200">
                  Đã chọn {visibleSelectedOrders.length} đơn
                </span>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                  + dồn: {selectedConsolidationSummary.accumulatedLines.length} mục ·{" "}
                  {selectedConsolidationSummary.totalQuantity.toLocaleString("vi-VN")}{" "}
                  {selectedConsolidationSummary.mergedOrder.donVi}
                </span>

                {visibleSelectedOrders.length >= 2 && onShareConsolidatedZalo ? (
                  <button
                    type="button"
                    onClick={() => setShowGopModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-black shadow-xs transition cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Gom & Gửi Zalo 1 lần ({visibleSelectedOrders.length} đơn)</span>
                  </button>
                ) : (
                  onShareZalo && (
                    <button
                      type="button"
                      onClick={() => onShareZalo(visibleSelectedOrders[0])}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-black shadow-xs transition cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Gửi Zalo đơn đã chọn</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  title="Bỏ chọn"
                  className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-white/80 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                <Filter className="w-3 h-3" /> Đang lọc ({visibleOrders.length} đơn)
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Đặt lại
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hiển thị DẠNG THẺ hoặc DẠNG DANH SÁCH */}
      {visibleOrders.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-12 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
          <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Không tìm thấy đơn đặt hàng nào phù hợp với bộ lọc.
          </div>
          {onCreateNew && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Tạo Đơn Hàng Mới
            </button>
          )}
        </div>
      ) : viewMode === "card" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((order) => {
            if (isAccessorySupplier) {
              const supplierObj = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
              const nextStep = nextStatus(order, user);
              return (
                <SupplierWpaOrderCard
                  key={order.id}
                  order={order}
                  todayStr={todayStr}
                  isHighlighted={Boolean(highlightedMaPhieu && order.maPhieu === highlightedMaPhieu)}
                  nextStep={nextStep}
                  dsLenhCat={dsLenhCat}
                  visualLookup={visualLookup}
                  onAdvanceStep={(targetOrder, step) => {
                    if (step === "Đã giao") {
                      setDeliveryProofModal({ order: targetOrder, mode: "deliver" });
                      return;
                    }
                    void updateStatus(targetOrder.id, step, user?.name || user?.email || "NCC")
                      .then(() =>
                        toast.success(
                          `${targetOrder.maPhieu}: đã chuyển sang ${getSupplierDisplayStatusLabel(step)}`
                        )
                      )
                      .catch((err) => toast.error(err instanceof Error ? err.message : "Lỗi cập nhật"));
                  }}
                  onOpenDeliveryProof={(targetOrder, mode) =>
                    setDeliveryProofModal({ order: targetOrder, mode })
                  }
                  onPrintOrder={(targetOrder) => setPrintPreviewOrder({ order: targetOrder, target: "ncc" })}
                  onOpenDefectModal={(targetOrder) => setDefectModalOrder(targetOrder)}
                  onOpenDetails={(targetOrder) => setSelectedOrder(targetOrder)}
                  onZoomColorGallery={(maPhieu, entries, index) =>
                    setZoomLightboxState({ maPhieu, entries, index })
                  }
                  onZoomProofImage={(url, caption) => setProofZoomState({ url, caption })}
                />
              );
            }
            const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
            const kh = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);
            const isInternal = isInternalMiminOrder(order);
            const items = getNormalizedOrderItems(order);
            const gallery = resolveOrderColorGallery(order, dsLenhCat, visualLookup);
            const totalQty = items.reduce((sum, item) => sum + (Number(item.soLuong) || 0), 0);
            const totalBuyAmount = getOrderBuyAmount(order);
            const profitAmount = getOrderProfitAmount(order);
            const defectSummaryCard = getOrderDefectSummary(order);
            const boSummary = getOrderBoSummary(order);
            const lcDetail = getOrderLenhCatDetail(order, dsLenhCat);
            const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
            const statusClass =
              PHIEU_DAT_STATUS_COLORS[order.trangThai] || "bg-slate-100 text-slate-700 border-slate-200";
            const firstItem = items[0];
            const firstGallery = gallery[0];

            const isSelected = selectedIds.has(order.id);
            const isHighlightedRow = Boolean(highlightedMaPhieu && order.maPhieu === highlightedMaPhieu);
            const canSelect = order.trangThai !== "Đã hủy";

            return (
              <article
                key={order.id}
                onClick={() => setSelectedOrder(order)}
                className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-xs hover:shadow-md transition cursor-pointer flex flex-col overflow-hidden ${
                  isSelected
                    ? "ring-2 ring-[#0068FF] border-[#0068FF] border-t-4 border-t-[#0068FF]"
                    : isHighlightedRow
                    ? "ring-2 ring-sky-400 border-sky-300 border-t-4 border-t-[#0068FF]"
                    : deadline.isOverdue
                    ? "border-rose-300 dark:border-rose-900 border-t-4 border-t-rose-600"
                    : "border-slate-200/90 dark:border-slate-800 border-t-4 border-t-teal-600"
                }`}
              >
                {/* Header thẻ */}
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {!isAccessorySupplier && canSelect && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelectOrder(order.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0068FF] focus:ring-[#0068FF] cursor-pointer shrink-0"
                        aria-label={`Chọn đơn ${order.maPhieu}`}
                      />
                    )}
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-xs text-emerald-700 dark:text-emerald-400">
                          {order.maPhieu}
                        </span>
                      {boSummary.isBoOrder && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Đơn Bo
                        </span>
                      )}
                      {lcDetail.groups.slice(0, 2).map((g) => (
                        <span
                          key={g.lenhCatId}
                          className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200"
                          title={[g.maSP, g.tenSP].filter(Boolean).join(" · ") || g.lenhCatId}
                        >
                          <Scissors className="h-2.5 w-2.5 shrink-0" />
                          {g.lenhCatId}
                        </span>
                      ))}
                      {lcDetail.groups.length > 2 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-100/80 text-teal-800 border border-teal-200">
                          +{lcDetail.groups.length - 2} lệnh
                        </span>
                      )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> Đặt: {order.ngayDat}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${statusClass}`}>
                      {order.trangThai}
                    </span>
                    {deadline.isOverdue && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.2 rounded-full border border-rose-200">
                        <AlertTriangle className="h-2.5 w-2.5" /> {deadline.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* Nội dung vật tư & đối tác */}
                <div className="p-4 space-y-3 flex-1">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex flex-col gap-1 shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomLightboxState({ maPhieu: order.maPhieu, entries: gallery, index: 0 });
                      }}
                    >
                      <div className="relative">
                        <MaterialThumbnail
                          maMau={firstItem?.maVatTu || order.maVatTu}
                          tenMau={firstItem?.tenVatTu || order.tenVatTu}
                          category={firstGallery?.category}
                          loai={firstGallery?.loai}
                          mauSac={firstGallery?.mauSac}
                          hinhAnh={firstGallery?.garmentImage || firstGallery?.collarImage}
                          size="md"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomLightboxState({ maPhieu: order.maPhieu, entries: gallery, index: 0 });
                          }}
                          zoomTitle="Bấm xem ảnh màu áo & bo cổ cỡ lớn"
                        />
                        <span className="pointer-events-none absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                          <ZoomIn className="h-2.5 w-2.5" />
                        </span>
                      </div>
                      {gallery.length > 1 && (
                        <div className="flex items-center gap-1">
                          {gallery.slice(1, 3).map((g, gi) => (
                            <button
                              key={`${order.id}-mini-${gi}`}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setZoomLightboxState({ maPhieu: order.maPhieu, entries: gallery, index: gi + 1 });
                              }}
                              title={`Xem màu ${g.colorMeta.displayColorName}`}
                              className="h-4 w-4 rounded-md overflow-hidden border border-slate-300 cursor-zoom-in"
                            >
                              {(g.garmentImage || g.collarImage) ? (
                                <img
                                  src={g.garmentImage || g.collarImage}
                                  alt={g.colorMeta.displayColorName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span
                                  className="block h-full w-full"
                                  style={{ backgroundColor: g.colorMeta.primaryHex }}
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {lcDetail.groups.length > 0 && (
                        <div className="text-[11px] font-semibold text-teal-800 dark:text-teal-300 truncate">
                          {lcDetail.groups.length === 1
                            ? `${lcDetail.groups[0].lenhCatId}${lcDetail.groups[0].tenSP ? ` (${lcDetail.groups[0].maSP ? `${lcDetail.groups[0].maSP} - ` : ""}${lcDetail.groups[0].tenSP})` : ""}`
                            : `${lcDetail.groups.length} lệnh cắt: ${lcDetail.groups
                                .slice(0, 2)
                                .map((g) => g.lenhCatId)
                                .join(", ")}${lcDetail.groups.length > 2 ? ` (+${lcDetail.groups.length - 2})` : ""}`}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {lcDetail.allItems.slice(0, 3).map((it, idx) => (
                          <span
                            key={`${order.id}-card-it-${idx}`}
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                          >
                            {formatOrderMaterialShortLabel(it)}
                          </span>
                        ))}
                        {lcDetail.allItems.length > 3 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10.5px] font-bold text-amber-800">
                            +{lcDetail.allItems.length - 3} dòng (Xem chi tiết)
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        Tổng: {(totalQty || 0).toLocaleString("vi-VN")} {firstItem?.donVi || order.donVi}
                        {boSummary.isBoOrder ? ` (${boSummary.boItems.length} dòng bo)` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Nhà cung cấp:</span>
                      <div className="text-right">
                        <div className="font-bold text-slate-900 dark:text-white leading-tight">
                          {ncc?.ten_ncc || order.maNcc}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {order.maNcc} {ncc?.sdt ? `· ${ncc.sdt}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60">
                      <span className="text-slate-500 shrink-0">Mục đích:</span>
                      <div className="text-right">
                        {isInternal ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            MIMIN (Nội bộ)
                          </span>
                        ) : (
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{kh?.ten || order.maKhachHang}</div>
                            {order.diaChiGiao && (
                              <div className="text-[11px] text-slate-500 line-clamp-1">{order.diaChiGiao}</div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Chân thẻ: Tiền + Hạn giao + Hành động */}
                <div
                  className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/20 flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap">
                      Hạn giao: <span className={deadline.isOverdue ? "text-rose-600 font-bold" : "text-slate-600 dark:text-slate-300"}>{order.ngayGiao || "---"}</span>
                    </div>
                    <div className="font-mono font-black text-sm text-slate-900 dark:text-white whitespace-nowrap">
                      {formatVND(totalBuyAmount)}
                      {profitAmount !== null && (
                        <span className="ml-1.5 text-[11px] font-bold text-emerald-600">
                          (+{formatVND(profitAmount)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                    {(() => {
                      const nextStep = isAccessorySupplier ? nextStatus(order, user) : null;
                      return nextStep ? (
                        <button
                          type="button"
                          onClick={() => {
                            void updateStatus(order.id, nextStep, user?.name || user?.email || "NCC")
                              .then(() => toast.success(`${order.maPhieu}: đã chuyển sang ${nextStep}`))
                              .catch((err) => toast.error(err instanceof Error ? err.message : "Lỗi cập nhật"));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0F3D4C] hover:bg-[#125263] text-white px-2.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{nextStep === "NCC xác nhận" ? "Nhận đơn" : nextStep}</span>
                        </button>
                      ) : null;
                    })()}
                    {!isAccessorySupplier && onShareZalo && order.trangThai !== "Đã hủy" && (
                      <button
                        type="button"
                        onClick={() => onShareZalo(order)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          order.zaloSentAt
                            ? "bg-sky-50 hover:bg-sky-100 text-[#0068FF] border-sky-200"
                            : "bg-[#0068FF] hover:bg-blue-600 text-white border-[#0068FF]"
                        }`}
                        title="Chuyển tiếp phiếu cắt & đặt Bo sang nhóm Zalo NCC"
                      >
                        <Send className="h-3.5 w-3.5 shrink-0" />
                        <span>{order.zaloSentAt ? "Đã gửi Zalo" : "Gửi Zalo"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" /> Chi tiết
                    </button>
                    {!isAccessorySupplier && onEdit && (
                      <button
                        type="button"
                        onClick={() => onEdit(order)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition cursor-pointer"
                        title="Chỉnh sửa"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!isAccessorySupplier && (
                      <button
                        type="button"
                        onClick={() => requestDelete(order.id, order.maPhieu)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title="Xóa phiếu"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : isAccessorySupplier ? (
        <div className="space-y-3.5">
          {visibleOrders.map((order) => (
            <SupplierWpaOrderListRow
              key={order.id}
              order={order}
              todayStr={todayStr}
              isHighlighted={Boolean(highlightedMaPhieu && order.maPhieu === highlightedMaPhieu)}
              nextStep={nextStatus(order, user)}
              dsLenhCat={dsLenhCat}
              visualLookup={visualLookup}
              onAdvanceStep={(targetOrder, step) => {
                if (step === "Đã giao") {
                  setDeliveryProofModal({ order: targetOrder, mode: "deliver" });
                  return;
                }
                void updateStatus(targetOrder.id, step, user?.name || user?.email || "NCC")
                  .then(() =>
                    toast.success(`${targetOrder.maPhieu}: đã chuyển sang ${getSupplierDisplayStatusLabel(step)}`)
                  )
                  .catch((err) => {
                    toast.error(err instanceof Error ? err.message : "Không thể cập nhật trạng thái đơn.");
                  });
              }}
              onOpenDeliveryProof={(targetOrder, mode) => setDeliveryProofModal({ order: targetOrder, mode })}
              onPrintOrder={(targetOrder) => setPrintPreviewOrder({ order: targetOrder, target: "ncc" })}
              onOpenDefectModal={(targetOrder) => setDefectModalOrder(targetOrder)}
              onOpenDetails={(targetOrder) => setSelectedOrder(targetOrder)}
              onZoomColorGallery={(maPhieu, entries, index) => setZoomLightboxState({ maPhieu, entries, index })}
              onZoomProofImage={(url, caption) => setProofZoomState({ url, caption })}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-xs md:text-sm ${isAccessorySupplier ? "min-w-[860px]" : "min-w-[1040px]"}`}>
              <thead className="bg-slate-50/90 dark:bg-slate-800/60 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {!isAccessorySupplier && (
                    <th className="p-3.5 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        disabled={selectableOrders.length === 0}
                        className="h-4 w-4 rounded border-slate-300 text-[#0068FF] focus:ring-[#0068FF] cursor-pointer"
                        aria-label="Chọn tất cả đơn hàng"
                      />
                    </th>
                  )}
                  <th className="p-3.5">Mã Phiếu / Ngày Đặt</th>
                  {!isAccessorySupplier && <th className="p-3.5">Nhà Cung Cấp</th>}
                  <th className="p-3.5">Mục Đích · Lệnh Cắt</th>
                  <th className="p-3.5">Vật Tư &amp; Số Lượng</th>
                  <th className="p-3.5 text-right whitespace-nowrap">Thành Tiền</th>
                  <th className="p-3.5 text-center whitespace-nowrap">Hạn Giao</th>
                  <th className="p-3.5 text-center whitespace-nowrap">Trạng Thái</th>
                  <th className="p-3.5 text-center whitespace-nowrap w-[235px]">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleOrders.map((order) => {
                  const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
                  const kh = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);
                  const isInternal = isInternalMiminOrder(order);
                  const items = getNormalizedOrderItems(order);
                  const totalQty = items.reduce((sum, item) => sum + (Number(item.soLuong) || 0), 0);
                  const totalBuyAmount = getOrderBuyAmount(order);
                  const boSummary = getOrderBoSummary(order);
                  const lcDetail = getOrderLenhCatDetail(order, dsLenhCat);
                  const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
                  const statusClass =
                    PHIEU_DAT_STATUS_COLORS[order.trangThai] || "bg-slate-100 text-slate-700 border-slate-200";

                  const isRowSelected = selectedIds.has(order.id);
                  const isRowHighlighted = Boolean(highlightedMaPhieu && order.maPhieu === highlightedMaPhieu);
                  const canSelectRow = order.trangThai !== "Đã hủy";

                  return (
                    <tr
                      key={order.id}
                      className={`transition cursor-pointer ${
                        isRowSelected
                          ? "bg-sky-50/90 dark:bg-sky-950/40"
                          : isRowHighlighted
                          ? "bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-inset ring-[#0068FF]/40"
                          : deadline.isOverdue
                          ? "bg-rose-50/30 hover:bg-rose-50/60 dark:bg-rose-950/10"
                          : "hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      }`}
                      onClick={() => setSelectedOrder(order)}
                    >
                      {!isAccessorySupplier && (
                        <td className="p-3.5 text-center align-top" onClick={(e) => e.stopPropagation()}>
                          {canSelectRow && (
                            <input
                              type="checkbox"
                              checked={isRowSelected}
                              onChange={() => toggleSelectOrder(order.id)}
                              className="h-4 w-4 rounded border-slate-300 text-[#0068FF] focus:ring-[#0068FF] cursor-pointer"
                              aria-label={`Chọn đơn ${order.maPhieu}`}
                            />
                          )}
                        </td>
                      )}
                      {/* Mã phiếu & Ngày tạo */}
                      <td className="p-3.5 align-top">
                        <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {order.maPhieu}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          <span>{order.ngayDat}</span>
                        </div>
                      </td>

                      {/* Nhà cung cấp đầy đủ (ẩn trên cổng NCC vì mỗi NCC chỉ xem đơn của chính mình) */}
                      {!isAccessorySupplier && (
                        <td className="p-3.5 align-top">
                          <div className="font-bold text-slate-900 dark:text-white leading-snug">
                            {ncc?.ten_ncc || order.maNcc}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              {order.maNcc}
                            </span>
                            {ncc?.sdt && (
                              <span className="flex items-center gap-0.5">
                                <Phone className="h-2.5 w-2.5" /> {ncc.sdt}
                              </span>
                            )}
                          </div>
                        </td>
                      )}

                      {/* Mục đích / Khách hàng & Lệnh cắt */}
                      <td className="p-3.5 align-top min-w-[165px]">
                        {isInternal ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                            MIMIN (Nội bộ)
                          </span>
                        ) : (
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white leading-snug">
                              {kh?.ten || order.maKhachHang}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {order.diaChiGiao ? `Giao: ${order.diaChiGiao}` : `Mã: ${order.maKhachHang}`}
                            </div>
                          </div>
                        )}
                        {lcDetail.groups.length > 0 && (
                          <div className="mt-1.5 flex flex-col gap-1">
                            {(expandedOrderIds[order.id] ? lcDetail.groups : lcDetail.groups.slice(0, 2)).map((g) => (
                              <div
                                key={g.lenhCatId}
                                className="inline-flex items-center gap-1 rounded-md bg-teal-50/90 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800 px-1.5 py-0.5 text-[10.5px] whitespace-nowrap"
                                title={[g.lenhCatId, g.maSP, g.tenSP].filter(Boolean).join(" · ")}
                              >
                                <Scissors className="h-2.5 w-2.5 shrink-0 text-teal-700 dark:text-teal-300" />
                                <span className="font-mono font-bold text-teal-800 dark:text-teal-200 shrink-0">
                                  {g.lenhCatId}
                                </span>
                                {(g.maSP || g.tenSP) && (
                                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                                    · {g.maSP || g.tenSP}
                                  </span>
                                )}
                              </div>
                            ))}
                            {lcDetail.groups.length > 2 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedOrderIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }));
                                }}
                                className="self-start inline-flex items-center gap-0.5 rounded-md bg-slate-100 hover:bg-teal-100 text-slate-700 hover:text-teal-800 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold transition-colors"
                              >
                                {expandedOrderIds[order.id] ? "Thu gọn" : `+${lcDetail.groups.length - 2} lệnh khác`}
                                <ChevronDown
                                  className={`h-3 w-3 transition-transform ${expandedOrderIds[order.id] ? "rotate-180" : ""}`}
                                />
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Mặt hàng & Số lượng */}
                      <td className="p-3.5 align-top">
                        {(() => {
                          const firstRowItem = items[0];
                          const rowGallery = resolveOrderColorGallery(order, dsLenhCat, visualLookup);
                          const firstRowGallery = rowGallery[0];
                          return (
                            <div className="flex items-start gap-2.5">
                              <div className="relative shrink-0">
                                <MaterialThumbnail
                                  maMau={firstRowItem?.maVatTu || order.maVatTu}
                                  tenMau={firstRowItem?.tenVatTu || order.tenVatTu}
                                  category={firstRowGallery?.category}
                                  loai={firstRowGallery?.loai}
                                  mauSac={firstRowGallery?.mauSac}
                                  hinhAnh={firstRowGallery?.garmentImage || firstRowGallery?.collarImage}
                                  size="sm"
                                  zoomTitle="Bấm xem ảnh màu áo phóng to"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setZoomLightboxState({
                                      maPhieu: order.maPhieu,
                                      entries: rowGallery,
                                      index: 0,
                                    });
                                  }}
                                />
                                <span className="pointer-events-none absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                                  <ZoomIn className="h-2 w-2" />
                                </span>
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                {(() => {
                                  const isRowExpanded = Boolean(expandedOrderIds[order.id]);
                                  const canExpandRow = lcDetail.groups.length > 1 || lcDetail.allItems.length > 3;
                                  const collapsedItems = lcDetail.allItems.slice(0, 3);
                                  const remainingItems = Math.max(0, lcDetail.allItems.length - collapsedItems.length);
                                  const toggleRow = (e: React.MouseEvent) => {
                                    e.stopPropagation();
                                    setExpandedOrderIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }));
                                  };
                                  return (
                                    <>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {boSummary.isBoOrder && (
                                          <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                            Đơn Bo · {boSummary.boItems.length} dòng
                                          </span>
                                        )}
                                        <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                          Tổng: {(totalQty || 0).toLocaleString("vi-VN")} {firstRowItem?.donVi || order.donVi}
                                        </span>
                                        {lcDetail.groups.length > 1 && (
                                          <span className="text-[10.5px] font-semibold text-teal-700 dark:text-teal-300">
                                            · {lcDetail.groups.length} lệnh cắt
                                          </span>
                                        )}
                                        {canExpandRow && (
                                          <button
                                            type="button"
                                            onClick={toggleRow}
                                            className="inline-flex items-center gap-0.5 rounded bg-slate-100 hover:bg-teal-50 text-slate-600 hover:text-teal-700 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold transition-colors"
                                          >
                                            {isRowExpanded ? "Thu gọn" : "Xem đủ"}
                                            <ChevronDown
                                              className={`h-3 w-3 transition-transform ${isRowExpanded ? "rotate-180" : ""}`}
                                            />
                                          </button>
                                        )}
                                      </div>
                                      {isRowExpanded && lcDetail.groups.some((g) => g.items.length > 0) && lcDetail.groups.length > 1 ? (
                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-1.5 pt-0.5">
                                          {lcDetail.groups.map((g) => (
                                            <div
                                              key={`${order.id}-${g.lenhCatId}`}
                                              className="rounded-lg bg-slate-50/90 dark:bg-slate-800/40 px-2 py-1 border border-slate-200/70 dark:border-slate-700/60"
                                            >
                                              <div className="text-[10.5px] font-mono font-bold text-teal-700 dark:text-teal-300 truncate">
                                                {g.lenhCatId}
                                                {g.maSP || g.tenSP ? ` (${g.maSP || g.tenSP})` : ""}
                                              </div>
                                              <div className="flex flex-wrap gap-1 mt-0.5">
                                                {g.items.map((it, idx) => (
                                                  <span
                                                    key={`${order.id}-${g.lenhCatId}-${idx}`}
                                                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-medium text-slate-800 dark:text-slate-200"
                                                  >
                                                    {formatOrderMaterialShortLabel(it)}
                                                  </span>
                                                ))}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-1.5">
                                          {(isRowExpanded ? rowGallery : rowGallery.slice(0, 4)).map((g, idx) => (
                                            <button
                                              key={`${order.id}-row-it-${idx}`}
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setZoomLightboxState({
                                                  maPhieu: order.maPhieu,
                                                  entries: rowGallery,
                                                  index: idx,
                                                });
                                              }}
                                              title={`Bấm xem ảnh màu ${g.colorMeta.displayColorName}`}
                                              className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-slate-50 hover:bg-teal-50 dark:bg-slate-800/60 border border-slate-200/80 hover:border-teal-300 dark:border-slate-700 text-[11px] font-medium text-slate-800 dark:text-slate-200 cursor-zoom-in transition min-w-0"
                                            >
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                {(g.garmentImage || g.collarImage) && (
                                                  <img
                                                    src={g.garmentImage || g.collarImage}
                                                    alt={g.colorMeta.displayColorName}
                                                    className="h-5 w-5 rounded object-cover border border-slate-200 shrink-0"
                                                  />
                                                )}
                                                <ColorSwatchBadge
                                                  maVatTu={g.maVatTu}
                                                  tenVatTu={g.tenVatTu}
                                                  mauSac={g.mauSac}
                                                  quyCach={g.quyCach}
                                                  className="border-0 bg-transparent px-0 py-0 truncate"
                                                />
                                              </div>
                                              <span className="font-mono font-black text-emerald-700 whitespace-nowrap shrink-0">
                                                {g.soLuong.toLocaleString("vi-VN")} {g.donVi}
                                              </span>
                                            </button>
                                          ))}
                                          {!isRowExpanded && rowGallery.length > 4 && (
                                            <button
                                              type="button"
                                              onClick={toggleRow}
                                              className="inline-flex items-center justify-center rounded-lg px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10.5px] font-bold transition-colors cursor-pointer sm:col-span-2"
                                            >
                                              +{rowGallery.length - 4} màu khác
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Giá trị đặt NCC + Khấu trừ lỗi (nếu có) */}
                      <td className="p-3.5 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {(() => {
                          const rowDef = getOrderDefectSummary(order);
                          return (
                            <div>
                              <div>{formatVND(totalBuyAmount)}</div>
                              {rowDef.totalDefects > 0 && (
                                <div className="text-[10.5px] font-bold text-rose-600 mt-0.5">
                                  Lỗi {rowDef.totalDefectUnits} SP
                                  {rowDef.totalDeductionAmount > 0 && ` (-${formatVND(rowDef.totalDeductionAmount)})`}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Hạn giao */}
                      <td className="p-3.5 text-center text-xs font-medium whitespace-nowrap">
                        <div className={deadline.isOverdue ? "text-rose-600 font-bold" : "text-slate-600 dark:text-slate-400"}>
                          {order.ngayGiao || "---"}
                        </div>
                        {deadline.isOverdue && (
                          <span className="inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-bold border border-rose-200">
                            {deadline.label}
                          </span>
                        )}
                      </td>

                      {/* Trạng thái */}
                      <td className="p-3.5 text-center whitespace-nowrap align-middle">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-extrabold border whitespace-nowrap ${statusClass}`}
                        >
                          {getSupplierDisplayStatusLabel(order.trangThai)}
                        </span>
                      </td>

                      {/* Thao tác bố cục 2 tầng chuyên nghiệp, gọn đều */}
                      <td className="p-3.5 align-middle" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col gap-1.5 min-w-[220px]">
                          <div className="flex items-center gap-1.5">
                            {(() => {
                              const nextStep = isAccessorySupplier ? nextStatus(order, user) : null;
                              return nextStep ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (nextStep === "Đã giao") {
                                      setDeliveryProofModal({ order, mode: "deliver" });
                                      return;
                                    }
                                    void updateStatus(order.id, nextStep, user?.name || user?.email || "NCC")
                                      .then(() =>
                                        toast.success(
                                          `${order.maPhieu}: đã chuyển sang ${getSupplierDisplayStatusLabel(nextStep)}`
                                        )
                                      )
                                      .catch((err) => toast.error(err instanceof Error ? err.message : "Lỗi cập nhật"));
                                  }}
                                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg text-white px-3 py-1.5 text-xs font-black transition cursor-pointer whitespace-nowrap shadow-2xs ${
                                    nextStep === "NCC xác nhận"
                                      ? "bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700"
                                      : nextStep === "Đã giao"
                                      ? "bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700"
                                      : "bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800"
                                  }`}
                                  title={`Chuyển đơn sang ${getSupplierDisplayStatusLabel(nextStep)}`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {nextStep === "Đã giao"
                                      ? "Giao hàng · Bằng chứng"
                                      : nextStep === "Hoàn thành"
                                      ? "Hoàn thành"
                                      : getSupplierDisplayStatusLabel(nextStep)}
                                  </span>
                                </button>
                              ) : null;
                            })()}

                            {!isAccessorySupplier && onShareZalo && order.trangThai !== "Đã hủy" && (
                              <button
                                type="button"
                                onClick={() => onShareZalo(order)}
                                className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                  order.zaloSentAt
                                    ? "bg-sky-50 hover:bg-sky-100 text-[#0068FF] border-sky-200"
                                    : "bg-[#0068FF] hover:bg-blue-600 text-white border-[#0068FF]"
                                }`}
                                title="Chuyển tiếp phiếu cắt & đơn đặt Bo sang nhóm Zalo NCC"
                              >
                                <Send className="h-3.5 w-3.5" />
                                <span>{order.zaloSentAt ? "✓ Zalo" : "Gửi Zalo"}</span>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPrintPreviewOrder({ order, target: "ncc" })}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                              title="In phiếu lệnh đặt NCC (chọn khổ A4 / A5 / A6)"
                            >
                              <Printer className="h-3 w-3 shrink-0" />
                              <span>In</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDefectModalOrder(order)}
                              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                                getOrderDefectSummary(order).hasOpenDefect
                                  ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300"
                                  : getOrderDefectSummary(order).totalDefects > 0
                                  ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                                  : "bg-white hover:bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                              title={isAccessorySupplier ? "Xem & cập nhật xử lý lỗi" : "Báo lỗi / đối soát trừ công nợ NCC"}
                            >
                              <Wrench className="h-3 w-3 shrink-0" />
                              <span>
                                {getOrderDefectSummary(order).openDefects > 0
                                  ? `Lỗi (${getOrderDefectSummary(order).openDefects})`
                                  : getOrderDefectSummary(order).totalDefects > 0
                                  ? `Lỗi (${getOrderDefectSummary(order).totalDefects})`
                                  : isAccessorySupplier
                                  ? "Lỗi"
                                  : "Báo lỗi"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 px-2 py-1 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                              title="Xem chi tiết đầy đủ đơn hàng và nhà cung cấp"
                            >
                              <Eye className="h-3 w-3 shrink-0" />
                              <span>Chi tiết</span>
                            </button>

                            {!isAccessorySupplier && onEdit && (
                              <button
                                type="button"
                                onClick={() => onEdit(order)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
                                title="Chỉnh sửa đơn này"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {!isAccessorySupplier && (
                              <button
                                type="button"
                                onClick={() => requestDelete(order.id, order.maPhieu)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer shrink-0"
                                title="Xóa phiếu đặt"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Xem Chi Tiết Đơn Hàng & Thông Tin Nhà Cung Cấp */}
      {liveSelectedOrder && (
        <OrderDetailsModal
          order={liveSelectedOrder}
          onClose={() => {
            setSelectedOrder(null);
            onClearExternalSelectedOrder?.();
          }}
          onEdit={isAccessorySupplier ? undefined : onEdit}
          onDelete={isAccessorySupplier ? undefined : requestDelete}
          onShareZalo={isAccessorySupplier ? undefined : onShareZalo}
          onOpenDefectModal={(targetOrder) => {
            setSelectedOrder(null);
            setDefectModalOrder(targetOrder);
          }}
          onOpenDeliveryProof={(targetOrder, mode) => {
            setSelectedOrder(null);
            setDeliveryProofModal({ order: targetOrder, mode });
          }}
          onOpenPrintPreview={(targetOrder, printTarget) =>
            setPrintPreviewOrder({ order: targetOrder, target: printTarget })
          }
          onOpenZoom={(maPhieu, entries, index) =>
            setZoomLightboxState({ maPhieu, entries, index })
          }
          onZoomProof={(url, caption) => setProofZoomState({ url, caption })}
        />
      )}

      <DeliveryProofModal
        order={deliveryProofModal?.order || null}
        mode={deliveryProofModal?.mode || "deliver"}
        onClose={() => setDeliveryProofModal(null)}
        onConfirm={async ({ hinhAnh, ghiChu }) => {
          if (!deliveryProofModal) return;
          const actor = user?.name || user?.email || user?.maNV || "NCC";
          const targetStatus: TrangThaiPhieuDatNcc =
            deliveryProofModal.mode === "deliver"
              ? "Đã giao"
              : deliveryProofModal.order.trangThai;
          await confirmDeliveryWithProof(deliveryProofModal.order.id, {
            nguoiCapNhat: actor,
            hinhAnh,
            ghiChu,
            nextStatus: targetStatus,
          });
          toast.success(
            deliveryProofModal.mode === "deliver"
              ? `${deliveryProofModal.order.maPhieu}: đã xác nhận Giao hàng`
              : `${deliveryProofModal.order.maPhieu}: đã lưu bằng chứng giao hàng`
          );
        }}
      />

      {proofZoomState && (
        <div
          className="fixed inset-0 z-[10060] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProofZoomState(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-3 max-w-lg w-full space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {proofZoomState.caption}
              </div>
              <button
                type="button"
                onClick={() => setProofZoomState(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={proofZoomState.url}
              alt={proofZoomState.caption}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      <OrderColorImageLightbox
        open={Boolean(zoomLightboxState)}
        onClose={() => setZoomLightboxState(null)}
        maPhieu={zoomLightboxState?.maPhieu || ""}
        entries={zoomLightboxState?.entries || []}
        initialIndex={zoomLightboxState?.index || 0}
      />

      <PhieuDatPrintPreviewModal
        open={Boolean(printPreviewOrder)}
        onClose={() => setPrintPreviewOrder(null)}
        order={printPreviewOrder?.order || null}
        target={printPreviewOrder?.target || "ncc"}
        supplier={
          printPreviewOrder
            ? nccList.find(
                (n) =>
                  n.ma_ncc === printPreviewOrder.order.maNcc ||
                  n.id === printPreviewOrder.order.maNcc
              )
            : null
        }
        customer={
          printPreviewOrder
            ? khachHangList.find(
                (k) =>
                  k.maKH === printPreviewOrder.order.maKhachHang ||
                  k.id === printPreviewOrder.order.maKhachHang
              )
            : null
        }
        lenhCatList={dsLenhCat}
        visualLookup={visualLookup}
      />

      {/* Modal Báo & Xử Lý Lỗi Đơn Hàng */}
      <SupplierDefectModal
        open={Boolean(liveDefectOrder)}
        order={liveDefectOrder}
        actorName={user?.name || user?.email || "NCC"}
        isSupplierUser={isAccessorySupplier}
        onClose={() => {
          setDefectModalOrder(null);
          onClearExternalDefectOrder?.();
        }}
        onSaveDefect={upsertDefect}
      />

      {/* Hộp thoại xác nhận xóa đơn hàng */}
      <ConfirmDialog
        open={Boolean(pendingDeleteOrder)}
        onClose={() => setPendingDeleteOrder(null)}
        onConfirm={confirmDeleteOrder}
        variant="danger"
        title="Xác nhận xóa đơn đặt hàng"
        description={
          pendingDeleteOrder
            ? `Bạn có chắc chắn muốn xóa phiếu đặt "${pendingDeleteOrder.maPhieu}"${
                pendingDeleteOrder.tenNcc ? ` (${pendingDeleteOrder.tenNcc})` : ""
              } không?\n\nDữ liệu sẽ được xóa đồng bộ trên cả hệ thống và Supabase.`
            : ""
        }
        confirmLabel="Đồng ý xóa"
        cancelLabel="Huỷ"
      />

      {showGopModal && visibleSelectedOrders.length >= 2 && (
        <GopDonZaloModal
          open={showGopModal}
          onClose={() => setShowGopModal(false)}
          selectedOrders={visibleSelectedOrders}
          dsLenhCat={dsLenhCat}
          nccList={nccList}
          staffName={user?.name}
          onConfirmSend={(mergedOrder, sourceIds) => {
            setShowGopModal(false);
            onShareConsolidatedZalo?.(mergedOrder, sourceIds);
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// MODAL CHI TIẾT ĐƠN HÀNG - THỐNG KÊ TOÀN DIỆN & THÔNG TIN NCC ĐẦY ĐỦ
// ============================================================================
function OrderDetailsModal({
  order,
  onClose,
  onEdit,
  onDelete,
  onShareZalo,
  onOpenDefectModal,
  onOpenDeliveryProof,
  onOpenPrintPreview,
  onOpenZoom,
  onZoomProof,
}: {
  order: PhieuDatNccPhuLieu;
  onClose: () => void;
  onEdit?: (order: PhieuDatNccPhuLieu) => void;
  onDelete?: (id: string, maPhieu: string) => void;
  onShareZalo?: (order: PhieuDatNccPhuLieu) => void;
  onOpenDefectModal?: (order: PhieuDatNccPhuLieu) => void;
  onOpenDeliveryProof?: (order: PhieuDatNccPhuLieu, mode: "deliver" | "update_proof") => void;
  onOpenPrintPreview: (order: PhieuDatNccPhuLieu, target: "ncc" | "customer") => void;
  onOpenZoom: (maPhieu: string, entries: OrderItemVisualGalleryEntry[], index: number) => void;
  onZoomProof?: (url: string, caption: string) => void;
}) {
  const isInternal = isInternalMiminOrder(order);
  const { list: nccList } = useNhaCungCap();
  const { list: khachHangList } = useKhachHang();
  const { dsLenhCat } = useLenhCat();
  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [order.id]);
  const lcDetail = useMemo(() => getOrderLenhCatDetail(order, dsLenhCat), [order, dsLenhCat]);
  const gallery = useMemo(
    () => resolveOrderColorGallery(order, dsLenhCat, visualLookup),
    [order, dsLenhCat, visualLookup]
  );

  // Tìm NCC chi tiết từ Store
  const supplier = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
  // Tìm Khách Hàng từ Store
  const customer = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);

  // Danh sách mặt hàng
  const items = getNormalizedOrderItems(order);

  // Tính toán số liệu
  const tienMua = items.reduce((sum, item) => sum + item.soLuong * item.donGiaMua, 0);
  const doanhThu = isInternal ? 0 : items.reduce((sum, item) => sum + item.soLuong * item.donGiaBan, 0);
  const giaVon = tienMua + Number(order.phiVanChuyen || 0) + Number(order.chiPhiKhac || 0);
  const loiNhuan = isInternal ? 0 : doanhThu - giaVon;
  const vatDauRa = isInternal ? 0 : (doanhThu * Number(order.thueVat || 0)) / 100;
  const tongHoaDon = doanhThu + vatDauRa;
  const bienLoiNhuan = doanhThu > 0 ? (loiNhuan / doanhThu) * 100 : 0;
  const totalQty = items.reduce((sum, item) => sum + item.soLuong, 0);
  const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, getTodayIsoDate());

  const statusClass =
    PHIEU_DAT_STATUS_COLORS[order.trangThai] || "bg-slate-100 text-slate-700 border-slate-200";

  const handleCopyText = (val: string, label: string) => {
    if (!val || typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(val).then(() => toast.success(`Đã copy ${label}: ${val}`));
  };
  const defectSummary = getOrderDefectSummary(order);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-3xl bg-white shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-150 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================== */}
        {/* HEADER CHI TIẾT ĐƠN HÀNG                                       */}
        {/* ============================================================== */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 p-4 sm:p-5 md:px-7 bg-slate-50 dark:bg-slate-850">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 p-2.5 shrink-0">
              <FileText className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold font-mono text-emerald-800 dark:text-emerald-400">
                  {order.maPhieu}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${statusClass}`}
                >
                  {order.trangThai}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Tạo bởi <b>{order.nguoiTao || "Hồ Minh Sang"}</b> ·{" "}
                {new Date(order.createdAt).toLocaleString("vi-VN")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPrintPreview(order, "ncc")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F3D4C] hover:bg-[#125263] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              title="Chọn khổ giấy A4 / A5 / A6 & In Lệnh Đặt NCC"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">In A4 / A5 / A6</span>
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 transition"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* CONTENT NỘI DUNG CHI TIẾT                                       */}
        {/* ============================================================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-7 space-y-5">
          {/* 1. KHỐI THÔNG TIN NHÀ CUNG CẤP & ĐƠN VỊ NHẬN HÀNG RÕ RÀNG, CĂN LƯỚI CHUẨN */}
          <div className="grid gap-4 md:grid-cols-2 items-stretch">
            {/* Box Nhà Cung Cấp */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/55 via-white to-teal-50/35 dark:from-emerald-950/25 dark:via-slate-900 dark:to-slate-900 flex flex-col justify-between overflow-hidden shadow-xs">
              <div>
                <div className="px-4 py-3 bg-emerald-100/60 dark:bg-emerald-950/50 border-b border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200">
                    <span className="p-1.5 rounded-lg bg-white dark:bg-slate-900 text-emerald-700 shadow-2xs">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <span>Thông Tin Nhà Cung Cấp</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {supplier?.loai && (
                      <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white/90 text-emerald-800 border border-emerald-200">
                        {supplier.loai}
                      </span>
                    )}
                    <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-md bg-[#0F3D4C] text-white">
                      {order.maNcc}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2.5 text-xs">
                  <div className="grid grid-cols-[106px_1fr] gap-x-3 items-baseline">
                    <span className="text-slate-500 font-medium">Tên NCC / Xưởng:</span>
                    <b className="text-slate-900 dark:text-white text-sm leading-snug">
                      {supplier?.ten_ncc || order.maNcc}
                    </b>
                  </div>

                  <div className="grid grid-cols-[106px_1fr] gap-x-3 items-baseline">
                    <span className="text-slate-500 font-medium">Người liên hệ:</span>
                    <b className="text-slate-800 dark:text-slate-200">
                      {supplier?.nguoi_lh || supplier?.ten_ncc || "Chưa cập nhật"}
                    </b>
                  </div>

                  <div className="grid grid-cols-[106px_1fr] gap-x-3 items-center">
                    <span className="text-slate-500 font-medium flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>Hotline / SĐT:</span>
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <b className="font-mono text-sm text-emerald-700 dark:text-emerald-400">
                        {supplier?.sdt || "Chưa cập nhật"}
                      </b>
                      {supplier?.sdt && (
                        <>
                          <a
                            href={`tel:${supplier.sdt.replace(/[^0-9+]/g, "")}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold"
                          >
                            Gọi
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyText(supplier.sdt || "", "SĐT NCC")}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-semibold cursor-pointer"
                          >
                            <Copy className="h-2.5 w-2.5" /> Copy
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-[106px_1fr] gap-x-3 items-start">
                    <span className="text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>Địa chỉ xưởng:</span>
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                      {supplier?.dia_chi || "Chưa cập nhật địa chỉ xưởng"}
                    </span>
                  </div>

                  {supplier?.mst && (
                    <div className="grid grid-cols-[106px_1fr] gap-x-3 items-baseline">
                      <span className="text-slate-500 font-medium flex items-center gap-1">
                        <Hash className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>Mã số thuế:</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {supplier.mst}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-4 py-2.5 bg-emerald-50/80 dark:bg-emerald-950/30 border-t border-emerald-200/70 dark:border-emerald-800/60 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10.5px] text-slate-500 flex items-center gap-1">
                    <CreditCard className="h-3 w-3" /> Công nợ NCC hiện tại
                  </span>
                  <span className="font-mono font-black text-sm text-amber-700 dark:text-amber-400">
                    {formatVND(supplier?.cong_no || 0)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10.5px] text-slate-500 block">Giá trị đơn đặt này</span>
                  <span className="font-mono font-black text-sm text-emerald-700 dark:text-emerald-300">
                    {formatVND(tienMua)}
                  </span>
                </div>
              </div>
            </div>

            {/* Box Đơn Vị Nhận Hàng (Nội Bộ MIMIN) hoặc Khách Hàng */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-50/80 via-white to-sky-50/30 dark:from-slate-850 dark:via-slate-900 dark:to-slate-900 flex flex-col justify-between overflow-hidden shadow-xs">
              <div>
                <div className="px-4 py-3 bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#0F3D4C] dark:text-teal-200">
                    <span className="p-1.5 rounded-lg bg-white dark:bg-slate-900 text-teal-700 shadow-2xs">
                      <UserRound className="h-4 w-4" />
                    </span>
                    <span>
                      {isInternal ? "Đơn Vị Nhận Hàng (Nội Bộ)" : "Khách Hàng / Xưởng Nhận"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                        deadline.isOverdue
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : deadline.state === "delivered"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {deadline.label}
                    </span>
                    <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-md bg-teal-700 text-white">
                      {isInternal ? "MIMIN" : order.maKhachHang}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2.5 text-xs">
                  {isInternal ? (
                    <>
                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-baseline">
                        <span className="text-slate-500 font-medium">Đơn vị nhận:</span>
                        <div>
                          <b className="text-slate-900 dark:text-white text-sm leading-snug block">
                            CÔNG TY TNHH DỆT MAY GIÀU SANG · POLOMIMIN®
                          </b>
                          <span className="text-[11px] text-slate-500 font-mono">
                            MST: 0318507560 · Thương hiệu POLOMIMIN®
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-baseline">
                        <span className="text-slate-500 font-medium">Mục đích nhập:</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          Nhập kho phụ liệu nội bộ phục vụ sản xuất
                        </span>
                      </div>

                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-center">
                        <span className="text-slate-500 font-medium flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span>SĐT kho / Đặt:</span>
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <b className="font-mono text-teal-700 dark:text-teal-300">0774 480 916</b>
                          <span className="text-slate-500">
                            · Phụ trách: <b className="text-slate-800 dark:text-slate-200">{order.nguoiTao || "Hồ Minh Sang"}</b>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-start">
                        <span className="text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span>Kho giao hàng:</span>
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                          {order.diaChiGiao ||
                            "Kho phụ liệu MIMIN · 13/4E2, Ấp 3, Đ. Xuân Thới Sơn 19, Xã Xuân Thới Sơn, TP. HCM"}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-baseline">
                        <span className="text-slate-500 font-medium">Khách hàng:</span>
                        <b className="text-slate-900 dark:text-white text-sm leading-snug">
                          {customer?.ten || order.maKhachHang}
                        </b>
                      </div>

                      {customer?.sdt && (
                        <div className="grid grid-cols-[112px_1fr] gap-x-3 items-center">
                          <span className="text-slate-500 font-medium flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                            <span>SĐT nhận:</span>
                          </span>
                          <b className="font-mono text-teal-700 dark:text-teal-300">{customer.sdt}</b>
                        </div>
                      )}

                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-start">
                        <span className="text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span>Địa chỉ nhận:</span>
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                          {order.diaChiGiao || customer?.diaChi || "Theo thỏa thuận"}
                        </span>
                      </div>

                      <div className="grid grid-cols-[112px_1fr] gap-x-3 items-baseline">
                        <span className="text-slate-500 font-medium flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                          <span>Hình thức giao:</span>
                        </span>
                        <span className="font-bold text-teal-700 dark:text-teal-400">
                          {order.giaoThangKhach ? "NCC giao thẳng cho khách" : "Về kho MIMIN trước khi giao"}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200/80 dark:border-slate-700 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-[10.5px] text-slate-500 block">Ngày đặt</span>
                  <b className="text-slate-900 dark:text-slate-100 font-mono">{order.ngayDat || "---"}</b>
                </div>
                <div>
                  <span className="text-[10.5px] text-slate-500 block">Hạn giao hàng</span>
                  <b
                    className={`font-mono ${
                      deadline.isOverdue ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {order.ngayGiao || "---"}
                  </b>
                </div>
                <div className="text-right">
                  <span className="text-[10.5px] text-slate-500 block">Quy mô đơn</span>
                  <b className="font-mono text-[#0F3D4C] dark:text-teal-300">
                    {totalQty.toLocaleString("vi-VN")} {items[0]?.donVi || order.donVi} ({items.length} màu)
                  </b>
                </div>
              </div>
            </div>
          </div>

          {/* 1.5 KHỐI LỆNH CẮT LIÊN QUAN & BO ĐÃ ĐẶT */}
          {lcDetail.groups.length > 0 && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-800/60 bg-teal-50/40 dark:bg-teal-950/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-teal-800 dark:text-teal-300">
                  <Scissors className="h-4 w-4 text-teal-600" />
                  <span>
                    Lệnh cắt liên kết ({lcDetail.lenhCatIds.length} lệnh
                    {lcDetail.allBoItems.length > 0
                      ? ` · ${lcDetail.allBoItems.length} dòng Bo · ${lcDetail.totalBoQty.toLocaleString("vi-VN")} bộ`
                      : ""}
                    )
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                {lcDetail.groups.map((g) => {
                  const showList = g.boItems.length > 0 ? g.boItems : g.items;
                  return (
                    <div
                      key={`modal-lc-${g.lenhCatId}`}
                      className="rounded-xl bg-white dark:bg-slate-900 border border-teal-200/70 dark:border-teal-800/50 p-3 space-y-1.5"
                    >
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200">
                          {g.lenhCatId}
                        </span>
                        {(g.maSP || g.tenSP) && (
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {[g.maSP, g.tenSP].filter(Boolean).join(" · ")}
                          </span>
                        )}
                        {g.hanHoanThanh && (
                          <span className="text-[11px] text-slate-500">Hạn SX: {g.hanHoanThanh}</span>
                        )}
                      </div>
                      {showList.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {showList.map((it, idx) => (
                            <span
                              key={`modal-lc-it-${g.lenhCatId}-${idx}`}
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                            >
                              {formatOrderMaterialShortLabel(it)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. BẢNG CHI TIẾT TỪNG VẬT TƯ ĐÃ ĐẶT (HIỂN THỊ ĐỦ ẢNH ÁO + BO & BẤM PHÓNG TO) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="h-4 w-4 text-emerald-600" />
                Danh Sách Vật Tư Đặt Hàng ({items.length} màu / mặt hàng · {totalQty.toLocaleString("vi-VN")}{" "}
                {items[0]?.donVi || "đơn vị"})
              </h3>
              {gallery.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenZoom(order.maPhieu, gallery, 0)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  <span>Xem ảnh màu áo lớn ({gallery.length} màu)</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
              <table className="w-full min-w-[720px] text-xs sm:text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-800/60 text-left text-xs font-bold text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Ảnh Áo &amp; Bo / Mẫu Vật Tư</th>
                    <th className="p-3">Màu Sắc / Quy Cách</th>
                    <th className="p-3 text-right">Số Lượng</th>
                    <th className="p-3 text-right">Đơn Giá Mua</th>
                    {!isInternal && <th className="p-3 text-right">Đơn Giá Bán</th>}
                    <th className="p-3 text-right">Thành Tiền Mua</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {gallery.map((g, idx) => {
                    const item = items[idx];
                    const hasDual =
                      Boolean(g.garmentImage) &&
                      Boolean(g.collarImage) &&
                      g.garmentImage !== g.collarImage;
                    return (
                    <tr key={g.itemId || idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenZoom(order.maPhieu, gallery, idx)}
                              className="relative group rounded-xl cursor-zoom-in focus:outline-none"
                              title="Bấm phóng to ảnh màu áo & bo cổ"
                            >
                              <MaterialThumbnail
                                maMau={g.maVatTu}
                                tenMau={g.tenVatTu}
                                category={g.category}
                                loai={g.loai}
                                mauSac={g.mauSac}
                                hinhAnh={g.garmentImage || g.collarImage}
                                size="md"
                                className="ring-1 ring-slate-200 group-hover:ring-2 group-hover:ring-[#0F3D4C]"
                              />
                              <span className="absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                                <ZoomIn className="h-2.5 w-2.5" />
                              </span>
                            </button>
                            {hasDual && (
                              <button
                                type="button"
                                onClick={() => onOpenZoom(order.maPhieu, gallery, idx)}
                                className="rounded-xl cursor-zoom-in"
                                title={g.useCollarCropFromGarment ? "Cổ áo cắt từ ảnh mẫu" : "Bấm xem ảnh Bo cổ lớn"}
                              >
                                {g.useCollarCropFromGarment && g.garmentImage ? (
                                  <div className="h-10 w-10 rounded-xl overflow-hidden border border-emerald-200 ring-1 ring-emerald-200 hover:ring-2 hover:ring-emerald-500 bg-white">
                                    <CollarPreviewImg
                                      garmentUrl={g.garmentImage}
                                      fallbackCollarUrl={g.collarImage}
                                      preferCroppedCollar
                                      alt={`Cổ ${g.colorMeta.displayColorName}`}
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                ) : (
                                  <MaterialThumbnail
                                    maMau={g.maVatTu}
                                    tenMau={g.tenVatTu}
                                    category="bo_co"
                                    loai="Bo cổ"
                                    mauSac={g.mauSac}
                                    hinhAnh={g.collarImage}
                                    size="sm"
                                    className="ring-1 ring-emerald-200 hover:ring-2 hover:ring-emerald-500"
                                  />
                                )}
                              </button>
                            )}
                          </div>
                          <div>
                            <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {g.displaySku}
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenZoom(order.maPhieu, gallery, idx)}
                              className="font-semibold text-left text-slate-900 dark:text-white hover:text-[#0F3D4C] hover:underline cursor-pointer"
                            >
                              {g.tenVatTu}
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">
                        <ColorSwatchBadge
                          maVatTu={g.maVatTu}
                          tenVatTu={g.tenVatTu}
                          mauSac={g.mauSac}
                          quyCach={g.quyCach}
                          size="md"
                        />
                        <div className="text-[11px] opacity-75 line-clamp-1 mt-1">
                          {g.quyCach || "Theo thỏa thuận"}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {g.soLuong.toLocaleString("vi-VN")}{" "}
                        <span className="text-[11px] font-normal text-slate-500">{g.donVi}</span>
                      </td>
                      <td className="p-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {formatVND(g.donGiaMua)}
                      </td>
                      {!isInternal && (
                        <td className="p-3 text-right font-mono font-bold text-emerald-600">
                          {formatVND(item?.donGiaBan || 0)}
                        </td>
                      )}
                      <td className="p-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {formatVND(g.thanhTienMua)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2.5 GHI NHẬN & XỬ LÝ LỖI */}
          {defectSummary.totalDefects > 0 && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Wrench className="h-4 w-4 text-amber-600" />
                  <span>
                    Xử lý lỗi sản xuất ({defectSummary.openDefects} cần xử lý · {defectSummary.resolvedDefects} đã khắc phục)
                  </span>
                </div>
                {onOpenDefectModal && (
                  <button
                    type="button"
                    onClick={() => onOpenDefectModal(order)}
                    className="text-xs font-bold text-amber-800 hover:underline cursor-pointer"
                  >
                    Mở xử lý lỗi →
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {defectSummary.financialLogs.map((d) => (
                  <div
                    key={d.id}
                    className="text-xs rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      {d.maVatTu && <span className="font-mono font-bold text-teal-800 mr-1.5">[{d.maVatTu}]</span>}
                      <b>{d.loaiLoi}</b>
                      {d.soLuongLoi > 0 && <span className="ml-1.5 font-mono font-bold text-rose-600">({d.soLuongLoi} SP)</span>}
                      {d.resolvedTienTru > 0 && (
                        <span className={`ml-1.5 font-mono font-bold ${d.isDeducted ? "text-rose-700" : "text-emerald-700 line-through"}`}>
                          {d.isDeducted ? `-${formatVND(d.resolvedTienTru)}` : `${formatVND(d.resolvedTienTru)} (Đã bù)`}
                        </span>
                      )}
                      {d.moTa && <span className="text-slate-600 ml-1.5">— {d.moTa}</span>}
                      {d.cachXuLy && <div className="text-[11px] text-emerald-700 mt-0.5">↳ Xử lý: {d.cachXuLy}</div>}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                        d.trangThai === "da_khac_phuc"
                          ? d.hinhThucXuLy === "tru_cong_no"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : d.trangThai === "dang_xu_ly"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {d.trangThai === "da_khac_phuc"
                        ? d.hinhThucXuLy === "tru_cong_no"
                          ? "Chốt trừ công nợ"
                          : "Đã bù đạt"
                        : d.trangThai === "dang_xu_ly"
                        ? "Đang xử lý"
                        : "Chờ xử lý"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2.6 BẰNG CHỨNG GIAO HÀNG (NẾU CÓ) */}
          {(order.chungTuGiaoHang?.hinhAnh?.length || order.chungTuGiaoHang?.ghiChu || order.trangThai === "Đã giao" || order.trangThai === "Hoàn thành") && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-teal-600" />
                  <span>
                    Bằng chứng giao hàng
                    {order.chungTuGiaoHang?.hinhAnh?.length
                      ? ` (${order.chungTuGiaoHang.hinhAnh.length} ảnh)`
                      : ""}
                  </span>
                </div>
                {onOpenDeliveryProof && (
                  <button
                    type="button"
                    onClick={() => onOpenDeliveryProof(order, "update_proof")}
                    className="text-xs font-bold text-[#0F3D4C] dark:text-teal-300 hover:underline cursor-pointer"
                  >
                    {order.chungTuGiaoHang?.hinhAnh?.length ? "Bổ sung / sửa bằng chứng →" : "+ Thêm bằng chứng giao hàng"}
                  </button>
                )}
              </div>

              {order.chungTuGiaoHang?.hinhAnh?.length ? (
                <div className="flex flex-wrap gap-2">
                  {order.chungTuGiaoHang.hinhAnh.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        onZoomProof?.(f.dataUrl, `${order.maPhieu} · Bằng chứng giao hàng`)
                      }
                      className="h-16 w-16 rounded-xl overflow-hidden border border-teal-200 bg-white shadow-2xs hover:ring-2 hover:ring-teal-500 transition cursor-zoom-in"
                    >
                      <img src={f.dataUrl} alt={f.name} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">Chưa có ảnh bằng chứng đính kèm.</div>
              )}

              {order.chungTuGiaoHang?.ghiChu && (
                <div className="text-xs text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-slate-900 rounded-xl border border-teal-200/70 px-3 py-2">
                  <b>Ghi chú giao:</b> {order.chungTuGiaoHang.ghiChu}
                  {order.chungTuGiaoHang.nguoiGiao && (
                    <span className="ml-2 text-[11px] text-slate-500">
                      · {order.chungTuGiaoHang.nguoiGiao}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. THỐNG KÊ TÀI CHÍNH & LỢI NHUẬN (MÀU XANH LÁ SÁNG THEO YÊU CẦU) */}
          <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
            {/* Ghi chú & Chi phí phụ */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" /> Ghi Chú & Chi Phí Phụ
              </h3>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs bg-slate-50/60 dark:bg-slate-800/30 text-slate-600 dark:text-slate-300 space-y-2">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Ghi chú đơn hàng:
                  </span>
                  <p className="mt-0.5 whitespace-pre-wrap">{order.ghiChu || "Không có ghi chú thêm."}</p>
                </div>
                {order.quyCach && (
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Quy cách kỹ thuật dệt:
                    </span>
                    <p className="mt-0.5 whitespace-pre-wrap">{order.quyCach}</p>
                  </div>
                )}
              </div>

              {/* Chi phí vận chuyển và chi phí khác */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-slate-400 block text-[11px]">Phí vận chuyển</span>
                  <b className="font-mono text-slate-800 dark:text-slate-200">
                    {formatVND(order.phiVanChuyen || 0)}
                  </b>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-slate-400 block text-[11px]">Chi phí khác</span>
                  <b className="font-mono text-slate-800 dark:text-slate-200">
                    {formatVND(order.chiPhiKhac || 0)}
                  </b>
                </div>
              </div>
            </div>

            {/* Thẻ Thống Kê Tài Chính Xanh Lá Sáng Rực Rỡ */}
            <div>
              <div className="rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-700 text-white p-5 shadow-lg shadow-emerald-600/15">
                {!isInternal ? (
                  <div>
                    <div className="text-xs font-bold text-emerald-100 uppercase tracking-wider">
                      LỢI NHUẬN DỰ KIẾN
                    </div>
                    <div className="text-2xl sm:text-3xl font-black font-mono mt-1 text-white">
                      {formatVND(loiNhuan)}
                    </div>
                    <div className="text-xs text-emerald-100 mt-1 font-semibold">
                      Biên lợi nhuận: {bienLoiNhuan.toFixed(1)}%
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-bold text-emerald-100 uppercase tracking-wider">
                      TỔNG GIÁ VỐN MUA NCC
                    </div>
                    <div className="text-2xl sm:text-3xl font-black font-mono mt-1 text-white">
                      {formatVND(giaVon)}
                    </div>
                    <div className="text-xs text-emerald-100 mt-1">
                      Đã bao gồm tiền hàng và phí vận chuyển
                    </div>
                  </div>
                )}

                <div className="mt-4 pt-3.5 border-t border-white/20 space-y-2 text-xs">
                  <div className="flex justify-between text-emerald-50">
                    <span>Tiền hàng NCC:</span>
                    <b className="font-mono">{formatVND(tienMua)}</b>
                  </div>
                  {defectSummary.totalDeductionAmount > 0 && (
                    <>
                      <div className="flex justify-between text-amber-200 font-bold">
                        <span>Khấu trừ lỗi ({defectSummary.totalDefectUnits} SP):</span>
                        <b className="font-mono">-{formatVND(defectSummary.totalDeductionAmount)}</b>
                      </div>
                      <div className="flex justify-between text-white font-black">
                        <span>Thực tính NCC sau lỗi:</span>
                        <b className="font-mono">{formatVND(defectSummary.netOrderAmount)}</b>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-emerald-50">
                    <span>Tổng giá vốn:</span>
                    <b className="font-mono">{formatVND(giaVon)}</b>
                  </div>

                  {!isInternal && (
                    <>
                      <div className="flex justify-between text-emerald-50">
                        <span>Doanh thu trước VAT:</span>
                        <b className="font-mono">{formatVND(doanhThu)}</b>
                      </div>
                      <div className="flex justify-between text-emerald-50">
                        <span>VAT ({order.thueVat || 0}%):</span>
                        <b className="font-mono">{formatVND(vatDauRa)}</b>
                      </div>
                      <div className="pt-2 border-t border-white/25 flex justify-between text-sm font-bold text-white">
                        <span>Tổng hóa đơn khách:</span>
                        <span className="font-mono text-base">{formatVND(tongHoaDon)}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================== */}
        {/* FOOTER ACTIONS                                                 */}
        {/* ============================================================== */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 p-4 sm:p-5 bg-slate-50 dark:bg-slate-850 shrink-0">
          <div>
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(order.id, order.maPhieu);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa Phiếu</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenDefectModal && (
              <button
                type="button"
                onClick={() => onOpenDefectModal(order)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  defectSummary.hasOpenDefect
                    ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                }`}
              >
                <Wrench className="h-4 w-4" />
                <span>
                  {defectSummary.openDefects > 0
                    ? `Xử lý lỗi (${defectSummary.openDefects})`
                    : "Báo / Xử lý lỗi"}
                </span>
              </button>
            )}

            {onShareZalo && order.trangThai !== "Đã hủy" && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onShareZalo(order);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{order.zaloSentAt ? "Gửi lại Nhóm Zalo" : "Chuyển tiếp Zalo"}</span>
              </button>
            )}

            {!isInternal && (
              <button
                type="button"
                onClick={() => onOpenPrintPreview(order, "customer")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 text-xs font-bold transition cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>In Phiếu Khách</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenPrintPreview(order, "ncc")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold transition cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>In Phiếu (A4 / A5 / A6)</span>
            </button>

            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onEdit(order);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
                <span>Sửa Đơn Này</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
