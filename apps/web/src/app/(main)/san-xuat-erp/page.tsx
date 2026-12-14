"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Factory, Bell, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase as sb } from "@/lib/supabase/client";
import { useSession } from "@/components/session-provider";
import { TABS, type Tab } from "./data";
import { Dashboard } from "./components/Dashboard";
import { MasterData } from "./components/MasterData";
import {
  FlowSimple,
  NhapMocNccPanel,
  SOI_SUB_TABS,
  DET_SUB_TABS,
  NHUOM_SUB_TABS,
  KHOTP_SUB_TABS,
  useFlowTabCounts,
  getSubTabSeenCount,
  markSubTabSeen,
  type SoiSubTab,
  type DetSubTab,
  type NhuomSubTab,
  type KhoTpSubTab,
} from "./components/FlowSimple";
import { KeHoachSoiDetNhuomPanel } from "./components/KeHoachSoiDetNhuomPanel";
import { CongNoView, BaoCaoView } from "./components/Views";

const TAB_META: Record<Tab, { eyebrow: string; title: string; subtitle: string }> = {
  dashboard: {
    eyebrow: "MIMIN ERP · SẢN XUẤT SỢI · DỆT · NHUỘM",
    title: "Tổng Quan Điều Hành Sợi · Dệt · Nhuộm",
    subtitle: "Theo dõi nhanh tồn kho sợi, lệnh đang dệt mộc, mẻ nhuộm và tồn kho vải thành phẩm theo thời gian thực.",
  },
  flow: {
    eyebrow: "MIMIN ERP · CHUỖI CUNG ỨNG VẢI",
    title: "Quy Trình Sợi - Dệt - Nhuộm",
    subtitle: "Vận hành khép kín 4 khâu: Nhập kho sợi → Lệnh dệt mộc → Mẻ nhuộm hoàn tất → Nhập kho vải thành phẩm.",
  },
  soidet: {
    eyebrow: "MIMIN ERP · KHÂU 1 & KHÂU 2",
    title: "Sợi / Dệt Mộc",
    subtitle: "Quản lý nhập & tồn kho sợi, tạo lệnh dệt, xuất mộc, danh sách lỗi dệt và công nợ gia công dệt.",
  },
  nhuomkho: {
    eyebrow: "MIMIN ERP · KHÂU 3 & KHÂU 4",
    title: "Nhuộm Vải / Kho Vải TP",
    subtitle: "Quản lý danh mục mã màu vải, nhận mộc nhuộm, xuất phiếu giao hàng, kiểm tra vải TP, xử lý lỗi và công nợ nhuộm.",
  },
  kehoach: {
    eyebrow: "MIMIN ERP · ĐỐI SOÁT TỪ KẾ HOẠCH SẢN XUẤT",
    title: "Kế Hoạch Sợi - Dệt - Nhuộm",
    subtitle: "Tự động cập nhật nhu cầu vải theo màu từ Kế hoạch sản xuất, đối soát tồn kho vải, sợi và các lệnh đang chạy.",
  },
  congno: {
    eyebrow: "MIMIN ERP · CÔNG NỢ TỔNG HỢP 3 KHÂU",
    title: "Công Nợ Tổng (Sợi · Dệt · Nhuộm)",
    subtitle: "Tổng hợp công nợ nhập sợi, gia công dệt mộc và gia công nhuộm vải theo từng nhà cung cấp & xưởng.",
  },
  baocao: {
    eyebrow: "MIMIN ERP · GIÁM SÁT TIẾN ĐỘ & CHẤT LƯỢNG",
    title: "Theo Dõi Tiến Độ Sản Xuất",
    subtitle: "Theo dõi tiến độ từng lệnh sợi - dệt - nhuộm, cảnh báo trễ kế hoạch và thống kê tỷ lệ hao hụt thành phẩm.",
  },
  master: {
    eyebrow: "MIMIN ERP · ĐỐI TÁC CUNG ỨNG VẢI",
    title: "Danh Bạ NCC & Xưởng",
    subtitle: "Quản lý danh sách nhà cung cấp sợi, xưởng dệt mộc và xưởng nhuộm đồng bộ trực tiếp từ hệ thống NCC.",
  },
  nhapmocncc: {
    eyebrow: "MIMIN ERP · NHẬP MỘC TRỰC TIẾP TỪ NCC",
    title: "Nhập Mộc Nhà Cung Cấp",
    subtitle: "Nhập vải mộc mua trực tiếp từ nhà cung cấp (không qua khâu dệt) và chuyển thẳng sang danh sách Đã nhận mộc để nhuộm.",
  },
};

