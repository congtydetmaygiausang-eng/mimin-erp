"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, FileText, Lock, Phone, ExternalLink, CheckCircle2, AlertTriangle } from "lucide-react";
import { useSession } from "@/components/session-provider";
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_ENTITY,
  LEGAL_VERSION,
  getOrCreateLegalGuestId,
  loadStoredLegalConsent,
  saveStoredLegalConsent,
  type StoredLegalConsent,
} from "@/lib/legal/legal-content";

const EXEMPT_PATHS = ["/dieu-khoan-su-dung", "/chinh-sach-bao-mat"];

export function LegalConsentGate() {
  const pathname = usePathname() || "/";
  const { user } = useSession();

  const isExemptRoute = EXEMPT_PATHS.some((p) => pathname.startsWith(p));
  const isInternalUser = Boolean(user?.id || user?.email);
  const audience: "public" | "internal" = isInternalUser ? "internal" : "public";

  const [ready, setReady] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // 1 ô tích duy nhất (KHÔNG tích sẵn — tuân thủ NĐ 13/2023/NĐ-CP & Luật BVDLCN)
  const [acceptAll, setAcceptAll] = useState(false);

  const checkConsent = () => {
    const stored = loadStoredLegalConsent();
    const validBase =
      stored &&
      stored.version === LEGAL_VERSION &&
      stored.acceptedTerms &&
      stored.acceptedPrivacy;
    const validForAudience = validBase && (!isInternalUser || stored.acceptedNda);
    setNeedsConsent(!validForAudience);
    setReady(true);
  };

  useEffect(() => {
    checkConsent();
    const onUpdated = () => checkConsent();
    const onRevoked = () => {
      setAcceptAll(false);
      setDeclined(false);
      setNeedsConsent(true);
    };
    window.addEventListener("mimin-legal-consent-updated", onUpdated);
    window.addEventListener("mimin-legal-consent-revoked", onRevoked);
    return () => {
      window.removeEventListener("mimin-legal-consent-updated", onUpdated);
      window.removeEventListener("mimin-legal-consent-revoked", onRevoked);
    };
  }, [isInternalUser]);

  if (!ready || isExemptRoute || !needsConsent) return null;

  const canProceed = acceptAll;

  const handleConfirm = async () => {
    if (!canProceed || submitting) return;
    setSubmitting(true);
    try {
      const guestId = getOrCreateLegalGuestId();
      const record: StoredLegalConsent = {
        version: LEGAL_VERSION,
        audience,
        acceptedTerms: true,
        acceptedPrivacy: true,
        acceptedNda: isInternalUser,
        acceptedMarketing: true,
        acceptedAt: new Date().toISOString(),
        userId: user?.id,
        userEmail: user?.email,
        guestId,
      };
      saveStoredLegalConsent(record);
      setNeedsConsent(false);
      setDeclined(false);

      // Ghi bằng chứng đồng ý lên Supabase (best-effort, không làm chậm UX)
      void fetch("/api/legal/consent/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "accept",
          guestId,
          userId: user?.id,
          userEmail: user?.email,
          audience,
          legalVersion: LEGAL_VERSION,
          acceptedTerms: true,
          acceptedPrivacy: true,
          acceptedNda: isInternalUser,
          acceptedMarketing: true,
        }),
      }).catch(() => {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mimin-legal-consent-title"
      className="fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white text-slate-900 w-full max-w-xl rounded-3xl border border-emerald-200 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#062E22] via-[#0A4F3C] to-[#083D30] text-white px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-emerald-300/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                {LEGAL_ENTITY.companyName} · MST {LEGAL_ENTITY.mst}
              </div>
              <h2 id="mimin-legal-consent-title" className="text-base sm:text-lg font-black leading-snug">
                Điều khoản Sử dụng &amp; Bảo vệ Dữ liệu Cá nhân
              </h2>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-emerald-100/85">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-semibold">
              Phiên bản {LEGAL_VERSION} ({LEGAL_EFFECTIVE_DATE})
            </span>
            <span className="rounded-full bg-amber-400/20 text-amber-200 px-2.5 py-0.5 font-semibold">
              {isInternalUser ? "Tài khoản nội bộ ERP" : "Khách hàng / Đối tác"}
            </span>
          </div>
        </div>

        {/* Body */}
        {declined ? (
          <div className="p-6 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-slate-900">
                Chưa thể truy cập khi chưa xác nhận đồng ý
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Theo quy định của <strong>Nghị định 13/2023/NĐ-CP</strong> và{" "}
                <strong>Luật Bảo vệ dữ liệu cá nhân</strong>, chúng tôi cần sự đồng ý rõ ràng của anh/chị trước khi tiếp nhận thông tin và cung cấp tính năng trên ứng dụng.
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1">
              <div>Cần tư vấn trực tiếp không qua ứng dụng?</div>
              <a
                href={`tel:${LEGAL_ENTITY.hotlineRaw}`}
                className="inline-flex items-center gap-1.5 font-black text-[#0A4F3C] text-sm hover:underline"
              >
                <Phone className="w-4 h-4" /> Hotline / Zalo: {LEGAL_ENTITY.hotline}
              </a>
            </div>
            <button
              type="button"
              onClick={() => setDeclined(false)}
              className="w-full rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] text-white font-extrabold py-3 text-sm cursor-pointer transition"
            >
              Xem lại Điều khoản để đồng ý
            </button>
          </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Để đảm bảo minh bạch giao dịch và tuân thủ pháp luật Việt Nam (
              <strong>NĐ 13/2023/NĐ-CP</strong>, <strong>Luật Bảo vệ dữ liệu cá nhân</strong>,{" "}
              <strong>Luật Giao dịch điện tử 2023</strong> &amp; <strong>Luật Sở hữu trí tuệ</strong>), vui lòng đọc và chủ động tích chọn các mục bên dưới trước khi vào ứng dụng:
            </p>

            {/* Links to full legal documents */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link
                href="/dieu-khoan-su-dung/"
                target="_blank"
                className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-[#0A4F3C]/40 px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 transition"
              >
                <span className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0A4F3C] shrink-0" />
                  Đọc Điều khoản sử dụng
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </Link>
              <Link
                href="/chinh-sach-bao-mat/"
                target="_blank"
                className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-[#0A4F3C]/40 px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 transition"
              >
                <span className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#0A4F3C] shrink-0" />
                  Đọc Chính sách bảo mật
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </Link>
            </div>

            {/* Tóm tắt gọn các nội dung chính */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1.5 leading-relaxed">
              <div>• <strong>Điều khoản Sử dụng &amp; Kho Sỉ:</strong> quy cách 1 Ri = 8 cái, quyền sở hữu trí tuệ nhãn hiệu <strong>POLOMIMIN® / MAN PJ®</strong>.</div>
              <div>• <strong>Bảo vệ Dữ liệu Cá nhân:</strong> xử lý dữ liệu phục vụ giao dịch / vận hành theo <strong>NĐ 13/2023/NĐ-CP</strong> (có quyền rút lại bất kỳ lúc nào).</div>
              {isInternalUser && (
                <div>• <strong>Bảo mật nội bộ ERP:</strong> cam kết bảo mật giá vốn, định mức, khách hàng, công nợ, lệnh sản xuất và không chia sẻ tài khoản.</div>
              )}
            </div>

            {/* 1 ô tích duy nhất cho tất cả — KHÔNG tích sẵn */}
            <label className="flex items-start gap-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-3.5 cursor-pointer hover:border-[#0A4F3C] transition">
              <input
                type="checkbox"
                checked={acceptAll}
                onChange={(e) => setAcceptAll(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#0A4F3C] rounded cursor-pointer shrink-0"
              />
              <span className="text-xs sm:text-[13px] font-semibold text-slate-800 leading-relaxed">
                Tôi đã đọc, hiểu và <strong>đồng ý tất cả</strong> Điều khoản Sử dụng, Chính sách Bảo vệ Dữ liệu Cá nhân{isInternalUser ? " và Cam kết Bảo mật nội bộ ERP" : ""} của <strong>{LEGAL_ENTITY.companyName}</strong>.
              </span>
            </label>

            {/* Action Buttons */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeclined(true)}
                className="sm:w-40 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-bold py-3 text-xs cursor-pointer transition"
              >
                Không đồng ý
              </button>
              <button
                type="button"
                disabled={!canProceed || submitting}
                onClick={() => void handleConfirm()}
                className="flex-1 rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-black py-3 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer transition shadow-md"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? "Đang lưu xác nhận..." : "Đồng ý & Vào ứng dụng"}
              </button>
            </div>

            <div className="text-[10px] text-slate-400 text-center">
              Hệ thống lưu dấu thời gian &amp; phiên bản xác nhận làm bằng chứng tuân thủ pháp luật · Hotline: {LEGAL_ENTITY.hotline}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
