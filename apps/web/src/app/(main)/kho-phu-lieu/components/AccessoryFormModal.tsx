"use client";

import React, { useEffect, useRef, useState } from "react";
import { getActivePhuLieuGroupOptions } from "@/lib/data/reference-master-store";
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Coins,
  ImagePlus,
  Loader2,
  Lock,
  Package,
  Plus,
  Save,
  Tag,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { formatVND } from "@/lib/data/real-data";

export interface AccessoryFormValues {
  maVT: string;
  tenVT: string;
  loai: string;
  mauSac: string;
  dvt: string;
  donGia: number;
  tonKho: number;
  tonToiThieu: number;
  hinhAnh: string;
  ghiChu: string;
}

export const ACCESSORY_CATEGORY_OPTIONS = [
  { value: "Bo cổ", label: "Bo cổ" },
  { value: "Nút", label: "Nút / Cúc" },
  { value: "Dây kéo", label: "Dây kéo" },
  { value: "Thun", label: "Thun" },
  { value: "Chỉ may", label: "Chỉ may" },
  { value: "Nhãn", label: "Nhãn / Thẻ bài" },
  { value: "Bao bì", label: "Bao bì đóng gói" },
  { value: "Phụ liệu", label: "Phụ liệu" },
  { value: "Phụ liệu khác", label: "Phụ liệu khác" },
] as const;

export const ACCESSORY_UNIT_OPTIONS = [
  { value: "cái", label: "Cái" },
  { value: "sp", label: "SP (Sản phẩm)" },
  { value: "bộ", label: "Bộ" },
  { value: "cặp", label: "Cặp" },
  { value: "m", label: "Mét" },
  { value: "kg", label: "Kg" },
  { value: "cuộn", label: "Cuộn" },
  { value: "gói", label: "Gói" },
  { value: "bịch", label: "Bịch" },
  { value: "lố", label: "Lố" },
  { value: "hộp", label: "Hộp" },
  { value: "thùng", label: "Thùng" },
] as const;

interface AccessoryFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  onClose: () => void;
  initialData?: Partial<AccessoryFormValues>;
  suggestedCode: string;
  onImageUpload: (file: File, sku: string) => Promise<string>;
  onSubmit: (values: AccessoryFormValues) => Promise<void>;
}

const buildInitialForm = (
  mode: "create" | "edit",
  suggestedCode: string,
  initialData?: Partial<AccessoryFormValues>
): AccessoryFormValues => ({
  maVT: (initialData?.maVT || suggestedCode || "").trim(),
  tenVT: initialData?.tenVT || "",
  loai: initialData?.loai || "Phụ liệu khác",
  mauSac: initialData?.mauSac || "",
  dvt: initialData?.dvt || "cái",
  donGia: Number(initialData?.donGia) || 0,
  tonKho: Number(initialData?.tonKho) || 0,
  tonToiThieu: Number(initialData?.tonToiThieu) || (mode === "create" ? 20 : 0),
  hinhAnh: initialData?.hinhAnh || "",
  ghiChu: initialData?.ghiChu || "",
});

