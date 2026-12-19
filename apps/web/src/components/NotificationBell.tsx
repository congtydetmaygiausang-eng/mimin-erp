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

export type NotificationCategory = "all" | "unread" | "san_xuat" | "det_nhuom" | "thong_bao" | "canh_bao";

export interface UnifiedNotification {
  id: string;
  loai: LoaiCanhBao | "thu-chi" | "he-thong" | "mention" | "san-xuat-live" | "det-nhuom-live";
  mucDo: MucDoCanhBao;
  tieuDe: string;
  noiDung: string;
  doiTuong?: string;
  stageLabel?: string;
  stageColor?: string;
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
  const [anchorPos, setAnchorPos] = useState<{ top: number; right: number }>({ top: 60, right: 16 });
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

  const updateAnchor = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    setAnchorPos({
      top: Math.max(52, Math.round(rect.bottom + 8)),
      right: Math.max(10, Math.round(window.innerWidth - rect.right)),
    });
  };

  // Đóng dropdown khi click ra ngoài & cập nhật vị trí neo fixed ngay dưới chuông
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      updateAnchor();
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("resize", updateAnchor);
      window.addEventListener("scroll", updateAnchor, true);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", updateAnchor);
      window.removeEventListener("scroll", updateAnchor, true);
    };
  }, [open]);

  // Cho phép dải LIVE ticker trên header mở chuông thông báo chính
  useEffect(() => {
    const handleOpenBell = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: NotificationCategory }>).detail;
      updateAnchor();
      if (detail?.tab) {
        setActiveTab(detail.tab);
      }
      setOpen(true);
    };
    window.addEventListener("mimin_open_notification_bell", handleOpenBell);
    return () => window.removeEventListener("mimin_open_notification_bell", handleOpenBell);
  }, []);

  // Quét dữ liệu thực tế theo tháng hiện tại từ hook realtime dùng chung
  const allNotifications = useMemo<UnifiedNotification[]>(() => {
    const engineNotis: UnifiedNotification[] = canhBaos.map((cb: CanhBao) => ({
      id: cb.id,
      loai: cb.loai,
      mucDo: cb.mucDo,
      tieuDe: cb.tieuDe,
      noiDung: cb.noiDung,
      doiTuong: cb.doiTuong,
      stageLabel: cb.mucDo === "cao" ? "P0 Khẩn cấp" : cb.mucDo === "trung-binh" ? "Cảnh báo" : "Theo dõi",
      stageColor:
        cb.mucDo === "cao"
          ? "bg-rose-600 text-white border-rose-700"
          : cb.mucDo === "trung-binh"
            ? "bg-amber-500 text-slate-950 border-amber-600"
            : "bg-sky-600 text-white border-sky-700",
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
      stageLabel: "Hệ thống",
      stageColor: "bg-sky-600 text-white border-sky-700",
      lienKet: un.link,
      thoiGian: un.createdAt,
      daDoc: un.read || readIds.has(un.id),
      nguon: "user",
    }));

    // Thông báo Realtime từ Supabase (nhắc tên @ trong bình luận lệnh cắt)
    const liveDbNotis: UnifiedNotification[] = dbNotifications.map((dn) => {
      const read = Boolean(dn.read_at) || readIds.has(dn.id);
      return {
        id: dn.id,
        loai: dn.type === "mention" ? "mention" : "he-thong",
        mucDo: dn.type === "mention" ? "cao" : "trung-binh",
        tieuDe: dn.title,
        noiDung: dn.body || "",
        doiTuong: dn.lenh_cat_id
          ? `${dn.lenh_cat_id}${dn.stage ? ` · ${STAGE_COMMENT_LABELS[dn.stage] || dn.stage}` : ""}`
          : undefined,
        stageLabel: read ? "Thông báo" : "Mới phân công",
        stageColor: read
          ? "bg-slate-600 text-white border-slate-700"
          : "bg-amber-500 text-slate-950 border-amber-600",
        lienKet: dn.link || undefined,
        thoiGian: dn.created_at,
        daDoc: read,
        nguon: "db",
      };
    });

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
        stageLabel: item.stageLabel,
        stageColor: item.stageColor,
        lienKet: item.link,
        thoiGian: item.timeIso,
        daDoc: readIds.has(id),
        nguon: "live",
      };
    });

    // Gộp và loại trùng ID
    const mergedMap = new Map<string, UnifiedNotification>();
    for (const item of [...liveDbNotis, ...liveStageNotis, ...engineNotis, ...storedUserNotis]) {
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

    // Sắp xếp giống chuông thông báo thực tế: Chưa đọc / mới phân công lên đầu -> thời gian mới nhất
    return Array.from(mergedMap.values()).sort((a, b) => {
      if (a.daDoc !== b.daDoc) return a.daDoc ? 1 : -1;
      const priorityWeight: Record<MucDoCanhBao, number> = { cao: 3, "trung-binh": 2, thap: 1 };
      if (priorityWeight[a.mucDo] !== priorityWeight[b.mucDo]) {
        return priorityWeight[b.mucDo] - priorityWeight[a.mucDo];
      }
      return new Date(b.thoiGian).getTime() - new Date(a.thoiGian).getTime();
    });
  }, [canhBaos, userNotis, dbNotifications, liveItems, readIds, user]);

  // Thống kê phân loại theo đúng các tab của chuông thông báo thực tế
  const unreadList = useMemo(() => allNotifications.filter((n) => !n.daDoc), [allNotifications]);
  const unreadCount = unreadList.length;
  const criticalP0Count = useMemo(() => unreadList.filter((n) => n.mucDo === "cao").length, [unreadList]);
  const sxCount = useMemo(() => allNotifications.filter((n) => n.loai === "san-xuat-live").length, [allNotifications]);
  const dnCount = useMemo(() => allNotifications.filter((n) => n.loai === "det-nhuom-live").length, [allNotifications]);
  const tagCount = useMemo(
    () => allNotifications.filter((n) => n.nguon === "db").length,
    [allNotifications]
  );
  const alertCount = useMemo(
    () => allNotifications.filter((n) => n.nguon === "engine" || n.nguon === "user").length,
    [allNotifications]
  );

  // Lọc theo tab
  const filteredNotifications = useMemo(() => {
    switch (activeTab) {
      case "unread":
        return allNotifications.filter((n) => !n.daDoc);
      case "san_xuat":
        return allNotifications.filter((n) => n.loai === "san-xuat-live");
      case "det_nhuom":
        return allNotifications.filter((n) => n.loai === "det-nhuom-live");
      case "thong_bao":
        return allNotifications.filter((n) => n.nguon === "db");
      case "canh_bao":
        return allNotifications.filter((n) => n.nguon === "engine" || n.nguon === "user");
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

  return (
    <div className="relative" ref={containerRef}>
      {/* NÚT CHUÔNG TRÊN THANH HEADER */}
      <button
        type="button"
        onClick={() => {
          updateAnchor();
          setOpen((prev) => !prev);
        }}
        className="relative p-2 rounded-xl text-white hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/20 transition-all duration-200 cursor-pointer"
        title={
          unreadCount > 0
            ? `Chuông thông báo: ${unreadCount} thông báo cần xử lý`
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

      {/* DROPDOWN DANH SÁCH THÔNG BÁO (GIAO DIỆN GIỐNG CHUÔNG THỜI GIAN THỰC + FIXED KHÔNG LỆCH VIEWPORT) */}
      {open && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/25 sm:hidden z-[190]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            style={
              {
                "--noti-top": `${anchorPos.top}px`,
                "--noti-right": `${anchorPos.right}px`,
              } as React.CSSProperties
            }
            className="fixed left-2.5 right-2.5 sm:left-auto sm:right-[var(--noti-right,16px)] top-[var(--noti-top,60px)] sm:w-[560px] max-w-[calc(100vw-20px)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden z-[200]"
          >
            {/* Header giống chuông thông báo khâu bộ phận thời gian thực */}
            <div className="bg-gradient-to-r from-[#0B4D5D] to-teal-800 px-4 py-3 text-white flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 flex-wrap">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">
                    Thông báo khâu bộ phận thời gian thực — {user?.name || "MIMIN"}
                  </span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-rose-500 text-white shadow-xs whitespace-nowrap">
                      {unreadCount} mới
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-cyan-100/85 mt-0.5 truncate">
                  Tự động cập nhật khi có phân công phụ trách, nhắc tên @ hoặc chuyển khâu sản xuất
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllAsRead}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                    title="Đánh dấu đã đọc tất cả"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isRefreshing || liveLoading}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                  title="Làm mới ngay"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing || liveLoading ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                  title="Đóng"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Filter pills giống chuông thời gian thực cũ */}
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px]">
              {(
                [
                  { id: "all" as const, label: `Tất cả (${allNotifications.length})` },
                  { id: "san_xuat" as const, label: `Khâu SX (${sxCount})` },
                  { id: "det_nhuom" as const, label: `Sợi – Dệt – Nhuộm (${dnCount})` },
                  { id: "thong_bao" as const, label: `Phân công / Tag (${tagCount})` },
                  { id: "canh_bao" as const, label: `Cảnh báo (${alertCount})` },
                  { id: "unread" as const, label: `Chưa đọc (${unreadCount})` },
                ]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                    activeTab === t.id
                      ? "bg-teal-700 text-white shadow-2xs"
                      : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Danh sách thông báo (bố cục gọn sạch giống chuông thông báo cũ) */}
            <div className="max-h-[min(56vh,420px)] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {filteredNotifications.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400">
                  {activeTab === "unread" ? "Đã đọc hết mọi thông báo!" : "Không có thông báo nào trong mục này."}
                </div>
              ) : (
                filteredNotifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => handleItemClick(n)}
                    className={`w-full px-3.5 sm:px-4 py-2.5 text-left flex items-center justify-between gap-2.5 hover:bg-teal-50/60 dark:hover:bg-teal-950/20 transition cursor-pointer ${
                      !n.daDoc ? "bg-amber-50/60 dark:bg-amber-950/15" : "bg-white dark:bg-slate-900"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold shrink-0 whitespace-nowrap ${
                            n.stageColor || "bg-teal-700 text-white border-teal-800"
                          }`}
                        >
                          {n.stageLabel || n.doiTuong || "Thông báo"}
                        </span>
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                          {n.tieuDe}
                        </span>
                        {!n.daDoc && <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />}
                        <span className="text-[10px] text-slate-400 ml-auto whitespace-nowrap">
                          {formatRelativeTime(n.thoiGian)}
                        </span>
                      </div>
                      {n.noiDung && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {n.noiDung}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!n.daDoc && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(n.id, e)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-emerald-600 hover:border-emerald-300 transition cursor-pointer"
                          title="Đánh dấu đã đọc"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2 py-1 text-[10px] font-bold text-teal-800 dark:text-teal-200 whitespace-nowrap">
                        {n.nguon === "live" ? "Mở khâu" : "Mở xem"} <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer trạng thái Push & Trung tâm cảnh báo */}
            <div className="px-3.5 sm:px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${isPushSubscribed ? "bg-emerald-500" : "bg-amber-400"}`} />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isPushSubscribed ? "Push: Đang bật" : "Push: Chưa bật"}
                </span>
                <button
                  type="button"
                  onClick={handleTogglePush}
                  className="text-[11px] font-semibold text-sky-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPushSubscribed ? "Tắt" : "Bật ngay"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  router.push("/canh-bao");
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-[11px] text-white bg-teal-700 hover:bg-teal-800 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Trung tâm cảnh báo</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
