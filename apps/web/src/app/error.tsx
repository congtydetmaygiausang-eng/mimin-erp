"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";

function isChunkLikeError(error: Error | undefined): boolean {
  const msg = String(error?.message || "");
  const name = String(error?.name || "");
  return (
    name === "ChunkLoadError" ||
    msg.includes("Loading chunk") ||
    msg.includes("dynamically imported module") ||
    msg.includes("Unexpected token") ||
    msg.includes("is not valid JSON")
  );
}

async function clearCacheAndReload() {
  try {
    sessionStorage.removeItem("mimin_auto_chunk_heal");
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // ignore
  }
  window.location.reload();
}

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[RootError]", error);
  }, [error]);

  const chunkErr = isChunkLikeError(error);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-lg w-full text-center rounded-2xl border border-rose-500/20 bg-white dark:bg-slate-900 p-6 md:p-8 shadow-xl">
        <div className="w-14 h-14 rounded-full bg-rose-500/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-7 h-7 text-rose-600" />
        </div>
        <h2 className="text-lg font-bold mb-2">
          {chunkErr ? "Hệ thống vừa có bản cập nhật mới" : "Đã xảy ra lỗi hiển thị"}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
          {chunkErr
            ? "Phiên bản cũ trong bộ nhớ đệm cần được làm mới để tiếp tục."
            : error?.message || "Ứng dụng gặp sự cố tạm thời."}
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          {!chunkErr && (
            <button
              type="button"
              onClick={reset}
              className="btn-secondary text-sm inline-flex items-center gap-1.5 px-4 py-2"
            >
              <RefreshCw className="w-4 h-4" /> Thử lại
            </button>
          )}
          <button
            type="button"
            onClick={() => void clearCacheAndReload()}
            className="btn-primary text-sm inline-flex items-center gap-1.5 px-4 py-2 font-medium"
          >
            <Trash2 className="w-4 h-4" /> Làm mới &amp; tải lại
          </button>
        </div>
      </div>
    </div>
  );
}