export function AccessoryFormModal({
  open,
  mode,
  onClose,
  initialData,
  suggestedCode,
  onImageUpload,
  onSubmit,
}: AccessoryFormModalProps) {
  const [form, setForm] = useState<AccessoryFormValues>(() =>
    buildInitialForm(mode, suggestedCode, initialData)
  );
  const [manualSku, setManualSku] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialDataRef = useRef(initialData);
  initialDataRef.current = initialData;
  const targetSkuKey = initialData?.maVT || "";

  useEffect(() => {
    if (!open) return;
    setForm(buildInitialForm(mode, suggestedCode, initialDataRef.current));
    setManualSku(false);
    setError(null);
    setSubmitting(false);
    setUploadingImage(false);
  }, [open, mode, suggestedCode, targetSkuKey]);

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const targetSku = (form.maVT || suggestedCode || "NEW").trim() || "NEW";
      const url = await onImageUpload(file, targetSku);
      setForm((prev) => ({ ...prev, hinhAnh: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được ảnh phụ liệu");
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const maVT = form.maVT.trim().toUpperCase();
    const tenVT = form.tenVT.trim();

    if (!maVT) {
      setError("Vui lòng nhập mã phụ liệu");
      return;
    }
    if (!tenVT) {
      setError("Vui lòng nhập tên phụ liệu");
      return;
    }
    if (uploadingImage) {
      setError("Ảnh đang được tải lên, vui lòng chờ hoàn tất");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        ...form,
        maVT,
        tenVT,
        mauSac: form.mauSac.trim(),
        donGia: Math.max(0, Number(form.donGia) || 0),
        tonKho: Math.max(0, Number(form.tonKho) || 0),
        tonToiThieu: Math.max(0, Number(form.tonToiThieu) || 0),
        ghiChu: form.ghiChu.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu phụ liệu");
    } finally {
      setSubmitting(false);
    }
  };

  const estimatedValue = Math.max(0, Number(form.tonKho) || 0) * Math.max(0, Number(form.donGia) || 0);
  const stockState =
    form.tonKho <= 0
      ? { label: "Tạm hết hàng", badge: "bg-red-50 text-red-700 border-red-200" }
      : form.tonToiThieu > 0 && form.tonKho < form.tonToiThieu
        ? { label: "Dưới mức tối thiểu", badge: "bg-amber-50 text-amber-700 border-amber-200" }
        : { label: "Sẵn sàng cấp phát", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" };

  return (
    <ResponsiveModal
      open={open}
      onClose={() => !submitting && onClose()}
      maxWidth="3xl"
      className="bg-white dark:bg-[#1C2128] overflow-hidden"
    >
      <form onSubmit={handleFormSubmit} className="flex flex-col max-h-[88vh]">
        {/* Header Gradient chuẩn MIMIN ERP */}
        <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 shadow-inner">
              <Package className="w-5 h-5 text-teal-100" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                  {mode === "create" ? "Thêm phụ liệu mới" : "Chỉnh sửa thông tin phụ liệu"}
                </h2>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-teal-50">
                  {form.maVT || suggestedCode}
                </span>
              </div>
              <p className="text-xs text-teal-100/85 mt-0.5 truncate">
                {mode === "create"
                  ? "Khai báo danh mục & định mức tồn kho • Đồng bộ trực tiếp Supabase"
                  : "Cập nhật đầy đủ thông số, hình ảnh & tồn kho lên hệ thống"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nội dung form 2 cột */}
        <div className="overflow-y-auto flex-1 p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* CỘT TRÁI: Ảnh đại diện + Mã SKU + Tóm tắt giá trị */}
            <div className="md:col-span-4 space-y-4">
              {/* Upload ảnh */}
              <div className="bg-slate-50/80 rounded-2xl p-3.5 border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                    Hình ảnh mẫu
                  </span>
                  {form.hinhAnh && !uploadingImage && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                      <CheckCircle2 className="w-2.5 h-2.5" /> Đã lưu ảnh
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleImageFile(e.target.files?.[0])}
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    void handleImageFile(e.dataTransfer.files?.[0]);
                  }}
                  onClick={() => !uploadingImage && fileInputRef.current?.click()}
                  className={`relative aspect-square rounded-xl border-2 border-dashed overflow-hidden flex flex-col items-center justify-center transition cursor-pointer group ${
                    dragOver
                      ? "border-teal-500 bg-teal-50/70"
                      : form.hinhAnh
                        ? "border-slate-200 bg-white"
                        : "border-slate-300 hover:border-teal-500 bg-white hover:bg-teal-50/30"
                  }`}
                >
                  {uploadingImage ? (
                    <div className="flex flex-col items-center gap-2 text-teal-700 p-4 text-center">
                      <Loader2 className="w-7 h-7 animate-spin" />
                      <span className="text-xs font-semibold">Đang tải ảnh lên Cloud...</span>
                    </div>
                  ) : form.hinhAnh ? (
                    <>
                      <img
                        src={form.hinhAnh}
                        alt={form.tenVT || "Ảnh phụ liệu"}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-slate-900/55 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-2 p-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-800 text-xs font-bold shadow">
                          <Upload className="w-3.5 h-3.5 text-teal-600" />
                          Đổi ảnh khác
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setForm((prev) => ({ ...prev, hinhAnh: "" }));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                        >
                          <Trash2 className="w-3 h-3" /> Gỡ ảnh
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                      <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 group-hover:scale-105 transition">
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold text-slate-700">Nhấp để chọn hoặc kéo thả ảnh</p>
                      <p className="text-[11px] text-slate-400">Hỗ trợ JPG, PNG, WebP</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Mã phụ liệu & Xem trước giá trị */}
              <div className="bg-slate-50/80 rounded-2xl p-3.5 border border-slate-200/90 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">
                      Mã phụ liệu <span className="text-red-500">*</span>
                    </label>
                    {mode === "create" && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualSku((prev) => {
                            const next = !prev;
                            if (!next) {
                              setForm((f) => ({ ...f, maVT: suggestedCode }));
                            }
                            return next;
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        {manualSku ? (
                          <>
                            <Lock className="w-3 h-3" /> Dùng mã tự động
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" /> Tự nhập mã
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={form.maVT}
                    readOnly={mode === "edit" || !manualSku}
                    onChange={(e) => setForm((prev) => ({ ...prev, maVT: e.target.value.toUpperCase() }))}
                    placeholder="VD: PL-071"
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold transition ${
                      mode === "edit" || !manualSku
                        ? "bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed"
                        : "bg-white border-teal-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                    }`}
                  />
                </div>

                <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Trạng thái tồn:</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${stockState.badge}`}>
                      {stockState.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Giá trị tồn ước tính:</span>
                    <span className="font-extrabold text-teal-700 font-mono">{formatVND(estimatedValue)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* CỘT PHẢI: Thông tin cơ bản + Định mức kho + Ghi chú */}
            <div className="md:col-span-8 space-y-4">
              {/* Nhóm 1: Thông tin định danh */}
              <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-teal-800">
                  <Tag className="w-3.5 h-3.5 text-teal-600" />
                  1. Thông tin cơ bản
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên phụ liệu <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.tenVT}
                    onChange={(e) => setForm((prev) => ({ ...prev, tenVT: e.target.value }))}
                    placeholder="VD: Nút áo đen 4 lỗ, Bo cổ dệt sọc trắng, Dây kéo YKK 20cm..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Loại phụ liệu <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.loai}
                      onChange={(e) => setForm((prev) => ({ ...prev, loai: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    >
                      {ACCESSORY_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      {getActivePhuLieuGroupOptions()
                        .filter((g) => !ACCESSORY_CATEGORY_OPTIONS.some((opt) => opt.value === g || opt.label === g))
                        .map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      {form.loai && !ACCESSORY_CATEGORY_OPTIONS.some((opt) => opt.value === form.loai) && !getActivePhuLieuGroupOptions().includes(form.loai) && (
                        <option value={form.loai}>{form.loai}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Màu sắc / Quy cách
                    </label>
                    <input
                      type="text"
                      value={form.mauSac}
                      onChange={(e) => setForm((prev) => ({ ...prev, mauSac: e.target.value }))}
                      placeholder="VD: Đen tuyền, 18L, rộng 3cm..."
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    />
                  </div>
                </div>
              </div>

              {/* Nhóm 2: Định mức & Tồn kho */}
              <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-teal-800">
                  <Boxes className="w-3.5 h-3.5 text-teal-600" />
                  2. Đơn giá & Tồn kho ban đầu
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Đơn vị tính <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.dvt}
                      onChange={(e) => setForm((prev) => ({ ...prev, dvt: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    >
                      {ACCESSORY_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      {form.dvt && !ACCESSORY_UNIT_OPTIONS.some((opt) => opt.value === form.dvt) && (
                        <option value={form.dvt}>{form.dvt}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                      <span>Đơn giá mặc định (VNĐ)</span>
                      <span className="text-[11px] font-semibold text-teal-700 inline-flex items-center gap-0.5">
                        <Coins className="w-3 h-3" /> {formatVND(Number(form.donGia) || 0)}
                      </span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={form.donGia}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, donGia: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {mode === "create" ? "Tồn kho ban đầu" : "Tồn kho hiện tại"} ({form.dvt})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.tonKho}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, tonKho: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tồn tối thiểu cảnh báo ({form.dvt})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.tonToiThieu}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          tonToiThieu: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition"
                    />
                  </div>
                </div>
              </div>

              {/* Nhóm 3: Ghi chú */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú kỹ thuật / NCC thường nhập
                </label>
                <textarea
                  rows={2}
                  value={form.ghiChu}
                  onChange={(e) => setForm((prev) => ({ ...prev, ghiChu: e.target.value }))}
                  placeholder="VD: Nhập từ xưởng anh Hải, đóng bịch 1.000 cái/gói..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition resize-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer hành động */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500">
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
            Lưu trực tiếp lên Supabase, giữ nguyên khi tải lại trang (F5)
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-cyan-700 hover:from-teal-800 hover:to-cyan-800 text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : mode === "create" ? (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Tạo & Lưu Supabase</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Lưu thay đổi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </ResponsiveModal>
  );
}
