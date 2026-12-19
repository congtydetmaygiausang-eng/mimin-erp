"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  X,
  AlertTriangle,
  Clock,
  Package,
  Wallet,
  Users,
  AlertCircle,
  XCircle,
  Activity,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
  Sparkles,
  Scissors,
  ShoppingCart,
  AtSign,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { type CanhBao, type MucDoCanhBao, type LoaiCanhBao } from "@/lib/canh-bao-engine";
import { canView, type Module } from "@/lib/permissions";
import { getModuleForPath } from "@/lib/route-permissions";
import { useNotification } from "@/lib/notification-store";
import { useRealtimeAlerts } from "@/lib/use-realtime-alerts";
import { useUserNotifications } from "@/lib/use-user-notifications";
import { useLiveStageFeed } from "@/lib/use-live-stage-feed";
import { STAGE_COMMENT_LABELS } from "@/lib/lenh-cat-comments";

export type NotificationCategory = "all" | "unread" | "live_sx" | "p0" | "san_xuat" | "kho_finance";

export interface UnifiedNotification {
  id: string;
  loai: LoaiCanhBao | "thu-chi" | "he-thong" | "mention" | "san-xuat-live" | "det-nhuom-live";
  mucDo: MucDoCanhBao;
  tieuDe: string;
  noiDung: string;
  doiTuong?: string;
  lienKet?: string;
  thoiGian: string;
  daDoc: boolean;
  nguon: "engine" | "user" | "db" | "live";
  module?: Module;
}

const READ_STORAGE_PREFIX = "mimin_read_notifications_v2";

function formatRelativeTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    if (diffMins < 1) return "Vừa xong";
    if (diffMins < 60) return `${diffMins} phút trước`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return "Hôm qua";
    if (diffDays < 7) return `${diffDays} ngày trước`;
    return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
  } catch {
    return "Gần đây";
  }
}

