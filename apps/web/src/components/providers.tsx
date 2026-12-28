"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { SessionProvider } from "@/components/session-provider";
import { PhanCongProvider } from "@/lib/data/cong-no-store";
import { KhoProvider } from "@/lib/data/kho-store";
import { PWAInstallPrompt } from "@/components/PWAInstallPrompt";
import { LegalConsentGate } from "@/components/legal/LegalConsentGate";
import { NotificationProvider } from "@/lib/notification-store";
import { GiaCongProvider } from "@/lib/data/gia-cong-store";
import { KHSXProvider } from "@/lib/data/khsx-store";
import { GiaoHangProvider } from "@/lib/data/giao-hang-store";
import { DoiSoatProvider } from "@/lib/data/doi-soat-store";
import { HoanThienProvider } from "@/lib/data/hoan-thien-store";
import { KhoMobileProvider } from "@/lib/data/kho-mobile-store";
import { NhanSuProvider } from "@/lib/data/nhan-su-store";
import { NhaCungCapProvider } from "@/lib/data/nha-cung-cap-store";
import { DoiTacProvider } from "@/lib/data/doi-tac-store";
import { KhachHangProvider } from "@/lib/data/khach-hang-store";
import { QCProvider } from "@/lib/data/qc-store";
import { LenhCatProvider } from "@/lib/data/lenh-cat-store";
import { DanhMucSPProvider } from "@/lib/data/danh-muc-sp-store";
import { CongNhanGiaCongProvider } from "@/lib/data/cong-nhan-gia-cong";
import { DonHangProvider } from "@/lib/data/don-hang-store";
import { GioHangProvider } from "@/lib/data/gio-hang-store";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { VatTuDatSanXuatProvider } from "@/lib/data/vat-tu-dat-san-xuat-store";
import { PhieuDatNccProvider } from "@/lib/data/phieu-dat-ncc-store";
import { WorkspaceProvider } from "@/lib/workspace-context";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Ẩn splash loader mượt mà khi React đã mount hoàn tất
    if (typeof window !== "undefined") {
      (window as unknown as { __miminHydrated?: boolean }).__miminHydrated = true;
      try { sessionStorage.removeItem("mimin_auto_chunk_heal"); } catch {}
      const splash = document.getElementById("mimin-root-splash");
      if (splash) {
        splash.style.opacity = "0";
        setTimeout(() => splash.remove(), 280);
      }
    }
  }, []);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <ErrorBoundary>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <PhanCongProvider>
            <KhoProvider>
              <GiaCongProvider>
                <KHSXProvider>
                  <GiaoHangProvider>
                    <DoiSoatProvider>
                      <HoanThienProvider>
                        <KhoMobileProvider>
                          <NhanSuProvider>
                            <NhaCungCapProvider>
                              <KhachHangProvider>
                                <DoiTacProvider>
                                  <QCProvider>
                                    <LenhCatProvider>
                                      <DanhMucSPProvider>
                                        <CongNhanGiaCongProvider>
                                          <DonHangProvider>
                                            <VatTuDatSanXuatProvider>
                                            <WorkspaceProvider>
                                            <PhieuDatNccProvider>
                                            <GioHangProvider>
                                              <NotificationProvider>
                                                <ErrorBoundary>
                                                  {children}
                                                  <LegalConsentGate />
                                                  <PWAInstallPrompt />
                                                  <Toaster
                                                    position="top-right"
                                                    richColors
                                                    closeButton
                                                    toastOptions={{
                                                      duration: 3000,
                                                    }}
                                                  />
                                                </ErrorBoundary>
                                              </NotificationProvider>
                                            </GioHangProvider>
                                            </PhieuDatNccProvider>
                                            </WorkspaceProvider>
                                            </VatTuDatSanXuatProvider>
                                          </DonHangProvider>
                                        </CongNhanGiaCongProvider>
                                      </DanhMucSPProvider>
                                    </LenhCatProvider>
                                  </QCProvider>
                                </DoiTacProvider>
                              </KhachHangProvider>
                            </NhaCungCapProvider>
                          </NhanSuProvider>
                        </KhoMobileProvider>
                      </HoanThienProvider>
                    </DoiSoatProvider>
                  </GiaoHangProvider>
                </KHSXProvider>
              </GiaCongProvider>
            </KhoProvider>
          </PhanCongProvider>
        </SessionProvider>
      </QueryClientProvider>
    </ThemeProvider>
    </ErrorBoundary>
  );
}
