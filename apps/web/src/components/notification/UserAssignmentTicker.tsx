"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ChevronLeft, ChevronRight, RefreshCw, ExternalLink, X } from "lucide-react";
import type { AppUser } from "@/components/session-provider";
import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { useUserNotifications } from "@/lib/use-user-notifications";

export interface LiveTickerItem {
  id: string;
  category: "san_xuat" | "det_nhuom" | "thong_bao";
  stageLabel: string;
  stageColor: string;
  title: string;
  subtitle: string;
  assignee?: string;
  link: string;
  timeIso: string;
  unread?: boolean;
  dbNotiId?: string;
}

const STAGE_ROUTES: Record<string, { label: string; route: string; color: string }> = {
  ke_hoach: { label: "Kế hoạch SX", route: "/ke-hoach-san-xuat", color: "bg-sky-600 text-white border-sky-700" },
  cho_cat: { label: "Tổ Cắt", route: "/to-cat-work", color: "bg-cyan-700 text-white border-cyan-800" },
  dang_cat: { label: "Tổ Cắt", route: "/to-cat-work", color: "bg-cyan-700 text-white border-cyan-800" },
  cat: { label: "Tổ Cắt", route: "/to-cat-work", color: "bg-cyan-700 text-white border-cyan-800" },
  in_theu: { label: "In / Thêu", route: "/san-xuat-erp", color: "bg-violet-600 text-white border-violet-700" },
  dang_in_theu: { label: "In / Thêu", route: "/san-xuat-erp", color: "bg-violet-600 text-white border-violet-700" },
  may: { label: "Tổ May", route: "/to-may-work", color: "bg-amber-500 text-slate-950 border-amber-600" },
  dang_may: { label: "Tổ May", route: "/to-may-work", color: "bg-amber-500 text-slate-950 border-amber-600" },
  qc: { label: "QC Kiểm hàng", route: "/to-qc-work", color: "bg-rose-600 text-white border-rose-700" },
  dang_qc: { label: "QC Kiểm hàng", route: "/to-qc-work", color: "bg-rose-600 text-white border-rose-700" },
  khuy_nut: { label: "Khuy nút", route: "/ui-khuy-nut", color: "bg-fuchsia-600 text-white border-fuchsia-700" },
  ui: { label: "Tổ Ủi", route: "/ui-ui", color: "bg-orange-600 text-white border-orange-700" },
  dang_ui: { label: "Tổ Ủi", route: "/ui-ui", color: "bg-orange-600 text-white border-orange-700" },
  dong_goi: { label: "Đóng gói", route: "/ui-dong-goi", color: "bg-emerald-600 text-white border-emerald-700" },
  hoan_thien: { label: "Hoàn thiện", route: "/to-ht-work", color: "bg-teal-700 text-white border-teal-800" },
};

