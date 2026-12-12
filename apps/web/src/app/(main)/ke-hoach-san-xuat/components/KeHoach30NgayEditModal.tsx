"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, X, Save, Image as ImageIcon, Loader2, Palette, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Portal } from "@/components/ui/Portal";
import { DropImageZone } from "@/components/ui/DropImageZone";
import {
  coQuan,
  inferThuongHieuFromRow,
  type KeHoach30NgayItem,
  type SelectOption,
  type ThuongHieuKHSX,
} from "@/lib/data/ke-hoach-30-ngay-store";
import { uploadProductFile } from "@/lib/product-upload";
import { getAllInventory } from "@/lib/inventory-engine";
import { KHO_VAT_TU } from "@/lib/data/real-data";
import { readCachedAccessoryInventory } from "@/lib/kho-phu-lieu-deduct";
import type { KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import {
  getActiveLoaiSanPhamOptions,
  getLoaiSanPhamRule,
  REF_CATALOG_CHANGED_EVENT,
} from "@/lib/data/reference-master-store";
import {
  buildKhoPhuLieuSelectOptions,
  buildKhoVaiSelectOptions,
  isAoTruOrBoTru,
  normalizeKhoText,
  resolveKhoPhuLieuTenVT,
  resolveKhoVaiCanonical,
  resolveStandardMaterialsByBrandAndProduct,
} from "@/lib/khsx30-warehouse-sync";

const DEFAULT_LOAI_SP_FALLBACK = ["Bộ Trụ", "Áo Trụ lẻ", "Áo Trụ M", "Áo Trụ", "Bộ Tròn", "Áo Tròn lẻ", "Quần", "Phụ kiện"];

export interface ColorSlotRow {
  existingId?: string;
  thuTu?: number;
  hinhAnh: string;
  mauAo: string;
  mauQuan: string;
  kieuBoCo: "phoi" | "theo";
  mauBoCo: string;
  nut: string;
  slKeHoach: string;
  slBoCo: string;
}

export interface KeHoach30NgayEditModalProps {
  open: boolean;
  onClose: () => void;
  editing: KeHoach30NgayItem | null;
  siblingRows?: KeHoach30NgayItem[];
  defaultTrangThai: "du_kien" | "chinh_thuc";
  nextThuTu: number;
  mauVaiOptions: SelectOption[];
  nutOptions: SelectOption[];
  dayKeoOptions: SelectOption[];
  lungThunOptions: SelectOption[];
  baoBiOptions: SelectOption[];
  nhanOptions: SelectOption[];
  theBaiOptions: SelectOption[];
  onSaveBatch: (
    rows: Array<{
      id?: string;
      payload: Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">;
    }>
  ) => Promise<void>;
}

function ensureOptionPresent(options: SelectOption[], currentValue?: string): SelectOption[] {
  const val = (currentValue || "").trim();
  if (!val) return options;
  if (options.some((o) => o.value === val)) return options;
  return [{ value: val, label: `${val} (đã lưu)` }, ...options];
}

function normalizeStr(s?: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

function emptySlot(sl = "150", slBo = "150"): ColorSlotRow {
  return {
    hinhAnh: "",
    mauAo: "",
    mauQuan: "",
    kieuBoCo: "phoi",
    mauBoCo: "",
    nut: "",
    slKeHoach: sl,
    slBoCo: slBo,
  };
}

export function KeHoach30NgayEditModal({
  open,
  onClose,
  editing,
  siblingRows,
  defaultTrangThai,
  nextThuTu,
  mauVaiOptions,
  nutOptions,
  dayKeoOptions,
  lungThunOptions,
  baoBiOptions,
  nhanOptions,
  theBaiOptions,
  onSaveBatch,
}: KeHoach30NgayEditModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mainImgInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<number | "main" | null>(null);
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const [anhChinh, setAnhChinh] = useState("");
  const [saving, setSaving] = useState(false);

  // Thông tin chung của 1 mã hàng (4 màu dùng chung)
  const [maSP, setMaSP] = useState("");
  const [loaiSP, setLoaiSP] = useState("Bộ Trụ");
  const [loaiSPOptions, setLoaiSPOptions] = useState<string[]>(DEFAULT_LOAI_SP_FALLBACK);
  useEffect(() => {
    const syncLoai = () => {
      const opts = getActiveLoaiSanPhamOptions();
      if (opts.length > 0) setLoaiSPOptions(opts);
    };
    syncLoai();
    window.addEventListener(REF_CATALOG_CHANGED_EVENT, syncLoai);
    return () => window.removeEventListener(REF_CATALOG_CHANGED_EVENT, syncLoai);
  }, [open]);
  const [thuongHieu, setThuongHieu] = useState<ThuongHieuKHSX>("polomimin");
  const [giaiDoan, setGiaiDoan] = useState<1 | 2 | 3>(1);
  const [trangThai, setTrangThai] = useState<"du_kien" | "chinh_thuc">(defaultTrangThai);
  const [dmVaiChinh, setDmVaiChinh] = useState("0.35");
  const [dmBoCo, setDmBoCo] = useState("0");
  const [hoaHutCat, setHoaHutCat] = useState("5");
  const [hoaHutNhuom, setHoaHutNhuom] = useState("8");
  const [lungThun, setLungThun] = useState("");
  const [dayKeo, setDayKeo] = useState("");
  const [baoBi, setBaoBi] = useState("");
  const [nhan, setNhan] = useState("");
  const [theBai, setTheBai] = useState("");
  const [giaCongAo, setGiaCongAo] = useState("");
  const [giaCongQuan, setGiaCongQuan] = useState("");
  const [ngayBatDau, setNgayBatDau] = useState("");
  const [ngayKetThuc, setNgayKetThuc] = useState("");
  const [ghiChu, setGhiChu] = useState("");

  // 4 màu vải (4 Màu Áo + 4 Màu Quần + 4 Bo Cổ + 4 Ảnh SKU)
  const [colorSlots, setColorSlots] = useState<ColorSlotRow[]>([
    emptySlot(),
    emptySlot(),
    emptySlot(),
    emptySlot(),
  ]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const sourceRows =
        siblingRows && siblingRows.length > 0 ? siblingRows : [editing];
      const base = editing;

      setMaSP(base.maSP || "");
      setLoaiSP(base.loaiSP || "Bộ Trụ");
      const brand = inferThuongHieuFromRow(base);
      setThuongHieu(brand);
      setGiaiDoan((base.giaiDoan || 1) as 1 | 2 | 3);
      setTrangThai(base.trangThai);
      setDmVaiChinh(String(base.dmVaiChinh ?? 0));
      setDmBoCo(String(base.dmBoCo ?? 0));
      setHoaHutCat(String(base.hoaHutCat ?? 5));
      setHoaHutNhuom(String(base.hoaHutNhuom ?? 8));
      const khoVai = getAllInventory();
      const khoPhuLieu = readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[]);

      setLungThun(resolveKhoPhuLieuTenVT(base.lungThun, "thun", khoPhuLieu));
      setDayKeo(resolveKhoPhuLieuTenVT(base.dayKeo, "day keo", khoPhuLieu));
      setBaoBi(resolveKhoPhuLieuTenVT(base.baoBi, "bao bi", khoPhuLieu));
      setNhan(resolveKhoPhuLieuTenVT(base.nhan, "nhan", khoPhuLieu));
      setTheBai(resolveKhoPhuLieuTenVT(base.theBai, "the bai", khoPhuLieu));
      setGiaCongAo(base.giaCongAo !== undefined ? String(base.giaCongAo) : "");
      setGiaCongQuan(base.giaCongQuan !== undefined ? String(base.giaCongQuan) : "");
      setNgayBatDau(base.ngayBatDau || "");
      setNgayKetThuc(base.ngayKetThuc || "");
      setGhiChu(base.ghiChu || "");

      const mappedSlots: ColorSlotRow[] = sourceRows.map((r) => {
        const resolvedAo = resolveKhoVaiCanonical(r.mauAo, khoVai);
        const resolvedQuan = resolveKhoVaiCanonical(r.mauQuan, khoVai);
        const isTheo =
          Boolean(r.mauBoCo) &&
          (r.mauBoCo === r.mauAo ||
            r.mauBoCo === r.mauQuan ||
            r.mauBoCo === `Bo cổ ${r.mauAo}` ||
            normalizeKhoText(r.mauBoCo) === normalizeKhoText(resolvedAo));
        const resolvedBo = resolveKhoPhuLieuTenVT(r.mauBoCo, "bo", khoPhuLieu, isTheo ? resolvedAo : undefined);
        const resolvedNut = resolveKhoPhuLieuTenVT(r.nut, "nut", khoPhuLieu, resolvedAo);
        return {
          existingId: r.id,
          thuTu: r.thuTu,
          hinhAnh: r.hinhAnh || "",
          mauAo: resolvedAo,
          mauQuan: resolvedQuan,
          kieuBoCo: isTheo ? "theo" : "phoi",
          mauBoCo: resolvedBo,
          nut: resolvedNut,
          slKeHoach: String(r.slKeHoach ?? 0),
          slBoCo: String(r.slBoCo ?? 0),
        };
      });

      while (mappedSlots.length < 4) {
        mappedSlots.push(emptySlot(String(base.slKeHoach ?? 150), String(base.slBoCo ?? 150)));
      }
      setColorSlots(mappedSlots);
      setAnhChinh(mappedSlots.find((s) => s.hinhAnh)?.hinhAnh || "");
      const clickedIdx = mappedSlots.findIndex((s) => s.existingId === editing.id);
      setActiveSlotIdx(clickedIdx >= 0 ? clickedIdx : 0);
    } else {
      const khoPLInit = readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[]);
      const stdInit = resolveStandardMaterialsByBrandAndProduct({
        thuongHieu: "polomimin",
        loaiSP: "Bộ Trụ",
        khoPhuLieuList: khoPLInit,
      });
      setMaSP("");
      setLoaiSP("Bộ Trụ");
      setThuongHieu("polomimin");
      setGiaiDoan(1);
      setTrangThai(defaultTrangThai);
      setDmVaiChinh("0.35");
      setDmBoCo("0");
      setHoaHutCat("5");
      setHoaHutNhuom("8");
      setLungThun(stdInit.lungThun);
      setDayKeo(stdInit.dayKeo);
      setBaoBi(stdInit.baoBi);
      setNhan(stdInit.nhan);
      setTheBai(stdInit.theBai);
      setGiaCongAo("");
      setGiaCongQuan("");
      setNgayBatDau("");
      setNgayKetThuc("");
      setGhiChu("");
      setColorSlots([emptySlot(), emptySlot(), emptySlot(), emptySlot()]);
      setAnhChinh("");
      setActiveSlotIdx(0);
    }
  }, [open, editing, siblingRows, defaultTrangThai]);

  const liveKhoVaiOptions = useMemo(() => {
    return buildKhoVaiSelectOptions(getAllInventory());
  }, [open]);

  const liveKhoPhuLieu = useMemo(() => {
    return readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[]);
  }, [open]);

  const buildAccessoryOptions = (keyword: string): SelectOption[] => {
    return buildKhoPhuLieuSelectOptions(liveKhoPhuLieu, keyword);
  };

  const boCoKhoOpts = useMemo(() => buildAccessoryOptions("bo"), [liveKhoPhuLieu]);
  const nutBaseOpts = useMemo(() => buildAccessoryOptions("nut"), [liveKhoPhuLieu]);
  const dayKeoOpts = useMemo(() => ensureOptionPresent(buildAccessoryOptions("day keo"), dayKeo), [liveKhoPhuLieu, dayKeo]);
  const lungThunOpts = useMemo(() => ensureOptionPresent(buildAccessoryOptions("thun"), lungThun), [liveKhoPhuLieu, lungThun]);
  const baoBiOpts = useMemo(() => ensureOptionPresent(buildAccessoryOptions("bao bi"), baoBi), [liveKhoPhuLieu, baoBi]);
  const nhanOpts = useMemo(() => ensureOptionPresent(buildAccessoryOptions("nhan"), nhan), [liveKhoPhuLieu, nhan]);
  const theBaiOpts = useMemo(() => ensureOptionPresent(buildAccessoryOptions("the bai"), theBai), [liveKhoPhuLieu, theBai]);

  const previewStats = useMemo(() => {
    const activeRows = colorSlots.filter((s) => s.existingId || s.mauAo || s.mauQuan || Number(s.slKeHoach) > 0);
    const totalSL = activeRows.reduce((sum, s) => sum + (Number(s.slKeHoach) || 0), 0);
    const dm = Number(dmVaiChinh) || 0;
    const hhCat = Number(hoaHutCat) || 0;
    const hhNhuom = Number(hoaHutNhuom) || 0;
    const vaiChinhKg = totalSL * dm;
    const vaiMocKg = vaiChinhKg * (1 + hhCat / 100) * (1 + hhNhuom / 100);
    return {
      soMau: activeRows.length,
      totalSL,
      vaiChinhKg,
      soCayChinh: vaiChinhKg / 20,
      vaiMocKg,
      soCayMoc: vaiMocKg / 20,
    };
  }, [colorSlots, dmVaiChinh, hoaHutCat, hoaHutNhuom]);

  if (!open) return null;

  const updateSlot = (idx: number, patch: Partial<ColorSlotRow>) => {
    setColorSlots((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleImagePickForSlot = async (slotIdx: number | "main", file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(slotIdx);
    try {
      const url = await uploadProductFile(file, "ke-hoach-30-ngay");
      if (slotIdx === "main") {
        setAnhChinh(url);
        toast.success("Đã tải Ảnh Chính cho mã hàng!");
      } else {
        updateSlot(slotIdx, { hinhAnh: url });
        toast.success(`Đã tải ảnh cho Màu #${slotIdx + 1}!`);
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không tải được ảnh");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maSP.trim()) {
      toast.error("Vui lòng nhập Mã SP");
      return;
    }
    const validSlots = colorSlots.filter(
      (s) => s.existingId || s.mauAo.trim() || s.mauQuan.trim() || s.hinhAnh
    );
    const rowsToSave = validSlots.length > 0 ? validSlots : [colorSlots[0]];

    setSaving(true);
    try {
      let runningThuTu = nextThuTu;
      const batch = rowsToSave.map((slot) => ({
        id: slot.existingId,
        payload: {
          thuTu: slot.thuTu ?? runningThuTu++,
          maSP: maSP.trim(),
          loaiSP: loaiSP.trim(),
          thuongHieu,
          mauChinh: slot.mauAo || "",
          hinhAnh: slot.hinhAnh || anhChinh || "",
          mauAo: slot.mauAo || "",
          mauQuan: coQuan(loaiSP) ? slot.mauQuan || "" : "",
          mauBoCo:
            slot.kieuBoCo === "theo"
              ? slot.mauAo || slot.mauQuan || slot.mauBoCo
              : slot.mauBoCo || "",
          giaiDoan,
          trangThai,
          slKeHoach: Number(slot.slKeHoach) || 0,
          dmVaiChinh: Number(dmVaiChinh) || 0,
          dmBoCo: Number(dmBoCo) || 0,
          hoaHutCat: hoaHutCat !== "" ? Number(hoaHutCat) : 5,
          hoaHutNhuom: hoaHutNhuom !== "" ? Number(hoaHutNhuom) : 8,
          slBoCo: Number(slot.slBoCo) || 0,
          lungThun: coQuan(loaiSP) ? lungThun : "",
          dayKeo: coQuan(loaiSP) ? dayKeo : "",
          nut: slot.nut || "",
          baoBi,
          nhan,
          theBai,
          giaCongAo: giaCongAo ? Number(giaCongAo) : undefined,
          giaCongQuan: giaCongQuan ? Number(giaCongQuan) : undefined,
          ngayBatDau,
          ngayKetThuc,
          ghiChu,
        },
      }));

      await onSaveBatch(batch);
      onClose();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không lưu được mã kế hoạch");
    } finally {
      setSaving(false);
    }
  };

  const hasPants = coQuan(loaiSP);
  const activeSlot = colorSlots[activeSlotIdx] || colorSlots[0];
  const inputCls =
    "mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm outline-none focus:border-emerald-500";
  const labelCls = "block text-xs font-bold text-slate-700 dark:text-slate-200";

  return (
    <Portal>
      <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3">
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 w-[98vw] max-w-7xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-700 to-teal-700 text-white flex items-center justify-between">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold">
                {editing
                  ? `Chỉnh sửa Mã ${editing.maSP} (${colorSlots.length} màu vải áo & ${hasPants ? `${colorSlots.length} màu vải quần` : "áo rời"})`
                  : "Thêm Mã Kế Hoạch Mới (4 màu vải áo & 4 màu vải quần)"}
              </h3>
              <p className="text-[11px] text-emerald-100">
                1 mã gồm 4 màu vải (Áo + Quần + Bo cổ + Nút + Ảnh SP riêng từng màu) — đồng bộ trực tiếp từ Kho Vải &amp; Kho Phụ Liệu
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body 2 tầng */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
            {/* TẦNG 1: 1 ẢNH CHÍNH + 4 ẢNH MÀU VẢI + BẢNG 4 MÀU ÁO & 4 MÀU QUẦN */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Khối Trái (4/12): 1 Ảnh Chính lớn + 4 ô ảnh xếp dọc tương ứng 4 hàng màu vải */}
              <div className="lg:col-span-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    1. Ảnh Chính &amp; 4 Ảnh Màu Vải
                  </span>
                </div>

                <div className="grid grid-cols-12 gap-2.5 items-start">
                  {/* Ảnh chính vuông lớn bên trái (9/12) */}
                  <div className="col-span-9 flex flex-col gap-2">
                    <DropImageZone
                      onFiles={(files) => void handleImagePickForSlot("main", files[0])}
                      disabled={uploadingSlot !== null}
                      dropLabel="Thả ảnh chính vào đây"
                    >
                      <div
                        onClick={() => mainImgInputRef.current?.click()}
                        className="relative aspect-square w-full rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-emerald-500 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center cursor-pointer transition"
                      >
                        {anhChinh ? (
                          <>
                            <img src={anhChinh} alt={maSP || "Ảnh chính"} className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAnhChinh("");
                              }}
                              className="absolute top-2 right-2 p-1 rounded-full bg-black/60 text-white hover:bg-rose-600 cursor-pointer"
                              title="Xóa ảnh chính"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <div className="text-center p-3 text-slate-400">
                            <ImageIcon className="w-9 h-9 mx-auto mb-1 opacity-60" />
                            <div className="text-[11px] font-semibold">Ảnh chính mã {maSP || "SP"}</div>
                            <div className="text-[10px] opacity-75 mt-0.5">Kéo thả hoặc bấm chọn</div>
                          </div>
                        )}
                      </div>
                    </DropImageZone>
                    <input
                      ref={mainImgInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        void handleImagePickForSlot("main", f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => mainImgInputRef.current?.click()}
                      disabled={uploadingSlot !== null}
                      className="w-full py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {uploadingSlot === "main" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      {uploadingSlot === "main" ? "Đang tải..." : anhChinh ? "Đổi Ảnh Chính" : "Up Ảnh Chính"}
                    </button>
                  </div>

                  {/* 4 ô ảnh vuông 1:1 xếp dọc tương ứng 4 hàng #1..#4 (3/12) */}
                  <div className="col-span-3 flex flex-col gap-2">
                    {[0, 1, 2, 3].map((idx) => {
                      const slot = colorSlots[idx];
                      if (!slot) return null;
                      const swatch = getFabricSwatchImage(slot.mauAo);
                      return (
                        <DropImageZone
                          key={idx}
                          onFiles={(files) => void handleImagePickForSlot(idx, files[0])}
                          disabled={uploadingSlot !== null}
                          dropLabel={`#${idx + 1}`}
                        >
                          <label
                            onClick={() => setActiveSlotIdx(idx)}
                            className={`relative aspect-square w-full rounded-xl border-2 overflow-hidden flex items-center justify-center cursor-pointer transition ${
                              activeSlotIdx === idx
                                ? "border-emerald-600 ring-2 ring-emerald-500/25 bg-emerald-50"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400"
                            }`}
                            title={`Kéo thả hoặc bấm để up ảnh riêng cho Màu #${idx + 1} (${slot.mauAo || "chưa chọn"})`}
                          >
                            {slot.hinhAnh ? (
                              <img src={slot.hinhAnh} alt={`Màu ${idx + 1}`} className="w-full h-full object-cover" />
                            ) : swatch ? (
                              <img src={swatch} alt={`Màu ${idx + 1}`} className="w-full h-full object-cover opacity-55" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span className="absolute left-1 top-1 px-1 rounded bg-black/60 text-white text-[9px] font-bold">
                              #{idx + 1}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                void handleImagePickForSlot(idx, f);
                              }}
                            />
                          </label>
                        </DropImageZone>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Khối Phải (8/12): Bảng 4 Màu Vải (4 Màu Áo + 4 Màu Quần + Bo Cổ + Nút + SL) */}
              <div className="lg:col-span-8 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Palette className="w-4 h-4" />
                    2. Danh sách 4 Màu Vải Áo &amp; {hasPants ? "4 Màu Vải Quần" : "Bo Cổ"} (Từ Kho Vải &amp; Kho Phụ Liệu)
                  </div>
                  <button
                    type="button"
                    onClick={() => setColorSlots((prev) => [...prev, emptySlot(prev[0]?.slKeHoach || "150", prev[0]?.slBoCo || "150")])}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm màu
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 text-[11px]">
                        <th className="py-1.5 px-1.5 text-center">Màu</th>
                        <th className="py-1.5 px-1.5 text-center">Ảnh SKU</th>
                        <th className="py-1.5 px-1.5 text-left">Màu Áo (Kho Vải)</th>
                        <th className="py-1.5 px-1.5 text-left">Màu Quần (Kho Vải)</th>
                        <th className="py-1.5 px-1.5 text-left">Màu Bo Cổ (Kho Bo)</th>
                        <th className="py-1.5 px-1.5 text-left">Nút (Kho PL)</th>
                        <th className="py-1.5 px-1.5 text-right w-20">SL (SP)</th>
                        <th className="py-1.5 px-1.5 text-right w-20">SL Bo</th>
                        <th className="py-1.5 px-1 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700">
                      {colorSlots.map((slot, idx) => {
                        const aoOpts = ensureOptionPresent(liveKhoVaiOptions, slot.mauAo);
                        const quanOpts = ensureOptionPresent(liveKhoVaiOptions, slot.mauQuan);
                        const boOpts = ensureOptionPresent(boCoKhoOpts, slot.mauBoCo);
                        const nOpts = ensureOptionPresent(nutBaseOpts, slot.nut);
                        const swatch = getFabricSwatchImage(slot.mauAo);
                        return (
                          <tr
                            key={idx}
                            onClick={() => setActiveSlotIdx(idx)}
                            className={`transition ${
                              activeSlotIdx === idx
                                ? "bg-emerald-50/70 dark:bg-emerald-950/30"
                                : "hover:bg-white/80 dark:hover:bg-slate-900/40"
                            }`}
                          >
                            <td className="py-2 px-1.5 text-center font-extrabold text-emerald-700">#{idx + 1}</td>
                            <td className="py-2 px-1.5 text-center">
                              <DropImageZone
                                onFiles={(files) => void handleImagePickForSlot(idx, files[0])}
                                disabled={uploadingSlot !== null}
                                dropLabel="Thả"
                                className="inline-block"
                              >
                                <label className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white overflow-hidden cursor-pointer hover:border-emerald-500" title="Kéo thả hoặc bấm để up ảnh cho màu này">
                                  {slot.hinhAnh ? (
                                    <img src={slot.hinhAnh} alt="" className="w-full h-full object-cover" />
                                  ) : swatch ? (
                                    <img src={swatch} alt="" className="w-full h-full object-cover opacity-70" />
                                  ) : (
                                    <Upload className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = "";
                                      void handleImagePickForSlot(idx, f);
                                    }}
                                  />
                                </label>
                              </DropImageZone>
                            </td>
                            <td className="py-2 px-1.5 min-w-[165px]">
                              <select
                                value={slot.mauAo}
                                onChange={(e) => updateSlot(idx, { mauAo: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs outline-none focus:border-emerald-500"
                              >
                                <option value="">— Chọn màu áo —</option>
                                {aoOpts.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-1.5 min-w-[165px]">
                              <select
                                value={slot.mauQuan}
                                disabled={!hasPants}
                                onChange={(e) => updateSlot(idx, { mauQuan: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs outline-none focus:border-emerald-500 disabled:opacity-40"
                              >
                                <option value="">{hasPants ? "— Chọn màu quần —" : "Không có quần"}</option>
                                {quanOpts.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-1.5 min-w-[140px]">
                              <select
                                value={slot.mauBoCo}
                                onChange={(e) => updateSlot(idx, { mauBoCo: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs outline-none focus:border-emerald-500"
                              >
                                <option value="">— Bo cổ —</option>
                                {boOpts.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-1.5 min-w-[140px]">
                              <select
                                value={slot.nut}
                                onChange={(e) => updateSlot(idx, { nut: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs outline-none focus:border-emerald-500"
                              >
                                <option value="">— Nút —</option>
                                {nOpts.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-1.5">
                              <input
                                type="number"
                                min={0}
                                value={slot.slKeHoach}
                                onChange={(e) => updateSlot(idx, { slKeHoach: e.target.value })}
                                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-right font-bold tabular-nums"
                              />
                            </td>
                            <td className="py-2 px-1.5">
                              <input
                                type="number"
                                min={0}
                                value={slot.slBoCo}
                                onChange={(e) => updateSlot(idx, { slBoCo: e.target.value })}
                                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-right tabular-nums"
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              {!slot.existingId && colorSlots.length > 1 && (
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setColorSlots((prev) => prev.filter((_, i) => i !== idx));
                                    if (activeSlotIdx >= idx && activeSlotIdx > 0) setActiveSlotIdx(activeSlotIdx - 1);
                                  }}
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Xóa dòng màu chưa lưu"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* TẦNG 2: ĐỊNH DANH · ĐỊNH MỨC · PHỤ LIỆU CHUNG & LỊCH */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Khối Trái (3/12): Định danh mã */}
              <div className="lg:col-span-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  3. Định Danh Mã Hàng
                </div>
                <label className={labelCls}>
                  Mã SP <span className="text-rose-500">*</span>
                  <input type="text" required value={maSP} onChange={(e) => setMaSP(e.target.value)} className={`${inputCls} font-mono font-bold`} />
                </label>
                <label className={labelCls}>
                  Loại SP <span className="text-rose-500">*</span>
                  <select
                    value={loaiSP}
                    onChange={(e) => {
                      const nextLoai = e.target.value;
                      setLoaiSP(nextLoai);
                      const rule = getLoaiSanPhamRule(nextLoai);
                      if (!editing && rule?.dmVaiMacDinh) {
                        setDmVaiChinh(String(rule.dmVaiMacDinh));
                      }
                      const std = resolveStandardMaterialsByBrandAndProduct({
                        thuongHieu,
                        loaiSP: nextLoai,
                        khoPhuLieuList: liveKhoPhuLieu,
                      });
                      setLungThun(std.lungThun);
                      setDayKeo(std.dayKeo);
                      if (!isAoTruOrBoTru(nextLoai)) {
                        setColorSlots((prev) => prev.map((s) => ({ ...s, nut: "" })));
                      }
                    }}
                    className={inputCls}
                  >
                    {(loaiSPOptions.includes(loaiSP) ? loaiSPOptions : [loaiSP, ...loaiSPOptions]).map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className={labelCls}>
                  Thương Hiệu <span className="text-emerald-600 font-semibold">(Chuẩn PL)</span>
                  <select
                    value={thuongHieu}
                    onChange={(e) => {
                      const nextBrand = e.target.value as ThuongHieuKHSX;
                      setThuongHieu(nextBrand);
                      const std = resolveStandardMaterialsByBrandAndProduct({
                        thuongHieu: nextBrand,
                        loaiSP,
                        khoPhuLieuList: liveKhoPhuLieu,
                      });
                      setBaoBi(std.baoBi);
                      setNhan(std.nhan);
                      setTheBai(std.theBai);
                      toast.success(`Đã chuẩn hóa Bao bì · Nhãn · Thẻ bài theo ${nextBrand === "manpj" ? "ManPJ" : "Polomimin"}`);
                    }}
                    className={`${inputCls} font-bold text-emerald-700 dark:text-emerald-300`}
                  >
                    <option value="polomimin">Polomimin</option>
                    <option value="manpj">ManPJ</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className={labelCls}>
                    Giai Đoạn
                    <select
                      value={String(giaiDoan)}
                      onChange={(e) => setGiaiDoan((Number(e.target.value) || 1) as 1 | 2 | 3)}
                      className={inputCls}
                    >
                      <option value="1">GĐ 1 (01–10)</option>
                      <option value="2">GĐ 2 (11–20)</option>
                      <option value="3">GĐ 3 (21–30)</option>
                    </select>
                  </label>
                  <label className={labelCls}>
                    Trạng Thái
                    <select
                      value={trangThai}
                      onChange={(e) => setTrangThai(e.target.value as "du_kien" | "chinh_thuc")}
                      className={inputCls}
                    >
                      <option value="du_kien">Dự Kiến</option>
                      <option value="chinh_thuc">Chính Thức</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Khối Giữa (4/12): Định mức & Tổng 4 màu */}
              <div className="lg:col-span-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  4. Định Mức &amp; Tổng {previewStats.soMau} Màu
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className={labelCls}>
                    ĐM Vải Chính (kg/SP)
                    <input type="number" min={0} step="any" required value={dmVaiChinh} onChange={(e) => setDmVaiChinh(e.target.value)} className={inputCls} />
                  </label>
                  <label className={labelCls}>
                    ĐM Bo Cổ (kg/SP)
                    <input type="number" min={0} step="any" value={dmBoCo} onChange={(e) => setDmBoCo(e.target.value)} className={inputCls} />
                  </label>
                  <label className={labelCls}>
                    Hao Hụt Cắt (%)
                    <input type="number" min={0} step="any" value={hoaHutCat} onChange={(e) => setHoaHutCat(e.target.value)} className={inputCls} />
                  </label>
                  <label className={labelCls}>
                    Hao Hụt Nhuộm (%)
                    <input type="number" min={0} step="any" value={hoaHutNhuom} onChange={(e) => setHoaHutNhuom(e.target.value)} className={inputCls} />
                  </label>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-2.5 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-emerald-800 dark:text-emerald-300">Tổng SL cả mã ({previewStats.soMau} màu):</span>
                    <strong className="tabular-nums text-emerald-900 dark:text-emerald-200">
                      {previewStats.totalSL.toLocaleString("vi-VN")} SP
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-800 dark:text-emerald-300">Vải chính cần:</span>
                    <strong className="tabular-nums text-emerald-900 dark:text-emerald-200">
                      {previewStats.vaiChinhKg.toFixed(1)} kg (≈ {previewStats.soCayChinh.toFixed(1)} cây)
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-teal-800 dark:text-teal-300">Vải mộc nhuộm:</span>
                    <strong className="tabular-nums text-teal-900 dark:text-teal-200">
                      {previewStats.vaiMocKg.toFixed(1)} kg (≈ {previewStats.soCayMoc.toFixed(1)} cây)
                    </strong>
                  </div>
                </div>
              </div>

              {/* Khối Phải (5/12): Phụ liệu chung, Giá GC & Lịch */}
              <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-emerald-600" /> 5. Phụ Liệu Chung (Kho PL) &amp; Giá GC
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <label className={labelCls}>
                    Lưng Thun
                    <select value={lungThun} disabled={!hasPants} onChange={(e) => setLungThun(e.target.value)} className={`${inputCls} disabled:opacity-50`}>
                      <option value="">— Không có —</option>
                      {lungThunOpts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Dây Kéo
                    <select value={dayKeo} disabled={!hasPants} onChange={(e) => setDayKeo(e.target.value)} className={`${inputCls} disabled:opacity-50`}>
                      <option value="">— Không có —</option>
                      {dayKeoOpts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Bao Bì
                    <select value={baoBi} onChange={(e) => setBaoBi(e.target.value)} className={inputCls}>
                      <option value="">— Không có —</option>
                      {baoBiOpts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Nhãn
                    <select value={nhan} onChange={(e) => setNhan(e.target.value)} className={inputCls}>
                      <option value="">— Không có —</option>
                      {nhanOpts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Thẻ Bài
                    <select value={theBai} onChange={(e) => setTheBai(e.target.value)} className={inputCls}>
                      <option value="">— Không có —</option>
                      {theBaiOpts.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Giá GC Áo / Quần
                    <div className="flex gap-1 mt-1">
                      <input type="number" placeholder="Áo" min={0} value={giaCongAo} onChange={(e) => setGiaCongAo(e.target.value)} className="w-1/2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-xs" />
                      <input type="number" placeholder="Quần" min={0} value={giaCongQuan} onChange={(e) => setGiaCongQuan(e.target.value)} className="w-1/2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-xs" />
                    </div>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={labelCls}>
                    Ngày Bắt Đầu
                    <input type="date" value={ngayBatDau} onChange={(e) => setNgayBatDau(e.target.value)} className={inputCls} />
                  </label>
                  <label className={labelCls}>
                    Ngày Kết Thúc
                    <input type="date" value={ngayKetThuc} onChange={(e) => setNgayKetThuc(e.target.value)} className={inputCls} />
                  </label>
                </div>
                <label className={labelCls}>
                  Ghi chú
                  <input type="text" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} className={inputCls} placeholder="Ghi chú chung cho mã..." />
                </label>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || uploadingSlot !== null}
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "Đang lưu..." : `Lưu tất cả ${colorSlots.length} màu`}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}