function SanXuatERPContent() {
  const { user } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isRestrictedSoiDetNhuom = user?.role === "admin_restricted";
  const isHaiDuongAccount = Boolean(
    user && (
      String(user.email || "").toLowerCase().includes("haiduong") ||
      String((user as any).maNV || (user as any).ma_nv || "").toUpperCase() === "NCC-003" ||
      String(user.name || "").toLowerCase().includes("hải dương") ||
      String(user.name || "").toLowerCase().includes("hai duong")
    )
  );
  const isThaiThanhAccount = Boolean(
    user && (
      String(user.email || "").toLowerCase().includes("thaithanh") ||
      String((user as any).maNV || (user as any).ma_nv || "").toUpperCase() === "NCC-004" ||
      String(user.name || "").toLowerCase().includes("thái thành") ||
      String(user.name || "").toLowerCase().includes("thai thanh")
    )
  );
  const hiddenTabsForRestricted: Tab[] = isHaiDuongAccount
    ? ["dashboard", "nhuomkho", "kehoach", "congno", "baocao", "master", "nhapmocncc"]
    : isThaiThanhAccount
      ? ["dashboard", "soidet", "kehoach", "congno", "baocao", "master"]
      : ["congno", "master"];
  const visibleTabs = isHaiDuongAccount
    ? TABS.filter((t) => t.key === "soidet")
    : isThaiThanhAccount
      ? TABS.filter((t) => t.key === "nhuomkho" || t.key === "nhapmocncc")
      : isRestrictedSoiDetNhuom
        ? TABS.filter((t) => !hiddenTabsForRestricted.includes(t.key))
        : TABS;

  const tabParam = searchParams.get("tab") as Tab | null;
  const validTabs: Tab[] = isHaiDuongAccount
    ? ["soidet", "flow"]
    : isThaiThanhAccount
      ? ["nhuomkho", "nhapmocncc"]
      : [...visibleTabs.map((t) => t.key), "flow"];
  const stepParam = searchParams.get("step");
  const validSteps = ["soi", "detmoc", "nhuom", "khotp"] as const;
  type StepKey = (typeof validSteps)[number];
  const resolvedStep: StepKey | undefined =
    stepParam && (validSteps as readonly string[]).includes(stepParam)
      ? (stepParam as StepKey)
      : undefined;
  const initialTab: Tab = isHaiDuongAccount
    ? "soidet"
    : isThaiThanhAccount
      ? (tabParam === "nhapmocncc" ? "nhapmocncc" : "nhuomkho")
      : tabParam && validTabs.includes(tabParam)
        ? (tabParam === "flow" ? "soidet" : tabParam)
        : isRestrictedSoiDetNhuom
          ? "soidet"
          : "dashboard";

  const [tab, setTab] = useState<Tab>(initialTab);
  const [soiDetStep, setSoiDetStep] = useState<"soi" | "detmoc">(resolvedStep === "detmoc" ? "detmoc" : "soi");
  const [nhuomKhoStep, setNhuomKhoStep] = useState<"nhuom" | "khotp">(resolvedStep === "khotp" ? "khotp" : "nhuom");
  const [soiSub, setSoiSub] = useState<SoiSubTab>("danhap");
  const [detSub, setDetSub] = useState<DetSubTab>("kehoach");
  const [nhuomSub, setNhuomSub] = useState<NhuomSubTab>("danhmucmau");
  const [khotpSub, setKhotpSub] = useState<KhoTpSubTab>("ton");
  const flowCounts = useFlowTabCounts(user);
  const [headerSeenTick, setHeaderSeenTick] = useState(0);
  const [resettingAll, setResettingAll] = useState(false);

  const handleResetAllOrders = async () => {
    if (user?.role !== "admin") return;
    if (
      !window.confirm(
        "⚠️ XÓA TOÀN BỘ DỮ LIỆU LỆNH SỢI · DỆT · NHUỘM?\n\nThao tác này sẽ xóa sạch: Lệnh dệt nhuộm, Màu nhuộm theo lệnh, Công nợ gia công, Kế hoạch sợi, Kho sợi & Lịch sử giao dịch sợi.\n(Danh mục 33 mã màu vải & Danh bạ NCC vẫn được giữ nguyên)\n\nAnh chắc chắn muốn đưa về bảng trống?"
      )
    ) {
      return;
    }
    setResettingAll(true);
    const tid = toast.loading("Đang xóa toàn bộ dữ liệu lệnh để làm sạch bảng...");
    try {
      if (sb) {
        await sb.from("cong_no_gia_cong_vai").delete().neq("id", "___NONE___");
        await sb.from("lenh_nhuom_mau").delete().neq("id", "___NONE___");
        await sb.from("lenh_det_nhuom").delete().neq("id", "___NONE___");
        await sb.from("ke_hoach_soi").delete().neq("id", "___NONE___");
        await sb.from("giao_dich_kho").delete().ilike("loai_kho", "%soi%");
        await sb.from("kho").delete().ilike("loai", "%soi%");
      }
      if (typeof window !== "undefined") {
        const staticKeys = [
          "mimin_nhuom_da_xong_ids",
          "mimin_kiem_tra_moc_map",
          "mimin_kiem_tra_vai_tp_map",
          "mimin_da_nhap_kho_vai_ids",
          "mimin_xac_nhan_giao_hang_ids",
          "mimin_cong_no_paid_map",
          "mimin_loi_roll_details",
          "mimin_moc_ncc_drafts",
        ];
        for (const k of staticKeys) localStorage.removeItem(k);
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (
            key &&
            (key.startsWith("mimin_subtab_seen_") || key.startsWith("mimin_nhuom_phieu_img_"))
          ) {
            localStorage.removeItem(key);
          }
        }
        window.dispatchEvent(new Event("mimin:loi-updated"));
        window.dispatchEvent(new Event("mimin:flow-updated"));
      }
      toast.success("✅ Đã xóa sạch toàn bộ lệnh — bảng đã trở về trống!", { id: tid });
      setTimeout(() => window.location.reload(), 600);
    } catch (e: any) {
      toast.error(`Lỗi làm sạch dữ liệu: ${e?.message || "Không xác định"}`, { id: tid });
    } finally {
      setResettingAll(false);
    }
  };

  useEffect(() => {
    if (isHaiDuongAccount) {
      if (tab !== "soidet") setTab("soidet");
      if (tabParam && tabParam !== "soidet") {
        router.replace("/san-xuat-erp?tab=soidet");
      }
      return;
    }
    if (isThaiThanhAccount) {
      const target: Tab = tabParam === "nhapmocncc" ? "nhapmocncc" : "nhuomkho";
      if (tab !== target) setTab(target);
      if (tabParam && tabParam !== "nhuomkho" && tabParam !== "nhapmocncc") {
        router.replace("/san-xuat-erp?tab=nhuomkho");
      }
      return;
    }
    if (tabParam && validTabs.includes(tabParam)) {
      setTab(tabParam === "flow" ? "soidet" : tabParam);
    } else if (isRestrictedSoiDetNhuom && hiddenTabsForRestricted.includes(tab)) {
      setTab("soidet");
      router.replace("/san-xuat-erp?tab=soidet");
    }
  }, [tabParam, isRestrictedSoiDetNhuom, isHaiDuongAccount, isThaiThanhAccount]);

  const handleSelectTab = (selectedTab: Tab) => {
    if (isHaiDuongAccount && selectedTab !== "soidet") return;
    if (isThaiThanhAccount && selectedTab !== "nhuomkho" && selectedTab !== "nhapmocncc") return;
    if (isRestrictedSoiDetNhuom && hiddenTabsForRestricted.includes(selectedTab)) return;
    setTab(selectedTab);
    router.replace(`/san-xuat-erp?tab=${selectedTab}`);
  };

  const activeMeta = TAB_META[tab] || TAB_META.dashboard;

  return (
    <div className="space-y-5 animate-fade-in w-full max-w-full pb-10 text-slate-800">
      <div className="w-full max-w-[1800px] mx-auto px-2 sm:px-4 md:px-6 space-y-5">
        {/* ============ HEADER TỔNG QUAN SỢI · DỆT · NHUỘM (ĐỒNG BỘ VẢI THÀNH PHẨM) ============ */}
        <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 rounded-3xl p-4 sm:p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wider text-teal-200/90 mb-1 flex items-center gap-1.5">
                <Factory className="w-3.5 h-3.5 shrink-0" />
                <span>{activeMeta.eyebrow}</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2.5 drop-shadow-sm tracking-tight">
                <Factory className="w-7 h-7 text-teal-200 shrink-0" />
                <span>{activeMeta.title}</span>
              </h1>
              <p className="text-xs sm:text-sm text-teal-100/90 mt-1 max-w-3xl font-medium leading-relaxed">
                {activeMeta.subtitle}
              </p>
            </div>
            <div className="hidden sm:flex flex-col items-end gap-1.5 shrink-0">
              <span className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold text-teal-50 backdrop-blur-sm">
                Chuỗi Vải · Real-time Sync
              </span>
              {user?.role === "admin" && !isHaiDuongAccount && !isThaiThanhAccount && (
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => void handleResetAllOrders()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/85 hover:bg-rose-600 border border-rose-300/40 text-[11px] font-bold text-white shadow-sm backdrop-blur-sm transition cursor-pointer disabled:opacity-50"
                  title="Xóa sạch toàn bộ lệnh test để bắt đầu nhập liệu mới (giữ nguyên danh mục màu vải & NCC)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{resettingAll ? "Đang xóa..." : "Làm sạch dữ liệu lệnh"}</span>
                </button>
              )}
              {isHaiDuongAccount && (
                <span className="px-3 py-1 rounded-xl bg-amber-400/25 border border-amber-200/40 text-[11px] font-bold text-amber-50 backdrop-blur-sm">
                  🔒 Chỉ xem dữ liệu: Dệt May Hải Dương (NCC-003)
                </span>
              )}
              {isThaiThanhAccount && (
                <span className="px-3 py-1 rounded-xl bg-amber-400/25 border border-amber-200/40 text-[11px] font-bold text-amber-50 backdrop-blur-sm">
                  🔒 Chỉ xem: Tân Thái Thành (NCC-004)
                </span>
              )}
            </div>
          </div>

          {/* THANH TAB KÍNH MỜ TRONG HEADER — GIỐNG TAB VẢI THÀNH PHẨM */}
          <div className="flex overflow-x-auto no-scrollbar tab-scroll-mobile items-center gap-1.5 bg-black/20 backdrop-blur-md rounded-2xl p-1.5 mt-5 border border-white/15">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const isActive = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => handleSelectTab(t.key)}
                  className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm rounded-xl flex items-center gap-2 font-bold transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-white text-teal-800 shadow-md"
                      : "text-white/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}

            {isHaiDuongAccount && (tab === "soidet" || tab === "flow") && (
              <>
                <span className="h-6 w-px bg-white/25 mx-1 shrink-0" />
                {soiDetStep === "soi"
                  ? SOI_SUB_TABS.map((s) => {
                      const count = flowCounts.soi[s.k] ?? 0;
                      const seen = getSubTabSeenCount("soi", s.k, user?.email);
                      const hasUnread = count > 0 && count > seen && soiSub !== s.k;
                      const isAct = soiSub === s.k;
                      return (
                        <button
                          key={s.k}
                          type="button"
                          data-v={headerSeenTick}
                          onClick={() => {
                            markSubTabSeen("soi", s.k, count, user?.email);
                            setHeaderSeenTick((v) => v + 1);
                            setSoiSub(s.k);
                          }}
                          className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm rounded-xl flex items-center gap-1.5 font-bold transition-all whitespace-nowrap cursor-pointer ${
                            isAct
                              ? "bg-white text-teal-800 shadow-md"
                              : "text-white/85 hover:text-white hover:bg-white/10"
                          }`}
                        >
                          <span>{s.l}</span>
                          {count > 0 && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                                hasUnread
                                  ? "bg-rose-500 text-white shadow-sm animate-pulse"
                                  : isAct
                                    ? "bg-teal-100 text-teal-800"
                                    : "bg-white/20 text-white"
                              }`}
                            >
                              <Bell className={`w-2.5 h-2.5 ${hasUnread ? "animate-bounce" : ""}`} />
                              <span>{count}</span>
                            </span>
                          )}
                        </button>
                      );
                    })
                  : DET_SUB_TABS.map((s) => {
                      const count = flowCounts.detmoc[s.k] ?? 0;
                      const seen = getSubTabSeenCount("detmoc", s.k, user?.email);
                      const hasUnread = count > 0 && count > seen && detSub !== s.k;
                      const isAct = detSub === s.k;
                      return (
                        <button
                          key={s.k}
                          type="button"
                          data-v={headerSeenTick}
                          onClick={() => {
                            markSubTabSeen("detmoc", s.k, count, user?.email);
                            setHeaderSeenTick((v) => v + 1);
                            setDetSub(s.k);
                          }}
                          className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm rounded-xl flex items-center gap-1.5 font-bold transition-all whitespace-nowrap cursor-pointer ${
                            isAct
                              ? "bg-white text-teal-800 shadow-md"
                              : "text-white/85 hover:text-white hover:bg-white/10"
                          }`}
                        >
                          <span>{s.l}</span>
                          {count > 0 && (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                                hasUnread
                                  ? "bg-rose-500 text-white shadow-sm animate-pulse"
                                  : isAct
                                    ? "bg-teal-100 text-teal-800"
                                    : "bg-white/20 text-white"
                              }`}
                            >
                              <Bell className={`w-2.5 h-2.5 ${hasUnread ? "animate-bounce" : ""}`} />
                              <span>{count}</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
              </>
            )}
          </div>
        </div>

        {/* HÀNG 2 Ở TRÊN (ngay dưới Header xanh): Sub-tabs của khâu đang mở */}
        {!isHaiDuongAccount && (tab === "soidet" || tab === "flow" || tab === "nhuomkho") && (() => {
          const isNhuomKho = tab === "nhuomkho";
          const scopeKey = isNhuomKho ? nhuomKhoStep : (soiDetStep === "soi" ? "soi" : "detmoc");
          const items: Array<{ k: string; l: string; count: number }> = isNhuomKho
            ? (nhuomKhoStep === "nhuom"
                ? NHUOM_SUB_TABS.map((s) => ({
                    k: s.k,
                    l: s.l,
                    count: s.k === "danhmucmau" ? 0 : (flowCounts.nhuom[s.k as keyof typeof flowCounts.nhuom] ?? 0),
                  }))
                : KHOTP_SUB_TABS.map((s) => ({
                    k: s.k,
                    l: s.l,
                    count: flowCounts.khotp[s.k] ?? 0,
                  })))
            : (soiDetStep === "soi"
                ? SOI_SUB_TABS.map((s) => ({ k: s.k, l: s.l, count: flowCounts.soi[s.k] ?? 0 }))
                : DET_SUB_TABS.map((s) => ({ k: s.k, l: s.l, count: flowCounts.detmoc[s.k] ?? 0 })));
          const activeSub = isNhuomKho
            ? (nhuomKhoStep === "nhuom" ? nhuomSub : khotpSub)
            : (soiDetStep === "soi" ? soiSub : detSub);
          const onPick = (k: string, count: number) => {
            markSubTabSeen(scopeKey, k, count, user?.email);
            setHeaderSeenTick((v) => v + 1);
            if (isNhuomKho) {
              if (nhuomKhoStep === "nhuom") setNhuomSub(k as NhuomSubTab);
              else setKhotpSub(k as KhoTpSubTab);
            } else {
              if (soiDetStep === "soi") setSoiSub(k as SoiSubTab);
              else setDetSub(k as DetSubTab);
            }
          };

          return (
            <div
              data-v={headerSeenTick}
              className="flex flex-wrap sm:flex-nowrap overflow-x-auto no-scrollbar gap-1.5 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-sm"
            >
              {items.map((item) => {
                const seen = getSubTabSeenCount(scopeKey, item.k, user?.email);
                const hasUnread = item.count > 0 && item.count > seen && activeSub !== item.k;
                const isAct = activeSub === item.k;
                return (
                  <button
                    key={item.k}
                    type="button"
                    onClick={() => onPick(item.k, item.count)}
                    className={`flex-1 shrink-0 rounded-xl py-2 px-3 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      isAct
                        ? "bg-teal-700 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span>{item.l}</span>
                    {item.count > 0 && (
                      <span
                        title={hasUnread ? `Có ${item.count - seen} lệnh mới — bấm để xem` : `${item.count} mục`}
                        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
                          hasUnread
                            ? "bg-rose-500 text-white shadow-sm ring-2 ring-rose-200 animate-pulse"
                            : isAct
                              ? "bg-white/20 text-white"
                              : "bg-slate-200/90 text-slate-700"
                        }`}
                      >
                        <Bell className={`w-2.5 h-2.5 ${hasUnread ? "animate-bounce" : ""}`} />
                        <span>{item.count}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* Active Screen Content */}
        <div>
          {tab === "dashboard" && <Dashboard />}
          {tab === "master" && !isRestrictedSoiDetNhuom && <MasterData />}
          {tab === "soidet" && (
            <FlowSimple
              user={user}
              group="soidet"
              initialStep={resolvedStep}
              activeStep={soiDetStep}
              onStepChange={(s) => (s === "soi" || s === "detmoc") && setSoiDetStep(s)}
              soiSub={soiSub}
              onSoiSubChange={setSoiSub}
              detSub={detSub}
              onDetSubChange={setDetSub}
              hideInnerSubTabs
            />
          )}
          {tab === "nhuomkho" && (
            <FlowSimple
              user={user}
              group="nhuomkho"
              initialStep={resolvedStep}
              activeStep={nhuomKhoStep}
              onStepChange={(s) => (s === "nhuom" || s === "khotp") && setNhuomKhoStep(s)}
              nhuomSub={nhuomSub}
              onNhuomSubChange={setNhuomSub}
              khotpSub={khotpSub}
              onKhotpSubChange={setKhotpSub}
              hideInnerSubTabs={!isHaiDuongAccount}
            />
          )}
          {tab === "flow" && (
            <FlowSimple
              user={user}
              group="soidet"
              initialStep={resolvedStep}
              activeStep={soiDetStep}
              onStepChange={(s) => (s === "soi" || s === "detmoc") && setSoiDetStep(s)}
              soiSub={soiSub}
              onSoiSubChange={setSoiSub}
              detSub={detSub}
              onDetSubChange={setDetSub}
              hideInnerSubTabs
            />
          )}
          {tab === "kehoach" && <KeHoachSoiDetNhuomPanel onGoToFlow={() => handleSelectTab("soidet")} />}
          {tab === "congno" && !isRestrictedSoiDetNhuom && <CongNoView />}
          {tab === "baocao" && <BaoCaoView />}
          {tab === "nhapmocncc" && !isHaiDuongAccount && (
            <NhapMocNccPanel user={user} onSuccess={() => handleSelectTab("nhuomkho")} />
          )}
        </div>
      </div>
    </div>
  );
}

export default function SanXuatERPPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Đang tải phân hệ Sợi - Dệt - Nhuộm...</div>}>
      <SanXuatERPContent />
    </Suspense>
  );
}
