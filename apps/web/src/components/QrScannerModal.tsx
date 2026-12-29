"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Flashlight,
  ImagePlus,
  Keyboard,
  Loader2,
  QrCode,
  RefreshCw,
  X,
} from "lucide-react";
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

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
};

export function QrScannerModal({
  open,
  onClose,
  title = "Quét Mã QR Phiếu Cắt / Gia Công",
  subtitle = "Đưa mã QR trên góc trên phải phiếu vào giữa khung để tự nhận diện.",
  onDetected,
}: QrScannerModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"camera" | "image">("camera");
  const [showManualSheet, setShowManualSheet] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [processingImage, setProcessingImage] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);
  const cameraOpSeqRef = useRef(0);

  // Giữ callback trong ref để tránh re-render của parent làm bật/tắt lại camera trên PWA
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const routerRef = useRef(router);
  useEffect(() => {
    onDetectedRef.current = onDetected;
    onCloseRef.current = onClose;
    routerRef.current = router;
  }, [onDetected, onClose, router]);

  useEffect(() => {
    if (!open) return;
    setMode("camera");
    setShowManualSheet(false);
    setPreviewImg(null);
    setManualInput("");
  }, [open]);

  const stopCamera = useCallback(() => {
    cameraOpSeqRef.current += 1;
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {}
      try {
        video.srcObject = null;
      } catch {}
    }
    setCameraReady(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const handleDecodedValue = useCallback(
    (rawText: string, evidenceDataUrl?: string) => {
      if (handledRef.current) return;
      const parsed = parseOutsourceQrValue(rawText);
      if (!parsed.ok || !parsed.payload) {
        toast.error(parsed.error || "Mã QR này không phải phiếu MIMIN ERP.", {
          id: "qr-invalid-format",
        });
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

      if (onDetectedRef.current) {
        onDetectedRef.current({
          raw: rawText,
          lc: parsed.payload.lc,
          st: parsed.payload.st,
          gc: parsed.payload.gc,
          sig: parsed.payload.sig,
          evidenceDataUrl,
        });
        onCloseRef.current();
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
      onCloseRef.current();
      routerRef.current.push(`${currentPath}?${params.toString()}`);
    },
    [stopCamera]
  );

  // Bật / tắt camera ổn định trên mobile PWA (không phụ thuộc callback props)
  useEffect(() => {
    if (!open || mode !== "camera") {
      stopCamera();
      return;
    }

    handledRef.current = false;
    setCameraError(null);
    setCameraReady(false);
    const opSeq = ++cameraOpSeqRef.current;
    let cancelled = false;
    let rafId = 0;
    let lastScanAt = 0;
    let scanPhase = 0;
    let nativeDetectorInFlight = false;

    const DetectorCtor =
      typeof window !== "undefined"
        ? (window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }).BarcodeDetector
        : undefined;
    let nativeDetector: BarcodeDetectorLike | null = null;
    if (DetectorCtor) {
      try {
        nativeDetector = new DetectorCtor({ formats: ["qr_code"] });
      } catch {
        nativeDetector = null;
      }
    }

    const acquireStream = async (): Promise<MediaStream> => {
      const constraintSteps: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { facingMode: "environment" },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let lastErr: unknown = null;
      for (let i = 0; i < constraintSteps.length; i++) {
        if (cancelled || cameraOpSeqRef.current !== opSeq) {
          throw new DOMException("Aborted", "AbortError");
        }
        try {
          return await navigator.mediaDevices.getUserMedia(constraintSteps[i]);
        } catch (err) {
          lastErr = err;
          if (err instanceof DOMException && err.name === "NotAllowedError") {
            throw err;
          }
          // Chờ phần cứng camera Android/iOS nhả lock nếu vừa tắt trước đó
          if (
            err instanceof DOMException &&
            (err.name === "NotReadableError" || err.name === "AbortError")
          ) {
            await new Promise((r) => setTimeout(r, 260));
            if (cancelled || cameraOpSeqRef.current !== opSeq) throw err;
            try {
              return await navigator.mediaDevices.getUserMedia(constraintSteps[i]);
            } catch (retryErr) {
              lastErr = retryErr;
            }
          }
        }
      }
      throw lastErr || new Error("Không mở được camera");
    };

    async function start() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Trình duyệt không hỗ trợ Camera trực tiếp. Anh hãy chuyển sang tab 'Đọc Ảnh / Zalo' để chụp hoặc chọn ảnh phiếu."
        );
        return;
      }

      try {
        const stream = await acquireStream();
        if (cancelled || cameraOpSeqRef.current !== opSeq) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
          return;
        }

        streamRef.current = stream;
        const primaryTrack = stream.getVideoTracks()[0];
        if (primaryTrack) {
          const caps =
            typeof primaryTrack.getCapabilities === "function"
              ? (primaryTrack.getCapabilities() as { torch?: boolean })
              : null;
          setTorchSupported(Boolean(caps?.torch));
          primaryTrack.onended = () => {
            if (!cancelled && cameraOpSeqRef.current === opSeq && !handledRef.current) {
              setCameraReady(false);
            }
          };
        }

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});

        const scanLoop = (ts: number) => {
          if (cancelled || handledRef.current || cameraOpSeqRef.current !== opSeq) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            setCameraReady((prev) => (prev ? prev : true));
            if (ts - lastScanAt >= 120) {
              lastScanAt = ts;
              if (nativeDetector && !nativeDetectorInFlight) {
                nativeDetectorInFlight = true;
                nativeDetector
                  .detect(v)
                  .then((codes) => {
                    nativeDetectorInFlight = false;
                    if (cancelled || handledRef.current || cameraOpSeqRef.current !== opSeq) return;
                    const hit = codes.find((c) => Boolean(c.rawValue))?.rawValue;
                    if (hit) handleDecodedValue(hit);
                  })
                  .catch(() => {
                    nativeDetectorInFlight = false;
                  });
              }

              if (canvas) {
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (ctx) {
                  scanPhase = (scanPhase + 1) % 2;
                  if (scanPhase === 0) {
                    const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
                    const w = Math.max(240, Math.round(v.videoWidth * scale));
                    const h = Math.max(180, Math.round(v.videoHeight * scale));
                    if (canvas.width !== w) canvas.width = w;
                    if (canvas.height !== h) canvas.height = h;
                    ctx.drawImage(v, 0, 0, w, h);
                    const decoded = decodeQrFromCanvasContext(ctx, w, h);
                    if (decoded) {
                      handleDecodedValue(decoded);
                      return;
                    }
                  } else {
                    // Quét thêm vùng trung tâm khung ngắm (tăng độ nhạy khi QR nhỏ trên tờ A4)
                    const minDim = Math.min(v.videoWidth, v.videoHeight);
                    const cropSize = Math.max(200, Math.round(minDim * 0.65));
                    const sx = Math.max(0, Math.round((v.videoWidth - cropSize) / 2));
                    const sy = Math.max(0, Math.round((v.videoHeight - cropSize) / 2));
                    const dst = Math.min(640, cropSize);
                    if (canvas.width !== dst) canvas.width = dst;
                    if (canvas.height !== dst) canvas.height = dst;
                    ctx.drawImage(v, sx, sy, cropSize, cropSize, 0, 0, dst, dst);
                    const decoded = decodeQrFromCanvasContext(ctx, dst, dst);
                    if (decoded) {
                      handleDecodedValue(decoded);
                      return;
                    }
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch (err) {
        if (!cancelled && cameraOpSeqRef.current === opSeq) {
          setCameraError(
            err instanceof DOMException && err.name === "NotAllowedError"
              ? "Trình duyệt chưa được cấp quyền Camera. Anh hãy cho phép Camera hoặc chọn 'Đọc Ảnh / Zalo'."
              : "Camera đang bị kẹt hoặc không phản hồi. Anh bấm 'Bật lại Camera' hoặc chọn 'Đọc Ảnh / Zalo'."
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
  }, [open, mode, cameraRetryKey, stopCamera, handleDecodedValue]);

  // Khi PWA quay lại từ nền (hoặc tắt màn hình bật lại), tự kiểm tra và phục hồi camera nếu track bị OS ngắt
  useEffect(() => {
    if (!open || mode !== "camera" || typeof document === "undefined") return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || track.readyState !== "live") {
          setCameraRetryKey((k) => k + 1);
        } else if (videoRef.current && videoRef.current.paused) {
          void videoRef.current.play().catch(() => {});
        }
      }
    };
    const onPageHide = () => {
      stopCamera();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [open, mode, stopCamera]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== "function") return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      toast.error("Thiết bị không hỗ trợ bật đèn Flash ở chế độ này.");
    }
  }, [torchOn]);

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
    <div className="fixed inset-0 z-[9999] bg-black sm:bg-slate-950/85 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-slate-950 sm:bg-white sm:dark:bg-slate-900 sm:border sm:border-slate-200 sm:dark:border-white/15 rounded-none sm:rounded-3xl shadow-2xl w-full h-[100dvh] sm:h-[85dvh] sm:max-h-[760px] sm:max-w-xl flex flex-col overflow-hidden">
        {mode === "camera" ? (
          /* FULL-SCREEN VIEWFINDER TRÊN PWA & MOBILE */
          <div className="relative flex-1 min-h-0 flex flex-col bg-black overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Top Floating Header */}
            <div className="relative z-10 shrink-0 flex items-start justify-between gap-2 px-4 pb-6 pt-[max(0.875rem,env(safe-area-inset-top))] bg-gradient-to-b from-black/80 via-black/45 to-transparent text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-500/90 text-white flex items-center justify-center shrink-0 shadow">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-black text-sm sm:text-base leading-tight truncate">{title}</h2>
                  <p className="text-[11px] text-white/80 line-clamp-1">{subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    className={`p-2 rounded-xl border transition ${
                      torchOn
                        ? "bg-amber-400 text-slate-950 border-amber-300"
                        : "bg-black/45 text-white border-white/20 hover:bg-black/65"
                    }`}
                    aria-label="Đèn Flash"
                    title="Bật / tắt đèn flash"
                  >
                    <Flashlight className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onClose();
                  }}
                  className="p-2 rounded-xl bg-black/50 hover:bg-black/75 border border-white/20 text-white"
                  aria-label="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Khung ngắm QR ở giữa full-screen */}
            <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center pointer-events-none px-6">
              {cameraReady && !cameraError && (
                <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-3xl border-2 border-teal-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                  <span className="absolute -top-1 -left-1 w-7 h-7 border-t-4 border-l-4 border-teal-300 rounded-tl-2xl" />
                  <span className="absolute -top-1 -right-1 w-7 h-7 border-t-4 border-r-4 border-teal-300 rounded-tr-2xl" />
                  <span className="absolute -bottom-1 -left-1 w-7 h-7 border-b-4 border-l-4 border-teal-300 rounded-bl-2xl" />
                  <span className="absolute -bottom-1 -right-1 w-7 h-7 border-b-4 border-r-4 border-teal-300 rounded-br-2xl" />
                  <span className="absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-bold text-white bg-black/70 border border-white/15 px-3 py-1 rounded-full">
                    Đưa mã QR vào giữa khung
                  </span>
                </div>
              )}

              {!cameraReady && !cameraError && (
                <div className="flex flex-col items-center justify-center text-white gap-3 bg-black/55 px-6 py-5 rounded-3xl border border-white/15">
                  <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
                  <span className="text-sm font-bold">Đang bật Camera toàn màn hình...</span>
                </div>
              )}

              {cameraError && (
                <div className="pointer-events-auto max-w-sm w-full p-5 rounded-3xl bg-slate-900/95 border border-white/15 text-center text-white space-y-3 shadow-2xl">
                  <p className="text-xs sm:text-sm text-amber-300 font-semibold leading-relaxed">
                    {cameraError}
                  </p>
                  <div className="flex gap-2 justify-center">
                    <button
                      type="button"
                      onClick={() => setCameraRetryKey((k) => k + 1)}
                      className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-4 h-4" /> Bật lại Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("image")}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-xs font-bold"
                    >
                      Đọc Ảnh / Zalo
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Controls + Quick Manual Input Drawer */}
            <div className="relative z-10 shrink-0 bg-gradient-to-t from-black/95 via-black/80 to-transparent px-4 pt-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2.5 text-white">
              {showManualSheet && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = manualInput.trim();
                    if (!val) return;
                    handledRef.current = false;
                    if (/^LC-/i.test(val) && !val.includes("|") && !val.includes("?")) {
                      const lcCode = val.toUpperCase();
                      if (onDetectedRef.current) {
                        onDetectedRef.current({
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
                  className="flex gap-2 bg-slate-900/95 border border-white/20 p-2 rounded-2xl"
                >
                  <input
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="Nhập mã LC-2026-... hoặc dán link QR..."
                    className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl bg-white/10 text-white placeholder:text-slate-400 border border-white/15 focus:outline-none focus:ring-2 focus:ring-teal-400"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-600 text-white text-xs font-black inline-flex items-center gap-1 shrink-0"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Mở
                  </button>
                </form>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCameraRetryKey((k) => k + 1)}
                  className="py-2.5 px-3 rounded-2xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center gap-1.5"
                  title="Khởi động lại camera nếu bị lag"
                >
                  <RefreshCw className="w-4 h-4" /> Bật lại
                </button>
                <button
                  type="button"
                  onClick={() => setMode("image")}
                  className="flex-1 py-2.5 px-3 rounded-2xl text-xs sm:text-sm font-bold bg-teal-600 hover:bg-teal-700 text-white inline-flex items-center justify-center gap-1.5 shadow"
                >
                  <ImagePlus className="w-4 h-4" /> Đọc Ảnh / Zalo
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualSheet((v) => !v)}
                  className={`py-2.5 px-3 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition ${
                    showManualSheet
                      ? "bg-white text-slate-950"
                      : "bg-white/15 hover:bg-white/25 text-white"
                  }`}
                >
                  <Keyboard className="w-4 h-4" /> Nhập mã
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* CHẾ ĐỘ ĐỌC ẢNH ZALO / NHẬP MÃ (TOÀN MÀN HÌNH TRÊN MOBILE, GỌN ĐẸP TRÊN PC) */
          <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-900">
            <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-5 pb-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] border-b border-slate-200 dark:border-white/10 bg-gradient-to-r from-teal-600/10 via-sky-500/5 to-transparent">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-black text-base sm:text-lg text-slate-900 dark:text-white truncate">
                    {title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-5 pt-3 flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMode("camera")}
                className="flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" /> Quét Camera Full Màn Hình
              </button>
              <button
                type="button"
                onClick={() => setMode("image")}
                className="flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-teal-600 text-white shadow-sm flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4" /> Đọc Ảnh / Zalo (Ctrl+V)
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-teal-500/40 hover:border-teal-500 bg-teal-50/40 dark:bg-teal-500/5 p-6 text-center transition"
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
                    <span className="text-sm font-bold text-teal-700 dark:text-teal-300">
                      Đang tìm &amp; giải mã QR trên ảnh...
                    </span>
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
                      Hoặc copy ảnh trên Zalo PC rồi bấm{" "}
                      <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 font-mono text-[11px]">
                        Ctrl + V
                      </kbd>{" "}
                      trực tiếp tại đây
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
                      if (onDetectedRef.current) {
                        onDetectedRef.current({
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
        )}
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
