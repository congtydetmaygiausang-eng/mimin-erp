"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Factory,
  Loader2,
  PackageCheck,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useLenhCat, TRANG_THAI_CD_LABELS, type CongDoanItem, type LenhCat } from "@/lib/data/lenh-cat-store";
import { useKiemDemGiaCong } from "@/lib/use-kiem-dem-gia-cong";
import { formatVND } from "@/lib/data/real-data";
import { logWorkflow } from "@/lib/audit-log";
import {
  buildDefaultStageReceiveItems,
  buildQrStagePatchAndRecord,
  detectScanActorRole,
  doesStageMatchScope,
  parseOutsourceQrValue,
  resolveQrScanPlan,
  verifyOutsourceQrSignature,
  type QrColorInputItem,
  type QrStageScope,
} from "@/lib/qr-gia-cong";
import { QrScannerModal } from "./QrScannerModal";

interface ActiveQrTarget {
  lc: string;
  st?: string;
  gc?: string;
  sig?: string;
  evidenceDataUrl?: string;
  fromUrl?: boolean;
}

const SCOPE_LABELS: Record<QrStageScope, string> = {
  all: "Phiếu Cắt / Gia Công",
  cat: "Tổ Cắt",
  in_theu: "In / Thêu",
  may: "Tổ May",
  qc: "QC — Kiểm tra chất lượng",
  khuy_nut: "Khuy Nút",
  ui: "Tổ Ủi",
  dong_goi: "Đóng Gói Nhập Kho",
};

export interface StageQrDetectedPayload {
  raw?: string;
  lc: string;
  st?: string;
  gc?: string;
  sig?: string;
  sigValid: boolean;
  evidenceDataUrl?: string;
  fromUrl?: boolean;
}

