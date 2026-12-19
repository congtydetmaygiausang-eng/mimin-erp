"use client";

// ============ NV FORM MODAL (Add/Edit) ============
// Tach tu page.tsx (2026-08-05 - toi uu B.3)

import { useState, useEffect } from "react";
import { ImagePlus } from "lucide-react";
import { CrudModal } from "@/components/ui/CrudModal";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import { normalizeEmployeeRecord } from "@/lib/employee-records";
import type { NhanSuExt } from "../data";
import { ImagePreviewModal } from "./ImagePreviewModal";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import {
  formatPieceRateStartDateLabel,
  isGapXepOrUiPosition,
  normalizeIsoDateOnly,
  parseEmployeePieceRateConfig,
  serializeEmployeePieceRateConfig,
  PRODUCT_TYPE_DEFS,
  type EmployeePieceRateConfig,
  type ProductRateStageKey,
  type ProductTypeKey,
} from "@/lib/piece-rate-pricing";

export function NVFormModal({ mode, nv, existingCount, existingCodes, onClose, onSave }: { mode: "add" | "edit"; nv?: NhanSuExt; existingCount: number; existingCodes: string[]; onClose: () => void; onSave: (n: NhanSuExt) => Promise<void> }) {
  const [form, setForm] = useState<NhanSuExt>(nv ? {
    ...nv,
    trangThai: nv.trangThai || "dang_lam",
  } : {
    stt: existingCount + 1,
    maNV: `NV-${(Math.max(0, ...existingCodes.map((code) => Number(code.match(/^NV-?(\d+)$/i)?.[1] || 0))) + 1).toString().padStart(3, "0")}`,
    hoTen: "",
    ngaySinh: "",
    ngayCap: "",
    noiCap: "",
    gioiTinh: "Nam",
    cccd: "",
    sdt: "",
    email: "",
    diaChiTT: "",
    diaChiTamTru: "",
    viTri: "",
    ngayVaoLam: "",
    loaiHD: "",
    tinhTrangHN: "",
    soTK: "",
    nganHang: "",
    mst: "",
    bhxh: "",
    trangThai: "dang_lam",
    luongCB: 0,
    loaiLuong: "",
    boPhan: "Sản xuất",
    chucVu: "Công nhân",
    ngayVao: new Date().toISOString().split("T")[0],
    luongCung: 0,
    rating: 4,
    taiKhoan: "",
  } as NhanSuExt);

  const [uploadFiles, setUploadFiles] = useState<Partial<Record<"avatar" | "cccdFrontImage" | "cccdBackImage", UploadedFile>>>({});
  const [isUploading, setIsUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [pieceRates, setPieceRates] = useState<EmployeePieceRateConfig>(() =>
    parseEmployeePieceRateConfig(nv?.donGiaSP)
  );
  const isPieceRateRole = isGapXepOrUiPosition(form.chucVu, form.boPhan);

  const handlePiecePriceChange = (stage: ProductRateStageKey, productType: ProductTypeKey, rawValue: string) => {
    const num = Math.max(0, Math.round(Number(rawValue) || 0));
    setPieceRates((prev) => {
      const next: EmployeePieceRateConfig = {
        ...prev,
        [stage]: {
          ...prev[stage],
          [productType]: num,
        },
      };
      setForm((f) => ({ ...f, donGiaSP: serializeEmployeePieceRateConfig(next) }));
      return next;
    });
  };

  const handleLegacyPriceChange = (rawValue: string) => {
    const num = Math.max(0, Math.round(Number(rawValue) || 0));
    setPieceRates((prev) => {
      const next: EmployeePieceRateConfig = {
        ...prev,
        legacyPrice: num > 0 ? num : undefined,
      };
      setForm((f) => ({ ...f, donGiaSP: serializeEmployeePieceRateConfig(next) }));
      return next;
    });
  };

  const handleApplyUniformGroupPrice = (stage: ProductRateStageKey, price: number) => {
    if (price <= 0) return;
    setPieceRates((prev) => {
      const next: EmployeePieceRateConfig = {
        ...prev,
        [stage]: { aoTron: price, aoTru: price, boTron: price, boTru: price },
      };
      setForm((f) => ({ ...f, donGiaSP: serializeEmployeePieceRateConfig(next) }));
      return next;
    });
  };

  const handlePieceRateStartDateChange = (rawDate: string) => {
    const normalized = normalizeIsoDateOnly(rawDate);
    setPieceRates((prev) => {
      const next: EmployeePieceRateConfig = {
        ...prev,
        pieceRateStartDate: normalized,
      };
      setForm((f) => ({
        ...f,
        donGiaSP: serializeEmployeePieceRateConfig(next),
        loaiLuong: "Sản phẩm",
      }));
      return next;
    });
  };

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  const handleImageChange = (field: "avatar" | "cccdFrontImage" | "cccdBackImage", files: UploadedFile[]) => {
    const selected = files[files.length - 1];
    setUploadFiles((previous) => ({ ...previous, [field]: selected }));
    setForm((previous) => ({ ...previous, [field]: selected?.dataUrl ?? nv?.[field] ?? "" }));
  };

  const uploadImage = async (field: string, file: UploadedFile): Promise<string> => {
    const blob = await (await fetch(file.dataUrl)).blob();
    const safeCode = form.maNV.trim().replace(/[^a-zA-Z0-9-]/g, "-");
    const ext = file.name?.split(".").pop() || (file.type?.includes("png") ? "png" : "jpg");
    const path = `nhan-su/${safeCode}/${field}-${crypto.randomUUID()}.${ext}`;

    // 1. Thử upload qua API serverless /api/employee-uploads/ (service role, bypass RLS private bucket)
    try {
      const body = new FormData();
      body.append("file", blob, file.name || `${field}.${ext}`);
      body.append("path", path);

      const response = await fetch("/api/employee-uploads/", { method: "POST", body });
      if (response.ok) {
        const result = (await response.json()) as { path?: string; error?: string };
        if (result.path?.startsWith("nhan-su/")) {
          return result.path;
        }
      }
    } catch (apiErr) {
      console.warn("[NVFormModal] API upload error, falling back to direct Supabase upload:", apiErr);
    }

    // 2. Dự phòng upload trực tiếp Supabase Storage nếu API route không khả dụng
    if (isSupabaseEnabled && supabase) {
      try {
        const { data, error } = await supabase.storage.from("employee-documents").upload(path, blob, { upsert: true });
        if (!error && data?.path) {
          return path;
        }
        console.warn("[NVFormModal] Direct Supabase storage error:", error);
      } catch (storageErr) {
        console.warn("[NVFormModal] Direct Supabase storage exception:", storageErr);
      }
    }

    // 3. Fallback sang dataUrl để đảm bảo form luôn lưu thành công, không chặn người dùng
    return file.dataUrl;
  };

  const handleSubmit = async () => {
    const code = form.maNV.trim();
    if (!code || !form.hoTen.trim() || !form.sdt.trim()) {
      throw new Error("Vui lòng nhập mã nhân viên, họ tên và SĐT");
    }
    if (existingCodes.some((existing) => existing.trim().toLowerCase() === code.toLowerCase() && existing !== nv?.maNV)) {
      throw new Error("Mã nhân viên đã tồn tại. Vui lòng chọn mã khác");
    }
    if (!(form.cccdFrontImage || nv?.cccdFrontPath) || !(form.cccdBackImage || nv?.cccdBackPath)) {
      throw new Error("Vui lòng tải cả ảnh CCCD mặt trước và mặt sau trước khi lưu");
    }
    setIsUploading(true);
    try {
      const [avatar, front, back] = await Promise.all([
        uploadFiles.avatar ? uploadImage("avatar", uploadFiles.avatar) : nv?.avatarPath ?? form.avatar ?? "",
        uploadFiles.cccdFrontImage ? uploadImage("cccdFrontImage", uploadFiles.cccdFrontImage) : nv?.cccdFrontPath ?? form.cccdFrontImage ?? "",
        uploadFiles.cccdBackImage ? uploadImage("cccdBackImage", uploadFiles.cccdBackImage) : nv?.cccdBackPath ?? form.cccdBackImage ?? "",
      ]);
      const serializedDonGiaSP = isPieceRateRole
        ? serializeEmployeePieceRateConfig(pieceRates)
        : form.donGiaSP;
      const saved = {
        ...form,
        maNV: code,
        hoTen: form.hoTen.trim(),
        sdt: form.sdt.trim(),
        donGiaSP: serializedDonGiaSP,
        loaiLuong: isPieceRateRole ? "Sản phẩm" : form.loaiLuong,
        avatar,
        cccdFrontImage: front,
        cccdBackImage: back,
        oldMaNV: mode === "edit" ? nv?.maNV : undefined,
      };
      
      await onSave(saved as NhanSuExt);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <CrudModal open onClose={onClose} title={mode === "add" ? "Thêm nhân viên mới" : `Chỉnh sửa: ${nv?.hoTen}`} fields={[]} onSubmit={handleSubmit} maxWidth="3xl" submitLabel={isUploading ? "Đang lưu..." : "Lưu thay đổi"}>
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <button type="button" aria-label="Xem ảnh đại diện" disabled={!form.avatar} onClick={() => setPreviewImage(form.avatar || null)} className="w-24 h-24 shrink-0 rounded-full overflow-hidden bg-teal-600 text-white text-2xl font-bold">
              {form.avatar ? <img src={form.avatar} alt={form.hoTen || "Ảnh đại diện"} className="w-full h-full object-cover" /> : (form.hoTen.trim().charAt(0).toUpperCase() || "NV")}
            </button>
            <div className="min-w-0 flex-1 w-full space-y-2">
              <div className="font-semibold text-slate-900 dark:text-white break-words">{form.hoTen.trim() || "Nhân viên mới"}</div>
              <ImageUploader files={uploadFiles.avatar ? [uploadFiles.avatar] : []} onChange={(files) => handleImageChange("avatar", files)} category="avatar" accept="image/*" multiple={false} label="Ảnh đại diện" hint="Chọn ảnh chân dung thật, tối đa 5 MB" />
            </div>
          </div>
          {/* Form Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Mã NV *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.maNV} onChange={(e) => setForm({ ...form, maNV: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Họ tên *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.hoTen} onChange={(e) => setForm({ ...form, hoTen: e.target.value })} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ngày sinh</label>
              <input type="date" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.ngaySinh} onChange={(e) => setForm({ ...form, ngaySinh: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Giới tính</label>
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.gioiTinh} onChange={(e) => setForm({ ...form, gioiTinh: e.target.value })}>
                <option>Nam</option>
                <option>Nữ</option>
                <option>Khác</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">CCCD</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.cccd} onChange={(e) => setForm({ ...form, cccd: e.target.value })} placeholder="012345678901" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">SĐT *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.sdt} onChange={(e) => setForm({ ...form, sdt: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
              <input type="email" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1 flex items-center gap-1">
              <svg className="w-3.5 h-3.5 text-[#1877F2]" viewBox="0 0 24 24" fill="currentColor"><path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z"/></svg>
              Facebook URL
            </label>
            <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#1877F2]" value={form.facebookUrl || ""} onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })} placeholder="https://facebook.com/ten-nhan-vien" />
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <ImagePlus className="w-4 h-4 text-teal-600" />
              Ảnh CCCD và hồ sơ nhân viên
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { key: "cccdFrontImage", label: "CCCD mặt trước", preview: form.cccdFrontImage },
                { key: "cccdBackImage", label: "CCCD mặt sau", preview: form.cccdBackImage },
              ].map((item) => (
                <div key={item.key} className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-600 p-3 space-y-2">
                  {item.preview && !uploadFiles[item.key as "cccdFrontImage" | "cccdBackImage"] && (
                    <button type="button" onClick={() => setPreviewImage(item.preview || null)} className="w-full" aria-label={`Xem ${item.label}`}>
                      <img src={item.preview} alt={item.label} className="h-28 w-full rounded-xl object-contain" />
                    </button>
                  )}
                  <ImageUploader files={uploadFiles[item.key as "cccdFrontImage" | "cccdBackImage"] ? [uploadFiles[item.key as "cccdFrontImage" | "cccdBackImage"]!] : []} onChange={(files) => handleImageChange(item.key as "cccdFrontImage" | "cccdBackImage", files)} category={item.key} label={item.label} accept="image/*" multiple={false} />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Địa chỉ thường trú</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.diaChiTT || ""} onChange={(e) => setForm({ ...form, diaChiTT: e.target.value })} placeholder="Địa chỉ nơi ở hiện tại..." />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Địa chỉ tạm trú</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.diaChiTamTru || ""} onChange={(e) => setForm({ ...form, diaChiTamTru: e.target.value })} placeholder="Địa chỉ tạm trú..." />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Bộ phận *</label>
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.boPhan} onChange={(e) => setForm({ ...form, boPhan: e.target.value })}>
                <option>Sản xuất</option>
                <option>Kho vận</option>
                <option>QC</option>
                <option>Hành chính</option>
                <option>Kế toán</option>
                <option>Kinh doanh</option>
                <option>Quản lý</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Chức vụ</label>
              <input
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500"
                value={form.chucVu}
                onChange={(e) => {
                  const nextChucVu = e.target.value;
                  const nextIsPiece = isGapXepOrUiPosition(nextChucVu, form.boPhan);
                  setForm({
                    ...form,
                    chucVu: nextChucVu,
                    ...(nextIsPiece
                      ? pieceRates.pieceRateStartDate
                        ? { loaiLuong: "Sản phẩm" }
                        : { luongCB: 0, luongCung: 0, loaiLuong: "Sản phẩm" }
                      : {}),
                  });
                }}
                placeholder="Công nhân / Gấp Xếp / Nhân viên Ủi..."
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ngày vào</label>
              <input type="date" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.ngayVao} onChange={(e) => setForm({ ...form, ngayVao: e.target.value })} />
            </div>
          </div>

          {/* Trạng thái làm việc */}
          <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-2">
              Trạng thái nhân viên *
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, trangThai: "dang_lam" })}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm font-bold transition ${
                  form.trangThai !== "nghi_viec"
                    ? "bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-500/20"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${form.trangThai !== "nghi_viec" ? "bg-white animate-pulse" : "bg-emerald-500"}`} />
                Đang làm việc
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, trangThai: "nghi_viec" })}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-sm font-bold transition ${
                  form.trangThai === "nghi_viec"
                    ? "bg-rose-600 text-white border-rose-700 shadow-md ring-2 ring-rose-500/20"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${form.trangThai === "nghi_viec" ? "bg-white" : "bg-rose-500"}`} />
                Đã nghỉ việc
              </button>
            </div>
            {form.trangThai === "nghi_viec" && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-2 font-medium">
                * Nhân viên đã nghỉ việc sẽ có dấu hiệu nhận biết màu đỏ trên tab Nhân Sự và Chấm Công, đồng thời không xuất hiện trong kỳ tính lương mới.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Lương cơ bản (đ/tháng)</label>
              <input type="number" min={0} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-teal-500" value={form.luongCB ?? form.luongCung ?? 0} onChange={(e) => setForm({ ...form, luongCB: Number(e.target.value), luongCung: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Số tài khoản</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.soTK || ""} onChange={(e) => setForm({ ...form, soTK: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ngân hàng</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.nganHang || ""} onChange={(e) => setForm({ ...form, nganHang: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Đánh giá (1-5)</label>
              <input type="number" min={1} max={5} step={1} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.rating} onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ghi chú</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.ghiChu || ""} onChange={(e) => setForm({ ...form, ghiChu: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {isPieceRateRole ? "Đơn giá SP mặc định / dự phòng (đ/SP)" : "Đơn giá SP"}
              </label>
              {isPieceRateRole ? (
                <input
                  type="number"
                  min={0}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500"
                  value={pieceRates.legacyPrice ?? ""}
                  onChange={(e) => handleLegacyPriceChange(e.target.value)}
                  placeholder="Dùng khi báo cáo chưa phân loại SP (VD: 900)"
                />
              ) : (
                <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-teal-500" value={form.donGiaSP || ""} onChange={(e) => setForm({ ...form, donGiaSP: e.target.value })} placeholder="VD: Áo trụ: 1.400đ..." />
              )}
            </div>
          </div>

          {isPieceRateRole && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/70 dark:bg-teal-950/25 p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-teal-900 dark:text-teal-200">
                    Bảng Đơn Giá Lương Sản Phẩm (Gấp xếp &amp; Nhân viên Ủi)
                  </div>
                  <p className="text-[11.5px] text-teal-700 dark:text-teal-300 mt-0.5">
                    {pieceRates.pieceRateStartDate
                      ? `Từ ${formatPieceRateStartDateLabel(pieceRates.pieceRateStartDate)} trở đi tính lương sản phẩm theo báo cáo công việc (không tính OT giờ).`
                      : "Nhân sự Gấp xếp / Ủi tính lương theo sản lượng báo cáo công việc mỗi ngày, không tính lương tháng."}
                  </p>
                </div>
                {(form.luongCB || form.luongCung || 0) > 0 && !pieceRates.pieceRateStartDate && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, luongCB: 0, luongCung: 0, loaiLuong: "Sản phẩm" })}
                    className="self-start text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 transition-colors"
                  >
                    Đặt lương CB về 0 đ
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-teal-200/80 dark:border-teal-800/70 bg-white/85 dark:bg-slate-900/70 p-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex-1">
                    <label className="text-[11.5px] font-bold text-teal-900 dark:text-teal-200 block">
                      Ngày bắt đầu áp dụng lương SP (tùy chọn khi chuyển đổi giữa tháng)
                    </label>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Để trống nếu ăn lương SP cả tháng. Nhập mốc ngày nếu trước đó vẫn ăn lương tháng.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="date"
                      value={pieceRates.pieceRateStartDate || ""}
                      onChange={(e) => handlePieceRateStartDateChange(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold focus:ring-2 focus:ring-teal-500"
                    />
                    {pieceRates.pieceRateStartDate && (
                      <button
                        type="button"
                        onClick={() => handlePieceRateStartDateChange("")}
                        className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Xóa mốc
                      </button>
                    )}
                  </div>
                </div>
                {pieceRates.pieceRateStartDate && (
                  <div className="text-[11px] rounded-lg px-2.5 py-1.5 bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-sky-900 dark:text-sky-200 space-y-0.5">
                    {(form.luongCB || form.luongCung || 0) > 0 ? (
                      <>
                        <div>
                          • Trước <strong>{formatPieceRateStartDateLabel(pieceRates.pieceRateStartDate)}</strong>: tính lương tháng (<strong>{Number(form.luongCB ?? form.luongCung ?? 0).toLocaleString("vi-VN")} đ/tháng</strong>) + OT phát sinh trước mốc.
                        </div>
                        <div>
                          • Từ <strong>{formatPieceRateStartDateLabel(pieceRates.pieceRateStartDate)}</strong> trở đi: tính 100% lương SP từ báo cáo công việc, <strong>không tính OT theo giờ</strong>.
                        </div>
                      </>
                    ) : (
                      <div className="text-amber-800 dark:text-amber-300 font-medium">
                        Lưu ý: Lương cơ bản đang là 0 đ. Hãy nhập mức lương tháng cũ vào ô &ldquo;Lương cơ bản (đ/tháng)&rdquo; (VD: 8000000) để hệ thống tự tính những ngày trước {formatPieceRateStartDateLabel(pieceRates.pieceRateStartDate)}.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {(
                [
                  {
                    key: "gapXep" as const,
                    title: "1. Đơn giá sản phẩm Gấp xếp (đ/SP)",
                    accentClass: "border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900/70",
                    badgeClass: "text-emerald-800 dark:text-emerald-300",
                  },
                  {
                    key: "ui" as const,
                    title: "2. Đơn giá sản phẩm Nhân viên Ủi (đ/SP)",
                    accentClass: "border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900/70",
                    badgeClass: "text-sky-800 dark:text-sky-300",
                  },
                ] as const
              ).map((group) => (
                <div key={group.key} className={`rounded-xl border p-3 space-y-2.5 ${group.accentClass}`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`text-xs font-bold uppercase tracking-wide ${group.badgeClass}`}>
                      {group.title}
                    </span>
                    {Boolean(pieceRates.legacyPrice && pieceRates.legacyPrice > 0) && (
                      <button
                        type="button"
                        onClick={() => handleApplyUniformGroupPrice(group.key, pieceRates.legacyPrice || 0)}
                        className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 hover:bg-teal-100 text-slate-700 hover:text-teal-800 border border-slate-200 transition-colors"
                      >
                        Điền nhanh {pieceRates.legacyPrice?.toLocaleString("vi-VN")}đ cho cả 4 loại
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {PRODUCT_TYPE_DEFS.map((pt) => (
                      <div key={`${group.key}-${pt.key}`}>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                          {pt.label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={50}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-mono font-semibold focus:ring-2 focus:ring-teal-500"
                          value={pieceRates[group.key][pt.key] || ""}
                          onChange={(e) => handlePiecePriceChange(group.key, pt.key, e.target.value)}
                          placeholder="0 đ"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

      </CrudModal>
      <ImagePreviewModal src={previewImage} onClose={() => setPreviewImage(null)} />
    </>
  );
}
