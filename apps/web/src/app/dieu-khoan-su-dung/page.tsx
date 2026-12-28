"use client";

import Link from "next/link";
import { ArrowLeft, FileText, Printer, ShieldCheck } from "lucide-react";
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_ENTITY,
  LEGAL_VERSION,
  TERMS_OF_USE_SECTIONS,
} from "@/lib/legal/legal-content";

export default function DieuKhoanSuDungPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A4F3C] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại ứng dụng
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/chinh-sach-bao-mat/"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#0A4F3C]" /> Chính sách bảo mật
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer print:hidden"
            >
              <Printer className="w-3.5 h-3.5" /> In văn bản
            </button>
          </div>
        </div>

        {/* Header */}
        <div className="rounded-3xl bg-gradient-to-r from-[#062E22] via-[#0A4F3C] to-[#083D30] text-white p-6 sm:p-8 shadow-lg space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-amber-300">
            <FileText className="w-3.5 h-3.5" /> Phiên bản {LEGAL_VERSION} · Hiệu lực từ {LEGAL_EFFECTIVE_DATE}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            ĐIỀU KHOẢN SỬ DỤNG ỨNG DỤNG
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
            {LEGAL_ENTITY.companyName} · MST: {LEGAL_ENTITY.mst} · Thương hiệu bảo hộ:{" "}
            {LEGAL_ENTITY.brands}
          </p>
        </div>

        {/* Content */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-7">
          {TERMS_OF_USE_SECTIONS.map((sec) => (
            <section key={sec.id} id={sec.id} className="space-y-2.5">
              <h2 className="text-base sm:text-lg font-black text-[#0A4F3C]">{sec.title}</h2>
              {sec.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-slate-700 leading-relaxed">
                  {p}
                </p>
              ))}
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
                  {sec.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <div className="pt-5 border-t border-slate-200 text-xs text-slate-500 space-y-1">
            <div className="font-bold text-slate-800">{LEGAL_ENTITY.companyName}</div>
            <div>Trụ sở: {LEGAL_ENTITY.address}</div>
            <div>
              Hotline / Zalo: <strong>{LEGAL_ENTITY.hotline}</strong> · Email:{" "}
              <strong>{LEGAL_ENTITY.email}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
