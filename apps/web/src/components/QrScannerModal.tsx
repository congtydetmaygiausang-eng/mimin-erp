"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, ClipboardPaste, ImagePlus, Loader2, QrCode, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { computeQrSignature, parseOutsourceQrValue } from "@/lib/qr-gia-cong";
import { decodeQrFromCanvasContext, decodeQrFromImageSource } from "@/lib/qr-image-decoder";

export interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  /** Nếu truyền callback, modal trả payload về thay vì tự chuyển trang `/scan/gc` */
  onDetected?: (result: { raw: string; lc: string; st?: string; gc?: string; sig: string; evidenceDataUrl?: string }) => void;
}

export function QrScannerModal({
  open,
  onClose,
  title = "Quét Mã QR Phiếu Cắt / Gia Công",
  subtitle = "Chĩa camera vào góc trên bên phải của tờ phiếu hoặc dán/chọn ảnh chụp từ Zalo.",
  onDetected,
}: QrScannerModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"camera" | "image">("camera");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const handleDecodedValue = useCallback(
    (rawText: string, evidenceDataUrl?: string) => {
      if (handledRef.current) return;
      const parsed = parseOutsourceQrValue(rawText);
      if (!parsed.ok || !parsed.payload) {
        toast.error(parsed.error || "Mã QR này không phải phiếu MIMIN ERP.");
        return;
      }

      handledRef.current = true;
      stopCamera();

      if (evidenceDataUrl && typeof window !== "undefined") {
        try {
          sessionStorage.setItem(
            "mimin_qr_last_photo",
            JSON.stringify({ lc: parsed.payload.lc, st: parsed.payload.st || "", dataUrl: evidenceDataUrl })
          );
        } catch {}
      }

      if (onDetected) {
        onDetected({
          raw: rawText,
          lc: parsed.payload.lc,
          st: parsed.payload.st,
          gc: parsed.payload.gc,
          sig: parsed.payload.sig,
          evidenceDataUrl,
        });
        onClose();
        return;
      }

      const params = new URLSearchParams();
      params.set("qr_lc", parsed.payload.lc);
      if (parsed.payload.st) params.set("st", parsed.payload.st);
      if (parsed.payload.gc) params.set("gc", parsed.payload.gc);
      if (parsed.payload.sig) params.set("sig", parsed.payload.sig);
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "/kiem-dem-gia-cong/";
      toast.success(`Đã nhận diện phiếu ${parsed.payload.lc}`);
      onClose();
      router.push(`${currentPath}?${params.toString()}`);
    },
    [onClose, onDetected, router, stopCamera]
  );

  // Mở camera & vòng lặp quét QR
  useEffect(() => {
    if (!open || mode !== "camera") {
      stopCamera();
      return;
    }

    handledRef.current = false;
    setCameraError(null);
    let cancelled = false;
    let rafId = 0;
    let lastScanAt = 0;

    async function start() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Trình duyệt không hỗ trợ Camera trực tiếp. Hãy chuyển sang tab 'Ảnh / Zalo' để chụp hoặc chọn ảnh.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setCameraReady(true);
        }

        const scanLoop = (ts: number) => {
          if (cancelled || handledRef.current) return;
          if (ts - lastScanAt >= 140) {
            lastScanAt = ts;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (video && canvas && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
              const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
              const w = Math.max(240, Math.round(video.videoWidth * scale));
              const h = Math.max(180, Math.round(video.videoHeight * scale));
              if (canvas.width !== w) canvas.width = w;
              if (canvas.height !== h) canvas.height = h;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const decoded = decodeQrFromCanvasContext(ctx, w, h);
                if (decoded) {
                  handleDecodedValue(decoded);
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error && err.name === "NotAllowedError"
              ? "Trình duyệt chưa được cấp quyền Camera. Anh hãy cho phép Camera hoặc chuyển sang tab 'Ảnh / Zalo'."
              : "Không mở được Camera trên thiết bị này. Anh có thể chọn/dán ảnh phiếu ở tab 'Ảnh / Zalo'."
          );
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [open, mode, stopCamera, handleDecodedValue]);

  // Hỗ trợ dán ảnh Ctrl+V trực tiếp từ Zalo PC
  const processUploadedBlob = useCallback(
    async (file: Blob) => {
      setProcessingImage(true);
      handledRef.current = false;
      try {
        const reader = new FileReader();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Lỗi đọc file ảnh"));
          reader.readAsDataURL(file);
        });
        setPreviewImg(dataUrl);
        const decoded = await decodeQrFromImageSource(dataUrl);
        if (decoded) {
          handleDecodedValue(decoded, dataUrl);
        } else {
          toast.error("Không tìm thấy mã QR rõ nét trong ảnh này. Hãy chụp gần vùng mã QR góc trên bên phải.");
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không giải mã được ảnh phiếu.");
      } finally {
        setProcessingImage(false);
      }
    },
    [handleDecodedValue]
  );

  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            setMode("image");
            void processUploadedBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, processUploadedBlob]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 rounded-t-3xl sm:rounded-3xl shadow-2xl w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-white/10 bg-gradient-to-r from-teal-600/10 via-sky-500/5 to-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-base sm:text-lg text-slate-900 dark:text-white truncate">{title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-white/10"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Switch Mode Tabs */}
        <div className="px-5 pt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setMode("camera")}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
              mode === "camera"
                ? "bg-teal-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300"
            }`}
          >
            <Camera className="w-4 h-4" /> Quét Camera ĐT
          </button>
          <button
            type="button"
            onClick={() => setMode("image")}
            className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
              mode === "image"
                ? "bg-teal-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300"
            }`}
          >
            <ImagePlus className="w-4 h-4" /> Đọc Ảnh / Zalo (Ctrl+V)
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {mode === "camera" ? (
            <div className="space-y-3">
              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-300 dark:border-white/15 flex items-center justify-center">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <canvas ref={canvasRef} className="hidden" />
                {cameraReady && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl border-2 border-teal-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] relative">
                      <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-white bg-black/60 px-2.5 py-0.5 rounded-full">
                        Đưa mã QR vào giữa khung
                      </span>
                    </div>
                  </div>
                )}
                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-white gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
                    <span className="text-xs font-medium">Đang bật Camera...</span>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center bg-slate-900/95 text-white gap-3">
                    <p className="text-xs sm:text-sm text-amber-300 font-semibold">{cameraError}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMode("image")}
                        className="px-3 py-1.5 rounded-xl bg-teal-600 text-xs font-bold"
                      >
                        Chọn / Dán ảnh phiếu
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode("image");
                          setTimeout(() => setMode("camera"), 50);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Thử lại
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-teal-500/40 hover:border-teal-500 bg-teal-50/40 dark:bg-teal-500/5 p-5 text-center transition"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void processUploadedBlob(f);
                    e.target.value = "";
                  }}
                />
                {processingImage ? (
                  <div className="flex flex-col items-center gap-2 py-4">
                    <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
                    <span className="text-sm font-bold text-teal-700 dark:text-teal-300">Đang tìm & giải mã QR trên ảnh...</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <div className="w-12 h-12 rounded-2xl bg-teal-600/15 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                      <ClipboardPaste className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-bold text-slate-800 dark:text-white">
                      Bấm chọn ảnh phiếu / Chụp ảnh
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Hoặc copy ảnh trên Zalo PC rồi bấm <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 font-mono text-[11px]">Ctrl + V</kbd> trực tiếp tại đây
                    </div>
                  </div>
                )}
              </div>
              {previewImg && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                  <img src={previewImg} alt="Phiếu vừa chọn" className="w-14 h-14 object-cover rounded-lg border" />
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Ảnh phiếu vừa quét (hệ thống tự động phóng to vùng góc trên phải để đọc QR).
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Nhập tay link hoặc mã LC nhanh nếu máy hỏng camera */}
          <div className="pt-2 border-t border-slate-200 dark:border-white/10">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
              Hoặc nhập nhanh Mã lệnh cắt / Link QR
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = manualInput.trim();
                if (!val) return;
                handledRef.current = false;
                if (/^LC-/i.test(val) && !val.includes("|") && !val.includes("?")) {
                  const lcCode = val.toUpperCase();
                  if (onDetected) {
                    onDetected({
                      raw: lcCode,
                      lc: lcCode,
                      sig: computeQrSignature(lcCode),
                    });
                    onClose();
                    return;
                  }
                  const currentPath =
                    typeof window !== "undefined" ? window.location.pathname : "/kiem-dem-gia-cong/";
                  onClose();
                  router.push(`${currentPath}?qr_lc=${encodeURIComponent(lcCode)}`);
                  return;
                }
                handleDecodedValue(val);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="VD: LC-2026-0426 hoặc link QR..."
                className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-4 h-4" /> Mở
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Nút mở trình quét QR dùng chung cho màn hình Gia công & Kho.
 */
export function QrScanTriggerButton({
  label = "Quét QR Phiếu",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          "inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition-colors shrink-0"
        }
      >
        <QrCode className="w-4 h-4" />
        {label}
      </button>
      <QrScannerModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

