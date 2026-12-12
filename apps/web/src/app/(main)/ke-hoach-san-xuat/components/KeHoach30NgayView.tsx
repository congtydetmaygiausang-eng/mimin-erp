"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Edit3, Trash2, Layers, CalendarDays, Printer, X, ArrowRightCircle, Sparkles, LayoutGrid, Table2, Camera, Scissors, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { useLenhCat, generateLenhCatId, detectLoaiSP, type LenhCat, type MauVai } from "@/lib/data/lenh-cat-store";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { cloneChiPhiMap, DEFAULT_CHI_PHI_CO_DINH_FALLBACK, pickDefaultMauChiPhi } from "@/lib/mau-chi-phi-defaults";
import { Portal } from "@/components/ui/Portal";
import { DropImageZone } from "@/components/ui/DropImageZone";
import { KeHoach30NgayEditModal } from "./KeHoach30NgayEditModal";
import { getFabricSwatchImage } from "@/lib/fabric-swatches";
import { buildLenhCatFromKeHoach30Rows, buildWizardPrefillFromLenhCat } from "@/lib/khsx30-to-lenh-cat";
import { buildPresetRowsT01ToT15, PRESET_5_CUM_AO_TRU_T01_T15 } from "@/lib/data/preset-khsx-ao-tru-t01-t15";
import { getAllInventory, subscribeInventoryChanges, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import { KHO_VAT_TU, type KhoVai } from "@/lib/data/real-data";
import { KHO_PHU_LIEU_UPDATED_EVENT, readCachedAccessoryInventory } from "@/lib/kho-phu-lieu-deduct";
import type { KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { isFabricMatchingTerm } from "@/lib/ai-chia-cum-vai";
import {
  buildKhoPhuLieuSelectOptions,
  buildKhoVaiSelectOptions,
  isAoTruOrBoTru,
  resolveKhoPhuLieuTenVT,
  resolveKhoVaiCanonical,
  resolveStandardMaterialsByBrandAndProduct,
} from "@/lib/khsx30-warehouse-sync";
import {
  chuyenMaSangChinhThuc,
  coQuan,
  createKeHoach30Ngay,
  deleteKeHoach30Ngay,
  DINH_MUC_PHU_LIEU,
  fetchKeHoach30Ngay,
  gomTheoGiaiDoan,
  gomTheoMau,
  inferThuongHieuFromRow,
  KE_HOACH_30_NGAY_CHANGED_EVENT,
  QUY_DOI_KG_PHU_LIEU,
  tinhVaiTP,
  updateKeHoach30Ngay,
  type KeHoach30NgayItem,
  type SelectOption,
  type ThuongHieuKHSX,
} from "@/lib/data/ke-hoach-30-ngay-store";
import { inPhieuDatVatTu } from "@/lib/phieu-dat-vat-tu-print";
import { uploadProductFile } from "@/lib/product-upload";
import { TachVatTuPanel } from "./TachVatTuPanel";
import { getActiveLoaiSanPhamOptions, REF_CATALOG_CHANGED_EVENT } from "@/lib/data/reference-master-store";

const DEFAULT_LOAI_SP_OPTIONS = ["Bộ Trụ", "Áo Trụ lẻ", "Bộ Tròn", "Áo Tròn lẻ", "Quần", "Phụ kiện"];
let isAutoSeedingT01T15 = false;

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
  "w-full min-w-[125px] bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800 rounded-lg px-2 py-1.5 text-[13px] cursor-pointer outline-none";
const O_INPUT_CLS =
  "w-full bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800 rounded-lg px-2 py-1.5 text-[13px] outline-none";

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
  const router = useRouter();
  const { user } = useSession();
  const { dsLenhCat, themLenhCat, dsMauChiPhi } = useLenhCat();
  const { dsSanPham } = useDanhMucSP();
  const [items, setItems] = useState<KeHoach30NgayItem[]>([]);
  const [khoVaiList, setKhoVaiList] = useState<KhoVai[]>(() => getAllInventory());
  const [khoPhuLieuList, setKhoPhuLieuList] = useState<KhoAccessoryItem[]>(() =>
    readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[])
  );

  useEffect(() => {
    setKhoVaiList(getAllInventory());
    const unsubVai = subscribeInventoryChanges(() => setKhoVaiList(getAllInventory()));
    void syncInventoryWithSupabase().then(() => setKhoVaiList(getAllInventory()));

    const reloadPL = () => {
      setKhoPhuLieuList(readCachedAccessoryInventory(KHO_VAT_TU as unknown as KhoAccessoryItem[]));
    };
    window.addEventListener(KHO_PHU_LIEU_UPDATED_EVENT, reloadPL);
    return () => {
      unsubVai();
      window.removeEventListener(KHO_PHU_LIEU_UPDATED_EVENT, reloadPL);
    };
  }, []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<KeHoach30NgayItem | null>(null);
  const [loaiSPOptions, setLoaiSPOptions] = useState<string[]>(DEFAULT_LOAI_SP_OPTIONS);
  useEffect(() => {
    const syncLoai = () => {
      const opts = getActiveLoaiSanPhamOptions();
      if (opts.length > 0) setLoaiSPOptions(opts);
    };
    syncLoai();
    window.addEventListener(REF_CATALOG_CHANGED_EVENT, syncLoai);
    return () => window.removeEventListener(REF_CATALOG_CHANGED_EVENT, syncLoai);
  }, []);
  const mauVaiOptions = useMemo(() => buildKhoVaiSelectOptions(khoVaiList), [khoVaiList]);
  const boCoOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "bo"), [khoPhuLieuList]);
  const nutOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "nut"), [khoPhuLieuList]);
  const dayKeoOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "day keo"), [khoPhuLieuList]);
  const lungThunOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "thun"), [khoPhuLieuList]);
  const baoBiOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "bao bi"), [khoPhuLieuList]);
  const nhanOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "nhan"), [khoPhuLieuList]);
  const theBaiOptions = useMemo(() => buildKhoPhuLieuSelectOptions(khoPhuLieuList, "the bai"), [khoPhuLieuList]);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [locTrangThai, setLocTrangThai] = useState<"tat_ca" | "du_kien" | "chinh_thuc">("tat_ca");
  const [viewMode, setViewModeState] = useState<"table" | "card">("table");
  useEffect(() => {
    const saved = localStorage.getItem("mimin_khsx30_view_mode");
    if (saved === "card" || saved === "table") setViewModeState(saved);
  }, []);
  const setViewMode = (mode: "table" | "card") => {
    setViewModeState(mode);
    localStorage.setItem("mimin_khsx30_view_mode", mode);
  };
  const [openTachVatTu, setOpenTachVatTu] = useState(false);

  const refresh = async () => {
    setItems(await fetchKeHoach30Ngay());
    setLoadedOnce(true);
  };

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

  // Đối soát tồn kho thực tế cho từng dòng: Vải, Bo cổ, Phụ liệu -> Đủ điều kiện tạo lệnh sản xuất
  const doiSoatKhoRow = useMemo(() => {
    const normalize = (s?: string) =>
      String(s || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase()
        .trim();

    const boCoKho = khoPhuLieuList.filter((p) => {
      const l = normalize(`${p.loai} ${p.tenVT}`);
      return l.includes("bo co") || l.includes("bo ");
    });

    const matchAccessoryStock = (term: string, pool: KhoAccessoryItem[]): number | null => {
      const clean = normalize(term)
        .replace(/^bo\s*co\s*(tron\s*-\s*)?/i, "")
        .replace(/^nut\s*-\s*/i, "")
        .replace(/^vai[-\s]*\d+\s+/i, "")
        .replace(/\bx\s*\.\s*nhot\b/g, "xanh nhot")
        .replace(/\bx\s*\.\s*den\b/g, "xanh den")
        .replace(/\bx\s*nhot\b/g, "xanh nhot")
        .replace(/\bx\s*den\b/g, "xanh den")
        .trim();
      if (!clean) return null;
      const found = pool.find((p) => {
        const hay = normalize(`${p.maVT} ${p.tenVT} ${p.tenChuan || ""} ${p.mauSac || ""}`);
        return hay === clean || hay.includes(clean) || (p.mauSac && clean.includes(normalize(p.mauSac)));
      });
      return found ? Number(found.tonKho) || 0 : null;
    };

    const map = new Map<
      string,
      {
        duVai: boolean;
        vaiText: string;
        duBoCo: boolean;
        boText: string;
        duPhuLieu: boolean;
        plText: string;
        duDieuKienLenSX: boolean;
      }
    >();

    for (const item of items) {
      const { vaiChinhTP } = tinhVaiTP(item);
      // 1. Vải
      const fabricTerm = (item.mauAo || item.mauChinh || "").trim();
      const matchedVai = fabricTerm
        ? khoVaiList.find((v) =>
            isFabricMatchingTerm(
              { maVT: v.maVT, maMoi: v.maMoi, tenVT: v.tenChuan || v.tenVT, mauSac: v.mauChuan || v.mauSac },
              fabricTerm
            )
          )
        : undefined;
      const tonVaiKg = matchedVai ? Number(matchedVai.tonKho) || 0 : 0;
      const duVai = Boolean(matchedVai) && tonVaiKg >= vaiChinhTP;
      const vaiText = !fabricTerm
        ? "Chưa chọn màu"
        : !matchedVai
        ? "Chưa khớp kho"
        : duVai
        ? `Đủ (${fmtSo(tonVaiKg, 1)}kg)`
        : `Thiếu (${fmtSo(Math.max(0, vaiChinhTP - tonVaiKg), 1)}kg)`;

      // 2. Bo cổ
      let duBoCo = true;
      let boText = "Không cần";
      if ((item.slBoCo || 0) > 0) {
        const boTerm = (item.mauBoCo || item.mauAo || "").replace(/^Bo\s*cổ\s+/i, "").trim();
        const tonBo = boTerm ? matchAccessoryStock(boTerm, boCoKho) : null;
        if (tonBo === null) {
          duBoCo = false;
          boText = "Chưa có mã bo";
        } else {
          duBoCo = tonBo >= item.slBoCo;
          boText = duBoCo ? `Đủ (${fmtSo(tonBo)})` : `Thiếu (${fmtSo(item.slBoCo - tonBo)})`;
        }
      }

      // 3. Phụ liệu (Nút, Bao bì, Nhãn, Thẻ bài, Lưng thun, Dây kéo)
      const plChecks: Array<{ label: string; val?: string; need: number }> = [
        { label: "Nút", val: item.nut, need: (item.slBoCo || item.slKeHoach) * 4 },
        { label: "Bao bì", val: item.baoBi, need: item.slKeHoach },
        { label: "Nhãn", val: item.nhan, need: item.slKeHoach },
        { label: "Thẻ bài", val: item.theBai, need: item.slKeHoach },
      ];
      if (coQuan(item.loaiSP)) {
        plChecks.push({ label: "Lưng thun", val: item.lungThun, need: item.slKeHoach });
        plChecks.push({ label: "Dây kéo", val: item.dayKeo, need: item.slKeHoach });
      }
      const chosenChecks = plChecks.filter((c) => Boolean(c.val && c.val.trim()));
      let duPhuLieu = true;
      let plText = "Đủ PL";
      if (chosenChecks.length === 0) {
        duPhuLieu = true;
        plText = "Chưa chọn PL";
      } else {
        const thieuList: string[] = [];
        for (const c of chosenChecks) {
          const ton = matchAccessoryStock(c.val!, khoPhuLieuList);
          if (ton === null || ton < c.need) {
            thieuList.push(c.label);
          }
        }
        if (thieuList.length > 0) {
          duPhuLieu = false;
          plText = `Thiếu ${thieuList.join(", ")}`;
        }
      }

      map.set(item.id, {
        duVai,
        vaiText,
        duBoCo,
        boText,
        duPhuLieu,
        plText,
        duDieuKienLenSX: duVai && duBoCo && duPhuLieu,
      });
    }

    return map;
  }, [items, khoVaiList, khoPhuLieuList]);

  const thongKeDoiSoatKho = useMemo(() => {
    let duAll = 0;
    let thieu = 0;
    for (const r of hienThi) {
      const ds = doiSoatKhoRow.get(r.id);
      if (ds?.duDieuKienLenSX) duAll++;
      else thieu++;
    }
    return { duAll, thieu };
  }, [hienThi, doiSoatKhoRow]);

  // Nối dữ liệu với Lệnh Cắt theo Mã SP
  const lenhCatByMaSP = useMemo(() => {
    const map = new Map<string, LenhCat>();
    dsLenhCat
      .filter((lc) => !lc.daAn)
      .forEach((lc) => {
        const key = (lc.maSP || "").trim().toUpperCase();
        if (key && !map.has(key)) map.set(key, lc);
      });
    return map;
  }, [dsLenhCat]);

  const findLenhCatForMaSP = (maSP?: string): LenhCat | undefined => {
    const clean = (maSP || "").trim().toUpperCase();
    if (!clean) return undefined;
    return (
      lenhCatByMaSP.get(clean) ||
      dsLenhCat.find((lc) => !lc.daAn && lc.id.toUpperCase().endsWith(clean))
    );
  };

  // Gom theo 1 mã = 4 màu vải, và 1 bàn cắt = 3 mã hàng trên 1 cụm 4 màu vải
  const banCatGroups = useMemo(() => {
    const byMa = new Map<string, KeHoach30NgayItem[]>();
    hienThi.forEach((item) => {
      const k = (item.maSP || "").trim() || item.id;
      const list = byMa.get(k) || [];
      list.push(item);
      byMa.set(k, list);
    });
    const maList = Array.from(byMa.entries()).map(([maSP, rows]) => ({
      maSP,
      rows,
      loaiSP: rows[0]?.loaiSP || "Bộ Trụ",
      tongSL: rows.reduce((s, r) => s + (r.slKeHoach || 0), 0),
      soMau: rows.length,
      linkedLenhCat: findLenhCatForMaSP(maSP),
    }));

    const chunks: Array<{
      banIndex: number;
      maItems: typeof maList;
      daTaoHetLenhCat: boolean;
    }> = [];
    for (let i = 0; i < maList.length; i += 3) {
      const slice = maList.slice(i, i + 3);
      chunks.push({
        banIndex: Math.floor(i / 3) + 1,
        maItems: slice,
        daTaoHetLenhCat: slice.every((m) => Boolean(m.linkedLenhCat)),
      });
    }
    return chunks;
  }, [hienThi, lenhCatByMaSP, dsLenhCat]);

  const [creatingMaSP, setCreatingMaSP] = useState<string | null>(null);
  const [seedingT01T15, setSeedingT01T15] = useState(false);
  const [normalizingKho, setNormalizingKho] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);

  // Chuẩn hóa toàn bộ dòng KHSX theo đúng tên chuẩn Kho Vải & Kho Phụ Liệu
  const handleChuanHoaTheoKho = async () => {
    if (normalizingKho || items.length === 0) return;
    setNormalizingKho(true);
    try {
      let updatedCount = 0;
      for (const item of items) {
        const patch: Partial<KeHoach30NgayItem> = {};
        if (item.mauAo) {
          const tenChuanAo = resolveKhoVaiCanonical(item.mauAo, khoVaiList);
          if (tenChuanAo && item.mauAo !== tenChuanAo) patch.mauAo = tenChuanAo;
          if (tenChuanAo && item.mauChinh !== tenChuanAo) patch.mauChinh = tenChuanAo;
        }
        if (coQuan(item.loaiSP) && item.mauQuan) {
          const tenChuanQuan = resolveKhoVaiCanonical(item.mauQuan, khoVaiList);
          if (tenChuanQuan && item.mauQuan !== tenChuanQuan) patch.mauQuan = tenChuanQuan;
        }
        const aoHint = patch.mauAo || item.mauAo;
        const brand = inferThuongHieuFromRow(item);
        const std = resolveStandardMaterialsByBrandAndProduct({
          thuongHieu: brand,
          loaiSP: item.loaiSP,
          mauAo: aoHint,
          khoPhuLieuList,
        });

        const boChuan = resolveKhoPhuLieuTenVT(item.mauBoCo, "bo", khoPhuLieuList, aoHint);
        if (boChuan && item.mauBoCo !== boChuan) patch.mauBoCo = boChuan;

        if (isAoTruOrBoTru(item.loaiSP)) {
          const nutChuan = resolveKhoPhuLieuTenVT(item.nut, "nut", khoPhuLieuList, aoHint) || std.nut;
          if (nutChuan && item.nut !== nutChuan) patch.nut = nutChuan;
        } else if (item.nut) {
          patch.nut = "";
        }

        if (std.baoBi && item.baoBi !== std.baoBi) patch.baoBi = std.baoBi;
        if (std.nhan && item.nhan !== std.nhan) patch.nhan = std.nhan;
        if (std.theBai && item.theBai !== std.theBai) patch.theBai = std.theBai;

        if (coQuan(item.loaiSP)) {
          if (std.lungThun && item.lungThun !== std.lungThun) patch.lungThun = std.lungThun;
          if (std.dayKeo && item.dayKeo !== std.dayKeo) patch.dayKeo = std.dayKeo;
        } else {
          if (item.lungThun) patch.lungThun = "";
          if (item.dayKeo) patch.dayKeo = "";
        }

        if (Object.keys(patch).length > 0) {
          await updateKeHoach30Ngay(item.id, patch);
          updatedCount++;
        }
      }
      await refresh();
      toast.success(
        updatedCount > 0
          ? `Đã chuẩn hóa ${updatedCount} dòng KHSX theo đúng dữ liệu Kho Vải & Kho Phụ Liệu!`
          : "Tất cả dòng KHSX đã chuẩn khớp 1-1 với Kho Vải & Kho Phụ Liệu."
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không chuẩn hóa được theo kho");
    } finally {
      setNormalizingKho(false);
    }
  };

  const missingT01T15Count = useMemo(() => {
    const existingSet = new Set(items.map((i) => `${i.maSP.trim().toUpperCase()}::${(i.mauAo || "").trim().toUpperCase()}`));
    const presetRows = buildPresetRowsT01ToT15(1);
    return presetRows.filter((r) => !existingSet.has(`${r.maSP.toUpperCase()}::${(r.mauAo || "").toUpperCase()}`)).length;
  }, [items]);

  const handleNapVaXacNhanT01T15 = async () => {
    if (seedingT01T15) return;
    setSeedingT01T15(true);
    try {
      const currentItems = await fetchKeHoach30Ngay();
      const existingSet = new Set(
        currentItems.map((i) => `${i.maSP.trim().toUpperCase()}::${(i.mauAo || "").trim().toUpperCase()}`)
      );
      const presetRows = buildPresetRowsT01ToT15(currentItems.length + 1);
      let addedRows = 0;

      for (const r of presetRows) {
        const key = `${r.maSP.toUpperCase()}::${(r.mauAo || "").toUpperCase()}`;
        if (!existingSet.has(key)) {
          await createKeHoach30Ngay(r);
          addedRows++;
        }
      }

      const refreshed = await fetchKeHoach30Ngay();
      setItems(refreshed);

      // Tạo & xác nhận Lệnh Cắt (trangThai: "DaTao") cho cả 15 mã T-01..T-15 nếu chưa có
      let createdLC = 0;
      const workingLenhCat = [...dsLenhCat];
      const defaultMauCP = pickDefaultMauChiPhi(dsMauChiPhi);

      for (const cum of PRESET_5_CUM_AO_TRU_T01_T15) {
        for (const ma of cum.maList) {
          const existsLC = workingLenhCat.find(
            (lc) => !lc.daAn && ((lc.maSP || "").trim().toUpperCase() === ma.maSP || lc.id.toUpperCase().endsWith(ma.maSP))
          );
          if (existsLC) continue;

          const maRows = refreshed.filter((r) => r.maSP.trim().toUpperCase() === ma.maSP);
          if (maRows.length === 0) continue;
          const newId = generateLenhCatId(workingLenhCat);
          const newLC = buildLenhCatFromKeHoach30Rows({
            newId,
            maSP: ma.maSP,
            maRows,
            dsMauChiPhi,
            userName: user?.name || "Hệ thống",
            trangThaiLenh: "DaTao",
          });

          const saved = await themLenhCat(newLC, user ?? ({ id: "system", name: "Hệ thống", email: "", role: "admin" } as any));
          workingLenhCat.unshift(saved || newLC);
          createdLC++;
        }
      }

      toast.success(`Đã nạp ${addedRows} dòng KHSX Chính Thức và xác nhận ${createdLC} Lệnh cắt (T-01 → T-15)!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không nạp được bảng T-01..T-15");
    } finally {
      setSeedingT01T15(false);
    }
  };

  // Tự động dọn các dòng T-01..T-15 bị nhân đôi (nếu có) + nạp 1 lần duy nhất
  useEffect(() => {
    if (!loadedOnce || seedingT01T15 || isAutoSeedingT01T15) return;
    if (typeof window === "undefined") return;

    const runCleanupAndSeed = async () => {
      isAutoSeedingT01T15 = true;
      try {
        // 1. Dọn trùng lặp (maSP + mauAo) cho bộ T-01..T-15 nếu lỡ chạy 2 lần trước đó
        if (localStorage.getItem("mimin_deduped_t01_t15_v1") !== "1") {
          const seen = new Set<string>();
          const duplicateIds: string[] = [];
          for (const row of items) {
            if (/^T-(0[1-9]|1[0-5])$/i.test(row.maSP.trim())) {
              const key = `${row.maSP.trim().toUpperCase()}::${(row.mauAo || "").trim().toUpperCase()}`;
              if (seen.has(key)) {
                duplicateIds.push(row.id);
              } else {
                seen.add(key);
              }
            }
          }
          if (duplicateIds.length > 0) {
            for (const dupId of duplicateIds) {
              await deleteKeHoach30Ngay(dupId);
            }
            await refresh();
            toast.success(`Đã dọn ${duplicateIds.length} dòng T-01..T-15 bị trùng, giữ chuẩn 4 màu/mã!`);
          }
          localStorage.setItem("mimin_deduped_t01_t15_v1", "1");
        }

        // 2. Nạp 1 lần nếu thiếu
        if (missingT01T15Count > 0 && localStorage.getItem("mimin_auto_seeded_t01_t15_v1") !== "1") {
          localStorage.setItem("mimin_auto_seeded_t01_t15_v1", "1");
          await handleNapVaXacNhanT01T15();
        }
      } finally {
        isAutoSeedingT01T15 = false;
      }
    };

    void runCleanupAndSeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedOnce, missingT01T15Count]);

  const moFormTaoLenhCat = (maSP: string) => {
    const cleanMa = maSP.trim();
    if (!cleanMa) return;
    const existing = findLenhCatForMaSP(cleanMa);
    if (existing) {
      router.push(`/lenh-cat/${encodeURIComponent(existing.id)}`);
      return;
    }
    const maRows = sorted.filter((r) => r.maSP.trim().toUpperCase() === cleanMa.toUpperCase());
    if (maRows.length === 0) return;

    const previewLC = buildLenhCatFromKeHoach30Rows({
      newId: generateLenhCatId(dsLenhCat),
      maSP: cleanMa,
      maRows,
      dsMauChiPhi,
      userName: user?.name || "Người dùng",
      trangThaiLenh: "Nhap",
    });
    const prefill = buildWizardPrefillFromLenhCat(previewLC, maRows.find((r) => r.hinhAnh)?.hinhAnh);
    localStorage.setItem("mimin_prefill_lenh_cat_wizard", JSON.stringify(prefill));
    router.push("/lenh-cat/_tao-moi");
  };

  const taoLenhCatChoMaSP = async (maSP: string, openAfter = true): Promise<string | null> => {
    const cleanMa = maSP.trim();
    if (!cleanMa) return null;
    const existing = findLenhCatForMaSP(cleanMa);
    if (existing) {
      if (openAfter) {
        router.push(`/lenh-cat/${encodeURIComponent(existing.id)}`);
      }
      return existing.id;
    }

    const maRows = sorted.filter((r) => r.maSP.trim().toUpperCase() === cleanMa.toUpperCase());
    if (maRows.length === 0) return null;

    setCreatingMaSP(cleanMa);
    try {
      const newId = generateLenhCatId(dsLenhCat);
      const newLenhCat = buildLenhCatFromKeHoach30Rows({
        newId,
        maSP: cleanMa,
        maRows,
        dsMauChiPhi,
        userName: user?.name || "Người dùng",
        trangThaiLenh: "Nhap",
      });

      const saved = await themLenhCat(newLenhCat, user ?? ({ id: "system", name: "Hệ thống", email: "", role: "admin" } as any));
      const savedId = saved?.id || newId;
      toast.success(`Đã tạo Lệnh cắt ${savedId} cho mã ${cleanMa} (${maRows.length} màu vải)`);
      if (openAfter) {
        router.push(`/lenh-cat/${encodeURIComponent(savedId)}`);
      }
      return savedId;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không tạo được Lệnh cắt");
      return null;
    } finally {
      setCreatingMaSP(null);
    }
  };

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

  return (
    <div className="space-y-4 animate-fade-in w-full font-sans">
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                viewMode === "table"
                  ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-700"
              }`}
              title="Xem dạng bảng"
            >
              <Table2 className="w-3.5 h-3.5" /> Dạng bảng
            </button>
            <button
              type="button"
              onClick={() => setViewMode("card")}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                viewMode === "card"
                  ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-700"
              }`}
              title="Xem dạng thẻ card"
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Dạng thẻ
            </button>
          </div>
          {missingT01T15Count > 0 && (
            <button
              type="button"
              disabled={seedingT01T15}
              onClick={handleNapVaXacNhanT01T15}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Nạp đủ 15 mã T-01..T-15 (60 dòng 4 màu) ở trạng thái Chính Thức và xác nhận 15 Lệnh cắt"
            >
              <Scissors className="w-4 h-4" />
              {seedingT01T15 ? "Đang nạp T-01..T-15..." : `Nạp & Xác nhận T-01..T-15 (${missingT01T15Count} dòng)`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpenTachVatTu((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-4 h-4" /> Tách Vật Tư &amp; Đặt NCC
          </button>
          <button
            type="button"
            disabled={normalizingKho}
            onClick={() => void handleChuanHoaTheoKho()}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Chuẩn hóa tên màu vải, bo cổ, nút, bao bì, thẻ bài theo đúng dữ liệu Kho Vải & Kho Phụ Liệu"
          >
            <Sparkles className="w-4 h-4" />
            {normalizingKho ? "Đang chuẩn hóa..." : "Chuẩn hóa Kho Vải & PL"}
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

      {/* Đã bỏ Lập Kế Hoạch Nhanh theo yêu cầu */}

      {/* TÁCH VẬT TƯ & CHUYỂN LỆNH ĐẶT NCC — chỉ bóc tách từ dòng Chính Thức */}
      {openTachVatTu && (
        <TachVatTuPanel open={openTachVatTu} onClose={() => setOpenTachVatTu(false)} items={dongChinhThuc} />
      )}

      {/* BÀN CẮT 3 MÃ × 4 MÀU & NỐI DỮ LIỆU LỆNH CẮT */}
      {banCatGroups.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 p-3.5 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Scissors className="w-4 h-4" />
              Nối Bàn Cắt &amp; Lệnh Cắt (Chuẩn 1 mã = 4 màu vải · 1 bàn cắt = 3 mã hàng)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                Đủ ĐK lên SX: {thongKeDoiSoatKho.duAll}/{hienThi.length} dòng
              </span>
              {thongKeDoiSoatKho.thieu > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                  Thiếu/chưa khớp kho: {thongKeDoiSoatKho.thieu} dòng
                </span>
              )}
              <span className="text-slate-500">
                {banCatGroups.length} bàn cắt · {banCatGroups.reduce((s, b) => s + b.maItems.length, 0)} mã SP
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {banCatGroups.map((ban) => (
              <div
                key={ban.banIndex}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    Bàn cắt #{ban.banIndex} ({ban.maItems.length}/3 mã)
                  </span>
                  {!ban.daTaoHetLenhCat ? (
                    <button
                      type="button"
                      disabled={creatingMaSP !== null}
                      onClick={async () => {
                        for (const m of ban.maItems) {
                          if (!m.linkedLenhCat) {
                            await taoLenhCatChoMaSP(m.maSP, false);
                          }
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Scissors className="w-3 h-3" /> Tạo LC cả bàn
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      Đã nối đủ LC
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  {ban.maItems.map((m) => (
                    <div key={m.maSP} className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-slate-900 rounded-lg px-2 py-1 border border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{m.maSP}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${m.soMau === 4 ? "bg-teal-50 text-teal-700" : "bg-amber-50 text-amber-700"}`}>
                          {m.soMau} màu
                        </span>
                        <span className="text-slate-500 truncate">{fmtSo(m.tongSL)} SP</span>
                      </div>
                      {m.linkedLenhCat ? (
                        <button
                          type="button"
                          onClick={() => router.push(`/lenh-cat/${encodeURIComponent(m.linkedLenhCat!.id)}`)}
                          className="text-emerald-700 dark:text-emerald-300 font-mono font-bold hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {m.linkedLenhCat.id}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={creatingMaSP === m.maSP}
                          onClick={() => moFormTaoLenhCat(m.maSP)}
                          className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold cursor-pointer shrink-0"
                          title="Mở Form Tạo Lệnh Cắt đã điền sẵn dữ liệu từ KHSX"
                        >
                          + Tạo LC
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TỔNG MÀU VẢI, ẢNH SKU & BO CỔ THEO KHO */}
      {hienThi.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-teal-200/80 dark:border-teal-900/60 p-3.5 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
              <Layers className="w-4 h-4" />
              Tổng Màu Vải &amp; Bo Cổ (Đồng bộ Kho Vải · Kho Phụ Liệu)
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {theoMau.length} màu vải · Tổng {fmtSo(tongVai, 1)} kg (≈{fmtSo(soCayVai(tongVai), 1)} cây) · {fmtSo(tongBoCo)} bo cổ
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
            {theoMau.map((m) => {
              const matchedVai = khoVaiList.find((v) =>
                isFabricMatchingTerm(
                  { maVT: v.maVT, maMoi: v.maMoi, tenVT: v.tenChuan || v.tenVT, mauSac: v.mauChuan || v.mauSac },
                  m.mau
                )
              );
              const img = matchedVai?.hinhAnh || getFabricSwatchImage(m.mau);
              const tonKg = matchedVai ? Number(matchedVai.tonKho) || 0 : 0;
              const duVai = Boolean(matchedVai) && tonKg >= m.tongVaiTP;
              return (
                <div
                  key={m.mau}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-2 flex items-center gap-2"
                >
                  {img ? (
                    <img
                      src={img}
                      alt={m.mau}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-300 shrink-0 cursor-zoom-in"
                      onClick={() => setZoomImg(img)}
                    />
                  ) : (
                    <span
                      className="w-10 h-10 rounded-lg border border-slate-300 shrink-0"
                      style={{ backgroundColor: getColorHex(m.mau) }}
                    />
                  )}
                  <div className="min-w-0 flex-1 text-[11px]">
                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate" title={m.mau}>
                      {matchedVai ? `${matchedVai.maMoi || matchedVai.maVT} · ${matchedVai.tenChuan || matchedVai.tenVT}` : m.mau}
                    </div>
                    <div className="text-slate-500 tabular-nums">
                      Cần: <strong>{fmtSo(m.tongVaiTP, 1)} kg</strong> (≈{fmtSo(soCayVai(m.tongVaiTP), 1)} cây)
                    </div>
                    <div className={`font-bold tabular-nums ${duVai ? "text-emerald-700" : "text-rose-600"}`}>
                      {matchedVai ? (duVai ? `Kho đủ (${fmtSo(tonKg, 0)} kg)` : `Thiếu ${fmtSo(m.tongVaiTP - tonKg, 1)} kg`) : "Chưa khớp kho"}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CHẾ ĐỘ XEM DẠNG THẺ CARD HOẶC DẠNG BẢNG */}
      {viewMode === "card" ? (
        <div className="space-y-3">
          {hienThi.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 py-10 text-center text-slate-400 text-sm">
              Chưa có dòng kế hoạch nào. Bấm &ldquo;Thêm dòng&rdquo; để bắt đầu.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {hienThi.map((item, index) => {
                const { vaiChinhTP, vaiMocNhuom } = tinhVaiTP(item);
                const isChinhThuc = item.trangThai === "chinh_thuc";
                const swatchAoImg = getFabricSwatchImage(item.mauAo);
                const swatchQuanImg = getFabricSwatchImage(item.mauQuan || item.mauAo);
                const matchedVaiAo = item.mauAo
                  ? khoVaiList.find((v) =>
                      isFabricMatchingTerm(
                        { maVT: v.maVT, maMoi: v.maMoi, tenVT: v.tenChuan || v.tenVT, mauSac: v.mauChuan || v.mauSac },
                        item.mauAo!
                      )
                    )
                  : undefined;
                const matchedVaiQuan =
                  coQuan(item.loaiSP) && item.mauQuan
                    ? khoVaiList.find((v) =>
                        isFabricMatchingTerm(
                          { maVT: v.maVT, maMoi: v.maMoi, tenVT: v.tenChuan || v.tenVT, mauSac: v.mauChuan || v.mauSac },
                          item.mauQuan!
                        )
                      )
                    : undefined;
                const spInfo = dsSanPham.find(
                  (sp) => sp.id?.toUpperCase() === item.maSP.trim().toUpperCase() || (sp as { ma_sp?: string }).ma_sp?.toUpperCase() === item.maSP.trim().toUpperCase()
                );
                const tenSanPham = spInfo?.tenSP || `${item.loaiSP} ${item.maSP}`;
                const skuLabel = `${item.maSP}-${(item.mauAo || "CHUNG").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").replace(/[^a-zA-Z0-9]+/g, "").slice(0, 10).toUpperCase()}`;

                return (
                  <div
                    key={item.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-4"
                  >
                    {/* Card Header với Ảnh Bìa TO (w-44 h-44 / w-48 h-48) + Tên SP + Mã SKU + Nút Up ảnh */}
                    <div className="flex flex-col sm:flex-row items-start gap-4">
                      <DropImageZone
                        onFiles={async (files) => {
                          const file = files[0];
                          if (!file) return;
                          try {
                            const url = await uploadProductFile(file, "ke-hoach-30-ngay");
                            await updateKeHoach30Ngay(item.id, { hinhAnh: url });
                            await refresh();
                            toast.success(`Đã cập nhật ảnh cho ${item.maSP} (${item.mauAo || ""})`);
                          } catch (err: unknown) {
                            toast.error(err instanceof Error ? err.message : "Không tải được ảnh");
                          }
                        }}
                        dropLabel="Thả ảnh bìa"
                        className="w-full sm:w-44 sm:h-44 md:w-48 md:h-48 shrink-0"
                      >
                        <div className="relative w-full sm:w-44 sm:h-44 md:w-48 md:h-48 aspect-square rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden group shadow-xs">
                        {item.hinhAnh ? (
                          <img
                            src={item.hinhAnh}
                            alt={`${tenSanPham} - ${item.mauAo || ""}`}
                            className="w-full h-full object-cover cursor-zoom-in"
                            onClick={() => setZoomImg(item.hinhAnh!)}
                          />
                        ) : swatchAoImg ? (
                          <img
                            src={swatchAoImg}
                            alt={item.mauAo || item.maSP}
                            className="w-full h-full object-cover opacity-85"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-3 text-center">
                            <span
                              className="w-10 h-10 rounded-full border border-slate-300 mb-1.5"
                              style={{ backgroundColor: getColorHex(item.mauAo) }}
                            />
                            <span className="text-xs font-semibold">Chưa có ảnh bìa SP</span>
                          </div>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-bold">
                          Ảnh bìa SP
                        </span>
                        <label
                          className="absolute inset-x-2 bottom-2 py-1.5 rounded-xl bg-black/70 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                          title="Up ảnh bìa / ảnh SKU riêng cho màu này"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{item.hinhAnh ? "Đổi ảnh bìa" : "Up ảnh bìa"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              try {
                                const url = await uploadProductFile(file, "ke-hoach-30-ngay");
                                await updateKeHoach30Ngay(item.id, { hinhAnh: url });
                                await refresh();
                                toast.success(`Đã cập nhật ảnh cho ${item.maSP} (${item.mauAo || ""})`);
                              } catch (err: unknown) {
                                toast.error(err instanceof Error ? err.message : "Không tải được ảnh");
                              }
                            }}
                          />
                        </label>
                      </div>
                      </DropImageZone>

                      <div className="min-w-0 flex-1 w-full flex flex-col justify-between gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-400">#{index + 1}</span>
                              <span className="font-mono font-extrabold text-lg text-emerald-700 dark:text-emerald-400">
                                {item.maSP}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                                {item.loaiSP}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                                  inferThuongHieuFromRow(item) === "manpj"
                                    ? "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
                                    : "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                                }`}
                              >
                                {inferThuongHieuFromRow(item) === "manpj" ? "ManPJ" : "Polomimin"}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-xs font-bold text-teal-700 dark:text-teal-300">
                                GĐ {item.giaiDoan || "1"}
                              </span>
                            </div>

                            {/* Tên sản phẩm + SKU */}
                            <div className="mt-1 text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                              {tenSanPham}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-xs">
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-mono font-bold">
                                SKU: {skuLabel}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateKeHoach30Ngay(item.id, {
                                    trangThai: isChinhThuc ? "du_kien" : "chinh_thuc",
                                  });
                                  await refresh();
                                }}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold cursor-pointer ${
                                  isChinhThuc
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                                }`}
                                title="Bấm để đổi trạng thái Dự Kiến / Chính Thức"
                              >
                                {isChinhThuc ? "Chính Thức" : "Dự Kiến"}
                              </button>
                              {(() => {
                                const lc = findLenhCatForMaSP(item.maSP);
                                return lc ? (
                                  <button
                                    type="button"
                                    onClick={() => router.push(`/lenh-cat/${encodeURIComponent(lc.id)}`)}
                                    className="px-2 py-0.5 rounded-full bg-teal-100 hover:bg-teal-200 text-teal-800 text-[11px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                                    title="Mở chi tiết Lệnh cắt"
                                  >
                                    <Scissors className="w-3 h-3" />
                                    {lc.id}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={creatingMaSP === item.maSP}
                                    onClick={() => moFormTaoLenhCat(item.maSP)}
                                    className="px-2 py-0.5 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-800 text-[11px] font-bold cursor-pointer"
                                    title="Mở Form Tạo Lệnh Cắt đã điền sẵn 4 màu & phụ liệu từ KHSX"
                                  >
                                    + Tạo Lệnh Cắt
                                  </button>
                                );
                              })()}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => { setEditing(item); setOpen(true); }}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer"
                              title="Sửa (màn hình rộng)"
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
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                              title="Xóa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Ảnh SKU & Màu vải (Áo / Quần / Bo cổ) */}
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 space-y-2 text-xs border border-slate-100 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold">Vải Áo:</span>
                            <div className="flex items-center gap-2 min-w-0">
                              {swatchAoImg ? (
                                <img
                                  src={swatchAoImg}
                                  alt={item.mauAo || "Vải áo"}
                                  className="w-7 h-7 rounded-md object-cover border border-slate-300 shrink-0 cursor-zoom-in"
                                  onClick={() => setZoomImg(swatchAoImg)}
                                />
                              ) : (
                                <span className="w-4 h-4 rounded-full border border-slate-300 shrink-0" style={{ backgroundColor: getColorHex(item.mauAo) }} />
                              )}
                              <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                {item.mauAo || "— Không có —"}
                                {matchedVaiAo ? ` (${matchedVaiAo.maMoi || matchedVaiAo.maVT})` : ""}
                              </span>
                            </div>
                          </div>

                          {coQuan(item.loaiSP) && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 font-semibold">Vải Quần:</span>
                              <div className="flex items-center gap-2 min-w-0">
                                {swatchQuanImg ? (
                                  <img
                                    src={swatchQuanImg}
                                    alt={item.mauQuan || "Vải quần"}
                                    className="w-7 h-7 rounded-md object-cover border border-slate-300 shrink-0 cursor-zoom-in"
                                    onClick={() => setZoomImg(swatchQuanImg)}
                                  />
                                ) : (
                                  <span className="w-4 h-4 rounded-full border border-slate-300 shrink-0" style={{ backgroundColor: getColorHex(item.mauQuan) }} />
                                )}
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {item.mauQuan || "— Không có —"}
                                  {matchedVaiQuan ? ` (${matchedVaiQuan.maMoi || matchedVaiQuan.maVT})` : ""}
                                </span>
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold">Bo Cổ:</span>
                            <div className="flex items-center gap-2 min-w-0">
                              {(() => {
                                const boSwatch = getFabricSwatchImage(item.mauBoCo || item.mauAo);
                                return boSwatch ? (
                                  <img
                                    src={boSwatch}
                                    alt={item.mauBoCo || "Bo cổ"}
                                    className="w-7 h-7 rounded-md object-cover border border-slate-300 shrink-0 cursor-zoom-in"
                                    onClick={() => setZoomImg(boSwatch)}
                                  />
                                ) : null;
                              })()}
                              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {item.mauBoCo || "— Không có —"} ({fmtSo(item.slBoCo)} cái)
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* KPI 4 ô */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">SL Kế Hoạch</div>
                        <div className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                          {fmtSo(item.slKeHoach)} SP
                        </div>
                        <div className="text-[10px] text-slate-500">ĐM: {item.dmVaiChinh} kg/SP</div>
                      </div>
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Vải Chính Cần</div>
                        <div className="font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">
                          {fmtSo(vaiChinhTP, 1)} kg
                        </div>
                        <div className="text-[10px] text-slate-500">≈{fmtSo(soCayVai(vaiChinhTP), 1)} cây</div>
                      </div>
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Vải Mộc Nhuộm</div>
                        <div className="font-extrabold text-teal-700 dark:text-teal-400 text-sm">
                          {fmtSo(vaiMocNhuom, 1)} kg
                        </div>
                        <div className="text-[10px] text-slate-500">≈{fmtSo(soCayVai(vaiMocNhuom), 1)} cây</div>
                      </div>
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">SL Bo Cổ</div>
                        <div className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                          {fmtSo(item.slBoCo)} cái
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {item.ngayBatDau || "dd/mm"} → {item.ngayKetThuc || "dd/mm"}
                        </div>
                      </div>
                    </div>

                    {/* Đối soát kho: Đủ vải · Đủ bo cổ · Đủ phụ liệu -> Tạo lên SX */}
                    {(() => {
                      const ds = doiSoatKhoRow.get(item.id);
                      if (!ds) return null;
                      return (
                        <div
                          className={`rounded-xl border p-2 text-[11px] space-y-1 ${
                            ds.duDieuKienLenSX
                              ? "bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900"
                              : "bg-amber-50/70 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-bold">
                            <span className={ds.duDieuKienLenSX ? "text-emerald-800 dark:text-emerald-300" : "text-amber-900 dark:text-amber-300"}>
                              {ds.duDieuKienLenSX ? "✅ Đủ Vải · Bo · PL → Sẵn sàng lên SX" : "⚠️ Đối soát kho cần bổ sung"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded font-semibold ${ds.duVai ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                              Vải: {ds.vaiText}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded font-semibold ${ds.duBoCo ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                              Bo: {ds.boText}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded font-semibold ${ds.duPhuLieu ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                              PL: {ds.plText}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Phụ liệu tóm tắt */}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Nút: <strong className="text-slate-700 dark:text-slate-200">{item.nut || "—"}</strong></span>
                      <span>Bao bì: <strong className="text-slate-700 dark:text-slate-200">{item.baoBi || "—"}</strong></span>
                      <span>Nhãn: <strong className="text-slate-700 dark:text-slate-200">{item.nhan || "—"}</strong></span>
                      <span>Thẻ bài: <strong className="text-slate-700 dark:text-slate-200">{item.theBai || "—"}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* BẢNG CHÍNH (rộng rãi, rõ ràng, hỗ trợ cuộn ngang mượt) */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-[3450px] w-full text-left text-[13px] border-collapse">
            <thead className="bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 text-xs font-extrabold uppercase tracking-wider border-b border-emerald-200/80 dark:border-emerald-900">
              <tr>
                <th className="py-3.5 px-3 text-center w-[56px] min-w-[56px] whitespace-nowrap sticky left-0 z-20 bg-emerald-50 dark:bg-emerald-950">STT</th>
                <th className="py-3.5 px-3 text-center w-[76px] min-w-[76px] whitespace-nowrap sticky left-[56px] z-20 bg-emerald-50 dark:bg-emerald-950">Ảnh</th>
                <th className="py-3.5 px-3 min-w-[105px] whitespace-nowrap sticky left-[132px] z-20 bg-emerald-50 dark:bg-emerald-950 border-r border-emerald-200/80 dark:border-emerald-800">Mã SP</th>
                <th className="py-3.5 px-3.5 text-center min-w-[135px] whitespace-nowrap">Lệnh Cắt</th>
                <th className="py-3.5 px-3.5 min-w-[300px] whitespace-nowrap">Đối Soát Kho (Vải · Bo · PL)</th>
                <th className="py-3.5 px-3.5 text-center min-w-[120px] whitespace-nowrap">Trạng Thái</th>
                <th className="py-3.5 px-3.5 min-w-[140px] whitespace-nowrap">Loại SP</th>
                <th className="py-3.5 px-3.5 text-center min-w-[130px] whitespace-nowrap">Thương Hiệu</th>
                <th className="py-3.5 px-3.5 text-center min-w-[95px] whitespace-nowrap">Giai Đoạn</th>
                <th className="py-3.5 px-3.5 min-w-[180px] whitespace-nowrap">Màu Áo</th>
                <th className="py-3.5 px-3.5 min-w-[170px] whitespace-nowrap">Màu Quần</th>
                <th className="py-3.5 px-3.5 min-w-[170px] whitespace-nowrap">Màu Bo Cổ</th>
                <th className="py-3.5 px-3.5 text-right min-w-[130px] whitespace-nowrap">SL Kế Hoạch (SP)</th>
                <th className="py-3.5 px-3.5 text-right min-w-[145px] whitespace-nowrap">ĐM Vải Chính (kg/SP)</th>
                <th className="py-3.5 px-3.5 text-right min-w-[130px] whitespace-nowrap">Vải Chính Cần (kg)</th>
                <th className="py-3.5 px-3.5 text-right min-w-[125px] whitespace-nowrap">Số Cây Vải Chính</th>
                <th className="py-3.5 px-3.5 text-right min-w-[155px] whitespace-nowrap">Vải Mộc Cần Nhuộm (kg)</th>
                <th className="py-3.5 px-3.5 text-right min-w-[125px] whitespace-nowrap">Số Cây Vải Mộc</th>
                <th className="py-3.5 px-3.5 text-right min-w-[120px] whitespace-nowrap">SL Bo Cổ (cái)</th>
                <th className="py-3.5 px-3.5 min-w-[165px] whitespace-nowrap">Lưng Thun</th>
                <th className="py-3.5 px-3.5 min-w-[160px] whitespace-nowrap">Dây Kéo</th>
                <th className="py-3.5 px-3.5 min-w-[170px] whitespace-nowrap">Nút</th>
                <th className="py-3.5 px-3.5 min-w-[165px] whitespace-nowrap">Bao Bì</th>
                <th className="py-3.5 px-3.5 min-w-[150px] whitespace-nowrap">Nhãn</th>
                <th className="py-3.5 px-3.5 min-w-[160px] whitespace-nowrap">Thẻ Bài</th>
                <th className="py-3.5 px-3.5 text-right min-w-[120px] whitespace-nowrap">Giá GC Áo</th>
                <th className="py-3.5 px-3.5 text-right min-w-[120px] whitespace-nowrap">Giá GC Quần</th>
                <th className="py-3.5 px-3.5 text-center min-w-[155px] whitespace-nowrap">Ngày Bắt Đầu</th>
                <th className="py-3.5 px-3.5 text-center min-w-[155px] whitespace-nowrap">Ngày Kết Thúc</th>
                <th className="py-3.5 px-3.5 text-center min-w-[100px] whitespace-nowrap sticky right-0 z-20 bg-emerald-50 dark:bg-emerald-950 border-l border-emerald-200/80 dark:border-emerald-800">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {hienThi.length === 0 ? (
                <tr>
                  <td colSpan={30} className="py-12 text-center text-slate-400 text-sm">
                    Chưa có dòng kế hoạch nào. Bấm "Thêm dòng" để bắt đầu.
                  </td>
                </tr>
              ) : (
                hienThi.map((item, index) => (
                  <tr key={item.id} className="group hover:bg-slate-50/90 dark:hover:bg-slate-800/60 transition">
                    <td className="py-3 px-3 text-center font-bold text-slate-500 sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800">{index + 1}</td>
                    <td className="py-2.5 px-3 text-center sticky left-[56px] z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800">
                      {item.hinhAnh ? (
                        <img
                          src={item.hinhAnh}
                          alt={item.maSP}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 mx-auto cursor-zoom-in shadow-xs"
                          onClick={() => setZoomImg(item.hinhAnh!)}
                        />
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 sticky left-[132px] z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 border-r border-slate-100 dark:border-slate-800">
                      <OInput
                        value={item.maSP}
                        onCommit={(v) => luuTruong(item.id, { maSP: v.trim() })}
                        className="font-mono font-extrabold text-sm text-emerald-700 dark:text-emerald-400 min-w-[76px]"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {(() => {
                        const lc = findLenhCatForMaSP(item.maSP);
                        return lc ? (
                          <button
                            type="button"
                            onClick={() => router.push(`/lenh-cat/${encodeURIComponent(lc.id)}`)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            title="Mở Lệnh cắt"
                          >
                            {lc.id}
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={creatingMaSP === item.maSP}
                            onClick={() => moFormTaoLenhCat(item.maSP)}
                            className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold cursor-pointer"
                            title="Mở Form Tạo Lệnh Cắt đã điền sẵn từ KHSX"
                          >
                            + Tạo LC
                          </button>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {(() => {
                        const ds = doiSoatKhoRow.get(item.id);
                        if (!ds) return null;
                        return (
                          <div className="flex flex-col gap-1 text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className={`px-2 py-0.5 rounded-md font-bold ${ds.duVai ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                                Vải: {ds.vaiText}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md font-bold ${ds.duBoCo ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                                Bo: {ds.boText}
                              </span>
                              <span className={`px-2 py-0.5 rounded-md font-bold ${ds.duPhuLieu ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                                PL: {ds.plText}
                              </span>
                            </div>
                            <span className={`font-extrabold ${ds.duDieuKienLenSX ? "text-emerald-700" : "text-amber-700"}`}>
                              {ds.duDieuKienLenSX ? "✅ Đủ ĐK lên SX" : "⏳ Chưa đủ ĐK lên SX"}
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          luuTruong(item.id, { trangThai: item.trangThai === "du_kien" ? "chinh_thuc" : "du_kien" })
                        }
                        title={item.trangThai === "du_kien" ? "Bấm để chuyển sang Chính Thức" : "Bấm để trả về Dự Kiến"}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition border ${
                          item.trangThai === "du_kien"
                            ? "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-500 hover:text-white hover:border-amber-500 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-400"
                            : "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-700 hover:text-white hover:border-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-400"
                        }`}
                      >
                        {item.trangThai === "du_kien" ? "Dự Kiến" : "Chính Thức"}
                      </button>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OSelect
                        value={item.loaiSP}
                        options={(loaiSPOptions.includes(item.loaiSP) ? loaiSPOptions : [item.loaiSP, ...loaiSPOptions]).map((v) => ({ value: v, label: v }))}
                        onChange={(v) => {
                          const brand = inferThuongHieuFromRow(item);
                          const std = resolveStandardMaterialsByBrandAndProduct({
                            thuongHieu: brand,
                            loaiSP: v,
                            mauAo: item.mauAo,
                            khoPhuLieuList,
                          });
                          void luuTruong(item.id, {
                            loaiSP: v,
                            lungThun: std.lungThun,
                            dayKeo: std.dayKeo,
                            nut: std.nut,
                          });
                        }}
                        emptyLabel="— Chọn —"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <OSelect
                        value={inferThuongHieuFromRow(item)}
                        options={[
                          { value: "polomimin", label: "Polomimin" },
                          { value: "manpj", label: "ManPJ" },
                        ]}
                        onChange={(v) => {
                          const nextBrand = (v === "manpj" ? "manpj" : "polomimin") as ThuongHieuKHSX;
                          const std = resolveStandardMaterialsByBrandAndProduct({
                            thuongHieu: nextBrand,
                            loaiSP: item.loaiSP,
                            mauAo: item.mauAo,
                            khoPhuLieuList,
                          });
                          void luuTruong(item.id, {
                            thuongHieu: nextBrand,
                            baoBi: std.baoBi,
                            nhan: std.nhan,
                            theBai: std.theBai,
                          });
                        }}
                        emptyLabel=""
                        className="text-center font-bold text-emerald-700 dark:text-emerald-300 min-w-[110px]"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <OSelect
                        value={String(item.giaiDoan || 1)}
                        options={[{ value: "1", label: "GĐ1" }, { value: "2", label: "GĐ2" }, { value: "3", label: "GĐ3" }]}
                        onChange={(v) => luuTruong(item.id, { giaiDoan: (Number(v) || 1) as 1 | 2 | 3 })}
                        emptyLabel=""
                        className="text-center font-bold min-w-[76px]"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                          style={{ backgroundColor: getColorHex(item.mauAo) }}
                        />
                        <OSelect
                          value={item.mauAo}
                          options={mauVaiOptions}
                          onChange={(v) => luuTruong(item.id, { mauAo: v })}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OSelect value={item.mauQuan} options={mauVaiOptions} onChange={(v) => luuTruong(item.id, { mauQuan: v })} />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OSelect value={item.mauBoCo} options={boCoOptions} onChange={(v) => luuTruong(item.id, { mauBoCo: v })} />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="number"
                        value={String(item.slKeHoach)}
                        onCommit={(v) => luuTruong(item.id, { slKeHoach: Number(v) || 0 })}
                        className="text-right tabular-nums font-bold"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="number" step="0.01"
                        value={String(item.dmVaiChinh)}
                        onCommit={(v) => luuTruong(item.id, { dmVaiChinh: Number(v) || 0 })}
                        className="text-right tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-3.5 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {fmtSo(item.slKeHoach * item.dmVaiChinh, 1)}
                    </td>
                    <td className="py-3 px-3.5 text-right tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      ≈{fmtSo(soCayVai(item.slKeHoach * item.dmVaiChinh), 1)} cây
                    </td>
                    <td className="py-3 px-3.5 text-right tabular-nums font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {fmtSo(tinhVaiTP(item).vaiMocNhuom, 1)}
                    </td>
                    <td className="py-3 px-3.5 text-right tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      ≈{fmtSo(soCayVai(tinhVaiTP(item).vaiMocNhuom), 1)} cây
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="number"
                        value={String(item.slBoCo)}
                        onCommit={(v) => luuTruong(item.id, { slBoCo: Number(v) || 0 })}
                        className="text-right tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.lungThun}
                        options={lungThunOptions}
                        loai="lungThun"
                        slKeHoach={item.slKeHoach}
                        apDung={coQuan(item.loaiSP)}
                        onChange={(v) => luuTruong(item.id, { lungThun: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.dayKeo}
                        options={dayKeoOptions}
                        loai="dayKeo"
                        slKeHoach={item.slKeHoach}
                        apDung={coQuan(item.loaiSP)}
                        onChange={(v) => luuTruong(item.id, { dayKeo: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.nut}
                        options={locPhuLieuTheoMau(nutOptions, item.mauAo)}
                        loai="nut"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { nut: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.baoBi}
                        options={baoBiOptions}
                        loai="baoBi"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { baoBi: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.nhan}
                        options={nhanOptions}
                        loai="nhan"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { nhan: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <OPhuLieuCell
                        value={item.theBai}
                        options={theBaiOptions}
                        loai="theBai"
                        slKeHoach={item.slKeHoach}
                        apDung
                        onChange={(v) => luuTruong(item.id, { theBai: v })}
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="number"
                        value={String(item.giaCongAo ?? "")}
                        onCommit={(v) => luuTruong(item.id, { giaCongAo: v ? Number(v) : undefined })}
                        className="text-right tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="number"
                        value={String(item.giaCongQuan ?? "")}
                        onCommit={(v) => luuTruong(item.id, { giaCongQuan: v ? Number(v) : undefined })}
                        className="text-right tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="date"
                        value={item.ngayBatDau || ""}
                        onCommit={(v) => luuTruong(item.id, { ngayBatDau: v })}
                        className="text-center tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <OInput
                        type="date"
                        value={item.ngayKetThuc || ""}
                        onCommit={(v) => luuTruong(item.id, { ngayKetThuc: v })}
                        className="text-center tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-3 sticky right-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 border-l border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setEditing(item); setOpen(true); }}
                          className="p-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                          title="Sửa"
                        >
                          <Edit3 className="w-4 h-4" />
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
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                          title="Xóa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {hienThi.length > 0 && (
              <tfoot className="bg-emerald-50 dark:bg-emerald-950/40 font-black text-sm border-t-2 border-emerald-200 dark:border-emerald-900">
                <tr>
                  <td colSpan={12} className="py-3.5 px-4 text-emerald-900 dark:text-emerald-300">TỔNG</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-emerald-800 dark:text-emerald-300">{fmtSo(tongSP)}</td>
                  <td className="py-3.5 px-3.5 text-right text-slate-400">–</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-emerald-800 dark:text-emerald-300">{fmtSo(tongVai, 1)}</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-slate-500">≈{fmtSo(soCayVai(tongVai), 1)} cây</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-teal-700 dark:text-teal-400">{fmtSo(tongVaiMocNhuom, 1)}</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-slate-500">≈{fmtSo(soCayVai(tongVaiMocNhuom), 1)} cây</td>
                  <td className="py-3.5 px-3.5 text-right tabular-nums text-emerald-800 dark:text-emerald-300">{fmtSo(tongBoCo)}</td>
                  <td colSpan={8} className="py-3.5 px-3.5 text-slate-400">–</td>
                  <td colSpan={3} className="py-3.5 px-3.5 text-emerald-700 dark:text-emerald-400">
                    Trọn 30 Ngày
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      )}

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
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.sl)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.dm, 2)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.vai, 1)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.bo)}</td>
                  </tr>
                ))}
                <tr className="bg-emerald-50 dark:bg-emerald-950/30 font-black">
                  <td className="py-2 px-3">TỔNG</td>
                  <td className="py-2 px-3 text-right tabular-nums">{fmtSo(tongSP)}</td>
                  <td className="py-2 px-3 text-right text-slate-400">–</td>
                  <td className="py-2 px-3 text-right tabular-nums">{fmtSo(tongVai, 1)}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{fmtSo(tongBoCo)}</td>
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
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtSo(tongSP)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Tổng sản lượng (SP)</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtSo(tongVai, 1)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Vải chính cần (kg)</div>
              </div>
              <div className="rounded-xl bg-teal-50 dark:bg-teal-950/30 p-3 text-center">
                <div className="text-2xl font-black text-teal-700 dark:text-teal-400 tabular-nums">{fmtSo(tongVaiMocNhuom, 1)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Vải mộc cần nhuộm (kg)</div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 text-center">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtSo(tongBoCo)}</div>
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
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.boTru)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.aoLe)}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-bold">{fmtSo(r.tongSP)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.tongVaiTP, 1)}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-teal-700 dark:text-teal-400">{fmtSo(r.vaiMocNhuom, 1)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.lungThun, 2)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.dayKeo)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.nut)}</td>
                    </tr>
                  ))}
                  <tr className="bg-emerald-50 dark:bg-emerald-950/30 font-black">
                    <td className="py-2 px-3">TỔNG CẢ THÁNG</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.boTru, 0))}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.aoLe, 0))}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.tongSP, 0))}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.tongVaiTP, 0), 1)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-teal-700 dark:text-teal-400">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.vaiMocNhuom, 0), 1)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.lungThun, 0), 2)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.dayKeo, 0))}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{fmtSo(theoGiaiDoan.reduce((s, r) => s + r.nut, 0))}</td>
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
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.tongVaiTP, 1)}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-teal-700 dark:text-teal-400">{fmtSo(r.vaiMocNhuom, 1)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.soNut)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{fmtSo(r.soKgNut, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <KeHoach30NgayEditModal
        open={open}
        onClose={() => { setOpen(false); setEditing(null); }}
        editing={editing}
        siblingRows={
          editing
            ? sorted.filter((r) => r.maSP.trim().toUpperCase() === editing.maSP.trim().toUpperCase())
            : undefined
        }
        defaultTrangThai={locTrangThai === "chinh_thuc" ? "chinh_thuc" : "du_kien"}
        nextThuTu={items.length + 1}
        mauVaiOptions={mauVaiOptions}
        nutOptions={nutOptions}
        dayKeoOptions={dayKeoOptions}
        lungThunOptions={lungThunOptions}
        baoBiOptions={baoBiOptions}
        nhanOptions={nhanOptions}
        theBaiOptions={theBaiOptions}
        onSaveBatch={async (rows) => {
          for (const r of rows) {
            if (r.id) {
              await updateKeHoach30Ngay(r.id, r.payload);
            } else {
              await createKeHoach30Ngay(r.payload);
            }
          }
          toast.success(`Đã lưu đủ ${rows.length} màu cho mã ${rows[0]?.payload.maSP || ""}!`);
          await refresh();
        }}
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
