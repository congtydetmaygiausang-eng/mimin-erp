"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BrandShowcasePublic } from "@/components/company/BrandShowcasePublic";
import { COMPANY_INFO } from "@/lib/company-info";

function BrandPublicContent() {
  const searchParams = useSearchParams();
  const code = searchParams?.get("code") || "POLOMIMIN-CSPL-0318507560";

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src={COMPANY_INFO.logoUrl} alt="POLOMIMIN" className="h-9 w-9 rounded-xl object-cover bg-black border border-slate-200" />
            <div>
              <div className="text-xs font-black text-slate-900">{COMPANY_INFO.tenTiengViet}</div>
              <div className="text-[10px] font-bold text-[#0A4F3C]">POLOMIMIN® | MAN PJ® · MST {COMPANY_INFO.maSoThue}</div>
            </div>
          </div>
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-[#0A4F3C]">
            ✓ Chính hãng
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        <BrandShowcasePublic traceCode={code} />
      </main>

      <footer className="border-t border-slate-200 bg-white mt-10 py-5 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {COMPANY_INFO.tenTiengViet} · MST {COMPANY_INFO.maSoThue} · Sản xuất tại Việt Nam
      </footer>
    </div>
  );
}

export default function BrandPublicPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50 p-8 text-center text-xs text-slate-500">Đang tải hồ sơ thương hiệu...</div>}>
      <BrandPublicContent />
    </Suspense>
  );
}
