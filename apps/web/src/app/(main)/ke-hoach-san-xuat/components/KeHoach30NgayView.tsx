"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Edit3, Trash2, Layers, CalendarDays, Printer, X, ArrowRightCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { CrudModal, type FieldDef } from "@/components/ui/CrudModal";
import { Portal } from "@/components/ui/Portal";
import {
  chuyenMaSangChinhThuc,
  coQuan,
  createKeHoach30Ngay,
  deleteKeHoach30Ngay,
  DINH_MUC_PHU_LIEU,
  fetchKeHoach30Ngay,
  fetchMauVaiOptions,
  fetchPhuLieuOptions,
  gomTheoGiaiDoan,
  gomTheoMau,
  KE_HOACH_30_NGAY_CHANGED_EVENT,
  QUY_DOI_KG_PHU_LIEU,
  tinhVaiTP,
  updateKeHoach30Ngay,
  type KeHoach30NgayItem,
  type SelectOption,
} from "@/lib/data/ke-hoach-30-ngay-store";
import { inPhieuDatVatTu } from "@/lib/phieu-dat-vat-tu-print";
import { uploadProductFile } from "@/lib/product-upload";
import { KeHoach30NgayQuickGenModal } from "./KeHoach30NgayQuickGenModal";
import { TachVatTuPanel } from "./TachVatTuPanel";

const LOAI_SP_OPTIONS = ["Bộ Trụ", "Áo Trụ lẻ", "Bộ Tròn", "Áo Tròn lẻ", "Quần", "Phụ kiện"];

function getColorHex(mau?: string): string {
  if (!mau) return "#ccc";
  const m = mau.toLowerCase();
  if (m.includes("trắng")) return "#f1f2f6";
  if (m.includes("đen")) return "#2f3542";
  if (m.includes("xám chì")) return "#57606f";
  if (m.includes("xám")) return "#a4b0be";
  if (m.includes("rêu")) return "#4b6584";
  if (m.includes("nâu") || m.includes("cacao") || m.includes("ca cao") || m.includes("bò")) return "#8b5a2b";
  if (m.includes("xanh đen") || m.includes("x.đen")) return "#0c2461";
  if (m.includes("đỏ")) return "#ff4757";
  if (m.includes("vàng") || m.includes("gừng") || m.includes("kem")) return "#eccc68";
  if (m.includes("xanh") || m.includes("x.nhớt") || m.includes("cổ vịt")) return "#1e90ff";
  if (m.includes("tím")) return "#9b59b6";
  if (m.includes("hồng") || m.includes("beige")) return "#ff9ff3";
  if (m.includes("cam")) return "#ffa502";
  return "#dfe4ea";
}

