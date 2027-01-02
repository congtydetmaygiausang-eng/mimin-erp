"use client";

import { useCallback, useEffect, useState } from "react";
import type { AppUser } from "@/components/session-provider";
import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { canView, isAccessorySupplierRole } from "@/lib/permissions";
import { getModuleForPath } from "@/lib/route-permissions";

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

function canUserAccessRoute(user: AppUser, route: string): boolean {
  const mod = getModuleForPath(route);
  if (!mod) return true;
  return canView(user.role, mod, user);
}

/**
 * Nguồn dữ liệu LIVE khâu sản xuất (lenh_cat + lenh_det_nhuom) dùng chung cho
 * dải ticker Header và chuông thông báo chính NotificationBell.
 */
export function useLiveStageFeed(user: AppUser | null) {
  const [liveItems, setLiveItems] = useState<LiveTickerItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRealtimeFeed = useCallback(async () => {
    if (!user || !isSupabaseEnabled || !supabase) {
      setLiveItems([]);
      return;
    }
    setLoading(true);
    try {
      const [lcRes, dnRes, nccPoRes] = await Promise.all([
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
        isAccessorySupplierRole(user.role)
          ? supabase
              .from("phieu_dat_ncc_san_xuat")
              .select("id,ma_phieu,ngay_dat,ngay_giao,ma_ncc,supplier_organization_id,trang_thai,noi_dung,updated_at,created_at")
              .order("updated_at", { ascending: false })
              .limit(25)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      ]);

      const next: LiveTickerItem[] = [];

      for (const row of (lcRes.data || []) as Record<string, unknown>[]) {
        const st = norm(row.trang_thai || row.trangThai);
        if (st.includes("hoan_tat") || st.includes("hoan_thanh") || st.includes("huy")) continue;
        if (!doesRowMatchUser(row, user)) continue;
        const stage = resolveStageMeta(row.trang_thai || row.trangThai || row.khau_hien_tai);
        if (!canUserAccessRoute(user, stage.route)) continue;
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

      for (const row of (dnRes.data || []) as Record<string, unknown>[]) {
        const idStr = String(row.id || "");
        if (idStr.startsWith("MOCLOT-")) continue;
        const st = String(row.trang_thai || "");
        if (st === "Hoan_thanh") continue;
        if (!doesRowMatchUser(row, user)) continue;
        if (!canUserAccessRoute(user, "/san-xuat-erp")) continue;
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
          link: "/san-xuat-erp",
          timeIso: String(row.ngay_xuat_moc || row.ngay_tao || new Date().toISOString()),
        });
      }

      if (isAccessorySupplierRole(user.role)) {
        const myNccCode = String(user.maNV || user.id || "").trim().toUpperCase();
        for (const row of (nccPoRes.data || []) as Record<string, unknown>[]) {
          const st = String(row.trang_thai || "");
          if (st !== "Đã gửi NCC") continue;
          const rowNcc = String(row.ma_ncc || "").trim().toUpperCase();
          if (myNccCode && rowNcc && rowNcc !== myNccCode) continue;
          const maPhieu = String(row.ma_phieu || row.id || "");
          const noiDung = (row.noi_dung && typeof row.noi_dung === "object" ? row.noi_dung : {}) as Record<string, unknown>;
          const tenVt = String(noiDung.tenVatTu || "Đơn Bo / Phụ liệu mới");
          const qty = Number(noiDung.soLuong) || 0;
          next.push({
            id: `ncc-po-${maPhieu}`,
            category: "thong_bao",
            stageLabel: "Đơn mới NCC",
            stageColor: "bg-amber-400 text-slate-950 border-amber-500",
            title: `${maPhieu} · ${tenVt}`,
            subtitle: `SL: ${qty.toLocaleString("vi-VN")} · Hạn: ${String(row.ngay_giao || "---")}`,
            link: `/phieu-dat-ncc-phu-lieu/?tab=list&highlight=${encodeURIComponent(maPhieu)}`,
            timeIso: String(row.updated_at || row.created_at || new Date().toISOString()),
            unread: true,
          });
        }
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
    const timer = setInterval(() => void loadRealtimeFeed(), 25_000);
    return () => clearInterval(timer);
  }, [loadRealtimeFeed]);

  useEffect(() => {
    if (!user || !isSupabaseEnabled || !supabase) return;
    const channelName = `live-stage-feed-${user.id}-${Math.random().toString(36).slice(2, 8)}`;
    const ch = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "lenh_cat" }, () => {
        void loadRealtimeFeed();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lenh_det_nhuom" }, () => {
        void loadRealtimeFeed();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "phieu_dat_ncc_san_xuat" }, () => {
        void loadRealtimeFeed();
      })
      .subscribe();
    return () => {
      void supabase?.removeChannel(ch);
    };
  }, [user, loadRealtimeFeed]);

  return {
    liveItems,
    loading,
    refreshLiveFeed: loadRealtimeFeed,
  };
}
