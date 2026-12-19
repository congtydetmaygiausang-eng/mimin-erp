"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { authFetch } from "@/lib/auth-fetch";
import { useSession } from "@/components/session-provider";
import { VAPID_PUBLIC_KEY } from "@/lib/push-vapid";
import {
  applicationServerKeysMatch,
  resolveEffectivePushEnabled,
  urlBase64ToUint8Array,
  withTimeout,
  type BrowserNotificationPermission,
} from "@/lib/push-subscription-helpers";
import { toast } from "sonner";

const SW_READY_TIMEOUT_MS = 2500;
const PUSH_ACTION_TIMEOUT_MS = 4500;
const SERVER_SYNC_TIMEOUT_MS = 4000;

function readNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

async function resolveSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const existing = await withTimeout(navigator.serviceWorker.getRegistration(), 1000, undefined);
    if (existing?.active) return existing;
    if (existing) {
      const readyExisting = await withTimeout(navigator.serviceWorker.ready, SW_READY_TIMEOUT_MS, null);
      return readyExisting || existing;
    }
    return await withTimeout(navigator.serviceWorker.ready, SW_READY_TIMEOUT_MS, null);
  } catch {
    return null;
  }
}

export function NotificationToggle() {
  const { user } = useSession();
  const [isSupported, setIsSupported] = useState(true);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const togglingRef = useRef(false);
  const lastSyncedEndpointRef = useRef<string>("");

  const publishPushState = useCallback((enabled: boolean) => {
    try {
      localStorage.setItem("mimin_notifications_enabled", enabled ? "true" : "false");
    } catch {}
    setIsSubscribed(enabled);
    window.dispatchEvent(
      new CustomEvent("mimin_push_state_changed", { detail: { isSubscribed: enabled } })
    );
  }, []);

  const syncSubscriptionToServer = useCallback(
    async (pushSubscription: PushSubscription) => {
      const subscriptionJson = pushSubscription.toJSON();
      const endpoint = subscriptionJson.endpoint || pushSubscription.endpoint;
      const authKey = subscriptionJson.keys?.auth || "";
      const p256dhKey = subscriptionJson.keys?.p256dh || "";
      if (!endpoint || !authKey || !p256dhKey) return;

      // Đồng bộ trực tiếp lên Supabase trước (hoạt động nhanh & ổn định kể cả Static Export)
      if (supabase) {
        const { error } = await withTimeout(
          Promise.resolve(
            supabase.from("push_subscriptions").upsert(
              {
                user_name: user?.name || user?.email || "user",
                user_id: user?.id || null,
                user_email: user?.email?.toLowerCase() || null,
                ma_nv: user?.maNV || null,
                endpoint,
                auth_key: authKey,
                p256dh_key: p256dhKey,
                updated_at: new Date().toISOString(),
              } as any,
              { onConflict: "endpoint" }
            )
          ),
          SERVER_SYNC_TIMEOUT_MS,
          { error: { message: "timeout" } } as any
        );
        if (!error) return;
      }

      // Fallback API route (khi chạy môi trường có Next.js server routes)
      await withTimeout(
        authFetch("/api/notifications/subscribe/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint, authKey, p256dhKey }),
        }).catch(() => null),
        SERVER_SYNC_TIMEOUT_MS,
        null
      );
    },
    [user?.id, user?.email, user?.maNV, user?.name]
  );

  const removeSubscriptionFromServer = useCallback(async (endpoint: string) => {
    if (!endpoint) return;
    await Promise.allSettled([
      supabase
        ? withTimeout(
            Promise.resolve(supabase.from("push_subscriptions").delete().eq("endpoint", endpoint)),
            SERVER_SYNC_TIMEOUT_MS,
            null
          )
        : Promise.resolve(null),
      withTimeout(
        authFetch("/api/notifications/subscribe/", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        }).catch(() => null),
        SERVER_SYNC_TIMEOUT_MS,
        null
      ),
    ]);
  }, []);

  const checkSubscriptionStatus = useCallback(async () => {
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        setIsSupported(false);
        return;
      }
      setIsSupported(true);

      const permission = readNotificationPermission();
      const localFlag = localStorage.getItem("mimin_notifications_enabled");

      if (permission !== "granted") {
        publishPushState(false);
        return;
      }

      // Hiển thị trạng thái tức thì dựa theo localFlag + permission ngay trước khi chờ ServiceWorker
      const optimisticEnabled = resolveEffectivePushEnabled({
        localFlag,
        permission,
        hasPushSubscription: false,
      });
      setIsSubscribed(optimisticEnabled);
      window.dispatchEvent(
        new CustomEvent("mimin_push_state_changed", { detail: { isSubscribed: optimisticEnabled } })
      );

      const swSupported = "serviceWorker" in navigator && "PushManager" in window;
      if (!swSupported) {
        publishPushState(localFlag === "true");
        return;
      }

      const reg = await resolveSwRegistration();
      const subscription = reg?.pushManager
        ? await withTimeout(reg.pushManager.getSubscription(), 1500, null)
        : null;

      // Nếu user đã chủ động Tắt trên máy này nhưng trình duyệt vẫn sót sub cũ -> dọn ngầm để đồng bộ thật
      if (localFlag === "false" && subscription) {
        const endpoint = subscription.endpoint;
        void Promise.allSettled([
          withTimeout(subscription.unsubscribe().catch(() => false), 2000, false),
          removeSubscriptionFromServer(endpoint),
        ]);
        publishPushState(false);
        return;
      }

      const active = resolveEffectivePushEnabled({
        localFlag,
        permission,
        hasPushSubscription: Boolean(subscription),
      });
      publishPushState(active);

      if (active && subscription && user?.id && lastSyncedEndpointRef.current !== `${user.id}:${subscription.endpoint}`) {
        lastSyncedEndpointRef.current = `${user.id}:${subscription.endpoint}`;
        void syncSubscriptionToServer(subscription);
      }
    } catch (err) {
      console.error("Lỗi khi kiểm tra thông báo:", err);
    }
  }, [publishPushState, removeSubscriptionFromServer, syncSubscriptionToServer, user?.id]);

  useEffect(() => {
    void checkSubscriptionStatus();
  }, [checkSubscriptionStatus]);

  const subscribeToPush = useCallback(async () => {
    if (togglingRef.current) return;
    togglingRef.current = true;
    setIsToggling(true);
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        toast.error("Trình duyệt không hỗ trợ thông báo.");
        return;
      }

      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();

      if (permission !== "granted") {
        publishPushState(false);
        toast.error("Trình duyệt đang chặn thông báo!", {
          description:
            "Vui lòng bấm vào biểu tượng 🔒 ở góc trái thanh địa chỉ (URL), chọn 'Cho phép' (Allow) mục Thông báo rồi thử lại.",
        });
        return;
      }

      // Cập nhật UI ngay sau khi trình duyệt đã cấp quyền, không bắt user đợi lâu nếu SW/network chậm
      let pushSubscription: PushSubscription | null = null;
      const canWebPush = "serviceWorker" in navigator && "PushManager" in window;

      if (canWebPush) {
        const registration = await resolveSwRegistration();
        if (registration?.pushManager) {
          const existingSub = await withTimeout(
            registration.pushManager.getSubscription(),
            1500,
            null
          );

          if (
            existingSub &&
            applicationServerKeysMatch(existingSub.options?.applicationServerKey, VAPID_PUBLIC_KEY)
          ) {
            // Tái sử dụng subscription hợp lệ ngay lập tức, tránh unsubscribe/subscribe gây chậm
            pushSubscription = existingSub;
          } else {
            if (existingSub) {
              await withTimeout(existingSub.unsubscribe().catch(() => false), 2000, false);
            }
            pushSubscription = await withTimeout(
              registration.pushManager
                .subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
                })
                .catch((err) => {
                  console.warn("[NotificationToggle] PushManager subscribe fallback:", err);
                  return null;
                }),
              PUSH_ACTION_TIMEOUT_MS,
              null
            );
          }
        }
      }

      publishPushState(true);
      if (pushSubscription) {
        lastSyncedEndpointRef.current = `${user?.id || "anon"}:${pushSubscription.endpoint}`;
        // Đồng bộ lên Supabase ở background để không khóa nút UI
        void syncSubscriptionToServer(pushSubscription);
      }

      toast.success("Đã bật thông báo thành công!");
    } catch (err: any) {
      console.error("Lỗi đăng ký thông báo:", err);
      toast.error(`Không thể bật thông báo: ${err?.message || "Vui lòng thử lại"}`);
    } finally {
      togglingRef.current = false;
      setIsToggling(false);
    }
  }, [publishPushState, syncSubscriptionToServer, user?.id]);

  const unsubscribeFromPush = useCallback(async () => {
    if (togglingRef.current) return;
    togglingRef.current = true;
    setIsToggling(true);
    try {
      // Phản hồi UI + lưu localStorage ngay lập tức (< 10ms)
      lastSyncedEndpointRef.current = "";
      publishPushState(false);
      toast.success("Đã tắt thông báo.");

      // Dọn PushSubscription + xóa endpoint trên server ở chế độ song song không chặn nút
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        const registration = await resolveSwRegistration();
        const subscription = registration?.pushManager
          ? await withTimeout(registration.pushManager.getSubscription(), 1500, null)
          : null;

        if (subscription) {
          const endpoint = subscription.endpoint;
          void Promise.allSettled([
            removeSubscriptionFromServer(endpoint),
            withTimeout(subscription.unsubscribe().catch(() => false), 2500, false),
          ]);
        }
      }
    } catch (err) {
      console.error("Lỗi huỷ đăng ký thông báo:", err);
    } finally {
      togglingRef.current = false;
      setIsToggling(false);
    }
  }, [publishPushState, removeSubscriptionFromServer]);

  const toggleHandlersRef = useRef({
    isSubscribed,
    subscribeToPush,
    unsubscribeFromPush,
  });
  toggleHandlersRef.current = { isSubscribed, subscribeToPush, unsubscribeFromPush };

  useEffect(() => {
    const onToggle = () => {
      if (toggleHandlersRef.current.isSubscribed) {
        void toggleHandlersRef.current.unsubscribeFromPush();
      } else {
        void toggleHandlersRef.current.subscribeToPush();
      }
    };
    window.addEventListener("mimin_trigger_push_toggle", onToggle);
    return () => window.removeEventListener("mimin_trigger_push_toggle", onToggle);
  }, []);

  if (!isSupported) return null;

  return (
    <button
      type="button"
      onClick={isSubscribed ? unsubscribeFromPush : subscribeToPush}
      disabled={isToggling}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold backdrop-blur-md border transition-all shadow-xs cursor-pointer disabled:opacity-75 ${
        isSubscribed
          ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/30 hover:bg-emerald-500/30"
          : "bg-white/10 text-white/90 border-white/20 hover:bg-white/20"
      }`}
      title={isSubscribed ? "Đang bật thông báo đẩy về thiết bị" : "Bật thông báo đẩy về thiết bị"}
    >
      {isToggling ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : isSubscribed ? (
        <>
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
          </span>
          <Bell className="w-3.5 h-3.5 text-emerald-300" />
        </>
      ) : (
        <BellOff className="w-3.5 h-3.5 text-white/70" />
      )}
      <span className="hidden sm:inline">
        {isSubscribed ? "Thông báo: Bật" : "Bật thông báo"}
      </span>
    </button>
  );
}