function boDauTV(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/** Bỏ tiền tố "Nút"/"-"/"·" khỏi tên phụ liệu để so khớp đúng tên màu, không dính chữ "Nút". */
function boTienToTen(label: string): string {
  return boDauTV(label)
    .replace(/^nut\s*[-·]?\s*/i, "")
    .replace(/[-·]/g, " ")
    .trim();
}

/** Lọc danh sách Nút theo màu áo (vải chính): ưu tiên khớp tên màu CHÍNH XÁC, rồi tới mã số màu, rồi từ khóa. */
function locPhuLieuTheoMau(options: SelectOption[], mau?: string): SelectOption[] {
  if (!mau) return options;
  const maMau = mau.match(/\d{2,3}/)?.[0];
  const tenMau = boDauTV(mau.replace(/\d+/g, "").replace(/[.-]/g, " ").trim());
  let matched: SelectOption[] = [];
  if (maMau) {
    matched = options.filter((o) => boDauTV(o.value).includes(maMau));
  }
  if (matched.length === 0 && tenMau) {
    matched = options.filter((o) => boTienToTen(o.value) === tenMau);
  }
  if (matched.length === 0 && tenMau) {
    const tuKhoa = tenMau.split(/\s+/).filter((w) => w.length >= 2);
    matched = options.filter((o) => {
      const label = boDauTV(o.value);
      return tuKhoa.some((w) => label.includes(w));
    });
  }
  return matched.length > 0 ? matched : options;
}

function fmtSo(n: number, soThapPhan = 0): string {
  return n.toLocaleString("vi-VN", { minimumFractionDigits: soThapPhan, maximumFractionDigits: soThapPhan });
}

/** Ước tính 1 cây vải ~ 20kg, dùng để quy đổi số kg sang số cây cho dễ đặt hàng. */
const KG_MOI_CAY_VAI = 20;
function soCayVai(kg: number): number {
  return kg / KG_MOI_CAY_VAI;
}

const O_SELECT_CLS =
  "w-full min-w-[84px] bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800 rounded px-1 py-1 text-xs cursor-pointer outline-none";
const O_INPUT_CLS =
  "w-full bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800 rounded px-1.5 py-1 text-xs outline-none";

/** Ô chọn (select) chỉnh sửa trực tiếp trên bảng, kiểu sheet — đổi là lưu luôn. */
function OSelect({
  value, options, onChange, emptyLabel, className, mono,
}: {
  value?: string; options: SelectOption[]; onChange: (v: string) => void; emptyLabel?: string; className?: string; mono?: boolean;
}) {
  return (
    <select
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      className={`${O_SELECT_CLS} ${mono ? "font-mono" : ""} ${className || ""}`}
    >
      {emptyLabel !== "" && <option value="">{emptyLabel ?? "— Không có —"}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

/** Ô nhập text/number/date chỉnh sửa trực tiếp trên bảng — lưu khi rời ô (blur) hoặc Enter. */
function OInput({
  value, onCommit, type = "text", className, step,
}: {
  value: string; onCommit: (v: string) => void; type?: string; className?: string; step?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <input
      type={type}
      step={step}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== value) onCommit(draft); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur(); }}
      className={`${O_INPUT_CLS} ${className || ""}`}
    />
  );
}

/** Ô phụ liệu: chọn tên (select) + hiển thị số lượng tự tính theo định mức ngay bên dưới. */
function OPhuLieuCell({
  value, options, loai, slKeHoach, apDung, onChange,
}: {
  value?: string; options: SelectOption[]; loai: keyof typeof DINH_MUC_PHU_LIEU; slKeHoach: number; apDung: boolean; onChange: (v: string) => void;
}) {
  if (!apDung) return <span className="text-slate-400 text-xs italic">Không áp dụng</span>;
  const dinhMuc = DINH_MUC_PHU_LIEU[loai];
  const soLuong = slKeHoach * dinhMuc;
  const quyDoi = QUY_DOI_KG_PHU_LIEU[loai];
  return (
    <div className="flex flex-col gap-0.5 min-w-[140px]">
      <OSelect value={value} options={options} onChange={onChange} />
      {value ? (
        <span className="text-[10px] text-slate-400 font-mono px-1">
          {fmtSo(soLuong)} cái{quyDoi ? ` (≈${(soLuong / quyDoi).toFixed(2)}kg)` : ""}
        </span>
      ) : null}
    </div>
  );
}

export function KeHoach30NgayView() {
  const [items, setItems] = useState<KeHoach30NgayItem[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<KeHoach30NgayItem | null>(null);
  const [mauVaiOptions, setMauVaiOptions] = useState<SelectOption[]>([]);
  const [nutOptions, setNutOptions] = useState<SelectOption[]>([]);
  const [dayKeoOptions, setDayKeoOptions] = useState<SelectOption[]>([]);
  const [lungThunOptions, setLungThunOptions] = useState<SelectOption[]>([]);
  const [baoBiOptions, setBaoBiOptions] = useState<SelectOption[]>([]);
  const [nhanOptions, setNhanOptions] = useState<SelectOption[]>([]);
  const [theBaiOptions, setTheBaiOptions] = useState<SelectOption[]>([]);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [locTrangThai, setLocTrangThai] = useState<"tat_ca" | "du_kien" | "chinh_thuc">("tat_ca");
  const [openQuickGen, setOpenQuickGen] = useState(false);
  const [openTachVatTu, setOpenTachVatTu] = useState(false);

  const refresh = async () => setItems(await fetchKeHoach30Ngay());

  /** Lưu 1 ô vừa sửa trực tiếp trên bảng (kiểu sheet) — gọi ngay khi đổi giá trị. */
  const luuTruong = async (id: string, patch: Partial<Omit<KeHoach30NgayItem, "id" | "createdAt" | "updatedAt">>) => {
    try {
      await updateKeHoach30Ngay(id, patch);
      await refresh();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không lưu được thay đổi");
    }
  };

  useEffect(() => {
    void refresh();
    const handler = () => { void refresh(); };
    window.addEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, handler);
    return () => window.removeEventListener(KE_HOACH_30_NGAY_CHANGED_EVENT, handler);
  }, []);

  useEffect(() => {
    fetchMauVaiOptions().then(setMauVaiOptions);
    fetchPhuLieuOptions({ loaiChiTiet: "Nút" }).then(setNutOptions);
    fetchPhuLieuOptions({ tenChua: "Dây kéo" }).then(setDayKeoOptions);
    fetchPhuLieuOptions({ tenChua: "Thun" }).then(setLungThunOptions);
    fetchPhuLieuOptions({ loaiChiTiet: "Phụ liệu" }).then(setBaoBiOptions);
    fetchPhuLieuOptions({ tenChua: "Nhãn" }).then(setNhanOptions);
    fetchPhuLieuOptions({ tenChua: "Thẻ bài" }).then(setTheBaiOptions);
  }, []);

  // 1 bảng duy nhất: Dự Kiến + Chính Thức chung, phân biệt bằng cột Trạng Thái.
  // `locTrangThai` chỉ là bộ lọc xem nhanh, không tách dữ liệu thành 2 bảng.
  const sorted = useMemo(() => [...items].sort((a, b) => a.thuTu - b.thuTu), [items]);
  const hienThi = useMemo(
    () => (locTrangThai === "tat_ca" ? sorted : sorted.filter((i) => i.trangThai === locTrangThai)),
    [sorted, locTrangThai]
  );
  const dongChinhThuc = useMemo(() => sorted.filter((i) => i.trangThai === "chinh_thuc"), [sorted]);
  const soDuKien = useMemo(() => items.filter((i) => i.trangThai === "du_kien").length, [items]);
  const soChinhThuc = useMemo(() => items.filter((i) => i.trangThai === "chinh_thuc").length, [items]);

  /** Nhóm các dòng Dự Kiến theo Mã SP — mỗi mã (nhiều màu) chuyển qua Chính Thức cùng lúc. */
  const nhomDuKienTheoMa = useMemo(() => {
    const map = new Map<string, { maSP: string; loaiSP: string; soDong: number; tongSL: number }>();
    items
      .filter((i) => i.trangThai === "du_kien")
      .forEach((i) => {
        const cur = map.get(i.maSP) || { maSP: i.maSP, loaiSP: i.loaiSP, soDong: 0, tongSL: 0 };
        cur.soDong += 1;
        cur.tongSL += i.slKeHoach;
        map.set(i.maSP, cur);
      });
    return Array.from(map.values());
  }, [items]);

  const chuyenQuaChinhThuc = async (maSP: string) => {
    try {
      await chuyenMaSangChinhThuc(maSP);
      await refresh();
      toast.success(`Đã chuyển mã ${maSP} sang Kế Hoạch Chính Thức`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Không chuyển được");
    }
  };

  const tongSP = hienThi.reduce((s, i) => s + i.slKeHoach, 0);
  const tongVai = hienThi.reduce((s, i) => s + i.slKeHoach * i.dmVaiChinh, 0);
  const tongBoCo = hienThi.reduce((s, i) => s + i.slBoCo, 0);
  const tongVaiMocNhuom = hienThi.reduce((s, i) => s + tinhVaiTP(i).vaiMocNhuom, 0);

  const theoGiaiDoan = useMemo(() => gomTheoGiaiDoan(sorted), [sorted]);
  const theoMau = useMemo(() => gomTheoMau(sorted), [sorted]);

  const theoLoai = useMemo(() => {
    const map = new Map<string, { sl: number; vai: number; bo: number; dm: number }>();
    hienThi.forEach((i) => {
      const cur = map.get(i.loaiSP) || { sl: 0, vai: 0, bo: 0, dm: i.dmVaiChinh };
      cur.sl += i.slKeHoach;
      cur.vai += i.slKeHoach * i.dmVaiChinh;
      cur.bo += i.slBoCo;
      map.set(i.loaiSP, cur);
    });
    return Array.from(map.entries()).map(([loaiSP, v]) => ({ loaiSP, ...v }));
  }, [hienThi]);

  const fields: FieldDef[] = useMemo(() => [
    { name: "maSP", label: "Mã SP", type: "text", required: true, placeholder: "B-14" },
    {
      name: "loaiSP", label: "Loại SP", type: "select", required: true,
      options: LOAI_SP_OPTIONS.map((v) => ({ value: v, label: v })),
    },
    { name: "hinhAnh", label: "Hình Ảnh Sản Phẩm", type: "image" },
    {
      name: "mauAo", label: "Màu Áo", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...mauVaiOptions],
      clearOnChange: ["mauBoCo"],
    },
    {
      name: "mauQuan", label: "Màu Quần", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...mauVaiOptions],
      clearOnChange: ["mauBoCo"],
    },
    {
      name: "kieuBoCo", label: "Bo Cổ", type: "select",
      options: [
        { value: "phoi", label: "Phối màu khác" },
        { value: "theo", label: "Theo màu áo/quần" },
      ],
      emptyLabel: "-- Chọn kiểu bo cổ --",
      clearOnChange: ["mauBoCo"],
    },
    {
      name: "mauBoCo", label: "Màu Bo Cổ", type: "select",
      options: (values) => {
        if (values.kieuBoCo === "theo") {
          const matchColor = values.mauAo || values.mauQuan;
          return matchColor ? [{ value: matchColor, label: `${matchColor} (theo áo/quần)` }] : [];
        }
        return mauVaiOptions;
      },
      disabled: (values) => values.kieuBoCo === "theo" && !(values.mauAo || values.mauQuan),
      emptyLabel: "— Không có —",
    },
    {
      name: "giaiDoan", label: "Giai Đoạn", type: "select", required: true,
      options: [
        { value: "1", label: "Giai đoạn 1 (Ngày 01 – 10)" },
        { value: "2", label: "Giai đoạn 2 (Ngày 11 – 20)" },
        { value: "3", label: "Giai đoạn 3 (Ngày 21 – 30)" },
      ],
    },
    { name: "slKeHoach", label: "SL Kế Hoạch (SP)", type: "number", required: true, min: 0 },
    { name: "dmVaiChinh", label: "ĐM Vải Chính (kg/SP)", type: "number", required: true, min: 0, step: "any" },
    { name: "dmBoCo", label: "ĐM Bo Cổ/Phối (kg/SP)", type: "number", min: 0, step: "any" },
    { name: "hoaHutCat", label: "Hao Hụt Cắt (%)", type: "number", min: 0, step: "any" },
    { name: "hoaHutNhuom", label: "Hao Hụt Nhuộm (%)", type: "number", min: 0, step: "any" },
    { name: "slBoCo", label: "SL Bo Cổ (cái)", type: "number", required: true, min: 0 },
    {
      name: "lungThun", label: "Lưng Thun (chỉ SP có quần)", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...lungThunOptions],
      disabled: (values) => !coQuan(values.loaiSP),
    },
    {
      name: "dayKeo", label: "Dây Kéo (chỉ SP có quần)", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...dayKeoOptions],
      disabled: (values) => !coQuan(values.loaiSP),
    },
    {
      name: "nut", label: "Nút (tự gợi ý theo màu áo)", type: "select",
      options: (values) => {
        const mau = values.mauAo || values.mauQuan;
        return [{ value: "", label: "— Không có —" }, ...locPhuLieuTheoMau(nutOptions, mau)];
      },
    },
    {
      name: "baoBi", label: "Bao Bì", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...baoBiOptions],
    },
    {
      name: "nhan", label: "Nhãn", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...nhanOptions],
    },
    {
      name: "theBai", label: "Thẻ Bài", type: "select",
      options: [{ value: "", label: "— Không có —" }, ...theBaiOptions],
    },
    { name: "giaCongAo", label: "Giá Gia Công Áo (đ/sp)", type: "number", min: 0 },
    { name: "giaCongQuan", label: "Giá Gia Công Quần (đ/sp)", type: "number", min: 0 },
    { name: "ngayBatDau", label: "Ngày Bắt Đầu", type: "date" },
    { name: "ngayKetThuc", label: "Ngày Kết Thúc", type: "date" },
    { name: "ghiChu", label: "Ghi chú", type: "textarea", rows: 2 },
  ], [mauVaiOptions, nutOptions, dayKeoOptions, lungThunOptions, baoBiOptions, nhanOptions, theBaiOptions]);

  return (
    <div className="space-y-4 animate-fade-in w-full">
      {/* THANH ĐIỀU KHIỂN: lọc nhanh theo trạng thái (vẫn 1 bảng) + các hành động */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-2 shadow-2xs">
        <div className="flex items-center gap-1">
          {([
            { key: "tat_ca", nhan: "Tất cả", dem: items.length, mau: "bg-slate-700 border-slate-700" },
            { key: "du_kien", nhan: "Dự Kiến", dem: soDuKien, mau: "bg-amber-500 border-amber-500" },
            { key: "chinh_thuc", nhan: "Chính Thức", dem: soChinhThuc, mau: "bg-emerald-700 border-emerald-700" },
          ] as const).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setLocTrangThai(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                locTrangThai === t.key
                  ? `${t.mau} text-white shadow-sm`
                  : "bg-transparent border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {t.nhan} {t.dem > 0 && `(${t.dem})`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenQuickGen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> Lập Kế Hoạch Nhanh
          </button>
          <button
            type="button"
            onClick={() => setOpenTachVatTu((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-4 h-4" /> Tách Vật Tư &amp; Đặt NCC
          </button>
          <button
            type="button"
            onClick={() => {
              if (dongChinhThuc.length === 0) { toast.info("Chưa có dòng Chính Thức nào để in"); return; }
              inPhieuDatVatTu(dongChinhThuc);
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> In Phiếu
          </button>
          <button
            type="button"
            onClick={() => { setEditing(null); setOpen(true); }}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Thêm dòng
          </button>
        </div>
      </div>

      {/* CHUYỂN NGUYÊN MÃ DỰ KIẾN -> CHÍNH THỨC: mỗi mã 1 chip, bấm là chuyển */}
      {nhomDuKienTheoMa.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Làm xong, chuyển qua Chính Thức:</span>
          {nhomDuKienTheoMa.map((n) => (
            <button
              key={n.maSP}
              type="button"
              onClick={() => chuyenQuaChinhThuc(n.maSP)}
              title={`Chuyển cả mã ${n.maSP} (${n.soDong} màu) sang Kế Hoạch Chính Thức`}
              className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" />
              <span className="font-mono">{n.maSP}</span>
              <span className="font-normal opacity-75">· {n.soDong} màu · {fmtSo(n.tongSL)} SP</span>
            </button>
          ))}
        </div>
      )}

      {/* LẬP KẾ HOẠCH NHANH — tạo nhanh các dòng Dự Kiến */}
      {openQuickGen && (
        <KeHoach30NgayQuickGenModal
          open={openQuickGen}
          onClose={() => setOpenQuickGen(false)}
          onDone={refresh}
          existingCount={items.length}
        />
      )}

      {/* TÁCH VẬT TƯ & CHUYỂN LỆNH ĐẶT NCC — chỉ bóc tách từ dòng Chính Thức */}
      {openTachVatTu && (
        <TachVatTuPanel open={openTachVatTu} onClose={() => setOpenTachVatTu(false)} items={dongChinhThuc} />
      )}

      {/* BẢNG CHÍNH */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-2.5 text-center">STT</th>
                <th className="py-2.5 px-3 text-center">Ảnh</th>
                <th className="py-2.5 px-3">Mã SP</th>
                <th className="py-2.5 px-3 text-center">Trạng Thái</th>
                <th className="py-2.5 px-3">Loại SP</th>
                <th className="py-2.5 px-3 text-center">Giai Đoạn</th>
                <th className="py-2.5 px-3">Màu Áo</th>
                <th className="py-2.5 px-3">Màu Quần</th>
                <th className="py-2.5 px-3">Màu Bo Cổ</th>
                <th className="py-2.5 px-3 text-right">SL Kế Hoạch (SP)</th>
                <th className="py-2.5 px-3 text-right">ĐM Vải Chính (kg/SP)</th>
                <th className="py-2.5 px-3 text-right">Vải Chính Cần (kg)</th>
                <th className="py-2.5 px-3 text-right">Số Cây Vải Chính</th>
                <th className="py-2.5 px-3 text-right">Vải Mộc Cần Nhuộm (kg)</th>
                <th className="py-2.5 px-3 text-right">Số Cây Vải Mộc</th>
                <th className="py-2.5 px-3 text-right">SL Bo Cổ (cái)</th>
                <th className="py-2.5 px-3">Lưng Thun</th>
                <th className="py-2.5 px-3">Dây Kéo</th>
                <th className="py-2.5 px-3">Nút</th>
                <th className="py-2.5 px-3">Bao Bì</th>
                <th className="py-2.5 px-3">Nhãn</th>
                <th className="py-2.5 px-3">Thẻ Bài</th>
                <th className="py-2.5 px-3 text-right">Giá GC Áo</th>
                <th className="py-2.5 px-3 text-right">Giá GC Quần</th>
                <th className="py-2.5 px-3 text-center">Ngày Bắt Đầu</th>
                <th className="py-2.5 px-3 text-center">Ngày Kết Thúc</th>
                <th className="py-2.5 px-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {hienThi.length === 0 ? (
                <tr>
                  <td colSpan={27} className="py-10 text-center text-slate-400">
                    Chưa có dòng kế hoạch nào. Bấm "Thêm dòng" để bắt đầu.
                  </td>
                </tr>
              ) : (
                hienThi.map((item, index) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-2 px-2.5 text-center font-bold text-slate-400">{index + 1}</td>
                    <td className="py-2 px-2.5 text-center">
                      {item.hinhAnh ? (
                        <img
                          src={item.hinhAnh}
                          alt={item.maSP}
                          className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 mx-auto cursor-zoom-in"
                          onClick={() => setZoomImg(item.hinhAnh!)}
                        />
                      ) : (
                        <span className="text-slate-300 text-[10px]">—</span>
                      )}
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        value={item.maSP}
                        onCommit={(v) => luuTruong(item.id, { maSP: v.trim() })}
                        className="font-mono font-bold text-emerald-700 dark:text-emerald-400 min-w-[56px]"
                      />
                    </td>
                    <td className="py-1 px-1 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          luuTruong(item.id, { trangThai: item.trangThai === "du_kien" ? "chinh_thuc" : "du_kien" })
                        }
                        title={item.trangThai === "du_kien" ? "Bấm để chuyển sang Chính Thức" : "Bấm để trả về Dự Kiến"}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer transition border ${
                          item.trangThai === "du_kien"
                            ? "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-500 hover:text-white hover:border-amber-500 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-400"
                            : "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-700 hover:text-white hover:border-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-400"
                        }`}
                      >
                        {item.trangThai === "du_kien" ? "Dự Kiến" : "Chính Thức"}
                      </button>
                    </td>
                    <td className="py-1 px-1">
                      <OSelect
                        value={item.loaiSP}
                        options={(LOAI_SP_OPTIONS.includes(item.loaiSP) ? LOAI_SP_OPTIONS : [item.loaiSP, ...LOAI_SP_OPTIONS]).map((v) => ({ value: v, label: v }))}
                        onChange={(v) => luuTruong(item.id, { loaiSP: v })}
                        emptyLabel="— Chọn —"
                      />
                    </td>
                    <td className="py-1 px-1 text-center">
                      <OSelect
                        value={String(item.giaiDoan || 1)}
                        options={[{ value: "1", label: "GĐ1" }, { value: "2", label: "GĐ2" }, { value: "3", label: "GĐ3" }]}
                        onChange={(v) => luuTruong(item.id, { giaiDoan: (Number(v) || 1) as 1 | 2 | 3 })}
                        emptyLabel=""
                        className="text-center font-bold"
                      />
                    </td>
                    <td className="py-1 px-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                          style={{ backgroundColor: getColorHex(item.mauAo) }}
                        />
                        <OSelect
                          value={item.mauAo}
                          options={mauVaiOptions}
                          onChange={(v) => luuTruong(item.id, { mauAo: v })}
                        />
                      </div>
                    </td>
                    <td className="py-1 px-1">
                      <OSelect value={item.mauQuan} options={mauVaiOptions} onChange={(v) => luuTruong(item.id, { mauQuan: v })} />
                    </td>
                    <td className="py-1 px-1">
                      <OSelect value={item.mauBoCo} options={mauVaiOptions} onChange={(v) => luuTruong(item.id, { mauBoCo: v })} />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="number"
                        value={String(item.slKeHoach)}
                        onCommit={(v) => luuTruong(item.id, { slKeHoach: Number(v) || 0 })}
                        className="text-right font-mono font-bold"
                      />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="number" step="0.01"
                        value={String(item.dmVaiChinh)}
                        onCommit={(v) => luuTruong(item.id, { dmVaiChinh: Number(v) || 0 })}
                        className="text-right font-mono"
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {fmtSo(item.slKeHoach * item.dmVaiChinh, 1)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500 dark:text-slate-400">
                      ≈{fmtSo(soCayVai(item.slKeHoach * item.dmVaiChinh), 1)} cây
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-teal-700 dark:text-teal-400">
                      {fmtSo(tinhVaiTP(item).vaiMocNhuom, 1)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500 dark:text-slate-400">
                      ≈{fmtSo(soCayVai(tinhVaiTP(item).vaiMocNhuom), 1)} cây
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="number"
                        value={String(item.slBoCo)}
                        onCommit={(v) => luuTruong(item.id, { slBoCo: Number(v) || 0 })}
                        className="text-right font-mono"
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.lungThun}
                        options={lungThunOptions}
                        loai="lungThun"
                        slKeHoach={item.slKeHoach}
                        apDung={coQuan(item.loaiSP)}
                        onChange={(v) => luuTruong(item.id, { lungThun: v })}
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.dayKeo}
                        options={dayKeoOptions}
                        loai="dayKeo"
                        slKeHoach={item.slKeHoach}
                        apDung={coQuan(item.loaiSP)}
                        onChange={(v) => luuTruong(item.id, { dayKeo: v })}
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.nut}
                        options={locPhuLieuTheoMau(nutOptions, item.mauAo)}
                        loai="nut"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { nut: v })}
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.baoBi}
                        options={baoBiOptions}
                        loai="baoBi"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { baoBi: v })}
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.nhan}
                        options={nhanOptions}
                        loai="nhan"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { nhan: v })}
                      />
                    </td>
                    <td className="py-1 px-1 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.theBai}
                        options={theBaiOptions}
                        loai="theBai"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { theBai: v })}
                      />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="number"
                        value={String(item.giaCongAo ?? "")}
                        onCommit={(v) => luuTruong(item.id, { giaCongAo: v ? Number(v) : undefined })}
                        className="text-right font-mono"
                      />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="number"
                        value={String(item.giaCongQuan ?? "")}
                        onCommit={(v) => luuTruong(item.id, { giaCongQuan: v ? Number(v) : undefined })}
                        className="text-right font-mono"
                      />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="date"
                        value={item.ngayBatDau || ""}
                        onCommit={(v) => luuTruong(item.id, { ngayBatDau: v })}
                        className="text-center font-mono"
                      />
                    </td>
                    <td className="py-1 px-1">
                      <OInput
                        type="date"
                        value={item.ngayKetThuc || ""}
                        onCommit={(v) => luuTruong(item.id, { ngayKetThuc: v })}
                        className="text-center font-mono"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => { setEditing(item); setOpen(true); }}
                          className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                          title="Sửa"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm(`Xóa dòng ${item.maSP} - ${item.mauAo}?`)) return;
                            try {
                              await deleteKeHoach30Ngay(item.id);
                              await refresh();
                              toast.success("Đã xóa dòng kế hoạch");
                            } catch (error: unknown) {
                              toast.error(error instanceof Error ? error.message : "Không xóa được");
                            }
                          }}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                          title="Xóa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {hienThi.length > 0 && (
              <tfoot className="bg-emerald-50 dark:bg-emerald-950/40 font-black text-xs border-t-2 border-emerald-200 dark:border-emerald-900">
                <tr>
                  <td colSpan={9} className="py-3 px-4 text-emerald-900 dark:text-emerald-300">TỔNG</td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-800 dark:text-emerald-300">{fmtSo(tongSP)}</td>
                  <td className="py-3 px-3 text-right text-slate-400">–</td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-800 dark:text-emerald-300">{fmtSo(tongVai, 1)}</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-500">≈{fmtSo(soCayVai(tongVai), 1)} cây</td>
                  <td className="py-3 px-3 text-right font-mono text-teal-700 dark:text-teal-400">{fmtSo(tongVaiMocNhuom, 1)}</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-500">≈{fmtSo(soCayVai(tongVaiMocNhuom), 1)} cây</td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-800 dark:text-emerald-300">{fmtSo(tongBoCo)}</td>
                  <td colSpan={8} className="py-3 px-3 text-slate-400">–</td>
                  <td colSpan={3} className="py-3 px-3 text-emerald-700 dark:text-emerald-400">
                    Trọn 30 Ngày
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {sorted.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {/* TỔNG HỢP THEO LOẠI SẢN PHẨM */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 font-bold text-sm flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" /> Tổng hợp theo loại sản phẩm
            </div>
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                <tr>
                  <th className="py-2 px-3 text-left">Loại SP</th>
                  <th className="py-2 px-3 text-right">Số lượng (SP)</th>
                  <th className="py-2 px-3 text-right">ĐM vải chính</th>
                  <th className="py-2 px-3 text-right">Vải chính cần (kg)</th>
                  <th className="py-2 px-3 text-right">SL Bo cổ (cái)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {theoLoai.map((r) => (
                  <tr key={r.loaiSP}>
                    <td className="py-2 px-3 font-semibold">{r.loaiSP}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(r.sl)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(r.dm, 2)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(r.vai, 1)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(r.bo)}</td>
                  </tr>
                ))}
                <tr className="bg-emerald-50 dark:bg-emerald-950/30 font-black">
                  <td className="py-2 px-3">TỔNG</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtSo(tongSP)}</td>
                  <td className="py-2 px-3 text-right text-slate-400">–</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtSo(tongVai, 1)}</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtSo(tongBoCo)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* KẾT QUẢ TỔNG HỢP (KPI) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4">
            <div className="font-bold text-sm flex items-center gap-2 mb-3">
              <CalendarDays className="w-4 h-4 text-emerald-600" /> Kết quả tổng hợp
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono">{fmtSo(tongSP)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Tổng sản lượng (SP)</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono">{fmtSo(tongVai, 1)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Vải chính cần (kg)</div>
              </div>
              <div className="rounded-xl bg-teal-50 dark:bg-teal-950/30 p-3 text-center">
                <div className="text-2xl font-black text-teal-700 dark:text-teal-400 font-mono">{fmtSo(tongVaiMocNhuom, 1)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Vải mộc cần nhuộm (kg)</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono">{fmtSo(tongBoCo)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Bo cổ cần (cái)</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {/* LỘ TRÌNH TỔNG THỂ 3 GIAI ĐOẠN */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 font-bold text-sm flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-emerald-600" /> Lộ Trình Tổng Thể 3 Giai Đoạn
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                  <tr>
                    <th className="py-2 px-3 text-left">Giai Đoạn</th>
                    <th className="py-2 px-3 text-right">Bộ Trụ/Tròn (SP)</th>
                    <th className="py-2 px-3 text-right">Áo/Quần lẻ (SP)</th>
                    <th className="py-2 px-3 text-right">Tổng SP</th>
                    <th className="py-2 px-3 text-right">Tổng Vải TP (kg)</th>
                    <th className="py-2 px-3 text-right">Vải Mộc Nhuộm (kg)</th>
                    <th className="py-2 px-3 text-right">Lưng Thun (kg)</th>
                    <th className="py-2 px-3 text-right">Dây Kéo (sợi)</th>
                    <th className="py-2 px-3 text-right">Nút (hạt)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {theoGiaiDoan.map((r) => (
                    <tr key={r.giaiDoan}>
                      <td className="py-2 px-3 font-semibold">
                        Giai đoạn {r.giaiDoan} <span className="text-slate-400 font-normal">(Ngày {(r.giaiDoan - 1) * 10 + 1}–{r.giaiDoan * 10})</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.boTru)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.aoLe)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{fmtSo(r.tongSP)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.tongVaiTP, 1)}</td>
                      <td className="py-2 px-3 text-right font-mono text-teal-700 dark:text-teal-400">{fmtSo(r.vaiMocNhuom, 1)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.lungThun, 2)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.dayKeo)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.nut)}</td>
                    </tr>
                  ))}
                  <tr className="bg-emerald-50 dark:bg-emerald-950/30 font-black">
                    <td className="py-2 px-3">TỔNG CẢ THÁNG</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.boTru, 0))}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.aoLe, 0))}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.tongSP, 0))}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.tongVaiTP, 0), 1)}</td>
                    <td className="py-2 px-3 text-right font-mono text-teal-700 dark:text-teal-400">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.vaiMocNhuom, 0), 1)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.lungThun, 0), 2)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.dayKeo, 0))}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.nut, 0))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* BẢNG GOM ĐẶT NHUỘM VẢI & ĐẶT NÚT THEO MÀU */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 font-bold text-sm flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" /> Gom Đặt Nhuộm Vải &amp; Đặt Nút Theo Màu
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 text-left">Màu</th>
                    <th className="py-2 px-3 text-right">Vải TP (kg)</th>
                    <th className="py-2 px-3 text-right">Vải Mộc Nhuộm (kg)</th>
                    <th className="py-2 px-3 text-right">Số Nút (hạt)</th>
                    <th className="py-2 px-3 text-right">Số Kg Nút</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {theoMau.length === 0 ? (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">Chưa có dữ liệu</td></tr>
                  ) : theoMau.map((r) => (
                    <tr key={r.mau}>
                      <td className="py-2 px-3 font-semibold flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0" style={{ backgroundColor: getColorHex(r.mau) }} />
                        {r.mau}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.tongVaiTP, 1)}</td>
                      <td className="py-2 px-3 text-right font-mono text-teal-700 dark:text-teal-400">{fmtSo(r.vaiMocNhuom, 1)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.soNut)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmtSo(r.soKgNut, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <CrudModal
        open={open}
        onClose={() => { setOpen(false); setEditing(null); }}
        title={editing ? `Sửa dòng: ${editing.maSP}` : "Thêm dòng kế hoạch 30 ngày"}
        fields={fields}
        onImageUpload={(file) => uploadProductFile(file, "ke-hoach-30-ngay")}
        initial={
          editing
            ? {
                maSP: editing.maSP,
                loaiSP: editing.loaiSP,
                hinhAnh: editing.hinhAnh || "",
                mauAo: editing.mauAo || "",
                mauQuan: editing.mauQuan || "",
                kieuBoCo:
                  editing.mauBoCo && (editing.mauBoCo === editing.mauAo || editing.mauBoCo === editing.mauQuan)
                    ? "theo"
                    : "phoi",
                mauBoCo: editing.mauBoCo || "",
                giaiDoan: String(editing.giaiDoan || 1),
                slKeHoach: String(editing.slKeHoach),
                dmVaiChinh: String(editing.dmVaiChinh),
                dmBoCo: String(editing.dmBoCo || 0),
                hoaHutCat: String(editing.hoaHutCat ?? 5),
                hoaHutNhuom: String(editing.hoaHutNhuom ?? 8),
                slBoCo: String(editing.slBoCo),
                lungThun: editing.lungThun || "",
                dayKeo: editing.dayKeo || "",
                nut: editing.nut || "",
                baoBi: editing.baoBi || "",
                nhan: editing.nhan || "",
                theBai: editing.theBai || "",
                giaCongAo: editing.giaCongAo !== undefined ? String(editing.giaCongAo) : "",
                giaCongQuan: editing.giaCongQuan !== undefined ? String(editing.giaCongQuan) : "",
                ngayBatDau: editing.ngayBatDau || "",
                ngayKetThuc: editing.ngayKetThuc || "",
                ghiChu: editing.ghiChu || "",
              }
            : { giaiDoan: "1", hoaHutCat: "5", hoaHutNhuom: "8" }
        }
        onSubmit={async (values) => {
          const payload = {
            thuTu: editing?.thuTu ?? items.length + 1,
            maSP: values.maSP.trim(),
            loaiSP: values.loaiSP.trim(),
            hinhAnh: values.hinhAnh || "",
            mauAo: values.mauAo || "",
            mauQuan: values.mauQuan || "",
            mauBoCo: values.mauBoCo || "",
            giaiDoan: (Number(values.giaiDoan) || 1) as 1 | 2 | 3,
            trangThai: editing ? editing.trangThai : (locTrangThai === "chinh_thuc" ? "chinh_thuc" : "du_kien"),
            slKeHoach: Number(values.slKeHoach),
            dmVaiChinh: Number(values.dmVaiChinh),
            dmBoCo: Number(values.dmBoCo) || 0,
            hoaHutCat: values.hoaHutCat !== undefined && values.hoaHutCat !== "" ? Number(values.hoaHutCat) : 5,
            hoaHutNhuom: values.hoaHutNhuom !== undefined && values.hoaHutNhuom !== "" ? Number(values.hoaHutNhuom) : 8,
            slBoCo: Number(values.slBoCo),
            lungThun: values.lungThun || "",
            dayKeo: values.dayKeo || "",
            nut: values.nut || "",
            baoBi: values.baoBi || "",
            nhan: values.nhan || "",
            theBai: values.theBai || "",
            giaCongAo: values.giaCongAo ? Number(values.giaCongAo) : undefined,
            giaCongQuan: values.giaCongQuan ? Number(values.giaCongQuan) : undefined,
            ngayBatDau: values.ngayBatDau || "",
            ngayKetThuc: values.ngayKetThuc || "",
            ghiChu: values.ghiChu || "",
          };
          if (editing) {
            await updateKeHoach30Ngay(editing.id, payload);
          } else {
            await createKeHoach30Ngay(payload);
          }
          await refresh();
        }}
        submitLabel={editing ? "Lưu thay đổi" : "Thêm dòng"}
      />

      {zoomImg && (
        <Portal>
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
            onClick={() => setZoomImg(null)}
          >
            <button
              type="button"
              className="absolute right-5 top-5 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
              onClick={() => setZoomImg(null)}
              aria-label="Đóng"
            >
              <X className="h-6 w-6" />
            </button>
            <img
              src={zoomImg}
              alt="Ảnh sản phẩm"
              className="max-h-[88vh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            />
          </div>
        </Portal>
      )}
    </div>
  );
}
