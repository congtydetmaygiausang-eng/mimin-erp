// ============ 3 MODAL: NHAP / XUAT / LICH SU ============
"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Box,
  Boxes,
  History,
  Image as ImageIcon,
  Minus,
  PackageCheck,
  Plus,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useKho } from "@/lib/data/kho-store";
import { KHO_VAT_TU, KHO_VAI, formatVND, type KhoVai } from "@/lib/data/real-data";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { Portal } from "@/components/ui/Portal";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { LoaiKho } from "../data";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { uploadProductFile } from "@/lib/product-upload";

function resolveVatTu(maVT: string, loai: LoaiKho, vatTu?: KhoVai): KhoVai {
  if (vatTu) return vatTu;
  const dsVT = loai === "vai" ? KHO_VAI : KHO_VAT_TU;
  const found = dsVT.find((v) => v.maVT === maVT);
  if (found) return found;
  return {
    maVT,
    tenVT: maVT,
    loai: loai === "vai" ? "Vải" : "Phụ liệu khác",
    dvt: loai === "vai" ? "kg" : "cái",
    donGia: 0,
    tonKho: 0,
    tonToiThieu: 0,
    kho: loai === "vai" ? "Kho vải" : "Kho phụ liệu",
    mauSac: "",
    ghiChu: "",
    soCayNhap: 0,
    tonCay: 0,
  };
}

