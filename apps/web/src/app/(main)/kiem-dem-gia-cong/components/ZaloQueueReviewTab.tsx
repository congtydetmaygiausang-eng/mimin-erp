"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Factory,
  ImagePlus,
  Loader2,
  MessageSquare,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useLenhCat, type LenhCat } from "@/lib/data/lenh-cat-store";
import type { KiemDemRecord } from "@/lib/kiem-dem-gia-cong";
import { buildQrStagePatchAndRecord, type QrColorInputItem } from "@/lib/qr-gia-cong";
import {
  reconcileSlipWithOrder,
  type ZaloSlipQueueItem,
  type ZaloSlipQueueStatus,
} from "@/lib/zalo-slip-intake";
import { formatVND } from "@/lib/data/real-data";
import { logWorkflow } from "@/lib/audit-log";

interface ZaloQueueApiResponse {
  ok: boolean;
  items?: ZaloSlipQueueItem[];
  storageMode?: string;
  webhookUrl?: string;
  oaStatus?: {
    configured: boolean;
    connected: boolean;
    oaId: string | null;
    error?: string;
  };
  error?: string;
}

export function ZaloQueueReviewTab({
  onApprovedRecord,
  onPendingCountChange,
}: {
  onApprovedRecord: (
    rec: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai">
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  onPendingCountChange?: (count: number) => void;
}) {
  const { user } = useSession();
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();

  const [items, setItems] = useState<ZaloSlipQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingUpload, setSubmittingUpload] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | ZaloSlipQueueStatus>("cho_duyet");
  const [webhookUrl, setWebhookUrl] = useState("https://mimin.vn/api/zalo/webhook/");
  const [oaStatus, setOaStatus] = useState<ZaloQueueApiResponse["oaStatus"]>();
  const [noteInput, setNoteInput] = useState("");
  const [editedColorsMap, setEditedColorsMap] = useState<Record<string, QrColorInputItem[]>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/zalo/parse-slip/", { cache: "no-store" });
      const data = (await res.json()) as ZaloQueueApiResponse;
      if (data.ok && Array.isArray(data.items)) {
        setItems(data.items);
        if (onPendingCountChange) {
          onPendingCountChange(data.items.filter((i) => i.status === "cho_duyet").length);
        }
      }
      if (data.webhookUrl) setWebhookUrl(data.webhookUrl);
      if (data.oaStatus) setOaStatus(data.oaStatus);
    } catch {
      toast.error("Không tải được danh sách phiếu từ Zalo OA.");
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const handleUploadImageBlob = useCallback(
    async (file: Blob) => {
      setSubmittingUpload(true);
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Không đọc được file ảnh"));
          reader.readAsDataURL(file);
        });

        const res = await fetch("/api/zalo/parse-slip/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageDataUrl: dataUrl,
            rawText: noteInput.trim() || undefined,
            source: "manual_upload",
            zaloSenderName: user?.name ? `Upload (${user.name})` : "Upload ERP",
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          duplicate?: boolean;
          item?: ZaloSlipQueueItem;
          error?: string;
        };
        if (!data.ok || !data.item) {
          toast.error(data.error || "Không phân tích được ảnh phiếu.");
          return;
        }
        if (data.duplicate) {
          toast.info("Ảnh phiếu này đã có trong hàng đợi trước đó (chặn trùng).");
        } else {
          toast.success(
            data.item.extracted.lenhCatId
              ? `Đã đọc xong phiếu ${data.item.extracted.lenhCatId}`
              : "Đã phân tích ảnh phiếu — mời anh kiểm tra trước khi duyệt."
          );
          setNoteInput("");
        }
        await fetchQueue();
      } finally {
        setSubmittingUpload(false);
      }
    },
    [fetchQueue, noteInput, user?.name]
  );

  // Dán ảnh Ctrl+V trực tiếp từ Zalo PC
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith("image/")) {
          const blob = ci.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleUploadImageBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleUploadImageBlob]);

  const filteredItems = useMemo(
    () => (filterStatus === "all" ? items : items.filter((i) => i.status === filterStatus)),
    [items, filterStatus]
  );

  const pendingCount = useMemo(
    () => items.filter((i) => i.status === "cho_duyet").length,
    [items]
  );

  const handleDismiss = async (item: ZaloSlipQueueItem) => {
    const res = await fetch("/api/zalo/parse-slip/", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: item.id,
        status: "da_bo_qua",
        reviewedBy: user?.name || "Quản lý",
      }),
    });
    if (res.ok) {
      toast.info("Đã bỏ qua phiếu này.");
      await fetchQueue();
    }
  };

  const handleApprove = async (
    item: ZaloSlipQueueItem,
    order: LenhCat | undefined,
    reconciled: ReturnType<typeof reconcileSlipWithOrder>,
    colors: QrColorInputItem[]
  ) => {
    if (!user) {
      toast.error("Cần đăng nhập để duyệt phiếu.");
      return;
    }
    if (!order || !reconciled.matchedStage) {
      toast.error("Chưa khớp được Lệnh cắt & Công đoạn hợp lệ để cập nhật.");
      return;
    }
    if (reconciled.matchedStage.trangThaiCD === "hoan_thanh") {
      toast.warning("Khâu này đã Hoàn thành trước đó. Anh có thể bấm 'Bỏ qua' để dọn hàng đợi.");
      return;
    }

    setApprovingId(item.id);
    try {
      const built = buildQrStagePatchAndRecord({
        lc: order,
        pc: reconciled.matchedStage,
        user,
        action: "xac_nhan_nhan_hang",
        colors,
        ghiChu: item.extracted.ghiChu || item.rawText || `Duyệt phiếu Zalo (${item.id})`,
        bangChungUrl: item.imageUrl,
      });

      if (!built.ok) {
        toast.error(built.error || "Không tạo được dữ liệu cập nhật khâu.");
        return;
      }

      const ok = await capNhatCongDoan(order.id, reconciled.matchedStage.id, built.patchData);
      if (!ok) return;

      if (built.nextDsMau) {
        await suaLenhCat(order.id, { dsMau: built.nextDsMau }, user);
      }

      if (built.kiemDemRecord) {
        await onApprovedRecord(built.kiemDemRecord);
      }

      await fetch("/api/zalo/parse-slip/", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          status: "da_cap_nhat",
          reviewedBy: user.name,
          appliedKiemDemId: built.kiemDemRecord?.id,
        }),
      });

      logWorkflow(
        user,
        "approve",
        `Duyệt phiếu Zalo ${order.id} · ${reconciled.matchedStage.tenCongDoan} (${built.patchData.soLuongDatCuoi || 0} SP)`,
        order.id,
        { module: "lenh-cat" }
      ).catch(() => {});

      toast.success(
        `✅ Đã duyệt & cập nhật ${order.id} (${reconciled.matchedStage.tenCongDoan}: ${built.patchData.soLuongDatCuoi || 0} SP)`
      );
      await fetchQueue();
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Banner cấu hình Zalo OA Webhook */}
      <div className="rounded-2xl border border-sky-200 dark:border-sky-500/25 bg-sky-50/70 dark:bg-sky-950/20 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <MessageSquare className="w-4 h-4 text-sky-600" />
            <span className="text-sm font-black text-slate-900 dark:text-white">
              Zalo OA Webhook (Chạy 100% trên Vercel · 0đ VPS)
            </span>
            {oaStatus?.connected ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                ● OA Đã kết nối{oaStatus.oaId ? ` (${oaStatus.oaId})` : ""}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                Chưa nối token OA (vẫn nhận &amp; test ảnh bình thường)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Dán đường dẫn Webhook này vào trang <b>Zalo Developers → Cài đặt Webhook OA</b> để tự động nhận ảnh phiếu xưởng gửi vào OA:
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <code className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 text-xs font-mono text-sky-700 dark:text-sky-300">
              {webhookUrl}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(webhookUrl);
                toast.success("Đã copy URL Webhook Zalo OA");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 text-xs font-bold hover:bg-slate-50"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
            {!oaStatus?.connected && (
              <a
                href="/api/zalo/connect/"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Kết nối Zalo OA
              </a>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 text-xs font-bold self-start lg:self-center"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Tải lại hàng đợi
        </button>
      </div>

      {/* Hộp Test / Đọc Ảnh Phiếu trực tiếp bằng QR + AI Vision */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.03] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-600" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Đọc Ảnh Phiếu Giao Nhận (QR + AI Vision đọc chữ viết tay)
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Hỗ trợ chọn ảnh từ máy hoặc <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">Ctrl + V</kbd> ảnh chụp từ Zalo
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Tin nhắn xưởng đi kèm (nếu có, vd: thiếu 2 cái trắng)..."
            className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#11161d]"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadImageBlob(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={submittingUpload}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold disabled:opacity-60"
          >
            {submittingUpload ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Đang đọc phiếu...
              </>
            ) : (
              <>
                <ImagePlus className="w-4 h-4" /> Chọn Ảnh Phiếu / Dán Zalo
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bộ lọc trạng thái hàng đợi */}
      <div className="flex items-center gap-2 flex-wrap">
        {(
          [
            { key: "cho_duyet", label: `Chờ duyệt (${pendingCount})` },
            { key: "da_cap_nhat", label: "Đã duyệt cập nhật" },
            { key: "da_bo_qua", label: "Đã bỏ qua" },
            { key: "all", label: `Tất cả (${items.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilterStatus(t.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              filterStatus === t.key
                ? "bg-slate-900 dark:bg-teal-600 text-white"
                : "bg-white dark:bg-white/5 border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Danh sách Split View */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-8 text-center space-y-2">
          <ClipboardPaste className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-600 dark:text-slate-300">
            Chưa có phiếu nào trong mục này
          </div>
          <p className="text-xs text-slate-400">
            Anh có thể bấm nút <b>Chọn Ảnh Phiếu / Dán Zalo</b> ở trên (hoặc bấm Ctrl+V ảnh mẫu LC-2026-0426) để kiểm tra khả năng đọc phiếu ngay.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const matchedOrder = item.extracted.lenhCatId
              ? dsLenhCat.find(
                  (x) => x.id.toUpperCase() === item.extracted.lenhCatId?.toUpperCase()
                )
              : undefined;
            const liveReconciled = reconcileSlipWithOrder({
              qrDetectedUrl: item.qrDetectedUrl,
              aiExtracted: item.extracted,
              rawText: item.rawText,
              order: matchedOrder,
            });
            const effectiveColors = editedColorsMap[item.id] || liveReconciled.colors;
            const totalDat = effectiveColors.reduce((s, c) => s + c.slDat, 0);
            const totalLoi = effectiveColors.reduce((s, c) => s + c.slLoi, 0);

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.03] overflow-hidden shadow-sm grid grid-cols-1 lg:grid-cols-12"
              >
                {/* Cột trái: Ảnh phiếu gốc + nguồn Zalo */}
                <div className="lg:col-span-4 p-4 bg-slate-50 dark:bg-white/[0.02] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-500">{item.id}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-white/10 font-bold text-[10px]">
                      {item.source === "zalo_oa" ? "Zalo OA" : "Upload ERP"}
                    </span>
                  </div>
                  {item.imageUrl ? (
                    <a href={item.imageUrl} target="_blank" rel="noreferrer" className="block">
                      <img
                        src={item.imageUrl}
                        alt="Ảnh phiếu giao hàng"
                        className="w-full max-h-60 object-contain rounded-xl border border-slate-200 dark:border-white/10 bg-white"
                      />
                    </a>
                  ) : (
                    <div className="h-28 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">
                      Tin nhắn chữ (không kèm ảnh)
                    </div>
                  )}
                  {item.rawText && (
                    <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-300">
                      <b>Tin nhắn:</b> {item.rawText}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {item.qrSigValid ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 font-bold">
                        <QrCode className="w-3 h-3" /> QR Hợp lệ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 font-bold">
                        <Sparkles className="w-3 h-3" /> AI Vision ({Math.round((item.extracted.confidence || 0) * 100)}%)
                      </span>
                    )}
                    {item.zaloSenderName && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-200 font-medium">
                        {item.zaloSenderName}
                      </span>
                    )}
                  </div>
                </div>

                {/* Cột phải: Kết quả khớp Lệnh cắt & Duyệt */}
                <div className="lg:col-span-8 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-black font-mono text-amber-700 dark:text-amber-300">
                          {item.extracted.lenhCatId || "Chưa nhận diện LC"}
                        </span>
                        {matchedOrder && (
                          <span className="text-sm font-bold text-slate-800 dark:text-white">
                            · [{matchedOrder.maSP}] {matchedOrder.tenSP}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <Factory className="w-3.5 h-3.5 text-teal-600" />
                        <span>
                          Khâu:{" "}
                          <b>
                            {liveReconciled.matchedStage?.tenCongDoan ||
                              item.extracted.stageLabel ||
                              "—"}
                          </b>
                        </span>
                        <span>·</span>
                        <span>
                          Xưởng:{" "}
                          <b>
                            {liveReconciled.matchedStage?.nguoiTen ||
                              item.extracted.tenXuong ||
                              item.extracted.maXuong ||
                              "—"}
                          </b>
                        </span>
                        {item.extracted.donGiaVietTay ? (
                          <>
                            <span>·</span>
                            <span className="text-blue-700 font-bold">
                              Viết tay: {formatVND(item.extracted.donGiaVietTay)}/SP
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        item.status === "da_cap_nhat"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : item.status === "da_bo_qua"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-500/15 text-amber-700"
                      }`}
                    >
                      {item.status === "da_cap_nhat"
                        ? "Đã cập nhật"
                        : item.status === "da_bo_qua"
                          ? "Đã bỏ qua"
                          : "Chờ duyệt"}
                    </span>
                  </div>

                  {liveReconciled.warnings.length > 0 && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 p-2.5 space-y-1">
                      {liveReconciled.warnings.map((w, idx) => (
                        <div key={idx} className="text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" /> {w}
                        </div>
                      ))}
                    </div>
                  )}

                  {effectiveColors.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {effectiveColors.map((c) => (
                        <div
                          key={c.mauIdx}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                              {c.mau}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Định mức: {c.tranSL} {c.slLoi > 0 ? `· Lỗi: ${c.slLoi}` : ""}
                            </div>
                          </div>
                          {item.status === "cho_duyet" ? (
                            <input
                              type="number"
                              min={0}
                              max={c.tranSL || 99999}
                              value={c.slDat}
                              onChange={(e) => {
                                const val = Math.max(0, Math.round(Number(e.target.value)));
                                setEditedColorsMap((prev) => {
                                  const base = prev[item.id] || effectiveColors;
                                  return {
                                    ...prev,
                                    [item.id]: base.map((x) =>
                                      x.mauIdx === c.mauIdx
                                        ? { ...x, slDat: val, slLoi: Math.max(0, x.tranSL - val) }
                                        : x
                                    ),
                                  };
                                });
                              }}
                              className="w-20 px-2 py-1 text-xs font-bold text-right rounded-lg border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-800"
                            />
                          ) : (
                            <span className="text-xs font-black text-emerald-700">{c.slDat} SP</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {item.extracted.ghiChu && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <b>Ghi chú AI đọc được:</b> {item.extracted.ghiChu}
                    </div>
                  )}

                  {item.status === "cho_duyet" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-white/10">
                      <div className="text-xs text-slate-500">
                        Tổng duyệt: <b className="text-emerald-700">{totalDat} Đạt</b>
                        {totalLoi > 0 && <b className="text-rose-600 ml-2">{totalLoi} Lỗi</b>}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDismiss(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Bỏ qua
                        </button>
                        <button
                          type="button"
                          disabled={
                            approvingId === item.id ||
                            !matchedOrder ||
                            !liveReconciled.matchedStage ||
                            liveReconciled.matchedStage.trangThaiCD === "hoan_thanh"
                          }
                          onClick={() =>
                            void handleApprove(item, matchedOrder, liveReconciled, effectiveColors)
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm disabled:opacity-50"
                        >
                          {approvingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : liveReconciled.eligibleForAutoApply ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Duyệt &amp; Cập Nhật Lệnh Cắt
                        </button>
                      </div>
                    </div>
                  )}

                  {item.status === "da_cap_nhat" && item.reviewedBy && (
                    <div className="text-xs text-emerald-700 flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt bởi {item.reviewedBy}
                      {item.appliedKiemDemId ? ` · Phiếu kiểm đếm ${item.appliedKiemDemId}` : ""}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
