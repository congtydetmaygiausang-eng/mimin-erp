"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Columns2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  GARMENT_STRAIGHTEN_STYLE_OPTIONS,
  type GarmentStraightenResponse,
  type GarmentStraightenStyle,
  type GarmentStraightenSubject,
} from "@/lib/garment-straighten";

export interface GarmentStraightenApplyMeta {
  style: GarmentStraightenStyle;
  transparentBg?: boolean;
  provider?: string;
  model?: string;
}

interface GarmentStraightenModalProps {
  open: boolean;
  originalDataUrl: string;
  subjectMode: GarmentStraightenSubject;
  initialStyle?: GarmentStraightenStyle;
  autoStart?: boolean;
  onClose: () => void;
  onApply: (
    straightenedDataUrl: string,
    meta: GarmentStraightenApplyMeta
  ) => Promise<void> | void;
}

const SUBJECT_BADGE_LABELS: Record<GarmentStraightenSubject, string> = {
  upper: "Chỉ Áo",
  lower: "Chỉ Quần",
  both: "Cả bộ (Áo + Quần)",
};

export function GarmentStraightenModal({
  open,
  originalDataUrl,
  subjectMode,
  initialStyle = "ghost_mannequin",
  autoStart = false,
  onClose,
  onApply,
}: GarmentStraightenModalProps) {
  const abortRef = useRef<AbortController | null>(null);
  const autoStartedKeyRef = useRef<string>("");

  const [style, setStyle] = useState<GarmentStraightenStyle>(initialStyle);
  const [extraNote, setExtraNote] = useState("");
  const [compareMode, setCompareMode] = useState<"side" | "slider">("side");
  const [sliderPct, setSliderPct] = useState(50);

  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [resultUrl, setResultUrl] = useState<string>("");
  const [resultMeta, setResultMeta] = useState<{
    transparentBg?: boolean;
    provider?: string;
    model?: string;
    durationMs?: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [errorHint, setErrorHint] = useState<string>("");

  const cancelActiveRequest = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const runStraighten = useCallback(
    async (selectedStyle: GarmentStraightenStyle) => {
      if (!originalDataUrl) return;
      cancelActiveRequest();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMsg("");
      setErrorHint("");

      try {
        const res = await fetch("/api/v1/ai/straighten-garment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: originalDataUrl,
            style: selectedStyle,
            subject: subjectMode,
            extraNote: extraNote.trim() || undefined,
          }),
        });

        const data = (await res.json()) as GarmentStraightenResponse;
        if (controller.signal.aborted) return;

        if (!res.ok || !data.ok || !data.imageDataUrl) {
          setErrorMsg(
            data.error || "Không tạo được ảnh form thẳng chuẩn Studio."
          );
          setErrorHint(data.hint || "");
          return;
        }

        setResultUrl(data.imageDataUrl);
        setResultMeta({
          transparentBg: data.transparentBg,
          provider: data.provider,
          model: data.model,
          durationMs: data.durationMs,
        });
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối tới dịch vụ AI làm thẳng form."
        );
        setErrorHint(
          "Kiểm tra mạng hoặc cấu hình GEMINI_API_KEY / FAL_KEY / OPENAI_API_KEY trên máy chủ."
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [cancelActiveRequest, extraNote, originalDataUrl, subjectMode]
  );

  useEffect(() => {
    if (!open) {
      cancelActiveRequest();
      setLoading(false);
      autoStartedKeyRef.current = "";
      return;
    }

    setStyle(initialStyle);
    setResultUrl("");
    setResultMeta(null);
    setErrorMsg("");
    setErrorHint("");

    if (autoStart && originalDataUrl) {
      const key = `${originalDataUrl.slice(0, 64)}:${subjectMode}:${initialStyle}`;
      if (autoStartedKeyRef.current !== key) {
        autoStartedKeyRef.current = key;
        void runStraighten(initialStyle);
      }
    }
  }, [open, originalDataUrl, subjectMode, initialStyle, autoStart, cancelActiveRequest, runStraighten]);

  if (!open) return null;

  const handleApplyClick = async () => {
    if (!resultUrl || applying) return;
    setApplying(true);
    try {
      await onApply(resultUrl, {
        style,
        transparentBg: resultMeta?.transparentBg,
        provider: resultMeta?.provider,
        model: resultMeta?.model,
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          cancelActiveRequest();
          onClose();
        }
      }}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-indigo-950 via-slate-900 to-teal-950 text-white">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/35">
                <Sparkles className="w-3.5 h-3.5" />
                BƯỚC 0 · AI VIRTUAL TRY-OFF
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/35">
                Chủ thể: {SUBJECT_BADGE_LABELS[subjectMode]}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-black tracking-tight">
              Làm thẳng form chuẩn Studio trước khi tách nền
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-300">
              Dựng thẳng áo đối xứng, khóa nguyên sọc/bo/logo trên nền xám{" "}
              <code className="px-1 py-0.5 rounded bg-white/10 font-mono">#E5E7EB</code>{" "}
              để bước tách nền &amp; tách Layer Kho Vải đạt chuẩn tối đa.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelActiveRequest();
              onClose();
            }}
            aria-label="Đóng"
            className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3.5">
          {/* Style Picker */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {GARMENT_STRAIGHTEN_STYLE_OPTIONS.map((opt) => {
              const selected = style === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={loading}
                  onClick={() => setStyle(opt.key)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer disabled:opacity-60 ${
                    selected
                      ? "border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 ring-2 ring-indigo-500/20"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {opt.label}
                    </span>
                    {selected && (
                      <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold mb-1.5 ${
                      opt.key === "ghost_mannequin"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {opt.badge}
                  </span>
                  <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Detail-lock note */}
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Ghi chú khóa chi tiết (tùy chọn)
            </label>
            <input
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              maxLength={240}
              disabled={loading}
              placeholder="Ghi chú khóa chi tiết (tùy chọn): vd giữ nguyên 2 sọc xanh đen ở ngực, cổ tròn trắng..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>

          {/* Comparison Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                onClick={() => setCompareMode("side")}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
                  compareMode === "side"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500"
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Song song (2 ảnh)
              </button>
              <button
                type="button"
                disabled={!resultUrl}
                onClick={() => setCompareMode("slider")}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ${
                  compareMode === "slider"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Thanh kéo so sánh
              </button>
            </div>

            {resultMeta && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold font-mono">
                {resultMeta.provider || "ai"}
                {resultMeta.transparentBg ? " · PNG trong suốt" : ""}
                {resultMeta.durationMs
                  ? ` · ${(resultMeta.durationMs / 1000).toFixed(1)}s`
                  : ""}
              </span>
            )}
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="space-y-0.5 min-w-0">
                <div className="font-bold">{errorMsg}</div>
                {errorHint && (
                  <div className="text-[11px] text-rose-700/90 dark:text-rose-300/90 break-words">
                    {errorHint}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Comparison Viewport */}
          {compareMode === "side" || !resultUrl ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Original */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 overflow-hidden flex flex-col">
                <div className="px-3 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                  Ảnh gốc tải lên
                </div>
                <div className="relative h-64 sm:h-80 flex items-center justify-center p-2">
                  <img
                    src={originalDataUrl}
                    alt="Ảnh gốc"
                    className="max-h-full max-w-full object-contain rounded-lg"
                  />
                </div>
              </div>

              {/* Straightened Result */}
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-[#E5E7EB] dark:bg-slate-950 overflow-hidden flex flex-col">
                <div className="px-3 py-1.5 text-[11px] font-bold text-indigo-800 dark:text-indigo-200 bg-indigo-50/90 dark:bg-indigo-950/70 border-b border-indigo-200 dark:border-indigo-800/80">
                  Form chuẩn Studio (sau khi làm thẳng)
                </div>
                <div className="relative h-64 sm:h-80 flex items-center justify-center p-2">
                  {resultUrl ? (
                    <img
                      src={resultUrl}
                      alt="Form chuẩn Studio"
                      className="max-h-full max-w-full object-contain rounded-lg"
                    />
                  ) : (
                    <div className="text-center px-6 space-y-2 text-slate-600 dark:text-slate-300">
                      <Sparkles className="w-8 h-8 mx-auto text-indigo-500/80" />
                      <p className="text-xs font-semibold">
                        Chọn kiểu form rồi bấm{" "}
                        <b className="text-indigo-700 dark:text-indigo-300">
                          Tạo form chuẩn
                        </b>{" "}
                        bên dưới.
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Anh sẽ đối chiếu đúng số sọc, bo cổ/tay &amp; logo trước khi đưa vào tách nền.
                      </p>
                    </div>
                  )}

                  {loading && (
                    <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-xs flex flex-col items-center justify-center gap-2.5 text-white px-4 text-center">
                      <RefreshCw className="w-7 h-7 animate-spin text-indigo-300" />
                      <div className="text-xs font-bold">
                        Đang chuẩn hóa form thẳng &amp; khóa chi tiết sọc/logo... (~5–10 giây)
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-[#E5E7EB] dark:bg-slate-950 overflow-hidden p-3 space-y-2.5">
              <div className="relative h-72 sm:h-96 mx-auto max-w-lg rounded-xl overflow-hidden bg-[#E5E7EB] border border-slate-300 dark:border-slate-700">
                <img
                  src={originalDataUrl}
                  alt="Ảnh gốc"
                  className="absolute inset-0 w-full h-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                >
                  <img
                    src={resultUrl}
                    alt="Form chuẩn Studio"
                    className="w-full h-full object-contain bg-[#E5E7EB]"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-indigo-600 shadow-sm pointer-events-none"
                  style={{ left: `${sliderPct}%` }}
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-indigo-600/90 text-white text-[10px] font-bold">
                  Form chuẩn
                </span>
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-bold">
                  Ảnh gốc
                </span>
                {loading && (
                  <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white text-center px-4">
                    <RefreshCw className="w-7 h-7 animate-spin text-indigo-300" />
                    <div className="text-xs font-bold">
                      Đang tạo lại form chuẩn Studio...
                    </div>
                  </div>
                )}
              </div>
              <div className="max-w-lg mx-auto flex items-center gap-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <span>Form chuẩn</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  className="flex-1 accent-indigo-600"
                />
                <span>Ảnh gốc</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
          <button
            type="button"
            disabled={applying}
            onClick={() => {
              cancelActiveRequest();
              onClose();
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
          >
            Bỏ qua, dùng ảnh gốc
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || applying || !originalDataUrl}
              onClick={() => void runStraighten(style)}
              className="px-3.5 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{resultUrl ? "Tạo lại" : "Tạo form chuẩn"}</span>
            </button>

            <button
              type="button"
              disabled={!resultUrl || loading || applying}
              onClick={() => void handleApplyClick()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-45"
            >
              {applying ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              )}
              <span>
                {resultMeta?.transparentBg
                  ? "Dùng ảnh này & Tách Layer ngay"
                  : "Dùng ảnh này & Tách nền ngay"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
