"use client";

import { useEffect } from "react";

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

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <html lang="vi">
      <body className="min-h-screen flex items-center justify-center p-4 bg-slate-50 text-slate-900 font-sans">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xl">
          <h2 className="text-lg font-bold mb-2">Hệ thống cần tải lại trang</h2>
          <p className="text-sm text-slate-600 mb-4">
            {error?.message || "Ứng dụng vừa cập nhật phiên bản mới hoặc mất kết nối tạm thời."}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void clearCacheAndReload()}
              className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold py-2.5 px-4 text-sm cursor-pointer"
            >
              Xóa bộ nhớ đệm &amp; tải lại
            </button>
            <button
              type="button"
              onClick={() => reset()}
              className="w-full rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium py-2 px-4 text-sm cursor-pointer"
            >
              Thử lại ngay
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
