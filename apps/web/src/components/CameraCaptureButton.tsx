"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được ảnh"));
    reader.readAsDataURL(file);
  });
}

export function CameraCaptureButton({
  onCapture,
  disabled,
  size = "md",
}: {
  onCapture: (dataUrl: string) => void;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camOpen, setCamOpen] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!camOpen) {
      stopStream();
      return;
    }
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
    return () => stopStream();
  }, [camOpen]);

  const handleClick = async () => {
    if (disabled) return;
    const isCoarsePointer =
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: coarse)")?.matches;

    if (isCoarsePointer || !navigator.mediaDevices?.getUserMedia) {
      inputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCamOpen(true);
    } catch {
      inputRef.current?.click();
    }
  };

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    stopStream();
    setCamOpen(false);
    onCapture(dataUrl);
  };

  const btnClass =
    size === "sm"
      ? "rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 p-2.5 cursor-pointer shrink-0 transition disabled:opacity-40"
      : "w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 hover:border-emerald-400 flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40";

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            const url = await fileToDataUrl(f);
            onCapture(url);
          } catch {
            /* ignore */
          }
        }}
      />
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={disabled}
        title="Chụp ảnh trực tiếp bằng Camera"
        className={btnClass}
      >
        <Camera
          className={
            size === "sm"
              ? "w-4 h-4 text-emerald-700"
              : "w-5 h-5 text-emerald-600 dark:text-emerald-400"
          }
        />
      </button>

      {camOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-emerald-500/40 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 text-white">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Camera className="w-4 h-4 text-emerald-400" />
                <span>Chụp ảnh gửi Agent</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  setCamOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
            </div>
            <div className="p-3 flex items-center justify-end gap-2 bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  setCamOpen(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSnap}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" /> Chụp ảnh ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