// ============ MODAL NHAP KHO ============
export function PLNhapKho({
  maVT,
  loai,
  onClose,
  vatTu,
  onImageSaved,
  simple = false,
}: {
  maVT: string;
  loai: LoaiKho;
  onClose: () => void;
  vatTu?: KhoVai;
  onImageSaved?: (maVT: string, imageUrl: string) => void;
  simple?: boolean;
}) {
  const { themGiaoDich } = useKho();
  const vt = resolveVatTu(maVT, loai, vatTu);
  const { list: nccList } = useNhaCungCap();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [form, setForm] = useState({
    ngay: new Date().toISOString().split("T")[0],
    soLuong: 0,
    donGia: vt.donGia,
    nccMa: nccList[0]?.ma_ncc || "",
    nguoiThucHien: "Trần Thị Bình",
    ghiChu: "",
  });

  const thanhTien = form.soLuong * form.donGia;
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.soLuong <= 0) return toast.error("SL phải > 0");
    const ncc = nccList.find((item) => item.ma_ncc === form.nccMa);
    if (!ncc) return toast.error("Vui lòng chọn nhà cung cấp");
    let tonKhoCu = Number(vt.tonKho) || 0;
    if (isSupabaseEnabled && supabase) {
      const { data: currentRow, error: readError } = await supabase
        .from("kho")
        .select("ton_kho")
        .eq("sku", vt.maVT)
        .single();
      if (readError) return toast.error(`Không đọc được tồn kho hiện tại: ${readError.message}`);
      tonKhoCu = Number(currentRow?.ton_kho) || 0;
      const tonKhoMoi = tonKhoCu + form.soLuong;
      const { error: stockError } = await supabase
        .from("kho")
        .update({ ton_kho: tonKhoMoi, don_gia: form.donGia, updated_at: new Date().toISOString() })
        .eq("sku", vt.maVT);
      if (stockError) return toast.error(`Không cộng được tồn kho phụ liệu: ${stockError.message}`);
    }
    const ghiChuGiaoDich = [form.ghiChu, `NCC: ${ncc.ma_ncc}`].filter(Boolean).join(" · ");
    const giaoDich = await themGiaoDich({
      ngay: form.ngay,
      soLuong: form.soLuong,
      donGia: form.donGia,
      nguonNhap: ncc.ten_ncc,
      nguoiThucHien: form.nguoiThucHien,
      ghiChu: ghiChuGiaoDich,
      loai: "NHAP",
      loaiKho: "phu-lieu",
      maVT: vt.maVT,
      tenVT: vt.tenVT,
      donVi: vt.dvt,
      thanhTien,
    });
    if (!giaoDich) {
      if (isSupabaseEnabled && supabase) {
        await supabase.from("kho").update({ ton_kho: tonKhoCu }).eq("sku", vt.maVT);
      }
      return;
    }
    if (imageUrl && isSupabaseEnabled && supabase) {
      const metadata = JSON.stringify({ note: form.ghiChu || "", imageUrl });
      const { error } = await supabase
        .from("kho")
        .update({ ghi_chu: metadata, updated_at: new Date().toISOString() })
        .eq("sku", vt.maVT);
      if (error) {
        return toast.error(`Đã nhập kho và cộng công nợ nhưng chưa lưu được ảnh: ${error.message}`);
      }
      onImageSaved?.(vt.maVT, imageUrl);
    }
    toast.success(
      `Đã nhập ${form.soLuong.toLocaleString()} ${vt.dvt} và cộng ${thanhTien.toLocaleString()}đ công nợ ${ncc.ten_ncc}`
    );
    onClose();
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      >
        <div className="card max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Plus className="w-5 h-5 text-sky-600" /> Nhập kho phụ liệu: {vt.tenVT}
            </h3>
            <button onClick={onClose} className="p-1 hover:bg-white/40 rounded">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="bg-sky-500/10 rounded p-3 mb-3 text-xs flex flex-wrap gap-x-3 gap-y-1">
            <span>
              <span className="opacity-70">Mã:</span> <b className="font-mono">{vt.maVT}</b>
            </span>
            <span>
              <span className="opacity-70">ĐVT:</span> <b>{vt.dvt}</b>
            </span>
            <span>
              <span className="opacity-70">Loại:</span> <b>{vt.loai || "—"}</b>
            </span>
            <span>
              <span className="opacity-70">Màu/Quy cách:</span> <b>{vt.mauSac || "—"}</b>
            </span>
            <span>
              <span className="opacity-70">Tồn hiện tại:</span>{" "}
              <b className="text-sky-700">
                {Number(vt.tonKho || 0).toLocaleString()} {vt.dvt}
              </b>
            </span>
          </div>
          {simple && vt.hinhAnh && (
            <img
              src={vt.hinhAnh}
              alt={vt.tenVT}
              className="mb-3 h-36 w-full rounded-xl border object-contain bg-slate-50"
            />
          )}
          <form onSubmit={handleSubmit} className="space-y-3">
            {simple && (
              <div>
                <label className="text-sm font-medium block mb-1">Số lượng ({vt.dvt}) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  className="input w-full"
                  value={form.soLuong || ""}
                  onChange={(e) => setForm({ ...form, soLuong: Number(e.target.value) })}
                />
              </div>
            )}
            {!simple && (
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    const sharedUrl = await uploadProductFile(file, `kho-phu-lieu-${vt.maVT}`);
                    setImageUrl(sharedUrl);
                    toast.success("Đã tải ảnh phụ liệu lên Supabase Storage");
                  } catch (error) {
                    toast.error(
                      `Không tải được ảnh: ${error instanceof Error ? error.message : "Lỗi không xác định"}`
                    );
                  }
                }}
              />
            )}
            {!simple && (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full min-h-28 rounded-xl border-2 border-dashed border-violet-300 bg-violet-50/50 dark:bg-violet-950/20 flex items-center justify-center gap-3 overflow-hidden hover:border-violet-500"
              >
                {imageUrl ? (
                  <img src={imageUrl} alt={`Ảnh ${vt.tenVT}`} className="h-28 w-full object-contain" />
                ) : (
                  <>
                    <ImageIcon className="h-7 w-7 text-violet-500" />
                    <span className="font-semibold text-violet-700">Tải ảnh phụ liệu lên</span>
                  </>
                )}
              </button>
            )}
            {!simple && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium block mb-1">Ngày nhập *</label>
                  <input
                    type="date"
                    required
                    className="input w-full"
                    value={form.ngay}
                    onChange={(e) => setForm({ ...form, ngay: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium block mb-1">Số lượng ({vt.dvt}) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    className="input w-full"
                    value={form.soLuong || ""}
                    onChange={(e) => setForm({ ...form, soLuong: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
            {!simple && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium block mb-1">Đơn giá (đ/{vt.dvt}) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    className="input w-full"
                    value={form.donGia}
                    onChange={(e) => setForm({ ...form, donGia: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium block mb-1">Thành tiền</label>
                  <div className="input w-full bg-emerald-500/10 text-emerald-700 font-bold flex items-center">
                    {thanhTien.toLocaleString()}đ
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-medium block mb-1">Nguồn nhập (NCC) *</label>
              <select
                required
                className="input w-full"
                value={form.nccMa}
                onChange={(e) => setForm({ ...form, nccMa: e.target.value })}
              >
                <option value="">-- Chọn NCC --</option>
                {nccList.map((n) => (
                  <option key={n.ma_ncc} value={n.ma_ncc}>
                    {n.ma_ncc} — {n.ten_ncc} (nợ {(n.cong_no || 0).toLocaleString()}đ)
                  </option>
                ))}
              </select>
            </div>
            {!simple && (
              <div>
                <label className="text-xs font-medium block mb-1">Người TH</label>
                <input
                  className="input w-full"
                  value={form.nguoiThucHien}
                  onChange={(e) => setForm({ ...form, nguoiThucHien: e.target.value })}
                />
              </div>
            )}
            {!simple && (
              <div>
                <label className="text-xs font-medium block mb-1">Ghi chú</label>
                <textarea
                  className="input w-full min-h-[50px]"
                  value={form.ghiChu}
                  onChange={(e) => setForm({ ...form, ghiChu: e.target.value })}
                />
              </div>
            )}
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary flex-1">
                Huỷ
              </button>
              <button type="submit" className="btn-primary flex-1 bg-sky-500 hover:bg-sky-600">
                Xác nhận nhập
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}

// ============ MODAL XUAT KHO ============
export function PLXuatKho({
  maVT,
  loai,
  vatTu,
  onClose,
}: {
  maVT: string;
  loai: LoaiKho;
  vatTu?: KhoVai;
  onClose: () => void;
}) {
  const { themGiaoDich, tinhTonKho } = useKho();
  const vt = resolveVatTu(maVT, loai, vatTu);
  const tonHienTai = vatTu ? Number(vatTu.tonKho) || 0 : tinhTonKho(maVT, loai);
  const [form, setForm] = useState({
    ngay: new Date().toISOString().split("T")[0],
    soLuong: 0,
    nguonNhap: "",
    nguoiThucHien: "Nguyễn Thị Mỹ Nhi",
    ghiChu: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.soLuong <= 0) return toast.error("SL phải > 0");
    if (form.soLuong > tonHienTai) {
      return toast.error(`Không đủ tồn! Còn ${tonHienTai.toFixed(1)} ${vt.dvt}`);
    }

    let tonKhoCu = tonHienTai;
    if (isSupabaseEnabled && supabase) {
      const { data: currentRow, error: readError } = await supabase
        .from("kho")
        .select("ton_kho")
        .eq("sku", vt.maVT)
        .single();
      if (!readError && currentRow) {
        tonKhoCu = Number(currentRow.ton_kho) || 0;
        if (form.soLuong > tonKhoCu) {
          return toast.error(`Không đủ tồn trên hệ thống! Còn ${tonKhoCu.toLocaleString("vi-VN")} ${vt.dvt}`);
        }
        const { error: stockError } = await supabase
          .from("kho")
          .update({
            ton_kho: Math.max(0, tonKhoCu - form.soLuong),
            updated_at: new Date().toISOString(),
          })
          .eq("sku", vt.maVT);
        if (stockError) {
          return toast.error(`Không trừ được tồn kho phụ liệu: ${stockError.message}`);
        }
      }
    }

    const gd = await themGiaoDich({
      ...form,
      loai: "XUAT" as const,
      loaiKho: loai,
      maVT: vt.maVT,
      tenVT: vt.tenVT,
      donVi: vt.dvt,
      donGia: vt.donGia,
      thanhTien: form.soLuong * vt.donGia,
    });
    if (!gd && isSupabaseEnabled && supabase) {
      await supabase.from("kho").update({ ton_kho: tonKhoCu }).eq("sku", vt.maVT);
      return;
    }
    toast.success(`Đã xuất ${form.soLuong.toLocaleString()} ${vt.dvt} ${vt.tenVT}`);
    onClose();
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      >
        <div className="card max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Minus className="w-5 h-5 text-amber-600" /> Xuất kho: {vt.tenVT}
            </h3>
            <button onClick={onClose} className="p-1 hover:bg-white/40 rounded">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="bg-amber-500/10 rounded p-2 mb-3 text-xs flex items-center gap-2">
            <Box className="w-4 h-4 text-amber-600" />
            <span>
              <b>Tồn hiện tại:</b>{" "}
              <b className="text-amber-700">
                {tonHienTai.toLocaleString("vi-VN")} {vt.dvt}
              </b>
            </span>
          </div>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium block mb-1">Ngày xuất *</label>
                <input
                  type="date"
                  required
                  className="input w-full"
                  value={form.ngay}
                  onChange={(e) => setForm({ ...form, ngay: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Số lượng ({vt.dvt}) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={tonHienTai > 0 ? tonHienTai : undefined}
                  className="input w-full"
                  value={form.soLuong || ""}
                  onChange={(e) => setForm({ ...form, soLuong: Number(e.target.value) })}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Mục đích xuất *</label>
              <select
                required
                className="input w-full"
                value={form.nguonNhap}
                onChange={(e) => setForm({ ...form, nguonNhap: e.target.value })}
              >
                <option value="">-- Chọn --</option>
                <optgroup label="Lệnh cắt">
                  <option value="LSX-M758">Cắt Lệnh LSX-M758 (5000 áo)</option>
                  <option value="LSX-002">Cắt Lệnh LSX-002 (3000 áo)</option>
                </optgroup>
                <optgroup label="Khác">
                  <option value="Xuất bù hao hụt">Xuất bù hao hụt</option>
                  <option value="Xuất gửi mẫu">Xuất gửi mẫu</option>
                  <option value="Khác">Khác...</option>
                </optgroup>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Người TH</label>
              <input
                className="input w-full"
                value={form.nguoiThucHien}
                onChange={(e) => setForm({ ...form, nguoiThucHien: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Ghi chú</label>
              <textarea
                className="input w-full min-h-[50px]"
                value={form.ghiChu}
                onChange={(e) => setForm({ ...form, ghiChu: e.target.value })}
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary flex-1">
                Huỷ
              </button>
              <button type="submit" className="btn-primary flex-1 bg-amber-500 hover:bg-amber-600">
                Xác nhận xuất
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}

// ============ MODAL LICH SU XUAT / NHAP CHUYEN NGHIEP ============
export function PLLichSu({
  maVT,
  loai,
  vatTu,
  onClose,
}: {
  maVT: string;
  loai: LoaiKho;
  vatTu?: KhoVai;
  onClose: () => void;
}) {
  const { giaoDichTheoVT } = useKho();
  const vt = resolveVatTu(maVT, loai, vatTu);
  const ds = giaoDichTheoVT(maVT);

  const [filterType, setFilterType] = useState<"ALL" | "NHAP" | "XUAT">("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  const nhapRows = useMemo(() => ds.filter((g) => g.loai === "NHAP"), [ds]);
  const xuatRows = useMemo(() => ds.filter((g) => g.loai === "XUAT"), [ds]);

  const tongNhap = useMemo(() => nhapRows.reduce((s, g) => s + (Number(g.soLuong) || 0), 0), [nhapRows]);
  const tongXuat = useMemo(() => xuatRows.reduce((s, g) => s + (Number(g.soLuong) || 0), 0), [xuatRows]);
  const tongTienNhap = useMemo(
    () => nhapRows.reduce((s, g) => s + (Number(g.thanhTien) || 0), 0),
    [nhapRows]
  );
  const tongTienXuat = useMemo(
    () => xuatRows.reduce((s, g) => s + (Number(g.thanhTien) || 0), 0),
    [xuatRows]
  );

  const tonHienTai = Number(vt.tonKho) || 0;
  const giaTriTon = tonHienTai * (Number(vt.donGia) || 0);
  const chenhLechNX = tongNhap - tongXuat;

  const filteredDs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...ds]
      .sort((a, b) => (b.ngay || "").localeCompare(a.ngay || ""))
      .filter((g) => {
        if (filterType !== "ALL" && g.loai !== filterType) return false;
        if (!q) return true;
        return [g.ngay, g.nguonNhap, g.nguoiThucHien, g.ghiChu, g.id].some((field) =>
          (field || "").toLowerCase().includes(q)
        );
      });
  }, [ds, filterType, searchTerm]);

  const filteredTienTotal = useMemo(
    () => filteredDs.reduce((s, g) => s + (Number(g.thanhTien) || 0), 0),
    [filteredDs]
  );

  const stockBadge =
    tonHienTai <= 0
      ? { label: "Hết hàng", cls: "bg-red-50 text-red-700 border-red-200" }
      : vt.tonToiThieu > 0 && tonHienTai < vt.tonToiThieu
        ? { label: "Sắp hết", cls: "bg-amber-50 text-amber-700 border-amber-200" }
        : { label: "Đạt chuẩn", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };

  return (
    <ResponsiveModal
      open={true}
      onClose={onClose}
      maxWidth="4xl"
      className="bg-white dark:bg-[#1C2128] overflow-hidden"
    >
      <div className="flex flex-col max-h-[88vh]">
        {/* Header Gradient chuẩn MIMIN ERP */}
        <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-teal-100" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                  Lịch sử xuất / nhập phụ liệu
                </h3>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-teal-50">
                  {vt.maVT}
                </span>
              </div>
              <p className="text-xs text-teal-100/90 mt-0.5 truncate">
                <span className="font-semibold text-white">{vt.tenVT}</span>
                {" • "}
                {vt.loai || "Phụ liệu"}
                {vt.mauSac ? ` • ${vt.mauSac}` : ""}
                {" • ĐVT: "}
                {vt.dvt}
                {" • Đơn giá chuẩn: "}
                {formatVND(vt.donGia || 0)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* 4 Thẻ KPI Tổng Hợp */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-sky-700">
                <span>TỔNG NHẬP KHO</span>
                <ArrowDownLeft className="w-3.5 h-3.5" />
              </div>
              <div className="text-lg font-extrabold text-sky-800 mt-1 font-mono">
                +{tongNhap.toLocaleString("vi-VN")} {vt.dvt}
              </div>
              <div className="text-[11px] text-sky-700/80 mt-0.5">
                {nhapRows.length} phiếu • {formatVND(tongTienNhap)}
              </div>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-700">
                <span>TỔNG XUẤT KHO</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </div>
              <div className="text-lg font-extrabold text-amber-800 mt-1 font-mono">
                -{tongXuat.toLocaleString("vi-VN")} {vt.dvt}
              </div>
              <div className="text-[11px] text-amber-700/80 mt-0.5">
                {xuatRows.length} phiếu • {formatVND(tongTienXuat)}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700">
                <span>TỒN KHO HIỆN TẠI</span>
                <PackageCheck className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                <span className="text-lg font-extrabold text-emerald-800 font-mono">
                  {tonHienTai.toLocaleString("vi-VN")} {vt.dvt}
                </span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${stockBadge.cls}`}>
                  {stockBadge.label}
                </span>
              </div>
              <div className="text-[11px] text-emerald-700/80 mt-0.5">
                Giá trị tồn: {formatVND(giaTriTon)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>CHỨNG TỪ & ĐỊNH MỨC</span>
                <Wallet className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <div className="text-lg font-extrabold text-slate-800 mt-1 font-mono">
                {ds.length} giao dịch
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Tối thiểu: {Number(vt.tonToiThieu || 0).toLocaleString("vi-VN")} {vt.dvt} • N/X:{" "}
                {chenhLechNX >= 0 ? "+" : ""}
                {chenhLechNX.toLocaleString("vi-VN")}
              </div>
            </div>
          </div>

          {/* Thanh Lọc & Tìm Kiếm */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: "ALL", label: `Tất cả (${ds.length})` },
                  { id: "NHAP", label: `Nhập kho (${nhapRows.length})` },
                  { id: "XUAT", label: `Xuất kho (${xuatRows.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterType(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filterType === opt.id
                      ? "bg-teal-700 text-white shadow-xs"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm NCC, lệnh cắt, người thực hiện..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
              />
            </div>
          </div>

          {/* Bảng Chi Tiết Giao Dịch */}
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="overflow-x-auto max-h-[42vh] overflow-y-auto">
              <table className="w-full text-xs sm:text-sm tabular-nums">
                <thead className="sticky top-0 bg-slate-100/95 backdrop-blur-xs z-10 text-[11px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-10">#</th>
                    <th className="py-2.5 px-3 text-left">Ngày GD</th>
                    <th className="py-2.5 px-3 text-left">Loại</th>
                    <th className="py-2.5 px-3 text-right">Số lượng</th>
                    <th className="py-2.5 px-3 text-right">Đơn giá</th>
                    <th className="py-2.5 px-3 text-right">Thành tiền</th>
                    <th className="py-2.5 px-3 text-left">Nguồn / Mục đích</th>
                    <th className="py-2.5 px-3 text-left">Người TH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-slate-400">
                        <Boxes className="w-9 h-9 mx-auto mb-2 opacity-35 text-slate-400" />
                        <div className="text-sm font-bold text-slate-600">
                          {ds.length === 0
                            ? "Chưa phát sinh phiếu nhập / xuất nào cho phụ liệu này"
                            : "Không có giao dịch nào khớp bộ lọc"}
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          Tồn kho khởi tạo và các giao dịch mới sẽ tự động hiển thị tại đây.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredDs.map((g, idx) => {
                      const isNhap = g.loai === "NHAP";
                      return (
                        <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-xs">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-mono text-xs font-medium text-slate-700">
                            {g.ngay || "—"}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isNhap ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-bold">
                                <ArrowDownLeft className="w-3 h-3" /> NHẬP
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                                <ArrowUpRight className="w-3 h-3" /> XUẤT
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap font-mono font-bold ${
                              isNhap ? "text-sky-700" : "text-amber-700"
                            }`}
                          >
                            {isNhap ? "+" : "-"}
                            {(Number(g.soLuong) || 0).toLocaleString("vi-VN")}{" "}
                            <span className="text-[11px] font-normal text-slate-500">
                              {g.donVi || vt.dvt}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono text-slate-600">
                            {(Number(g.donGia) || 0).toLocaleString("vi-VN")}đ
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono font-bold text-slate-800">
                            {formatVND(Number(g.thanhTien) || 0)}
                          </td>
                          <td className="py-2.5 px-3 min-w-[180px]">
                            <div className="font-semibold text-slate-800 text-xs">
                              {g.nguonNhap || "—"}
                            </div>
                            {g.ghiChu && (
                              <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1" title={g.ghiChu}>
                                {g.ghiChu}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-xs font-medium text-slate-700">
                            {g.nguoiThucHien || "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-xs text-slate-500">
            Hiển thị <b className="text-slate-700">{filteredDs.length}</b> / {ds.length} giao dịch • Tổng
            giá trị lọc: <b className="text-teal-700 font-mono">{formatVND(filteredTienTotal)}</b>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition cursor-pointer"
          >
            Đóng cửa sổ
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
