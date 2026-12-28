"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, FileText, Printer, RotateCcw, ShieldCheck } from "lucide-react";
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_ENTITY,
  LEGAL_VERSION,
  PRIVACY_POLICY_SECTIONS,
  loadStoredLegalConsent,
  revokeStoredLegalConsent,
  type StoredLegalConsent,
} from "@/lib/legal/legal-content";

export default function ChinhSachBaoMatPage() {
  const [consent, setConsent] = useState<StoredLegalConsent | null>(null);

  useEffect(() => {
    setConsent(loadStoredLegalConsent());
  }, []);

  const handleRevoke = async () => {
    const current = loadStoredLegalConsent();
    revokeStoredLegalConsent();
    setConsent(null);
    if (current) {
      try {
        await fetch("/api/legal/consent/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "revoke",
            guestId: current.guestId,
            userId: current.userId,
            userEmail: current.userEmail,
            legalVersion: current.version,
          }),
        });
      } catch {
        /* ignore */
      }
    }
    toast.success("Đã rút lại sự đồng ý. Lần truy cập ứng dụng tiếp theo hệ thống sẽ hỏi xác nhận lại.");
  };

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
              href="/dieu-khoan-su-dung/"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#0A4F3C]" /> Điều khoản sử dụng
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
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" /> Nghị định 13/2023/NĐ-CP &amp; Luật Bảo vệ dữ liệu cá nhân · Phiên bản {LEGAL_VERSION}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            CHÍNH SÁCH BẢO VỆ DỮ LIỆU CÁ NHÂN
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
            Hiệu lực từ {LEGAL_EFFECTIVE_DATE} · {LEGAL_ENTITY.companyName} (MST: {LEGAL_ENTITY.mst})
          </p>
        </div>

        {/* Content */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-7">
          {PRIVACY_POLICY_SECTIONS.map((sec) => (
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

          {/* Consent Status & Revoke Control */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5 space-y-3 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-black text-[#0A4F3C]">
                  Quản lý trạng thái đồng ý trên thiết bị này
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {consent
                    ? `Đã xác nhận đồng ý phiên bản ${consent.version} lúc ${new Date(consent.acceptedAt).toLocaleString("vi-VN")}`
                    : "Thiết bị này hiện chưa ghi nhận đồng ý hoặc đã rút lại sự đồng ý."}
                </div>
              </div>
              {consent && (
                <button
                  type="button"
                  onClick={() => void handleRevoke()}
                  className="rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rút lại sự đồng ý
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
