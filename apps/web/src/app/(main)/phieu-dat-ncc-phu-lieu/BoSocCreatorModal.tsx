"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import {
  buildBoSocMaterialSpec,
  buildNextBoSocSku,
  type BoSocOrderPrefill,
  type BoSocType,
  type BuiltBoSocSpec,
} from "@/lib/bo-soc-builder";

const STRIPE_STYLE_PRESETS = [
  "1 sọc",
  "2 sọc",
  "3 sọc",
  "Sọc biên / viền",
  "Sọc nhuyễn",
  "Phối theo ảnh mẫu",
];

const DEFAULT_COLOR_PRESETS = [
  "TRẮNG",
  "ĐEN THƯỜNG",
  "XANH ĐEN CM",
  "KEM",
  "XÁM 005",
  "CỎ ÚA 044",
  "ĐỎ ĐÔ",
  "GỪNG 040",
];

export interface BoSocCreateSubmitPayload {
  spec: BuiltBoSocSpec;
  soLuong: number;
  donGiaMua: number;
  donGiaBan: number;
  hinhAnh: string;
  saveToWarehouse: boolean;
}

interface BoSocCreatorModalProps {
  open: boolean;
  onClose: () => void;
  orderPurpose: "customer" | "internal";
  existingCodes: string[];
  colorPresets: string[];
  initialHint?: string;
  prefill?: Partial<BoSocOrderPrefill> | null;
  onCreate: (payload: BoSocCreateSubmitPayload) => Promise<void>;
}