export function NotificationBell() {
  const router = useRouter();
  const { user } = useSession();
  const {
    canhBaos,
    currentMonth,
    currentYear,
    isRefreshing,
    refresh,
  } = useRealtimeAlerts();
  const { notifications: userNotis, markAsRead: markUserNotiAsRead, markAllAsRead: markAllUserNotiAsRead } = useNotification();
  const {
    dbNotifications,
    refreshDbNotifications,
    markDbNotificationRead,
    markAllDbNotificationsRead,
  } = useUserNotifications();
  const {
    liveItems,
    loading: liveLoading,
    refreshLiveFeed,
  } = useLiveStageFeed(user);

  const readStorageKey = `${READ_STORAGE_PREFIX}_${user?.id || "guest"}`;

  const [open, setOpen] = useState(false);
  const [mobileTop, setMobileTop] = useState<number>(64);
  const [activeTab, setActiveTab] = useState<NotificationCategory>("all");
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  // Đọc danh sách ID đã đọc từ localStorage (riêng theo từng user)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(readStorageKey) || localStorage.getItem(READ_STORAGE_PREFIX);
      if (raw) {
        setReadIds(new Set(JSON.parse(raw)));
      } else {
        setReadIds(new Set());
      }
      const isEnabled = localStorage.getItem("mimin_notifications_enabled") === "true";
      setIsPushSubscribed(isEnabled);
    } catch {}
  }, [readStorageKey]);

  // Lắng nghe thay đổi trạng thái push từ NotificationToggle
  useEffect(() => {
    const handlePushChange = (e: any) => {
      if (typeof e.detail?.isSubscribed === "boolean") {
        setIsPushSubscribed(e.detail.isSubscribed);
      }
    };
    window.addEventListener("mimin_push_state_changed", handlePushChange);
    return () => window.removeEventListener("mimin_push_state_changed", handlePushChange);
  }, []);

  // Cho phép dải LIVE ticker trên header mở chuông thông báo chính
  useEffect(() => {
    const handleOpenBell = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: NotificationCategory }>).detail;
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setMobileTop(Math.max(52, Math.round(rect.bottom + 8)));
      }
      if (detail?.tab) {
        setActiveTab(detail.tab);
      }
      setOpen(true);
    };
    window.addEventListener("mimin_open_notification_bell", handleOpenBell);
    return () => window.removeEventListener("mimin_open_notification_bell", handleOpenBell);
  }, []);

  // Đóng dropdown khi click ra ngoài & cập nhật vị trí neo trên mobile
  useEffect(() => {
    const updateMobileAnchor = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setMobileTop(Math.max(52, Math.round(rect.bottom + 8)));
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      updateMobileAnchor();
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("resize", updateMobileAnchor);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", updateMobileAnchor);
    };
  }, [open]);

  // Quét dữ liệu thực tế theo tháng hiện tại từ hook realtime dùng chung
  const allNotifications = useMemo<UnifiedNotification[]>(() => {
    const engineNotis: UnifiedNotification[] = canhBaos.map((cb: CanhBao) => ({
      id: cb.id,
      loai: cb.loai,
      mucDo: cb.mucDo,
      tieuDe: cb.tieuDe,
      noiDung: cb.noiDung,
      doiTuong: cb.doiTuong,
      lienKet: cb.lienKet,
      thoiGian: cb.thoiGian,
      daDoc: readIds.has(cb.id),
      nguon: "engine",
      module: cb.module,
    }));

    // Kết hợp thông báo người dùng/hệ thống đã lưu
    const storedUserNotis: UnifiedNotification[] = userNotis.map((un) => ({
      id: un.id,
      loai: (un.type === "late" ? "lsx-qua-han" : un.type === "qc_fail" ? "cn-tre-sl" : un.type === "low_stock" ? "kho-sap-het" : un.type === "new_order" ? "don-hang" : "he-thong") as any,
      mucDo: un.type === "error" || un.type === "qc_fail" || un.type === "late" ? "cao" : "trung-binh",
      tieuDe: un.title,
      noiDung: un.body,
      lienKet: un.link,
      thoiGian: un.createdAt,
      daDoc: un.read || readIds.has(un.id),
      nguon: "user",
    }));

    // Thông báo Realtime từ Supabase (nhắc tên @ trong bình luận lệnh cắt)
    const liveDbNotis: UnifiedNotification[] = dbNotifications.map((dn) => ({
      id: dn.id,
      loai: dn.type === "mention" ? "mention" : "he-thong",
      mucDo: dn.type === "mention" ? "cao" : "trung-binh",
      tieuDe: dn.title,
      noiDung: dn.body || "",
      doiTuong: dn.lenh_cat_id
        ? `${dn.lenh_cat_id}${dn.stage ? ` · ${STAGE_COMMENT_LABELS[dn.stage] || dn.stage}` : ""}`
        : undefined,
      lienKet: dn.link || undefined,
      thoiGian: dn.created_at,
      daDoc: Boolean(dn.read_at) || readIds.has(dn.id),
      nguon: "db",
    }));

    // Thông báo LIVE khâu SX & Sợi - Dệt - Nhuộm (gộp từ thanh LIVE vào chuông duy nhất)
    const liveStageNotis: UnifiedNotification[] = liveItems.map((item) => {
      const id = `live-${item.id}`;
      return {
        id,
        loai: item.category === "det_nhuom" ? "det-nhuom-live" : "san-xuat-live",
        mucDo: item.subtitle.includes("Quá hạn") || item.subtitle.includes("Hạn hôm nay") ? "cao" : "trung-binh",
        tieuDe: item.title,
        noiDung: item.subtitle || "Đang thực hiện",
        doiTuong: item.stageLabel,
        lienKet: item.link,
        thoiGian: item.timeIso,
        daDoc: readIds.has(id),
        nguon: "live",
      };
    });

    // Gộp và loại trùng ID
    const mergedMap = new Map<string, UnifiedNotification>();
    for (const item of [...engineNotis, ...storedUserNotis, ...liveDbNotis, ...liveStageNotis]) {
      const targetModule =
        item.module ||
        (item.loai === "thu-chi"
          ? "thu-chi"
          : item.lienKet
            ? getModuleForPath(item.lienKet) || undefined
            : undefined);
      if (targetModule && !canView(user?.role, targetModule, user)) {
        continue;
      }
      mergedMap.set(item.id, item);
    }

    // Sắp xếp: Ưu tiên chưa đọc & P0 lên trước, sau đó theo thời gian mới nhất
    return Array.from(mergedMap.values()).sort((a, b) => {
      if (a.daDoc !== b.daDoc) return a.daDoc ? 1 : -1;
      const priorityWeight: Record<MucDoCanhBao, number> = { cao: 3, "trung-binh": 2, thap: 1 };
      if (priorityWeight[a.mucDo] !== priorityWeight[b.mucDo]) {
        return priorityWeight[b.mucDo] - priorityWeight[a.mucDo];
      }
      return new Date(b.thoiGian).getTime() - new Date(a.thoiGian).getTime();
    });
  }, [canhBaos, userNotis, dbNotifications, liveItems, readIds, user]);

  // Thống kê phân loại
  const unreadList = useMemo(() => allNotifications.filter((n) => !n.daDoc), [allNotifications]);
  const unreadCount = unreadList.length;
  const criticalP0Count = useMemo(() => unreadList.filter((n) => n.mucDo === "cao").length, [unreadList]);
  const liveStageCount = useMemo(
    () => allNotifications.filter((n) => n.nguon === "live" || n.loai === "mention").length,
    [allNotifications]
  );

  // Lọc theo tab
  const filteredNotifications = useMemo(() => {
    switch (activeTab) {
      case "unread":
        return allNotifications.filter((n) => !n.daDoc);
      case "live_sx":
        return allNotifications.filter((n) => n.nguon === "live" || n.loai === "mention");
      case "p0":
        return allNotifications.filter((n) => n.mucDo === "cao");
      case "san_xuat":
        return allNotifications.filter(
          (n) =>
            n.loai === "mention" ||
            n.loai === "lsx-qua-han" ||
            n.loai === "cn-tre-sl" ||
            n.loai === "don-hang" ||
            n.loai === "san-xuat-live" ||
            n.loai === "det-nhuom-live"
        );
      case "kho_finance":
        return allNotifications.filter(
          (n) => n.loai === "kho-sap-het" || n.loai === "cong-no-qua-han" || n.loai === "ncc-vuot-han-muc" || n.loai === "thu-chi"
        );
      default:
        return allNotifications;
    }
  }, [allNotifications, activeTab]);

  // Đánh dấu 1 thông báo là đã đọc
  const handleMarkAsRead = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const updated = new Set(readIds);
    updated.add(id);
    setReadIds(updated);
    try {
      localStorage.setItem(readStorageKey, JSON.stringify(Array.from(updated)));
    } catch {}
    markUserNotiAsRead(id);
    if (dbNotifications.some((dn) => dn.id === id)) {
      void markDbNotificationRead(id);
    }
  };

  // Đánh dấu tất cả là đã đọc
  const handleMarkAllAsRead = () => {
    const updated = new Set(readIds);
    allNotifications.forEach((n) => updated.add(n.id));
    setReadIds(updated);
    try {
      localStorage.setItem(readStorageKey, JSON.stringify(Array.from(updated)));
    } catch {}
    markAllUserNotiAsRead();
    void markAllDbNotificationsRead();
    toast.success("Đã đánh dấu đã đọc tất cả thông báo");
  };

  // Click vào thông báo
  const handleItemClick = (n: UnifiedNotification) => {
    handleMarkAsRead(n.id);
    setOpen(false);
    if (n.lienKet) {
      router.push(n.lienKet);
    }
  };

  // Làm mới cảnh báo từ Supabase & kho live
  const handleRefresh = async () => {
    await Promise.all([refresh(), refreshDbNotifications(), refreshLiveFeed()]);
    toast.success("Đã đồng bộ thông báo & dữ liệu real-time mới nhất");
  };

  // Bật/tắt thông báo đẩy
  const handleTogglePush = () => {
    window.dispatchEvent(new CustomEvent("mimin_trigger_push_toggle"));
  };

  // Render icon theo loại
  const renderIcon = (loai: UnifiedNotification["loai"], mucDo: MucDoCanhBao) => {
    const isP0 = mucDo === "cao";
    switch (loai) {
      case "mention":
        return (
          <div className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-700 flex items-center justify-center shrink-0">
            <AtSign className="w-4 h-4" />
          </div>
        );
      case "lsx-qua-han":
        return (
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${isP0 ? "bg-rose-100 dark:bg-rose-950/60 text-rose-600" : "bg-amber-100 dark:bg-amber-950/60 text-amber-600"}`}>
            <Clock className="w-4 h-4" />
          </div>
        );
      case "cn-tre-sl":
        return (
          <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        );
      case "kho-sap-het":
        return (
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${isP0 ? "bg-rose-100 dark:bg-rose-950/60 text-rose-600" : "bg-amber-100 dark:bg-amber-950/60 text-amber-600"}`}>
            <Package className="w-4 h-4" />
          </div>
        );
      case "cong-no-qua-han":
      case "ncc-vuot-han-muc":
        return (
          <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        );
      case "don-hang":
        return (
          <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
        );
      case "thu-chi":
        return (
          <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        );
      case "san-xuat-live":
        return (
          <div className="w-8 h-8 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-700 flex items-center justify-center shrink-0">
            <Scissors className="w-4 h-4" />
          </div>
        );
      case "det-nhuom-live":
        return (
          <div className="w-8 h-8 rounded-xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
        );
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* NÚT CHUÔNG TRÊN THANH HEADER */}
      <button
        type="button"
        onClick={() => {
          const rect = containerRef.current?.getBoundingClientRect();
          if (rect) {
            setMobileTop(Math.max(52, Math.round(rect.bottom + 8)));
          }
          setOpen((prev) => !prev);
        }}
        className="relative p-2 rounded-xl text-white hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/20 transition-all duration-200"
        title={
          unreadCount > 0
            ? `Chuông thông báo: ${unreadCount} cảnh báo cần xử lý ${criticalP0Count > 0 ? `(${criticalP0Count} việc khẩn cấp P0!)` : ""}`
            : "Chuông thông báo: Hệ thống đang vận hành ổn định"
        }
        aria-label="Thông báo"
      >
        <Bell className="w-5 h-5 text-white" />

        {/* Badge số lượng thông báo */}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-[20px] items-center justify-center">
            {criticalP0Count > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex items-center justify-center px-1.5 h-[18px] min-w-[18px] rounded-full text-[10px] font-black text-white shadow-md ring-2 ring-[#0B4D5D] ${
                criticalP0Count > 0 ? "bg-rose-600 animate-pulse" : "bg-rose-500"
              }`}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          </span>
        )}
      </button>

      {/* DROPDOWN DANH SÁCH THÔNG BÁO */}
      {open && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/25 sm:hidden z-[90]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            style={{ "--noti-top": `${mobileTop}px` } as React.CSSProperties}
            className="fixed inset-x-2.5 top-[var(--noti-top,64px)] sm:inset-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-[440px] max-w-none rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-2xl overflow-hidden z-[100] text-slate-800 dark:text-slate-100"
          >
            {/* Header Panel */}
            <div className="px-3.5 sm:px-4 py-3 sm:py-3.5 border-b border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="p-1.5 rounded-xl bg-gradient-to-br from-[#0B4D5D] to-teal-600 text-white shadow-xs shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-[13px] sm:text-sm text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                      <span className="truncate">Thông Báo &amp; Cảnh Báo</span>
                      {unreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white shadow-xs whitespace-nowrap shrink-0">
                          {unreadCount} mới
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      Dữ liệu T{currentMonth}/{currentYear} · Kho &amp; SX real-time
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAsRead}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
                      title="Đánh dấu đã đọc tất cả"
                    >
                      <CheckCheck className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={isRefreshing || liveLoading}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition"
                    title="Làm mới cảnh báo"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing || liveLoading ? "animate-spin" : ""}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    title="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Dải trạng thái Thông báo đẩy Web Push */}
            <div className="px-3.5 sm:px-4 py-2 border-b border-slate-100 dark:border-white/5 bg-slate-100/50 dark:bg-slate-800/20 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${isPushSubscribed ? "bg-emerald-500 shadow-emerald-500/50 shadow-sm" : "bg-amber-400"}`} />
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                  {isPushSubscribed ? "Thông báo đẩy: Đang bật trên máy" : "Thông báo đẩy: Chưa bật"}
                </span>
              </div>
              <button
                type="button"
                onClick={handleTogglePush}
                className={`text-[11px] font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 transition ${
                  isPushSubscribed ? "text-slate-500 hover:text-rose-600" : "text-sky-600 hover:text-sky-700"
                }`}
              >
                {isPushSubscribed ? "Tắt" : "Bật ngay"}
              </button>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-100 dark:border-white/5 overflow-x-auto text-[11px] sm:text-xs font-semibold scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition ${
                  activeTab === "all"
                    ? "bg-[#0B4D5D] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Tất cả ({allNotifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("unread")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition ${
                  activeTab === "unread"
                    ? "bg-[#0B4D5D] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Chưa đọc ({unreadCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("live_sx")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition flex items-center gap-1 ${
                  activeTab === "live_sx"
                    ? "bg-teal-700 text-white shadow-xs"
                    : "text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>LIVE Khâu SX ({liveStageCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("p0")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition flex items-center gap-1 ${
                  activeTab === "p0"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                }`}
              >
                <span>🚨 P0 Khẩn</span>
                <span>({allNotifications.filter((n) => n.mucDo === "cao").length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("san_xuat")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition ${
                  activeTab === "san_xuat"
                    ? "bg-[#0B4D5D] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Sản xuất &amp; QC
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("kho_finance")}
                className={`px-2.5 py-1 rounded-xl whitespace-nowrap shrink-0 transition ${
                  activeTab === "kho_finance"
                    ? "bg-[#0B4D5D] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Kho &amp; Tiền
              </button>
            </div>

            {/* Danh sách thông báo */}
            <div className="max-h-[min(52vh,360px)] sm:max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mb-2.5 shadow-xs">
                  <Check className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {activeTab === "unread" ? "Đã đọc hết mọi thông báo!" : "Không có cảnh báo nào tồn đọng"}
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto mt-1">
                  Dây chuyền sản xuất, kho bãi và công nợ đang vận hành đúng tiến độ chuẩn MIMIN ERP.
                </p>
              </div>
            ) : (
              filteredNotifications.map((n) => {
                const isP0 = n.mucDo === "cao";
                return (
                  <div
                    key={n.id}
                    onClick={() => handleItemClick(n)}
                    className={`p-3 sm:p-3.5 flex items-start gap-2.5 sm:gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition group ${
                      !n.daDoc ? "bg-sky-50/40 dark:bg-sky-950/15" : ""
                    }`}
                  >
                    {/* Icon */}
                    {renderIcon(n.loai, n.mucDo)}

                    {/* Nội dung */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Priority Badge */}
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded whitespace-nowrap ${
                            isP0
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300/60"
                              : n.mucDo === "trung-binh"
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border border-amber-300/60"
                              : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-300/60"
                          }`}
                        >
                          {isP0 ? "P0 Khẩn cấp" : n.mucDo === "trung-binh" ? "P1 Cần xử lý" : "P2 Theo dõi"}
                        </span>

                        {n.doiTuong && (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded truncate max-w-[130px] sm:max-w-[160px]">
                            {n.doiTuong}
                          </span>
                        )}

                        <span className="text-[10px] text-slate-400 ml-auto whitespace-nowrap">
                          {formatRelativeTime(n.thoiGian)}
                        </span>
                      </div>

                      {/* Tiêu đề */}
                      <h4
                        className={`text-xs mt-1 leading-snug line-clamp-1 ${
                          !n.daDoc
                            ? "font-extrabold text-slate-900 dark:text-white"
                            : "font-semibold text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {n.tieuDe}
                      </h4>

                      {/* Nội dung chi tiết */}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                        {n.noiDung}
                      </p>

                      {/* Footer item: Bấm để xử lý */}
                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100/60 dark:border-white/5 text-[10px]">
                        <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium group-hover:underline">
                          <span>Bấm để xử lý</span>
                          <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                        </span>

                        {!n.daDoc && (
                          <button
                            type="button"
                            onClick={(e) => handleMarkAsRead(n.id, e)}
                            className="text-slate-400 hover:text-emerald-600 px-1 py-0.5 rounded transition flex items-center gap-0.5"
                            title="Đánh dấu đã đọc"
                          >
                            <Check className="w-3 h-3" />
                            <span>Đã đọc</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

            {/* Footer chuyển sang Trung tâm cảnh báo rủi ro */}
            <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 border-t border-slate-100 dark:border-white/5 bg-slate-50/80 dark:bg-slate-800/40 flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] text-slate-400 whitespace-nowrap truncate">
                Tổng {allNotifications.length} cảnh báo<span className="hidden sm:inline"> vận hành</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  router.push("/canh-bao");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-[11px] sm:text-xs text-white bg-gradient-to-r from-[#0B4D5D] to-teal-600 hover:from-teal-700 hover:to-teal-800 shadow-sm transition whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">Trung Tâm Cảnh Báo</span>
                <span className="hidden sm:inline">Xem Trung Tâm Cảnh Báo</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
