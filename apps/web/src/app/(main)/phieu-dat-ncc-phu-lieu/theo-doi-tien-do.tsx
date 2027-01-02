"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  PackageCheck,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Truck,
  UserRound,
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
  buildPartnerReminderMessage,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBoSummary,
  getOrderBuyAmount,
  getTodayIsoDate,
  isBoMaterialItem,
  isInternalMiminOrder,
  normalizeTextVi,
  readLiveAccessoryVisualLookup,
  resolveOrderItemAccessoryVisual,
} from "./phieu-dat-ncc-utils";
import { MaterialThumbnail } from "./material-thumbnail";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { PhieuDatPrintPreviewModal } from "./PhieuDatPrintPreviewModal";

const STATUS_FLOW: TrangThaiPhieuDatNcc[] = [
  "Nháp",
  "Đã gửi NCC",
  "NCC xác nhận",
  "Đang dệt",
  "Hoàn thành",
  "Đã giao",
];
const INTERNAL_ROLES = new Set(["admin", "planner", "accountant"]);

export function scopeOrders(orders: PhieuDatNccPhuLieu[], user: AppUser | null, workspaces: OrganizationWorkspace[]) {
  if (!user) return [];
  if (INTERNAL_ROLES.has(user.role) || workspaces.some((workspace) => workspace.dataScope === "SYSTEM")) return orders;
  const organizationIds = new Set(workspaces.map((workspace) => workspace.id));
  const identityUpper = String(user.maNV || user.id || user.email || "").trim().toUpperCase();

  if (user.role === "accessory_supplier" || user.role === "supplier" || user.role === "partner") {
    return orders.filter(
      (order) =>
        (identityUpper && String(order.maNcc || "").trim().toUpperCase() === identityUpper) ||
        organizationIds.has(order.supplierOrganizationId || "")
    );
  }

  const workspaceOrders = orders.filter(
    (order) =>
      organizationIds.has(order.ownerOrganizationId || "") ||
      organizationIds.has(order.supplierOrganizationId || "") ||
      organizationIds.has(order.customerOrganizationId || "")
  );
  if (workspaceOrders.length > 0) return workspaceOrders;
  const identity = user.maNV || user.id || user.email;
  if (user.role === "workshop_customer" || user.role === "buyer_customer") {
    return orders.filter((order) => order.maKhachHang === identity);
  }
  return orders.filter((order) => order.nguoiTao === user.name || order.nguoiTao === user.email);
}

export function nextStatus(order: PhieuDatNccPhuLieu, user: AppUser | null): TrangThaiPhieuDatNcc | null {
  const idx = STATUS_FLOW.indexOf(order.trangThai);
  if (idx < 0) return null;
  if (!user) return null;
  if (INTERNAL_ROLES.has(user.role)) {
    return STATUS_FLOW[idx + 1] || null;
  }
  if (user.role === "accessory_supplier" || user.role === "supplier" || user.role === "partner") {
    // Nếu đơn vẫn đang ở Nháp nhưng đã chuyển sang NCC -> NCC bấm bước tiếp sẽ chuyển thẳng lên "NCC xác nhận"
    if (order.trangThai === "Nháp") return "NCC xác nhận";
    const next = STATUS_FLOW[idx + 1];
    if (next && ["NCC xác nhận", "Đang dệt", "Hoàn thành"].includes(next)) {
      return next;
    }
  }
  return null;
}

type ProgressQuickFilter = "all" | "overdue" | "bo_pending" | "in_progress" | "delivered";
type ProgressSort = "urgency" | "newest" | "deadline_asc";

