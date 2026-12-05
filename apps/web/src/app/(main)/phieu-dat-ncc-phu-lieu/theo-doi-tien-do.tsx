"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Factory,
  Layers,
  PackageCheck,
  Phone,
  RotateCcw,
  Search,
  Sparkles,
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
import { formatVND } from "@/lib/data/real-data";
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
  normalizeTextVi,
} from "./phieu-dat-ncc-utils";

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
  const workspaceOrders = orders.filter(
    (order) =>
      organizationIds.has(order.ownerOrganizationId || "") ||
      organizationIds.has(order.supplierOrganizationId || "") ||
      organizationIds.has(order.customerOrganizationId || "")
  );
  if (workspaceOrders.length > 0) return workspaceOrders;
  const identity = user.maNV || user.id || user.email;
  if (user.role === "supplier" || user.role === "partner") return orders.filter((order) => order.maNcc === identity);
  if (user.role === "workshop_customer" || user.role === "buyer_customer") {
    return orders.filter((order) => order.maKhachHang === identity);
  }
  return orders.filter((order) => order.nguoiTao === user.name || order.nguoiTao === user.email);
}

function nextStatus(order: PhieuDatNccPhuLieu, user: AppUser | null): TrangThaiPhieuDatNcc | null {
  const idx = STATUS_FLOW.indexOf(order.trangThai);
  if (idx < 0) return null;
  const next = STATUS_FLOW[idx + 1];
  if (!next || !user) return null;
  if (INTERNAL_ROLES.has(user.role)) return next;
  if ((user.role === "supplier" || user.role === "partner") && ["NCC xác nhận", "Đang dệt", "Hoàn thành"].includes(next)) {
    return next;
  }
  return null;
}

type ProgressQuickFilter = "all" | "overdue" | "bo_pending" | "in_progress" | "delivered";
type ProgressSort = "urgency" | "newest" | "deadline_asc";