function norm(v: unknown): string {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isDirectorOrAdmin(user: AppUser): boolean {
  const r = norm(user.role);
  const t = norm(user.title);
  const wr = norm(user.workspaceRole);
  return (
    r.includes("admin") ||
    r.includes("giam_doc") ||
    r.includes("director") ||
    r.includes("owner") ||
    wr.includes("admin") ||
    wr.includes("owner") ||
    t.includes("giam doc") ||
    t.includes("quan tri")
  );
}

function extractAssigneesText(row: Record<string, unknown>): string {
  const candidates = [
    row.nguoi_phu_trach,
    row.nguoiPhuTrach,
    row.phu_trach,
    row.phu_trach_cat,
    row.phu_trach_in_theu,
    row.phu_trach_may,
    row.phu_trach_qc,
    row.phu_trach_ui,
    row.phu_trach_dong_goi,
    row.ten_ncc_det,
    row.ten_ncc_nhuom,
    row.xuong_may,
    row.nguoi_tao,
    typeof row.phan_cong === "string" ? row.phan_cong : JSON.stringify(row.phan_cong || ""),
  ];
  return candidates.filter(Boolean).join(" | ");
}

function doesRowMatchUser(row: Record<string, unknown>, user: AppUser): boolean {
  if (isDirectorOrAdmin(user)) return true;
  const hay = norm(extractAssigneesText(row));
  if (!hay) return false;
  const tokens = [user.name, user.email, user.maNV, user.id].map(norm).filter((x) => x.length >= 2);
  return tokens.some((tk) => hay.includes(tk));
}

function resolveStageMeta(statusRaw: unknown): { label: string; route: string; color: string } {
  const s = norm(statusRaw).replace(/[\s-]+/g, "_");
  for (const [k, meta] of Object.entries(STAGE_ROUTES)) {
    if (s === k || s.includes(k)) return meta;
  }
  return { label: "Lệnh SX", route: "/lenh-cat", color: "bg-cyan-700 text-white border-cyan-800" };
}

function formatDeadline(dateStr?: unknown): string {
  if (!dateStr) return "";
  const d = new Date(String(dateStr));
  if (Number.isNaN(d.getTime())) return "";
  const diffDays = Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `Quá hạn ${Math.abs(diffDays)} ngày`;
  if (diffDays === 0) return "Hạn hôm nay";
  return `Còn ${diffDays} ngày`;
}

export function UserAssignmentTicker({ user }: { user: AppUser }) {
  const router = useRouter();
  const { dbNotifications, markDbNotificationRead, refreshDbNotifications } = useUserNotifications();
  const [liveItems, setLiveItems] = useState<LiveTickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [filterCat, setFilterCat] = useState<"all" | "san_xuat" | "det_nhuom" | "thong_bao">("all");
  const [tickerIdx, setTickerIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadRealtimeFeed = useCallback(async () => {
    if (!isSupabaseEnabled || !supabase) return;
    if (typeof window !== "undefined" && window.innerWidth < 768) return;
    setLoading(true);
    try {
      const [lcRes, dnRes] = await Promise.all([
        supabase
          .from("lenh_cat")
          .select("id,ma_sp,ten_sp,trang_thai,han_hoan_thanh,phu_trach_cat,phu_trach_sx,nguoi_tao,phan_cong,updated_at,created_at")
          .order("updated_at", { ascending: false })
          .limit(35),
        supabase
          .from("lenh_det_nhuom")
          .select("id,ma_lo_soi,trang_thai,ten_ncc_det,ten_ncc_nhuom,xuong_det,xuong_nhuom,so_kg_det_thuc_te,so_cay_moc,mau_nhuom,ngay_xuat_moc,ngay_tao,nguoi_tao")
          .order("ngay_tao", { ascending: false })
          .limit(25),
      ]);

      const next: LiveTickerItem[] = [];

      // 1. Lệnh cắt & các khâu SX có gắn người phụ trách
      for (const row of (lcRes.data || []) as Record<string, unknown>[]) {
        const st = norm(row.trang_thai || row.trangThai);
        if (st.includes("hoan_tat") || st.includes("hoan_thanh") || st.includes("huy")) continue;
        if (!doesRowMatchUser(row, user)) continue;
        const stage = resolveStageMeta(row.trang_thai || row.trangThai || row.khau_hien_tai);
        const maLenh = String(row.ma_lenh || row.maLenh || row.id || "");
        const maSP = String(row.ma_sp || row.maSP || row.ten_sp || row.tenSP || "");
        const assignee = String(
          row.nguoi_phu_trach || row.nguoiPhuTrach || row.phu_trach || row.phu_trach_sx || row.phu_trach_cat || ""
        ).trim();
        const deadlineStr = formatDeadline(row.han_giao || row.han_hoan_thanh || row.ngay_giao || row.ngayGiao);
        next.push({
          id: `lc-${maLenh}`,
          category: "san_xuat",
          stageLabel: stage.label,
          stageColor: stage.color,
          title: `${maLenh}${maSP ? ` — ${maSP}` : ""}`,
          subtitle: [assignee ? `Phụ trách: ${assignee}` : "", deadlineStr].filter(Boolean).join(" · ") || "Đang thực hiện",
          assignee: assignee || undefined,
          link: stage.route,
          timeIso: String(row.updated_at || row.created_at || new Date().toISOString()),
        });
      }

      // 2. Sợi - Dệt - Nhuộm đang chạy (bỏ qua dòng master MOCLOT-)
      for (const row of (dnRes.data || []) as Record<string, unknown>[]) {
        const idStr = String(row.id || "");
        if (idStr.startsWith("MOCLOT-")) continue;
        const st = String(row.trang_thai || "");
        if (st === "Hoan_thanh") continue;
        if (!doesRowMatchUser(row, user)) continue;
        const isNhuom = st === "Dang_nhuom";
        const kg = Number(row.so_kg_det_thuc_te) || 0;
        const cay = Number(row.so_cay_moc) || 0;
        const mau = String(row.mau_nhuom || "").trim();
        const partner = String(isNhuom ? (row.ten_ncc_nhuom || row.xuong_nhuom || "") : (row.ten_ncc_det || row.xuong_det || "")).trim();
        next.push({
          id: `dn-${idStr}`,
          category: "det_nhuom",
          stageLabel: isNhuom ? "Đang nhuộm" : st === "Da_det" ? "Chờ nhận mộc" : "Đang dệt",
          stageColor: isNhuom
            ? "bg-rose-600 text-white border-rose-700"
            : "bg-teal-700 text-white border-teal-800",
          title: `${idStr}${mau ? ` · ${mau}` : ""}`,
          subtitle: `${cay} cây · ${kg.toLocaleString("vi-VN")} kg${partner ? ` · ${partner}` : ""}`,
          assignee: partner || undefined,
          link: String(row.ma_lo_soi || "").startsWith("MOCNCC-") ? "/san-xuat-erp" : "/san-xuat-erp",
          timeIso: String(row.ngay_xuat_moc || row.ngay_tao || new Date().toISOString()),
        });
      }

      setLiveItems(next);
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadRealtimeFeed();
    const timer = setInterval(() => void loadRealtimeFeed(), 25000);
    return () => clearInterval(timer);
  }, [loadRealtimeFeed]);

  // Supabase Realtime subscription on lenh_cat & lenh_det_nhuom
  useEffect(() => {
    if (!isSupabaseEnabled || !supabase) return;
    const channelName = `topbar-realtime-${user.id}-${Math.random().toString(36).slice(2, 8)}`;
    const ch = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "lenh_cat" }, () => {
        void loadRealtimeFeed();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lenh_det_nhuom" }, () => {
        void loadRealtimeFeed();
      })
      .subscribe();
    return () => {
      void supabase?.removeChannel(ch);
    };
  }, [user.id, loadRealtimeFeed]);

  // Combine DB user notifications (mentions / assignments) + live stage assignments
  const allItems = useMemo<LiveTickerItem[]>(() => {
    const notiItems: LiveTickerItem[] = (dbNotifications || []).slice(0, 25).map((n) => ({
      id: `noti-${n.id}`,
      category: "thong_bao",
      stageLabel: n.read_at ? "Thông báo" : "Mới phân công",
      stageColor: n.read_at
        ? "bg-slate-600 text-white border-slate-700"
        : "bg-amber-500 text-slate-950 border-amber-600",
      title: n.title || "Thông báo mới",
      subtitle: n.body || "",
      link: n.link || "/viec-cua-toi",
      timeIso: n.created_at || new Date().toISOString(),
      unread: !n.read_at,
      dbNotiId: n.id,
    }));
    return [...notiItems, ...liveItems].sort(
      (a, b) => (b.unread ? 1 : 0) - (a.unread ? 1 : 0) || new Date(b.timeIso).getTime() - new Date(a.timeIso).getTime()
    );
  }, [dbNotifications, liveItems]);

  const filteredItems = useMemo(
    () => (filterCat === "all" ? allItems : allItems.filter((x) => x.category === filterCat)),
    [allItems, filterCat]
  );

  // Rotate ticker every 4.5s
  useEffect(() => {
    if (paused || allItems.length <= 1) return;
    const t = setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % allItems.length);
    }, 4500);
    return () => clearInterval(t);
  }, [paused, allItems.length]);

  useEffect(() => {
    if (tickerIdx >= allItems.length) setTickerIdx(0);
  }, [allItems.length, tickerIdx]);

  // Close popover on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const currentItem = allItems[tickerIdx] || null;
  const unreadCount = allItems.filter((x) => x.unread).length;

  const handleOpenItem = (item: LiveTickerItem) => {
    if (item.dbNotiId && item.unread) {
      void markDbNotificationRead(item.dbNotiId);
    }
    setOpen(false);
    router.push(item.link);
  };

  return (
    <div
      ref={wrapRef}
      className="relative hidden md:flex flex-1 min-w-0 max-w-2xl mx-2 items-center"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="w-full flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50/95 px-2.5 py-1.5 transition-all shadow-sm min-w-0 text-slate-900">
        {/* LIVE badge */}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-700 cursor-pointer"
          title="Thông báo phân công thời gian thực — bấm để xem danh sách"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span>LIVE</span>
        </button>

        {/* Current rotating notification */}
        {currentItem ? (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
            title={`${currentItem.stageLabel}: ${currentItem.title} — ${currentItem.subtitle}`}
          >
            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${currentItem.stageColor}`}>
              {currentItem.stageLabel}
            </span>
            <span className="truncate text-xs font-extrabold text-slate-900">
              {currentItem.title}
            </span>
            {currentItem.subtitle && (
              <span className="hidden xl:inline truncate text-[11px] font-semibold text-slate-600">
                · {currentItem.subtitle}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex-1 min-w-0 text-left text-xs text-slate-500 truncate cursor-pointer"
          >
            Chưa có thông báo phân công mới cho {user.name}
          </button>
        )}

        {/* Controls + count */}
        <div className="flex items-center gap-1 shrink-0">
          {allItems.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTickerIdx((prev) => (prev - 1 + allItems.length) % allItems.length);
                }}
                className="p-0.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Thông báo trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTickerIdx((prev) => (prev + 1) % allItems.length);
                }}
                className="p-0.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Thông báo tiếp"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-extrabold cursor-pointer transition ${
              allItems.length > 0 || unreadCount > 0
                ? "bg-red-600 hover:bg-red-700 text-white shadow-xs"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200"
            }`}
            title="Mở danh sách thông báo thời gian thực"
          >
            <Bell className={`w-3.5 h-3.5 ${allItems.length > 0 || unreadCount > 0 ? "fill-white text-white" : ""}`} />
            <span>{allItems.length}</span>
          </button>
        </div>
      </div>

      {/* Dropdown Popover: Full Real-time Notifications for current user */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 z-[9999] rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#0B4D5D] to-teal-800 px-4 py-3 text-white flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Thông báo khâu bộ phận thời gian thực — {user.name}
              </div>
              <div className="text-[11px] text-cyan-100/85 mt-0.5">
                Tự động cập nhật khi có phân công phụ trách hoặc chuyển khâu sản xuất
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void loadRealtimeFeed();
                  void refreshDbNotifications();
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                title="Làm mới ngay"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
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

          {/* Filter pills */}
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-slate-100 bg-slate-50 text-[11px]">
            {(
              [
                { id: "all" as const, label: `Tất cả (${allItems.length})` },
                { id: "san_xuat" as const, label: `Khâu SX (${allItems.filter((x) => x.category === "san_xuat").length})` },
                { id: "det_nhuom" as const, label: `Sợi – Dệt – Nhuộm (${allItems.filter((x) => x.category === "det_nhuom").length})` },
                { id: "thong_bao" as const, label: `Phân công / Tag (${allItems.filter((x) => x.category === "thong_bao").length})` },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterCat(t.id)}
                className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                  filterCat === t.id
                    ? "bg-teal-700 text-white shadow-2xs"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {filteredItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Không có thông báo nào trong mục này.
              </div>
            ) : (
              filteredItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-teal-50/60 transition cursor-pointer ${
                    item.unread ? "bg-amber-50/60" : "bg-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-teal-700 text-white px-1.5 py-0.5 text-[10px] font-extrabold shrink-0">
                        {item.stageLabel}
                      </span>
                      <span className="font-extrabold text-xs text-slate-900 truncate">
                        {item.title}
                      </span>
                      {item.unread && (
                        <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
                      )}
                    </div>
                    {item.subtitle && (
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[10px] font-bold text-teal-800 shrink-0">
                    Mở khâu <ExternalLink className="w-3 h-3" />
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
