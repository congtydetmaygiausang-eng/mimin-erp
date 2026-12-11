"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { SanPham } from "@/lib/data/danh-muc-sp-store";
import { LOAI_SP_LABELS } from "@/lib/data/lenh-cat-store";
import { resolveProductDisplayMedia } from "./product-media-utils";

interface ZaloStatusResponse {
  configured: boolean;
  missingVars?: string[];
  connected: boolean;
  oaId?: string | null;
  tokenExpiresAt?: string | null;
  callbackUrl?: string;
}

interface ZaloSyncModalProps {
  sp: SanPham | null;
  tonKhoTong?: number;
  onClose: () => void;
}

export default function ZaloSyncModal({
  sp,
  tonKhoTong,
  onClose,
}: ZaloSyncModalProps) {
  const [status, setStatus] = useState<ZaloStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [title, setTitle] = useState("");
  const [giaSi, setGiaSi] = useState("");
  const [giaLe, setGiaLe] = useState("");
  const [moTa, setMoTa] = useState("");
  const [includeColorGallery, setIncludeColorGallery] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [publishedId, setPublishedId] = useState<string | null>(null);

  const [copiedApi, setCopiedApi] = useState(false);

  const media = useMemo(() => resolveProductDisplayMedia(sp), [sp]);

  useEffect(() => {
    if (!sp) return;
    setLoadingStatus(true);
    setPublishedId(null);
    setCopiedApi(false);
    fetch("/api/zalo/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: ZaloStatusResponse) => setStatus(d))
      .catch(() => setStatus(null))
      .finally(() => setLoadingStatus(false));

    const loaiLabel = LOAI_SP_LABELS[sp.loaiSP] || String(sp.loaiSP || "");
    const ma = sp.maSP || sp.id;
    setTitle(`[${ma}] ${sp.tenSP}`.slice(0, 150));
    setGiaSi(sp.giaBanSi ? String(sp.giaBanSi) : "");
    setGiaLe(sp.giaBanLe ? String(sp.giaBanLe) : "");
    const autoDesc = [
      sp.chatLieu ? `Chất liệu: ${sp.chatLieu}` : "",
      sp.tiLeSize ? `Size/Ri: ${sp.tiLeSize}` : "",
      sp.dsMau?.length ? `Bảng màu (${sp.dsMau.length} màu): ${sp.dsMau.map((m) => m.ten).join(", ")}` : "",
      sp.ghiChu || "",
    ]
      .filter(Boolean)
      .join(" | ");
    setMoTa(autoDesc || `${loaiLabel} sản xuất trực tiếp tại xưởng POLOMIMIN.`);
    setIncludeColorGallery(true);
  }, [sp]);

  if (!sp) return null;

  const loaiLabel = LOAI_SP_LABELS[sp.loaiSP] || String(sp.loaiSP || "");
  const effectiveStock =
    tonKhoTong !== undefined
      ? tonKhoTong
      : (sp.dsMau || []).reduce((sum, m) => sum + (Number(m.soLuongKho) || 0), 0);

  const handlePublish = async () => {
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề bài viết Zalo.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        maSP: sp.maSP || sp.id,
        tenSP: title.trim(),
        loaiSP: loaiLabel,
        moTa: moTa.trim(),
        gia: Number(giaSi) || undefined,
        giaLe: Number(giaLe) || undefined,
        soLuongTon: effectiveStock,
        hinhAnhUrl: media.coverImage || sp.hinhAnh,
        chiTietMau: includeColorGallery
          ? (sp.dsMau || []).map((m) => ({ tenMau: m.ten, anhUrl: m.img }))
          : [],
      };
      const r = await fetch("/api/zalo/post-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await r.json().catch(() => ({}))) as {
        ok?: boolean;
        articleId?: string;
        error?: string;
      };
      if (!r.ok || !json.ok) {
        toast.error(json.error || "Không đăng được bài lên Zalo OA.");
        return;
      }
      setPublishedId(json.articleId || "OK");
      toast.success("Đã đăng bài sản phẩm lên Zalo OA POLOMIMIN thành công!");
    } catch (err) {
      toast.error(`Lỗi kết nối: ${(err as Error)?.message || "Không xác định"}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(sp)}
      onClose={onClose}
      maxWidth="2xl"
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Đăng Bài Sản Phẩm Sang Zalo OA
            </div>
            <div className="text-xs font-normal text-slate-500">
              Article API v2.0 • {sp.maSP || sp.id} — {sp.tenSP}
            </div>
          </div>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Trạng thái kết nối Zalo OA */}
        {loadingStatus ? (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Đang kiểm tra trạng thái kết nối Zalo OA...
          </div>
        ) : status && !status.configured ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/30 p-3.5 text-xs text-rose-800 dark:text-rose-200 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Chưa cài khóa ứng dụng Zalo trên server
            </div>
            <div>
              Vui lòng thêm các biến sau vào <strong>Vercel Environment Variables</strong>:{" "}
              <code>{status.missingVars?.join(", ")}</code> và{" "}
              <code>ZALO_OA_CALLBACK_URL</code> = <code>{status.callbackUrl}</code>.
            </div>
          </div>
        ) : status && !status.connected ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="space-y-0.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Zalo OA chưa cấp quyền cho web
              </div>
              <div>Bấm Kết nối để đăng nhập quản trị OA POLOMIMIN và cấp quyền đăng bài.</div>
            </div>
            <a
              href="/api/zalo/connect"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Kết nối Zalo OA
            </a>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500/30 p-3 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>
                Đã kết nối Zalo OA POLOMIMIN{status?.oaId ? ` (OA ID: ${status.oaId})` : ""}
              </span>
            </div>
            <a
              href="/api/zalo/connect"
              className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
            >
              Cấp quyền lại
            </a>
          </div>
        )}

        {/* Xem trước ảnh bìa + thông tin nhanh */}
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-3 bg-slate-50/70 dark:bg-white/[0.03]">
          {media.coverImage ? (
            <img
              src={media.coverImage}
              alt={sp.tenSP}
              className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
              {sp.maSP || sp.id}
            </div>
          )}
          <div className="min-w-0 flex-1 text-xs space-y-1">
            <div className="font-bold text-slate-900 dark:text-white">
              {sp.tenSP} ({loaiLabel})
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              Tồn kho: <strong>{effectiveStock.toLocaleString("vi-VN")} SP</strong> •{" "}
              Bảng màu: <strong>{sp.dsMau?.length || 0} màu</strong>
            </div>
            <div className="text-[11px] text-sky-700 dark:text-sky-400 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Sẽ đăng thành bài viết Article mới trên trang Zalo OA (kèm chữ ký bảo mật appsecret_proof)
            </div>
          </div>
        </div>

        {/* Form tùy chỉnh bài viết */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Tiêu đề bài viết trên Zalo OA (tối đa 150 ký tự)
            </label>
            <input
              type="text"
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Giá sỉ hiển thị (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                value={giaSi}
                onChange={(e) => setGiaSi(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Giá lẻ tham khảo (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                value={giaLe}
                onChange={(e) => setGiaLe(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Nội dung mô tả sản phẩm gửi sang Zalo
            </label>
            <textarea
              rows={3}
              value={moTa}
              onChange={(e) => setMoTa(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
          </div>

          {(sp.dsMau?.length || 0) > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeColorGallery}
                onChange={(e) => setIncludeColorGallery(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-sky-600"
              />
              <span>
                Đính kèm tối đa 5 ảnh màu sản phẩm vào nội dung bài viết (tự upload ảnh công khai nếu cần)
              </span>
            </label>
          )}
        </div>

        {publishedId && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2 overflow-hidden">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div>Đăng bài lên Zalo OA thành công! Mã bài viết / token từ Zalo:</div>
              <div className="font-mono font-bold break-all mt-0.5">{publishedId}</div>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              API Đồng Bộ Zalo Mini App Shop (Realtime)
            </div>
            <div className="font-mono truncate text-sky-700 dark:text-sky-400">
              https://mimin.vn/api/mini-app/products/
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText("https://mimin.vn/api/mini-app/products/");
              setCopiedApi(true);
              toast.success("Đã copy link API đồng bộ Mini App");
            }}
            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 font-semibold hover:bg-slate-100 shrink-0"
          >
            {copiedApi ? "Đã copy" : "Copy API"}
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={submitting || !status?.configured || !status?.connected}
            onClick={handlePublish}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang đẩy sang Zalo...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Đăng Bài Lên Zalo OA
              </>
            )}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
