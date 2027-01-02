"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  PackageCheck,
  Phone,
  Printer,
  RotateCcw,
  Scissors,
  Search,
  Truck,
  UserRound,
  Wrench,
  X,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import type { AppUser } from "@/components/session-provider";
import type { PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "@/lib/data/phieu-dat-ncc";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { useKhachHang } from "@/lib/data/khach-hang-store";
import { useWorkspace, type OrganizationWorkspace } from "@/lib/workspace-context";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { KHO_VAT_TU, formatVND } from "@/lib/data/real-data";
import { extractPoLenhCatIds } from "@/lib/dieu-phoi-vat-tu";
import { nhapKhoTuPhieuDatNcc } from "@/lib/kho-phu-lieu-sync";
import { isAccessorySupplierRole } from "@/lib/permissions";
import {
  PHIEU_DAT_STATUS_COLORS,
  SUPPLIER_STAGE_STEPS,
  buildPartnerReminderMessage,
  filterOrdersForSupplierIsolation,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getNextSupplierWorkflowStatus,
  getNormalizedOrderItems,
  getOrderBoSummary,
  getOrderBuyAmount,
  getOrderDefectSummary,
  getSupplierDisplayStatusLabel,
  getSupplierStageIndex,
  getTodayIsoDate,
  isInternalMiminOrder,
  normalizeTextVi,
  readLiveAccessoryVisualLookup,
  resolveOrderColorGallery,
  type OrderItemVisualGalleryEntry,
  type SupplierDirectoryLookupLite,
} from "./phieu-dat-ncc-utils";
import { MaterialThumbnail } from "./material-thumbnail";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { PhieuDatPrintPreviewModal } from "./PhieuDatPrintPreviewModal";
import { DeliveryProofModal } from "./DeliveryProofModal";
import { OrderColorImageLightbox } from "./OrderColorImageLightbox";
import { CollarPreviewImg } from "./CollarPreviewImg";

const STATUS_FLOW: TrangThaiPhieuDatNcc[] = [
  "Đã gửi NCC",
  "NCC xác nhận",
  "Đã giao",
  "Hoàn thành",
];

export function scopeOrders(
  orders: PhieuDatNccPhuLieu[],
  user: AppUser | null,
  workspaces: OrganizationWorkspace[],
  nccDirectory?: ReadonlyArray<SupplierDirectoryLookupLite>
) {
  return filterOrdersForSupplierIsolation(orders, user, workspaces, nccDirectory);
}

export function nextStatus(order: PhieuDatNccPhuLieu, user: AppUser | null): TrangThaiPhieuDatNcc | null {
  return getNextSupplierWorkflowStatus(order, user?.role);
}

type ProgressQuickFilter = "all" | "overdue" | "bo_pending" | "in_progress" | "delivered";
type ProgressSort = "urgency" | "newest" | "deadline_asc";

export function TheoDoiTienDo({
  user,
  onOpenOrderDetails,
  onOpenDefectModal,
}: {
  user: AppUser | null;
  onOpenOrderDetails?: (order: PhieuDatNccPhuLieu) => void;
  onOpenDefectModal?: (order: PhieuDatNccPhuLieu) => void;
}) {
  const { orders, loading, saveOrder, updateStatus, confirmDeliveryWithProof } = usePhieuDatNcc();
  const { list: nccList } = useNhaCungCap();
  const { list: khachHangList } = useKhachHang();
  const { dsLenhCat } = useLenhCat();
  const { workspaces } = useWorkspace();

  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<ProgressQuickFilter>("all");
  const [filterNcc, setFilterNcc] = useState<string>("all");
  const [sortBy, setSortBy] = useState<ProgressSort>("urgency");
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});
  const [importingId, setImportingId] = useState<string | null>(null);
  const [printPreviewOrder, setPrintPreviewOrder] = useState<PhieuDatNccPhuLieu | null>(null);
  const [deliveryProofModal, setDeliveryProofModal] = useState<{
    order: PhieuDatNccPhuLieu;
    mode: "deliver" | "update_proof";
  } | null>(null);
  const [zoomLightboxState, setZoomLightboxState] = useState<{
    maPhieu: string;
    entries: OrderItemVisualGalleryEntry[];
    index: number;
  } | null>(null);
  const [proofZoomState, setProofZoomState] = useState<{ url: string; caption: string } | null>(null);

  const isAccessorySupplier = isAccessorySupplierRole(user?.role);
  const todayStr = getTodayIsoDate();
  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [orders]);
  const scopedOrders = useMemo(
    () => scopeOrders(orders, user, workspaces, nccList),
    [orders, user, workspaces, nccList]
  );

  const enrichedOrders = useMemo(() => {
    return scopedOrders.map((order) => {
      const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
      const kh = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);
      const items = getNormalizedOrderItems(order);
      const boSummary = getOrderBoSummary(order);
      const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
      const buyAmount = getOrderBuyAmount(order);
      const lcIds = extractPoLenhCatIds(order);
      const matchingHans = lcIds
        .map((id) => dsLenhCat.find((lc) => lc.id.toUpperCase() === id.toUpperCase())?.hanHoanThanh)
        .filter((d): d is string => Boolean(d));
      const earliestHanLC =
        matchingHans.length > 0
          ? matchingHans.sort((a, b) => a.localeCompare(b))[0]
          : order.hanHoanThanhLC || "";
      let boSewingRisk: { marginDays: number; earliestHanLC: string } | null = null;
      if (deadline.isUndelivered && (boSummary.isBoOrder || lcIds.length > 0) && earliestHanLC && order.ngayGiao) {
        const hanMs = new Date(`${earliestHanLC.slice(0, 10)}T00:00:00`).getTime();
        const giaoMs = new Date(`${order.ngayGiao.slice(0, 10)}T00:00:00`).getTime();
        if (!Number.isNaN(hanMs) && !Number.isNaN(giaoMs)) {
          const marginDays = Math.round((hanMs - giaoMs) / 86_400_000);
          if (marginDays < 3) {
            boSewingRisk = { marginDays, earliestHanLC: earliestHanLC.slice(0, 10) };
          }
        }
      }
      return {
        order,
        ncc,
        kh,
        supplierName: ncc?.ten_ncc || order.maNcc || "Chưa rõ NCC",
        supplierPhone: ncc?.sdt || "",
        customerName: isInternalMiminOrder(order) ? "MIMIN (Nội bộ)" : kh?.ten || order.maKhachHang,
        items,
        boSummary,
        deadline,
        buyAmount,
        lcIds,
        boSewingRisk,
      };
    });
  }, [dsLenhCat, scopedOrders, nccList, khachHangList, todayStr]);

  const stats = useMemo(() => {
    const tracking = enrichedOrders.filter((e) => e.deadline.isUndelivered);
    const boPending = tracking.filter((e) => e.boSummary.isBoOrder);
    const overdue = tracking.filter((e) => e.deadline.isOverdue);
    const overdueBo = boPending.filter((e) => e.deadline.isOverdue);
    const delivered = enrichedOrders.filter(
      (e) => e.order.trangThai === "Đã giao" || e.order.trangThai === "Hoàn thành"
    );
    const totalPendingBoQty = boPending.reduce((s, e) => s + e.boSummary.totalBoQty, 0);
    return {
      trackingCount: tracking.length,
      boPendingCount: boPending.length,
      overdueCount: overdue.length,
      overdueBoCount: overdueBo.length,
      deliveredCount: delivered.length,
      totalPendingBoQty,
    };
  }, [enrichedOrders]);

  const supplierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of enrichedOrders) {
      if (!entry.order.maNcc || map.has(entry.order.maNcc)) continue;
      map.set(entry.order.maNcc, entry.ncc ? formatSupplierOptionLabel(entry.ncc) : entry.order.maNcc);
    }
    return Array.from(map.entries()).map(([maNcc, label]) => ({ maNcc, label }));
  }, [enrichedOrders]);

  const visibleEntries = useMemo(() => {
    const keyword = normalizeTextVi(query);
    return enrichedOrders
      .filter((entry) => {
        if (quickFilter === "overdue" && !entry.deadline.isOverdue) return false;
        if (quickFilter === "bo_pending" && !(entry.boSummary.isBoOrder && entry.deadline.isUndelivered)) return false;
        if (quickFilter === "in_progress" && !entry.deadline.isUndelivered) return false;
        if (quickFilter === "delivered" && entry.order.trangThai !== "Đã giao" && entry.order.trangThai !== "Hoàn thành") return false;
        if (!isAccessorySupplier && filterNcc !== "all" && entry.order.maNcc !== filterNcc) return false;

        if (keyword) {
          const itemText = entry.items.map((it) => `${it.maVatTu} ${it.tenVatTu} ${it.mauSac}`).join(" ");
          const match = [
            entry.order.maPhieu,
            entry.order.maNcc,
            entry.supplierName,
            entry.supplierPhone,
            entry.order.maKhachHang,
            entry.customerName,
            entry.order.tenVatTu,
            entry.order.maVatTu,
            itemText,
          ].some((v) => normalizeTextVi(v).includes(keyword));
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "newest") {
          return (
            b.order.ngayDat.localeCompare(a.order.ngayDat) ||
            b.order.createdAt.localeCompare(a.order.createdAt)
          );
        }
        if (sortBy === "deadline_asc") {
          return (a.order.ngayGiao || "9999").localeCompare(b.order.ngayGiao || "9999");
        }
        const rank = (e: typeof a) => {
          if (e.deadline.isOverdue) return 0;
          if (e.deadline.state === "due_today") return 1;
          if (e.deadline.state === "due_soon") return 2;
          if (e.deadline.isUndelivered) return 3;
          return 4;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        if (a.deadline.isOverdue && b.deadline.isOverdue && a.deadline.daysOverdue !== b.deadline.daysOverdue) {
          return b.deadline.daysOverdue - a.deadline.daysOverdue;
        }
        return (a.order.ngayGiao || "9999").localeCompare(b.order.ngayGiao || "9999");
      });
  }, [enrichedOrders, filterNcc, query, quickFilter, sortBy]);

  const handleDeliverAndImport = async (order: PhieuDatNccPhuLieu) => {
    const staffName = user?.name || user?.email || "Người dùng";
    setImportingId(order.id);
    try {
      const res = await nhapKhoTuPhieuDatNcc({
        order,
        standardCatalog: KHO_VAT_TU,
        nguoiThucHien: staffName,
      });
      const now = new Date().toISOString();
      await saveOrder({
        ...order,
        trangThai: "Đã giao",
        daNhapKhoAt: order.daNhapKhoAt || now,
        daNhapKhoBy: order.daNhapKhoBy || staffName,
        lichSuTrangThai: [
          ...(order.lichSuTrangThai || []),
          { trangThai: "Đã giao", thoiGian: now, nguoiCapNhat: staffName },
        ],
      });
      if (res.alreadyImported) {
        toast.info(`${order.maPhieu}: đã nhập kho trước đó, đã chuyển sang Đã giao`);
      } else if (res.importedItems.length > 0) {
        const preview = res.importedItems
          .slice(0, 3)
          .map((u) => `${u.sku}: +${u.qtyAdded}`)
          .join(", ");
        toast.success(`${order.maPhieu}: Đã giao & nhập kho thành công (${preview})`);
      } else {
        toast.success(`${order.maPhieu}: đã chuyển sang Đã giao`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể nhập kho từ phiếu đặt");
    } finally {
      setImportingId(null);
    }
  };

  const changeStatus = async (order: PhieuDatNccPhuLieu) => {
    const status = nextStatus(order, user);
    if (!status) return;
    if (status === "Đã giao") {
      if (isAccessorySupplier) {
        setDeliveryProofModal({ order, mode: "deliver" });
        return;
      }
      if (!order.daNhapKhoAt) {
        await handleDeliverAndImport(order);
        return;
      }
    }
    await updateStatus(order.id, status, user?.name || user?.email || "Người dùng");
    toast.success(`${order.maPhieu}: đã chuyển sang ${getSupplierDisplayStatusLabel(status)}`);
  };

  const handleCopyReminder = async (entry: (typeof enrichedOrders)[number]) => {
    const msg = buildPartnerReminderMessage({
      order: entry.order,
      supplierName: entry.supplierName,
      todayStr,
    });
    try {
      await navigator.clipboard.writeText(msg);
      toast.success(`Đã sao chép lời nhắc gửi ${entry.supplierName}`);
    } catch {
      toast.info(msg);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedOrderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
        Đang tải tiến độ đơn hàng...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. THANH LỌC & TÌM KIẾM THỐNG NHẤT */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
            {[
              { id: "all", label: "Tất cả", count: enrichedOrders.length },
              { id: "overdue", label: "Quá hạn giao", count: stats.overdueCount },
              { id: "bo_pending", label: "Đơn Bo chưa giao", count: stats.boPendingCount },
              { id: "in_progress", label: "Đang xử lý", count: stats.trackingCount },
              { id: "delivered", label: "Giao hàng · Hoàn thành", count: stats.deliveredCount },
            ].map((tab) => {
              const active = quickFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuickFilter(tab.id as ProgressQuickFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? tab.id === "overdue"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-[#0F3D4C] dark:text-teal-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                      active
                        ? tab.id === "overdue"
                          ? "bg-white/25 text-white"
                          : "bg-teal-50 text-teal-800"
                        : tab.id === "overdue" && tab.count > 0
                        ? "bg-rose-100 text-rose-700"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {(quickFilter !== "all" || filterNcc !== "all" || query) && (
            <button
              type="button"
              onClick={() => {
                setQuickFilter("all");
                setFilterNcc("all");
                setQuery("");
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600 transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Đặt lại lọc
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className={isAccessorySupplier ? "md:col-span-9 relative" : "md:col-span-6 relative"}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm mã phiếu, mã Bo (VTSX-..., BO-...), tên/SĐT NCC, khách hàng..."
            />
          </div>

          {!isAccessorySupplier && (
            <div className="md:col-span-3 relative">
              <Building2 className="w-3.5 h-3.5 text-teal-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={filterNcc}
                onChange={(e) => setFilterNcc(e.target.value)}
                className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="all">Tất cả nhà cung cấp ({supplierOptions.length})</option>
                {supplierOptions.map((opt) => (
                  <option key={opt.maNcc} value={opt.maNcc}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="md:col-span-3 relative">
            <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProgressSort)}
              className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="urgency">Ưu tiên quá hạn & gấp nhất</option>
              <option value="deadline_asc">Hạn giao gần nhất</option>
              <option value="newest">Ngày đặt mới nhất</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. DANH SÁCH TIẾN ĐỘ ĐƠN HÀNG (MỖI ĐƠN HIỂN THỊ 1 THẺ SẠCH, GỌN, DỄ QUÉT) */}
      {visibleEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-12 text-center">
          <Truck className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 font-bold text-sm text-slate-800 dark:text-slate-200">
            Không có đơn hàng nào khớp bộ lọc theo dõi
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Đơn sau khi lưu hoặc gửi NCC sẽ hiển thị tiến độ tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleEntries.map((entry) => {
            const { order, supplierName, supplierPhone, customerName, items, boSummary, deadline, buyAmount, lcIds, boSewingRisk } = entry;
            const activeIndex = Math.max(0, getSupplierStageIndex(order.trangThai));
            const next = nextStatus(order, user);
            const isExpanded = Boolean(expandedOrderIds[order.id]);
            const gallery = resolveOrderColorGallery(order, dsLenhCat, visualLookup);
            const defects = getOrderDefectSummary(order);
            const proofFiles = order.chungTuGiaoHang?.hinhAnh || [];
            const proofNote = order.chungTuGiaoHang?.ghiChu || "";
            const hasDeliveryProof = proofFiles.length > 0 || Boolean(proofNote);
            const canAttachProof = order.trangThai === "Đã giao" || order.trangThai === "Hoàn thành";
            const totalQty = items.reduce((s, it) => s + (Number(it.soLuong) || 0), 0);

            return (
              <article
                key={order.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border shadow-sm overflow-hidden transition ${
                  deadline.isOverdue || defects.hasOpenDefect
                    ? "border-rose-300 dark:border-rose-900 border-l-4 border-l-rose-600"
                    : boSummary.isBoOrder && deadline.isUndelivered
                    ? "border-slate-200/90 dark:border-slate-800 border-l-4 border-l-amber-500"
                    : "border-slate-200/90 dark:border-slate-800 border-l-4 border-l-[#0F3D4C]"
                }`}
              >
                {/* Header Thẻ Tiến Độ Gọn Sạch, Cân Đối */}
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {/* Dòng 1: Mã phiếu + Trạng thái 4 bước + Hạn giao + Giá trị */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-xs sm:text-sm text-[#0F3D4C] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-0.5 rounded-lg border border-teal-200/80 whitespace-nowrap">
                        {order.maPhieu}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold border whitespace-nowrap ${
                          PHIEU_DAT_STATUS_COLORS[order.trangThai] || ""
                        }`}
                      >
                        {getSupplierDisplayStatusLabel(order.trangThai)}
                      </span>
                      <DeadlineBadge deadline={deadline} />
                      {!isAccessorySupplier && boSewingRisk && (
                        <span
                          title={`Hạn hoàn thành lệnh cắt: ${boSewingRisk.earliestHanLC} vs Hạn giao NCC: ${order.ngayGiao}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10.5px] font-black whitespace-nowrap"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Chạm hạn may ({boSewingRisk.marginDays < 0 ? `trễ ${Math.abs(boSewingRisk.marginDays)}d` : `còn ${boSewingRisk.marginDays}d`})
                        </span>
                      )}
                      {boSummary.isBoOrder && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-bold whitespace-nowrap">
                          Đơn Bo · {totalQty.toLocaleString("vi-VN")} {items[0]?.donVi || "bộ"}
                        </span>
                      )}
                      {order.daNhapKhoAt && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold whitespace-nowrap">
                          <Check className="h-3 w-3" /> Đã nhập kho
                        </span>
                      )}
                    </div>

                    {/* Dòng 2: Lệnh cắt / SP + Đối tác / Hạn giao + Số tiền */}
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {lcIds.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50/90 text-teal-800 border border-teal-200 font-mono font-bold text-[11px]">
                          <Scissors className="h-3 w-3 shrink-0" />
                          <span>
                            {lcIds.join(", ")}
                            {(order.maSanPhamLC || order.tenSanPhamLC)
                              ? ` · ${[order.maSanPhamLC, order.tenSanPhamLC].filter(Boolean).join(" - ")}`
                              : ""}
                          </span>
                        </span>
                      )}
                      {!isAccessorySupplier && (
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                          <span className="font-bold text-slate-900 dark:text-white">{supplierName}</span>
                          {supplierPhone && <span className="font-mono text-slate-500">· {supplierPhone}</span>}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>{customerName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>
                          Đặt: <b>{order.ngayDat}</b> · Hạn:{" "}
                          <b className={deadline.isOverdue ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"}>
                            {order.ngayGiao || "---"}
                          </b>
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Khối Tiền + Cụm Nút Thao Tác Chuyên Nghiệp, Cân Đối */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5 shrink-0">
                    <div className="flex items-baseline gap-2 lg:justify-end">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {defects.totalDeductionAmount > 0 ? "Sau trừ lỗi:" : "Giá trị đơn:"}
                      </span>
                      {defects.totalDeductionAmount > 0 && (
                        <span className="font-mono text-xs text-slate-400 line-through">
                          {formatVND(buyAmount)}
                        </span>
                      )}
                      <span className="font-mono font-black text-base sm:text-lg text-emerald-700 dark:text-emerald-400">
                        {formatVND(defects.totalDeductionAmount > 0 ? defects.netOrderAmount : buyAmount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      {!isAccessorySupplier && deadline.isUndelivered && supplierPhone && (
                        <a
                          href={`tel:${supplierPhone.replace(/\s+/g, "")}`}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition whitespace-nowrap"
                          title={`Gọi ${supplierName}: ${supplierPhone}`}
                        >
                          <Phone className="h-3.5 w-3.5 text-teal-700" /> Gọi
                        </a>
                      )}
                      {!isAccessorySupplier && deadline.isUndelivered && (
                        <button
                          type="button"
                          onClick={() => void handleCopyReminder(entry)}
                          className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                            deadline.isOverdue
                              ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                          }`}
                        >
                          <Copy className="h-3.5 w-3.5" /> Nhắc NCC
                        </button>
                      )}
                      {!isAccessorySupplier && order.trangThai !== "Đã hủy" && !order.daNhapKhoAt && (
                        <button
                          type="button"
                          disabled={importingId === order.id}
                          onClick={() => void handleDeliverAndImport(order)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                        >
                          <PackageCheck className="h-3.5 w-3.5" />
                          <span>{importingId === order.id ? "Đang nhập..." : "Đã về → Nhập kho"}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPrintPreviewOrder(order)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5 shrink-0" />
                        <span>In phiếu</span>
                      </button>

                      {onOpenDefectModal && (
                        <button
                          type="button"
                          onClick={() => onOpenDefectModal(order)}
                          className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${
                            defects.hasOpenDefect
                              ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300"
                              : defects.totalDefects > 0
                              ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                              : "bg-white hover:bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          <Wrench className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {defects.openDefects > 0
                              ? `Lỗi (${defects.openDefects})`
                              : defects.totalDefects > 0
                              ? `Lỗi (${defects.totalDefects})`
                              : isAccessorySupplier
                              ? "Xử lý lỗi"
                              : "Báo lỗi"}
                          </span>
                        </button>
                      )}

                      {onOpenOrderDetails && (
                        <button
                          type="button"
                          onClick={() => onOpenOrderDetails(order)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span>Chi tiết</span>
                        </button>
                      )}

                      {next && (
                        <button
                          type="button"
                          onClick={() => void changeStatus(order)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-black shadow-xs transition cursor-pointer whitespace-nowrap ${
                            next === "NCC xác nhận"
                              ? "bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700"
                              : next === "Đã giao"
                              ? "bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700"
                              : "bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800"
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {next === "Đã giao"
                              ? "Giao hàng (Kèm bằng chứng)"
                              : next === "Hoàn thành"
                              ? "Xác nhận hoàn thành"
                              : getSupplierDisplayStatusLabel(next)}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-white/80 shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Thanh Tiến Độ 4 Công Đoạn Hiện Đại Có Node Tròn + Bằng Chứng Giao Hàng + Cảnh Báo Lỗi */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="relative px-2 sm:px-6 pt-1 pb-1">
                    <div className="pointer-events-none absolute top-4 left-[12.5%] right-[12.5%] h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-[#0F3D4C] transition-all duration-300"
                        style={{
                          width: `${Math.round((activeIndex / (SUPPLIER_STAGE_STEPS.length - 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="relative grid grid-cols-4 gap-2">
                      {SUPPLIER_STAGE_STEPS.map((step, idx) => {
                        const done =
                          idx < activeIndex || (idx === 3 && order.trangThai === "Hoàn thành");
                        const current = idx === activeIndex && !done;
                        return (
                          <div key={step.key} className="flex flex-col items-center gap-1.5 text-center">
                            <span
                              className={`h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-black transition-all ${
                                done
                                  ? "bg-emerald-500 text-white shadow-xs"
                                  : current
                                  ? "bg-[#0F3D4C] text-white ring-4 ring-teal-500/20 shadow-sm"
                                  : "bg-white dark:bg-slate-900 text-slate-400 border-2 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              {done ? <Check className="h-4 w-4 stroke-[3]" /> : idx + 1}
                            </span>
                            <span
                              className={`text-xs leading-tight ${
                                current
                                  ? "font-black text-[#0F3D4C] dark:text-teal-300"
                                  : done
                                  ? "font-bold text-emerald-700 dark:text-emerald-400"
                                  : "font-semibold text-slate-400 dark:text-slate-500"
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Chi tiết các màu áo + mẫu Bo cổ cân lưới (2x2 hoặc 4 cột đều tăm tắp, không lẻ hàng) */}
                  <div
                    className={`grid gap-2.5 ${
                      gallery.length === 1
                        ? "grid-cols-1"
                        : gallery.length === 2
                        ? "grid-cols-1 sm:grid-cols-2"
                        : gallery.length === 3
                        ? "grid-cols-1 sm:grid-cols-3"
                        : "grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4"
                    }`}
                  >
                    {gallery.map((g, idx) => {
                      const hasDual =
                        Boolean(g.garmentImage) &&
                        Boolean(g.collarImage) &&
                        g.garmentImage !== g.collarImage;
                      return (
                        <div
                          key={`${order.id}-prog-gal-${g.itemId || idx}`}
                          className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2.5 hover:border-teal-300 transition"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomLightboxState({ maPhieu: order.maPhieu, entries: gallery, index: idx })
                                }
                                className="relative group cursor-zoom-in rounded-xl"
                                title="Bấm phóng to ảnh màu áo & bo cổ"
                              >
                                <MaterialThumbnail
                                  maMau={g.maVatTu}
                                  tenMau={g.tenVatTu}
                                  category={g.category}
                                  loai={g.loai}
                                  mauSac={g.mauSac}
                                  hinhAnh={g.garmentImage || g.collarImage}
                                  size="sm"
                                />
                                <span className="pointer-events-none absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                                  <ZoomIn className="h-2 w-2" />
                                </span>
                              </button>
                              {hasDual && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomLightboxState({ maPhieu: order.maPhieu, entries: gallery, index: idx })
                                  }
                                  className="cursor-zoom-in rounded-xl shrink-0"
                                  title="Xem ảnh mẫu cổ áo"
                                >
                                  {g.useCollarCropFromGarment && g.garmentImage ? (
                                    <div className="h-10 w-10 rounded-xl overflow-hidden border border-emerald-200 bg-white">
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
                                      className="ring-1 ring-emerald-200"
                                    />
                                  )}
                                </button>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="font-mono font-black text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 text-teal-800 dark:text-teal-300 shrink-0">
                                  {g.displaySku}
                                </span>
                                <ColorSwatchBadge
                                  maVatTu={g.maVatTu}
                                  tenVatTu={g.tenVatTu}
                                  mauSac={g.mauSac}
                                  quyCach={g.quyCach}
                                />
                              </div>
                              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate" title={g.tenVatTu}>
                                {g.tenVatTu}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-mono text-xs font-black text-slate-900 dark:text-white whitespace-nowrap">
                              {g.soLuong.toLocaleString("vi-VN")} {g.donVi}
                            </div>
                            <div className="font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
                              {formatVND(g.thanhTienMua)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Thông tin Lỗi + Bằng chứng giao hàng (nếu có) */}
                  {(defects.totalDefects > 0 || hasDeliveryProof || canAttachProof) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {defects.totalDefects > 0 && (
                        <div
                          onClick={() => onOpenDefectModal?.(order)}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                            defects.hasOpenDefect
                              ? "bg-rose-50 border-rose-200 text-rose-900"
                              : "bg-amber-50 border-amber-200 text-amber-900"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold flex items-center gap-1.5">
                              <Wrench className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {defects.openDefects > 0
                                  ? `${defects.openDefects} lỗi mở (${defects.openDefectUnits} SP)`
                                  : `${defects.totalDefects} lỗi đã ghi nhận (${defects.totalDefectUnits} SP)`}
                              </span>
                            </div>
                            {defects.totalDeductionAmount > 0 && (
                              <div className="text-[11px] font-mono font-bold text-rose-700 mt-0.5">
                                Khấu trừ công nợ: -{formatVND(defects.totalDeductionAmount)}
                              </div>
                            )}
                          </div>
                          <span className="font-black underline shrink-0">Xử lý →</span>
                        </div>
                      )}

                      {(hasDeliveryProof || canAttachProof) && (
                        <div className="rounded-xl bg-teal-50/75 border border-teal-200/80 px-3.5 py-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-extrabold text-teal-900 inline-flex items-center gap-1.5">
                              <Camera className="h-3.5 w-3.5 text-teal-700" />
                              <span>
                                Bằng chứng giao hàng
                                {proofFiles.length > 0 ? ` (${proofFiles.length} ảnh)` : ""}
                              </span>
                            </span>
                            {isAccessorySupplier && (
                              <button
                                type="button"
                                onClick={() => setDeliveryProofModal({ order, mode: "update_proof" })}
                                className="text-[11px] font-bold text-[#0F3D4C] hover:underline cursor-pointer"
                              >
                                {hasDeliveryProof ? "Bổ sung ảnh" : "+ Thêm bằng chứng"}
                              </button>
                            )}
                          </div>
                          {proofFiles.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto">
                              {proofFiles.map((f) => (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() =>
                                    setProofZoomState({ url: f.dataUrl, caption: `${order.maPhieu} · Bằng chứng giao hàng` })
                                  }
                                  className="h-9 w-9 rounded-lg overflow-hidden border border-teal-200 bg-white shrink-0 cursor-zoom-in"
                                >
                                  <img src={f.dataUrl} alt={f.name} className="h-full w-full object-cover" />
                                </button>
                              ))}
                            </div>
                          )}
                          {proofNote && <div className="text-[11px] text-slate-600">{proofNote}</div>}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Chân thẻ: Lịch sử cập nhật tiến trình */}
                <div className="border-t border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-2.5 bg-slate-50/50 dark:bg-slate-800/20 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <button
                    type="button"
                    onClick={() => toggleExpand(order.id)}
                    className="inline-flex items-center gap-1.5 font-semibold hover:text-[#0F3D4C] transition cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {order.lichSuTrangThai?.length
                        ? `Nhật ký cập nhật (${order.lichSuTrangThai.length}) · Gần nhất: ${order.lichSuTrangThai.at(-1)?.nguoiCapNhat}`
                        : "Xem nhật ký tiến trình"}
                    </span>
                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  <span className="font-mono text-[10.5px]">
                    {order.lichSuTrangThai?.at(-1)?.thoiGian
                      ? new Date(order.lichSuTrangThai.at(-1)!.thoiGian).toLocaleString("vi-VN")
                      : ""}
                  </span>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-4 pt-1 bg-slate-50/50 dark:bg-slate-800/20 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    {(order.lichSuTrangThai || []).length === 0 ? (
                      <div className="text-xs text-slate-400">Chưa có lịch sử cập nhật.</div>
                    ) : (
                      <div className="space-y-1">
                        {[...(order.lichSuTrangThai || [])].reverse().map((h, i) => (
                          <div
                            key={`${order.id}-hist-${i}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 px-3 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#0F3D4C] dark:text-teal-300">
                                {getSupplierDisplayStatusLabel(h.trangThai)}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">· {h.nguoiCapNhat}</span>
                              {h.ghiChu && <span className="text-slate-500 italic">({h.ghiChu})</span>}
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(h.thoiGian).toLocaleString("vi-VN")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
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

      <OrderColorImageLightbox
        open={Boolean(zoomLightboxState)}
        onClose={() => setZoomLightboxState(null)}
        maPhieu={zoomLightboxState?.maPhieu || ""}
        entries={zoomLightboxState?.entries || []}
        initialIndex={zoomLightboxState?.index || 0}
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
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={proofZoomState.url}
              alt={proofZoomState.caption}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-50"
            />
          </div>
        </div>
      )}

      <PhieuDatPrintPreviewModal
        open={Boolean(printPreviewOrder)}
        onClose={() => setPrintPreviewOrder(null)}
        order={printPreviewOrder}
        target="ncc"
        supplier={
          printPreviewOrder
            ? nccList.find((n) => n.ma_ncc === printPreviewOrder.maNcc || n.id === printPreviewOrder.maNcc)
            : null
        }
        customer={
          printPreviewOrder
            ? khachHangList.find((k) => k.maKH === printPreviewOrder.maKhachHang || k.id === printPreviewOrder.maKhachHang)
            : null
        }
        lenhCatList={dsLenhCat}
        visualLookup={visualLookup}
      />
    </div>
  );
}

function DeadlineBadge({ deadline }: { deadline: ReturnType<typeof getDeliveryDeadlineInfo> }) {
  const styles: Record<typeof deadline.state, string> = {
    overdue: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300",
    due_today: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300",
    due_soon: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
    on_track: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
    delivered: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
    cancelled: "bg-slate-100 text-slate-500 border-slate-200",
    unknown: "bg-slate-100 text-slate-500 border-slate-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${styles[deadline.state]}`}>
      {deadline.isOverdue && <AlertTriangle className="h-3 w-3" />}
      {deadline.label}
    </span>
  );
}
