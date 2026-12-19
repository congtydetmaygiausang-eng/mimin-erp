"use client";

import { useEffect } from "react";
import { toast } from "sonner";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const clearStaleServiceWorkers = async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map((registration) => registration.unregister())
      );
    };

    if (process.env.NODE_ENV !== "production") {
      clearStaleServiceWorkers().catch(() => undefined);
      return;
    }

    // Khi có bản Service Worker mới giành quyền điều khiển (deploy mới lên
    // main), tự reload 1 lần để lấy đúng bản JS mới nhất. Không có đoạn này
    // thì app đã cài vào màn hình chính (mở lại từ icon, ít khi đóng hẳn) sẽ
    // kẹt mãi ở bản JS cũ nạp từ lần mở trước, trong khi vào bằng trình duyệt
    // (luôn tải trang mới hoàn toàn) thì thấy tính năng mới nhất - đây chính
    // là nguyên nhân "vào app thấy thiếu tính năng so với vào trình duyệt".
    let reloadedForUpdate = false;
    const isStandalonePWA = () =>
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

    const applyLatestBuildReload = async (versionTag?: string) => {
      if (reloadedForUpdate) return;
      reloadedForUpdate = true;
      try {
        const tag = versionTag || "sw-update";
        const lastTag = sessionStorage.getItem("mimin_pwa_auto_reloaded");
        if (lastTag === tag) {
          toast.info("Có bản cập nhật hệ thống mới!", {
            description: "Bấm Tải lại trang để dùng phiên bản mới nhất.",
            action: { label: "Tải lại trang", onClick: () => window.location.reload() },
            duration: Infinity,
            id: "pwa-update-toast",
          });
          return;
        }
        sessionStorage.setItem("mimin_pwa_auto_reloaded", tag);
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {}
      toast.success("Đang cập nhật phiên bản mới nhất từ mimin.vn...", { duration: 1500, id: "pwa-update-toast" });
      setTimeout(() => window.location.reload(), 300);
    };

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (isStandalonePWA()) {
        void applyLatestBuildReload();
      } else {
        if (reloadedForUpdate) return;
        reloadedForUpdate = true;
        toast.info("Có bản cập nhật hệ thống mới!", {
          description: "Bản vá tính năng mới đã sẵn sàng.",
          action: { label: "Tải lại trang", onClick: () => window.location.reload() },
          duration: Infinity,
          id: "pwa-update-toast",
        });
      }
    });

    const onVisibilityResume = () => {
      if (document.visibilityState !== "visible") return;
      window.dispatchEvent(new CustomEvent("mimin:pwa-resume"));
      void checkVersion();
      navigator.serviceWorker.getRegistration().then((reg) => reg?.update().catch(() => undefined)).catch(() => undefined);
    };

    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          console.log("✓ MIMIN ERP Service Worker registered:", reg.scope);
        })
        .catch((err) => {
          console.warn("Service Worker registration failed:", err);
        });
    };

    // PWA Force Update qua file version.json
    let currentVersion: string | null = null;
    const checkVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const latestVersion = data.version?.toString();

        if (latestVersion) {
          if (!currentVersion) {
            currentVersion = latestVersion;
          } else if (currentVersion !== latestVersion) {
            console.log(`[PWA] Phiên bản mới được phát hiện: ${latestVersion} (hiện tại: ${currentVersion}).`);
            currentVersion = latestVersion;
            if (isStandalonePWA()) {
              void applyLatestBuildReload(latestVersion);
            } else {
              toast.info("Có bản cập nhật hệ thống mới!", {
                description: "Bản vá tính năng mới đã sẵn sàng.",
                action: { label: "Tải lại trang", onClick: () => window.location.reload() },
                duration: Infinity,
                id: "pwa-update-toast",
              });
            }
          }
        }
      } catch {
        // Bỏ qua nếu lỗi mạng (offline)
      }
    };

    // Định kỳ kiểm tra mỗi 5 phút & mỗi lần mở lại app từ nền để không kẹt bản cũ
    const versionInterval = setInterval(checkVersion, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", onVisibilityResume);
    checkVersion();

    if (document.readyState === "complete") {
      onLoad();
    } else {
      window.addEventListener("load", onLoad);
    }

    return () => {
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", onVisibilityResume);
      clearInterval(versionInterval);
    };
  }, []);
  return null;
}