export function BoSocCreatorModal({
  open,
  onClose,
  orderPurpose,
  existingCodes,
  colorPresets,
  initialHint = "",
  prefill = null,
  onCreate,
}: BoSocCreatorModalProps) {
  const [maMau, setMaMau] = useState("");
  const [kieuBo, setKieuBo] = useState<BoSocType>("Bo cổ sọc");
  const [mauNen, setMauNen] = useState("TRẮNG");
  const [soSoc, setSoSoc] = useState("2 sọc");
  const [mauSoc, setMauSoc] = useState("ĐEN CM");
  const [chieuCao, setChieuCao] = useState("Cao 8.5cm · Dài 42cm");
  const [ghiChuDet, setGhiChuDet] = useState("");
  const [customTenMau, setCustomTenMau] = useState("");
  const [tenManuallyEdited, setTenManuallyEdited] = useState(false);
  const [soLuongStr, setSoLuongStr] = useState("200");
  const [donGiaMuaStr, setDonGiaMuaStr] = useState("6500");
  const [donGiaBanStr, setDonGiaBanStr] = useState("9000");
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [saveToWarehouse, setSaveToWarehouse] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const uniqueColorChips = useMemo(() => {
    const merged = [...colorPresets, ...DEFAULT_COLOR_PRESETS]
      .map((c) => c.trim())
      .filter(Boolean);
    return Array.from(new Set(merged)).slice(0, 12);
  }, [colorPresets]);

  useEffect(() => {
    if (!open) return;
    setMaMau(buildNextBoSocSku(existingCodes));
    setKieuBo(prefill?.kieuBo === "Bo cổ + Bo tay sọc" ? "Bo cổ + Bo tay sọc" : "Bo cổ sọc");
    setMauNen((prefill?.mauNen || "").trim() || "TRẮNG");
    setSoSoc((prefill?.soSoc || "").trim() || "2 sọc");
    setMauSoc((prefill?.mauSoc || "").trim() || "ĐEN CM");
    setChieuCao("Cao 8.5cm · Dài 42cm");
    const prefillNote = [
      prefill?.lenhCatId ? `Lệnh cắt: ${prefill.lenhCatId}` : "",
      prefill?.maSP ? `Mã SP: ${prefill.maSP}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    setGhiChuDet(
      prefillNote ||
        (initialHint && !initialHint.toLowerCase().includes("bo") ? initialHint : "")
    );
    setCustomTenMau("");
    setTenManuallyEdited(false);
    setSoLuongStr(
      prefill?.soLuong && prefill.soLuong > 0 ? String(Math.round(prefill.soLuong)) : "200"
    );
    setDonGiaMuaStr("6500");
    setDonGiaBanStr("9000");
    setFiles(
      prefill?.hinhAnhAo
        ? [
            {
              id: "prefill-ao",
              name: "Mẫu áo tham chiếu",
              type: "image/jpeg",
              size: 0,
              dataUrl: prefill.hinhAnhAo,
              category: "Ảnh sản phẩm",
              uploadedAt: new Date().toISOString(),
            },
          ]
        : []
    );
    setSaveToWarehouse(true);
    setSubmitting(false);
  }, [open, existingCodes, initialHint, prefill]);

  const builtSpec = useMemo(() => {
    const base = buildBoSocMaterialSpec(
      {
        maMau,
        kieuBo,
        mauNen,
        soSoc,
        mauSoc,
        chieuCao,
        ghiChuDet,
      },
      existingCodes
    );
    if (tenManuallyEdited && customTenMau.trim()) {
      return { ...base, tenMau: customTenMau.trim() };
    }
    return base;
  }, [
    maMau,
    kieuBo,
    mauNen,
    soSoc,
    mauSoc,
    chieuCao,
    ghiChuDet,
    existingCodes,
    tenManuallyEdited,
    customTenMau,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!builtSpec.maMau) {
      toast.error("Vui lòng nhập mã SKU Bo Sọc.");
      return;
    }
    if (!mauNen.trim() || !mauSoc.trim()) {
      toast.error("Vui lòng nhập đầy đủ Màu nền bo và Màu sọc phối.");
      return;
    }
    const soLuong = Math.max(1, Math.round(Number(soLuongStr) || 0));
    const donGiaMua = Math.max(0, Math.round(Number(donGiaMuaStr) || 0));
    const donGiaBan =
      orderPurpose === "internal" ? 0 : Math.max(0, Math.round(Number(donGiaBanStr) || 0));
    const hinhAnh = files[0]?.dataUrl || "";

    setSubmitting(true);
    try {
      await onCreate({
        spec: builtSpec,
        soLuong,
        donGiaMua,
        donGiaBan,
        hinhAnh,
        saveToWarehouse,
      });
      onClose();
    } catch (err) {
      toast.error((err as Error)?.message || "Không thể tạo Bo Sọc mới.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      maxWidth="2xl"
      fullScreenMobile
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-black text-slate-900 dark:text-white leading-tight">
              Tạo &amp; Đặt Bo Cổ Sọc Mới
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {orderPurpose === "internal"
                ? "Dệt Bo Sọc cho công ty MIMIN (Nội bộ) · Tự đồng bộ Kho Bo Cổ khi nhận hàng"
                : "Dệt Bo Sọc theo yêu cầu đơn khách / xưởng may"}
            </div>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
        {/* Preview live thẻ Bo Sọc sẽ tạo */}
        <div className="rounded-xl border border-teal-200 dark:border-teal-700/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 flex items-center gap-3">
          {files[0]?.dataUrl ? (
            <img
              src={files[0].dataUrl}
              alt={builtSpec.tenMau}
              className="w-12 h-12 rounded-lg object-cover border border-teal-300 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-teal-600 to-emerald-600 text-white flex items-center justify-center font-mono text-[10px] font-black shrink-0 text-center px-1">
              BO SỌC
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 border border-teal-200">
                {builtSpec.maMau}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                {builtSpec.loai}
              </span>
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5 truncate">
              {builtSpec.tenMau}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              {builtSpec.quyCach}
            </div>
          </div>
        </div>

        {/* Loại bo + Mã SKU */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Loại Bo Sọc
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["Bo cổ sọc", "Bo cổ + Bo tay sọc"] as BoSocType[]).map((typeOption) => (
                <button
                  key={typeOption}
                  type="button"
                  onClick={() => setKieuBo(typeOption)}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    kieuBo === typeOption
                      ? "border-teal-600 bg-teal-600 text-white shadow-2xs"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {typeOption}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Mã SKU Bo Sọc <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={maMau}
              onChange={(e) => setMaMau(e.target.value.toUpperCase())}
              placeholder="VD: BO-SOC-001"
              className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Màu nền bo + Chọn nhanh */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            Màu nền bo chính <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={mauNen}
            onChange={(e) => setMauNen(e.target.value)}
            placeholder="VD: TRẮNG, XANH ĐEN CM, KEM..."
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
          />
          <div className="flex flex-wrap gap-1">
            {uniqueColorChips.map((c) => (
              <button
                key={`bg-${c}`}
                type="button"
                onClick={() => setMauNen(c)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                  mauNen.trim().toUpperCase() === c.toUpperCase()
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-teal-50"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Kiểu / Số sọc & Màu sọc */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Kiểu &amp; Số sọc <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={soSoc}
              onChange={(e) => setSoSoc(e.target.value)}
              placeholder="VD: 2 sọc, 1 sọc biên..."
              className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
            <div className="flex flex-wrap gap-1">
              {STRIPE_STYLE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSoSoc(preset)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                    soSoc === preset
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Màu sọc phối (gõ nhiều màu nếu phối nhiều sọc) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={mauSoc}
              onChange={(e) => setMauSoc(e.target.value)}
              placeholder="VD: ĐEN CM hoặc ĐEN CM + ĐỎ ĐÔ"
              className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
            <div className="flex flex-wrap gap-1">
              {uniqueColorChips.slice(0, 8).map((c) => (
                <button
                  key={`stripe-${c}`}
                  type="button"
                  onClick={() => setMauSoc(c)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                    mauSoc.trim().toUpperCase() === c.toUpperCase()
                      ? "bg-teal-600 text-white border-teal-600"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-teal-50"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tên hiển thị & Quy cách dệt */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Tên mẫu Bo Sọc (tự sinh theo thông số trên)
            </label>
            <input
              type="text"
              value={tenManuallyEdited ? customTenMau : builtSpec.tenMau}
              onChange={(e) => {
                setTenManuallyEdited(true);
                setCustomTenMau(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Chiều cao / Kích thước bo
            </label>
            <input
              type="text"
              value={chieuCao}
              onChange={(e) => setChieuCao(e.target.value)}
              placeholder="VD: Cao 8.5cm · Dài 42cm · Co giãn tốt"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Số lượng & Giá đặt */}
        <div className={`grid grid-cols-1 ${orderPurpose === "customer" ? "sm:grid-cols-3" : "sm:grid-cols-2"} gap-3`}>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Số lượng đặt (bộ) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min={1}
              value={soLuongStr}
              onChange={(e) => setSoLuongStr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-black rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Đơn giá mua NCC (đ/bộ)
            </label>
            <input
              type="number"
              min={0}
              value={donGiaMuaStr}
              onChange={(e) => setDonGiaMuaStr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono font-bold rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white tabular-nums"
            />
          </div>
          {orderPurpose === "customer" && (
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                Đơn giá bán khách (đ/bộ)
              </label>
              <input
                type="number"
                min={0}
                value={donGiaBanStr}
                onChange={(e) => setDonGiaBanStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-bold rounded-xl border border-emerald-300 dark:border-emerald-500/30 bg-white dark:bg-[#11161d] text-emerald-700 dark:text-emerald-300 tabular-nums"
              />
            </div>
          )}
        </div>

        {/* Ảnh mẫu bo sọc */}
        <ImageUploader
          files={files}
          onChange={setFiles}
          category="bo-soc"
          accept="image/*"
          multiple={false}
          label="Ảnh mẫu Bo Sọc (tùy chọn · hỗ trợ dán Ctrl+V từ Zalo)"
          hint="Ảnh chụp mẫu bo cổ sọc hoặc ảnh thiết kế gửi nhà dệt."
        />

        {/* Tùy chọn lưu kho */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 dark:border-emerald-700/50 bg-emerald-50/50 dark:bg-emerald-950/20 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveToWarehouse}
            onChange={(e) => setSaveToWarehouse(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
          />
          <span className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
            <strong className="block text-emerald-800 dark:text-emerald-300">
              Lưu mã Bo Sọc này vào Kho Bo Cổ &amp; Danh mục Mẫu MIMIN
            </strong>
            Lần sau mở tab Đặt NCC Phụ Liệu sẽ thấy sẵn trong mục <strong>Bo cổ</strong>, và khi nhà dệt giao hàng sẽ tự động nhập cộng vào tồn Kho Bo Cổ MIMIN.
          </span>
        </label>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs sm:text-sm font-black rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white shadow-sm cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang lưu &amp; đưa vào đơn...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Tạo Bo Sọc &amp; Đưa Vào Đơn
              </>
            )}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