function StageQrScanControllerInner({
  scope = "all",
  label = "Quét QR Phiếu",
  className = "",
  onQrDetected,
}: {
  scope?: QrStageScope;
  label?: string;
  className?: string;
  onQrDetected?: (payload: StageQrDetectedPayload) => void;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useSession();
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();
  const { addRecord } = useKiemDemGiaCong();

  const [mounted, setMounted] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [target, setTarget] = useState<ActiveQrTarget | null>(null);
  const [manualStageId, setManualStageId] = useState("");
  const [colorItems, setColorItems] = useState<QrColorInputItem[]>([]);
  const [editQtyMode, setEditQtyMode] = useState(false);
  const [note, setNote] = useState("");
  const [evidencePhoto, setEvidencePhoto] = useState("");
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [completedBanner, setCompletedBanner] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const onQrDetectedRef = useRef(onQrDetected);
  useEffect(() => {
    onQrDetectedRef.current = onQrDetected;
  }, [onQrDetected]);

  // Tự mở modal xử lý ngay tại tab khi người dùng quét QR bằng Camera ĐT từ link ?qr_lc=...
  const urlLc = (searchParams.get("qr_lc") || "").trim();
  const urlSt = (searchParams.get("st") || "").trim() || undefined;
  const urlGc = (searchParams.get("gc") || "").trim() || undefined;
  const urlSig = (searchParams.get("sig") || "").trim() || undefined;

  useEffect(() => {
    if (!urlLc) return;
    if (onQrDetectedRef.current) {
      const sigValid = urlSig
        ? verifyOutsourceQrSignature({ lc: urlLc, st: urlSt, gc: urlGc, sig: urlSig })
        : true;
      onQrDetectedRef.current({
        lc: urlLc,
        st: urlSt,
        gc: urlGc,
        sig: urlSig,
        sigValid,
        fromUrl: true,
      });
      if (pathname) {
        router.replace(pathname);
      }
      return;
    }
    setTarget({ lc: urlLc, st: urlSt, gc: urlGc, sig: urlSig, fromUrl: true });
    setManualStageId("");
    setNote("");
    setCompletedBanner(null);
  }, [urlLc, urlSt, urlGc, urlSig, pathname, router]);

  const closeActionModal = useCallback(() => {
    const wasFromUrl = target?.fromUrl;
    setTarget(null);
    setCompletedBanner(null);
    setEditQtyMode(false);
    setEvidencePhoto("");
    if (wasFromUrl && pathname) {
      router.replace(pathname);
    }
  }, [pathname, router, target?.fromUrl]);

  const sigState = useMemo(() => {
    if (!target?.lc) return { missing: false, invalid: false };
    if (!target.sig) return { missing: true, invalid: false };
    const p = new URLSearchParams();
    p.set("qr_lc", target.lc);
    if (target.st) p.set("st", target.st);
    if (target.gc) p.set("gc", target.gc);
    p.set("sig", target.sig);
    const parsed = parseOutsourceQrValue(`/check/?${p.toString()}`);
    return { missing: false, invalid: !parsed.sigValid };
  }, [target]);

  const lc: LenhCat | undefined = useMemo(() => {
    if (!target?.lc) return undefined;
    const norm = target.lc.toUpperCase();
    return dsLenhCat.find((x) => x.id.toUpperCase() === norm);
  }, [dsLenhCat, target?.lc]);

  const actorKind = detectScanActorRole(user);

  const stageScopeMismatch = useMemo(() => {
    if (!target?.st) return false;
    return !doesStageMatchScope(target.st, scope);
  }, [target?.st, scope]);

  const candidateStages: CongDoanItem[] = useMemo(() => {
    if (!lc?.phanCong) return [];
    const scoped = lc.phanCong.filter((p) => doesStageMatchScope(p.id, scope, p.tenCongDoan));
    const pool = scoped.length > 0 ? scoped : lc.phanCong;

    if (target?.st) {
      const exact = pool.filter((p) => p.id === target.st);
      if (exact.length > 0) return exact;
    }
    if (target?.gc) {
      const byGc = pool.filter(
        (p) => String(p.nguoiMa || "").trim().toUpperCase() === target.gc?.toUpperCase()
      );
      if (byGc.length > 0) return byGc;
    }
    return pool;
  }, [lc, scope, target?.st, target?.gc]);

  const selectedPc: CongDoanItem | undefined = useMemo(() => {
    if (candidateStages.length === 0) return undefined;
    if (manualStageId) {
      const found = candidateStages.find((p) => p.id === manualStageId);
      if (found) return found;
    }
    if (actorKind === "partner" && !target?.st && !target?.gc) {
      const mine = candidateStages.filter((p) => {
        const plan = resolveQrScanPlan({ lc: lc!, pc: p, user });
        return !plan.blockedByOtherPartner;
      });
      if (mine.length > 0) {
        return mine.find((p) => p.trangThaiCD !== "hoan_thanh") || mine[0];
      }
    }
    return candidateStages.find((p) => p.trangThaiCD !== "hoan_thanh") || candidateStages[0];
  }, [candidateStages, manualStageId, actorKind, target?.st, target?.gc, lc, user]);

  const scanPlan = useMemo(() => {
    if (!lc || !selectedPc) return null;
        return resolveQrScanPlan({ lc, pc: selectedPc, user, qrGcCode: target?.gc });
  }, [lc, selectedPc, user, target?.gc]);

  useEffect(() => {
    if (scanPlan && !scanPlan.allowed && scanPlan.blockedByOtherPartner && scanPlan.reason) {
      toast.error(scanPlan.reason, { id: "qr-blocked-other-partner", duration: 6000 });
    }
  }, [scanPlan]);

  useEffect(() => {
    if (!lc || !selectedPc) {
      setColorItems([]);
      return;
    }
    setColorItems(buildDefaultStageReceiveItems(lc, selectedPc));
    setEditQtyMode(false);
    setEvidencePhoto(target?.evidenceDataUrl || "");
  }, [lc, selectedPc, target?.evidenceDataUrl]);

  const totalDat = useMemo(
    () => colorItems.reduce((s, c) => s + Math.max(0, Number(c.slDat) || 0), 0),
    [colorItems]
  );
  const totalLoi = useMemo(
    () => colorItems.reduce((s, c) => s + Math.max(0, Number(c.slLoi) || 0), 0),
    [colorItems]
  );

  const handleUpdateColorDat = (mauIdx: number, nextDatRaw: number) => {
    setColorItems((prev) =>
      prev.map((item) => {
        if (item.mauIdx !== mauIdx) return item;
        const maxVal = item.tranSL > 0 ? item.tranSL : nextDatRaw;
        const slDat = Math.max(0, Math.min(maxVal, Math.round(nextDatRaw)));
        const slLoi = Math.max(0, item.tranSL - slDat);
        return { ...item, slDat, slLoi };
      })
    );
  };

  const handleExecuteAction = useCallback(
    async (chosenAction: "nhan_viec" | "xac_nhan_nhan_hang") => {
      if (!lc || !selectedPc || !user || !scanPlan || !scanPlan.allowed || submittingAction) return;
      if (sigState.invalid) {
        toast.error("Mã QR có chữ ký không hợp lệ, không thể cập nhật.");
        return;
      }

      setSubmittingAction(chosenAction);
      try {
        const built = buildQrStagePatchAndRecord({
          lc,
          pc: selectedPc,
          user,
          action: chosenAction,
          colors: colorItems.length > 0 ? colorItems : scanPlan.defaultColors,
          ghiChu: note,
          bangChungUrl: evidencePhoto || undefined,
        });

        if (!built.ok) {
          toast.error(built.error || "Không thể cập nhật khâu từ QR.");
          return;
        }

        const ok = await capNhatCongDoan(lc.id, selectedPc.id, built.patchData);
        if (!ok) return;

        if (built.nextDsMau && chosenAction !== "nhan_viec") {
          await suaLenhCat(lc.id, { dsMau: built.nextDsMau }, user);
        }

        if (built.kiemDemRecord) {
          await addRecord(built.kiemDemRecord);
        }

        logWorkflow(
          user,
          "update",
          chosenAction === "nhan_viec"
            ? `Quét QR nhận việc ${lc.id} · ${selectedPc.tenCongDoan}`
            : `Quét QR hoàn thành & chuyển khâu ${lc.id} · ${selectedPc.tenCongDoan} (${totalDat} SP${totalLoi > 0 ? `, lỗi ${totalLoi}` : ""}) → ${scanPlan.nextStageLabel}`,
          lc.id,
          { module: actorKind === "partner" ? "gia-cong-ngoai" : "lenh-cat" }
        ).catch(() => {});

        const msg =
          chosenAction === "nhan_viec"
            ? `Đã nhận việc khâu ${selectedPc.tenCongDoan} (${lc.id})`
            : `Đã hoàn tất ${selectedPc.tenCongDoan} (${totalDat.toLocaleString("vi-VN")} SP) → Mở khóa ${scanPlan.nextStageLabel}`;

        setCompletedBanner(msg);
        toast.success(msg);
      } finally {
        setSubmittingAction(null);
      }
    },
    [
      lc,
      selectedPc,
      user,
      scanPlan,
      submittingAction,
      sigState.invalid,
      colorItems,
      note,
      evidencePhoto,
      capNhatCongDoan,
      suaLenhCat,
      addRecord,
      actorKind,
      totalDat,
      totalLoi,
    ]
  );

  const scannerTitle = `Quét Mã QR — ${SCOPE_LABELS[scope] || "Gia Công"}`;

  const actionModalPortal =
    mounted && target && typeof document !== "undefined"
      ? createPortal(
          <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 rounded-t-3xl sm:rounded-3xl shadow-2xl w-full sm:max-w-xl h-[90dvh] sm:h-auto sm:max-h-[90vh] flex flex-col overflow-hidden animate-fade-in">
              {/* Top Banner (Cố định) */}
              <div className="shrink-0 p-4 sm:p-5 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-900 text-white flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="text-[11px] uppercase tracking-wider text-teal-300 font-bold">
                      {actorKind === "partner"
                        ? "🏭 Gia Công · Chuyển khâu QR"
                        : actorKind === "warehouse"
                          ? "📦 Xác nhận 10 công đoạn QR"
                          : "👀 Chế độ Xem"}
                    </span>
                    {!sigState.invalid && !sigState.missing ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" /> QR Hợp lệ
                      </span>
                    ) : sigState.missing ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
                        <Clock className="w-3 h-3" /> Nhập mã
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/30 border border-rose-400 text-rose-100 text-[10px] font-bold">
                        <ShieldAlert className="w-3 h-3" /> Sai chữ ký QR
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-black font-mono break-all leading-tight">
                    {lc?.id || target.lc}
                  </h2>
                  {lc && (
                    <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5 line-clamp-2">
                      [{lc.maSP}] {lc.tenSP}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeActionModal}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
                  aria-label="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body (Cuộn độc lập, không bao giờ che nút dưới) */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3.5">
                {!lc && (
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    Không tìm thấy Lệnh Cắt {target.lc} trên hệ thống.
                  </div>
                )}

                {lc && stageScopeMismatch && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 dark:text-amber-200 text-sm flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
                    Phiếu này thuộc khâu ({target.st}), không nằm trong tab {SCOPE_LABELS[scope]} đang mở.
                  </div>
                )}

                {lc && !stageScopeMismatch && candidateStages.length > 1 && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                    <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">
                      Chọn công đoạn trong khâu ({candidateStages.length}):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {candidateStages.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setManualStageId(p.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                            selectedPc?.id === p.id
                              ? "bg-teal-600 text-white border-teal-600"
                              : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/15"
                          }`}
                        >
                          {p.tenCongDoan} · {TRANG_THAI_CD_LABELS[p.trangThaiCD || "cho_giao"] || "Chờ giao"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {lc && !stageScopeMismatch && selectedPc && scanPlan && (
                  <>
                    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <div className="text-[11px] font-bold text-slate-400 uppercase">Công đoạn &amp; Xưởng</div>
                        <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                          <Factory className="w-4 h-4 text-teal-600 shrink-0" />
                          <span>{scanPlan.stageLabel}</span>
                        </div>
                        <div className="text-xs font-semibold text-blue-700 dark:text-blue-300 mt-0.5">
                          {scanPlan.xuongMa ? `${scanPlan.xuongMa} — ` : ""}
                          {scanPlan.xuongTen}
                        </div>
                      </div>
                      <div className="sm:text-right">
                        <div className="text-[11px] font-bold text-slate-400 uppercase">Luồng 10 bước</div>
                        <div className="text-xs sm:text-sm font-black text-amber-700 dark:text-amber-300 mt-0.5 flex sm:justify-end items-center gap-1 flex-wrap">
                          <span>{TRANG_THAI_CD_LABELS[selectedPc.trangThaiCD || "cho_giao"] || "Chờ giao"}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">{scanPlan.nextStageLabel}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Định mức: <b>{scanPlan.totalTran.toLocaleString("vi-VN")}</b> SP
                          {actorKind === "warehouse" && Number(selectedPc.donGia) > 0
                            ? ` · ${formatVND(totalDat * Number(selectedPc.donGia))}`
                            : ""}
                        </div>
                      </div>
                    </div>

                    {completedBanner && (
                      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 text-sm font-bold">
                        <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
                        {completedBanner}
                      </div>
                    )}

                    {!scanPlan.allowed && (
                      <div
                        className={`rounded-2xl border-2 p-4 flex items-start gap-3 text-xs sm:text-sm ${
                          scanPlan.action === "da_hoan_thanh"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200"
                        }`}
                      >
                        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                        <div className="space-y-1">
                          <div className="font-black text-sm">
                            {scanPlan.action === "da_hoan_thanh"
                              ? "Khâu này đã Hoàn thành"
                              : scanPlan.blockedByOtherPartner
                                ? "⛔ Sai gia công phụ trách phiếu"
                                : "Chưa thể chuyển khâu"}
                          </div>
                          <p className="leading-relaxed font-medium">{scanPlan.reason}</p>
                        </div>
                      </div>
                    )}

                    {scanPlan.allowed && !sigState.invalid && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black uppercase text-slate-600 dark:text-slate-300">
                            Số lượng ({colorItems.length} màu · {totalDat} Đạt{totalLoi > 0 ? ` / ${totalLoi} Lỗi` : ""})
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditQtyMode((v) => !v)}
                            className="text-xs font-bold text-teal-700 dark:text-teal-300 underline shrink-0"
                          >
                            {editQtyMode ? "Thu gọn" : "Thiếu / lỗi? Sửa SL"}
                          </button>
                        </div>

                        <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
                          {colorItems.map((c) => (
                            <div key={c.mauIdx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white truncate">{c.mau}</div>
                                <div className="text-[11px] text-slate-500">
                                  Định mức: {c.tranSL}
                                  {c.slLoi > 0 && <span className="ml-2 text-rose-600 font-bold">· Lỗi: {c.slLoi}</span>}
                                </div>
                              </div>
                              {editQtyMode ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={c.tranSL || 99999}
                                  value={c.slDat}
                                  onChange={(e) => handleUpdateColorDat(c.mauIdx, Number(e.target.value))}
                                  className="w-20 px-2 py-1 text-xs font-bold text-right rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-800"
                                />
                              ) : (
                                <span className="font-black text-emerald-700 dark:text-emerald-300 shrink-0">{c.slDat} SP</span>
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="cursor-pointer flex items-center gap-2 p-2.5 rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-slate-50 dark:bg-white/[0.02]">
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const r = new FileReader();
                                r.onload = () => typeof r.result === "string" && setEvidencePhoto(r.result);
                                r.readAsDataURL(f);
                                e.target.value = "";
                              }}
                            />
                            {evidencePhoto ? (
                              <img src={evidencePhoto} alt="Ảnh phiếu" className="w-9 h-9 rounded-lg object-cover border shrink-0" />
                            ) : (
                              <Camera className="w-5 h-5 text-teal-600 shrink-0" />
                            )}
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 truncate">
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              {evidencePhoto ? "Đã đính kèm ảnh" : "Chụp ảnh phiếu"}
                            </span>
                          </label>
                          <input
                            type="text"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Ghi chú giao nhận..."
                            className="px-3 py-2 text-xs rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Sticky Action Footer (Luôn ghim dính ở đáy màn hình PWA mobile, không bao giờ bị cắt!) */}
              {lc && !stageScopeMismatch && selectedPc && scanPlan && scanPlan.allowed && !sigState.invalid && (
                <div className="shrink-0 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-3.5 sm:p-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2">
                  {scanPlan.action === "nhan_viec" ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={Boolean(submittingAction)}
                        onClick={() => void handleExecuteAction("nhan_viec")}
                        className="flex-1 py-3 px-4 rounded-2xl font-black text-sm text-white bg-blue-600 hover:bg-blue-700 shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        {submittingAction === "nhan_viec" ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <PackageCheck className="w-4 h-4" />
                        )}
                        Nhận Hàng Bắt Đầu Làm
                      </button>
                      {scanPlan.allowDirectComplete && (
                        <button
                          type="button"
                          disabled={Boolean(submittingAction)}
                          onClick={() => void handleExecuteAction("xac_nhan_nhan_hang")}
                          className="flex-1 py-3 px-4 rounded-2xl font-black text-sm text-white bg-emerald-600 hover:bg-emerald-700 shadow-md flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          {submittingAction === "xac_nhan_nhan_hang" ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          )}
                          <span>Xong &amp; Chuyển → {scanPlan.nextStageLabel}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(submittingAction)}
                      onClick={() => void handleExecuteAction("xac_nhan_nhan_hang")}
                      className="w-full py-3.5 px-4 rounded-2xl font-black text-sm sm:text-base text-white bg-emerald-600 hover:bg-emerald-700 shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {submittingAction === "xac_nhan_nhan_hang" ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                      )}
                      <span>
                        Hoàn Tất ({totalDat} SP) &amp; Chuyển → {scanPlan.nextStageLabel}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setScannerOpen(true)}
        className={
          className ||
          "inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition-colors shrink-0 cursor-pointer"
        }
      >
        <QrCode className="w-4 h-4" />
        {label}
      </button>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title={scannerTitle}
        onDetected={(res) => {
          if (!doesStageMatchScope(res.st, scope)) {
            toast.warning(
              `Phiếu ${res.lc} đang quét thuộc khâu khác (${res.st}), không phải ${SCOPE_LABELS[scope]}.`
            );
            return;
          }
          if (onQrDetectedRef.current) {
            const sigValid = res.sig
              ? verifyOutsourceQrSignature({
                  lc: res.lc,
                  st: res.st,
                  gc: res.gc,
                  sig: res.sig,
                })
              : true;
            onQrDetectedRef.current({
              raw: res.raw,
              lc: res.lc,
              st: res.st,
              gc: res.gc,
              sig: res.sig,
              sigValid,
              evidenceDataUrl: res.evidenceDataUrl,
              fromUrl: false,
            });
            return;
          }
          setTarget({
            lc: res.lc,
            st: res.st,
            gc: res.gc,
            sig: res.sig,
            evidenceDataUrl: res.evidenceDataUrl,
            fromUrl: false,
          });
          setManualStageId("");
          setNote("");
          setCompletedBanner(null);
        }}
      />

      {actionModalPortal}
    </>
  );
}

/**
 * Nút quét QR & hộp xử lý tại chỗ trong đúng tab của từng khâu (Tổ Cắt, In/Thêu, Tổ May, QC, Khuy Nút, Ủi, Đóng Gói, Kiểm Đếm).
 */
export function StageQrScanButton({
  scope = "all",
  label = "Quét QR Phiếu",
  className = "",
  onQrDetected,
}: {
  scope?: QrStageScope;
  label?: string;
  className?: string;
  onQrDetected?: (payload: StageQrDetectedPayload) => void;
}) {
  return (
    <Suspense fallback={null}>
      <StageQrScanControllerInner
        scope={scope}
        label={label}
        className={className}
        onQrDetected={onQrDetected}
      />
    </Suspense>
  );
}