export function TheoDoiTienDo({ user }: { user: AppUser | null }) {
  const { orders, loading, updateStatus } = usePhieuDatNcc();
  const { list: nccList } = useNhaCungCap();
  const { list: khachHangList } = useKhachHang();
  const { workspaces } = useWorkspace();

  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<ProgressQuickFilter>("all");
  const [filterNcc, setFilterNcc] = useState<string>("all");
  const [sortBy, setSortBy] = useState<ProgressSort>("urgency");
  const [showBoAlertPanel, setShowBoAlertPanel] = useState(true);

  const todayStr = getTodayIsoDate();

  const scopedOrders = useMemo(() => scopeOrders(orders, user, workspaces), [orders, user, workspaces]);

  const enrichedOrders = useMemo(() => {
    return scopedOrders.map((order) => {
      const ncc = nccList.find((n) => n.ma_ncc === order.maNcc || n.id === order.maNcc);
      const kh = khachHangList.find((k) => k.maKH === order.maKhachHang || k.id === order.maKhachHang);
      const items = getNormalizedOrderItems(order);
      const boSummary = getOrderBoSummary(order);
      const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
      const buyAmount = getOrderBuyAmount(order);
      return {
        order,
        ncc,
        kh,
        supplierName: ncc?.ten_ncc || order.maNcc || "Chưa rõ NCC",
        supplierPhone: ncc?.sdt || "",
        customerName: order.maKhachHang ? kh?.ten || order.maKhachHang : "MIMIN (Nội bộ)",
        items,
        boSummary,
        deadline,
        buyAmount,
      };
    });
  }, [scopedOrders, nccList, khachHangList, todayStr]);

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
      boPendingList: [...boPending].sort((a, b) => {
        if (a.deadline.isOverdue !== b.deadline.isOverdue) return a.deadline.isOverdue ? -1 : 1;
        if (a.deadline.daysOverdue !== b.deadline.daysOverdue) return b.deadline.daysOverdue - a.deadline.daysOverdue;
        return (a.order.ngayGiao || "9999").localeCompare(b.order.ngayGiao || "9999");
      }),
    };
  }, [enrichedOrders]);

  const supplierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of enrichedOrders) {
      if (!entry.order.maNcc || map.has(entry.order.maNcc)) continue;
      map.set(
        entry.order.maNcc,
        entry.ncc
          ? formatSupplierOptionLabel(entry.ncc)
          : entry.order.maNcc
      );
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
        // urgency: Quá hạn nặng nhất lên đầu -> đến hạn / sắp hạn -> đang theo dõi -> đã giao xuống dưới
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

  const changeStatus = async (order: PhieuDatNccPhuLieu) => {
    const status = nextStatus(order, user);
    if (!status) return;
    await updateStatus(order.id, status, user?.name || user?.email || "Người dùng");
    toast.success(`${order.maPhieu}: ${status}`);
  };

  const handleCopyReminder = async (entry: (typeof enrichedOrders)[number]) => {
    const msg = buildPartnerReminderMessage({
      order: entry.order,
      supplierName: entry.supplierName,
      todayStr,
    });
    try {
      await navigator.clipboard.writeText(msg);
      toast.success(`Đã sao chép lời nhắc cho ${entry.supplierName}`);
    } catch {
      toast.info(msg);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
        Đang tải tiến độ đơn hàng...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. 4 THẺ KPI TỔNG QUAN TIẾN ĐỘ & CẢNH BÁO BO */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          icon={CalendarClock}
          label="Đơn đang theo dõi"
          value={stats.trackingCount}
          sub="Chưa hoàn tất giao hàng"
          border="border-l-4 border-l-teal-500"
          valueColor="text-teal-700 dark:text-teal-400"
          active={quickFilter === "in_progress"}
          onClick={() => setQuickFilter(quickFilter === "in_progress" ? "all" : "in_progress")}
        />
        <SummaryCard
          icon={Sparkles}
          label="Đơn Bo / Mã Bo chưa giao"
          value={stats.boPendingCount}
          sub={`${stats.totalPendingBoQty.toLocaleString("vi-VN")} bộ bo chờ giao`}
          border="border-l-4 border-l-amber-500"
          valueColor="text-amber-700 dark:text-amber-400"
          active={quickFilter === "bo_pending"}
          onClick={() => setQuickFilter(quickFilter === "bo_pending" ? "all" : "bo_pending")}
        />
        <SummaryCard
          icon={AlertTriangle}
          label="Quá hạn giao (Cần nhắc NCC)"
          value={stats.overdueCount}
          sub={stats.overdueBoCount > 0 ? `Có ${stats.overdueBoCount} đơn Bo quá hạn` : "Kiểm tra hạn giao gấp"}
          border="border-l-4 border-l-rose-500"
          valueColor={stats.overdueCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-300"}
          highlight={stats.overdueCount > 0}
          active={quickFilter === "overdue"}
          onClick={() => setQuickFilter(quickFilter === "overdue" ? "all" : "overdue")}
        />
        <SummaryCard
          icon={PackageCheck}
          label="Đã hoàn tất & giao đủ"
          value={stats.deliveredCount}
          sub="Đã xác nhận giao hàng"
          border="border-l-4 border-l-emerald-500"
          valueColor="text-emerald-600 dark:text-emerald-400"
          active={quickFilter === "delivered"}
          onClick={() => setQuickFilter(quickFilter === "delivered" ? "all" : "delivered")}
        />
      </div>

      {/* 2. BẢNG THEO DÕI RIÊNG CÁC MÃ BO CHƯA GIAO & CẢNH BÁO QUÁ HẠN */}
      {stats.boPendingList.length > 0 && (
        <section className="rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowBoAlertPanel((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-amber-50/90 via-rose-50/40 to-white dark:from-amber-950/30 dark:to-slate-900 border-b border-amber-200/70 dark:border-slate-800 text-left"
          >
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-xl ${stats.overdueBoCount > 0 ? "bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"}`}>
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs md:text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>Theo dõi đơn Bo & Mã Bo chưa giao ({stats.boPendingCount})</span>
                  {stats.overdueBoCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                      {stats.overdueBoCount} đơn quá hạn giao
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Hiển thị mã bo, đối tác cung cấp & SĐT để anh gọi hoặc gửi tin nhắn nhắc giao đúng hẹn.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-teal-700 dark:text-teal-400">
              {showBoAlertPanel ? "Thu gọn ▲" : "Mở danh sách ▼"}
            </span>
          </button>

          {showBoAlertPanel && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-xs">
                <thead className="bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Mã Phiếu</th>
                    <th className="py-2.5 px-3 text-left">Mã Bo & Vật Tư Chưa Giao</th>
                    <th className="py-2.5 px-3 text-left">Đối Tác Bo (NCC & SĐT)</th>
                    <th className="py-2.5 px-3 text-center">Hạn Giao & Cảnh Báo</th>
                    <th className="py-2.5 px-3 text-center">Tiến Độ</th>
                    <th className="py-2.5 px-3 text-right">Nhắc Đối Tác Bo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stats.boPendingList.map((entry) => {
                    const next = nextStatus(entry.order, user);
                    return (
                      <tr
                        key={`bo-${entry.order.id}`}
                        className={
                          entry.deadline.isOverdue
                            ? "bg-rose-50/40 dark:bg-rose-950/15 hover:bg-rose-50/70"
                            : "hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {entry.order.maPhieu}
                          <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                            Đặt: {entry.order.ngayDat}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {entry.boSummary.boItems.map((bo, idx) => (
                              <div
                                key={`${bo.id || idx}`}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60"
                              >
                                {bo.maVatTu && (
                                  <span className="font-mono font-black text-[11px] text-amber-800 dark:text-amber-300 bg-white dark:bg-slate-900 px-1.5 py-0.2 rounded border border-amber-200 whitespace-nowrap shrink-0">
                                    {bo.maVatTu}
                                  </span>
                                )}
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {bo.tenVatTu}
                                </span>
                                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                  · {(bo.soLuong || 0).toLocaleString("vi-VN")} {bo.donVi}
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white leading-snug">
                            {entry.supplierName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex flex-wrap items-center gap-2">
                            <span>{entry.order.maNcc}</span>
                            {entry.supplierPhone && (
                              <span className="inline-flex items-center gap-1 font-bold text-teal-700 dark:text-teal-400">
                                <Phone className="h-3 w-3" /> {entry.supplierPhone}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {entry.order.ngayGiao || "---"}
                          </div>
                          <DeadlineBadge deadline={entry.deadline} />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                              PHIEU_DAT_STATUS_COLORS[entry.order.trangThai] || ""
                            }`}
                          >
                            {entry.order.trangThai}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {entry.supplierPhone && (
                              <a
                                href={`tel:${entry.supplierPhone.replace(/\s+/g, "")}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold text-[11px] transition"
                                title={`Gọi ngay ${entry.supplierName}: ${entry.supplierPhone}`}
                              >
                                <Phone className="h-3 w-3" /> Gọi
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleCopyReminder(entry)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold text-[11px] border transition cursor-pointer ${
                                entry.deadline.isOverdue
                                  ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600 shadow-2xs"
                                  : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                              }`}
                              title="Sao chép tin nhắn nhắc hẹn giao Bo gửi Zalo/SMS cho NCC"
                            >
                              <Copy className="h-3 w-3" /> Nhắc NCC
                            </button>
                            {next && (
                              <button
                                type="button"
                                onClick={() => void changeStatus(entry.order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition cursor-pointer"
                                title={`Cập nhật trạng thái sang ${next}`}
                              >
                                → {next}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 3. THANH LỌC & TÌM KIẾM CHUYÊN NGHIỆP */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                    active
                      ? tab.id === "overdue"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                      active
                        ? tab.id === "overdue"
                          ? "bg-white/25 text-white"
                          : "bg-emerald-50 text-emerald-700"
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
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Đặt lại lọc
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-6 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm mã phiếu, mã Bo (BO-...), tên/SĐT NCC, khách hàng..."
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

      {/* 4. DANH SÁCH THẺ TIẾN ĐỘ CHI TIẾT TỪNG ĐƠN */}
      {visibleEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-10 text-center">
          <Truck className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 font-bold text-sm text-slate-800 dark:text-slate-200">
            Không có đơn hàng nào khớp điều kiện theo dõi
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Đơn sau khi lưu hoặc gửi NCC sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        visibleEntries.map((entry) => {
          const { order, supplierName, supplierPhone, customerName, items, boSummary, deadline, buyAmount } = entry;
          const activeIndex = STATUS_FLOW.indexOf(order.trangThai);
          const next = nextStatus(order, user);

          return (
            <article
              key={order.id}
              className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-xs overflow-hidden ${
                deadline.isOverdue
                  ? "border-rose-300 dark:border-rose-900 border-l-4 border-l-rose-600"
                  : boSummary.isBoOrder && deadline.isUndelivered
                  ? "border-amber-200/90 dark:border-slate-800 border-l-4 border-l-amber-500"
                  : "border-slate-200/80 dark:border-slate-800"
              }`}
            >
              {/* Dải cảnh báo quá hạn trên thẻ */}
              {deadline.isOverdue && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200/80 dark:border-rose-900 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Đơn {boSummary.isBoOrder ? "Bo " : ""}đã quá hạn giao {deadline.daysOverdue} ngày (Hạn: {order.ngayGiao}) — Cần nhắc {supplierName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {supplierPhone && (
                      <a
                        href={`tel:${supplierPhone.replace(/\s+/g, "")}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-teal-700 border border-teal-200 font-bold text-[11px] hover:bg-teal-50"
                      >
                        <Phone className="h-3 w-3" /> {supplierPhone}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyReminder(entry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> Sao chép tin nhắn nhắc NCC
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200/80">
                      {order.maPhieu}
                    </span>
                    <DeadlineBadge deadline={deadline} />
                    {boSummary.isBoOrder && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                        <Layers className="h-3 w-3" /> Đơn Bo ({boSummary.boCodes.join(", ") || "Bo cổ"})
                      </span>
                    )}
                    <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                      · {formatVND(buyAmount)}
                    </span>
                  </div>

                  {/* Danh sách từng vật tư & mã bo trong đơn */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {items.map((it, idx) => {
                      const isBo = isBoMaterialItem(it);
                      return (
                        <span
                          key={`${it.id || idx}`}
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border font-medium ${
                            isBo
                              ? "bg-amber-50/70 text-slate-900 border-amber-200/80 dark:bg-amber-950/30 dark:text-white"
                              : "bg-slate-50 text-slate-800 border-slate-200/80 dark:bg-slate-800 dark:text-slate-200"
                          }`}
                        >
                          {it.maVatTu && (
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {it.maVatTu}
                            </span>
                          )}
                          <span className="font-bold">{it.tenVatTu}</span>
                          <span className="font-mono text-slate-600 dark:text-slate-400">
                            · {(it.soLuong || 0).toLocaleString("vi-VN")} {it.donVi}
                          </span>
                        </span>
                      );
                    })}
                  </div>

                  {/* NCC đầy đủ + SĐT + Khách/Xưởng + Hạn giao */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-teal-600" />
                      NCC: <b className="text-slate-800 dark:text-slate-200">{supplierName}</b>
                      {supplierPhone && (
                        <span className="font-mono text-teal-700 dark:text-teal-400 font-semibold">
                          ({supplierPhone})
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3.5 w-3.5 text-indigo-500" />
                      Mục đích: <b className="text-slate-800 dark:text-slate-200">{customerName}</b>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      Hẹn giao:{" "}
                      <b className={deadline.isOverdue ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-slate-200"}>
                        {order.ngayGiao || "---"}
                      </b>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {!deadline.isOverdue && deadline.isUndelivered && (
                    <button
                      type="button"
                      onClick={() => void handleCopyReminder(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                      title="Sao chép lời nhắc tiến độ gửi NCC"
                    >
                      <Copy className="h-3.5 w-3.5" /> Nhắc NCC
                    </button>
                  )}
                  {next && (
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                      onClick={() => void changeStatus(order)}
                    >
                      Chuyển sang {next}
                      <ChevronRight className="h-4 w-4 text-emerald-400" />
                    </button>
                  )}
                </div>
              </div>

              {/* Pipeline 6 bước */}
              <div className="overflow-x-auto p-4">
                <div className="flex min-w-[720px] items-start">
                  {STATUS_FLOW.map((status, index) => (
                    <div key={status} className="flex flex-1 items-start">
                      <div className="flex min-w-24 flex-col items-center text-center">
                        <div
                          className={`grid h-8 w-8 place-items-center rounded-full border-2 text-xs font-bold ${
                            index <= activeIndex
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300 bg-white text-slate-400 dark:bg-slate-900 dark:border-slate-700"
                          }`}
                        >
                          {index < activeIndex ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                        </div>
                        <span
                          className={`mt-2 text-xs font-medium ${
                            index <= activeIndex ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-slate-400"
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                      {index < STATUS_FLOW.length - 1 && (
                        <div
                          className={`mt-4 h-0.5 flex-1 ${
                            index < activeIndex ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"
                          }`}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {order.lichSuTrangThai?.length ? (
                <div className="border-t border-slate-100 dark:border-slate-800/80 px-4 py-2.5 text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Clock className="h-3 w-3" />
                  Cập nhật gần nhất: {order.lichSuTrangThai.at(-1)?.nguoiCapNhat} ·{" "}
                  {new Date(order.lichSuTrangThai.at(-1)?.thoiGian || order.createdAt).toLocaleString("vi-VN")}
                </div>
              ) : null}
            </article>
          );
        })
      )}
    </div>
  );
}

function DeadlineBadge({ deadline }: { deadline: ReturnType<typeof getDeliveryDeadlineInfo> }) {
  const styles: Record<typeof deadline.state, string> = {
    overdue: "bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300",
    due_today: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300",
    due_soon: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
    on_track: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300",
    delivered: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
    cancelled: "bg-slate-100 text-slate-500 border-slate-200",
    unknown: "bg-slate-100 text-slate-500 border-slate-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${styles[deadline.state]}`}>
      {deadline.isOverdue && <AlertTriangle className="h-3 w-3" />}
      {deadline.label}
    </span>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  border,
  valueColor,
  highlight,
  active,
  onClick,
}: {
  icon: typeof Truck;
  label: string;
  value: number;
  sub?: string;
  border?: string;
  valueColor?: string;
  highlight?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left w-full rounded-xl p-4 border shadow-xs flex items-center justify-between transition cursor-pointer ${
        highlight
          ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900"
          : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800"
      } ${border || "border-l-4 border-l-slate-400"} ${active ? "ring-2 ring-emerald-500/40" : "hover:shadow-md"}`}
    >
      <div>
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
        <div className={`text-xl md:text-2xl font-bold font-mono tracking-tight mt-1 ${valueColor || "text-slate-900 dark:text-white"}`}>
          {value} <span className="text-xs font-normal text-slate-400">đơn</span>
        </div>
        {sub && <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>}
      </div>
      <div className={`p-2.5 rounded-xl ${highlight ? "bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300" : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}>
        <Icon className="h-5 w-5" />
      </div>
    </button>
  );
}
