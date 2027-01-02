"use client";

import { useEffect, useState } from "react";
import { Camera, CheckCircle2, Truck, X } from "lucide-react";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";

interface DeliveryProofModalProps {
  order: PhieuDatNccPhuLieu | null;
  mode: "deliver" | "update_proof";
  onClose: () => void;
  onConfirm: (payload: { hinhAnh: UploadedFile[]; ghiChu: string }) => Promise<void>;
}

/**
 * Modal tải ảnh / ghi chú bằng chứng giao hàng chuẩn WPA Mobile.
 * - "deliver": Xác nhận chuyển công đoạn Giao hàng (ảnh & ghi chú là tùy chọn).
 * - "update_proof": Bổ sung / cập nhật bằng chứng giao hàng cho đơn Đã giao / Hoàn thành.
 */
export function DeliveryProofModal({
  order,
  mode,
  onClose,
  onConfirm,
}: DeliveryProofModalProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!order) return;
    setFiles(order.chungTuGiaoHang?.hinhAnh ? [...order.chungTuGiaoHang.hinhAnh] : []);
    setNote(order.chungTuGiaoHang?.ghiChu || "");
  }, [order?.id]);

  if (!order) return null;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onConfirm({ hinhAnh: files, ghiChu: note.trim() });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10045] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#0D6B68] to-emerald-600 px-4 py-3.5 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Truck className="h-4 w-4 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-teal-100">
                {mode === "deliver" ? "Chuyển công đoạn · Giao hàng" : "Bằng chứng giao hàng"}
              </div>
              <div className="font-mono text-sm font-black truncate">{order.maPhieu}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div className="rounded-2xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800 px-3 py-2.5 text-xs text-teal-900 dark:text-teal-200 leading-relaxed">
            <div className="font-bold flex items-center gap-1.5">
              <Camera className="h-3.5 w-3.5 text-teal-700 shrink-0" />
              <span>Bằng chứng giao hàng (nếu có)</span>
            </div>
            <div className="text-[11px] opacity-85 mt-0.5">
              Chụp hoặc tải ảnh kiện hàng, phiếu ký nhận hoặc ghi chú giao cho MIMIN. Nếu chưa có ảnh vẫn có thể xác nhận giao hàng ngay.
            </div>
          </div>

          <ImageUploader
            files={files}
            onChange={setFiles}
            category="Bằng chứng giao hàng"
            accept="image/*"
            label="Ảnh giao hàng / Phiếu ký nhận (tùy chọn)"
            hint="Ảnh kiện hàng, bill vận chuyển hoặc chữ ký nhận hàng"
            multiple
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              Ghi chú giao hàng (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Đã giao đủ 320 bộ Bo về Kho phụ liệu MIMIN, 2 bao..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
            />
          </div>
        </div>

        <div className="p-3.5 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {submitting
                ? "Đang lưu..."
                : mode === "deliver"
                ? files.length > 0
                  ? `Xác nhận Giao hàng (${files.length} ảnh)`
                  : "Xác nhận Giao hàng ngay"
                : "Lưu bằng chứng giao hàng"}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold transition cursor-pointer"
          >
            Hủy
          </button>
        </div>
      </div>
    </div>
  );
}