export function TheoDoiTienDo({ user }: { user: AppUser | null }) {
  const { orders, loading, saveOrder, updateStatus } = usePhieuDatNcc();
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

  const todayStr = getTodayIsoDate();
  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [orders]);
  const scopedOrders = useMemo(() => scopeOrders(orders, user, workspaces), [orders, user, workspaces]);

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
    const delivered = enrichedOrders.filter((e) => e.order.trangThai === "Đã giao");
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
        if (quickFilter === "delivered" && entry.order.trangThai !== "Đã giao") return false;
        if (filterNcc !== "all" && entry.order.maNcc !== filterNcc) return false;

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
    if (status === "Đã giao" && !order.daNhapKhoAt) {
      await handleDeliverAndImport(order);
      return;
    }
    await updateStatus(order.id, status, user?.name || user?.email || "Người dùng");
    toast.success(`${order.maPhieu}: đã chuyển sang ${status}`);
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
              { id: "delivered", label: "Đã giao", count: stats.deliveredCount },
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
          <div className="md:col-span-6 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm mã phiếu, mã Bo (VTSX-..., BO-...), tên/SĐT NCC, khách hàng..."
            />
          </div>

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
        <div className="space-y-3">
          {visibleEntries.map((entry) => {
            const { order, supplierName, supplierPhone, customerName, items, boSummary, deadline, buyAmount, lcIds, boSewingRisk } = entry;
            const activeIndex = Math.max(0, STATUS_FLOW.indexOf(order.trangThai));
            const next = nextStatus(order, user);
            const isExpanded = Boolean(expandedOrderIds[order.id]);
            const progressPct = Math.round(((activeIndex + 1) / STATUS_FLOW.length) * 100);

            return (
              <article
                key={order.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-xs overflow-hidden transition ${
                  deadline.isOverdue || boSewingRisk
                    ? "border-rose-300 dark:border-rose-900 border-l-4 border-l-rose-600"
                    : boSummary.isBoOrder && deadline.isUndelivered
                    ? "border-slate-200/90 dark:border-slate-800 border-l-4 border-l-amber-500"
                    : "border-slate-200/90 dark:border-slate-800 border-l-4 border-l-teal-600"
                }`}
              >
                {/* Phần đầu thẻ: Thông tin định danh + Cảnh báo + Hành động */}
                <div className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {/* Dòng 1: Mã phiếu + Trạng thái + Hạn giao + Giá trị */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-xs text-[#0F3D4C] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-0.5 rounded-md border border-teal-200/80">
                        {order.maPhieu}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                          PHIEU_DAT_STATUS_COLORS[order.trangThai] || ""
                        }`}
                      >
                        {order.trangThai}
                      </span>
                      <DeadlineBadge deadline={deadline} />
                      {boSewingRisk && (
                        <span
                          title={`Hạn hoàn thành lệnh cắt: ${boSewingRisk.earliestHanLC} vs Hạn giao NCC: ${order.ngayGiao}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-black"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Chạm hạn may ({boSewingRisk.marginDays < 0 ? `trễ ${Math.abs(boSewingRisk.marginDays)}d` : `còn ${boSewingRisk.marginDays}d`} trước {boSewingRisk.earliestHanLC})
                        </span>
                      )}
                      {boSummary.isBoOrder && deadline.isUndelivered && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-semibold">
                          Đơn Bo · {boSummary.totalBoQty.toLocaleString("vi-VN")} bộ chưa giao
                        </span>
                      )}
                      {lcIds.length === 1 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 text-[11px] font-mono font-bold">
                          {lcIds[0]}
                        </span>
                      )}
                      {lcIds.length > 1 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold">
                          Gộp {lcIds.length} lệnh ({lcIds.join(", ")})
                        </span>
                      )}
                      {order.daNhapKhoAt && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold">
                          <Check className="h-3 w-3" /> Đã nhập kho
                        </span>
                      )}
                      <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-300">
                        · {formatVND(buyAmount)}
                      </span>
                    </div>

                    {/* Dòng 2: Đối tác + Khách hàng + Ngày đặt / Hạn giao */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                        <span className="font-bold text-slate-900 dark:text-white">{supplierName}</span>
                        {supplierPhone && (
                          <span className="font-mono text-slate-500">· {supplierPhone}</span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>{customerName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>
                          Hạn giao:{" "}
                          <b className={deadline.isOverdue ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"}>
                            {order.ngayGiao || "---"}
                          </b>
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Cụm nút hành động gọn, cùng tone */}
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    {!isAccessorySupplierRole(user?.role) && deadline.isUndelivered && supplierPhone && (
                      <a
                        href={`tel:${supplierPhone.replace(/\s+/g, "")}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold transition"
                        title={`Gọi ${supplierName}: ${supplierPhone}`}
                      >
                        <Phone className="h-3.5 w-3.5 text-teal-700" /> Gọi
                      </a>
                    )}
                    {!isAccessorySupplierRole(user?.role) && deadline.isUndelivered && (
                      <button
                        type="button"
                        onClick={() => void handleCopyReminder(entry)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                          deadline.isOverdue
                            ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                            : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                        title="Sao chép nội dung nhắc tiến độ giao hàng gửi Zalo/SMS cho đối tác"
                      >
                        <Copy className="h-3.5 w-3.5" /> Nhắc NCC
                      </button>
                    )}
                    {!isAccessorySupplierRole(user?.role) && deadline.isUndelivered && !order.daNhapKhoAt && (
                      <button
                        type="button"
                        disabled={importingId === order.id}
                        onClick={() => void handleDeliverAndImport(order)}
                        title="Cộng tồn kho phụ liệu / bo từ phiếu này vào Kho & mở khóa lệnh cắt ở KHSX"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        <span>{importingId === order.id ? "Đang nhập..." : "Đã về → Nhập kho"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintPreviewOrder(order)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold transition cursor-pointer"
                      title="In phiếu lệnh đặt NCC (chọn khổ A4 / A5 / A6)"
                    >
                      <Printer className="h-3.5 w-3.5" /> In phiếu
                    </button>
                    {next && (
                      <button
                        type="button"
                        onClick={() => void changeStatus(order)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#0F3D4C] hover:bg-[#0D4F5C] text-white text-xs font-bold transition cursor-pointer"
                      >
                        Chuyển sang {next} <ChevronRight className="h-3.5 w-3.5 text-emerald-300" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Phần giữa: Danh sách mã vật tư / mã Bo chưa giao gọn gàng, đều tăm tắp */}
                <div className="px-4 pb-3">
                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {items.map((it, idx) => {
                        const isBo = isBoMaterialItem(it);
                        const vis = resolveOrderItemAccessoryVisual(it, visualLookup);
                        return (
                          <div
                            key={`${it.id || idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <MaterialThumbnail
                                maMau={it.maVatTu}
                                tenMau={it.tenVatTu}
                                category={vis.category}
                                loai={vis.loai}
                                mauSac={vis.mauSac}
                                hinhAnh={vis.hinhAnh}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`font-mono font-bold text-[10.5px] px-1.5 py-0.2 rounded shrink-0 ${
                                      isBo
                                        ? "bg-amber-50 text-amber-800 border border-amber-200/80"
                                        : "bg-slate-100 text-slate-700 border border-slate-200"
                                    }`}
                                  >
                                    {it.maVatTu || "VT"}
                                  </span>
                                  <ColorSwatchBadge
                                    maVatTu={it.maVatTu}
                                    tenVatTu={it.tenVatTu}
                                    mauSac={vis.mauSac || it.mauSac}
                                    quyCach={it.quyCach}
                                  />
                                </div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate" title={it.tenVatTu}>
                                  {it.tenVatTu}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                              {(it.soLuong || 0).toLocaleString("vi-VN")} {it.donVi}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Phần đáy: Thanh tiến trình 6 bước thanh thoát + Nút mở chi tiết lịch sử */}
                <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2.5 bg-slate-50/40 dark:bg-slate-800/20">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                        Bước {activeIndex + 1}/{STATUS_FLOW.length}
                      </span>
                      <div className="flex-1 max-w-md h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            order.trangThai === "Đã giao"
                              ? "bg-emerald-600"
                              : deadline.isOverdue
                              ? "bg-rose-500"
                              : "bg-teal-600"
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="hidden md:flex items-center gap-1 text-[11px]">
                        {STATUS_FLOW.map((step, idx) => (
                          <span
                            key={step}
                            className={`px-1.5 py-0.2 rounded ${
                              idx === activeIndex
                                ? "font-bold text-[#0F3D4C] bg-teal-50 border border-teal-200/80"
                                : idx < activeIndex
                                ? "text-teal-700 font-medium"
                                : "text-slate-400"
                            }`}
                          >
                            {idx < activeIndex ? "✓ " : ""}
                            {step}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(order.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#0F3D4C] transition cursor-pointer shrink-0"
                    >
                      <Clock className="h-3 w-3" />
                      <span>
                        {order.lichSuTrangThai?.length
                          ? `Cập nhật: ${order.lichSuTrangThai.at(-1)?.nguoiCapNhat}`
                          : "Chi tiết tiến trình"}
                      </span>
                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                        {STATUS_FLOW.map((status, index) => (
                          <div
                            key={status}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${
                              index <= activeIndex
                                ? "bg-teal-50/70 border-teal-200 text-teal-900 font-semibold"
                                : "bg-white border-slate-200 text-slate-400"
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                index <= activeIndex ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-400"
                              }`}
                            >
                              {index < activeIndex ? <Check className="w-2.5 h-2.5" /> : index + 1}
                            </span>
                            <span className="truncate">{status}</span>
                          </div>
                        ))}
                      </div>
                      {order.lichSuTrangThai?.length ? (
                        <div className="text-[11px] text-slate-500">
                          Lịch sử cập nhật gần nhất: <b>{order.lichSuTrangThai.at(-1)?.nguoiCapNhat}</b> lúc{" "}
                          {new Date(order.lichSuTrangThai.at(-1)?.thoiGian || order.createdAt).toLocaleString("vi-VN")}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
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
