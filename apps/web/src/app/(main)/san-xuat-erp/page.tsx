"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Factory } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { TABS, type Tab } from "./data";
import { Dashboard } from "./components/Dashboard";
import { MasterData } from "./components/MasterData";
import { FlowSimple } from "./components/FlowSimple";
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
  congno: {
    eyebrow: "MIMIN ERP · ĐỐI SOÁT GIA CÔNG VẢI",
    title: "Công Nợ Gia Công Vải",
    subtitle: "Theo dõi phát sinh, thanh toán và số dư còn nợ cho từng xưởng dệt và xưởng nhuộm.",
  },
  baocao: {
    eyebrow: "MIMIN ERP · GIÁM SÁT TIẾN ĐỘ & CHẤT LƯỢNG",
    title: "Báo Cáo Sản Lượng & Lỗi",
    subtitle: "Cảnh báo lệnh trễ tiến độ kế hoạch và thống kê tỷ lệ hao hụt giữa sợi đầu vào với vải thành phẩm.",
  },
  master: {
    eyebrow: "MIMIN ERP · ĐỐI TÁC CUNG ỨNG VẢI",
    title: "Danh Bạ NCC & Xưởng",
    subtitle: "Quản lý danh sách nhà cung cấp sợi, xưởng dệt mộc và xưởng nhuộm đồng bộ trực tiếp từ hệ thống NCC.",
  },
};

function SanXuatERPContent() {
  const { user } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();

  const tabParam = searchParams.get("tab") as Tab | null;
  const stepParam = searchParams.get("step");
  const isSupplierUser = user?.role === "supplier";
  const validTabs: Tab[] = ["dashboard", "master", "flow", "congno", "baocao"];
  const validSteps = ["soi", "detmoc", "nhuom", "khotp"] as const;
  type StepKey = (typeof validSteps)[number];
  const resolvedStep: StepKey =
    stepParam && (validSteps as readonly string[]).includes(stepParam)
      ? (stepParam as StepKey)
      : isSupplierUser
        ? "detmoc"
        : "soi";
  const initialTab: Tab =
    tabParam && validTabs.includes(tabParam)
      ? tabParam
      : isSupplierUser
        ? "flow"
        : "dashboard";

  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    if (tabParam && validTabs.includes(tabParam)) {
      setTab(tabParam);
    } else if (isSupplierUser) {
      setTab("flow");
    }
  }, [tabParam, isSupplierUser]);

  const handleSelectTab = (selectedTab: Tab) => {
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
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold text-teal-50 backdrop-blur-sm">
                Chuỗi Vải · Real-time Sync
              </span>
            </div>
          </div>

          {/* THANH TAB KÍNH MỜ TRONG HEADER — GIỐNG TAB VẢI THÀNH PHẨM */}
          <div className="flex overflow-x-auto no-scrollbar tab-scroll-mobile gap-1.5 bg-black/20 backdrop-blur-md rounded-2xl p-1.5 mt-5 border border-white/15">
            {TABS.map((t) => {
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
          </div>
        </div>

        {/* Active Screen Content */}
        <div>
          {tab === "dashboard" && <Dashboard />}
          {tab === "master" && <MasterData />}
          {tab === "flow" && <FlowSimple user={user} initialStep={resolvedStep} />}
          {tab === "congno" && <CongNoView />}
          {tab === "baocao" && <BaoCaoView />}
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
