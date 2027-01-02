"use client";

// ============ LENH CAT MODAL (Giai đoạn 1 - Mavis) ============
// Form 4 sections theo layout anh Sang yeu cau:
//   Section 1: Thong tin chung & Ke hoach (Loai SP, Ma SP, Tong SL, Size, Han, Phu trach Cat)
//   Section 2: Vai (multi-mau, so kg, don gia) → auto tinh gia vai BQ
//   Section 3: Phu lieu (Bo co, Khoa, Cuc, Chi, Nhan, Tui PE...) → auto tinh chi phi / SP
//   Section 4: Phan cong gia cong 5 khau (Cat, May Ao, May Quan, InTheu, UiQC)
//   Section 5: Bang tinh gia von san xuat (COGS) tu dong
// Buttons: [Huy bo] [Phat lenh & Dieu chuyen]
//
// Giai doan 1: Focus Section 1 + 5 (form + COGS auto + luu DB)
// Giai doan 2 (sau): Auto tru kho + Phan cong/Cong no

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  X, Plus, Trash2, AlertTriangle, Sparkles, Shirt, Package, Scissors,
  Calculator, TrendingUp, Save, Send, ChevronDown, ChevronUp, Info,
  Wand2, CheckCircle2, UploadCloud, Download, Eye, Printer, Share2, ClipboardPaste, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { KHO_VAT_TU, formatVND, formatVNDShort, type KhoVai } from "@/lib/data/real-data";
import { supabase, useSupabaseSync } from "@/lib/supabase/client";
import { useSession, type AppUser } from "@/components/session-provider";
import { DropImageZone } from "@/components/ui/DropImageZone";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "@/lib/doi-tac-gia-cong";
import { useDoiTac } from "@/lib/data/doi-tac-store";
import { SearchableAssigneeSelect, mergeOutsourcePartners, type AssigneeOption } from "@/components/ui/SearchableAssigneeSelect";
import { SearchableFabricSelect } from "@/components/ui/SearchableFabricSelect";
import { SearchableFabricColorSelect } from "@/components/ui/SearchableFabricColorSelect";
import { BrandLogoIcon } from "@/components/ui/BrandLogoBadge";
import { openZaloTarget } from "@/lib/zalo-open";
import {
  applySelectedFabricToMau,
  buildUniqueFabricColorChoices,
  findFabricColorChoice,
  isMayAoStageEntry,
  isMayQuanStageEntry,
  mergeManualOutsourceIntoTemplateStages,
  resolveFabricColorForSku,
  updateStageEntryInPhanCong,
  upsertOutsourceStageInPhanCong,
} from "@/lib/lenh-cat-stage-sync";
import {
  detectGarmentKhoVaiColor,
  type DetectedCollarStripeResult,
  type EdgeAnalysisPayload,
} from "@/lib/garment-photo-analyzer";
import {
  formatBoCoSocOrderLabel,
  matchStripedBoInKho,
} from "@/lib/bo-soc-builder";
import {
  applyDetectedFabricToMauSafe,
  fileToDataUrl,
  readImageFileFromClipboardData,
  readImageFileFromNavigatorClipboard,
  urlToReadableDataUrl,
} from "@/lib/lenh-cat-color-assist";
import {
  computeAllPartnerMonthlyStats,
  DEFAULT_SAN_LUONG_TOI_THIEU,
  extractMonthKey,
  formatMonthShort,
  getCurrentMonthKey,
  type PartnerSanLuongStats,
} from "@/lib/san-luong-gia-cong-utils";
import {
  loadSanLuongTargetsFromSupabase,
  readLocalSanLuongTargets,
  subscribeSanLuongTargetsSync,
} from "@/app/(main)/to-may-work/san-luong-targets";
import { getInTheuTarget, resolvePlanSizeRowsForColor } from "@/lib/production-stage-order";
import { isInTheuStageEntry } from "@/lib/in-theu-display";
import { AIMockupModal } from "@/components/AIMockupModal";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { shouldConfirmForwardToToCat } from "@/lib/to-cat-visibility";
import {
  type LenhCat, type LoaiSP, type MauVai, type BoCoSocSpec, type LenhCatPhuLieu,
  type PhanCongGiaCong, type TrangThaiLenhCat, type LoaiLenh,
  type ChiPhiCoDinh, type BangCOGS, type ThuongHieuLenhCat, type CoCheManPJ,
  LOAI_SP_LABELS,
  THUONG_HIEU_LABELS,
  CO_CHE_MAN_PJ_LABELS,
  isQuanOnlyProduct,
  useLenhCat,
  generateLenhCatId,
} from "@/lib/data/lenh-cat-store";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { SIZE_RATIO_5SIZE, SIZE_RATIO_4SIZE, SIZE_RATIO_4SIZE_L3XL, SIZE_RATIO_PRESETS, loadCustomSizeRatioPresets } from "@/lib/size-ratio-presets";
import { uploadProductFile } from "@/lib/product-upload";
import { getAllInventory, subscribeInventoryChanges, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import { loadSharedSizeRatioPresets, type SizeRatioPreset } from "@/lib/size-ratio-presets";
import { inPhieuLenhCatA4 } from "@/lib/phieu-lenh-cat-print";
import ChonPhieuInModal from "./ui/ChonPhieuInModal";
import {
  applyBrandPackagingToPhuLieu,
  calculateLenhCatCogsSummary,
  isBoInventoryItem,
  isEpKeoTruRow,
  mapLoaiSPToProductTypeKey,
  matchColorVariantInKho,
  PRODUCT_TYPE_DEFS,
  reconcileDsPhuLieuWithKho,
  resolveStrictBomLenhCatPhuLieu,
  syncStrictBomQuantitiesAndColors,
  type BrandKey,
  type ProductBomItem,
} from "@/app/(main)/kho-phu-lieu/bom-stats-utils";
import { loadBomFromSupabase } from "@/app/(main)/kho-phu-lieu/bom-stats-storage";
import { parseAccessoryNote, type KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import {
  PhuLieuPreviewModal,
  PhuLieuRowIcon,
  cacheResolvedAccessoryImage,
  type PhuLieuRowVisualTarget,
} from "@/components/lenh-cat/PhuLieuMaterialVisual";
import { normalizeAccessoryImagesMap } from "@/components/lenh-cat/phu-lieu-visual-utils";
import {
  buildDefaultGiaCongForModal,
  cloneGiaCongStages,
  evaluateStageTemplateSync,
  resolveMauCongDoanForLoaiSP,
} from "@/lib/mau-cong-doan-defaults";
import { MauCDModal } from "@/components/modals/MauCongDoanModal";
import {
  KHO_PHU_LIEU_UPDATED_EVENT,
  loadKhoPhuLieuLightweight,
  readCachedAccessoryInventory,
  readImagesAccessoryCache,
  shouldDeductAccessoryStockOnSave,
  truTonKhoPhuLieuTheoLenhCat,
} from "@/lib/kho-phu-lieu-sync";
import {
  cloneChiPhiMap,
  DEFAULT_CHI_PHI_CO_DINH_FALLBACK,
  matchMauChiPhiId,
  pickDefaultMauChiPhi,
  shouldAutoApplyDefaultChiPhi,
} from "@/lib/mau-chi-phi-defaults";
import { AddSizeRatioModal } from "@/app/(main)/kho-thanh-pham/components/AddSizeRatioModal";
import { computeLenhCatFabricBreakdown } from "@/lib/lenh-cat-list-helpers";
import { phanTichVatTuLenhCat } from "@/lib/dieu-phoi-vat-tu";

type NhanVienOption = { ma: string; ten: string; boPhan?: string; ghiChu?: string; sdt?: string };

function formatValue(value: string | number) {
  return value.toLocaleString("vi-VN");
}

function formatDateForInput(val?: any): string {
  if (!val) return "";
  const s = String(val).trim();
  if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const parts = s.split("/");
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  try {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
  } catch {}
  return s;
}

function SearchableSelectKhachHang({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: any[]; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  
  const getTen = (o: any) => o.ten || o.tenKh || o.ten_kh || o.tenKH || "";
  const getMa = (o: any) => o.maKh || o.ma_kh || o.maKH || "";

  const removeAccents = (str: string) => str ? str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : "";
  const searchNormalized = removeAccents(search);

  const filtered = options.filter((o) => removeAccents(getTen(o)).includes(searchNormalized) || removeAccents(getMa(o)).includes(searchNormalized));
  
  // Match by name or ID (since older orders store the name directly)
  const selected = options.find((o) => getMa(o) === value || getTen(o) === value);
  
  return (
    <div className={`relative ${open ? "z-50" : "z-10"}`}>
      <div 
        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] cursor-pointer flex items-center justify-between text-sm transition-colors shadow-2xs" 
        onClick={() => setOpen(!open)}
      >
        <span className={`truncate flex-1 pr-2 ${selected ? "text-slate-900 font-semibold" : "text-slate-400 font-normal"}`}>
          {selected ? getTen(selected) : (value || placeholder)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {Boolean(value || selected) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
                setSearch("");
                setOpen(false);
                toast.info("Đã xóa chọn khách hàng");
              }}
              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
              title="Xóa chọn khách hàng"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-slate-900 max-h-60 overflow-y-auto">
          <input 
            type="text" 
            className="w-full px-3 py-2 mb-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white" 
            placeholder="Tìm tên khách, mã khách..." 
            value={search} 
            onChange={(e) => setSearch(e.target.value)} 
            autoFocus 
          />
          <div className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-sm text-slate-500">Không tìm thấy khách hàng nào</div>
            ) : (
              filtered.map((o) => (
                <button 
                  key={getMa(o)} 
                  type="button" 
                  onClick={() => { onChange(getTen(o)); setOpen(false); setSearch(""); }} 
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white ${getMa(o) === value || getTen(o) === value ? "bg-emerald-50 font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" : ""}`}
                >
                  {getTen(o)}
                </button>
              ))
            )}
          </div>
        </div>
      )}
      {open && <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />}
    </div>
  );
}

function SearchableSelectNhanSu({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: NhanVienOption[]; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  
  const removeAccents = (str: string) => str ? str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : "";
  const searchNormalized = removeAccents(search);

  const filtered = options.filter((o) => removeAccents(o.ten).includes(searchNormalized) || removeAccents(o.ma).includes(searchNormalized));
  const selected = options.find((o) => o.ma === value || o.ten === value);
  
  const displayValue = selected ? `${selected.ma} - ${selected.ten}` : placeholder;

  return (
    <div className={`relative ${open ? "z-50" : "z-20"}`}>
      <div className="w-full px-3 py-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#2B4C3E] cursor-pointer flex items-center justify-between text-sm" onClick={() => setOpen(!open)}>
        <span className={selected ? "text-slate-900 truncate" : "text-slate-500 truncate"}>{displayValue}</span>
        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-slate-900">
          <input type="text" className="w-full px-3 py-2 mb-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#2B4C3E] text-sm text-slate-900 dark:bg-slate-800 dark:border-white/10 dark:text-white" placeholder="Tìm tên, mã..." value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          <div className="max-h-60 overflow-y-auto">
            {filtered.length === 0 ? <div className="p-3 text-center text-sm text-slate-500">Không tìm thấy</div> : filtered.map((o) => (
              <button key={o.ma} type="button" onClick={() => { onChange(o.ma); setOpen(false); setSearch(""); }} className={`w-full rounded-lg px-3 py-2 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white ${o.ma === value || o.ten === value ? "bg-emerald-50 font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" : ""}`}>
                {o.ma} - {o.ten}
              </button>
            ))}
          </div>
        </div>
      )}
      {open && <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />}
    </div>
  );
}

const formatTonKhoVai = (tonKho: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(tonKho);

const CAY_VAI_UOC_TINH_KG = 20; // 1 cây vải ước tính ~20kg khi kho chưa có số cây thực nhập

const getVaiOptionLabel = (vai: KhoVai) => {
  const donGiaStr = vai.donGia && vai.donGia > 0
    ? `${vai.donGia.toLocaleString('vi-VN')} đ/kg`
    : "Chưa quy đổi giá 3 khâu";
  const tonKho = vai.tonKho || 0;
  const soCay = vai.tonCay && vai.tonCay > 0 ? vai.tonCay : Math.round(tonKho / CAY_VAI_UOC_TINH_KG);
  return `${vai.maMoi || vai.maVT} - ${vai.mauSac || vai.tenChuan || vai.tenVT} — [${donGiaStr}] — Tồn: ${formatTonKhoVai(tonKho)} kg (~${soCay} cây)`;
};

import {
  kiemTraTonKhoVaiLiveTheoLenhCat,
  tinhCanhBaoThieuVaiTheoMaVai,
  tinhKgVaiCanTheoMaVai,
  truTonKhoVaiTheoLenhCat,
} from "@/lib/lenh-cat-stock-sync";
export { tinhKgVaiCanTheoMaVai, truTonKhoVaiTheoLenhCat };

const INTERNAL_NAMES: Record<string, string> = {
  "XUONG_NHA": "Xưởng nhà",
  "TO_CAT": "Tổ cắt",
  "TO_QC": "Tổ QC",
  "TO_KHUY_NUT": "Tổ Khuy Nút",
  "TO_UI": "Tổ Ủi",
  "TO_DONG_GOI": "Tổ Đóng Gói",
  "KHO_THANH_PHAM": "Kho thành phẩm",
};

const toOutsourceOption = (
  dt: DoiTacGiaCong,
  suffix: string,
  partnerQuotaMap?: Record<string, PartnerSanLuongStats>,
  monthLabel?: string
): AssigneeOption => {
  const stat = partnerQuotaMap?.[dt.ma.trim().toUpperCase()];
  return {
    ma: dt.ma,
    ten: `${dt.ma} - ${dt.tenDonVi} (${suffix})`,
    keywords: [dt.nguoiLienHe, dt.sdt, dt.chuyenMon, ...(dt.chuyenMonChiTiet || []), dt.ghiChu].filter(Boolean).join(" "),
    ...(stat && monthLabel
      ? {
          quota: {
            daNhan: stat.sanLuongDaNhan,
            toiThieu: stat.sanLuongToiThieu,
            chenhLech: stat.chenhLech,
            monthLabel,
            soLenh: stat.soLenh,
          },
        }
      : {}),
  };
};

const getAllOutsourceOptions = (
  doiTacList: DoiTacGiaCong[] = DOI_TAC_GIA_CONG,
  suffix = "Gia công ngoài",
  excludePrefix?: string,
  partnerQuotaMap?: Record<string, PartnerSanLuongStats>,
  monthLabel?: string
): AssigneeOption[] =>
  doiTacList
    .filter(dt => !excludePrefix || !dt.ma.startsWith(excludePrefix))
    .map(dt => toOutsourceOption(dt, suffix, partnerQuotaMap, monthLabel));

const getDoiTuongOptions = (
  tenCongDoan: string,
  loaiSP: string,
  nhanVienOptions: NhanVienOption[],
  doiTacList: DoiTacGiaCong[] = DOI_TAC_GIA_CONG,
  partnerQuotaMap?: Record<string, PartnerSanLuongStats>,
  monthLabel?: string
): AssigneeOption[] => {
  const cd = (tenCongDoan || "").toLowerCase();
  const staffOptions: AssigneeOption[] = nhanVienOptions.map(nv => ({
    ma: nv.ma,
    ten: `${nv.ma} - ${nv.ten}`,
    keywords: [nv.boPhan, nv.sdt, nv.ghiChu].filter(Boolean).join(" "),
  }));

  // 1. Cắt
  if (cd.includes("cắt") || cd.includes("cat")) {
    return [
      { ma: "XUONG_NHA", ten: "Xưởng nhà (Tổ cắt nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Cắt)` })),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài - Cắt"),
    ];
  }

  // 2. Khuy nút
  if (cd.includes("khuy") || cd.includes("nút") || cd.includes("cúc")) {
    return [
      { ma: "TO_KHUY_NUT", ten: "Tổ Khuy Nút (Nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Khuy nút)` })),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài - Khuy nút"),
    ];
  }

  // 3. Ủi
  if (cd.includes("ủi") || cd.includes("ui")) {
    return [
      { ma: "TO_UI", ten: "Tổ Ủi (Nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Ủi)` })),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài - Ủi"),
    ];
  }

  // 4. Đóng Gói
  if (cd.includes("đóng gói") || cd.includes("gấp xếp") || cd.includes("gấp") || cd.includes("xếp") || cd.includes("bao bì") || cd.includes("hoàn thiện")) {
    return [
      { ma: "TO_DONG_GOI", ten: "Tổ Đóng Gói (Nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Đóng gói)` })),
    ];
  }

  // QC (Kiểm hàng)
  if (cd.includes("qc") || cd.includes("kiểm") || cd.includes("kiem")) {
    return [
      { ma: "TO_QC", ten: "Tổ QC (Nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (QC)` })),
    ];
  }

  // Nhập kho
  if (cd.includes("nhập kho") || cd.includes("nhap kho")) {
    return [
      { ma: "KHO_THANH_PHAM", ten: "Kho thành phẩm (Nội bộ)" },
      ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Kho)` })),
    ];
  }

  // 5. May Áo / In / Thêu / Dập / Gia công khác -> Lọc đối tác gia công ngoại
  if (cd.includes("trụ") || cd.includes("tru") || (cd.includes("may áo") && (loaiSP === "AoTru" || loaiSP === "BoTru" || loaiSP === "AoPolo"))) {
    return [
      ...doiTacList
        .filter(dt => dt.ma.startsWith("GC-TRU") || (dt.chuyenMonChiTiet && dt.chuyenMonChiTiet.includes("May áo trụ")))
        .map(dt => toOutsourceOption(dt, "Gia công Trụ", partnerQuotaMap, monthLabel)),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài", "GC-TRU", partnerQuotaMap, monthLabel),
    ];
  }
  if (cd.includes("tròn") || cd.includes("tron") || (cd.includes("may áo") && (loaiSP === "AoCoTron" || loaiSP === "BoCoTron"))) {
    return [
      ...doiTacList
        .filter(dt => dt.ma.startsWith("GC-TRON") || (dt.chuyenMonChiTiet && dt.chuyenMonChiTiet.includes("May áo tròn")))
        .map(dt => toOutsourceOption(dt, "Gia công Tròn", partnerQuotaMap, monthLabel)),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài", "GC-TRON", partnerQuotaMap, monthLabel),
    ];
  }
  if (cd.includes("quần") || cd.includes("quan")) {
    return [
      ...doiTacList
        .filter(dt => dt.ma.startsWith("GC-QUAN"))
        .map(dt => toOutsourceOption(dt, "Gia công Quần", partnerQuotaMap, monthLabel)),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài", "GC-QUAN", partnerQuotaMap, monthLabel),
    ];
  }
  if (cd.includes("in") || cd.includes("thêu") || cd.includes("dập")) {
    return [
      ...doiTacList
        .filter(dt => dt.ma.startsWith("GC-IN"))
        .map(dt => toOutsourceOption(dt, "Gia công In/Thêu", partnerQuotaMap, monthLabel)),
      ...getAllOutsourceOptions(doiTacList, "Gia công ngoài - In/Thêu", "GC-IN", partnerQuotaMap, monthLabel),
    ];
  }

  if (cd.includes("may") || cd.includes("gia công") || cd.includes("outsource")) {
    // Chỉ hiển thị các xưởng may nếu không phải in/thêu
    return doiTacList
      .filter(dt => dt.ma.startsWith("GC-TRU") || dt.ma.startsWith("GC-TRON") || dt.ma.startsWith("GC-QUAN") || dt.ma.startsWith("GC-ALL"))
      .map(dt => toOutsourceOption(dt, "Gia công", partnerQuotaMap, monthLabel));
  }

  return [
    ...staffOptions.map(nv => ({ ...nv, ten: `${nv.ten} (Nội bộ)` })),
    ...doiTacList.map(dt => toOutsourceOption(dt, "Gia công")),
  ];
};

export const EXCEL_GIA_CONG_MAPPINGS: Record<string, {
  inTheu: { ma: string; ten: string; gia: number };
  mayAo: { ma: string; ten: string; gia: number };
  mayQuan: { ma: string; ten: string; gia: number };
}> = {
  "M01": { inTheu: { ma: "GC-IN-007", ten: "Xưởng in anh Trung Nha Trang", gia: 1500 }, mayAo: { ma: "GC-TRON-001", ten: "Xưởng may tròn anh Trai", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M02": { inTheu: { ma: "GC-IN-007", ten: "Xưởng in anh Trung Nha Trang", gia: 1500 }, mayAo: { ma: "GC-TRON-001", ten: "Xưởng may tròn anh Trai", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M03": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRON-001", ten: "Xưởng may tròn anh Trai", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M04": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRON-003", ten: "Xưởng may tròn anh Chiến", gia: 13000 }, mayQuan: { ma: "GC-QUAN-004", ten: "Xưởng may quần chị Hương", gia: 9500 } },
  "M05": { inTheu: { ma: "GC-IN-002", ten: "Xưởng thêu chị Hạnh", gia: 1500 }, mayAo: { ma: "GC-TRON-003", ten: "Xưởng may tròn anh Chiến", gia: 13000 }, mayQuan: { ma: "GC-QUAN-004", ten: "Xưởng may quần chị Hương", gia: 9500 } },
  "M06": { inTheu: { ma: "GC-IN-007", ten: "Xưởng in anh Trung Nha Trang", gia: 1500 }, mayAo: { ma: "GC-TRON-001", ten: "Xưởng may tròn anh Trai", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M07": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRU-006", ten: "Xưởng may trụ cô Cúc", gia: 15000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M08": { inTheu: { ma: "GC-IN-002", ten: "Xưởng thêu chị Hạnh", gia: 1500 }, mayAo: { ma: "GC-TRU-002", ten: "Xưởng may trụ chị Tý Sơn", gia: 15000 }, mayQuan: { ma: "GC-QUAN-004", ten: "Xưởng may quần chị Hương", gia: 9500 } },
  "M09": { inTheu: { ma: "GC-IN-003", ten: "Xưởng in/dập Thanh Sơn", gia: 1500 }, mayAo: { ma: "GC-TRU-005", ten: "Xưởng may trụ anh Thông", gia: 15000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M10": { inTheu: { ma: "GC-IN-002", ten: "Xưởng thêu chị Hạnh", gia: 1500 }, mayAo: { ma: "GC-TRU-005", ten: "Xưởng may trụ anh Thông", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M11": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRU-006", ten: "Xưởng may trụ cô Cúc", gia: 15000 }, mayQuan: { ma: "GC-QUAN-003", ten: "Xưởng may quần anh Thơ", gia: 9500 } },
  "M12": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRU-006", ten: "Xưởng may trụ cô Cúc", gia: 15000 }, mayQuan: { ma: "GC-QUAN-004", ten: "Xưởng may quần chị Hương", gia: 9500 } },
  "M13": { inTheu: { ma: "GC-IN-003", ten: "Xưởng in/dập Thanh Sơn", gia: 1500 }, mayAo: { ma: "GC-TRU-001", ten: "Xưởng may trụ chị Liễu", gia: 15000 }, mayQuan: { ma: "GC-QUAN-003", ten: "Xưởng may quần anh Thơ", gia: 9500 } },
  "M14": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRU-005", ten: "Xưởng may trụ anh Thông", gia: 15000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
  "M15": { inTheu: { ma: "GC-IN-006", ten: "Xưởng thêu anh Vui", gia: 1500 }, mayAo: { ma: "GC-TRON-001", ten: "Xưởng may tròn anh Trai", gia: 13000 }, mayQuan: { ma: "GC-QUAN-001", ten: "Xưởng may quần chị Dung", gia: 9500 } },
};

export const applyAutoGiaCong = (
  stages: PhanCongGiaCong, 
  maSPKey?: string,
  tenSPKey?: string,
  loaiSPKey?: string
): PhanCongGiaCong => {
  const textToScan = `${maSPKey || ""} ${tenSPKey || ""}`.toUpperCase().trim();
  const mMatch = textToScan.match(/\bM0?([1-9]|1[0-5])\b/);
  let mappedCode = "";
  if (mMatch) {
    const num = parseInt(mMatch[1], 10);
    mappedCode = num < 10 ? `M0${num}` : `M${num}`;
  } else {
    const directKey = (maSPKey || "").toUpperCase().trim();
    if (EXCEL_GIA_CONG_MAPPINGS[directKey]) {
      mappedCode = directKey;
    }
  }

  const asg = EXCEL_GIA_CONG_MAPPINGS[mappedCode];
  const isBo = (loaiSPKey || "").toLowerCase().includes("bo");
  const isQuanOnly = isQuanOnlyProduct(loaiSPKey);
  const isTru = (loaiSPKey || "").toLowerCase().includes("tru") || (loaiSPKey || "").toLowerCase().includes("polo");

  return stages.map(item => {
    // If already has valid nguoiMa, keep it
    if (item.nguoiMa && item.nguoiMa.trim() !== "") return item;

    const id = item.id;
    const cd = (item.tenCongDoan || "").toLowerCase();

    if (id === "cat" || cd.includes("cắt")) {
      return { ...item, nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", loaiNguoi: "noi_bo", donGia: item.donGia || (isBo ? 2300 : isQuanOnly ? 1200 : 1400) };
    }
    if (asg) {
      if (id === "in_theu" || cd.includes("in") || cd.includes("thêu")) {
        return { ...item, nguoiMa: asg.inTheu.ma, nguoiTen: asg.inTheu.ten, loaiNguoi: "xuong_ngoai", donGia: item.donGia || asg.inTheu.gia };
      }
      if (id === "may_quan" || (cd.includes("may") && (cd.includes("quần") || isQuanOnly))) {
        return { ...item, nguoiMa: asg.mayQuan.ma, nguoiTen: asg.mayQuan.ten, loaiNguoi: "xuong_ngoai", donGia: item.donGia || asg.mayQuan.gia };
      }
      if (id === "may_ao" || (cd.includes("may") && (cd.includes("áo") || (!isBo && !isQuanOnly)))) {
        return { ...item, nguoiMa: asg.mayAo.ma, nguoiTen: asg.mayAo.ten, loaiNguoi: "xuong_ngoai", donGia: item.donGia || asg.mayAo.gia };
      }
    } else {
      if (id === "in_theu" || cd.includes("in") || cd.includes("thêu")) {
        return { ...item, nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", loaiNguoi: "xuong_ngoai", donGia: item.donGia || 1500 };
      }
      if (id === "may_quan" || (cd.includes("may") && (cd.includes("quần") || isQuanOnly))) {
        return { ...item, nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", loaiNguoi: "xuong_ngoai", donGia: item.donGia || 9500 };
      }
      if (id === "may_ao" || (cd.includes("may") && (cd.includes("áo") || (!isBo && !isQuanOnly)))) {
        return isTru
          ? { ...item, nguoiMa: "GC-TRU-006", nguoiTen: "Xưởng may trụ cô Cúc", loaiNguoi: "xuong_ngoai", donGia: item.donGia || 15000 }
          : { ...item, nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", loaiNguoi: "xuong_ngoai", donGia: item.donGia || 13000 };
      }
    }
    if (id === "qc" || cd.includes("qc") || cd.includes("kiểm")) {
      return { ...item, nguoiMa: "TO_QC", nguoiTen: "Tổ QC", loaiNguoi: "noi_bo", donGia: item.donGia || 500 };
    }
    if (id === "khuy_nut" || cd.includes("khuy")) {
      return { ...item, nguoiMa: "TO_KHUY_NUT", nguoiTen: "Tổ Khuy Nút", loaiNguoi: "noi_bo", donGia: item.donGia || 750 };
    }
    if (id === "ui" || cd.includes("ủi")) {
      return { ...item, nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", loaiNguoi: "noi_bo", donGia: item.donGia || (isBo ? 1500 : 900) };
    }
    if (id === "dong_goi" || cd.includes("đóng gói")) {
      return { ...item, nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", loaiNguoi: "noi_bo", donGia: item.donGia || (isBo ? 1200 : 700) };
    }
    if (id === "nhap_kho" || cd.includes("kho")) {
      return { ...item, nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", loaiNguoi: "noi_bo", donGia: item.donGia ?? 0 };
    }
    return item;
  });
};

const isOutsourceStage = (tenCongDoan: string) => {
  const cd = (tenCongDoan || "").toLowerCase();
  return cd.includes("may") || cd.includes("in") || cd.includes("thêu") || cd.includes("dập") || cd.includes("gia công");
};

const isInTheuStage = (tenCongDoan: string) => isInTheuStageEntry({ id: "", tenCongDoan });
const IN_THEU_OPTIONS = ["In", "Thêu", "Dập", "In chuyển nhiệt"] as const;
type InTheuOption = typeof IN_THEU_OPTIONS[number];

const getInTheuStage = (stages: PhanCongGiaCong) => stages.find(stage => isInTheuStage(stage.tenCongDoan));

export const isBoProduct = (loai?: string): boolean => {
  if (!loai) return false;
  const s = loai.toLowerCase();
  return s.includes("bo") || s.includes("bộ");
};

const splitPhoiFiles = (value?: any) => {
  if (!value) return { ao: "", quan: "" };
  if (typeof value === "object") {
    if ("ao" in value || "quan" in value) {
      return { 
        ao: typeof value.ao === "object" ? JSON.stringify(value.ao) : (value.ao || ""), 
        quan: typeof value.quan === "object" ? JSON.stringify(value.quan) : (value.quan || "") 
      };
    }
    return { ao: JSON.stringify(value), quan: "" };
  }
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && ("ao" in parsed || "quan" in parsed)) {
      return { 
        ao: typeof parsed.ao === "object" ? JSON.stringify(parsed.ao) : (parsed.ao || ""), 
        quan: typeof parsed.quan === "object" ? JSON.stringify(parsed.quan) : (parsed.quan || "") 
      };
    }
  } catch {}
  return { ao: value, quan: "" };
};

const splitDiagramFiles = (value?: any) => {
  if (!value) return { file: "", image: "" };
  if (typeof value === "object") {
    if ("file" in value || "image" in value) {
      return { 
        file: typeof value.file === "object" ? JSON.stringify(value.file) : (value.file || ""), 
        image: typeof value.image === "object" ? JSON.stringify(value.image) : (value.image || "") 
      };
    }
    if (value.url || value.type?.startsWith("image/")) {
      return { file: "", image: JSON.stringify(value) };
    }
    return { file: JSON.stringify(value), image: "" };
  }
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object") {
      if ("file" in parsed || "image" in parsed) {
        return { 
          file: typeof parsed.file === "object" ? JSON.stringify(parsed.file) : (parsed.file || ""), 
          image: typeof parsed.image === "object" ? JSON.stringify(parsed.image) : (parsed.image || "") 
        };
      }
      if (parsed.url || parsed.type?.startsWith("image/")) {
        return { file: "", image: value };
      }
    }
  } catch {}
  if (typeof value === "string" && (value.startsWith("data:image/") || value.startsWith("http"))) {
    return { file: "", image: value };
  }
  return { file: value, image: "" };
};

// Màu phối lấy đúng theo bảng mã màu vải THỰC TẾ trong Kho Vải (không phải bảng màu
// chuẩn ảo MAU_VAI) — vẫn chỉ mang tính tham khảo cho thợ may, KHÔNG tính vào định
// mức và KHÔNG trừ tồn kho. Gộp theo tên màu + cộng dồn tồn kho để hiển thị ngay
// trong dropdown (màu nào còn hàng ưu tiên lên trước).
type KhoVaiColorOption = {
  ten: string;
  tongTon: number;
};

const buildKhoVaiColorOptions = (khoVaiList: KhoVai[]): KhoVaiColorOption[] => {
  const map = new Map<string, KhoVaiColorOption>();
  for (const vai of khoVaiList) {
    const rawTen = (vai.mauChuan || vai.mauSac || vai.tenChuan || vai.tenVT || "").trim();
    if (!rawTen) continue;
    const key = rawTen.toLowerCase();
    const ton = Number(vai.tonKho) || 0;
    const existing = map.get(key);
    if (existing) {
      existing.tongTon += ton;
    } else {
      map.set(key, { ten: rawTen, tongTon: ton });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if ((a.tongTon > 0) !== (b.tongTon > 0)) return a.tongTon > 0 ? -1 : 1;
    return a.ten.localeCompare(b.ten, "vi");
  });
};

function MauPhoiPicker({
  label,
  emptyText,
  selectedColors,
  excludedColors,
  colorOptions,
  isLoading,
  selectMaxWidthClass = "sm:max-w-[175px]",
  containerClassName = "rounded-xl border border-slate-200 bg-slate-50/70 p-2.5",
  onAdd,
  onRemove,
}: {
  label: string;
  emptyText: string;
  selectedColors: string[];
  excludedColors: string[];
  colorOptions: KhoVaiColorOption[];
  isLoading?: boolean;
  selectMaxWidthClass?: string;
  containerClassName?: string;
  onAdd: (ten: string) => void;
  onRemove: (mpIdx: number) => void;
}) {
  const excludedSet = new Set(excludedColors.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const selectedSet = new Set(selectedColors.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const available = colorOptions.filter((opt) => {
    const key = opt.ten.toLowerCase();
    return !excludedSet.has(key) && !selectedSet.has(key);
  });
  const inStock = available.filter((opt) => opt.tongTon > 0);
  const zeroStock = available.filter((opt) => opt.tongTon <= 0);

  return (
    <div className={containerClassName}>
      <div className="flex flex-wrap items-center justify-between mb-1.5 gap-2">
        <label className="text-[11px] font-bold text-slate-700">{label}</label>
        <select
          className={`h-8 text-[11px] px-2 border border-slate-200 rounded-lg bg-white font-medium text-slate-700 focus:outline-none focus:border-fuchsia-400 w-full sm:w-auto ${selectMaxWidthClass}`}
          value=""
          onChange={(e) => {
            const ten = e.target.value;
            if (!ten) return;
            onAdd(ten);
            e.target.value = "";
          }}
        >
          <option value="">+ Thêm màu phối...</option>
          {isLoading && colorOptions.length === 0 ? (
            <option value="" disabled>Đang tải màu kho vải...</option>
          ) : available.length === 0 ? (
            <option value="" disabled>
              {colorOptions.length === 0
                ? "Kho vải thành phẩm chưa có màu"
                : "Không còn màu khác trong kho vải"}
            </option>
          ) : inStock.length > 0 && zeroStock.length > 0 ? (
            <>
              <optgroup label="Đang còn tồn Kho Vải Thành Phẩm">
                {inStock.map((opt) => (
                  <option key={opt.ten} value={opt.ten}>
                    {opt.ten} (Tồn: {formatTonKhoVai(opt.tongTon)} kg)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Màu khác trong Kho Vải (Tồn: 0 kg)">
                {zeroStock.map((opt) => (
                  <option key={opt.ten} value={opt.ten}>{opt.ten}</option>
                ))}
              </optgroup>
            </>
          ) : inStock.length > 0 ? (
            <optgroup label="Kho Vải Thành Phẩm (đang còn tồn)">
              {inStock.map((opt) => (
                <option key={opt.ten} value={opt.ten}>
                  {opt.ten} (Tồn: {formatTonKhoVai(opt.tongTon)} kg)
                </option>
              ))}
            </optgroup>
          ) : (
            <optgroup label="Kho Vải Thành Phẩm">
              {zeroStock.map((opt) => (
                <option key={opt.ten} value={opt.ten}>{opt.ten}</option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {selectedColors.length === 0 && (
          <span className="text-[11px] text-slate-400 italic">{emptyText}</span>
        )}
        {selectedColors.map((ten, mpIdx) => (
          <span
            key={`${ten}-${mpIdx}`}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-50 border border-fuchsia-200 text-fuchsia-800 text-[11px] font-semibold"
          >
            {ten}
            <button
              type="button"
              onClick={() => onRemove(mpIdx)}
              className="text-fuchsia-500 hover:text-fuchsia-900"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

const isQuanStage = (tenCongDoan: string) => {
  const cd = (tenCongDoan || "").toLowerCase();
  return cd.includes("quần") || cd.includes("quan");
};
const getVisibleStages = (stages: PhanCongGiaCong, loaiSP: LoaiSP, congDoanInTheu: string = "") => {
  const isBo = loaiSP?.toLowerCase().includes("bo") || false;
  const isQuanOnly = isQuanOnlyProduct(loaiSP);
  return stages.filter(stage => {
    if (!congDoanInTheu && isInTheuStage(stage.tenCongDoan)) return false;
    if (isBo) return true;
    if (isQuanOnly) return !isMayAoStageEntry(stage);
    return !isQuanStage(stage.tenCongDoan);
  });
};

// Constants
const SIZE_OPTIONS = ["S", "M", "L", "XL", "2XL", "3XL"];
const DEFAULT_HAO_HUT = 1.5; // 1.5%
const DEFAULT_DON_GIA = {
  cat: 3500,
  mayAo: 22000,
  mayQuan: 18000,
  inTheu: 4500,
  uiQC: 3000,
};

/**
 * Fallback user khi session null (chưa login) — dùng cho logWorkflow vẫn ghi nhận action.
 * Match đúng shape AppUser (id/email/name/role/title/source).
 */
const getFallbackUser = (): AppUser => ({
  id: "NV001",
  email: "sang@mimin.vn",
  name: "Hồ Minh Sang",
  role: "DIEU_HANH",
  title: "Admin",
  source: "demo",
});

// Mỗi thẻ Màu trong lệnh cắt lấy 1 màu trong bảng này theo thứ tự (idx %
// length) - giúp phân biệt nhanh bằng mắt khi lệnh có nhiều màu, không phải
// đọc chữ "Màu 1/Màu 2..." mới biết đang ở thẻ nào. Dùng class literal đầy
// đủ (không ghép chuỗi động) để Tailwind JIT quét được.
const MAU_CARD_ACCENT = [
  { stripe: "border-l-emerald-500", badge: "bg-emerald-500", tint: "bg-emerald-50/50", ring: "focus-within:ring-emerald-200" },
  { stripe: "border-l-sky-500", badge: "bg-sky-500", tint: "bg-sky-50/50", ring: "focus-within:ring-sky-200" },
  { stripe: "border-l-amber-500", badge: "bg-amber-500", tint: "bg-amber-50/50", ring: "focus-within:ring-amber-200" },
  { stripe: "border-l-rose-500", badge: "bg-rose-500", tint: "bg-rose-50/50", ring: "focus-within:ring-rose-200" },
  { stripe: "border-l-violet-500", badge: "bg-violet-500", tint: "bg-violet-50/50", ring: "focus-within:ring-violet-200" },
  { stripe: "border-l-cyan-500", badge: "bg-cyan-500", tint: "bg-cyan-50/50", ring: "focus-within:ring-cyan-200" },
  { stripe: "border-l-orange-500", badge: "bg-orange-500", tint: "bg-orange-50/50", ring: "focus-within:ring-orange-200" },
  { stripe: "border-l-fuchsia-500", badge: "bg-fuchsia-500", tint: "bg-fuchsia-50/50", ring: "focus-within:ring-fuchsia-200" },
] as const;

export function LenhCatModal({ isOpen, onClose, editId, initialSP, onCreated }: { isOpen: boolean; onClose: () => void; editId?: string | null; initialSP?: import("@/lib/data/danh-muc-sp-store").SanPham | null; onCreated?: (lenh: LenhCat) => void }) {
  const { list: liveDoiTacList, deletedCodes } = useDoiTac();
  const mergedDoiTacList = useMemo(
    () => mergeOutsourcePartners(liveDoiTacList, DOI_TAC_GIA_CONG, deletedCodes),
    [liveDoiTacList, deletedCodes]
  );
  const { list: nhanSuList } = useNhanSu();
  const nhanVienOptions: NhanVienOption[] = nhanSuList.map(nv => ({
    ma: nv.maNV,
    ten: nv.hoTen,
    boPhan: nv.boPhan,
    ghiChu: nv.ghiChu,
    sdt: nv.sdt,
  }));
  const { data: khachHangs } = useSupabaseSync<any>("mimin_khach_hang", "khach_hang");
  const { dsLenhCat, themLenhCat, suaLenhCat, xoaLenhCat, dsMauCongDoan, themMauCongDoan, dsMauChiPhi, themMauChiPhi, ensureLenhCatDetailLoaded, isLenhCatDetailHydrated, loading: lenhCatLoading } = useLenhCat();
  const { dsSanPham } = useDanhMucSP();
  const [khoVaiReals, setKhoVaiReals] = useState<KhoVai[]>([]);
  const [isKhoVaiLoading, setIsKhoVaiLoading] = useState(true);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [zaloPickerOpen, setZaloPickerOpen] = useState(false);
  useEffect(() => {
    let isActive = true;
    const inv = getAllInventory();
    setKhoVaiReals(inv);
    const applyFreshInventory = () => {
      if (!isActive) return;
      const fresh = getAllInventory();
      setKhoVaiReals(fresh);
      // Tự động cập nhật đơn giá vải kho cho các màu đang hiển thị nếu chưa có đơn giá
      setDsMau(prev => prev.map(m => {
        const vAo = m.maVai ? fresh.find(x => x.maVT === m.maVai) : null;
        const vQuan = m.maVaiQuan ? fresh.find(x => x.maVT === m.maVaiQuan) : null;
        let dgAo = m.donGiaVai;
        let dgQuan = m.donGiaVaiQuan;
        let changed = false;
        if (vAo && (!dgAo || dgAo === 0)) {
          dgAo = vAo.donGia || 0;
          changed = true;
        }
        if (vQuan && (!dgQuan || dgQuan === 0)) {
          dgQuan = vQuan.donGia || 0;
          changed = true;
        }
        return changed ? { ...m, donGiaVai: dgAo, donGiaVaiQuan: dgQuan } : m;
      }));
    };

    void syncInventoryWithSupabase()
      .then(applyFreshInventory)
      .finally(() => {
        if (isActive) setIsKhoVaiLoading(false);
      });

    const unsubscribe = subscribeInventoryChanges(applyFreshInventory);
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, []);

  const khoVaiColorOptions = useMemo(() => buildKhoVaiColorOptions(khoVaiReals), [khoVaiReals]);
  const khoVaiColorChoices = useMemo(() => buildUniqueFabricColorChoices(khoVaiReals), [khoVaiReals]);

  const [khoPhuLieuReals, setKhoPhuLieuReals] = useState<KhoAccessoryItem[]>(() =>
    readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[])
  );
  const [hydratedPhuLieuImages, setHydratedPhuLieuImages] = useState<Record<string, string>>(() =>
    normalizeAccessoryImagesMap(readImagesAccessoryCache())
  );
  const [previewPhuLieu, setPreviewPhuLieu] = useState<PhuLieuRowVisualTarget | null>(null);
  const fetchedPhuLieuImageSkusRef = useRef<Set<string>>(new Set());

  const handlePhuLieuImageResolved = useCallback((sku: string, url: string) => {
    const upper = sku.trim().toUpperCase();
    if (!upper || !url) return;
    cacheResolvedAccessoryImage(upper, url);
    setHydratedPhuLieuImages((prev) => (prev[upper] === url ? prev : { ...prev, [upper]: url }));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const refreshKhoPhuLieu = () => {
      fetchedPhuLieuImageSkusRef.current.clear();
      setHydratedPhuLieuImages((prev) => ({
        ...prev,
        ...normalizeAccessoryImagesMap(readImagesAccessoryCache()),
      }));
      loadKhoPhuLieuLightweight(KHO_VAT_TU as KhoAccessoryItem[])
        .then((res) => {
          if (active && res.items.length > 0) {
            setKhoPhuLieuReals(res.items);
            const fromItems: Record<string, string> = {};
            for (const item of res.items) {
              const img = item.hinhAnh || parseAccessoryNote(item.ghiChu).imageUrl;
              const upper = (item.maVT || "").trim().toUpperCase();
              if (upper && img && !img.includes("swatch_")) {
                fromItems[upper] = img;
              }
            }
            if (Object.keys(fromItems).length > 0) {
              setHydratedPhuLieuImages((prev) => ({ ...prev, ...fromItems }));
            }
          }
        })
        .catch(() => {});
    };

    setHydratedPhuLieuImages((prev) => ({
      ...prev,
      ...normalizeAccessoryImagesMap(readImagesAccessoryCache()),
    }));
    setKhoPhuLieuReals(readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[]));
    refreshKhoPhuLieu();

    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", refreshKhoPhuLieu);
      window.addEventListener(KHO_PHU_LIEU_UPDATED_EVENT, refreshKhoPhuLieu);
    }

    const channel = supabase
      ?.channel(`lenh-cat-kpl-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "kho" }, () => {
        refreshKhoPhuLieu();
      })
      .subscribe();

    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", refreshKhoPhuLieu);
        window.removeEventListener(KHO_PHU_LIEU_UPDATED_EVENT, refreshKhoPhuLieu);
      }
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [isOpen]);

  const [bomState, setBomState] = useState<{
    items: ProductBomItem[];
    initialized: boolean;
    loaded: boolean;
  }>({ items: [], initialized: false, loaded: false });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    loadBomFromSupabase()
      .then((res) => {
        if (!active) return;
        setBomState({ items: res.items, initialized: res.initialized, loaded: true });
      })
      .catch(() => {
        if (active) setBomState((prev) => ({ ...prev, loaded: true }));
      });
    return () => {
      active = false;
    };
  }, [editId, isOpen]);

  const { user } = useSession();
  const editing = editId ? dsLenhCat.find((l) => l.id === editId) : null;

  const [detailLoadedForId, setDetailLoadedForId] = useState<string | null>(null);
  const [detailHydratedSeq, setDetailHydratedSeq] = useState(0);
  const didFullDetailSyncRef = useRef(false);
  const isWaitingDetail = Boolean(editId) && detailLoadedForId !== editId;

  useEffect(() => {
    if (!isOpen || !editId) {
      setDetailLoadedForId(null);
      didFullDetailSyncRef.current = false;
      return;
    }
    let active = true;
    setDetailLoadedForId(null);
    didFullDetailSyncRef.current = false;
    void ensureLenhCatDetailLoaded(editId)
      .then(() => {
        if (!active) return;
        setDetailHydratedSeq((n) => n + 1);
      })
      .finally(() => {
        if (active) setDetailLoadedForId(editId);
      });
    return () => {
      active = false;
    };
  }, [isOpen, editId, ensureLenhCatDetailLoaded]);

  const [activeEditor, setActiveEditor] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmForwardOpen, setConfirmForwardOpen] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!editId || !supabase) {
      setIsLocked(false);
      setActiveEditor(null);
      return;
    }

    const channelName = `lenh_cat_presence_${editId}`;
    const myClientId = `${user?.id || "anon"}-${Math.random().toString(36).slice(2, 9)}`;
    const myName = user?.name || "Người dùng ẩn danh";
    
    const channel = supabase.channel(channelName, {
      config: { presence: { key: myClientId } },
    });

    const myState = {
      id: myClientId,
      name: myName,
      joinedAt: Date.now(),
    };

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        let firstEditor: any = null;
        
        for (const key in state) {
          const presences = state[key] as any[];
          for (const p of presences) {
            if (!firstEditor || p.joinedAt < firstEditor.joinedAt) {
              firstEditor = p;
            }
          }
        }
        
        if (firstEditor && firstEditor.id !== myClientId && firstEditor.name !== myName) {
          setIsLocked(true);
          setActiveEditor(firstEditor.name);
        } else {
          setIsLocked(false);
          setActiveEditor(null);
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track(myState);
        }
      });

    return () => {
      channel.untrack();
      supabase?.removeChannel(channel);
    };
  }, [editId, user]);

  const loadedEditId = useRef<string | null>(null);
  const loadedEditHash = useRef<string>("");

  // Sync editing data into states when editing changes or full detail finishes hydrating
  useEffect(() => {
    if (!editing) return;
    const isNewId = loadedEditId.current !== editing.id;
    const isDetailReady = !editId || detailLoadedForId === editId;
    const needsFullHydratedSync = isNewId || (isDetailReady && !didFullDetailSyncRef.current);
    const editHash = `${editing.id}_${editing.soDoAo || ""}_${editing.soDoQuan || ""}_${editing.soDoPhoi || ""}_${editing.soDoChinh || ""}_${editing.hinhMauInTheu || ""}_${editing.fileGocInTheu || ""}_${editing.daiSoDoAo || ""}_${editing.daiSoDoQuan || ""}`;
    const hasDataChanged = needsFullHydratedSync || (loadedEditHash.current !== editHash);

    if (hasDataChanged) {
      loadedEditId.current = editing.id;
      loadedEditHash.current = editHash;
      if (isDetailReady) {
        didFullDetailSyncRef.current = true;
      }
      if (needsFullHydratedSync) {
        setLoaiLenh(editing.loaiLenh);
        setKhachHang(editing.khachHang || "");
        setLoaiSP(editing.loaiSP);
        setThuongHieu(editing.thuongHieu || "");
        setDonGiaPhiERP(editing.donGiaPhiERP !== undefined ? editing.donGiaPhiERP : "");
        setCoCheManPJ(editing.coCheManPJ || "tinh-ho-khong-chi");
        setMaSP(editing.maSP);
        setTenSP(editing.tenSP);
        setTongSL(editing.tongSL);
        setTongSLThucTe(editing.tongSLThucTe || "");
        const rawNgayBD = (editing as any).ngayBatDau || editing.ngayTao || (editing as any).created_at;
        setNgayBatDau(formatDateForInput(rawNgayBD) || new Date().toISOString().slice(0, 10));
        setHanHoanThanh(formatDateForInput(editing.hanHoanThanh));
        setPhuTrachCat(editing.phuTrachCat || "");
        setPhuTrachSX(editing.phuTrachSX || "");
        setPhuTrachSoDo(editing.phuTrachSoDo || "");
        setGhiChu(editing.ghiChu || "");
        setGhiChuKyThuat(editing.ghiChuKyThuat || "");
        setTrangThai(editing.trangThai || "Nhap");
        const targetTiLe = editing.tiLeSize || "1:2:2:1";
        setTiLeSize(targetTiLe);
        // Nhận diện chính xác preset theo CẢ tỷ lệ VÀ danh sách size từ dsMau (tránh nhầm Ri8 của M-2XL với L-3XL)
        const existingSizes = editing.dsMau?.[0]?.phanBoSize?.map(p => p.size).filter(Boolean) || [];
        let matchPreset: SizeRatioPreset | undefined;
        if (existingSizes.length > 0) {
          matchPreset = allRatioPresets.find(p => 
            (p.id === targetTiLe || p.label === targetTiLe || p.value === targetTiLe) &&
            p.sizes && p.sizes.length === existingSizes.length &&
            p.sizes.every((sz, i) => sz.toUpperCase() === existingSizes[i].toUpperCase())
          );
        }
        if (!matchPreset) {
          matchPreset = allRatioPresets.find(p => p.id === targetTiLe || p.label === targetTiLe);
        }
        if (!matchPreset && existingSizes.length > 0) {
          matchPreset = allRatioPresets.find(p => 
            p.sizes && p.sizes.length === existingSizes.length &&
            p.sizes.every((sz, i) => sz.toUpperCase() === existingSizes[i].toUpperCase())
          );
        }
        if (!matchPreset) {
          matchPreset = allRatioPresets.find(p => p.value === targetTiLe);
        }
        if (matchPreset) setSelectedPresetId(matchPreset.id);
        else setSelectedPresetId("");
        setSoMau(editing.dsMau?.length || 4);
        const currentKho = getAllInventory();
        const matchingSp = dsSanPham.find(sp => 
          (sp.id && editing.maSP && sp.id.toLowerCase() === editing.maSP.toLowerCase()) ||
          (sp.maSP && editing.maSP && sp.maSP.toLowerCase() === editing.maSP.toLowerCase()) ||
          (sp.tenSP && editing.tenSP && sp.tenSP.toLowerCase() === editing.tenSP.toLowerCase())
        );
        const populatedDsMau = (editing.dsMau || []).map((m) => {
          const vAo = m.maVai ? (currentKho.find(x => x.maVT === m.maVai) || khoVaiReals.find(x => x.maVT === m.maVai)) : null;
          const vQuan = m.maVaiQuan ? (currentKho.find(x => x.maVT === m.maVaiQuan) || khoVaiReals.find(x => x.maVT === m.maVaiQuan)) : null;
          let resolvedImg = m.img;
          if (!resolvedImg || resolvedImg.startsWith('/product-models/')) {
            if (matchingSp?.dsMau && Array.isArray(matchingSp.dsMau)) {
              const matchedColor = matchingSp.dsMau.find((c: any) => 
                c.ten && m.ten && (
                  c.ten.trim().toLowerCase() === m.ten.trim().toLowerCase() ||
                  m.ten.trim().toLowerCase().includes(c.ten.trim().toLowerCase()) ||
                  c.ten.trim().toLowerCase().includes(m.ten.trim().toLowerCase())
                )
              );
              if (matchedColor?.img) {
                resolvedImg = matchedColor.img;
              }
            }
          }
          return {
            ...m,
            img: resolvedImg || m.img,
            donGiaVai: (m.donGiaVai && m.donGiaVai > 0) ? m.donGiaVai : (vAo?.donGia || 0),
            donGiaVaiQuan: (m.donGiaVaiQuan && m.donGiaVaiQuan > 0) ? m.donGiaVaiQuan : (vQuan?.donGia || 0),
            dinhMucQuan: (m.dinhMucQuan && m.dinhMucQuan > 0) ? m.dinhMucQuan : (isBoProduct(editing.loaiSP) ? 0.18 : 0),
          };
        });
        setDsMau(populatedDsMau);
        userEditedPhuLieuRef.current = false;
        setDsPhuLieu(editing.dsPhuLieu || []);
        prevLoaiSPForPressingRef.current = null;
        prevThuongHieuRef.current = null;
        prevEffectiveQtyForPressingRef.current =
          Number(editing.tongSL) || populatedDsMau.reduce((s, m) => s + (m.slDuKien || 0), 0) || 0;
        // Khi mở lại lệnh đã lưu: giữ nguyên mẫu và phân công đã lưu (nếu bản nháp chưa
        // có dữ liệu công đoạn thì effect đồng bộ theo loaiSP sẽ tự áp mẫu chuẩn).
        const nextMauCongDoan = editing.mauCongDoan || "";
        setMauCongDoan(nextMauCongDoan);
        const templateCandidate = nextMauCongDoan ? dsMauCongDoan.find(x => x.id === nextMauCongDoan) : undefined;
        const hasSavedPhanCong = Boolean(editing.phanCong && editing.phanCong.length > 0);
        const initialPhanCong = hasSavedPhanCong
          ? editing.phanCong
          : (templateCandidate ? cloneGiaCongStages(templateCandidate.giaCong as any[]) : []);
        const autoPhanCong = hasSavedPhanCong
          ? initialPhanCong
          : applyAutoGiaCong(initialPhanCong, editing.maSP, editing.tenSP, editing.loaiSP);
        setPhanCong(autoPhanCong);
        syncInTheuFromStages(autoPhanCong);
        prevLoaiSPForStageTemplateRef.current = null;
        autoAppliedStageTemplateRef.current = false;
        userEditedOutsourceManuallyRef.current = false;
        userEditedPhanCongRef.current = Boolean(nextMauCongDoan) || initialPhanCong.length > 0;
        const savedChiPhi = editing.chiPhiCoDinh || {};
        const resolvedMauCPId = matchMauChiPhiId(dsMauChiPhi, savedChiPhi, editing.mauChiPhi);
        setMauChiPhi(resolvedMauCPId);
        setChiPhiCoDinh(savedChiPhi);
        userEditedChiPhiRef.current = Object.keys(savedChiPhi).length > 0 || Boolean(editing.mauChiPhi);
        setPhienBanDinhMuc(editing.phienBanDinhMuc || 1);
      }

      // Luôn đồng bộ dữ liệu sơ đồ & tài liệu sản xuất
      if (needsFullHydratedSync || editing.soDoChinh) setSoDoChinh(editing.soDoChinh || "");
      if (needsFullHydratedSync || editing.pdfSoDoChinh) setPdfSoDoChinh(editing.pdfSoDoChinh || "");
      if (needsFullHydratedSync || editing.khoSoDoChinh) setKhoSoDoChinh(editing.khoSoDoChinh || "");
      if (needsFullHydratedSync || editing.daiSoDoChinh) setDaiSoDoChinh(editing.daiSoDoChinh || "");
      if (needsFullHydratedSync || editing.soDoPhoi) {
        setSoDoPhoi(editing.soDoPhoi || "");
        const phoiFiles = splitPhoiFiles(editing.soDoPhoi);
        setSoDoPhoiAo(phoiFiles.ao);
        setSoDoPhoiQuan(phoiFiles.quan);
        if (editing.loaiSoDoPhoi) {
          setLoaiSoDoPhoi(editing.loaiSoDoPhoi as any);
        } else if (phoiFiles.ao && phoiFiles.quan) {
          setLoaiSoDoPhoi("ca-hai");
        } else if (phoiFiles.quan) {
          setLoaiSoDoPhoi("quan");
        } else if (phoiFiles.ao) {
          setLoaiSoDoPhoi("ao");
        } else if (editing.soDoChinh || editing.pdfSoDoPhoi || editing.khoSoDoPhoi || editing.daiSoDoPhoi) {
          setLoaiSoDoPhoi("ca-hai");
        }
      }
      if (needsFullHydratedSync || editing.pdfSoDoPhoi) setPdfSoDoPhoi(editing.pdfSoDoPhoi || "");
      if (needsFullHydratedSync || editing.khoSoDoPhoi) setKhoSoDoPhoi(editing.khoSoDoPhoi || "");
      if (needsFullHydratedSync || editing.daiSoDoPhoi) setDaiSoDoPhoi(editing.daiSoDoPhoi || "");
      if (needsFullHydratedSync || editing.ghiChuSoDoChinh) setGhiChuSoDoChinh(editing.ghiChuSoDoChinh || "");
      if (needsFullHydratedSync || editing.ghiChuSoDoPhoi) setGhiChuSoDoPhoi(editing.ghiChuSoDoPhoi || "");
      if (needsFullHydratedSync || editing.daCoSoDo !== undefined) setDaCoSoDo(editing.daCoSoDo || false);
      if (needsFullHydratedSync || editing.daiSoDoAo) setDaiSoDoAo(editing.daiSoDoAo || "");
      if (needsFullHydratedSync || editing.soDoAo) {
        const diagramAo = splitDiagramFiles(editing.soDoAo);
        setSoDoAo(diagramAo.file);
        setHinhAnhSoDoAo(diagramAo.image);
      }
      if (needsFullHydratedSync || editing.daiSoDoQuan) setDaiSoDoQuan(editing.daiSoDoQuan || "");
      if (needsFullHydratedSync || editing.soDoQuan) {
        const diagramQuan = splitDiagramFiles(editing.soDoQuan);
        setSoDoQuan(diagramQuan.file);
        setHinhAnhSoDoQuan(diagramQuan.image);
      }
      if (needsFullHydratedSync || editing.hinhMauInTheu) setHinhMauInTheu(editing.hinhMauInTheu || "");
      if (needsFullHydratedSync || editing.fileGocInTheu) setFileGocInTheu(editing.fileGocInTheu || "");
      if (needsFullHydratedSync || editing.ghiChuInTheu) setGhiChuInTheu(editing.ghiChuInTheu || "");
    }
  }, [editing, editId, detailLoadedForId, detailHydratedSeq]);

  // Reset loadedEditId when modal closes
  const hasAdjustedOldDataRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      loadedEditId.current = null;
      loadedEditHash.current = "";
      didFullDetailSyncRef.current = false;
      hasAdjustedOldDataRef.current = false;
      setDonGiaPhiERP("");
      setCoCheManPJ("tinh-ho-khong-chi");
    }
  }, [isOpen]);

  // Pre-fill product info khi mở từ nút "Sản Xuất" ở Danh Mục SP
  useEffect(() => {
    if (!initialSP || editId) return; // chỉ áp dụng khi tạo mới (không phải edit)
    setMaSP(initialSP.id || "");
    setTenSP(initialSP.tenSP || "");
    if (initialSP.loaiSP) setLoaiSP(initialSP.loaiSP as LoaiSP);
    if (initialSP.tiLeSize) {
      setTiLeSize(initialSP.tiLeSize);
      let initSizes: string[] = [];
      try {
        const parsedDs = typeof initialSP.dsMau === "string" ? JSON.parse(initialSP.dsMau) : initialSP.dsMau;
        initSizes = parsedDs?.[0]?.phanBoSize?.map((p: any) => p.size).filter(Boolean) || [];
      } catch {}

      let matchPreset: SizeRatioPreset | undefined;
      if (initSizes.length > 0) {
        matchPreset = allRatioPresets.find(p => 
          (p.id === initialSP.tiLeSize || p.label === initialSP.tiLeSize || p.value === initialSP.tiLeSize) &&
          p.sizes && p.sizes.length === initSizes.length &&
          p.sizes.every((sz, i) => sz.toUpperCase() === initSizes[i].toUpperCase())
        );
      }
      if (!matchPreset) {
        matchPreset = allRatioPresets.find(p => p.id === initialSP.tiLeSize || p.label === initialSP.tiLeSize);
      }
      if (!matchPreset && initSizes.length > 0) {
        matchPreset = allRatioPresets.find(p => 
          p.sizes && p.sizes.length === initSizes.length &&
          p.sizes.every((sz, i) => sz.toUpperCase() === initSizes[i].toUpperCase())
        );
      }
      if (!matchPreset) {
        matchPreset = allRatioPresets.find(p => p.value === initialSP.tiLeSize);
      }
      if (matchPreset) setSelectedPresetId(matchPreset.id);
      else setSelectedPresetId("");
    }
    try {
      let dsMauToSet: unknown = initialSP.dsMau;
      if (typeof dsMauToSet === "string") {
        dsMauToSet = JSON.parse(dsMauToSet);
      }
      if (Array.isArray(dsMauToSet) && dsMauToSet.length > 0) {
        setSoMau(dsMauToSet.length);
        setDsMau(dsMauToSet.map((m: Record<string, unknown>) => ({
          ten: (m.ten as string) || "",
          maSKU: (m.maSKU as string) || "",
          dinhMuc: (m.dinhMuc as number) || 0.25,
          img: (m.img as string) || "",
          maVai: "",
          slDuKien: 0,
          ghiChu: "",
          phanBoSize: [],
        })));
      }
    } catch (e) {
      console.error("Lỗi parse dsMau từ initialSP:", e);
    }
  }, [initialSP, editId]);

  // ============ Form state ============
  const [loaiLenh, setLoaiLenh] = useState<LoaiLenh>("HangNha");
  const [khachHang, setKhachHang] = useState("");
  const [loaiSP, setLoaiSP] = useState<LoaiSP>("BoTru");
  const [thuongHieu, setThuongHieu] = useState<ThuongHieuLenhCat | "">("");
  const [donGiaPhiERP, setDonGiaPhiERP] = useState<number | "">("");
  const [coCheManPJ, setCoCheManPJ] = useState<CoCheManPJ>("tinh-ho-khong-chi");
  const isBo = (loaiSP || "").toLowerCase().includes("bo");
  const [maSP, setMaSP] = useState("");
  const [tenSP, setTenSP] = useState("");
  const [tongSL, setTongSL] = useState<number | "">("");
  const [tongSLThucTe, setTongSLThucTe] = useState<number | "">("");
  const [ngayBatDau, setNgayBatDau] = useState(() => new Date().toISOString().split("T")[0]);
  const [sanLuongTargets, setSanLuongTargets] = useState<Record<string, number>>(() =>
    readLocalSanLuongTargets(DEFAULT_SAN_LUONG_TOI_THIEU)
  );
  const quotaSenderIdRef = useRef<string>(`lc-quota-${Math.random().toString(36).slice(2, 8)}`);
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const refreshTargets = async () => {
      try {
        const res = await loadSanLuongTargetsFromSupabase(DEFAULT_SAN_LUONG_TOI_THIEU);
        if (active) setSanLuongTargets(res.targets);
      } catch {}
    };
    void refreshTargets();
    const unsub = subscribeSanLuongTargetsSync({
      senderId: quotaSenderIdRef.current,
      onRemoteChange: () => {
        void refreshTargets();
      },
    });
    const onFocusOrAuth = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refreshTargets();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("focus", onFocusOrAuth);
      window.addEventListener("mimin_auth_changed", onFocusOrAuth);
    }
    return () => {
      active = false;
      unsub();
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onFocusOrAuth);
        window.removeEventListener("mimin_auth_changed", onFocusOrAuth);
      }
    };
  }, [isOpen]);

  const quotaMonthKey = useMemo(
    () => extractMonthKey(ngayBatDau) || getCurrentMonthKey(),
    [ngayBatDau]
  );
  const quotaMonthLabel = useMemo(() => formatMonthShort(quotaMonthKey), [quotaMonthKey]);
  const partnerQuotaByCode = useMemo(
    () =>
      computeAllPartnerMonthlyStats({
        dsLenhCat,
        partners: mergedDoiTacList,
        targets: sanLuongTargets,
        monthKey: quotaMonthKey,
      }).byPartnerCode,
    [dsLenhCat, mergedDoiTacList, sanLuongTargets, quotaMonthKey]
  );
  const [sdtLienHe, setSdtLienHe] = useState("");
  const [hanHoanThanh, setHanHoanThanh] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().split("T")[0];
  });
  const [nguoiPhuTrachCat, setNguoiPhuTrachCat] = useState(editing?.phuTrachCat || "");
  const [dienThoaiNguoiCac, setDienThoaiNguoiCac] = useState("");

  // Custom Product Dropdown State
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Sơ đồ áo/quần (PLT) - dùng để tự tính định mức kg/SP
  const [daiSoDoAo, setDaiSoDoAo] = useState("");
  const [soDoAo, setSoDoAo] = useState("");
  const [hinhAnhSoDoAo, setHinhAnhSoDoAo] = useState("");
  const [daiSoDoQuan, setDaiSoDoQuan] = useState("");
  const [soDoQuan, setSoDoQuan] = useState("");
  const [hinhAnhSoDoQuan, setHinhAnhSoDoQuan] = useState("");
  const fileAoRef = useRef<HTMLInputElement>(null);
  const fileQuanRef = useRef<HTMLInputElement>(null);
  const imageAoRef = useRef<HTMLInputElement>(null);
  const imageQuanRef = useRef<HTMLInputElement>(null);

  // Sơ đồ cắt
  const [soDoChinh, setSoDoChinh] = useState("");
  const [pdfSoDoChinh, setPdfSoDoChinh] = useState("");
  const [khoSoDoChinh, setKhoSoDoChinh] = useState("");
  const [daiSoDoChinh, setDaiSoDoChinh] = useState("");
  const [soDoPhoi, setSoDoPhoi] = useState("");
  const [soDoPhoiAo, setSoDoPhoiAo] = useState("");
  const [soDoPhoiQuan, setSoDoPhoiQuan] = useState("");
  const [loaiSoDoPhoi, setLoaiSoDoPhoi] = useState<"ao" | "quan" | "ca-hai" | "">("");
  const [pdfSoDoPhoi, setPdfSoDoPhoi] = useState("");
  const [khoSoDoPhoi, setKhoSoDoPhoi] = useState("");
  const [daiSoDoPhoi, setDaiSoDoPhoi] = useState("");
  const [ghiChuSoDoChinh, setGhiChuSoDoChinh] = useState("");
  const [ghiChuSoDoPhoi, setGhiChuSoDoPhoi] = useState("");
  const [daCoSoDo, setDaCoSoDo] = useState(false);
  const fileChinhRef = useRef<HTMLInputElement>(null);
  const filePdfChinhRef = useRef<HTMLInputElement>(null);
  const filePhoiRef = useRef<HTMLInputElement>(null);
  const filePdfPhoiRef = useRef<HTMLInputElement>(null);

  // Tài liệu In/Thêu (mẫu)
  const [hinhMauInTheu, setHinhMauInTheu] = useState("");
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [fileGocInTheu, setFileGocInTheu] = useState("");
  const [ghiChuInTheu, setGhiChuInTheu] = useState("");
  const [loaiInTheu, setLoaiInTheu] = useState<"ao" | "quan" | "bo">("bo");
    const [congDoanInTheu, setCongDoanInTheu] = useState<InTheuOption | "">("");
  const fileInTheuAnhRef = useRef<HTMLInputElement>(null);
  const fileInTheuFileRef = useRef<HTMLInputElement>(null);

  const handleUploadSoDo = async (e: React.ChangeEvent<HTMLInputElement>, type: "chinh" | "phoi" | "pdf-chinh" | "pdf-phoi" | "ao" | "quan" | "anh-ao" | "anh-quan" | "in-theu-anh" | "in-theu-file") => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSoDoFile(file, type);
  };

  const processSoDoFile = async (file: File | undefined, type: "chinh" | "phoi" | "pdf-chinh" | "pdf-phoi" | "ao" | "quan" | "anh-ao" | "anh-quan" | "in-theu-anh" | "in-theu-file") => {
    if (!file) return;

    // Ảnh mẫu In/Thêu & ảnh sơ đồ: KHÔNG giới hạn dung lượng 2MB — upload thẳng lên Storage
    if (type === "in-theu-anh" || type === "anh-ao" || type === "anh-quan") {
      const toastId = toast.loading(`Đang tải ảnh ${file.name}...`);
      try {
        const folder = type === "in-theu-anh" ? "in-theu-mau" : "so-do-anh";
        const uploadedUrl = await uploadProductFile(file, folder);
        const fileData = JSON.stringify({ name: file.name, type: file.type, url: uploadedUrl });
        if (type === "anh-ao") setHinhAnhSoDoAo(fileData);
        else if (type === "anh-quan") setHinhAnhSoDoQuan(fileData);
        else if (type === "in-theu-anh") setHinhMauInTheu(fileData);
        toast.success(`Đã tải lên ${file.name}`, { id: toastId });
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : `Không tải được ảnh ${file.name}`, { id: toastId });
      }
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("File quá lớn, vui lòng chọn file < 2MB (demo giới hạn localStorage)");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const fileData = JSON.stringify({ name: file.name, type: file.type, url: dataUrl });

      if (type === "chinh") {
        setSoDoChinh(fileData);
        setDaCoSoDo(true);
      } else if (type === "phoi") {
        if (loaiSoDoPhoi === "quan" || loaiSoDoPhoi === "ca-hai") setSoDoPhoiQuan(fileData);
        else setSoDoPhoiAo(fileData);
        setDaCoSoDo(true);
      } else if (type === "pdf-chinh") {
        setPdfSoDoChinh(fileData);
      } else if (type === "pdf-phoi") {
        setPdfSoDoPhoi(fileData);
      } else if (type === "ao") {
        setSoDoAo(fileData);
      } else if (type === "quan") {
        setSoDoQuan(fileData);
      } else if (type === "in-theu-file") {
        setFileGocInTheu(fileData);
      }
      toast.success("Đã tải lên " + file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadSoDo = (e: React.MouseEvent, fileDataStr: string) => {
    e.stopPropagation();
    try {
      let url = "";
      let name = "tai-lieu";
      const trimmed = (fileDataStr || "").trim();
      if (trimmed.startsWith("/") || trimmed.startsWith("http") || trimmed.startsWith("data:")) {
        url = trimmed;
        name = trimmed.startsWith("data:") ? "hinh-anh-mau.png" : (trimmed.split("/").pop() || "tai-lieu");
      } else {
        const fileData = JSON.parse(fileDataStr);
        url = fileData.url;
        name = fileData.name || "tai-lieu";
      }
      if (!url) return;
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error(err);
      // Fallback for old mock data
      toast.error("Không thể tải file");
    }
  };

  const handleSelectInTheu = (value: InTheuOption | "") => {
    autoAppliedStageTemplateRef.current = false;
    userEditedPhanCongRef.current = true;
    setCongDoanInTheu(value);
    setPhanCong(prev => {
      const next = [...prev];
      const index = next.findIndex(stage => isInTheuStage(stage.tenCongDoan));
      if (!value) return next.filter(stage => !isInTheuStage(stage.tenCongDoan));
      const isBoScope = Boolean(loaiSP?.toLowerCase().includes("bo")) || (next.some(isMayAoStageEntry) && next.some(isMayQuanStageEntry));
      const suffix = isBoScope ? (loaiInTheu === "ao" ? " Áo" : loaiInTheu === "quan" ? " Quần" : "") : "";
      const targetId = isBoScope ? (loaiInTheu === "ao" ? "in_theu_ao" : loaiInTheu === "quan" ? "in_theu_quan" : "in_theu") : "in_theu";
      const existing = index >= 0 ? next[index] : {
        id: targetId,
        loaiNguoi: "xuong_ngoai",
        nguoiMa: "",
        nguoiTen: "",
        donGia: 0,
        soLuong: 0,
        thanhTien: 0,
        daThanhToan: 0,
        conLai: 0,
        trangThaiTT: "chua_tra",
      } as PhanCongGiaCong[number];
      const updated = { ...existing, id: targetId, tenCongDoan: `${value}${suffix}` };
      if (index >= 0) next[index] = updated;
      else next.push(updated);
      return next;
    });
    if (!value) {
      setHinhMauInTheu("");
      setFileGocInTheu("");
      setGhiChuInTheu("");
    }
  };

  const handlePreviewPDF = (e: React.MouseEvent, fileDataStr: string) => {
    e.stopPropagation();
    try {
      const fileData = JSON.parse(fileDataStr);
      if (!fileData.url) return;
      
      const arr = fileData.url.split(',');
      const match = arr[0].match(/:(.*?);/);
      const mime = match ? match[1] : 'application/pdf';
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while(n--){
          u8arr[n] = bstr.charCodeAt(n);
      }
      const blob = new Blob([u8arr], {type: mime});
      const blobUrl = URL.createObjectURL(blob);
      
      window.open(blobUrl, '_blank');
    } catch (err) {
      console.error(err);
      toast.error("Không thể xem trước file PDF");
    }
  };

  const handlePreviewImage = (e: React.MouseEvent, imageDataStr: string) => {
    e.stopPropagation();
    if (!imageDataStr) return;
    const trimmed = imageDataStr.trim();
    if (trimmed.startsWith("/") || trimmed.startsWith("http") || trimmed.startsWith("data:")) {
      setPreviewImage({ url: trimmed, name: "Ảnh" });
      return;
    }
    try {
      const imageData = JSON.parse(imageDataStr);
      if (!imageData.url) return;
      setPreviewImage({ url: imageData.url, name: imageData.name || "Ảnh" });
    } catch {
      setPreviewImage({ url: trimmed, name: "Ảnh" });
    }
  };
  
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false);
      }
    };
    if (showProductDropdown) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showProductDropdown]);

  const filteredProducts = dsSanPham.filter(sp => 
    sp.id.toLowerCase().includes(productSearch.toLowerCase()) || 
    sp.tenSP.toLowerCase().includes(productSearch.toLowerCase())
  );
  
  const [phuTrachCat, setPhuTrachCat] = useState("");
  const [phuTrachSX, setPhuTrachSX] = useState("");
  const [phuTrachSoDo, setPhuTrachSoDo] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [ghiChuKyThuat, setGhiChuKyThuat] = useState("");
  const [trangThai, setTrangThai] = useState<TrangThaiLenhCat>("Nhap");
  const [phienBanDinhMuc, setPhienBanDinhMuc] = useState(1);

  // ============ Size Ratio & Màu sắc ============
  const [soMau, setSoMau] = useState(4);
  const [dsMau, setDsMau] = useState<MauVai[]>(Array.from({ length: 4 }).map(() => ({ 
    ten: "", maSKU: "", maVai: "", dinhMuc: 0.25, slDuKien: 0, ghiChu: "", img: "", phanBoSize: []
  })));

  // 3 bang size: co 3XL (5 size) + bo 3XL (4 size M-2XL) + bo M (4 size L-3XL)
  const [customPresets, setCustomPresets] = useState<SizeRatioPreset[]>(() => {
    return typeof window !== "undefined" ? loadCustomSizeRatioPresets() : [];
  });
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [openAddSizeRatioModal, setOpenAddSizeRatioModal] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      loadSharedSizeRatioPresets().then((items) => {
        if (!active) return;
        setCustomPresets((prev) => {
          const combined = [...items];
          prev.forEach(p => {
            if (!combined.some(c => c.id === p.id)) combined.push(p);
          });
          return combined;
        });
      });
    };
    load();
    window.addEventListener("size-ratio-changed", load);
    return () => { 
      active = false; 
      window.removeEventListener("size-ratio-changed", load);
    };
  }, []);

  const allRatioPresets = useMemo(() => [
    ...SIZE_RATIO_5SIZE,
    ...SIZE_RATIO_4SIZE,
    ...SIZE_RATIO_4SIZE_L3XL,
    ...customPresets,
  ], [customPresets]);

  const [tiLeSize, setTiLeSize] = useState("1:2:2:1");

  const currentPreset = useMemo(() => {
    if (selectedPresetId) {
      const found = allRatioPresets.find((p) => p.id === selectedPresetId);
      if (found) return found;
    }
    // Đối chiếu theo sizes thực tế trong dsMau nếu có (ví dụ L-3XL vs M-2XL)
    const existingSizes = dsMau?.[0]?.phanBoSize?.map(p => p.size).filter(Boolean) || [];
    if (existingSizes.length > 0) {
      const matchedBySize = allRatioPresets.find(p => 
        (p.id === tiLeSize || p.label === tiLeSize || p.value === tiLeSize) &&
        p.sizes && p.sizes.length === existingSizes.length &&
        p.sizes.every((sz, i) => sz.toUpperCase() === existingSizes[i].toUpperCase())
      );
      if (matchedBySize) return matchedBySize;
    }
    return (
      allRatioPresets.find((p) => p.id === tiLeSize || p.label === tiLeSize) ||
      allRatioPresets.find((p) => p.value === tiLeSize) ||
      null
    );
  }, [selectedPresetId, allRatioPresets, tiLeSize, dsMau]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = allRatioPresets.find((p) => p.id === presetId);
    if (found) {
      setTiLeSize(found.value);
      // Cập nhật ngay lập tức dsMau với sizes và ratios của preset được chọn
      setDsMau((prev) => {
        return prev.map((mau) => {
          const totalRatio = found.ratios.reduce((a, b) => a + b, 0);
          const baseQty = (totalRatio > 0 && mau.slDuKien && mau.slDuKien > 0) 
            ? Math.floor(mau.slDuKien / totalRatio) 
            : 0;
          const newPhanBo = found.ratios.map((r, i) => ({
            size: found.sizes[i] || `Size ${i + 1}`,
            sl: baseQty * r,
          }));
          return isBoProduct(loaiSP)
            ? { ...mau, phanBoSize: newPhanBo, phanBoSizeQuan: newPhanBo.map(s => ({ ...s })) }
            : { ...mau, phanBoSize: newPhanBo };
        });
      });
    }
  };

  const getCanhBaoTonKho = (mau: MauVai, maVai: string): string | null => {
    if (!maVai || !mau.slDuKien) return null;
    const vai = khoVaiReals.find((item) => item.maVT === maVai);
    if (!vai) return null;

    const dinhMucCungLoai =
      (mau.maVai === maVai ? mau.dinhMuc || 0 : 0)
      + (mau.maVaiQuan === maVai ? mau.dinhMucQuan || 0 : 0);
    const kgCan = mau.slDuKien * dinhMucCungLoai;
    const tonKho = vai.tonKho || 0;
    if (kgCan <= tonKho) return null;

    return `Tồn kho không đủ cho số lượng cắt màu ${mau.ten || "này"}. Vải ${vai.maMoi || vai.maVT} còn ${formatTonKhoVai(tonKho)} kg, cần ${formatTonKhoVai(kgCan)} kg, thiếu ${formatTonKhoVai(kgCan - tonKho)} kg.`;
  };

  const handleChonVai = (idx: number, maVai: string, phan: "ao" | "quan") => {
    const slotKey = `${idx}-${phan}`;
    manualSelectedFabricRef.current[slotKey] = true;
    setColorDetectSuggestionBySlot((prev) => {
      if (!prev[slotKey]) return prev;
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    if (!maVai) {
      setDsMau((prev) => prev.map((mau, mauIdx) => mauIdx === idx
        ? { ...mau, ...(phan === "quan" ? { maVaiQuan: "", donGiaVaiQuan: 0 } : { maVai: "", donGiaVai: 0 }) }
        : mau));
      return;
    }
    if (isKhoVaiLoading) {
      toast.error("Kho vải đang đồng bộ số lượng tồn. Vui lòng chọn lại sau ít giây.");
      return;
    }

    const vai = khoVaiReals.find((item) => item.maVT === maVai);
    if (!vai) {
      toast.error("Không tìm thấy mã vải trong dữ liệu tồn kho mới nhất. Vui lòng tải lại trang.");
      return;
    }

    const mauHienTai = dsMau[idx];
    const donGiaKho = vai.donGia || 0;
    const mauMoi: MauVai = applySelectedFabricToMau(mauHienTai, vai, phan);

    const dinhMuc = phan === "quan" ? mauHienTai.dinhMucQuan || 0 : mauHienTai.dinhMuc || 0;
    if (mauHienTai.slDuKien > 0 && dinhMuc > 0) {
      const canhBao = getCanhBaoTonKho(mauMoi, maVai);
      if (canhBao) {
        toast.error(canhBao);
        return;
      }
    }
    setDsMau((prev) => prev.map((mau, mauIdx) => mauIdx === idx ? mauMoi : mau));
    if (donGiaKho > 0) {
      toast.success(
        `✅ Đã lấy đơn giá vải ${phan === "quan" ? "quần" : "áo"}: ${donGiaKho.toLocaleString('vi-VN')} đ/kg (giá thực tế trong Kho Vải Thành Phẩm)`
      );
    } else {
      toast.warning(
        `⚠️ Vải ${vai.tenVT || vai.maVT} chưa có giá trong Kho Vải Thành Phẩm. Vào Kho Vải Thành Phẩm để cập nhật giá.`
      );
    }
  };
  const [canhBaoTonKho, setCanhBaoTonKho] = useState<string[]>([]);

  // ============ AI Mockup state (MiniMax image-01) - tách riêng component ============
  const [aiMockupIdx, setAiMockupIdx] = useState<number | null>(null);

  // Tự chia size theo màu
  useEffect(() => {
    setDsMau(prev => {
      let changed = false;
      const next = prev.map(mau => {
        if (!mau.slDuKien || mau.slDuKien <= 0) return mau;
        
        let ratioParts = [1, 2, 2, 1];
        let sizes = (mau.phanBoSize && mau.phanBoSize.length > 0)
          ? mau.phanBoSize.map(p => p.size).filter(Boolean)
          : ["S", "M", "L", "XL"];
        
        const preset = currentPreset || (
          sizes.length > 0
            ? allRatioPresets.find(p => 
                p.value === tiLeSize && 
                p.sizes && p.sizes.length === sizes.length && 
                p.sizes.every((s, i) => s.toUpperCase() === sizes[i].toUpperCase())
              )
            : null
        ) || allRatioPresets.find(p => p.value === tiLeSize);

        if (preset) {
          ratioParts = preset.ratios;
          sizes = preset.sizes;
        } else if (tiLeSize === "0:1:2:2:1") {
          ratioParts = [1, 2, 2, 1];
          sizes = ["M", "L", "XL", "2XL"];
        } else if (tiLeSize === "1:2:2:2:1") {
          ratioParts = [1, 2, 2, 2, 1];
          sizes = ["S", "M", "L", "XL", "2XL"];
        } else {
          const parts = tiLeSize.split(":").map(Number).filter(n => Number.isFinite(n) && n >= 0);
          if (parts.length > 0) {
            ratioParts = parts;
            if (sizes.length !== parts.length) {
              if (parts.length === 5) sizes = ["M", "L", "XL", "2XL", "3XL"];
              else if (parts.length === 4) sizes = ["L", "XL", "2XL", "3XL"];
              else sizes = parts.map((_, i) => `S${i+1}`);
            }
          }
        }

        const totalRatio = ratioParts.reduce((a, b) => a + b, 0);
        const baseQty = totalRatio > 0 ? Math.floor(mau.slDuKien / totalRatio) : 0;

        // Chia đúng theo tỉ lệ cho MỌI size (không dồn phần lẻ vào size cuối làm phá tỉ lệ).
        // Nếu slDuKien không phải bội số của tổng tỉ lệ, phần lẻ hiển thị cảnh báo + gợi ý
        // số gần nhất (xem soLuongGoiY bên dưới) thay vì tự ý phá tỉ lệ.
        const newPhanBo = ratioParts.map((r, i) => ({ size: sizes[i] || `Size ${i+1}`, sl: baseQty * r }));

        // Kiểm tra xem phanBoSize có thay đổi không (CẢ size và số lượng)
        const isSame = mau.phanBoSize && 
          mau.phanBoSize.length === newPhanBo.length && 
          mau.phanBoSize.every((p, idx) => p.sl === newPhanBo[idx].sl && p.size === newPhanBo[idx].size);
        const isBoOrder = isBoProduct(loaiSP);
        const quanSum = (mau.phanBoSizeQuan || []).reduce((s, x) => s + (Number(x?.sl) || 0), 0);
        const keepCustomCutQuan = Boolean(mau.slThucTe && mau.slThucTe > 0 && quanSum === mau.slThucTe);
        const isQuanSame = !isBoOrder || keepCustomCutQuan || (
          mau.phanBoSizeQuan &&
          mau.phanBoSizeQuan.length === newPhanBo.length &&
          mau.phanBoSizeQuan.every((p, idx) => p.sl === newPhanBo[idx].sl && p.size === newPhanBo[idx].size)
        );
        if (!isSame || !isQuanSame) changed = true;

        return {
          ...mau,
          phanBoSize: newPhanBo,
          ...(isBoOrder && !keepCustomCutQuan ? { phanBoSizeQuan: newPhanBo.map(s => ({ ...s })) } : {}),
        };
      });
      
      return changed ? next : prev;
    });
  }, [tiLeSize, currentPreset, allRatioPresets, dsMau, loaiSP]);

  // ============ Định mức áo/quần tự tính từ sơ đồ (PLT) ============
  // Công thức (a Sang chốt): Định mức (kg/SP) = Chiều dài sơ đồ (cm) ÷ 190 (cm/kg) ÷ Tổng SP trong 1 sơ đồ
  // Tổng SP trong 1 sơ đồ = tổng các phần của tỉ lệ size (VD 1:2:2:1 -> 6 SP/sơ đồ)
  const soSpTrongSoDo = useMemo(() => {
    const preset = currentPreset || allRatioPresets.find(p => p.value === tiLeSize);
    if (preset) return preset.ratios.reduce((a, b) => a + b, 0);
    const parts = tiLeSize.split(":").map(Number).filter((n) => Number.isFinite(n) && n >= 0);
    return parts.length > 0 ? parts.reduce((a, b) => a + b, 0) : 0;
  }, [currentPreset, allRatioPresets, tiLeSize]);
  const soSizeThucTe = useMemo(
    () => dsMau.reduce((max, mau) => Math.max(max, mau.phanBoSize?.length || 0), 0),
    [dsMau],
  );
  const soSPToiThieuMoiMau = Math.max(soSpTrongSoDo, soSizeThucTe);
  const tongSLToiThieu = Math.max(dsMau.length, soMau) * soSPToiThieuMoiMau;

  // Dữ liệu cũ có thể lưu tổng SL nhỏ hơn số màu × số size. Khi mở form sửa lệnh cũ,
  // chỉ hiệu chỉnh state để người dùng kiểm tra; chưa ghi DB cho tới khi bấm lưu.
  // Không can thiệp khi tạo lệnh cắt mới để người dùng tự do nhập số lượng mong muốn.
  useEffect(() => {
    if (!editing) return;
    if (hasAdjustedOldDataRef.current) return;
    if (!soSPToiThieuMoiMau || typeof tongSL !== "number" || tongSL >= tongSLToiThieu) return;
    hasAdjustedOldDataRef.current = true;
    setDsMau((prev) => prev.map((mau) => ({
      ...mau,
      slDuKien: Math.max(mau.slDuKien || 0, soSPToiThieuMoiMau),
    })));
    setTongSL(tongSLToiThieu);
  }, [editing, soSPToiThieuMoiMau, tongSL, tongSLToiThieu]);

  const dinhMucAoTuDong = useMemo(() => {
    const dai = parseFloat(daiSoDoAo);
    if (!dai || !soSpTrongSoDo) return 0;
    return dai / 190 / soSpTrongSoDo;
  }, [daiSoDoAo, soSpTrongSoDo]);

  const dinhMucQuanTuDong = useMemo(() => {
    const dai = parseFloat(daiSoDoQuan);
    if (!dai || !soSpTrongSoDo) return 0;
    return dai / 190 / soSpTrongSoDo;
  }, [daiSoDoQuan, soSpTrongSoDo]);

  // Định mức áo lấy từ Sơ đồ ÁP DỤNG CHO TẤT CẢ MÀU trong lệnh — khi đã nhập chiều dài
  // sơ đồ áo, mọi màu áo dùng chung 1 định mức duy nhất (không cho phép lệch nhau giữa
  // các màu). Input định mức từng màu bị khoá (readOnly) ở phần UI khi có giá trị này.
  useEffect(() => {
    if (!dinhMucAoTuDong) return;
    const rounded = Math.round(dinhMucAoTuDong * 10000) / 10000;
    setDsMau(prev => {
      let changed = false;
      const next = prev.map(mau => {
        if (mau.dinhMuc === rounded) return mau;
        changed = true;
        return { ...mau, dinhMuc: rounded };
      });
      return changed ? next : prev;
    });
  }, [dinhMucAoTuDong]);

  // Định mức quần lấy từ Sơ đồ (Bộ) ÁP DỤNG CHO TẤT CẢ MÀU QUẦN — cùng nguyên tắc như áo.
  useEffect(() => {
    if (!dinhMucQuanTuDong) return;
    const rounded = Math.round(dinhMucQuanTuDong * 10000) / 10000;
    setDsMau(prev => {
      let changed = false;
      const next = prev.map(mau => {
        if (mau.dinhMucQuan === rounded) return mau;
        changed = true;
        return { ...mau, dinhMucQuan: rounded };
      });
      return changed ? next : prev;
    });
  }, [dinhMucQuanTuDong]);

  // Adjust soMau length
  // Removed redundant useEffect for soMau to prevent stale closure bugs on mount

  // Section 3 - Phụ liệu
  const [dsPhuLieu, setDsPhuLieu] = useState<LenhCatPhuLieu[]>([]);

  // Đồng bộ ngầm ảnh thật từ Kho phụ liệu cho các mã nguyên liệu đang xuất hiện trong Lệnh cắt
  useEffect(() => {
    if (!isOpen || !supabase || dsPhuLieu.length === 0) return;

    const missingSkus: string[] = [];
    const seen = new Set<string>();
    for (const p of dsPhuLieu) {
      const rawSku = (p.maPL || "").trim();
      const upperSku = rawSku.toUpperCase();
      if (!rawSku || upperSku.startsWith("PL-MOI-") || seen.has(upperSku)) continue;
      seen.add(upperSku);

      if (hydratedPhuLieuImages[upperSku] || fetchedPhuLieuImageSkusRef.current.has(upperSku)) {
        continue;
      }
      const matched = khoPhuLieuReals.find((k) => k.maVT.trim().toUpperCase() === upperSku);
      const hasEmbedded =
        Boolean(matched?.hinhAnh && !matched.hinhAnh.includes("swatch_")) ||
        Boolean(parseAccessoryNote(matched?.ghiChu).imageUrl);
      if (!hasEmbedded) {
        missingSkus.push(rawSku);
        fetchedPhuLieuImageSkusRef.current.add(upperSku);
      }
    }

    if (missingSkus.length === 0) return;
    let active = true;
    const client = supabase;

    // Fetch độc lập từng mã SKU (không phân biệt hoa/thường) để 1 dòng base64 lớn không làm lỗi cả lô
    void Promise.allSettled(
      missingSkus.map(async (rawSku) => {
        const { data, error } = await client
          .from("kho")
          .select("sku, ghi_chu")
          .ilike("sku", rawSku)
          .limit(1);
        if (error || !Array.isArray(data) || data.length === 0) return null;
        const row = data[0] as { sku?: string | null; ghi_chu?: string | null };
        const skuKey = (row.sku || rawSku).trim().toUpperCase();
        const img = parseAccessoryNote(row.ghi_chu).imageUrl;
        return skuKey && img ? { skuKey, img } : null;
      })
    ).then((results) => {
      if (!active) return;
      const updates: Record<string, string> = {};
      for (const res of results) {
        if (res.status === "fulfilled" && res.value) {
          updates[res.value.skuKey] = res.value.img;
          cacheResolvedAccessoryImage(res.value.skuKey, res.value.img);
        }
      }
      if (Object.keys(updates).length > 0) {
        setHydratedPhuLieuImages((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      active = false;
    };
  }, [isOpen, dsPhuLieu, khoPhuLieuReals, hydratedPhuLieuImages]);

  const themVatTuTheoMau = (mauIdx: number, apDungCho: "ao" | "quan") => {
    const vatTuMacDinh = khoPhuLieuReals[0];
    if (!vatTuMacDinh) {
      toast.error("Kho phụ liệu chưa có vật tư để chọn");
      return;
    }
    const soLuongMau = dsMau[mauIdx]?.slDuKien || 0;
    setDsPhuLieu((prev) => [...prev, {
      maPL: vatTuMacDinh.maVT,
      tenPL: vatTuMacDinh.tenVT,
      soLuong: soLuongMau,
      donGia: vatTuMacDinh.donGia || 1000,
      dvt: vatTuMacDinh.dvt || "cái",
      apDungCho,
      mauIdx,
    }]);
  };

  // Bo cổ tự động chọn theo màu (chỉ Áo trụ/Bộ trụ) — xác định tên màu bo cổ dựa vào
  // lựa chọn của từng màu: theo màu áo chính, màu phối áo, màu quần chính (Bộ),
  // màu phối quần (Bộ) hoặc Bo cổ sọc nhận diện từ ảnh áo.
  const resolveMauBoCo = (mau: MauVai): string => {
    switch (mau.boCoTheoMau) {
      case "ao": {
        // Lấy đúng tên màu theo MÃ VẢI đã chọn trong Kho (không dùng tên tự gõ ở ô
        // "Ảnh màu áo" vì tên đó chỉ là nhãn hiển thị, có thể không khớp mã vải thật).
        const v = khoVaiReals.find(x => x.maVT === mau.maVai);
        return v?.mauSac || v?.mauChuan || v?.tenChuan || v?.tenVT || mau.ten || "";
      }
      case "phoiAo": return (mau.mauPhoi && mau.mauPhoi[0]) || "";
      case "quan": {
        const v = khoVaiReals.find(x => x.maVT === mau.maVaiQuan);
        return v?.mauSac || v?.mauChuan || v?.tenChuan || v?.tenVT || "";
      }
      case "phoiQuan": return (mau.mauPhoiQuan && mau.mauPhoiQuan[0]) || (mau.mauPhoi && mau.mauPhoi[0]) || "";
      case "boSoc": return mau.boCoSoc?.coSoc ? formatBoCoSocOrderLabel(mau.boCoSoc) : "";
      default: return "";
    }
  };

  const isAoTruType = loaiSP === "AoTru" || loaiSP === "BoTru";

  // Đồng bộ 1 dòng vật tư Bo cổ thật từ Kho phụ liệu cho mỗi màu có chọn boCoTheoMau —
  // ưu tiên ghép đúng mã BO-*/BO-SOC-*/PL-* đang có trong Kho để không rơi vào "(ngoài kho)".
  // Số lượng luôn khớp slDuKien của đúng màu đó — không cần nhập tay.
  useEffect(() => {
    if (!isAoTruType) return;
    const ptKey = mapLoaiSPToProductTypeKey(loaiSP);
    if (bomState.initialized && ptKey) {
      const scoped = bomState.items.filter((b) => b.loaiSP === ptKey);
      if (scoped.length > 0 && !scoped.some((b) => b.targetType === "group_bo")) {
        return;
      }
    }
    const boKhoVariants = khoPhuLieuReals.filter(isBoInventoryItem);
    setDsPhuLieu(prev => {
      let changed = false;
      const next = [...prev];
      dsMau.forEach((mau, idx) => {
        const maPLAuto = `BOCO-AUTO-${idx}`;
        const existingAutoIdx = next.findIndex(p => p.maPL === maPLAuto);
        const existingRealBoIdx = next.findIndex(
          (p) => p.mauIdx === idx && p.maPL !== maPLAuto && isBoInventoryItem({ maVT: p.maPL, tenVT: p.tenPL, loai: "Bo cổ" })
        );
        const isStripedMode = mau.boCoTheoMau === "boSoc";
        const tenMau = mau.boCoTheoMau ? resolveMauBoCo(mau) : "";
        if (!tenMau) {
          if (existingAutoIdx !== -1) { next.splice(existingAutoIdx, 1); changed = true; }
          return;
        }
        const soLuongMoi = mau.slDuKien || 0;
        const fabricSku =
          mau.boCoTheoMau === "ao" ? (mau.maVai || "") :
          mau.boCoTheoMau === "quan" ? (mau.maVaiQuan || "") : "";
        const matchedKhoBo = isStripedMode
          ? matchStripedBoInKho(boKhoVariants, mau.boCoSoc)
          : matchColorVariantInKho(boKhoVariants, tenMau, fabricSku);

        if (existingRealBoIdx !== -1) {
          if (existingAutoIdx !== -1) { next.splice(existingAutoIdx, 1); changed = true; }
          const curr = next[existingRealBoIdx];
          const currInKho = khoPhuLieuReals.some(k => k.maVT === curr.maPL);
          if (matchedKhoBo && (!currInKho || curr.maPL !== matchedKhoBo.maVT)) {
            next[existingRealBoIdx] = {
              ...curr,
              maPL: matchedKhoBo.maVT,
              tenPL: matchedKhoBo.tenVT,
              donGia: Number(matchedKhoBo.donGia) || curr.donGia || 6000,
              dvt: matchedKhoBo.dvt || curr.dvt || "bộ",
              soLuong: soLuongMoi,
            };
            changed = true;
          } else if (curr.soLuong !== soLuongMoi) {
            next[existingRealBoIdx] = { ...curr, soLuong: soLuongMoi };
            changed = true;
          }
          return;
        }

        if (matchedKhoBo) {
          if (existingAutoIdx !== -1) {
            next[existingAutoIdx] = {
              ...next[existingAutoIdx],
              maPL: matchedKhoBo.maVT,
              tenPL: matchedKhoBo.tenVT,
              soLuong: soLuongMoi,
              donGia: Number(matchedKhoBo.donGia) || next[existingAutoIdx].donGia || 6000,
              dvt: matchedKhoBo.dvt || "bộ",
              apDungCho: "ao",
              mauIdx: idx,
            };
            changed = true;
          } else {
            next.push({
              maPL: matchedKhoBo.maVT,
              tenPL: matchedKhoBo.tenVT,
              soLuong: soLuongMoi,
              donGia: Number(matchedKhoBo.donGia) || 6000,
              dvt: matchedKhoBo.dvt || "bộ",
              apDungCho: "ao",
              mauIdx: idx,
            });
            changed = true;
          }
          return;
        }

        const tenPLMoi = isStripedMode ? tenMau : `Bo cổ - ${tenMau}`;
        if (existingAutoIdx === -1) {
          const boCoKho = khoPhuLieuReals.find(v => /bo\s*c[oổ]/i.test(v.tenVT || ""));
          next.push({
            maPL: maPLAuto, tenPL: tenPLMoi, soLuong: soLuongMoi,
            donGia: boCoKho?.donGia || 6000, dvt: boCoKho?.dvt || "bộ",
            apDungCho: "ao", mauIdx: idx,
          });
          changed = true;
        } else if (next[existingAutoIdx].tenPL !== tenPLMoi || next[existingAutoIdx].soLuong !== soLuongMoi) {
          next[existingAutoIdx] = { ...next[existingAutoIdx], tenPL: tenPLMoi, soLuong: soLuongMoi };
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [dsMau, isAoTruType, khoPhuLieuReals, khoVaiReals]);

  const effectiveOrderQty = useMemo(() => {
    const byColors = dsMau.reduce((s, m) => s + (Number(m.slDuKien) || 0), 0);
    return Number(tongSL) || byColors || 0;
  }, [tongSL, dsMau]);
  const prevLoaiSPForPressingRef = useRef<string | null>(null);
  const prevThuongHieuRef = useRef<ThuongHieuLenhCat | "" | null>(null);
  const prevEffectiveQtyForPressingRef = useRef<number>(effectiveOrderQty);
  const userEditedPhuLieuRef = useRef<boolean>(false);
  const [showPhuLieuSection, setShowPhuLieuSection] = useState<boolean>(true);
  const [collapsedPhuLieuGroups, setCollapsedPhuLieuGroups] = useState<
    Record<"ao" | "quan" | "chung", boolean>
  >({ ao: false, quan: false, chung: false });
  // Section 4 - Phân công
  const [mauCongDoan, setMauCongDoan] = useState<string>("");
  const [phanCong, setPhanCong] = useState<PhanCongGiaCong>([]);
  const userEditedPhanCongRef = useRef<boolean>(false);
  const userEditedOutsourceManuallyRef = useRef<boolean>(false);
  const autoAppliedStageTemplateRef = useRef<boolean>(false);
  const prevLoaiSPForStageTemplateRef = useRef<LoaiSP | null>(null);
  const syncInTheuFromStages = (stages: PhanCongGiaCong) => {
    const nextInTheu = (Array.isArray(stages) ? stages : []).find((stage) => isInTheuStageEntry(stage));
    if (nextInTheu) {
      setCongDoanInTheu(
        (IN_THEU_OPTIONS.find((option) =>
          nextInTheu.tenCongDoan?.toLowerCase().includes(option.toLowerCase())
        ) || "In") as InTheuOption
      );
      setLoaiInTheu(getInTheuTarget(nextInTheu));
    } else {
      setCongDoanInTheu("");
    }
  };
  const visiblePhanCong = useMemo(() => {
    const filtered = getVisibleStages(phanCong, loaiSP, congDoanInTheu);
    if (editId || userEditedPhanCongRef.current) return filtered;
    return applyAutoGiaCong(filtered, maSP, tenSP, loaiSP);
  }, [phanCong, loaiSP, congDoanInTheu, maSP, tenSP, editId]);
  const hasInTheuStage = Boolean(congDoanInTheu) && visiblePhanCong.some((stage) => isInTheuStageEntry(stage));
  const activeSoDoPhoi = (loaiSoDoPhoi === "quan" || loaiSoDoPhoi === "ca-hai") ? soDoPhoiQuan : (soDoPhoiAo || soDoPhoiQuan);
  
  const [showTaoMauCD, setShowTaoMauCD] = useState(false);
  const [newMauCD, setNewMauCD] = useState<{ id: string, ten: string, giaCong: any[] }>({ id: "", ten: "", giaCong: [] });
  const [customStepName, setCustomStepName] = useState("");

  const [showTaoMauChiPhi, setShowTaoMauChiPhi] = useState(false);
  const [newMauChiPhi, setNewMauChiPhi] = useState<{ id: string, ten: string, chiPhi: Record<string, number> }>({ id: "", ten: "", chiPhi: { "Cắt": 1600, "In/Thêu": 1500 } });
  const [customChiPhiName, setCustomChiPhiName] = useState("");
  
  // Chi Phí Cố Định
  const [mauChiPhi, setMauChiPhi] = useState<string>("");
  const [chiPhiCoDinh, setChiPhiCoDinh] = useState<ChiPhiCoDinh>({});
  const userEditedChiPhiRef = useRef<boolean>(false);

  const [draftLoaded, setDraftLoaded] = useState(false);

  useEffect(() => {
    if (!editId && !draftLoaded) {
      if (!initialSP) {
        try {
          const saved = localStorage.getItem("lenhCatDraft");
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed.loaiLenh) setLoaiLenh(parsed.loaiLenh);
            if (parsed.khachHang) setKhachHang(parsed.khachHang);
            if (parsed.loaiSP) setLoaiSP(parsed.loaiSP);
            if (parsed.thuongHieu) setThuongHieu(parsed.thuongHieu);
            if (parsed.maSP) setMaSP(parsed.maSP);
            if (parsed.tenSP) setTenSP(parsed.tenSP);
            if (parsed.tongSL) setTongSL(parsed.tongSL);
            if (parsed.tongSLThucTe) setTongSLThucTe(parsed.tongSLThucTe);
            const rawDraftBD = parsed.ngayBatDau || parsed.ngayTao;
            if (rawDraftBD) setNgayBatDau(formatDateForInput(rawDraftBD));
            if (parsed.sdtLienHe) setSdtLienHe(parsed.sdtLienHe);
            if (parsed.hanHoanThanh) setHanHoanThanh(formatDateForInput(parsed.hanHoanThanh));
            if (parsed.phuTrachCat) setPhuTrachCat(parsed.phuTrachCat);
            if (parsed.phuTrachSX) setPhuTrachSX(parsed.phuTrachSX);
            if (parsed.phuTrachSoDo) setPhuTrachSoDo(parsed.phuTrachSoDo);
            if (parsed.ghiChu) setGhiChu(parsed.ghiChu);
            if (parsed.ghiChuKyThuat) setGhiChuKyThuat(parsed.ghiChuKyThuat);
            if (parsed.tiLeSize) setTiLeSize(parsed.tiLeSize);
            if (parsed.selectedPresetId) setSelectedPresetId(parsed.selectedPresetId);
            if (parsed.soMau) setSoMau(parsed.soMau);
            if (parsed.dsMau && parsed.dsMau.length > 0) setDsMau(parsed.dsMau);
            if (parsed.dsPhuLieu && parsed.dsPhuLieu.length > 0) {
              userEditedPhuLieuRef.current = true;
              setDsPhuLieu(parsed.dsPhuLieu);
            }
            if (parsed.mauCongDoan) setMauCongDoan(parsed.mauCongDoan);
            if (parsed.phanCong && parsed.phanCong.length > 0) setPhanCong(parsed.phanCong);
            if (parsed.mauCongDoan || (parsed.phanCong && parsed.phanCong.length > 0)) {
              userEditedPhanCongRef.current = true;
            }
            if (parsed.mauChiPhi) setMauChiPhi(parsed.mauChiPhi);
            if (parsed.chiPhiCoDinh && Object.keys(parsed.chiPhiCoDinh).length > 0) {
              setChiPhiCoDinh(parsed.chiPhiCoDinh);
              userEditedChiPhiRef.current = true;
            } else if (parsed.mauChiPhi) {
              userEditedChiPhiRef.current = true;
            }
            if (parsed.soDoChinh) setSoDoChinh(parsed.soDoChinh);
            if (parsed.pdfSoDoChinh) setPdfSoDoChinh(parsed.pdfSoDoChinh);
            if (parsed.khoSoDoChinh) setKhoSoDoChinh(parsed.khoSoDoChinh);
            if (parsed.daiSoDoChinh) setDaiSoDoChinh(parsed.daiSoDoChinh);
            if (parsed.soDoPhoi) setSoDoPhoi(parsed.soDoPhoi);
            const phoiFiles = splitPhoiFiles(parsed.soDoPhoi);
            setSoDoPhoiAo(phoiFiles.ao);
            setSoDoPhoiQuan(phoiFiles.quan);
            if (parsed.loaiSoDoPhoi) {
              setLoaiSoDoPhoi(parsed.loaiSoDoPhoi);
            } else if (phoiFiles.ao && phoiFiles.quan) {
              setLoaiSoDoPhoi("ca-hai");
            } else if (phoiFiles.quan) {
              setLoaiSoDoPhoi("quan");
            } else if (phoiFiles.ao) {
              setLoaiSoDoPhoi("ao");
            } else if (parsed.soDoChinh || parsed.pdfSoDoPhoi) {
              setLoaiSoDoPhoi("ca-hai");
            }
            if (parsed.pdfSoDoPhoi) setPdfSoDoPhoi(parsed.pdfSoDoPhoi);
            if (parsed.khoSoDoPhoi) setKhoSoDoPhoi(parsed.khoSoDoPhoi);
            if (parsed.daiSoDoPhoi) setDaiSoDoPhoi(parsed.daiSoDoPhoi);
            if (parsed.ghiChuSoDoChinh) setGhiChuSoDoChinh(parsed.ghiChuSoDoChinh);
            if (parsed.ghiChuSoDoPhoi) setGhiChuSoDoPhoi(parsed.ghiChuSoDoPhoi);
            if (parsed.daCoSoDo) setDaCoSoDo(parsed.daCoSoDo);
            if (parsed.daiSoDoAo) setDaiSoDoAo(parsed.daiSoDoAo);
            const diagramAo = splitDiagramFiles(parsed.soDoAo);
            setSoDoAo(diagramAo.file);
            setHinhAnhSoDoAo(diagramAo.image);
            if (parsed.daiSoDoQuan) setDaiSoDoQuan(parsed.daiSoDoQuan);
            const diagramQuan = splitDiagramFiles(parsed.soDoQuan);
            setSoDoQuan(diagramQuan.file);
            setHinhAnhSoDoQuan(diagramQuan.image);
            if (parsed.hinhMauInTheu) setHinhMauInTheu(parsed.hinhMauInTheu);
            if (parsed.fileGocInTheu) setFileGocInTheu(parsed.fileGocInTheu);
            if (parsed.ghiChuInTheu) setGhiChuInTheu(parsed.ghiChuInTheu);
            
            if (parsed.phanCong) {
              const inTheuItem = getInTheuStage(parsed.phanCong);
              if (inTheuItem) {
                setCongDoanInTheu((IN_THEU_OPTIONS.find(option => inTheuItem.tenCongDoan?.toLowerCase().includes(option.toLowerCase())) || "In") as InTheuOption);
                setLoaiInTheu(getInTheuTarget(inTheuItem));
              }
            }
          }
        } catch (e) {
          console.error("Lỗi tải nháp", e);
        }
      }
      setDraftLoaded(true);
    }
  }, [editId, draftLoaded, initialSP]);

  useEffect(() => {
    if (!editId && draftLoaded) {
      localStorage.setItem("lenhCatDraft", JSON.stringify({
        loaiLenh, khachHang, loaiSP, thuongHieu, maSP, tenSP, tongSL, tongSLThucTe,
        ngayBatDau: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        ngayTao: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        sdtLienHe, hanHoanThanh: formatDateForInput(hanHoanThanh), phuTrachCat, phuTrachSX, phuTrachSoDo, ghiChu, ghiChuKyThuat,
        tiLeSize, selectedPresetId, soMau, dsMau, dsPhuLieu, mauCongDoan, phanCong, mauChiPhi, chiPhiCoDinh,
        loaiSoDoPhoi,
        daiSoDoAo, soDoAo: JSON.stringify({ file: soDoAo, image: hinhAnhSoDoAo }), daiSoDoQuan, soDoQuan: JSON.stringify({ file: soDoQuan, image: hinhAnhSoDoQuan }),
        soDoChinh, pdfSoDoChinh, khoSoDoChinh, daiSoDoChinh,
        soDoPhoi: JSON.stringify({ ao: soDoPhoiAo, quan: soDoPhoiQuan }), pdfSoDoPhoi, khoSoDoPhoi, daiSoDoPhoi, ghiChuSoDoChinh, ghiChuSoDoPhoi, daCoSoDo,
        hinhMauInTheu, fileGocInTheu, ghiChuInTheu,
      }));
    }
  }, [loaiLenh, khachHang, loaiSP, thuongHieu, maSP, tenSP, tongSL, tongSLThucTe, ngayBatDau, sdtLienHe, hanHoanThanh, phuTrachCat, phuTrachSX, phuTrachSoDo, ghiChu, ghiChuKyThuat, tiLeSize, selectedPresetId, soMau, dsMau, dsPhuLieu, mauCongDoan, phanCong, mauChiPhi, chiPhiCoDinh, loaiSoDoPhoi, daiSoDoAo, soDoAo, hinhAnhSoDoAo, daiSoDoQuan, soDoQuan, hinhAnhSoDoQuan, soDoChinh, pdfSoDoChinh, khoSoDoChinh, daiSoDoChinh, soDoPhoiAo, soDoPhoiQuan, pdfSoDoPhoi, khoSoDoPhoi, daiSoDoPhoi, ghiChuSoDoChinh, ghiChuSoDoPhoi, daCoSoDo, hinhMauInTheu, fileGocInTheu, ghiChuInTheu, editId, draftLoaded]);

  useEffect(() => {
    if (!isOpen) {
      prevLoaiSPForPressingRef.current = null;
      prevThuongHieuRef.current = null;
      prevEffectiveQtyForPressingRef.current = 0;
      userEditedPhuLieuRef.current = false;
      userEditedChiPhiRef.current = false;
      userEditedPhanCongRef.current = false;
      userEditedOutsourceManuallyRef.current = false;
      autoAppliedStageTemplateRef.current = false;
      prevLoaiSPForStageTemplateRef.current = null;
      setShowPhuLieuSection(true);
      setCollapsedPhuLieuGroups({ ao: false, quan: false, chung: false });
      return;
    }
    if (!editId) {
      prevLoaiSPForPressingRef.current = null;
      prevThuongHieuRef.current = null;
      prevEffectiveQtyForPressingRef.current = effectiveOrderQty;
    }
  }, [editId, editing?.id, isOpen]);

  // Đồng bộ chính xác Vật tư nguyên phụ liệu theo Bảng vật tư 4 mẫu SP (Kho phụ liệu):
  // - Khi tạo mới (Áo tròn / Áo trụ / Bộ tròn / Bộ trụ) hoặc đổi Phân loại SP: lấy đúng danh sách
  //   của Bảng vật tư 4 mẫu SP — tuyệt đối không tự ý thêm/bớt tên hay đổi sang nguyên liệu khác.
  // - Khi thay đổi số lượng hoặc phối màu: cập nhật số lượng đúng theo định mức `soLuong1SP` (vd Dây kéo x2, Nút x2).
  useEffect(() => {
    if (!isOpen) return;
    if (!editId && (!draftLoaded || !bomState.loaded)) return;
    if (editId) {
      if (!editing || loadedEditId.current !== editing.id) return;
      if (prevLoaiSPForPressingRef.current === null && loaiSP !== editing.loaiSP) return;
    }

    const isSameRowList = (a: LenhCatPhuLieu[], b: LenhCatPhuLieu[]) =>
      a.length === b.length &&
      a.every(
        (item, idx) =>
          item.maPL === b[idx]?.maPL &&
          item.tenPL === b[idx]?.tenPL &&
          item.dvt === b[idx]?.dvt &&
          item.soLuong === b[idx]?.soLuong &&
          item.apDungCho === b[idx]?.apDungCho &&
          item.donGia === b[idx]?.donGia &&
          item.mauIdx === b[idx]?.mauIdx
      );

    const isInitialSync = prevLoaiSPForPressingRef.current === null;
    const isLoaiSPChanged =
      prevLoaiSPForPressingRef.current !== null && prevLoaiSPForPressingRef.current !== loaiSP;
    const isThuongHieuChanged =
      prevThuongHieuRef.current !== null && prevThuongHieuRef.current !== thuongHieu;

    if (isInitialSync || isLoaiSPChanged) {
      prevLoaiSPForPressingRef.current = loaiSP;
      prevThuongHieuRef.current = thuongHieu;
      prevEffectiveQtyForPressingRef.current = effectiveOrderQty;

      if (isLoaiSPChanged) {
        userEditedPhuLieuRef.current = false;
      }

      const shouldAutoLoadBom =
        isLoaiSPChanged || (!editId && !userEditedPhuLieuRef.current);

      setDsPhuLieu((prev) => {
        const next = shouldAutoLoadBom
          ? resolveStrictBomLenhCatPhuLieu({
              loaiSP,
              tongSL: effectiveOrderQty,
              dsMau,
              khoVaiList: khoVaiReals,
              khoPhuLieuList: khoPhuLieuReals,
              bomItems: bomState.items,
              hasBomConfig: bomState.initialized,
              fallbackCatalog: KHO_VAT_TU as KhoAccessoryItem[],
              thuongHieu: (thuongHieu || undefined) as BrandKey | undefined,
            })
          : (() => {
              const synced = syncStrictBomQuantitiesAndColors({
                currentRows: reconcileDsPhuLieuWithKho(prev, khoPhuLieuReals, dsMau, {
                  loaiSP,
                  bomItems: bomState.items,
                }),
                loaiSP,
                prevTongSL: effectiveOrderQty,
                nextTongSL: effectiveOrderQty,
                dsMau,
                khoVaiList: khoVaiReals,
                khoPhuLieuList: khoPhuLieuReals,
                bomItems: bomState.items,
                hasBomConfig: bomState.initialized,
                syncColorGroups: false,
              });
              return (isThuongHieuChanged || (!editId && thuongHieu))
                ? applyBrandPackagingToPhuLieu(synced, thuongHieu as BrandKey, khoPhuLieuReals)
                : synced;
            })();
        return isSameRowList(next as LenhCatPhuLieu[], prev) ? prev : (next as LenhCatPhuLieu[]);
      });
      return;
    }

    if (isThuongHieuChanged) {
      prevThuongHieuRef.current = thuongHieu;
    }

    const prevQty = prevEffectiveQtyForPressingRef.current;
    if (prevQty !== effectiveOrderQty) {
      prevEffectiveQtyForPressingRef.current = effectiveOrderQty;
    }

    setDsPhuLieu((prev) => {
      const reconciled = reconcileDsPhuLieuWithKho(prev, khoPhuLieuReals, dsMau, {
        loaiSP,
        bomItems: bomState.items,
      });
      const synced = syncStrictBomQuantitiesAndColors({
        currentRows: reconciled,
        loaiSP,
        prevTongSL: prevQty,
        nextTongSL: effectiveOrderQty,
        dsMau,
        khoVaiList: khoVaiReals,
        khoPhuLieuList: khoPhuLieuReals,
        bomItems: bomState.items,
        hasBomConfig: bomState.initialized,
        syncColorGroups: !editId && !userEditedPhuLieuRef.current,
      });
      const shouldApplyBrand =
        Boolean(thuongHieu) && (isThuongHieuChanged || (!editId && !userEditedPhuLieuRef.current));
      const next = shouldApplyBrand
        ? applyBrandPackagingToPhuLieu(synced, thuongHieu as BrandKey, khoPhuLieuReals)
        : synced;
      return isSameRowList(next as LenhCatPhuLieu[], prev) ? prev : (next as LenhCatPhuLieu[]);
    });
  }, [
    isOpen,
    editId,
    editing,
    draftLoaded,
    bomState.loaded,
    bomState.initialized,
    bomState.items,
    loaiSP,
    thuongHieu,
    effectiveOrderQty,
    dsMau,
    khoVaiReals,
    khoPhuLieuReals,
  ]);

  // Tự động chọn đúng Mẫu Công Đoạn & Gia Công Sản Xuất (xưởng, đơn giá) theo Phân loại SP
  // (vd: Áo Trụ / Áo Polo -> mẫu "Áo trụ" đã thiết lập sẵn trong dsMauCongDoan).
  // Không ghi đè lệnh đã tạo/đang làm (trangThai !== "Nhap") hoặc chỉnh tay của user.
  useEffect(() => {
    const decision = evaluateStageTemplateSync({
      isOpen,
      isEditing: Boolean(editId),
      draftLoaded,
      editLoaded: Boolean(editing && loadedEditId.current === editing.id),
      editingLoaiSP: editing?.loaiSP,
      currentLoaiSP: loaiSP,
      prevTrackedLoaiSP: prevLoaiSPForStageTemplateRef.current,
      trangThai: editing?.trangThai,
      isAutoAppliedSynced: autoAppliedStageTemplateRef.current,
      currentMauCongDoan: mauCongDoan,
      currentPhanCongLength: Array.isArray(phanCong) ? phanCong.length : 0,
      userEditedPhanCong: userEditedPhanCongRef.current,
    });

    if (decision.waitingForHydration) {
      return;
    }

    prevLoaiSPForStageTemplateRef.current = decision.nextTrackedLoaiSP as LoaiSP | null;
    if (!decision.shouldApply) {
      return;
    }

    const resolved = resolveMauCongDoanForLoaiSP(dsMauCongDoan, loaiSP);
    if (!resolved) {
      if (decision.isLoaiSPChanged) {
        autoAppliedStageTemplateRef.current = false;
      }
      return;
    }

    userEditedPhanCongRef.current = false;
    userEditedOutsourceManuallyRef.current = false;
    autoAppliedStageTemplateRef.current = true;

    const isSameTemplate = mauCongDoan === resolved.id;
    const isSameStages =
      Array.isArray(phanCong) &&
      phanCong.length === resolved.giaCong.length &&
      JSON.stringify(phanCong) === JSON.stringify(resolved.giaCong);

    if (!isSameTemplate) {
      setMauCongDoan(resolved.id);
    }
    if (!isSameStages) {
      setPhanCong(resolved.giaCong as any);
      syncInTheuFromStages(resolved.giaCong as any);
    }
  }, [
    isOpen,
    editId,
    editing,
    draftLoaded,
    loaiSP,
    dsMauCongDoan,
    mauCongDoan,
    phanCong,
  ]);

  // Tự động phân công xưởng theo mã M01..M15 khi tạo mới (không ghi đè lệnh đang sửa hoặc đã chỉnh tay)
  useEffect(() => {
    if (!maSP && !tenSP) return;
    if (userEditedPhanCongRef.current || (editId && loadedEditId.current === editing?.id)) return;
    setPhanCong(prev => {
      if (!prev || prev.length === 0) return prev;
      const updated = applyAutoGiaCong(prev, maSP, tenSP, loaiSP);
      const changed = updated.some((u, idx) => u.nguoiMa !== prev[idx]?.nguoiMa || u.donGia !== prev[idx]?.donGia);
      return changed ? updated : prev;
    });
  }, [maSP, tenSP, loaiSP, editId, editing?.id]);

  // Mặc định chọn Mẫu Chi Phí Cố Định / Chi Phí Vận Hành khi tạo lệnh cắt mới (hoặc bản nháp chưa có khoản chi phí).
  // Không ghi đè lệnh đã lưu dữ liệu chi phí hoặc khi người dùng chủ động chỉnh tay.
  useEffect(() => {
    if (!isOpen) return;
    if (!editId && !draftLoaded) return;
    if (editId && (!editing || loadedEditId.current !== editing.id)) return;

    const effectiveSavedId = mauChiPhi || (editId ? editing?.mauChiPhi : undefined);
    if (
      !shouldAutoApplyDefaultChiPhi({
        isOpen,
        isEditing: Boolean(editId),
        trangThai: editing?.trangThai,
        currentChiPhi: chiPhiCoDinh,
        savedMauChiPhiId: effectiveSavedId,
        userEdited: userEditedChiPhiRef.current,
      })
    ) {
      return;
    }

    const defaultMau = pickDefaultMauChiPhi(dsMauChiPhi);
    if (defaultMau) {
      setMauChiPhi(defaultMau.id);
      setChiPhiCoDinh(cloneChiPhiMap(defaultMau.chiPhi));
      return;
    }

    if (!lenhCatLoading && dsMauChiPhi.length === 0) {
      setChiPhiCoDinh(cloneChiPhiMap(DEFAULT_CHI_PHI_CO_DINH_FALLBACK));
    }
  }, [
    isOpen,
    editId,
    editing,
    draftLoaded,
    dsMauChiPhi,
    lenhCatLoading,
    chiPhiCoDinh,
    mauChiPhi,
  ]);

  const buildKhoVaiStockMap = (list: KhoVai[]) => {
    const map: Record<string, { tonKho: number; tenVT?: string; donGia?: number }> = {};
    for (const item of list) {
      if (item?.maVT) {
        map[item.maVT] = {
          tonKho: Number(item.tonKho) || 0,
          tenVT: item.tenVT || item.maVT,
          donGia: Number(item.donGia) || 0,
        };
      }
    }
    return map;
  };

  // Cảnh báo tồn kho (gộp cả vải Áo + vải Quần nếu là Hàng Bộ, cộng dồn theo mã vải và trừ phần đã xuất của lệnh)
  useEffect(() => {
    const khoDaTruCu = (editing?.bangCOGS as BangCOGS | undefined)?.khoDaTru || {};
    const { alerts } = tinhCanhBaoThieuVaiTheoMaVai({
      dsMau,
      isBo,
      stockBySku: buildKhoVaiStockMap(khoVaiReals),
      khoDaTruCu,
    });

    dsPhuLieu.forEach((p) => {
      if (p.maPL && p.soLuong) {
        const v = khoPhuLieuReals.find(x => x.maVT === p.maPL);
        if (!v) return;
        if (isEpKeoTruRow(p) && (Number(v.tonKho) || 0) <= 0) return;
        const tonKhoThuc = Number(v.tonKho) || 0;
        if (p.soLuong > tonKhoThuc) {
          alerts.push(`Thiếu phụ liệu ${p.tenPL}: Cần ${p.soLuong}, chỉ còn ${tonKhoThuc}`);
        }
      }
    });

    setCanhBaoTonKho(alerts);
  }, [dsMau, dsPhuLieu, khoVaiReals, khoPhuLieuReals, isBo, editing]);

  const [uploadingColor, setUploadingColor] = useState<{ idx: number; phan: "ao" | "quan" } | null>(null);
  const [analyzingColorSlot, setAnalyzingColorSlot] = useState<{ idx: number; phan: "ao" | "quan" } | null>(null);
  const [activePasteSlot, setActivePasteSlot] = useState<{ idx: number; phan: "ao" | "quan" } | null>(null);
  const activePasteSlotRef = useRef<{ idx: number; phan: "ao" | "quan" } | null>(null);
  const manualSelectedFabricRef = useRef<Record<string, boolean>>({});
  const manualBoSocEditedRef = useRef<Record<number, boolean>>({});
  const colorAnalyzeSeqRef = useRef<Record<string, number>>({});
  const dsMauRef = useRef(dsMau);
  dsMauRef.current = dsMau;
  const khoVaiRealsRef = useRef(khoVaiReals);
  khoVaiRealsRef.current = khoVaiReals;
  const [colorDetectSuggestionBySlot, setColorDetectSuggestionBySlot] = useState<
    Record<
      string,
      {
        vai: KhoVai;
        trimColors: string[];
        collarSpec?: DetectedCollarStripeResult;
        methodLabel: string;
        applied: boolean;
        labelVi?: string;
      }
    >
  >({});

  const updateActivePasteSlot = useCallback((slot: { idx: number; phan: "ao" | "quan" } | null) => {
    activePasteSlotRef.current = slot;
    setActivePasteSlot(slot);
  }, []);

  useEffect(() => {
    manualSelectedFabricRef.current = {};
    manualBoSocEditedRef.current = {};
    colorAnalyzeSeqRef.current = {};
    setColorDetectSuggestionBySlot({});
    updateActivePasteSlot(null);
  }, [isOpen, editId, updateActivePasteSlot]);

  const applyDetectedVaiToSlot = useCallback(
    (
      idx: number,
      phan: "ao" | "quan",
      vai: KhoVai,
      trimColors: string[],
      methodLabel: string,
      opts?: {
        allowOverwriteExisting?: boolean;
        labelVi?: string;
        collarSpec?: DetectedCollarStripeResult;
        allowCollarStripeUpdate?: boolean;
      }
    ) => {
      const slotKey = `${idx}-${phan}`;
      const mauHienTai = dsMauRef.current[idx];
      if (!mauHienTai) return;

      const allowedColorNames = khoVaiColorOptions.map((c) => c.ten);
      const outcome = applyDetectedFabricToMauSafe({
        mauHienTai,
        vai,
        phan,
        suggestedTrimColors: trimColors,
        allowedColorNames,
        allowOverwriteExisting: opts?.allowOverwriteExisting ?? true,
        detectedCollarSpec: opts?.collarSpec,
        allowCollarStripeUpdate: opts?.allowCollarStripeUpdate,
      });

      if (!outcome.applied) {
        setColorDetectSuggestionBySlot((prev) => ({
          ...prev,
          [slotKey]: {
            vai,
            trimColors,
            collarSpec: opts?.collarSpec,
            methodLabel,
            applied: false,
            labelVi: opts?.labelVi,
          },
        }));
        return;
      }

      const dinhMuc = phan === "quan" ? mauHienTai.dinhMucQuan || 0 : mauHienTai.dinhMuc || 0;
      if (outcome.reason !== "collar_stripe_updated" && mauHienTai.slDuKien > 0 && dinhMuc > 0) {
        const canhBao = getCanhBaoTonKho(outcome.nextMau, vai.maVT);
        if (canhBao) {
          setColorDetectSuggestionBySlot((prev) => ({
            ...prev,
            [slotKey]: {
              vai,
              trimColors,
              collarSpec: opts?.collarSpec,
              methodLabel,
              applied: false,
              labelVi: opts?.labelVi,
            },
          }));
          toast.warning(canhBao);
          return;
        }
      }

      setDsMau((prev) => prev.map((m, i) => (i === idx ? outcome.nextMau : m)));
      setColorDetectSuggestionBySlot((prev) => ({
        ...prev,
        [slotKey]: {
          vai,
          trimColors,
          collarSpec: opts?.collarSpec,
          methodLabel,
          applied: true,
          labelVi: opts?.labelVi,
        },
      }));

      const socTxt =
        outcome.collarStripeUpdated && outcome.nextMau.boCoSoc?.coSoc
          ? ` · Bo cổ: ${outcome.nextMau.boCoSoc.soSoc} (Nền ${outcome.nextMau.boCoSoc.mauNen} · Sọc ${outcome.nextMau.boCoSoc.mauSoc})`
          : "";
      if (outcome.reason === "collar_stripe_updated") {
        toast.success(`✨ ${methodLabel} nhận diện sọc bo cổ${socTxt}`);
        return;
      }
      const tenMauVai = resolveFabricColorForSku(vai);
      const giaTxt = vai.donGia > 0 ? `${vai.donGia.toLocaleString("vi-VN")} đ/kg` : "chưa có đơn giá";
      const phoiTxt =
        outcome.addedTrimColors.length > 0
          ? ` · Phối: ${outcome.addedTrimColors.join(", ")}`
          : "";
      toast.success(
        `✨ ${methodLabel} nhận diện ${phan === "quan" ? "quần" : "áo"}: ${vai.maVT} (${tenMauVai} · ${giaTxt})${phoiTxt}${socTxt}`
      );
    },
    [khoVaiColorOptions]
  );

  const runAutoColorDetectForSlot = useCallback(
    async (
      idx: number,
      phan: "ao" | "quan",
      imageSource: string,
      opts?: { fileName?: string; forceOverwrite?: boolean }
    ) => {
      const currentKho = khoVaiRealsRef.current.length > 0 ? khoVaiRealsRef.current : getAllInventory();
      if (currentKho.length === 0 || !imageSource) return;

      const slotKey = `${idx}-${phan}`;
      const seq = (colorAnalyzeSeqRef.current[slotKey] || 0) + 1;
      colorAnalyzeSeqRef.current[slotKey] = seq;
      setAnalyzingColorSlot({ idx, phan });

      try {
        const readableUrl = await urlToReadableDataUrl(imageSource);
        if (colorAnalyzeSeqRef.current[slotKey] !== seq) return;

        const isSet = Boolean(loaiSP?.toLowerCase().includes("bo"));
        const sb = supabase;
        const result = await detectGarmentKhoVaiColor(readableUrl, currentKho, {
          part: phan,
          isSetPhoto: isSet,
          fileName: opts?.fileName,
          invokeEdge: sb
            ? async (body) => {
                const { data, error } = await sb.functions.invoke<EdgeAnalysisPayload>(
                  "analyze-garment-photo",
                  { body }
                );
                if (error) return null;
                return data ?? null;
              }
            : undefined,
        });

        if (colorAnalyzeSeqRef.current[slotKey] !== seq) return;

        const allowCollarStripeUpdate =
          isAoTruType && phan === "ao" && !manualBoSocEditedRef.current[idx];
        const methodLabel =
          result.method === "openai-vision" || result.method === "gemini-vision"
            ? "AI Kho Vải"
            : "Nhận diện Kho Vải";

        if (!result.matchedVai) {
          if (allowCollarStripeUpdate && result.collarSpec?.coSoc && result.collarSpec.mauSoc) {
            const spec = result.collarSpec;
            setDsMau((prev) =>
              prev.map((m, i) => {
                if (i !== idx) return m;
                const nextSpec: BoCoSocSpec = {
                  coSoc: true,
                  kieuBo: spec.kieuBo === "Bo cổ + Bo tay sọc" ? "Bo cổ + Bo tay sọc" : "Bo cổ sọc",
                  mauNen: (spec.mauNen || m.ten || "").trim(),
                  soSoc: spec.soSoc || "1 sọc",
                  mauSoc: spec.mauSoc.trim(),
                  mauNenHex: spec.mauNenHex,
                  mauSocHex: spec.mauSocHex,
                  tuDongNhanDien: true,
                };
                const nextPhoi =
                  (!m.mauPhoi || m.mauPhoi.length === 0) &&
                  nextSpec.mauSoc.toLowerCase() !== (m.ten || "").trim().toLowerCase()
                    ? [nextSpec.mauSoc]
                    : m.mauPhoi;
                return {
                  ...m,
                  boCoSoc: nextSpec,
                  boCoTheoMau: !m.boCoTheoMau || m.boCoTheoMau === "boSoc" ? "boSoc" : m.boCoTheoMau,
                  mauPhoi: nextPhoi,
                };
              })
            );
            toast.success(
              `✨ Nhận diện sọc bo cổ: ${spec.soSoc} (Nền ${spec.mauNen} · Sọc ${spec.mauSoc})`
            );
          } else if (opts?.forceOverwrite) {
            toast.info("Chưa tìm thấy mã vải thật sự khớp trong Kho Vải. Anh chọn tay giúp em nhé.");
          }
          return;
        }

        const mauHienTai = dsMauRef.current[idx];
        const existingMaVai = (phan === "quan" ? mauHienTai?.maVaiQuan : mauHienTai?.maVai) || "";
        const isLockedManualEdit =
          Boolean(manualSelectedFabricRef.current[slotKey]) ||
          (Boolean(editId) && Boolean(existingMaVai));
        const allowOverwrite = Boolean(opts?.forceOverwrite) || !isLockedManualEdit;

        applyDetectedVaiToSlot(
          idx,
          phan,
          result.matchedVai,
          result.trimColorLabels,
          methodLabel,
          {
            allowOverwriteExisting: allowOverwrite,
            labelVi: result.primaryCluster?.labelVi,
            collarSpec: result.collarSpec,
            allowCollarStripeUpdate,
          }
        );
      } catch (err) {
        if (opts?.forceOverwrite) {
          toast.error(err instanceof Error ? err.message : "Không nhận diện được màu ảnh");
        }
      } finally {
        setAnalyzingColorSlot((prev) =>
          prev?.idx === idx && prev?.phan === phan ? null : prev
        );
      }
    },
    [applyDetectedVaiToSlot, editId, isAoTruType, loaiSP]
  );

  // Tải ảnh mẫu cho 1 màu. Hàng Bộ có 2 ảnh riêng: ÁO (img) và QUẦN (imgQuan).
  const uploadColorImageFile = async (idx: number, phan: "ao" | "quan", file: File) => {
    // 1. Hiển thị ngay ảnh preview tạm thời (0ms delay) để người dùng thấy ảnh lập tức
    const localPreviewUrl = URL.createObjectURL(file);
    setDsMau(prev => {
      const next = [...prev];
      next[idx] = phan === "quan"
        ? { ...next[idx], imgQuan: localPreviewUrl }
        : { ...next[idx], img: localPreviewUrl };
      return next;
    });

    // 2. Chạy song song nhận diện màu từ ảnh gốc local (không phụ thuộc CORS storage)
    void fileToDataUrl(file)
      .then((dataUrl) => runAutoColorDetectForSlot(idx, phan, dataUrl, { fileName: file.name }))
      .catch(() => {
        /* ignore fallback */
      });

    // 3. Báo trạng thái upload
    setUploadingColor({ idx, phan });
    const toastId = toast.loading(`Đang tải ảnh ${phan === "quan" ? "quần" : "áo"} ${dsMau[idx]?.ten || ""}...`);

    try {
      const permanentUrl = await uploadProductFile(file, phan === "quan" ? "mau-quan" : "mau-ao");
      setDsMau(prev => {
        const next = [...prev];
        next[idx] = phan === "quan"
          ? { ...next[idx], imgQuan: permanentUrl }
          : { ...next[idx], img: permanentUrl };
        return next;
      });
      toast.success(`Đã tải xong ảnh ${phan === "quan" ? "quần" : "áo"}!`, { id: toastId });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không upload được ảnh", { id: toastId });
    } finally {
      setUploadingColor(null);
    }
  };

  const handlePasteColorFromClipboardButton = async (idx: number, phan: "ao" | "quan") => {
    const { file, error } = await readImageFileFromNavigatorClipboard();
    if (!file) {
      toast.info(error || "Clipboard chưa có hình ảnh để dán.");
      return;
    }
    await uploadColorImageFile(idx, phan, file);
  };

  const handleZoneClipboardPaste = (
    idx: number,
    phan: "ao" | "quan",
    e: React.ClipboardEvent
  ) => {
    const imageFile = readImageFileFromClipboardData(e.clipboardData);
    if (!imageFile) return;
    e.preventDefault();
    e.stopPropagation();
    void uploadColorImageFile(idx, phan, imageFile);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const targetSlot = activePasteSlotRef.current;
      if (!targetSlot) return;
      const imageFile = readImageFileFromClipboardData(e.clipboardData);
      if (!imageFile) return;
      e.preventDefault();
      e.stopPropagation();
      void uploadColorImageFile(targetSlot.idx, targetSlot.phan, imageFile);
    };
    window.addEventListener("paste", onWindowPaste);
    return () => window.removeEventListener("paste", onWindowPaste);
  });

  const handleColorImageUpload = (idx: number, phan: "ao" | "quan" = "ao") => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await uploadColorImageFile(idx, phan, file);
    };
    input.click();
  };

  // ============ AI Mockup handlers (MiniMax image-01) ============
  const openAiMockup = (idx: number) => {
    setAiMockupIdx(idx);
  };

  const applyAIMockup = (url: string) => {
    if (aiMockupIdx === null) return;
    setDsMau(prev => {
      const next = [...prev];
      next[aiMockupIdx] = { ...next[aiMockupIdx], img: url };
      return next;
    });
  };

  const buildAiPrompt = (idx: number): string => {
    const loaiText = loaiSP === "BoTru" ? "bộ trụ" : "áo polo";
    const colorText = dsMau[idx]?.ten || "";
    if (tenSP) {
      return `${tenSP} ${loaiText} màu ${colorText}, may mặc Việt Nam, chất liệu cotton, studio lighting, nền trắng`;
    }
    return `mockup sản phẩm may mặc ${loaiText} màu ${colorText}, studio lighting, nền trắng`;
  };


  // ============ Vật tư mặc định theo Bảng vật tư 4 mẫu SP (Kho Phụ Liệu + Supabase) ============
  const bomProductType = mapLoaiSPToProductTypeKey(loaiSP);
  const bomTypeLabel = bomProductType
    ? PRODUCT_TYPE_DEFS[bomProductType].shortLabel
    : (LOAI_SP_LABELS[loaiSP as keyof typeof LOAI_SP_LABELS] || loaiSP);

  const handleDienVatTuMacDinh = async () => {
    const label = bomProductType
      ? PRODUCT_TYPE_DEFS[bomProductType].label
      : (LOAI_SP_LABELS[loaiSP as keyof typeof LOAI_SP_LABELS] || loaiSP);

    if (
      dsPhuLieu.length > 0 &&
      !window.confirm(`Thay thế ${dsPhuLieu.length} vật tư hiện có bằng Bảng vật tư chuẩn (${label}) từ Kho phụ liệu?`)
    ) {
      return;
    }

    let currentBomItems = bomState.items;
    let currentInitialized = bomState.initialized;
    try {
      const res = await loadBomFromSupabase();
      currentBomItems = res.items;
      currentInitialized = res.initialized;
      setBomState({ items: res.items, initialized: res.initialized, loaded: true });
    } catch {}

    const rows = resolveStrictBomLenhCatPhuLieu({
      loaiSP,
      tongSL: effectiveOrderQty,
      dsMau,
      khoVaiList: khoVaiReals,
      khoPhuLieuList: khoPhuLieuReals,
      bomItems: currentBomItems,
      hasBomConfig: currentInitialized,
      fallbackCatalog: KHO_VAT_TU as KhoAccessoryItem[],
      thuongHieu: (thuongHieu || undefined) as BrandKey | undefined,
    });
    prevLoaiSPForPressingRef.current = loaiSP;
    prevThuongHieuRef.current = thuongHieu;
    prevEffectiveQtyForPressingRef.current = effectiveOrderQty;
    userEditedPhuLieuRef.current = false;

    setDsPhuLieu(rows);
    setShowPhuLieuSection(true);
    toast.success(`Đã điền ${rows.length} dòng vật tư ${label} chuẩn theo Bảng vật tư 4 mẫu SP!`);
  };

  // ============ Calculate Auto Values ============
  const {
    tongTienVai,
    tongTienPhuLieu,
    activePhuLieuCount,
    giaCong1SP,
    tongChiPhiCoDinh,
    effectiveSL: validTongSL_Colors,
    binhQuanVai,
    binhQuanPhuLieu,
    giaVonBinhQuan,
  } = calculateLenhCatCogsSummary({
    loaiSP,
    tongSL,
    dsMau,
    dsPhuLieu,
    visiblePhanCong,
    chiPhiCoDinh,
    khoVaiList: khoVaiReals,
  });

  const modalMaterialOverview = useMemo(() => {
    const breakdown = computeLenhCatFabricBreakdown({ loaiSP, dsMau });
    const draftOrder = {
      id: editId || "DRAFT",
      loaiLenh: loaiLenh || "HangNha",
      loaiSP,
      maSP,
      tenSP,
      thuongHieu: (thuongHieu || undefined) as ThuongHieuLenhCat | undefined,
      tongSL: Number(tongSL) || 0,
      hanHoanThanh: "",
      ngayTao: "",
      trangThai: "DaTao" as const,
      tiLeSize: "",
      dsMau,
      dsPhuLieu,
      phanCong: [],
      chiPhiCoDinh: {},
      phuTrachCat: "",
      phienBanDinhMuc: 1,
    } as LenhCat;
    const analysis = phanTichVatTuLenhCat(draftOrder, {
      khoVaiList: khoVaiReals,
      khoPhuLieuList: khoPhuLieuReals,
      nhaCungCapList: [],
    });
    const boShort = analysis.boItems.filter((x) => !x.matchedInKho || x.thieu > 0).length;
    const nvtShort = analysis.nvtItems.filter((x) => !x.matchedInKho || x.thieu > 0).length;
    return {
      ...breakdown,
      vaiItems: analysis.vaiItems,
      boCount: analysis.boItems.length,
      nvtCount: analysis.nvtItems.length,
      boShort,
      nvtShort,
    };
  }, [loaiSP, dsMau, editId, loaiLenh, maSP, tenSP, thuongHieu, tongSL, dsPhuLieu, khoVaiReals, khoPhuLieuReals]);

  // ============ IN PHIẾU LỆNH CẮT & KIỂM ĐẾM CHUẨN A4 ============
  const currentPrintData = useMemo(() => ({
    id: editing?.id || `LC-${new Date().getFullYear()}-0001`,
    maSP,
    tenSP,
    loaiSP,
    loaiLenh,
    khachHang,
    tongSL: Number(tongSL || 0),
    tongSLThucTe: tongSLThucTe !== "" ? Number(tongSLThucTe) : undefined,
    tiLeSize,
    hanHoanThanh: formatDateForInput(hanHoanThanh),
    ngayTao: formatDateForInput(ngayBatDau) || formatDateForInput(editing?.ngayTao) || new Date().toISOString().slice(0, 10),
    ngayBatDau: formatDateForInput(ngayBatDau) || formatDateForInput(editing?.ngayTao) || new Date().toISOString().slice(0, 10),
    phuTrachCat: (nguoiPhuTrachCat || editing?.phuTrachCat) === "XUONG_NHA"
      ? "Xưởng nhà"
      : (nhanVienOptions.find(n => n.ma === (nguoiPhuTrachCat || editing?.phuTrachCat))?.ten || nguoiPhuTrachCat || editing?.phuTrachCat),
    phuTrachSX: nhanVienOptions.find(n => n.ma === phuTrachSX)?.ten || phuTrachSX,
    ghiChuKyThuat,
    ghiChu,
    ghiChuInTheu,
    ghiChuSoDoChinh,
    ghiChuSoDoPhoi,
    hinhMauInTheu,
    fileGocInTheu,
    dsMau,
    dsPhuLieu,
    phanCong: visiblePhanCong || phanCong,
    daiSoDoChinh,
    khoSoDoChinh,
    daiSoDoPhoi,
    khoSoDoPhoi,
    hinhAnhDaiDien: (dsMau.find(m => m.img)?.img) || undefined,
  }), [
    editing, maSP, tenSP, loaiSP, loaiLenh, khachHang, tongSL, tongSLThucTe,
    tiLeSize, hanHoanThanh, ngayBatDau, nguoiPhuTrachCat, nhanVienOptions,
    phuTrachSX, ghiChuKyThuat, ghiChu, ghiChuInTheu, ghiChuSoDoChinh, ghiChuSoDoPhoi,
    hinhMauInTheu, fileGocInTheu, dsMau, dsPhuLieu, visiblePhanCong, phanCong,
    daiSoDoChinh, khoSoDoChinh, daiSoDoPhoi, khoSoDoPhoi
  ]);

  // Checklist bắt buộc trước khi "Hoàn tất lệnh" (NHÁP -> ĐÃ TẠO LỆNH).
  // Trả về danh sách các mục còn thiếu (rỗng = đủ điều kiện).
  const validateLenhCatDayDu = (): string[] => {
    const thieu: string[] = [];
    if (!maSP || !tenSP) thieu.push("Sản phẩm (Mã SP/Tên SP - chọn từ Danh mục sản phẩm)");
    if (!thuongHieu) thieu.push("Thương hiệu (bắt buộc chọn Man PJ hoặc Polomimin)");
    if (!dsMau || dsMau.length === 0 || dsMau.every(m => !m.ten && !m.maSKU)) thieu.push("Màu (chưa nhập màu nào)");
    if (!soSpTrongSoDo || soSpTrongSoDo <= 0) thieu.push("Tỉ lệ size");
    if (!daiSoDoAo || (isBo && !daiSoDoQuan)) thieu.push(`Sơ đồ ${!daiSoDoAo ? "áo" : "quần"} (chưa nhập chiều dài sơ đồ)`);
    if (dsMau.some(m => !m.dinhMuc || m.dinhMuc <= 0) || (isBo && dsMau.some(m => !m.dinhMucQuan || m.dinhMucQuan <= 0))) thieu.push("Định mức (còn màu chưa có định mức áo/quần)");
    if (dsMau.some(m => !m.maVai) || (isBo && dsMau.some(m => !m.maVaiQuan))) thieu.push("Vải (còn màu chưa chọn mã vải áo/quần)");
    const { alerts: fabricShortageAlerts } = tinhCanhBaoThieuVaiTheoMaVai({
      dsMau,
      isBo,
      stockBySku: buildKhoVaiStockMap(khoVaiReals),
      khoDaTruCu: (editing?.bangCOGS as BangCOGS | undefined)?.khoDaTru || {},
    });
    thieu.push(...fabricShortageAlerts);
    if (!dsPhuLieu || dsPhuLieu.length === 0) thieu.push("Vật tư/phụ liệu (chưa thêm khoản mục nào)");
    const tongSLMau = dsMau.reduce((s, m) => s + (m.slDuKien || 0), 0);
    if (soSpTrongSoDo > 0 && Number(tongSL) < tongSLToiThieu) {
      thieu.push(`Tổng SL dự kiến tối thiểu là ${tongSLToiThieu} SP (${dsMau.length} màu × ${soSpTrongSoDo} SP/màu theo tỷ lệ ${tiLeSize})`);
    }
    if (soSPToiThieuMoiMau > 0 && dsMau.some(m => (m.slDuKien || 0) < soSPToiThieuMoiMau)) {
      thieu.push(`Mỗi màu phải có tối thiểu ${soSPToiThieuMoiMau} SP cho ${soSizeThucTe || tiLeSize.split(":").length} size`);
    }
    if (soSpTrongSoDo > 0 && dsMau.some(m => (m.slDuKien || 0) % soSpTrongSoDo !== 0)) {
      thieu.push(`Số lượng từng màu phải là bội số của ${soSpTrongSoDo} để giữ đúng tỷ lệ ${tiLeSize}`);
    }
    if (!tongSL || dsMau.some(m => !m.slDuKien || m.slDuKien <= 0) || tongSLMau !== Number(tongSL)) thieu.push(`Số lượng (tổng SL từng màu = ${tongSLMau}, chưa khớp Tổng SL dự kiến = ${tongSL || 0})`);
    if (!phuTrachSX && !phuTrachCat) thieu.push("Người phụ trách sản xuất");
    return thieu;
  };

  const getCongDoanChuaPhanCong = (): string[] => visiblePhanCong
    .filter((congDoan) => !congDoan.nguoiMa?.trim())
    .map((congDoan) => congDoan.tenCongDoan);

  const getCongDoanChuaDonGia = (): string[] => visiblePhanCong
    .filter((congDoan) => !Number.isFinite(Number(congDoan.donGia)) || Number(congDoan.donGia) <= 0)
    .map((congDoan) => congDoan.tenCongDoan);

  const handleSave = async (status: TrangThaiLenhCat, skipForwardConfirm = false) => {
    if (savingRef.current) return;
    if (editId && detailLoadedForId !== editId) {
      toast.info("Đang tải đủ chi tiết lệnh từ máy chủ, vui lòng đợi trong giây lát...");
      return;
    }
    if (uploadingColor) {
      toast.info("Ảnh đang được tải lên, vui lòng đợi trong giây lát rồi bấm lưu...");
      return;
    }
    // Trước đây lệnh cắt đã "ChuyenTiep" (đã cắt/đã chuyển khâu) bị khóa cứng,
    // bấm nút lưu nào cũng báo "chỉ được phép xem" — không sửa/lưu lại được nữa dù
    // chỉ là sửa thông tin/bổ sung. Bỏ khóa này: vẫn cho sửa & lưu lại bình thường;
    // trạng thái hiện có được giữ nguyên khi bấm "Lưu nháp" (xem dòng ~1925 bên dưới),
    // không bị hạ ngược về "Nhap".
    // "Lưu nháp" chỉ cần có Mã SP/Tên SP để còn tìm lại được — không bắt buộc Tổng SL
    // như lúc "Hoàn tất lệnh"/"Chuyển khâu", vì mục đích của nháp là lưu tạm khi chưa
    // nhập xong để làm tiếp sau.
    if (!maSP || !tenSP) {
      toast.error("Vui lòng điền ít nhất Mã SP và Tên SP để lưu nháp!");
      return;
    }
    if (!thuongHieu && (!editing || editing.thuongHieu || status !== "Nhap")) {
      toast.error("Vui lòng chọn Thương hiệu (Man PJ hoặc Polomimin)!");
      return;
    }
    if (status !== "Nhap" && !tongSL) {
      toast.error("Vui lòng điền đầy đủ Mã SP, Tên SP và Tổng SL!");
      return;
    }

    if (status === "ChuyenTiep") {
      // Bảng công đoạn giờ để trắng tự chọn (không còn mặc định) — phải chặn chuyển
      // khâu nếu chưa chọn công đoạn nào, chứ không để lọt qua vì danh sách rỗng.
      if (visiblePhanCong.length === 0) {
        toast.error('Chưa thể chuyển khâu: chưa chọn mẫu công đoạn gia công nào ở mục "1. GIA CÔNG SẢN XUẤT".');
        return;
      }
      const congDoanChuaPhanCong = getCongDoanChuaPhanCong();
      const congDoanChuaDonGia = getCongDoanChuaDonGia();
      if (congDoanChuaPhanCong.length > 0 || congDoanChuaDonGia.length > 0) {
        const chiTietThieu = [
          congDoanChuaPhanCong.length > 0
            ? `Chưa gắn người phụ trách: ${congDoanChuaPhanCong.join(", ")}`
            : "",
          congDoanChuaDonGia.length > 0
            ? `Chưa có bảng giá công đoạn: ${congDoanChuaDonGia.join(", ")}`
            : "",
        ].filter(Boolean);
        toast.error(`Chưa thể chuyển khâu. Bạn có thể "Hoàn tất lệnh" hoặc "Lưu nháp" để bổ sung sau:\n• ${chiTietThieu.join("\n• ")}`);
        return;
      }
    }

    if (status === "DaTao" || status === "ChuyenTiep") {
      const thieu = validateLenhCatDayDu();
      if (thieu.length > 0) {
        toast.error(`Chưa đủ điều kiện hoàn tất lệnh, còn thiếu:\n• ${thieu.join("\n• ")}`);
        return;
      }
    }

    if (!skipForwardConfirm && shouldConfirmForwardToToCat(status, editing?.trangThai)) {
      setConfirmForwardOpen(true);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
    // Giữ lại dấu vết kg vải & phụ liệu đã trừ kho của lệnh (nếu có) — nếu không
    // truyền lại thì suaLenhCat sẽ ghi đè bangCOGS và làm mất, dẫn tới trừ đúp.
    const editingCogs = editing?.bangCOGS as BangCOGS | undefined;
    const khoDaTruCu = editingCogs?.khoDaTru || {};
    const phuLieuDaTruCu = editingCogs?.phuLieuDaTru;
    const cogsData: BangCOGS = {
      tongTienVai,
      tongTienPhuLieu,
      giaCong1SP,
      tongChiPhiCoDinh,
      giaVonBinhQuan,
      ...(Object.keys(khoDaTruCu).length > 0 ? { khoDaTru: khoDaTruCu } : {}),
      ...(phuLieuDaTruCu !== undefined ? { phuLieuDaTru: phuLieuDaTruCu } : {}),
    };

    const finalDsMau = dsMau.map(m => {
      const vAo = m.maVai ? khoVaiReals.find(x => x.maVT === m.maVai) : null;
      const vQuan = m.maVaiQuan ? khoVaiReals.find(x => x.maVT === m.maVaiQuan) : null;
      return {
        ...m,
        donGiaVai: (m.donGiaVai && m.donGiaVai > 0) ? m.donGiaVai : (vAo?.donGia || 0),
        donGiaVaiQuan: (m.donGiaVaiQuan && m.donGiaVaiQuan > 0) ? m.donGiaVaiQuan : (vQuan?.donGia || 0),
        dinhMucQuan: (m.dinhMucQuan && m.dinhMucQuan > 0) ? m.dinhMucQuan : (isBo ? 0.18 : 0),
        phanBoSizeQuan: isBo ? resolvePlanSizeRowsForColor(m, true).map(s => ({ ...s })) : undefined,
      };
    });

    const finalDsPhuLieu = isBo ? dsPhuLieu : dsPhuLieu.filter((p) => p.apDungCho !== "quan");

    const catStage = phanCong.find(x => x.tenCongDoan?.toLowerCase().includes("cắt") || x.tenCongDoan?.toLowerCase().includes("cat"));
    const actualPhuTrachCat = catStage?.nguoiMa || phuTrachCat || "";

    // CHỐT CHẶN BẮT BUỘC: kiểm tra tồn kho vải LIVE trên Supabase TRƯỚC khi lưu/chuyển khâu sang Tổ cắt.
    // Nếu kho vải không đủ -> CHẶN HOÀN TOÀN và KHÔNG trừ tồn kho bất kỳ vật tư nào.
    let fabricPreDeduction: Awaited<ReturnType<typeof truTonKhoVaiTheoLenhCat>> | null = null;
    if (status === "ChuyenTiep") {
      const liveCheck = await kiemTraTonKhoVaiLiveTheoLenhCat({
        dsMau: finalDsMau,
        isBo,
        khoDaTruCu,
      });
      if (!liveCheck.ok) {
        try {
          await syncInventoryWithSupabase();
          setKhoVaiReals(getAllInventory());
        } catch { /* bỏ qua nếu chưa đồng bộ lại cache */ }
        toast.error(
          `Không thể chuyển tiếp sang Tổ cắt vì kho vải không đủ (không trừ tồn kho):\n• ${liveCheck.loi.join("\n• ")}`,
          { duration: 10000 }
        );
        return;
      }

      if (editing) {
        // Với lệnh có sẵn ID: trừ kho nguyên tử TRƯỚC, rồi mới ghi ChuyenTiep + bangCOGS.khoDaTru
        fabricPreDeduction = await truTonKhoVaiTheoLenhCat({
          lenhId: editing.id,
          dsMau: finalDsMau,
          isBo,
          khoDaTruCu,
          nguoiThucHien: user?.email || user?.name || "system",
        });
        if (!fabricPreDeduction.ok) {
          try {
            await syncInventoryWithSupabase();
            setKhoVaiReals(getAllInventory());
          } catch { /* bỏ qua nếu chưa đồng bộ lại cache */ }
          toast.error(
            `Không thể chuyển tiếp ${editing.id} sang Tổ cắt vì kho vải không đủ (không trừ tồn kho):\n• ${fabricPreDeduction.loi.join("\n• ")}`,
            { duration: 10000 }
          );
          return;
        }
      }
    }

    const cogsAfterFabric: BangCOGS = fabricPreDeduction
      ? { ...cogsData, khoDaTru: fabricPreDeduction.khoDaTruMoi }
      : cogsData;
    let lenhIdDaLuu = "";
    let newOrderSavedAsDaTao: LenhCat | null = null;

    if (editing) {
      const canOverwriteEmptyMedia = isLenhCatDetailHydrated(editing.id);
      const safeDiagramAo = JSON.stringify({ file: soDoAo, image: hinhAnhSoDoAo });
      const safeDiagramQuan = JSON.stringify({ file: soDoQuan, image: hinhAnhSoDoQuan });
      const safePhoi = JSON.stringify({ ao: soDoPhoiAo, quan: soDoPhoiQuan });
      const nonEmptyOrUndefined = (val: string) =>
        canOverwriteEmptyMedia || Boolean(String(val || "").trim()) ? val : undefined;
      try {
      await suaLenhCat(editing.id, {
        loaiLenh,
        khachHang: loaiLenh === "HangDat" ? khachHang : undefined,
        loaiSP,
        thuongHieu: thuongHieu || undefined,
        donGiaPhiERP: thuongHieu === "ManPJ" ? (Number(donGiaPhiERP) || 0) : undefined,
        coCheManPJ: thuongHieu === "ManPJ" ? coCheManPJ : undefined,
        maSP,
        tenSP,
        tongSL: Number(tongSL) || 0,
        tongSLThucTe: Number(tongSLThucTe) || undefined,
        hanHoanThanh: formatDateForInput(hanHoanThanh),
        tiLeSize,
        dsMau: finalDsMau,
        dsPhuLieu: finalDsPhuLieu,
        mauCongDoan,
        phanCong: visiblePhanCong,
        mauChiPhi: matchMauChiPhiId(dsMauChiPhi, chiPhiCoDinh, mauChiPhi) || mauChiPhi || undefined,
        chiPhiCoDinh,
        bangCOGS: cogsAfterFabric,
        phuTrachCat: actualPhuTrachCat,
        phuTrachSX,
        phuTrachSoDo,
        ghiChu,
        ghiChuKyThuat,
        trangThai: (editing && status === "Nhap" && editing.trangThai && editing.trangThai !== "Nhap")
          ? editing.trangThai
          : status,
        ngayTao: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        ngayBatDau: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        loaiSoDoPhoi,
        daiSoDoAo,
        soDoAo: (canOverwriteEmptyMedia || soDoAo || hinhAnhSoDoAo) ? safeDiagramAo : undefined,
        daiSoDoQuan,
        soDoQuan: (canOverwriteEmptyMedia || soDoQuan || hinhAnhSoDoQuan) ? safeDiagramQuan : undefined,
        soDoChinh: nonEmptyOrUndefined(soDoChinh),
        pdfSoDoChinh: nonEmptyOrUndefined(pdfSoDoChinh),
        khoSoDoChinh,
        daiSoDoChinh,
        soDoPhoi: (canOverwriteEmptyMedia || soDoPhoiAo || soDoPhoiQuan) ? safePhoi : undefined,
        pdfSoDoPhoi: nonEmptyOrUndefined(pdfSoDoPhoi),
        khoSoDoPhoi,
        daiSoDoPhoi,
        ghiChuSoDoChinh,
        ghiChuSoDoPhoi,
        daCoSoDo,
        hinhMauInTheu: nonEmptyOrUndefined(hasInTheuStage ? hinhMauInTheu : ""),
        fileGocInTheu: nonEmptyOrUndefined(hasInTheuStage ? fileGocInTheu : ""),
        ghiChuInTheu: hasInTheuStage ? ghiChuInTheu : "",
      }, user || getFallbackUser());
      lenhIdDaLuu = editing.id;
      toast.success(`Đã cập nhật Lệnh Cắt ${editing.id} với trạng thái: ${status === "DaTao" ? "Đã tạo" : status === "Nhap" ? "Bản nháp" : "Chuyển tiếp"}`);
      // Tự động đồng bộ hình ảnh & dsMau sang Kế hoạch sản xuất tương ứng
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          await supabase.from("khsx").update({ dsMau }).or(`lenhCatId.eq.${editing.id},maSP.eq.${maSP}`);
        }
      } catch (e) {
        console.warn("Lỗi đồng bộ dsMau sang khsx:", e);
      }
      } catch (err: any) {
        if (fabricPreDeduction) {
          await fabricPreDeduction.rollback();
          try {
            await syncInventoryWithSupabase();
            setKhoVaiReals(getAllInventory());
          } catch { /* bỏ qua nếu lỗi làm mới cache */ }
        }
        toast.error("Lỗi khi cập nhật (đã hoàn tác tồn kho): " + (err?.message || err));
        return; // Dừng lại, không đóng modal nếu Supabase lỗi
      }
    } else {
      const candidateId = generateLenhCatId(dsLenhCat);
      let finalId = candidateId;
      let savedLenh: LenhCat | null = null;
      // Nếu tạo mới và bấm "Lưu & chuyển khâu", tạo ở trạng thái "DaTao" trước;
      // chỉ nâng lên "ChuyenTiep" sau khi trừ kho vải All-or-Nothing thành công.
      const initialCreateStatus: TrangThaiLenhCat = status === "ChuyenTiep" ? "DaTao" : status;
      try {
      savedLenh = await themLenhCat({
        id: candidateId,
        loaiLenh,
        khachHang: loaiLenh === "HangDat" ? khachHang : undefined,
        loaiSP,
        thuongHieu: thuongHieu || undefined,
        donGiaPhiERP: thuongHieu === "ManPJ" ? (Number(donGiaPhiERP) || 0) : undefined,
        coCheManPJ: thuongHieu === "ManPJ" ? coCheManPJ : undefined,
        maSP,
        tenSP,
        tongSL: Number(tongSL) || 0,
        tongSLThucTe: Number(tongSLThucTe) || undefined,
        hanHoanThanh: formatDateForInput(hanHoanThanh),
        tiLeSize,
        dsMau: finalDsMau,
        dsPhuLieu: finalDsPhuLieu,
        mauCongDoan,
        phanCong: visiblePhanCong,
        mauChiPhi: matchMauChiPhiId(dsMauChiPhi, chiPhiCoDinh, mauChiPhi) || mauChiPhi || undefined,
        chiPhiCoDinh,
        bangCOGS: cogsData,
        phuTrachCat: actualPhuTrachCat,
        phuTrachSX,
        phuTrachSoDo,
        ghiChu,
        ghiChuKyThuat,
        trangThai: initialCreateStatus,
        phienBanDinhMuc: 1,
        ngayTao: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        ngayBatDau: formatDateForInput(ngayBatDau) || new Date().toISOString().slice(0, 10),
        loaiSoDoPhoi,
        daiSoDoAo,
        soDoAo: JSON.stringify({ file: soDoAo, image: hinhAnhSoDoAo }),
        daiSoDoQuan,
        soDoQuan: JSON.stringify({ file: soDoQuan, image: hinhAnhSoDoQuan }),
        soDoChinh,
        pdfSoDoChinh,
        khoSoDoChinh,
        daiSoDoChinh,
        soDoPhoi: JSON.stringify({ ao: soDoPhoiAo, quan: soDoPhoiQuan }),
        pdfSoDoPhoi,
        khoSoDoPhoi,
        daiSoDoPhoi,
        ghiChuSoDoChinh,
        ghiChuSoDoPhoi,
        daCoSoDo,
        hinhMauInTheu: hasInTheuStage ? hinhMauInTheu : "",
        fileGocInTheu: hasInTheuStage ? fileGocInTheu : "",
        ghiChuInTheu: hasInTheuStage ? ghiChuInTheu : "",
        nguoiTao: user?.name || "Nguyễn Thị Ngọc Giàu"
      }, user || getFallbackUser());
      finalId = savedLenh?.id || candidateId;
      lenhIdDaLuu = finalId;
      newOrderSavedAsDaTao = savedLenh;
      } catch (e: any) {
        // Giữ nguyên modal + dữ liệu đang nhập để không mất công nhập lại.
        toast.error(e?.message || "Không tạo được lệnh cắt. Vui lòng thử lại.");
        return;
      }

      if (status !== "ChuyenTiep") {
        toast.success(`Đã tạo thành công Lệnh Cắt mới: ${finalId} với trạng thái: ${status === "DaTao" ? "Đã tạo" : "Bản nháp"}`);
        if (savedLenh) {
          onCreated?.(savedLenh);
        }
      }
      // Tự động đồng bộ dsMau sang Kế hoạch sản xuất tương ứng
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          await supabase.from("khsx").update({ dsMau, lenhCatId: finalId }).eq("maSP", maSP);
        }
      } catch (e) {
        console.warn("Lỗi đồng bộ dsMau sang khsx:", e);
      }
      localStorage.removeItem("lenhCatDraft");
    }

    let nextKhoDaTru: Record<string, number> | undefined = fabricPreDeduction?.khoDaTruMoi;
    let nextPhuLieuDaTru: Record<string, number> | undefined;
    let fabricCheckFailed = false;
    let newOrderFabricDeduction: Awaited<ReturnType<typeof truTonKhoVaiTheoLenhCat>> | null = null;

    // TRỪ TỒN KHO VẢI — chỉ khi "Lưu & chuyển khâu" (lệnh đã đẩy xuống xưởng).
    if (status === "ChuyenTiep" && lenhIdDaLuu) {
      if (fabricPreDeduction) {
        // Với editing: đã trừ kho vải nguyên tử trước khi ghi ChuyenTiep
        if (fabricPreDeduction.daXuat.length > 0) {
          toast.success(`📦 Đã trừ kho vải theo định mức:\n• ${fabricPreDeduction.daXuat.join("\n• ")}`, { duration: 7000 });
        }
        if (fabricPreDeduction.daHoan.length > 0) {
          toast.info(`↩️ Đã hoàn vải về kho (lệnh sửa giảm):\n• ${fabricPreDeduction.daHoan.join("\n• ")}`, { duration: 7000 });
        }
        try {
          await syncInventoryWithSupabase();
          setKhoVaiReals(getAllInventory());
        } catch { /* đồng bộ lại tồn kho hiển thị */ }
      } else {
        // Với lệnh tạo mới: trừ kho vải nguyên tử trước khi nâng trạng thái lên ChuyenTiep
        try {
          newOrderFabricDeduction = await truTonKhoVaiTheoLenhCat({
            lenhId: lenhIdDaLuu,
            dsMau: finalDsMau,
            isBo,
            khoDaTruCu,
            nguoiThucHien: user?.email || user?.name || "system",
          });
          if (!newOrderFabricDeduction.ok) {
            fabricCheckFailed = true;
            try {
              await syncInventoryWithSupabase();
              setKhoVaiReals(getAllInventory());
            } catch { /* bỏ qua nếu lỗi làm mới cache */ }
            toast.error(
              `Đã lưu lệnh ${lenhIdDaLuu} ở trạng thái "Đã tạo" nhưng CHƯA chuyển sang Tổ cắt vì kho vải không đủ (không trừ tồn kho):\n• ${newOrderFabricDeduction.loi.join("\n• ")}`,
              { duration: 10000 }
            );
          } else {
            nextKhoDaTru = newOrderFabricDeduction.khoDaTruMoi;
            if (newOrderFabricDeduction.daXuat.length > 0) {
              toast.success(`📦 Đã trừ kho vải theo định mức:\n• ${newOrderFabricDeduction.daXuat.join("\n• ")}`, { duration: 7000 });
            }
            if (newOrderFabricDeduction.daHoan.length > 0) {
              toast.info(`↩️ Đã hoàn vải về kho (lệnh sửa giảm):\n• ${newOrderFabricDeduction.daHoan.join("\n• ")}`, { duration: 7000 });
            }
            try {
              await syncInventoryWithSupabase();
              setKhoVaiReals(getAllInventory());
            } catch { /* đồng bộ lại tồn kho hiển thị */ }
          }
        } catch (e: any) {
          fabricCheckFailed = true;
          toast.error(`Đã lưu lệnh ${lenhIdDaLuu} ở trạng thái "Đã tạo" nhưng chưa trừ được kho vải: ${e?.message || e}.`, { duration: 10000 });
        }
      }
    }

    if (fabricCheckFailed) {
      if (newOrderSavedAsDaTao) {
        onCreated?.(newOrderSavedAsDaTao);
      }
      onClose();
      return;
    }

    // TRỪ TỒN KHO PHỤ LIỆU — tự động trừ chính xác theo số lượng vật tư khi tạo / hoàn tất /
    // chuyển khâu lệnh cắt (Lưu nháp KHÔNG trừ). Dùng bangCOGS.phuLieuDaTru chống trừ đúp.
    if (
      lenhIdDaLuu &&
      shouldDeductAccessoryStockOnSave({
        status,
        editingTrangThai: editing?.trangThai,
        editingPhuLieuDaTru: phuLieuDaTruCu,
      })
    ) {
      try {
        const kqPL = await truTonKhoPhuLieuTheoLenhCat({
          lenhId: lenhIdDaLuu,
          dsPhuLieu: finalDsPhuLieu,
          isBo,
          phuLieuDaTruCu: phuLieuDaTruCu || {},
          khoPhuLieuList: khoPhuLieuReals,
          standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
          nguoiThucHien: user?.email || user?.name || "system",
          orderCtx: { loaiSP, tenSP, maSP, thuongHieu, dsMau: finalDsMau },
        });
        nextPhuLieuDaTru = kqPL.phuLieuDaTruMoi;

        if (kqPL.daXuat.length > 0) {
          toast.success(`🧵 Đã trừ tồn kho phụ liệu:\n• ${kqPL.daXuat.join("\n• ")}`, { duration: 7000 });
        }
        if (kqPL.daHoan.length > 0) {
          toast.info(`↩️ Đã hoàn phụ liệu về kho (lệnh điều chỉnh):\n• ${kqPL.daHoan.join("\n• ")}`, { duration: 7000 });
        }
        if (kqPL.loi.length > 0) {
          toast.warning(`⚠️ Trừ kho phụ liệu chưa trọn vẹn:\n• ${kqPL.loi.join("\n• ")}`, { duration: 10000 });
        }
        if (Object.keys(kqPL.tonKhoSauTru).length > 0) {
          setKhoPhuLieuReals((prev) =>
            prev.map((item) =>
              kqPL.tonKhoSauTru[item.maVT] !== undefined
                ? { ...item, tonKho: kqPL.tonKhoSauTru[item.maVT] }
                : item
            )
          );
        }
      } catch (e: any) {
        toast.error(`Lệnh đã lưu nhưng chưa trừ được kho phụ liệu: ${e?.message || e}. Mở lại lệnh và lưu lại để trừ bù.`, { duration: 10000 });
      }
    }

    const shouldUpgradeNewToChuyenTiep = !editing && status === "ChuyenTiep";
    const needUpdateCogs =
      (!fabricPreDeduction && nextKhoDaTru !== undefined) || nextPhuLieuDaTru !== undefined;

    if (lenhIdDaLuu && (shouldUpgradeNewToChuyenTiep || needUpdateCogs)) {
      try {
        await suaLenhCat(
          lenhIdDaLuu,
          {
            ...(shouldUpgradeNewToChuyenTiep ? { trangThai: "ChuyenTiep" } : {}),
            bangCOGS: {
              ...cogsAfterFabric,
              ...(nextKhoDaTru !== undefined ? { khoDaTru: nextKhoDaTru } : {}),
              ...(nextPhuLieuDaTru !== undefined ? { phuLieuDaTru: nextPhuLieuDaTru } : {}),
            },
          },
          user || getFallbackUser()
        );
        if (shouldUpgradeNewToChuyenTiep) {
          toast.success(`Đã tạo thành công Lệnh Cắt mới: ${lenhIdDaLuu} và chuyển tiếp sang Tổ cắt!`);
          if (newOrderSavedAsDaTao) {
            onCreated?.({
              ...newOrderSavedAsDaTao,
              trangThai: "ChuyenTiep",
              bangCOGS: {
                ...cogsAfterFabric,
                ...(nextKhoDaTru !== undefined ? { khoDaTru: nextKhoDaTru } : {}),
                ...(nextPhuLieuDaTru !== undefined ? { phuLieuDaTru: nextPhuLieuDaTru } : {}),
              },
            });
          }
        }
      } catch (e: any) {
        if (shouldUpgradeNewToChuyenTiep && newOrderFabricDeduction) {
          await newOrderFabricDeduction.rollback();
          try {
            await syncInventoryWithSupabase();
            setKhoVaiReals(getAllInventory());
          } catch { /* bỏ qua nếu lỗi làm mới cache */ }
          toast.error(`Đã lưu lệnh ${lenhIdDaLuu} ở trạng thái "Đã tạo" nhưng lỗi chuyển khâu (đã hoàn tác tồn kho): ${e?.message || e}`);
          if (newOrderSavedAsDaTao) {
            onCreated?.(newOrderSavedAsDaTao);
          }
          onClose();
          return;
        }
        console.warn("[lenh-cat] Không lưu được dấu vết trừ kho vào bangCOGS:", e);
      }
    } else if (shouldUpgradeNewToChuyenTiep && newOrderSavedAsDaTao) {
      onCreated?.(newOrderSavedAsDaTao);
    }

    onClose();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleInPhieuGiaCong = () => {
    if (!maSP || !tenSP) {
      toast.error("Vui lòng nhập Mã SP / Tên SP trước khi in phiếu");
      return;
    }
    setPrintModalOpen(true);
  };

  const handleShareZaloItem = async (item: PhanCongGiaCong[number]) => {
    const lines = [
      `📋 Phân công gia công - ${tenSP || maSP}`,
      `Công đoạn: ${item.tenCongDoan}`,
      `Số lượng: ${item.soLuong ?? 0} × ${(item.donGia ?? 0).toLocaleString("vi-VN")}đ = ${(item.thanhTien ?? 0).toLocaleString("vi-VN")}đ`,
      `Hạn giao: ${hanHoanThanh}`,
      ghiChuKyThuat ? `Yêu cầu kỹ thuật: ${ghiChuKyThuat}` : "",
    ].filter(Boolean).join("\n");

    try {
      await navigator.clipboard.writeText(lines);
      toast.success(`Đã sao chép nội dung gửi cho ${item.nguoiTen}. Dán vào Zalo để gửi.`);
    } catch {
      toast.error("Không sao chép được, trình duyệt chặn clipboard");
    }

    const doiTac = item.loaiNguoi === "xuong_ngoai" ? mergedDoiTacList.find(d => d.ma === item.nguoiMa) : null;
    const sdt = doiTac?.sdt;
    if (sdt) {
      openZaloTarget({ phone: sdt, preserveClipboard: true });
    }
    setZaloPickerOpen(false);
  };

  if (!isOpen) return null;

  return (
    <ResponsiveModal
      open={isOpen}
      onClose={onClose}
      maxWidth="full"
      className="bg-[#2B4C3E] text-white overflow-hidden"
      overlayClassName="bg-black/60 backdrop-blur-sm"
      fullScreenMobile={true}
    >
      <div className="w-full flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-50 flex flex-wrap md:flex-nowrap justify-between items-start md:items-center gap-3 md:gap-4 px-4 md:px-5 py-3 md:py-3.5 bg-[#2B4C3E] border-b border-white/10 shrink-0 shadow-sm w-full overflow-hidden">
          <div className="flex items-center gap-3 min-w-0 w-full md:w-auto flex-1">
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <Scissors className="w-4 h-4 md:w-4.5 md:h-4.5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-white font-bold text-sm md:text-base leading-tight truncate">Tạo Lệnh Cắt Sản Xuất</h2>
              <p className="text-white/60 text-[10px] md:text-xs font-mono truncate">{editId || "LC-" + new Date().getFullYear() + "-XXXX"}</p>
            </div>
            <button onClick={onClose} className="md:hidden p-1.5 hover:bg-white/10 rounded-full text-white/80 hover:text-white transition-colors shrink-0 ml-auto">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex gap-2 items-center shrink-0 w-full md:w-auto justify-between md:justify-end border-t border-white/10 pt-2 md:border-0 md:pt-0">
            <span className="bg-white/10 text-white/80 text-[10px] md:text-xs px-2.5 py-1 md:px-3 md:py-1.5 rounded-full font-medium">
              Version BOM: {phienBanDinhMuc}.0
            </span>
            <button onClick={onClose} className="hidden md:block p-1.5 hover:bg-white/10 rounded-full text-white/80 hover:text-white transition-colors shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {isLocked && activeEditor && (
          <div className="bg-red-500 text-white px-4 py-2 text-sm font-semibold flex items-center justify-center gap-2 shrink-0 border-b border-red-600">
            <AlertTriangle className="w-5 h-5" />
            Lệnh cắt này đang được chỉnh sửa bởi {activeEditor}. Bạn chỉ có thể xem và không thể lưu đè.
          </div>
        )}

        <div className="w-full bg-[#F4F1EA] p-2 sm:p-3 md:p-6 pb-8 flex flex-col gap-4 text-slate-900">
          
          {/* CẢNH BÁO TỒN KHO */}
          {canhBaoTonKho.length > 0 && (
            <div className="bg-rose-100 p-3 flex flex-col gap-1 border-l-4 border-rose-500 text-rose-800 text-sm">
              <div className="font-bold flex items-center gap-1"><AlertTriangle className="w-4 h-4"/> Cảnh báo vật tư thiếu hụt:</div>
              <ul className="list-disc pl-6">
                {canhBaoTonKho.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}

          {/* KHỐI 1: THÔNG TIN CHUNG & KẾ HOẠCH (HIỆN ĐẠI HÓA CHUYÊN NGHIỆP) */}
          <div className="order-1 bg-white p-3.5 sm:p-5 md:p-6 rounded-2xl border border-slate-200/90 shadow-sm relative space-y-4 sm:space-y-5">
            {/* Header: Title + Mã Lệnh Cắt Badge + Segmented Pill Toggle (Hàng Nhà / Hàng Đặt) */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 pb-3.5 sm:pb-4 border-b border-slate-100">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2B4C3E]/10 flex items-center justify-center text-[#2B4C3E] shrink-0">
                  <Scissors className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base md:text-lg font-black text-[#2B4C3E] uppercase tracking-wide leading-tight">
                      THÔNG TIN CHUNG & KẾ HOẠCH
                    </h2>
                    <span className="px-2.5 py-0.5 bg-[#2B4C3E] text-white rounded-md text-[11px] sm:text-xs font-bold tracking-wider shadow-xs shrink-0 tabular-nums">
                      {editId || "LC-" + new Date().getFullYear() + "-XXXX"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">Thiết lập sản phẩm, thời gian triển khai và sản lượng cắt dự kiến</p>
                </div>
              </div>

              {/* Segmented Control: Hàng Nhà vs Hàng Đặt */}
              <div className="grid grid-cols-2 lg:flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 w-full lg:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setLoaiLenh("HangNha")}
                  className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs md:text-sm font-bold transition-all ${
                    loaiLenh === "HangNha"
                      ? "bg-[#2B4C3E] text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>🏠</span>
                  <span className="truncate">Hàng Nhà (Nội bộ)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoaiLenh("HangDat")}
                  className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs md:text-sm font-bold transition-all ${
                    loaiLenh === "HangDat"
                      ? "bg-[#2B4C3E] text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>🛒</span>
                  <span className="truncate">Hàng Đặt (Khách)</span>
                </button>
              </div>
            </div>

            {/* PHẦN A: CHỌN NHANH TỪ DANH MỤC SP (Đưa lên đầu để nhân sự thao tác liền mạch) */}
            <div className="p-4 bg-gradient-to-r from-blue-50/70 to-indigo-50/40 rounded-xl border border-blue-200/80 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                <label className="text-xs md:text-sm font-bold text-blue-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-blue-600" />
                  <span>Chọn nhanh từ danh mục sản phẩm ({dsSanPham.length} sản phẩm)</span>
                </label>
                <span className="text-[11px] font-semibold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-md">
                  💡 Tự động điền Mã, Tên, Phân loại, Tỉ lệ size & Phối màu
                </span>
              </div>
              
              <div className="relative" ref={dropdownRef}>
                <div 
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-blue-200/90 rounded-xl cursor-pointer flex justify-between items-center hover:border-blue-400 focus:ring-2 focus:ring-blue-500 transition-all font-semibold text-blue-950 shadow-xs"
                  onClick={() => setShowProductDropdown(!showProductDropdown)}
                >
                  <span className="truncate flex-1 pr-2 text-sm">
                    {maSP ? (
                      <span className="flex items-center gap-2">
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-mono font-bold text-xs">{maSP}</span>
                        <span className="font-bold text-slate-800">{tenSP}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">-- Bấm để tìm & chọn sản phẩm có sẵn từ danh mục --</span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {maSP && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMaSP("");
                          setTenSP("");
                          setProductSearch("");
                          setShowProductDropdown(false);
                          toast.info("Đã xóa chọn sản phẩm danh mục");
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                        title="Xóa chọn sản phẩm"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <ChevronDown className={`w-5 h-5 text-blue-500 transition-transform ${showProductDropdown ? 'rotate-180' : ''}`} />
                  </div>
                </div>

                {showProductDropdown && (
                  <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-blue-200 rounded-xl shadow-2xl z-[100] max-h-80 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    <div className="p-2.5 border-b bg-slate-50 shrink-0">
                      <input 
                        autoFocus
                        type="text" 
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                        placeholder="Gõ mã hoặc tên SP để tìm kiếm..."
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                      />
                    </div>
                    <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
                      {filteredProducts.length === 0 ? (
                        <div className="p-6 text-center text-slate-400 text-sm">Không tìm thấy sản phẩm nào phù hợp.</div>
                      ) : (
                        filteredProducts.map(sp => {
                          const imgUrl = sp.hinhAnh || sp.dsMau?.[0]?.img || "https://placehold.co/100x100/e2e8f0/64748b?text=No+Image";
                          return (
                            <div 
                              key={sp.id} 
                              className={`flex items-center gap-3 p-2.5 cursor-pointer transition-colors ${maSP === sp.id ? 'bg-blue-50/80' : 'hover:bg-slate-50'}`}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setShowProductDropdown(false);
                                setMaSP(sp.id || "");
                                setTenSP(sp.tenSP || "");
                                if (sp.loaiSP === "PhuKien" && /quần|quan/i.test(`${sp.id || ""} ${sp.tenSP || ""}`)) {
                                  setLoaiSP("Quan");
                                } else if (sp.loaiSP) {
                                  setLoaiSP(sp.loaiSP);
                                }
                                if (sp.tiLeSize) {
                                  setTiLeSize(sp.tiLeSize);
                                  let initSizes: string[] = [];
                                  try {
                                    const parsedDs = typeof sp.dsMau === "string" ? JSON.parse(sp.dsMau) : sp.dsMau;
                                    initSizes = parsedDs?.[0]?.phanBoSize?.map((p: any) => p.size).filter(Boolean) || [];
                                  } catch {}

                                  let matchPreset: SizeRatioPreset | undefined;
                                  if (initSizes.length > 0) {
                                    matchPreset = allRatioPresets.find(p => 
                                      (p.id === sp.tiLeSize || p.label === sp.tiLeSize || p.value === sp.tiLeSize) &&
                                      p.sizes && p.sizes.length === initSizes.length &&
                                      p.sizes.every((s, i) => s.toUpperCase() === initSizes[i].toUpperCase())
                                    );
                                  }
                                  if (!matchPreset) {
                                    matchPreset = allRatioPresets.find(p => p.id === sp.tiLeSize || p.label === sp.tiLeSize);
                                  }
                                  if (!matchPreset && initSizes.length > 0) {
                                    matchPreset = allRatioPresets.find(p => 
                                      p.sizes && p.sizes.length === initSizes.length &&
                                      p.sizes.every((sz, i) => sz.toUpperCase() === initSizes[i].toUpperCase())
                                    );
                                  }
                                  if (!matchPreset) {
                                    matchPreset = allRatioPresets.find(p => p.value === sp.tiLeSize);
                                  }
                                  if (matchPreset) setSelectedPresetId(matchPreset.id);
                                  else setSelectedPresetId("");
                                }
                                try {
                                  let dsMauToSet = sp.dsMau;
                                  if (typeof dsMauToSet === 'string') {
                                    dsMauToSet = JSON.parse(dsMauToSet);
                                  }
                                  if (Array.isArray(dsMauToSet) && dsMauToSet.length > 0) {
                                    setSoMau(dsMauToSet.length);
                                    setDsMau(dsMauToSet.map((m) => ({
                                      ten: m.ten || "",
                                      maSKU: m.maSKU || "",
                                      dinhMuc: m.dinhMuc || 0.25,
                                      img: m.img || "",
                                      maVai: "",
                                      slDuKien: 0,
                                      ghiChu: "",
                                      phanBoSize: []
                                    })));
                                  }
                                } catch (e) {
                                  console.error("Lỗi parse dsMau khi chọn SP:", e);
                                }
                                toast.success(`✅ Đã chọn: [${sp.id}] ${sp.tenSP}`);
                                setShowProductDropdown(false);
                                setProductSearch("");
                              }}
                            >
                              <img src={imgUrl} className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100" />
                              <div className="flex flex-col overflow-hidden min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-xs text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">[{sp.id}]</span>
                                  <span className="font-bold text-sm text-slate-800 truncate">{sp.tenSP}</span>
                                </div>
                                <span className="text-xs text-slate-500 truncate mt-0.5">
                                  {LOAI_SP_LABELS[sp.loaiSP] || sp.loaiSP} • {sp.dsMau?.length || 0} màu • {sp.tiLeSize || "Tự do"}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* PHẦN B: THÔNG TIN SẢN PHẨM & TỈ LỆ SIZE (4 Cột) */}
            <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200/80">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Shirt className="w-3.5 h-3.5 text-[#2B4C3E]" />
                <span>1. Chi tiết sản phẩm</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Mã SP *</label>
                  <input 
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm font-mono font-bold text-slate-800 uppercase placeholder:font-normal" 
                    value={maSP} 
                    onChange={(e) => setMaSP(e.target.value.toUpperCase())} 
                    placeholder="VD: M001" 
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Tên SP *</label>
                  <input 
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm font-semibold text-slate-800 placeholder:font-normal" 
                    value={tenSP} 
                    onChange={(e) => {
                      const val = e.target.value;
                      setTenSP(val);
                      const lowerVal = val.toLowerCase();
                      if (lowerVal.includes("áo polo") || lowerVal.includes("ao polo")) setLoaiSP("AoPolo");
                      else if (lowerVal.includes("áo trụ") || lowerVal.includes("ao tru")) setLoaiSP("AoTru");
                      else if (lowerVal.includes("áo tròn") || lowerVal.includes("áo cổ tròn") || lowerVal.includes("cổ tròn")) setLoaiSP("AoCoTron");
                      else if (lowerVal.includes("bộ tròn") || lowerVal.includes("bộ cổ tròn")) setLoaiSP("BoCoTron");
                      else if (lowerVal.includes("bộ trụ") || lowerVal.includes("bo tru")) setLoaiSP("BoTru");
                      else if (lowerVal.includes("quần") || lowerVal.includes("quan")) setLoaiSP("Quan");
                      else if (lowerVal.includes("phụ kiện") || lowerVal.includes("phu kien")) setLoaiSP("PhuKien");
                    }} 
                    placeholder="VD: Áo Polo Cổ Trụ" 
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phân loại SP *</label>
                  <select 
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm font-medium text-slate-800" 
                    value={loaiSP} 
                    onChange={(e) => setLoaiSP(e.target.value as LoaiSP)}
                  >
                    {Object.entries(LOAI_SP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Thương hiệu *</label>
                  <div className="relative">
                    {thuongHieu && (
                      <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 flex items-center">
                        <BrandLogoIcon thuongHieu={thuongHieu} size="md" />
                      </div>
                    )}
                    <select
                      aria-label="Thương hiệu"
                      data-testid="lenh-cat-thuong-hieu-select"
                      className={`w-full py-2 bg-white border rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm font-semibold ${
                        thuongHieu ? "pl-9 pr-3" : "px-3"
                      } ${
                        !thuongHieu
                          ? "border-rose-300 text-rose-600"
                          : "border-slate-300 text-slate-800"
                      }`}
                      value={thuongHieu}
                      onChange={(e) => setThuongHieu(e.target.value as ThuongHieuLenhCat | "")}
                    >
                      <option value="">-- Chọn thương hiệu --</option>
                      {(Object.entries(THUONG_HIEU_LABELS) as [ThuongHieuLenhCat, string][]).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <label className="text-xs font-bold text-slate-700">Tỉ lệ size * (Mỗi màu)</label>
                    <button
                      type="button"
                      onClick={() => setOpenAddSizeRatioModal(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 transition-colors shrink-0"
                      title="Tạo bảng tỉ lệ size mới theo yêu cầu"
                    >
                      <Plus className="w-3 h-3" />
                      Tạo bảng size
                    </button>
                  </div>
                  <select 
                    className="w-full min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] text-sm font-medium text-slate-800" 
                    value={currentPreset?.id || ""} 
                    onChange={(e) => handleSelectPreset(e.target.value)}
                  >
                    <option value="" disabled>-- Chọn tỉ lệ size --</option>
                    {customPresets.length > 0 && (
                      <optgroup label="⭐ Bảng size tùy chỉnh">
                        {customPresets.map((opt) => (
                          <option key={opt.id} value={opt.id}>⭐ {opt.label}</option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="📐 Bảng 5 size (Có 3XL: M, L, XL, 2XL, 3XL)">
                      {SIZE_RATIO_5SIZE.map((opt) => (
                        <option key={opt.id} value={opt.id}>📐 {opt.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="📏 Bảng 4 size lớn (Bỏ M: L, XL, 2XL, 3XL)">
                      {SIZE_RATIO_4SIZE_L3XL.map((opt) => (
                        <option key={opt.id} value={opt.id}>📏 {opt.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="📏 Bảng 4 size chuẩn (Bỏ 3XL: M, L, XL, 2XL)">
                      {SIZE_RATIO_4SIZE.map((opt) => (
                        <option key={opt.id} value={opt.id}>📏 {opt.label}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>

              {thuongHieu === "ManPJ" && (
                <div className="mt-3 p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-indigo-900 block mb-1">
                      Phí vận hành ERP ăn trên 1 SP (VND/SP)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={donGiaPhiERP}
                        onChange={(e) => setDonGiaPhiERP(e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0))}
                        placeholder="VD: 10000"
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-sm font-bold text-indigo-800 focus:ring-2 focus:ring-indigo-500 outline-none tabular-nums"
                      />
                      <span className="shrink-0 text-xs font-bold text-indigo-700 bg-white px-2.5 py-2 rounded-lg border border-indigo-200 tabular-nums whitespace-nowrap">
                        Thu ERP: {formatVNDShort((Number(donGiaPhiERP) || 0) * ((Number(tongSLThucTe) || Number(tongSL) || 0)))}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-indigo-900 block mb-1">
                      Bên chi trả toàn bộ Chi phí sản xuất (Man PJ)
                    </label>
                    <select
                      value={coCheManPJ}
                      onChange={(e) => setCoCheManPJ(e.target.value as CoCheManPJ)}
                      className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                    >
                      {(Object.entries(CO_CHE_MAN_PJ_LABELS) as [CoCheManPJ, string][]).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                    <p className="text-[11px] text-indigo-700/90 mt-1 leading-snug">
                      {coCheManPJ === "chi-ho-thu-lai"
                        ? "→ Bao gồm toàn bộ Chi phí sản xuất (Vải + Phụ liệu/Vật tư + Gia công các công đoạn): Polomimin ứng trả trước và đòi lại đủ từ Man PJ cùng Phí ERP."
                        : "→ Bao gồm toàn bộ Chi phí sản xuất (Vải + Phụ liệu/Vật tư + Gia công các công đoạn): Man PJ tự trả trực tiếp; Polomimin chỉ thu đúng Phí ERP/SP."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* PHẦN C: KẾ HOẠCH THỜI GIAN, SẢN LƯỢNG & NHÂN SỰ (4 Cột chuẩn hóa) */}
            <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200/80">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>2. Kế hoạch thời gian & Sản lượng</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Ngày bắt đầu *</label>
                  <input 
                    type="date" 
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-[#2B4C3E]" 
                    value={formatDateForInput(ngayBatDau)} 
                    onChange={e => setNgayBatDau(e.target.value)} 
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Hạn hoàn thành *</label>
                  <input 
                    type="date" 
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-[#2B4C3E]" 
                    value={formatDateForInput(hanHoanThanh)} 
                    onChange={e => setHanHoanThanh(e.target.value)} 
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Tổng SL cắt dự kiến *</label>
                  <input 
                    type="number" 
                    min={1} 
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#2B4C3E] outline-none font-bold text-amber-700 text-sm" 
                    value={tongSL} 
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        setTongSL("");
                        return;
                      }
                      const val = parseInt(raw, 10);
                      if (!isNaN(val)) {
                        const safeVal = Math.max(0, val);
                        setTongSL(safeVal);
                        const countMau = dsMau.length > 0 ? dsMau.length : (soMau > 0 ? soMau : 1);
                        if (countMau > 0) {
                          const perColor = Math.floor(safeVal / countMau);
                          setDsMau(prev => prev.map(m => ({ ...m, slDuKien: perColor })));
                        }
                      }
                    }} 
                    placeholder="Nhập tổng SL..." 
                  />
                  {tongSLToiThieu > 0 && (
                    <div className="mt-1">
                      {typeof tongSL === "number" && tongSL > 0 && tongSL < tongSLToiThieu ? (
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <span>⚠️ Nhỏ hơn mức gợi ý ({tongSLToiThieu} SP).</span>
                          <button
                            type="button"
                            onClick={() => {
                              setTongSL(tongSLToiThieu);
                              const countMau = dsMau.length > 0 ? dsMau.length : (soMau > 0 ? soMau : 1);
                              if (countMau > 0) {
                                const perColor = Math.floor(tongSLToiThieu / countMau);
                                setDsMau(prev => prev.map(m => ({ ...m, slDuKien: perColor })));
                              }
                            }}
                            className="text-amber-800 underline font-bold hover:text-amber-900 cursor-pointer"
                          >
                            [Lấy {tongSLToiThieu} SP]
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 font-medium">
                          Gợi ý: {tongSLToiThieu} SP ({dsMau.length || soMau} màu)
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2 lg:col-span-1 min-w-0">
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phụ trách SX & SĐT *</label>
                  <div className="flex items-start sm:items-center gap-2">
                    <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-800 font-bold text-xs border border-emerald-300 shrink-0">
                      {nhanVienOptions.find(n => n.ma === phuTrachSX)?.ten?.substring(0,2) || "NV"}
                    </div>
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2 min-w-0">
                      <SearchableSelectNhanSu 
                        value={phuTrachSX} 
                        onChange={val => {
                          setPhuTrachSX(val);
                          if (val) {
                            const nv = nhanVienOptions.find(n => n.ma === val);
                            if (nv?.sdt) {
                              setSdtLienHe(nv.sdt);
                            } else {
                              const numericPart = val.replace(/\D/g, "");
                              setSdtLienHe(`09${numericPart}123456`.substring(0, 10));
                            }
                          } else {
                            setSdtLienHe("");
                          }
                        }}
                        options={nhanVienOptions}
                        placeholder="-- Chọn NV --"
                      />
                      <input 
                        className="w-full min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#2B4C3E] font-medium" 
                        value={sdtLienHe} 
                        onChange={e => setSdtLienHe(e.target.value)} 
                        placeholder="SĐT liên hệ..." 
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* PHẦN D: GHI CHÚ / KHÁCH HÀNG (Nếu là hàng đặt) */}
            {loaiLenh === "HangDat" ? (
              <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200/80 space-y-3">
                <div className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                  <span>🛒 Thông tin Đơn Hàng Đặt / Khách Hàng</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Khách Hàng *</label>
                    <SearchableSelectKhachHang
                      value={khachHang}
                      onChange={(v) => setKhachHang(v)}
                      options={khachHangs || []}
                      placeholder="-- Chọn Khách Hàng --"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Ghi chú chung</label>
                    <input 
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#2B4C3E]" 
                      value={ghiChu} 
                      onChange={e => setGhiChu(e.target.value)} 
                      placeholder="Ghi chú thêm về đơn đặt..." 
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs font-bold text-slate-700 block mb-1">Ghi chú kỹ thuật cắt may</label>
                    <textarea 
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#2B4C3E]" 
                      rows={2}
                      value={ghiChuKyThuat} 
                      onChange={e => setGhiChuKyThuat(e.target.value)} 
                      placeholder="Nhập thông tin ghi chú kỹ thuật cắt may..." 
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200/80">
                <label className="text-xs font-bold text-slate-700 block mb-1">Ghi chú sản xuất nội bộ</label>
                <input 
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#2B4C3E]" 
                  value={ghiChu} 
                  onChange={e => setGhiChu(e.target.value)} 
                  placeholder="Ghi chú thêm về lô hàng nội bộ..." 
                />
              </div>
            )}

            {/* Selected Product Banner Preview at the bottom of the section */}
            {(maSP || tenSP) && (() => {
              const sp = dsSanPham.find(s => s.id === maSP);
              const spImg = sp?.hinhAnh || sp?.dsMau?.[0]?.img || dsMau?.[0]?.img || "https://placehold.co/400x400/e2e8f0/64748b?text=No+Image";
              const spTen = sp?.tenSP || tenSP || "Chưa có tên SP";
              const spId = sp?.id || maSP || "Chưa có mã SP";
              const spLoai = sp ? (LOAI_SP_LABELS[sp.loaiSP] || sp.loaiSP) : (LOAI_SP_LABELS[loaiSP] || loaiSP);
              const totalColors = sp?.dsMau?.length || soMau || 1;
              
              return (
                <div className="p-4 md:p-5 bg-gradient-to-r from-emerald-50/60 via-slate-50 to-white border border-emerald-200/70 rounded-xl shadow-xs flex flex-col md:flex-row gap-5 items-start md:items-center">
                  <div 
                    className="relative w-full md:w-28 md:h-28 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-white shadow-xs flex items-center justify-center group cursor-zoom-in"
                    onClick={(e) => {
                      if (spImg && !spImg.includes("placehold.co")) {
                        handlePreviewImage(e, JSON.stringify({ url: spImg, name: spTen }));
                      }
                    }}
                  >
                    <img src={spImg} alt={spTen} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
                    <div className="absolute top-1.5 left-1.5 px-2 py-0.5 bg-black/60 text-white text-[10px] font-bold rounded backdrop-blur-xs uppercase pointer-events-none">
                      {spLoai}
                    </div>
                  </div>
                  <div className="flex-1 flex flex-col min-w-0 w-full">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-xs font-bold rounded-md font-mono">{spId}</span>
                          <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-xs font-bold rounded-md">{totalColors} MÀU</span>
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-md">{loaiLenh === "HangDat" ? "Đơn Hàng Đặt" : "Hàng Nhà Nội Bộ"}</span>
                        </div>
                        <h3 className="text-base md:text-lg font-bold text-slate-800 truncate mb-1">{spTen}</h3>
                        <div className="text-xs font-medium text-slate-500">Tỉ lệ size: <span className="text-slate-800 font-semibold">{tiLeSize}</span></div>
                      </div>
                      
                      <div className="flex items-center md:flex-col md:items-end gap-1.5 shrink-0 bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tổng SL cắt</span>
                        <div className="text-xl md:text-2xl font-black text-amber-600 font-mono">
                          {typeof tongSL === "number" ? tongSL.toLocaleString() : (tongSL || 0)} <span className="text-xs font-bold text-slate-500">SP</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* SƠ ĐỒ ÁO/QUẦN (PLT) - dùng chiều dài sơ đồ để tự tính định mức kg/SP */}
          <div className="order-2 bg-[#D9ECE8] p-5 rounded-lg border border-teal-300/80 shadow-sm mt-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-4 gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-teal-900 uppercase tracking-wide">Sơ đồ áo/quần (PLT)</h2>
                <a
                  href="/rap-so-do-plt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
                  title="Upload mẫu áo + rập gốc .PLT để tự tách mảnh phối (+0.7cm) và giác sơ đồ xuất .PLT"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Tách rập &amp; Giác .PLT
                </a>
                {isBo && <>
                  <button type="button" onClick={() => setLoaiSoDoPhoi("ao")} className={`px-2 py-1 rounded text-xs font-bold ${loaiSoDoPhoi === "ao" ? "bg-teal-700 text-white" : "bg-white text-teal-800 border border-teal-200"}`}>Phối áo</button>
                  <button type="button" onClick={() => setLoaiSoDoPhoi("quan")} className={`px-2 py-1 rounded text-xs font-bold ${loaiSoDoPhoi === "quan" ? "bg-teal-700 text-white" : "bg-white text-teal-800 border border-teal-200"}`}>Phối quần</button>
                  <button type="button" onClick={() => setLoaiSoDoPhoi("ca-hai")} className={`px-2 py-1 rounded text-xs font-bold ${loaiSoDoPhoi === "ca-hai" ? "bg-teal-700 text-white" : "bg-white text-teal-800 border border-teal-200"}`}>Phối áo và quần</button>
                  <button type="button" onClick={() => setLoaiSoDoPhoi("")} className={`px-2 py-1 rounded text-xs font-bold ${!loaiSoDoPhoi ? "bg-slate-600 text-white" : "bg-white text-slate-700 border border-slate-300"}`}>Mẫu trơn</button>
                </>}
              </div>
              <div className="flex items-center gap-2 bg-white/70 px-3 py-1.5 rounded-md border border-teal-200">
                <span className="text-sm font-bold text-teal-800">Phụ trách sơ đồ:</span>
                <div className="w-[200px]">
                  <SearchableSelectNhanSu 
                    value={phuTrachSoDo}
                    onChange={setPhuTrachSoDo}
                    options={nhanVienOptions}
                    placeholder="-- Chọn NV phụ trách --"
                  />
                </div>
              </div>
            </div>
            <div className={`grid grid-cols-1 ${isBo ? "md:grid-cols-2" : ""} gap-4`}>
              {/* Sơ đồ áo */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-2 gap-2">
                  <label className="text-sm font-bold text-slate-700 flex items-center gap-1.5"><Shirt className="w-4 h-4" /> Sơ đồ áo (PLT)</label>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <input type="text" inputMode="decimal" placeholder="Dài sơ đồ (cm)..." className="flex-1 min-w-0 w-full sm:w-40 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-violet-500" value={daiSoDoAo} onChange={e => setDaiSoDoAo(e.target.value)} />
                    <span className="px-2 py-1 rounded bg-violet-100 text-violet-800 text-xs font-bold whitespace-nowrap shrink-0">
                      {dinhMucAoTuDong ? dinhMucAoTuDong.toFixed(4) : "0"} kg/áo
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="file" accept="image/*" className="hidden" ref={imageAoRef} onChange={(e) => handleUploadSoDo(e, "anh-ao")} />
                <div
                  className="relative w-full h-40 bg-white border-2 border-dashed border-teal-300 rounded-lg cursor-pointer overflow-hidden group hover:border-teal-500 transition-colors flex items-center justify-center"
                  onClick={(e) => hinhAnhSoDoAo ? handlePreviewImage(e, hinhAnhSoDoAo) : imageAoRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void processSoDoFile(e.dataTransfer?.files?.[0], "anh-ao"); }}
                >
                  {hinhAnhSoDoAo ? <div className="relative w-full h-full flex items-center justify-center p-3"><img src={(() => { try { return JSON.parse(hinhAnhSoDoAo).url || hinhAnhSoDoAo; } catch { return hinhAnhSoDoAo; } })()} alt="Ảnh sơ đồ áo" className="w-full h-full object-contain" /><div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1"><button type="button" onClick={(e) => handlePreviewImage(e, hinhAnhSoDoAo)} className="px-2 py-1 text-xs font-bold text-blue-700 bg-blue-50 rounded">Xem</button><button type="button" onClick={(e) => handleDownloadSoDo(e, hinhAnhSoDoAo)} className="px-2 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 rounded">Tải về</button></div><button type="button" onClick={(e) => { e.stopPropagation(); setHinhAnhSoDoAo(""); if (imageAoRef.current) imageAoRef.current.value = ""; }} className="absolute top-2 right-2 px-2 py-1 text-xs font-bold text-red-600 bg-red-50 rounded">Xóa</button></div> : <div className="flex flex-col items-center opacity-60 group-hover:opacity-100"><UploadCloud className="w-8 h-8 mb-1 text-teal-600" /><span className="text-xs font-medium">Tải ảnh sơ đồ áo</span></div>}
                </div>
                <input type="file" accept=".plt,.zip" className="hidden" ref={fileAoRef} onChange={(e) => handleUploadSoDo(e, "ao")} />
                <div
                  className="relative w-full h-40 bg-white border-2 border-dashed border-teal-300 rounded-lg cursor-pointer overflow-hidden group hover:border-teal-500 transition-colors flex items-center justify-center"
                  onClick={() => !soDoAo && fileAoRef.current?.click()}
                >
                  {soDoAo ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                        <span className="text-sm font-medium text-slate-700 truncate max-w-[180px]">
                          {(() => { try { return JSON.parse(soDoAo).name; } catch { return "Sơ đồ áo"; } })()}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={(e) => handleDownloadSoDo(e, soDoAo)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                          <Download size={14} /> Tải
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); setSoDoAo(""); fileAoRef.current && (fileAoRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                          <X size={14} /> Xóa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                      <UploadCloud className="w-8 h-8 mb-1" />
                      <span className="text-xs font-medium text-center">Tải file sơ đồ áo<br/>(.plt, .zip)</span>
                    </div>
                  )}
                </div>
                </div>
              </div>

              {/* Sơ đồ quần - chỉ hiện khi loại SP là Bộ */}
              {isBo && (
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-2 gap-2">
                    <label className="text-sm font-bold text-slate-700 flex items-center gap-1.5"><Shirt className="w-4 h-4 rotate-180" /> Sơ đồ quần (PLT)</label>
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <input type="text" inputMode="decimal" placeholder="Dài sơ đồ (cm)..." className="flex-1 min-w-0 w-full sm:w-40 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-violet-500" value={daiSoDoQuan} onChange={e => setDaiSoDoQuan(e.target.value)} />
                      <span className="px-2 py-1 rounded bg-violet-100 text-violet-800 text-xs font-bold whitespace-nowrap shrink-0">
                        {dinhMucQuanTuDong ? dinhMucQuanTuDong.toFixed(4) : "0"} kg/quần
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="file" accept="image/*" className="hidden" ref={imageQuanRef} onChange={(e) => handleUploadSoDo(e, "anh-quan")} />
                  <div
                    className="relative w-full h-40 bg-white border-2 border-dashed border-teal-300 rounded-lg cursor-pointer overflow-hidden group hover:border-teal-500 transition-colors flex items-center justify-center"
                    onClick={(e) => hinhAnhSoDoQuan ? handlePreviewImage(e, hinhAnhSoDoQuan) : imageQuanRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void processSoDoFile(e.dataTransfer?.files?.[0], "anh-quan"); }}
                  >
                    {hinhAnhSoDoQuan ? <div className="relative w-full h-full flex items-center justify-center p-3"><img src={(() => { try { return JSON.parse(hinhAnhSoDoQuan).url || hinhAnhSoDoQuan; } catch { return hinhAnhSoDoQuan; } })()} alt="Ảnh sơ đồ quần" className="w-full h-full object-contain" /><div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1"><button type="button" onClick={(e) => handlePreviewImage(e, hinhAnhSoDoQuan)} className="px-2 py-1 text-xs font-bold text-blue-700 bg-blue-50 rounded">Xem</button><button type="button" onClick={(e) => handleDownloadSoDo(e, hinhAnhSoDoQuan)} className="px-2 py-1 text-xs font-bold text-emerald-700 bg-emerald-50 rounded">Tải về</button></div><button type="button" onClick={(e) => { e.stopPropagation(); setHinhAnhSoDoQuan(""); if (imageQuanRef.current) imageQuanRef.current.value = ""; }} className="absolute top-2 right-2 px-2 py-1 text-xs font-bold text-red-600 bg-red-50 rounded">Xóa</button></div> : <div className="flex flex-col items-center opacity-60 group-hover:opacity-100"><UploadCloud className="w-8 h-8 mb-1 text-teal-600" /><span className="text-xs font-medium">Tải ảnh sơ đồ quần</span></div>}
                  </div>
                  <input type="file" accept=".plt,.zip" className="hidden" ref={fileQuanRef} onChange={(e) => handleUploadSoDo(e, "quan")} />
                  <div
                    className="relative w-full h-40 bg-white border-2 border-dashed border-teal-300 rounded-lg cursor-pointer overflow-hidden group hover:border-teal-500 transition-colors flex items-center justify-center"
                    onClick={() => !soDoQuan && fileQuanRef.current?.click()}
                  >
                    {soDoQuan ? (
                      <div className="flex flex-col items-center gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                          <span className="text-sm font-medium text-slate-700 truncate max-w-[180px]">
                            {(() => { try { return JSON.parse(soDoQuan).name; } catch { return "Sơ đồ quần"; } })()}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={(e) => handleDownloadSoDo(e, soDoQuan)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                            <Download size={14} /> Tải
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); setSoDoQuan(""); fileQuanRef.current && (fileQuanRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                            <X size={14} /> Xóa
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                        <UploadCloud className="w-8 h-8 mb-1" />
                          <span className="text-xs font-medium text-center">Tải file sơ đồ quần<br/>(.plt, .zip)</span>
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              )}
            </div>
            {isBo && (dinhMucAoTuDong > 0 || dinhMucQuanTuDong > 0) && (
              <div className="mt-4 px-4 py-2.5 rounded-lg bg-violet-900 text-white flex items-center justify-between">
                <span className="text-sm font-bold uppercase tracking-wide">Định mức Bộ (kg/áo + kg/quần)</span>
                <span className="text-lg font-extrabold">{(dinhMucAoTuDong + dinhMucQuanTuDong).toFixed(4)} kg/bộ</span>
              </div>
            )}
          </div>

          {/* SƠ ĐỒ CẮT (MARKER) */}
          <div className={`${loaiSoDoPhoi ? "" : "hidden"} order-3 bg-[#DCEAF2] p-3.5 sm:p-5 rounded-xl border border-blue-300/80 shadow-sm mt-4 sm:mt-6`}>
             <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
               <h2 className="text-base sm:text-xl font-bold text-[#1E3A8A] uppercase tracking-wide">SƠ ĐỒ CẮT (MARKER)</h2>
               <div className="flex items-center gap-2 bg-blue-100/70 px-3 py-1.5 rounded-full">
                 <input type="checkbox" id="daCoSoDo" className="w-4 h-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500 cursor-pointer" checked={daCoSoDo} onChange={e => setDaCoSoDo(e.target.checked)} />
                 <label htmlFor="daCoSoDo" className="text-xs sm:text-sm font-bold text-[#1E3A8A] cursor-pointer">Đã có sơ đồ</label>
               </div>
             </div>
             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
               {/* Sơ đồ chính */}
               <div className="min-w-0">
                 <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-2 gap-2">
                     <label className="text-sm font-bold text-slate-700">Sơ đồ phối áo</label>
                   <div className="flex gap-2 w-full sm:w-auto">
                     <input type="text" placeholder="Khổ..." className="flex-1 min-w-0 sm:w-28 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-blue-500" value={khoSoDoChinh} onChange={e => setKhoSoDoChinh(e.target.value)} />
                     <input type="text" placeholder="Dài..." className="flex-1 min-w-0 sm:w-28 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-blue-500" value={daiSoDoChinh} onChange={e => setDaiSoDoChinh(e.target.value)} />
                   </div>
                 </div>
                 <div className="grid grid-cols-2 gap-2 mt-2">
                   {/* File Sơ đồ */}
                   <div>
                     <input type="file" className="hidden" ref={fileChinhRef} onChange={(e) => handleUploadSoDo(e, "chinh")} />
                     <div 
                       className="relative w-full h-24 bg-white border-2 border-dashed border-slate-300 rounded cursor-pointer overflow-hidden group hover:border-blue-500 transition-colors flex items-center justify-center"
                       onClick={() => !soDoChinh && fileChinhRef.current?.click()}
                     >
                       {soDoChinh ? (
                         <div className="flex flex-col items-center gap-2">
                           <div className="flex items-center gap-2">
                             <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                             <span className="text-sm font-medium text-slate-700 truncate max-w-[120px]">
                               {(() => { try { return JSON.parse(soDoChinh).name; } catch { return "Sơ đồ"; } })()}
                             </span>
                           </div>
                           <div className="flex gap-2">
                             <button onClick={(e) => handleDownloadSoDo(e, soDoChinh)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                               <Download size={14} /> Tải
                             </button>
                             <button onClick={(e) => { e.stopPropagation(); setSoDoChinh(""); fileChinhRef.current && (fileChinhRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                               <X size={14} /> Xóa
                             </button>
                           </div>
                         </div>
                       ) : (
                         <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                           <UploadCloud className="w-8 h-8 mb-1" />
                           <span className="text-xs font-medium text-center">Tải lên file sơ đồ<br/>(PLT/ZIP)</span>
                         </div>
                       )}
                     </div>
                   </div>
                   
                   {/* File PDF xem trước */}
                   <div>
                     <input type="file" accept=".pdf" className="hidden" ref={filePdfChinhRef} onChange={(e) => handleUploadSoDo(e, "pdf-chinh")} />
                     <div 
                       className="relative w-full h-24 bg-white border-2 border-dashed border-slate-300 rounded cursor-pointer overflow-hidden group hover:border-blue-500 transition-colors flex items-center justify-center"
                       onClick={() => !pdfSoDoChinh && filePdfChinhRef.current?.click()}
                     >
                       {pdfSoDoChinh ? (
                         <div className="flex flex-col items-center gap-2">
                           <div className="flex items-center gap-2">
                             <CheckCircle2 className="w-6 h-6 text-red-500" />
                             <span className="text-sm font-medium text-slate-700 truncate max-w-[120px]">
                               {(() => { try { return JSON.parse(pdfSoDoChinh).name; } catch { return "File PDF"; } })()}
                             </span>
                           </div>
                           <div className="flex gap-2">
                             <button onClick={(e) => handlePreviewPDF(e, pdfSoDoChinh)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                               <Eye size={14} /> Xem
                             </button>
                             <button onClick={(e) => handleDownloadSoDo(e, pdfSoDoChinh)} className="flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-800 bg-emerald-50 px-2 py-1 rounded">
                               <Download size={14} /> Tải
                             </button>
                             <button onClick={(e) => { e.stopPropagation(); setPdfSoDoChinh(""); filePdfChinhRef.current && (filePdfChinhRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                               <X size={14} /> Xóa
                             </button>
                           </div>
                         </div>
                       ) : (
                         <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                           <UploadCloud className="w-8 h-8 mb-1" />
                           <span className="text-xs font-medium text-center">Upload PDF<br/>xem trước</span>
                         </div>
                       )}
                     </div>
                   </div>
                 </div>
                 <div className="mt-2">
                    <textarea rows={2} placeholder="Ghi chú sơ đồ chính (dành cho cắt may)..." className="w-full px-3 py-2 bg-white border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all resize-y" value={ghiChuSoDoChinh} onChange={e => setGhiChuSoDoChinh(e.target.value)} />
                  </div>
               </div>
               
               {/* Sơ đồ phối */}
               <div>
                 <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-2 gap-2">
                   <label className="text-sm font-bold text-slate-700">Sơ đồ phối quần</label>
                   <div className={`${loaiSoDoPhoi ? "flex" : "hidden"} gap-2`}>
                     <input type="text" placeholder="Khổ..." className="w-28 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-blue-500" value={khoSoDoPhoi} onChange={e => setKhoSoDoPhoi(e.target.value)} />
                     <input type="text" placeholder="Dài..." className="w-28 px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:ring-1 focus:ring-blue-500" value={daiSoDoPhoi} onChange={e => setDaiSoDoPhoi(e.target.value)} />
                   </div>
                 </div>
                 <div className={`${loaiSoDoPhoi ? "grid" : "hidden"} grid-cols-2 gap-2 mt-2`}>
                   {/* File Sơ đồ phối */}
                   <div>
                     <input type="file" className="hidden" ref={filePhoiRef} onChange={(e) => handleUploadSoDo(e, "phoi")} />
                     <div 
                       className="relative w-full h-24 bg-white border-2 border-dashed border-slate-300 rounded cursor-pointer overflow-hidden group hover:border-blue-500 transition-colors flex items-center justify-center"
                       onClick={() => !activeSoDoPhoi && filePhoiRef.current?.click()}
                     >
                       {activeSoDoPhoi ? (
                         <div className="flex flex-col items-center gap-2">
                           <div className="flex items-center gap-2">
                             <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                             <span className="text-sm font-medium text-slate-700 truncate max-w-[120px]">
                               {(() => { try { return JSON.parse(activeSoDoPhoi).name; } catch { return `Sơ đồ phối ${loaiSoDoPhoi}`; } })()}
                             </span>
                           </div>
                           <div className="flex gap-2">
                             <button onClick={(e) => handleDownloadSoDo(e, activeSoDoPhoi)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                               <Download size={14} /> Tải
                             </button>
                             <button onClick={(e) => { e.stopPropagation(); if (loaiSoDoPhoi === "ao") setSoDoPhoiAo(""); else setSoDoPhoiQuan(""); filePhoiRef.current && (filePhoiRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                               <X size={14} /> Xóa
                             </button>
                           </div>
                         </div>
                       ) : (
                         <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                           <UploadCloud className="w-8 h-8 mb-1" />
                           <span className="text-xs font-medium text-center">Tải lên file sơ đồ<br/>(PLT/ZIP)</span>
                         </div>
                       )}
                     </div>
                   </div>

                   {/* File PDF phối xem trước */}
                   <div>
                     <input type="file" accept=".pdf" className="hidden" ref={filePdfPhoiRef} onChange={(e) => handleUploadSoDo(e, "pdf-phoi")} />
                     <div 
                       className="relative w-full h-24 bg-white border-2 border-dashed border-slate-300 rounded cursor-pointer overflow-hidden group hover:border-blue-500 transition-colors flex items-center justify-center"
                       onClick={() => !pdfSoDoPhoi && filePdfPhoiRef.current?.click()}
                     >
                       {pdfSoDoPhoi ? (
                         <div className="flex flex-col items-center gap-2">
                           <div className="flex items-center gap-2">
                             <CheckCircle2 className="w-6 h-6 text-red-500" />
                             <span className="text-sm font-medium text-slate-700 truncate max-w-[120px]">
                               {(() => { try { return JSON.parse(pdfSoDoPhoi).name; } catch { return "File PDF"; } })()}
                             </span>
                           </div>
                           <div className="flex gap-2">
                             <button onClick={(e) => handlePreviewPDF(e, pdfSoDoPhoi)} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded">
                               <Eye size={14} /> Xem
                             </button>
                             <button onClick={(e) => handleDownloadSoDo(e, pdfSoDoPhoi)} className="flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-800 bg-emerald-50 px-2 py-1 rounded">
                               <Download size={14} /> Tải
                             </button>
                             <button onClick={(e) => { e.stopPropagation(); setPdfSoDoPhoi(""); filePdfPhoiRef.current && (filePdfPhoiRef.current.value = ""); }} className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800 bg-red-50 px-2 py-1 rounded">
                               <X size={14} /> Xóa
                             </button>
                           </div>
                         </div>
                       ) : (
                         <div className="flex flex-col items-center opacity-60 group-hover:opacity-100 transition-opacity text-slate-500">
                           <UploadCloud className="w-8 h-8 mb-1" />
                           <span className="text-xs font-medium text-center">Upload PDF<br/>xem trước</span>
                         </div>
                       )}
                     </div>
                   </div>
                 </div>
                  <div className={`${loaiSoDoPhoi ? "block" : "hidden"} mt-2`}>
                    <textarea rows={2} placeholder="Ghi chú sơ đồ phối (dành cho cắt may)..." className="w-full px-3 py-2 bg-white border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all resize-y" value={ghiChuSoDoPhoi} onChange={e => setGhiChuSoDoPhoi(e.target.value)} />
                  </div>
               </div>
             </div>
          </div>

          <div className="order-3 bg-white p-4 rounded-lg border border-orange-200 shadow-sm mt-6">
            <label className="text-sm font-bold text-slate-700 block mb-2">Công đoạn In / Thêu / Dập</label>
            <select
              className="w-full md:max-w-md px-3 py-2 border border-orange-300 rounded bg-white text-sm font-semibold text-orange-900"
              value={congDoanInTheu}
              onChange={e => handleSelectInTheu(e.target.value as InTheuOption | "")}
            >
              <option value="">-- Không thực hiện In/Thêu/Dập --</option>
              {IN_THEU_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>

          {/* TÀI LIỆU IN/THÊU (MẪU) */}
          <div className={`order-3 bg-[#F8E6D2] p-5 rounded-lg border border-orange-300/80 shadow-sm mt-6 ${hasInTheuStage ? "" : "hidden"}`}>
            <h2 className="text-xl font-bold text-orange-900 uppercase tracking-wide mb-4">Tài liệu In/Thêu (Mẫu)</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Hình ảnh mẫu In/Thêu */}
              <div>
                <label className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-1.5">🖼️ Hình ảnh mẫu In/Thêu <span className="text-xs font-normal text-orange-700">(Kéo thả ảnh, không giới hạn dung lượng)</span></label>
                <input type="file" accept=".jpg,.jpeg,.png,.webp,.svg,image/*" className="hidden" ref={fileInTheuAnhRef} onChange={(e) => { void handleUploadSoDo(e, "in-theu-anh"); e.target.value = ""; }} />
                <DropImageZone
                  onFiles={(files) => {
                    const f = files[0];
                    if (f) void processSoDoFile(f, "in-theu-anh");
                  }}
                  dropLabel="Thả ảnh mẫu In/Thêu vào đây"
                >
                <div
                  className="relative w-full min-h-[220px] p-3.5 bg-orange-50/50 border-2 border-dashed border-orange-300 rounded-lg cursor-pointer group hover:border-orange-500 hover:bg-orange-50/80 transition-all flex flex-col items-center justify-center"
                  onClick={(e) => hinhMauInTheu ? handlePreviewImage(e, hinhMauInTheu) : fileInTheuAnhRef.current?.click()}
                >
                  {hinhMauInTheu ? (
                    (() => {
                      let url = "";
                      let name = "Hình mẫu In/Thêu";
                      const trimmed = (hinhMauInTheu || "").trim();
                      if (trimmed.startsWith("/") || trimmed.startsWith("http") || trimmed.startsWith("data:")) {
                        url = trimmed;
                        name = trimmed.startsWith("data:") ? "hinh_mau_in_theu.png" : (trimmed.split("/").pop() || "Hình mẫu In/Thêu");
                      } else {
                        try {
                          const parsed = JSON.parse(hinhMauInTheu);
                          url = parsed.url || hinhMauInTheu;
                          name = parsed.name || "Hình mẫu In/Thêu";
                        } catch {
                          url = hinhMauInTheu;
                        }
                      }
                      return (
                        <div className="flex flex-col items-center justify-center gap-2.5 w-full">
                          {/* Ảnh lớn hơn rõ nét, hover zoom nhẹ */}
                          <div className="relative group/img flex items-center justify-center">
                            <img
                              src={url}
                              alt="Ảnh mẫu In/Thêu"
                              className="h-28 sm:h-32 max-h-36 max-w-full object-contain rounded-md border border-orange-200 bg-white p-1.5 shadow-sm hover:scale-105 transition-transform"
                            />
                          </div>

                          {/* Tên file & badge trạng thái */}
                          <div className="flex items-center gap-1.5 max-w-[90%] px-2.5 py-0.5 bg-white/90 border border-orange-200 rounded-full shadow-xs">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="text-xs font-medium text-slate-700 truncate max-w-[200px]" title={name}>
                              {name}
                            </span>
                          </div>

                          {/* Bộ nút thao tác: Xem, Tải, Đổi ảnh, Xóa - KHÔNG BAO GIỜ BỊ CHE */}
                          <div className="flex items-center gap-1.5 flex-wrap justify-center mt-1">
                            <button
                              type="button"
                              onClick={(e) => handlePreviewImage(e, hinhMauInTheu)}
                              className="flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 bg-blue-100/90 hover:bg-blue-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Xem phóng to ảnh"
                            >
                              <Eye size={14} /> Xem
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleDownloadSoDo(e, hinhMauInTheu)}
                              className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-100/90 hover:bg-emerald-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Tải ảnh về máy"
                            >
                              <Download size={14} /> Tải
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                fileInTheuAnhRef.current?.click();
                              }}
                              className="flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-100/90 hover:bg-amber-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Tải lên ảnh khác thay thế"
                            >
                              <UploadCloud size={14} /> Đổi ảnh
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setHinhMauInTheu("");
                                if (fileInTheuAnhRef.current) fileInTheuAnhRef.current.value = "";
                              }}
                              className="flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 bg-red-100/90 hover:bg-red-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Xóa ảnh mẫu"
                            >
                              <Trash2 size={14} /> Xóa
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex flex-col items-center justify-center py-6 text-orange-600/80 group-hover:text-orange-700 transition-colors">
                      <div className="w-12 h-12 rounded-full bg-orange-100/80 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform shadow-xs">
                        <UploadCloud className="w-6 h-6 text-orange-600" />
                      </div>
                      <span className="text-sm font-bold text-slate-700">Tải lên hình ảnh mẫu</span>
                      <span className="text-xs text-slate-500 mt-1">Hỗ trợ JPG, PNG, WebP (kéo thả hoặc nhấp chọn · không giới hạn dung lượng)</span>
                    </div>
                  )}
                </div>
                </DropImageZone>
              </div>

              {/* File gốc In/Thêu */}
              <div>
                <label className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-1.5">📄 File gốc In/Thêu</label>
                <input type="file" accept=".pdf,.ai,.cdr,.psd,.svg" className="hidden" ref={fileInTheuFileRef} onChange={(e) => handleUploadSoDo(e, "in-theu-file")} />
                <div
                  className="relative w-full min-h-[220px] p-3.5 bg-white border-2 border-dashed border-slate-300 rounded-lg cursor-pointer group hover:border-orange-500 hover:bg-orange-50/20 transition-all flex flex-col items-center justify-center"
                  onClick={() => !fileGocInTheu && fileInTheuFileRef.current?.click()}
                >
                  {fileGocInTheu ? (
                    (() => {
                      let fileName = "File gốc In/Thêu";
                      try {
                        const parsed = JSON.parse(fileGocInTheu);
                        fileName = parsed.name || "File gốc In/Thêu";
                      } catch {
                        fileName = fileGocInTheu.split("/").pop() || "File gốc In/Thêu";
                      }
                      return (
                        <div className="flex flex-col items-center justify-center gap-2.5 w-full">
                          <div className="w-16 h-16 rounded-xl bg-orange-100/80 border border-orange-200 flex items-center justify-center shadow-xs">
                            <Package className="w-8 h-8 text-orange-600" />
                          </div>
                          <div className="flex items-center gap-1.5 max-w-[90%] px-2.5 py-0.5 bg-slate-100 border border-slate-200 rounded-full shadow-xs">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="text-xs font-medium text-slate-700 truncate max-w-[200px]" title={fileName}>
                              {fileName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap justify-center mt-1">
                            <button
                              type="button"
                              onClick={(e) => handleDownloadSoDo(e, fileGocInTheu)}
                              className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-100/90 hover:bg-emerald-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Tải file về máy"
                            >
                              <Download size={14} /> Tải file
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                fileInTheuFileRef.current?.click();
                              }}
                              className="flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-900 bg-amber-100/90 hover:bg-amber-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Tải lên file khác thay thế"
                            >
                              <UploadCloud size={14} /> Đổi file
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFileGocInTheu("");
                                if (fileInTheuFileRef.current) fileInTheuFileRef.current.value = "";
                              }}
                              className="flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 bg-red-100/90 hover:bg-red-200 px-2.5 py-1.5 rounded-md shadow-xs transition-colors"
                              title="Xóa file"
                            >
                              <Trash2 size={14} /> Xóa
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex flex-col items-center justify-center py-6 text-slate-500 group-hover:text-orange-600 transition-colors">
                      <div className="w-12 h-12 rounded-full bg-slate-100 group-hover:bg-orange-100/80 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform shadow-xs">
                        <UploadCloud className="w-6 h-6 text-slate-500 group-hover:text-orange-600" />
                      </div>
                      <span className="text-sm font-bold text-slate-700">Tải lên file thiết kế gốc</span>
                      <span className="text-xs text-slate-500 mt-1">Hỗ trợ PDF, AI, CDR, PSD (nhấp để chọn file)</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-3">
              <textarea rows={2} placeholder="Nhập ghi chú cho bên in/thêu (vd: kích thước, vị trí in, màu in, chất liệu)..." className="w-full px-3 py-2 bg-white border border-slate-300 rounded text-sm focus:ring-2 focus:ring-orange-500 focus:border-orange-500 outline-none transition-all resize-y" value={ghiChuInTheu} onChange={e => setGhiChuInTheu(e.target.value)} />
            </div>

            {/* THÔNG TIN GIA CÔNG IN/THÊU */}
            <div className="mt-4 pt-4 border-t border-orange-200/50">
              {(() => {
                const pcList = (Array.isArray(phanCong) ? phanCong : []) as any[];
                const isBoScope =
                  Boolean(loaiSP?.toLowerCase().includes("bo")) ||
                  (pcList.some(isMayAoStageEntry) && pcList.some(isMayQuanStageEntry));
                const loaiSPForOutsource = isBoScope && !loaiSP?.toLowerCase().includes("bo") ? "BoCoTron" : loaiSP;
                return (
              <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center">
                {isBoScope && (
                  <div className="flex items-center gap-4 bg-white px-3 py-1.5 rounded-md border border-orange-200 shrink-0">
                    <span className="text-sm font-bold text-orange-800">In/Thêu cho:</span>
                    {(
                      [
                        { value: "bo", label: "Nguyên bộ", id: "in_theu", suffix: "" },
                        { value: "ao", label: "Chỉ Áo", id: "in_theu_ao", suffix: " Áo" },
                        { value: "quan", label: "Chỉ Quần", id: "in_theu_quan", suffix: " Quần" },
                      ] as const
                    ).map((opt) => (
                      <label key={opt.value} className="flex items-center gap-1.5 text-sm cursor-pointer font-medium">
                        <input
                          type="radio"
                          name="loaiInTheu"
                          checked={loaiInTheu === opt.value}
                          onChange={() => {
                            autoAppliedStageTemplateRef.current = false;
                            userEditedPhanCongRef.current = true;
                            setLoaiInTheu(opt.value);
                            setPhanCong(p => {
                              const next = [...(p as any[])];
                              const idx = next.findIndex(k => isInTheuStageEntry(k));
                              const baseName = congDoanInTheu || "In/Thêu";
                              if (idx >= 0) {
                                next[idx] = {
                                  ...next[idx],
                                  id: opt.id,
                                  tenCongDoan: `${baseName}${opt.suffix}`,
                                };
                              }
                              return next as any;
                            });
                          }}
                        />{" "}
                        {opt.label}
                      </label>
                    ))}
                  </div>
                )}
                
                <div className="flex-1 bg-orange-50 border-2 border-orange-300 p-3 rounded-lg grid grid-cols-1 md:grid-cols-[auto_1fr_auto] items-start md:items-center gap-3 shadow-sm w-full min-w-0">
                  <span className="text-sm font-black text-orange-800 whitespace-nowrap shrink-0">
                    GIA CÔNG IN/THÊU{isBoScope ? (loaiInTheu === "ao" ? " ÁO:" : loaiInTheu === "quan" ? " QUẦN:" : ":") : ":"}
                  </span>
                  {(() => {
                    const inTheuCurrent =
                      visiblePhanCong.find(k => isInTheuStageEntry(k)) ||
                      ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isInTheuStageEntry(k));
                    const inTheuOpts = getDoiTuongOptions(congDoanInTheu || "In/Thêu", loaiSPForOutsource, nhanVienOptions, mergedDoiTacList, partnerQuotaByCode, quotaMonthLabel);
                    return (
                      <SearchableAssigneeSelect
                        tone="orange"
                        ariaLabel="Chọn xưởng In/Thêu"
                        value={inTheuCurrent?.nguoiMa || ""}
                        fallbackLabel={inTheuCurrent?.nguoiTen || inTheuCurrent?.nguoiMa}
                        options={inTheuOpts}
                        onChange={(selectedVal) => {
                          autoAppliedStageTemplateRef.current = false;
                          userEditedPhanCongRef.current = true;
                          if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                          const nv = nhanVienOptions.find(n => n.ma === selectedVal);
                          const dt = mergedDoiTacList.find(d => d.ma === selectedVal);
                          const selectedTen = selectedVal ? (nv?.ten || dt?.tenDonVi || selectedVal) : "";
                          const activeType = congDoanInTheu || (selectedVal ? "In" : "");
                          if (selectedVal && !congDoanInTheu) {
                            setCongDoanInTheu("In");
                          }
                          setPhanCong(p =>
                            upsertOutsourceStageInPhanCong(
                              p,
                              "in_theu",
                              {
                                nguoiMa: selectedVal,
                                nguoiTen: selectedTen,
                                inTheuType: activeType || "In",
                                loaiInTheu,
                              },
                              loaiSPForOutsource
                            )
                          );
                        }}
                      />
                    );
                  })()}
                  <div className="flex items-center gap-1 w-full md:w-auto">
                    <span className="text-xs font-bold text-orange-700">Đơn giá:</span>
                    <input 
                      type="number" min={0}
                      placeholder="0" 
                      className="w-full md:w-28 px-2 py-1.5 border border-orange-300 rounded text-sm text-right font-bold tabular-nums text-orange-900"
                      value={(
                        visiblePhanCong.find(k => isInTheuStageEntry(k)) ||
                        ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isInTheuStageEntry(k))
                      )?.donGia || ""}
                      onChange={e => {
                        autoAppliedStageTemplateRef.current = false;
                        userEditedPhanCongRef.current = true;
                        if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                        const val = parseInt(e.target.value) || 0;
                        const activeType = congDoanInTheu || (val > 0 ? "In" : "");
                        if (val > 0 && !congDoanInTheu) {
                          setCongDoanInTheu("In");
                        }
                        setPhanCong(p =>
                          upsertOutsourceStageInPhanCong(
                            p,
                            "in_theu",
                            {
                              donGia: val,
                              inTheuType: activeType || "In",
                              loaiInTheu,
                            },
                            loaiSPForOutsource
                          )
                        );
                      }}
                    />
                    <span className="text-xs font-bold text-orange-700">đ</span>
                  </div>
                </div>
              </div>
                );
              })()}
            </div>
          </div>

          {/* KHỐI 2: MÀU SẮC, VẢI, NGUYÊN PHỤ LIỆU */}
          <div className="order-4 bg-[#2B7770] p-2.5 sm:p-5 rounded-lg border border-[#1B625F] shadow-sm">
            <div className="flex justify-between items-center mb-4">
               <h2 className="text-xl font-bold text-white uppercase tracking-wide">MÀU SẮC, VẢI & CHIA SIZE</h2>
               <div className="flex items-center gap-2">
                 <label className="text-sm font-bold text-white">Số màu vải cắt:</label>
                 <input
                   type="number"
                   className="w-16 px-2 py-1 text-center rounded border border-white font-bold text-slate-900 bg-white"
                   value={soMau}
                   onChange={e => {
                     const newSoMau = Math.max(1, parseInt(e.target.value) || 1);
                     setSoMau(newSoMau);
                     setDsMau(prev => {
                       if (prev.length === newSoMau) return prev;
                       if (prev.length < newSoMau) {
                         const dinhMucMacDinh = dinhMucAoTuDong ? Math.round(dinhMucAoTuDong * 10000) / 10000 : 0.25;
                         const dinhMucQuanMacDinh = dinhMucQuanTuDong ? Math.round(dinhMucQuanTuDong * 10000) / 10000 : undefined;
                         const extra = Array.from({ length: newSoMau - prev.length }).map(() => ({
                           ten: "", maSKU: "", maVai: "", dinhMuc: dinhMucMacDinh, dinhMucQuan: dinhMucQuanMacDinh, slDuKien: 0, ghiChu: "", img: "", phanBoSize: []
                         }));
                         return [...prev, ...extra];
                       }
                       return prev.slice(0, newSoMau);
                     });
                   }}
                 />
               </div>
            </div>

            {/* THÔNG TIN GIA CÔNG MAY (ÁO / QUẦN) */}
            <div className="flex flex-col md:flex-row gap-4 mb-4">
              {/* Box Áo (Ẩn khi Phân loại SP là Quần) */}
              {!isQuanOnlyProduct(loaiSP) && (
              <div className="flex-1 bg-emerald-50/80 border-2 border-emerald-400 p-3 rounded-lg grid grid-cols-1 md:grid-cols-[auto_1fr_auto] items-start md:items-center gap-3 shadow-sm min-w-0">
                <span className="text-sm font-black text-emerald-800 whitespace-nowrap shrink-0">GIA CÔNG ÁO:</span>
                {(() => {
                  const mayAoCurrent =
                    visiblePhanCong.find(k => isMayAoStageEntry(k)) ||
                    ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isMayAoStageEntry(k));
                  const mayAoOpts = getDoiTuongOptions("May Áo", loaiSP, nhanVienOptions, mergedDoiTacList, partnerQuotaByCode, quotaMonthLabel);
                  return (
                    <SearchableAssigneeSelect
                      tone="emerald"
                      ariaLabel="Chọn xưởng gia công áo"
                      value={mayAoCurrent?.nguoiMa || ""}
                      fallbackLabel={mayAoCurrent?.nguoiTen || mayAoCurrent?.nguoiMa}
                      options={mayAoOpts}
                      onChange={(selectedVal) => {
                        autoAppliedStageTemplateRef.current = false;
                        userEditedPhanCongRef.current = true;
                        if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                        const nv = nhanVienOptions.find(n => n.ma === selectedVal);
                        const dt = mergedDoiTacList.find(d => d.ma === selectedVal);
                        const ten = selectedVal ? (nv?.ten || dt?.tenDonVi || selectedVal) : "";
                        setPhanCong(p =>
                          upsertOutsourceStageInPhanCong(
                            p,
                            "may_ao",
                            { nguoiMa: selectedVal, nguoiTen: ten },
                            loaiSP
                          )
                        );
                      }}
                    />
                  );
                })()}
                <div className="flex items-center gap-1 w-full md:w-auto">
                  <span className="text-xs font-bold text-emerald-700">Đơn giá:</span>
                  <input 
                    type="number" min={0}
                    placeholder="0" 
                    className="w-full md:w-24 px-2 py-1 border border-emerald-300 rounded text-sm bg-white text-right font-bold text-emerald-900 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    value={(
                      visiblePhanCong.find(k => isMayAoStageEntry(k)) ||
                      ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isMayAoStageEntry(k))
                    )?.donGia || ""}
                    onChange={e => {
                      autoAppliedStageTemplateRef.current = false;
                      userEditedPhanCongRef.current = true;
                      if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                      const val = parseInt(e.target.value) || 0;
                      setPhanCong(p =>
                        upsertOutsourceStageInPhanCong(p, "may_ao", { donGia: val }, loaiSP)
                      );
                    }}
                  />
                  <span className="text-xs font-bold text-emerald-700">đ</span>
                </div>
              </div>
              )}

              {/* Box Quần (Hiện khi là hàng Bộ hoặc Phân loại SP là Quần) */}
              {(loaiSP?.toLowerCase().includes("bo") || isQuanOnlyProduct(loaiSP)) && (
                <div className="flex-1 bg-emerald-50/80 border-2 border-emerald-400 p-3 rounded-lg grid grid-cols-1 md:grid-cols-[auto_1fr_auto] items-start md:items-center gap-3 shadow-sm min-w-0">
                  <span className="text-sm font-black text-emerald-800 whitespace-nowrap shrink-0">GIA CÔNG QUẦN:</span>
                  {(() => {
                    const mayQuanCurrent =
                      visiblePhanCong.find(k => isMayQuanStageEntry(k)) ||
                      ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isMayQuanStageEntry(k));
                    const mayQuanOpts = getDoiTuongOptions("May Quần", loaiSP, nhanVienOptions, mergedDoiTacList, partnerQuotaByCode, quotaMonthLabel);
                    return (
                      <SearchableAssigneeSelect
                        tone="emerald"
                        ariaLabel="Chọn xưởng gia công quần"
                        value={mayQuanCurrent?.nguoiMa || ""}
                        fallbackLabel={mayQuanCurrent?.nguoiTen || mayQuanCurrent?.nguoiMa}
                        options={mayQuanOpts}
                        onChange={(selectedVal) => {
                          autoAppliedStageTemplateRef.current = false;
                          userEditedPhanCongRef.current = true;
                          if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                          const nv = nhanVienOptions.find(n => n.ma === selectedVal);
                          const dt = mergedDoiTacList.find(d => d.ma === selectedVal);
                          const ten = selectedVal ? (nv?.ten || dt?.tenDonVi || selectedVal) : "";
                          setPhanCong(p =>
                            upsertOutsourceStageInPhanCong(
                              p,
                              "may_quan",
                              { nguoiMa: selectedVal, nguoiTen: ten },
                              loaiSP
                            )
                          );
                        }}
                      />
                    );
                  })()}
                  <div className="flex items-center gap-1 w-full md:w-auto">
                    <span className="text-xs font-bold text-emerald-700">Đơn giá thực tế:</span>
                    <input 
                      type="number" min={0}
                      placeholder="0" 
                      className="w-full md:w-28 px-2 py-1.5 border border-emerald-300 rounded text-sm text-right font-bold tabular-nums text-emerald-900"
                      value={(
                        visiblePhanCong.find(k => isMayQuanStageEntry(k)) ||
                        ((Array.isArray(phanCong) ? phanCong : []) as any[]).find(k => isMayQuanStageEntry(k))
                      )?.donGia || ""}
                      onChange={e => {
                        autoAppliedStageTemplateRef.current = false;
                        userEditedPhanCongRef.current = true;
                        if (!mauCongDoan) userEditedOutsourceManuallyRef.current = true;
                        const val = parseInt(e.target.value) || 0;
                        setPhanCong(p =>
                          upsertOutsourceStageInPhanCong(p, "may_quan", { donGia: val }, loaiSP)
                        );
                      }}
                    />
                    <span className="text-xs font-bold text-emerald-700">đ</span>
                  </div>
                </div>
              )}
            </div>

            {/* Grid Thẻ Màu Sắc */}
            <div className="grid grid-cols-1 gap-4 md:gap-6 mb-6">
              {dsMau.map((mau, idx) => {
                const isBo = loaiSP?.toLowerCase().includes("bo");
                const isQuanOnly = isQuanOnlyProduct(loaiSP);
                const accent = MAU_CARD_ACCENT[idx % MAU_CARD_ACCENT.length];
                return (
                <div key={idx} className={`bg-[#D7ECE7] ${accent.ring} w-full min-w-0 rounded-lg shadow-md p-2 sm:p-3 md:p-5 grid grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)] gap-3 md:gap-5 border border-[#A6CEC3] border-l-4 border-l-[#2B4C3E] focus-within:ring-2 transition-shadow`}>

                  {/* Left: Image */}
                  <div className="w-full md:w-[280px] shrink-0 flex flex-col gap-3 rounded-lg border-2 border-blue-300 bg-white/95 p-2 shadow-sm">
                    <div className="flex items-center justify-between gap-2 border-b border-blue-300 pb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${accent.badge} text-white text-xs font-black shrink-0`}>{idx + 1}</span>
                        <span className="text-sm font-bold text-blue-800 uppercase tracking-wide truncate">{isQuanOnly ? "Ảnh màu quần" : "Ảnh màu áo"}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePasteColorFromClipboardButton(idx, "ao")}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold shadow-xs transition-colors shrink-0"
                        title="Dán nhanh ảnh vừa Copy từ Zalo (không cần lưu về máy)"
                      >
                        <ClipboardPaste className="w-3 h-3" />
                        Dán ảnh Zalo
                      </button>
                    </div>
                    <input
                      type="text"
                      className="w-full px-2 py-1.5 border border-slate-200 text-sm rounded font-bold"
                      placeholder="Tên màu..."
                      value={mau.ten}
                      onChange={(e) => {
                        const next = [...dsMau]; next[idx].ten = e.target.value; setDsMau(next);
                      }}
                    />
                    <div className="grid grid-cols-1 gap-2">
                      {/* Ảnh mẫu ÁO (hàng Bộ hiển thị cạnh ảnh QUẦN) */}
                      <div
                        tabIndex={0}
                        className={`relative w-full aspect-[3/4] md:w-[240px] md:h-[320px] max-w-full mx-auto bg-white border-2 border-dashed rounded-lg cursor-pointer group hover:border-blue-500 transition-colors flex items-center justify-center z-10 hover:z-50 overflow-hidden shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                          activePasteSlot?.idx === idx && activePasteSlot?.phan === "ao"
                            ? "border-blue-600 ring-2 ring-blue-300"
                            : "border-blue-300"
                        }`}
                        onClick={() => handleColorImageUpload(idx, "ao")}
                        onMouseEnter={() => updateActivePasteSlot({ idx, phan: "ao" })}
                        onMouseLeave={() => {
                          if (activePasteSlotRef.current?.idx === idx && activePasteSlotRef.current?.phan === "ao") {
                            updateActivePasteSlot(null);
                          }
                        }}
                        onFocus={() => updateActivePasteSlot({ idx, phan: "ao" })}
                        onPaste={(e) => handleZoneClipboardPaste(idx, "ao", e)}
                        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const f = e.dataTransfer?.files?.[0];
                          if (f && f.type.startsWith("image/")) void uploadColorImageFile(idx, "ao", f);
                        }}
                        title="Rê chuột vào đây nhấn Ctrl+V (từ Zalo), kéo thả hoặc bấm để tải ảnh màu áo"
                      >
                        {uploadingColor?.idx === idx && uploadingColor?.phan === "ao" && (
                          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-2xs flex flex-col items-center justify-center rounded-lg z-30 pointer-events-none">
                            <div className="w-8 h-8 border-3 border-white/30 border-t-white rounded-full animate-spin mb-1.5" />
                            <span className="text-xs font-bold text-white">Đang tải ảnh...</span>
                          </div>
                        )}
                        {analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "ao" && uploadingColor?.idx !== idx && (
                          <div className="absolute top-2 inset-x-2 bg-indigo-700/90 text-white text-[10px] font-bold px-2 py-1 rounded-md flex items-center justify-center gap-1.5 z-30 pointer-events-none shadow">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Đang nhận diện màu Kho Vải...</span>
                          </div>
                        )}
                        {mau.img ? (
                          <>
                            <img src={mau.img} alt={`Ảnh màu áo ${mau.ten || idx + 1}`} className="w-full h-full object-cover object-top rounded-lg group-hover:scale-[1.75] transition-transform duration-300 group-hover:shadow-2xl origin-center" style={{ imageRendering: "-webkit-optimize-contrast" }} />
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-bold">{isBo ? "ÁO" : "MẪU"}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDsMau(prev => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], img: "" };
                                  return next;
                                });
                                setColorDetectSuggestionBySlot((prev) => {
                                  const next = { ...prev };
                                  delete next[`${idx}-ao`];
                                  return next;
                                });
                                toast.info("Đã gỡ ảnh màu áo");
                              }}
                              className="absolute top-1 right-1 p-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white shadow-md z-20 transition-all opacity-80 hover:opacity-100"
                              title="Xoá ảnh này"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                            <span className="absolute bottom-0 inset-x-0 py-1 bg-black/60 text-white text-[10px] font-bold text-center opacity-0 group-hover:opacity-100 transition-opacity">
                              Bấm chọn file hoặc Ctrl+V thay ảnh {isBo ? "ÁO" : ""}
                            </span>
                          </>
                        ) : (
                          <div className="flex flex-col items-center text-center px-3">
                            <Plus className="w-8 h-8 text-[#2B4C3E] opacity-60 group-hover:opacity-100 transition-opacity" />
                            <span className="text-xs mt-2 text-slate-700 font-bold">Tải ảnh {isBo ? "ÁO" : isQuanOnly ? "QUẦN" : "màu áo"}</span>
                            <span className="text-[10px] mt-0.5 text-slate-500">Rê chuột nhấn <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-300 rounded text-[9px] font-bold">Ctrl+V</kbd> từ Zalo</span>
                          </div>
                        )}
                      </div>

                      {/* Thanh thao tác nhanh & kết quả nhận diện màu Kho Vải */}
                      <div className="flex flex-col gap-1.5 md:w-[240px] max-w-full mx-auto">
                        {mau.img && (
                          <button
                            type="button"
                            disabled={analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "ao"}
                            onClick={() => void runAutoColorDetectForSlot(idx, "ao", mau.img, { forceOverwrite: true })}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold transition-colors disabled:opacity-60"
                            title="Phân tích lại ảnh và tự động chọn đúng màu trong Kho Vải Thành Phẩm"
                          >
                            {analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "ao" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                            <span>Nhận diện màu Kho Vải</span>
                          </button>
                        )}
                        {(() => {
                          const suggestion = colorDetectSuggestionBySlot[`${idx}-ao`];
                          if (!suggestion) return null;
                          const vaiName = resolveFabricColorForSku(suggestion.vai);
                          return suggestion.applied ? (
                            <div className="text-[10px] leading-snug bg-emerald-50 border border-emerald-200 text-emerald-800 rounded px-2 py-1 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="truncate">
                                {suggestion.methodLabel}: <b>{suggestion.vai.maVT}</b> · {vaiName}
                              </span>
                            </div>
                          ) : (
                            <div className="text-[10px] leading-snug bg-amber-50 border border-amber-300 text-amber-900 rounded px-2 py-1.5 flex items-center justify-between gap-1.5">
                              <span className="truncate">
                                AI gợi ý: <b>{suggestion.vai.maVT}</b> ({vaiName})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  applyDetectedVaiToSlot(idx, "ao", suggestion.vai, suggestion.trimColors, suggestion.methodLabel, {
                                    allowOverwriteExisting: true,
                                    labelVi: suggestion.labelVi,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
                              >
                                Áp dụng
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>


                    {/* Thêm vật tư nhanh ngay tại card màu này (trước đây chỉ có 1 nút chung ở cuối form, phải cuộn xa) */}
                  </div>

                  {/* Right: Details & Sizes */}
                  {(() => {
                    // Pre-calculate prices
                    const v = khoVaiReals.find((x: any) => x.maVT === mau.maVai);
                    const donGiaKho = v ? (v.donGia || 0) : 0;
                    const donGiaAo = (mau.donGiaVai !== undefined && mau.donGiaVai !== null && mau.donGiaVai > 0)
                      ? mau.donGiaVai
                      : donGiaKho;
                    let tienVaiAo1SP = (mau.dinhMuc || 0) * donGiaAo;
                    
                    let vQuan = null;
                    let donGiaQuanKho = 0;
                    let donGiaQuan = 0;
                    let tienVaiQuan1SP = 0;
                    if (isBo && mau.maVaiQuan) {
                      vQuan = khoVaiReals.find((x: any) => x.maVT === mau.maVaiQuan);
                      donGiaQuanKho = vQuan ? (vQuan.donGia || 0) : 0;
                      donGiaQuan = (mau.donGiaVaiQuan !== undefined && mau.donGiaVaiQuan !== null && mau.donGiaVaiQuan > 0)
                        ? mau.donGiaVaiQuan
                        : donGiaQuanKho;
                      tienVaiQuan1SP = (mau.dinhMucQuan || 0) * donGiaQuan;
                    }
                    
                    const tienVai1SP = tienVaiAo1SP + tienVaiQuan1SP;
                    const tongTienVaiMau = tienVai1SP * (mau.slDuKien || 0);
                    const ghiChuAndTotalBlock = (
                      <>
                        {/* Ghi chú */}
                        <div className="flex flex-col bg-amber-50/50 p-2 rounded border border-amber-200/50">
                          <label className="text-[10px] font-bold text-amber-700 mb-1">Ghi chú (Màu sắc phối, chú ý kỹ thuật may):</label>
                          <textarea
                            rows={2}
                            className="w-full px-2 py-1.5 border border-amber-200 rounded text-sm focus:outline-none focus:border-amber-400 resize-none bg-white"
                            placeholder="Nhập ghi chú kỹ thuật riêng cho màu này..."
                            value={mau.ghiChu || ""}
                            onChange={(e) => {
                              const next = [...dsMau];
                              next[idx].ghiChu = e.target.value;
                              setDsMau(next);
                            }}
                          />
                        </div>

                        {/* Tổng tiền vải màu này */}
                        <div className="bg-emerald-50 p-2 rounded border border-emerald-300">
                          <div className="flex items-center justify-between">
                            <div className="text-[10px] font-bold text-emerald-800">
                              Tổng tiền vải màu này ({mau.slDuKien || 0} SP)
                            </div>
                            <div className="text-sm font-black text-emerald-900 font-mono">
                              {formatVND(tongTienVaiMau)}
                            </div>
                          </div>
                        </div>
                      </>
                    );

                    return (
                      <div className={`flex-1 min-w-0 grid grid-cols-1 ${isBo ? 'md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]' : ''} gap-4 md:gap-5`}>
                        {/* CỘT 1: Áo / Quần và Thông tin dùng chung */}
                        <div className="flex flex-col gap-2 min-w-0 min-h-[300px] rounded-lg border-2 border-blue-300 bg-white/95 p-2 text-xs shadow-sm [&_input]:py-1 [&_select]:py-1 [&_textarea]:py-1">
                          <div className="text-[10px] font-black uppercase tracking-wider text-blue-700 border-b border-blue-200 pb-2">{isQuanOnly ? "Thông tin quần" : "Thông tin áo"}</div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 mb-1 block">Mã SKU Biến Thể</label>
                            <input 
                              type="text"
                              className="w-full px-2 py-1.5 border border-slate-200 text-sm rounded font-bold text-emerald-700" 
                              placeholder="VD: SP001-DEN"
                              value={mau.maSKU || ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, maSKU: val } : m));
                              }}
                            />
                          </div>

                          {isBo ? (
                            <div className="p-2 bg-blue-50/50 rounded border border-blue-200 flex flex-col gap-2">
                              <div>
                                <div className="text-[10px] font-bold text-blue-700 mb-1">ÁO - Kho Vải</div>
                                <SearchableFabricSelect
                                  tone="blue"
                                  ariaLabel="ÁO - Kho Vải"
                                  value={mau.maVai}
                                  options={khoVaiReals}
                                  getLabel={getVaiOptionLabel}
                                  isLoading={isKhoVaiLoading}
                                  onChange={(val) => handleChonVai(idx, val, "ao")}
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <div className="text-[10px] font-bold text-slate-500 block mb-1 flex items-center gap-1">
                                    Định mức (kg/áo):
                                    {dinhMucAoTuDong > 0 && <span className="text-[9px] font-semibold text-emerald-600">🔒 theo sơ đồ</span>}
                                  </div>
                                  <input
                                    type="number" step="0.0001"
                                    className={`w-full px-2 py-1.5 border text-sm rounded ${dinhMucAoTuDong > 0 ? "border-emerald-300 bg-emerald-50 font-bold text-emerald-800 cursor-not-allowed" : "border-slate-200"}`}
                                    value={mau.dinhMuc}
                                    readOnly={dinhMucAoTuDong > 0}
                                    title={dinhMucAoTuDong > 0 ? "Định mức lấy từ Sơ đồ áo — áp dụng chung cho tất cả màu, không sửa riêng từng màu được" : undefined}
                                    onChange={(e) => {
                                      if (dinhMucAoTuDong > 0) return;
                                      const val = parseFloat(e.target.value) || 0;
                                      setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, dinhMuc: val } : m));
                                    }}
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <div className="text-[10px] font-bold text-blue-700">Đơn giá vải áo (đ/kg):</div>
                                    {donGiaKho > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVai: donGiaKho } : m))}
                                        className="text-[9px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200 transition-colors cursor-pointer"
                                        title="Click để đồng bộ đơn giá từ Kho vải"
                                      >
                                        ✓ Kho: {donGiaKho.toLocaleString('vi-VN')} đ
                                      </button>
                                    )}
                                  </div>
                                  <input 
                                    type="number" step="1000"
                                    className="w-full px-2 py-1.5 border border-blue-300 text-sm rounded font-bold text-blue-800 bg-blue-50/30" 
                                    placeholder={donGiaKho > 0 ? String(donGiaKho) : "VD: 91000"}
                                    value={mau.donGiaVai !== undefined && mau.donGiaVai !== null && mau.donGiaVai > 0 ? mau.donGiaVai : (donGiaKho > 0 ? donGiaKho : "")}
                                    onChange={(e) => {
                                      const valStr = e.target.value;
                                      const val = valStr === "" ? 0 : parseFloat(valStr) || 0;
                                      setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVai: val } : m));
                                    }}
                                  />
                                </div>
                              </div>
                              <MauPhoiPicker
                                label="Màu phối (tham khảo, không tính định mức)"
                                emptyText="Chưa có màu phối"
                                selectedColors={mau.mauPhoi || []}
                                excludedColors={[mau.ten || "", v?.mauChuan || "", v?.mauSac || ""]}
                                colorOptions={khoVaiColorOptions}
                                isLoading={isKhoVaiLoading}
                                selectMaxWidthClass="sm:max-w-[175px]"
                                containerClassName="mt-1 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                                onAdd={(ten) =>
                                  setDsMau((prev) =>
                                    prev.map((m, i) =>
                                      i === idx && !(m.mauPhoi || []).includes(ten)
                                        ? { ...m, mauPhoi: [...(m.mauPhoi || []), ten] }
                                        : m
                                    )
                                  )
                                }
                                onRemove={(mpIdx) =>
                                  setDsMau((prev) =>
                                    prev.map((m, i) =>
                                      i === idx
                                        ? { ...m, mauPhoi: (m.mauPhoi || []).filter((_, mi) => mi !== mpIdx) }
                                        : m
                                    )
                                  )
                                }
                              />
                            </div>
                          ) : (
                            <>
                              <div>
                                <label className="text-[10px] font-bold text-slate-500 mb-1 block">Kho Vải Chính</label>
                                <SearchableFabricSelect
                                  tone="blue"
                                  ariaLabel="Kho Vải Chính"
                                  value={mau.maVai}
                                  options={khoVaiReals}
                                  getLabel={getVaiOptionLabel}
                                  isLoading={isKhoVaiLoading}
                                  onChange={(val) => handleChonVai(idx, val, "ao")}
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 block mb-1 flex items-center gap-1">
                                    Định mức (kg/sp):
                                    {dinhMucAoTuDong > 0 && <span className="text-[9px] font-semibold text-emerald-600">🔒 theo sơ đồ</span>}
                                  </label>
                                  <input
                                    type="number" step="0.0001"
                                    className={`w-full px-2 py-1.5 border text-sm rounded ${dinhMucAoTuDong > 0 ? "border-emerald-300 bg-emerald-50 font-bold text-emerald-800 cursor-not-allowed" : "border-slate-200"}`}
                                    value={mau.dinhMuc}
                                    readOnly={dinhMucAoTuDong > 0}
                                    title={dinhMucAoTuDong > 0 ? "Định mức lấy từ Sơ đồ — áp dụng chung cho tất cả màu, không sửa riêng từng màu được" : undefined}
                                    onChange={(e) => {
                                      if (dinhMucAoTuDong > 0) return;
                                      const val = parseFloat(e.target.value) || 0;
                                      setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, dinhMuc: val } : m));
                                    }}
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[10px] font-bold text-blue-700 block">Đơn giá vải (đ/kg):</label>
                                    {donGiaKho > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVai: donGiaKho } : m))}
                                        className="text-[9px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200 transition-colors cursor-pointer"
                                        title="Click để đồng bộ đơn giá từ Kho vải"
                                      >
                                        ✓ Kho: {donGiaKho.toLocaleString('vi-VN')} đ
                                      </button>
                                    )}
                                  </div>
                                  <input 
                                    type="number" step="1000"
                                    className="w-full px-2 py-1.5 border border-blue-300 text-sm rounded font-bold text-blue-800 bg-blue-50/30" 
                                    placeholder={donGiaKho > 0 ? String(donGiaKho) : "VD: 91000"}
                                    value={mau.donGiaVai !== undefined && mau.donGiaVai !== null && mau.donGiaVai > 0 ? mau.donGiaVai : (donGiaKho > 0 ? donGiaKho : "")}
                                    onChange={(e) => {
                                      const valStr = e.target.value;
                                      const val = valStr === "" ? 0 : parseFloat(valStr) || 0;
                                      setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVai: val } : m));
                                    }}
                                  />
                                </div>
                              </div>
                              <MauPhoiPicker
                                label="Màu phối (tham khảo, không tính định mức)"
                                emptyText="Chưa có màu phối"
                                selectedColors={mau.mauPhoi || []}
                                excludedColors={[mau.ten || "", v?.mauChuan || "", v?.mauSac || ""]}
                                colorOptions={khoVaiColorOptions}
                                isLoading={isKhoVaiLoading}
                                selectMaxWidthClass="sm:max-w-[175px]"
                                containerClassName="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                                onAdd={(ten) =>
                                  setDsMau((prev) =>
                                    prev.map((m, i) =>
                                      i === idx && !(m.mauPhoi || []).includes(ten)
                                        ? { ...m, mauPhoi: [...(m.mauPhoi || []), ten] }
                                        : m
                                    )
                                  )
                                }
                                onRemove={(mpIdx) =>
                                  setDsMau((prev) =>
                                    prev.map((m, i) =>
                                      i === idx
                                        ? { ...m, mauPhoi: (m.mauPhoi || []).filter((_, mi) => mi !== mpIdx) }
                                        : m
                                    )
                                  )
                                }
                              />
                            </>
                          )}

                          {isAoTruType && (() => {
                            const boKhoVariants = khoPhuLieuReals.filter(isBoInventoryItem);
                            const matchedKhoVaiForColor = khoVaiReals.find((x) => x.maVT === mau.maVai);
                            const currentSocSpec: BoCoSocSpec = mau.boCoSoc || {
                              coSoc: false,
                              kieuBo: "Bo cổ sọc",
                              mauNen:
                                (matchedKhoVaiForColor
                                  ? resolveFabricColorForSku(matchedKhoVaiForColor)
                                  : "") ||
                                mau.ten ||
                                "",
                              mauNenHex: matchedKhoVaiForColor?.maMau || undefined,
                              soSoc: "1 sọc",
                              mauSoc: (mau.mauPhoi && mau.mauPhoi[0]) || "",
                            };
                            const showSocEditor = mau.boCoTheoMau === "boSoc";
                            const matchedStripedWarehouse =
                              showSocEditor && currentSocSpec.coSoc
                                ? matchStripedBoInKho(boKhoVariants, currentSocSpec)
                                : null;

                            const updateBoSocField = (patch: Partial<BoCoSocSpec>) => {
                              manualBoSocEditedRef.current[idx] = true;
                              setDsMau((prev) =>
                                prev.map((m, i) => {
                                  if (i !== idx) return m;
                                  const nextSpec: BoCoSocSpec = {
                                    ...currentSocSpec,
                                    coSoc: true,
                                    tuDongNhanDien: false,
                                    ...patch,
                                  };
                                  return {
                                    ...m,
                                    boCoSoc: nextSpec,
                                    boCoTheoMau: "boSoc",
                                  };
                                })
                              );
                            };

                            const boModes = [
                              { key: "ao", label: "Màu áo" },
                              { key: "phoiAo", label: "Màu phối áo" },
                              { key: "boSoc", label: "Bo cổ sọc" },
                              ...(isBo
                                ? ([
                                    { key: "quan", label: "Màu quần" },
                                    { key: "phoiQuan", label: "Màu phối quần" },
                                  ] as const)
                                : []),
                            ] as const;

                            return (
                              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-bold text-slate-700">
                                      Bo cổ theo màu
                                    </span>
                                    {currentSocSpec.tuDongNhanDien && showSocEditor && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <Sparkles className="w-2.5 h-2.5" /> Tự nhận diện
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {boModes.map((opt) => {
                                      const active = mau.boCoTheoMau === opt.key;
                                      return (
                                        <button
                                          key={opt.key}
                                          type="button"
                                          onClick={() => {
                                            if (opt.key === "boSoc") {
                                              manualBoSocEditedRef.current[idx] = true;
                                              setDsMau((prev) =>
                                                prev.map((m, i) => {
                                                  if (i !== idx) return m;
                                                  const isTurningOff = m.boCoTheoMau === "boSoc";
                                                  if (isTurningOff) {
                                                    return {
                                                      ...m,
                                                      boCoTheoMau: undefined,
                                                      ...(m.boCoSoc
                                                        ? { boCoSoc: { ...m.boCoSoc, coSoc: false } }
                                                        : {}),
                                                    };
                                                  }
                                                  const fallbackNen =
                                                    currentSocSpec.mauNen || mau.ten || "";
                                                  const fallbackSoc =
                                                    currentSocSpec.mauSoc ||
                                                    (mau.mauPhoi && mau.mauPhoi[0]) ||
                                                    "ĐEN THƯỜNG";
                                                  return {
                                                    ...m,
                                                    boCoTheoMau: "boSoc",
                                                    boCoSoc: {
                                                      ...currentSocSpec,
                                                      coSoc: true,
                                                      kieuBo:
                                                        currentSocSpec.kieuBo === "Bo cổ + Bo tay sọc"
                                                          ? "Bo cổ + Bo tay sọc"
                                                          : "Bo cổ sọc",
                                                      mauNen: fallbackNen,
                                                      soSoc: currentSocSpec.soSoc || "1 sọc",
                                                      mauSoc: fallbackSoc,
                                                    },
                                                  };
                                                })
                                              );
                                              return;
                                            }
                                            setDsMau((prev) =>
                                              prev.map((m, i) => {
                                                if (i !== idx) return m;
                                                const nextMode =
                                                  m.boCoTheoMau === opt.key
                                                    ? undefined
                                                    : (opt.key as MauVai["boCoTheoMau"]);
                                                return {
                                                  ...m,
                                                  boCoTheoMau: nextMode,
                                                  ...(m.boCoSoc
                                                    ? { boCoSoc: { ...m.boCoSoc, coSoc: false } }
                                                    : {}),
                                                };
                                              })
                                            );
                                          }}
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                                            active
                                              ? opt.key === "boSoc"
                                                ? "bg-teal-700 text-white border-teal-700 shadow-xs"
                                                : "bg-slate-800 text-white border-slate-800 shadow-xs"
                                              : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100/70"
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {showSocEditor && (
                                  <div className="rounded-xl border border-teal-200/90 bg-white p-3 space-y-2.5 shadow-2xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                      <span className="text-[11px] font-bold text-teal-800 uppercase tracking-wide">
                                        Quy cách Bo Cổ Sọc
                                      </span>
                                      {matchedStripedWarehouse ? (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          ✓ Khớp kho: {matchedStripedWarehouse.maVT} (Tồn: {matchedStripedWarehouse.tonKho})
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                          Chưa có mã BO-SOC trong kho phụ liệu
                                        </span>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <div>
                                        <label className="text-[10.5px] font-bold text-slate-600 block mb-1">
                                          Kiểu bo
                                        </label>
                                        <select
                                          value={
                                            currentSocSpec.kieuBo === "Bo cổ + Bo tay sọc"
                                              ? "Bo cổ + Bo tay sọc"
                                              : "Bo cổ sọc"
                                          }
                                          onChange={(e) =>
                                            updateBoSocField({
                                              kieuBo: e.target.value as BoCoSocSpec["kieuBo"],
                                            })
                                          }
                                          className="h-9 w-full px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-teal-500"
                                        >
                                          <option value="Bo cổ sọc">Bo cổ sọc</option>
                                          <option value="Bo cổ + Bo tay sọc">Bo cổ + Bo tay sọc</option>
                                        </select>
                                      </div>

                                      <div>
                                        <label className="text-[10.5px] font-bold text-slate-600 block mb-1">
                                          Số sọc
                                        </label>
                                        <select
                                          value={currentSocSpec.soSoc || "1 sọc"}
                                          onChange={(e) =>
                                            updateBoSocField({ soSoc: e.target.value })
                                          }
                                          className="h-9 w-full px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-teal-500"
                                        >
                                          <option value="1 sọc">1 sọc</option>
                                          <option value="2 sọc">2 sọc</option>
                                          <option value="3 sọc">3 sọc</option>
                                          <option value="Sọc biên">Sọc biên</option>
                                          <option value="Sọc nhuyễn">Sọc nhuyễn</option>
                                        </select>
                                      </div>

                                      <div>
                                        <label className="text-[10.5px] font-bold text-slate-600 block mb-1">
                                          Màu nền bo (Kho vải)
                                        </label>
                                        <SearchableFabricColorSelect
                                          tone="default"
                                          ariaLabel="Màu nền bo từ Kho Vải"
                                          value={currentSocSpec.mauNen}
                                          swatchHex={currentSocSpec.mauNenHex}
                                          options={khoVaiReals}
                                          isLoading={isKhoVaiLoading}
                                          placeholder="Chọn màu nền từ kho vải..."
                                          onChange={(colorName, hex) =>
                                            updateBoSocField({
                                              mauNen: colorName,
                                              mauNenHex: hex,
                                            })
                                          }
                                        />
                                      </div>

                                      <div>
                                        <label className="text-[10.5px] font-bold text-teal-700 block mb-1">
                                          Màu sọc trên bo (Kho vải)
                                        </label>
                                        <SearchableFabricColorSelect
                                          tone="teal"
                                          ariaLabel="Màu sọc trên bo từ Kho Vải"
                                          value={currentSocSpec.mauSoc}
                                          swatchHex={currentSocSpec.mauSocHex}
                                          options={khoVaiReals}
                                          isLoading={isKhoVaiLoading}
                                          placeholder="Chọn màu sọc từ kho vải..."
                                          onChange={(colorName, hex) =>
                                            updateBoSocField({
                                              mauSoc: colorName,
                                              mauSocHex: hex,
                                            })
                                          }
                                        />
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {mau.boCoTheoMau && (() => {
                                  const nenChoice = showSocEditor
                                    ? findFabricColorChoice(khoVaiColorChoices, currentSocSpec.mauNen)
                                    : undefined;
                                  const socChoice = showSocEditor
                                    ? findFabricColorChoice(khoVaiColorChoices, currentSocSpec.mauSoc)
                                    : undefined;
                                  const nenDotHex = nenChoice?.maMau || currentSocSpec.mauNenHex;
                                  const socDotHex = socChoice?.maMau || currentSocSpec.mauSocHex;
                                  const nenDotImg = nenChoice?.swatchUrl;
                                  const socDotImg = socChoice?.swatchUrl;
                                  return (
                                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] text-slate-700">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {showSocEditor && (nenDotHex || nenDotImg || socDotHex || socDotImg) && (
                                        <span className="inline-flex items-center gap-1 shrink-0">
                                          {(nenDotHex || nenDotImg) && (
                                            <span
                                              className="w-3.5 h-3.5 rounded-full border border-slate-300 bg-cover bg-center"
                                              style={{
                                                backgroundColor: nenDotHex || "#e2e8f0",
                                                ...(nenDotImg ? { backgroundImage: `url(${nenDotImg})` } : {}),
                                              }}
                                              title={`Nền: ${currentSocSpec.mauNen}`}
                                            />
                                          )}
                                          {(socDotHex || socDotImg) && (
                                            <span
                                              className="w-3.5 h-3.5 rounded-full border border-slate-300 bg-cover bg-center"
                                              style={{
                                                backgroundColor: socDotHex || "#e2e8f0",
                                                ...(socDotImg ? { backgroundImage: `url(${socDotImg})` } : {}),
                                              }}
                                              title={`Sọc: ${currentSocSpec.mauSoc}`}
                                            />
                                          )}
                                        </span>
                                      )}
                                      <span className="truncate">
                                        Bo cổ:{" "}
                                        <b className="text-slate-900">
                                          {resolveMauBoCo(mau) ||
                                            "(chưa xác định được màu — kiểm tra lựa chọn trên)"}
                                        </b>
                                      </span>
                                    </div>
                                    <span className="text-[10.5px] font-bold text-slate-500 tabular-nums shrink-0">
                                      SL: {(mau.slDuKien || 0).toLocaleString("vi-VN")}
                                    </span>
                                  </div>
                                  );
                                })()}
                              </div>
                            );
                          })()}

                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block text-blue-700 mb-1">SL Dự kiến cắt (Màu này):</label>
                            <input
                              type="number"
                              min="0"
                              className="w-full px-2 py-1.5 border-2 border-blue-400 text-sm rounded font-bold text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              value={mau.slDuKien === 0 ? "" : mau.slDuKien}
                              placeholder="Nhập số lượng..."
                              onChange={(e) => {
                                const valStr = e.target.value;
                                const newVal = valStr === "" ? 0 : parseInt(valStr, 10);
                                const finalVal = isNaN(newVal) ? 0 : Math.max(0, newVal);
                                
                                setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, slDuKien: finalVal } : m));
                                
                                // Cập nhật Tổng SL
                                setTongSL(prev => {
                                  const nextDs = dsMau.map((m, i) => i === idx ? { ...m, slDuKien: finalVal } : m);
                                  return nextDs.reduce((sum, m) => sum + (m.slDuKien || 0), 0);
                                });
                                
                              }}
                              onBlur={(e) => {
                                const rawVal = parseInt(e.target.value, 10);
                                const safeVal = isNaN(rawVal) || rawVal < 0 ? 0 : rawVal;
                                if (safeVal !== mau.slDuKien) {
                                  setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, slDuKien: safeVal } : m));
                                  setTongSL(prev => {
                                    const nextDs = dsMau.map((m, i) => i === idx ? { ...m, slDuKien: safeVal } : m);
                                    return nextDs.reduce((sum, m) => sum + (m.slDuKien || 0), 0);
                                  });
                                }
                              }}
                            />
                            {soSpTrongSoDo > 0 && mau.slDuKien > 0 && mau.slDuKien % soSpTrongSoDo !== 0 && (() => {
                              const duoi = Math.max(soSpTrongSoDo, Math.floor(mau.slDuKien / soSpTrongSoDo) * soSpTrongSoDo);
                              const tren = duoi + soSpTrongSoDo;
                              return (
                                <div className="mt-1.5 px-2 py-1.5 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-800 flex items-center gap-2 flex-wrap">
                                  <span>⚠️ {mau.slDuKien} chưa khớp bội số tỉ lệ ({soSpTrongSoDo}/lượt). Chọn số gần nhất:</span>
                                  <button type="button" onClick={() => { 
                                    setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, slDuKien: duoi } : m));
                                    setTongSL(prev => {
                                      const nextDs = dsMau.map((m, i) => i === idx ? { ...m, slDuKien: duoi } : m);
                                      return nextDs.reduce((sum, m) => sum + (m.slDuKien || 0), 0);
                                    });
                                  }} className="px-2 py-0.5 rounded bg-white border border-amber-400 font-bold hover:bg-amber-100">{duoi}</button>
                                  <button type="button" onClick={() => { 
                                    setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, slDuKien: tren } : m));
                                    setTongSL(prev => {
                                      const nextDs = dsMau.map((m, i) => i === idx ? { ...m, slDuKien: tren } : m);
                                      return nextDs.reduce((sum, m) => sum + (m.slDuKien || 0), 0);
                                    });
                                  }} className="px-2 py-0.5 rounded bg-white border border-amber-400 font-bold hover:bg-amber-100">{tren}</button>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="bg-slate-50 p-2 rounded border border-slate-200">
                            <div className="text-[10px] font-bold text-slate-500 mb-2 flex items-center justify-between">
                              <span>Tự động bung size theo tỉ lệ:</span>
                              {mau.phanBoSize && mau.phanBoSize.length > 0 && (
                                <span className={`font-bold ${(mau.phanBoSize.reduce((s, p) => s + p.sl, 0)) !== (mau.slDuKien || 0) ? "text-amber-600" : "text-emerald-600"}`}>
                                  Tổng đã chia: {mau.phanBoSize.reduce((s, p) => s + p.sl, 0)}/{mau.slDuKien || 0}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {mau.phanBoSize && mau.phanBoSize.map(pb => (
                                 <div key={pb.size} className="flex flex-col items-center bg-white border rounded p-1 w-12">
                                   <span className="text-[10px] font-bold text-slate-400">{pb.size}</span>
                                   <span className="text-sm font-bold text-slate-700">{pb.sl}</span>
                                 </div>
                              ))}
                              {(!mau.phanBoSize || mau.phanBoSize.length === 0) && <span className="text-xs text-slate-400">Nhập SL Dự kiến để chia size...</span>}
                            </div>
                          </div>

                          <div className="bg-amber-50 p-2 rounded border border-amber-200">
                            <div className="flex items-center justify-between">
                              <div className="text-[10px] font-bold text-amber-700">Giá vải / 1 SP {isBo ? "(Áo+Quần)" : ""}</div>
                              {tienVai1SP > 0 && (
                                <div className="text-[10px] font-medium text-amber-700">
                                  {isBo ? (
                                    <span>Áo: {formatVND(tienVaiAo1SP)} + Quần: {formatVND(tienVaiQuan1SP)}</span>
                                  ) : (
                                    <span>{mau.dinhMuc} kg × {formatVND(donGiaAo)}/kg</span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="text-sm font-bold text-amber-900 mt-0.5">{formatVND(tienVai1SP)}</div>
                          </div>
                          {!isBo && ghiChuAndTotalBlock}
                        </div>

                        {/* CỘT 2: Quần và Thông tin Bổ sung (Chỉ hiển thị khi SP là Bộ Trụ / Bộ Cổ Tròn) */}
                        {isBo && (
                        <div className="flex flex-col gap-2 min-w-0 min-h-[300px] rounded-lg border-2 border-teal-300 bg-white/95 p-2.5 text-xs shadow-sm [&_input]:py-1 [&_select]:py-1 [&_textarea]:py-1">
                          {/* Header Khối Quần đồng bộ chuẩn mực với Khối Áo */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-teal-300 pb-2">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-teal-600 inline-block" />
                              <span className="text-[10px] font-black uppercase tracking-wider text-teal-800">Thông tin quần</span>
                            </div>
                            <span className="text-[9px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                              Đồng bộ theo bộ (Áo + Quần)
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-[190px_minmax(0,1fr)] lg:grid-cols-[210px_minmax(0,1fr)] gap-3 flex-1 items-start">
                            {/* Cột con 1: ẢNH MÀU QUẦN + VẬT TƯ QUẦN */}
                            <div className="flex flex-col gap-2 w-full">
                              <div className="flex items-center justify-between gap-1.5 px-1">
                                <span className="text-[10px] font-bold text-teal-800 uppercase tracking-wide">ẢNH MÀU QUẦN</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handlePasteColorFromClipboardButton(idx, "quan")}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white text-[9px] font-bold transition-colors"
                                    title="Dán ảnh quần từ Zalo (Clipboard)"
                                  >
                                    <ClipboardPaste className="w-2.5 h-2.5" />
                                    Dán Zalo
                                  </button>
                                  <span className="px-1.5 py-0.2 rounded bg-teal-700 text-white text-[9px] font-bold">QUẦN</span>
                                </div>
                              </div>

                              {/* Khung ảnh Quần tỉ lệ 3:4 chuẩn lookbook */}
                              <div
                                tabIndex={0}
                                className={`relative w-full aspect-[3/4] md:max-w-[210px] mx-auto bg-white border-2 border-dashed rounded-lg cursor-pointer group hover:border-teal-500 transition-colors flex items-center justify-center z-10 hover:z-50 overflow-hidden shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-400 ${
                                  activePasteSlot?.idx === idx && activePasteSlot?.phan === "quan"
                                    ? "border-teal-600 ring-2 ring-teal-300"
                                    : "border-teal-300"
                                }`}
                                onClick={() => handleColorImageUpload(idx, "quan")}
                                onMouseEnter={() => updateActivePasteSlot({ idx, phan: "quan" })}
                                onMouseLeave={() => {
                                  if (activePasteSlotRef.current?.idx === idx && activePasteSlotRef.current?.phan === "quan") {
                                    updateActivePasteSlot(null);
                                  }
                                }}
                                onFocus={() => updateActivePasteSlot({ idx, phan: "quan" })}
                                onPaste={(e) => handleZoneClipboardPaste(idx, "quan", e)}
                                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const f = e.dataTransfer?.files?.[0];
                                  if (f && f.type.startsWith("image/")) void uploadColorImageFile(idx, "quan", f);
                                }}
                                title="Rê chuột vào đây nhấn Ctrl+V (từ Zalo), kéo thả hoặc bấm để tải ảnh màu quần"
                              >
                                {uploadingColor?.idx === idx && uploadingColor?.phan === "quan" && (
                                  <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-2xs flex flex-col items-center justify-center rounded-lg z-30 pointer-events-none">
                                    <div className="w-8 h-8 border-3 border-white/30 border-t-white rounded-full animate-spin mb-1.5" />
                                    <span className="text-xs font-bold text-white">Đang tải ảnh...</span>
                                  </div>
                                )}
                                {analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "quan" && uploadingColor?.idx !== idx && (
                                  <div className="absolute top-2 inset-x-2 bg-teal-700/90 text-white text-[9px] font-bold px-2 py-1 rounded-md flex items-center justify-center gap-1 z-30 pointer-events-none shadow">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Đang nhận diện màu...</span>
                                  </div>
                                )}
                                {mau.imgQuan ? (
                                  <>
                                    <img src={mau.imgQuan} alt={`Ảnh màu quần ${mau.ten || idx + 1}`} className="w-full h-full object-cover object-top rounded-lg group-hover:scale-[1.75] transition-transform duration-300 group-hover:shadow-2xl origin-center" style={{ imageRendering: "-webkit-optimize-contrast" }} />
                                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-teal-700/90 text-white text-[10px] font-bold">QUẦN</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDsMau(prev => {
                                          const next = [...prev];
                                          next[idx] = { ...next[idx], imgQuan: "" };
                                          return next;
                                        });
                                        setColorDetectSuggestionBySlot((prev) => {
                                          const next = { ...prev };
                                          delete next[`${idx}-quan`];
                                          return next;
                                        });
                                        toast.info("Đã gỡ ảnh màu quần");
                                      }}
                                      className="absolute top-1 right-1 p-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white shadow-md z-20 transition-all opacity-80 hover:opacity-100"
                                      title="Xoá ảnh này"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="absolute bottom-0 inset-x-0 py-1.5 bg-black/60 text-white text-[10px] font-bold text-center opacity-0 group-hover:opacity-100 transition-opacity">Bấm chọn file hoặc Ctrl+V thay ảnh quần</span>
                                  </>
                                ) : (
                                  <div className="flex flex-col items-center text-center px-2">
                                    <Plus className="w-7 h-7 text-teal-600 opacity-65 group-hover:opacity-100 transition-opacity" />
                                    <span className="text-xs mt-1.5 text-slate-700 font-bold">Tải ảnh màu quần</span>
                                    <span className="text-[10px] mt-0.5 text-slate-500">Rê chuột nhấn Ctrl+V từ Zalo</span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col gap-1 md:max-w-[210px] mx-auto w-full">
                                {mau.imgQuan && (
                                  <button
                                    type="button"
                                    disabled={analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "quan"}
                                    onClick={() => void runAutoColorDetectForSlot(idx, "quan", mau.imgQuan || "", { forceOverwrite: true })}
                                    className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-teal-50 hover:bg-teal-100 border border-teal-300 text-teal-800 text-[10px] font-bold transition-colors disabled:opacity-60"
                                  >
                                    {analyzingColorSlot?.idx === idx && analyzingColorSlot?.phan === "quan" ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="w-3 h-3 text-teal-600" />
                                    )}
                                    <span>Nhận diện màu Quần</span>
                                  </button>
                                )}
                                {(() => {
                                  const suggestion = colorDetectSuggestionBySlot[`${idx}-quan`];
                                  if (!suggestion) return null;
                                  const vaiName = resolveFabricColorForSku(suggestion.vai);
                                  return suggestion.applied ? (
                                    <div className="text-[10px] leading-snug bg-teal-50 border border-teal-200 text-teal-800 rounded px-2 py-1 flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3 text-teal-600 shrink-0" />
                                      <span className="truncate">
                                        {suggestion.methodLabel}: <b>{suggestion.vai.maVT}</b> · {vaiName}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="text-[10px] leading-snug bg-amber-50 border border-amber-300 text-amber-900 rounded px-2 py-1 flex items-center justify-between gap-1">
                                      <span className="truncate">
                                        AI gợi ý: <b>{suggestion.vai.maVT}</b> ({vaiName})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          applyDetectedVaiToSlot(idx, "quan", suggestion.vai, suggestion.trimColors, suggestion.methodLabel, {
                                            allowOverwriteExisting: true,
                                            labelVi: suggestion.labelVi,
                                          })
                                        }
                                        className="px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
                                      >
                                        Áp dụng
                                      </button>
                                    </div>
                                  );
                                })()}
                              </div>

                              {/* Nút + Vật tư quần */}
                            </div>

                            {/* Cột con 2: KHO VẢI QUẦN + GHI CHÚ + THÀNH TIỀN */}
                            <div className="flex flex-col gap-2 w-full h-full justify-between">
                              {/* Box Kho Vải Quần */}
                              <div className="p-2.5 bg-teal-50/50 rounded border border-teal-200 flex flex-col gap-2">
                                <div>
                                  <div className="text-[10px] font-bold text-teal-800 mb-1">QUẦN - Kho Vải</div>
                                  <SearchableFabricSelect
                                    tone="teal"
                                    ariaLabel="QUẦN - Kho Vải"
                                    value={mau.maVaiQuan || ""}
                                    options={khoVaiReals}
                                    getLabel={getVaiOptionLabel}
                                    isLoading={isKhoVaiLoading}
                                    onChange={(val) => handleChonVai(idx, val, "quan")}
                                  />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <div className="text-[10px] font-bold text-slate-500 block mb-1 flex items-center gap-1">
                                      Định mức (kg/quần):
                                      {dinhMucQuanTuDong > 0 && <span className="text-[9px] font-semibold text-emerald-600">🔒 theo sơ đồ</span>}
                                    </div>
                                    <input
                                      type="number" step="0.0001"
                                      className={`w-full px-2 py-1.5 border text-sm rounded font-semibold ${dinhMucQuanTuDong > 0 ? "border-emerald-300 bg-emerald-50 text-emerald-800 cursor-not-allowed" : "border-slate-200 bg-white"}`}
                                      value={mau.dinhMucQuan || ""}
                                      placeholder="VD: 0.35"
                                      readOnly={dinhMucQuanTuDong > 0}
                                      title={dinhMucQuanTuDong > 0 ? "Định mức lấy từ Sơ đồ quần — áp dụng chung cho tất cả màu, không sửa riêng từng màu được" : undefined}
                                      onChange={(e) => {
                                        if (dinhMucQuanTuDong > 0) return;
                                        const val = parseFloat(e.target.value) || 0;
                                        setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, dinhMucQuan: val } : m));
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <div className="flex items-center justify-between mb-1">
                                      <div className="text-[10px] font-bold text-teal-700">Đơn giá vải quần (đ/kg):</div>
                                      {donGiaQuanKho > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVaiQuan: donGiaQuanKho } : m))}
                                          className="text-[9px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200 transition-colors cursor-pointer"
                                          title="Click để đồng bộ đơn giá từ Kho vải"
                                        >
                                          ✓ Kho: {donGiaQuanKho.toLocaleString('vi-VN')} đ
                                        </button>
                                      )}
                                    </div>
                                    <input 
                                      type="number" step="1000"
                                      className="w-full px-2 py-1.5 border border-teal-300 text-sm rounded font-bold text-teal-800 bg-teal-50/30" 
                                      placeholder={donGiaQuanKho > 0 ? String(donGiaQuanKho) : "VD: 91000"}
                                      value={mau.donGiaVaiQuan !== undefined && mau.donGiaVaiQuan !== null && mau.donGiaVaiQuan > 0 ? mau.donGiaVaiQuan : (donGiaQuanKho > 0 ? donGiaQuanKho : "")}
                                      onChange={(e) => {
                                        const valStr = e.target.value;
                                        const val = valStr === "" ? 0 : parseFloat(valStr) || 0;
                                        setDsMau(prev => prev.map((m, i) => i === idx ? { ...m, donGiaVaiQuan: val } : m));
                                      }}
                                    />
                                  </div>
                                </div>

                                {/* Màu phối của quần */}
                                <MauPhoiPicker
                                  label="Màu phối quần (tham khảo, không tính định mức)"
                                  emptyText="Chưa có màu phối quần"
                                  selectedColors={mau.mauPhoiQuan || []}
                                  excludedColors={[mau.ten || "", vQuan?.mauChuan || "", vQuan?.mauSac || ""]}
                                  colorOptions={khoVaiColorOptions}
                                  isLoading={isKhoVaiLoading}
                                  selectMaxWidthClass="sm:max-w-[160px]"
                                  containerClassName="p-2 bg-fuchsia-50/60 border border-fuchsia-200 rounded"
                                  onAdd={(ten) =>
                                    setDsMau((prev) =>
                                      prev.map((m, i) =>
                                        i === idx && !(m.mauPhoiQuan || []).includes(ten)
                                          ? { ...m, mauPhoiQuan: [...(m.mauPhoiQuan || []), ten] }
                                          : m
                                      )
                                    )
                                  }
                                  onRemove={(mpIdx) =>
                                    setDsMau((prev) =>
                                      prev.map((m, i) =>
                                        i === idx
                                          ? { ...m, mauPhoiQuan: (m.mauPhoiQuan || []).filter((_, mi) => mi !== mpIdx) }
                                          : m
                                      )
                                    )
                                  }
                                />
                              </div>

                              {ghiChuAndTotalBlock}
                            </div>
                          </div>
                        </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
                );
              })}
            </div>

            {/* Nguyên Phụ Liệu - tách rõ Áo / Quần / Đóng gói & Chung để khi in phiếu gia công
                chỉ xuất đúng vật tư của xưởng May Áo hoặc May Quần, đồng thời vẫn cộng đủ
                chi phí Đóng gói vào tổng giá vốn lệnh cắt. */}
            <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
              {/* Nút điền vật tư mặc định theo Bảng vật tư 4 mẫu SP trong Kho Phụ Liệu */}
              <div className={`flex flex-wrap items-center justify-between gap-2 ${showPhuLieuSection ? "mb-3 pb-2 border-b border-slate-100" : ""}`}>
                <button
                  type="button"
                  onClick={() => setShowPhuLieuSection((prev) => !prev)}
                  aria-expanded={showPhuLieuSection}
                  className="inline-flex items-center gap-2 text-left text-xs text-slate-600 hover:text-slate-900 cursor-pointer group"
                >
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 group-hover:text-slate-800 shrink-0 transition-transform duration-200 ${
                      showPhuLieuSection ? "rotate-180" : ""
                    }`}
                  />
                  <span>
                    Vật tư nguyên phụ liệu (đồng bộ theo <b>Bảng vật tư 4 mẫu SP</b> trong Kho phụ liệu)
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    {dsPhuLieu.length} khoản mục • {formatVNDShort(tongTienPhuLieu)}
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPhuLieuSection((prev) => !prev)}
                    aria-expanded={showPhuLieuSection}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs rounded-lg font-bold border border-slate-200 transition shadow-2xs cursor-pointer"
                  >
                    <span>{showPhuLieuSection ? "Ẩn vật tư" : "Hiện vật tư"}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        showPhuLieuSection ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDienVatTuMacDinh()}
                    className="flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white text-xs rounded-lg font-bold hover:bg-emerald-800 transition shadow-sm cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" /> Điền mặc định ({bomTypeLabel})
                  </button>
                </div>
              </div>
              {showPhuLieuSection && (
              <div className={`grid grid-cols-1 gap-4 ${isBo ? "lg:grid-cols-2" : ""}`}>
              {(
                [
                  ["ao", "👕 Vật tư ÁO (Xuất kèm phiếu May Áo: bo cổ, nút...)"],
                  ...(isBo ? [["quan", "👖 Vật tư QUẦN (Xuất kèm phiếu May Quần: thun quần, dây kéo...)"]] as const : []),
                  ["chung", "📦 Đóng gói & Chung (Thẻ bài, Bao bì, Giấy cổ — Tổ Đóng Gói & Giá vốn)"],
                ] as const
              ).map(([nhom, tieuDe]) => {
                const dsNhom = dsPhuLieu.filter((p) => {
                  if (nhom === "ao") return (p.apDungCho || "ao") === "ao";
                  if (nhom === "quan") return p.apDungCho === "quan";
                  return p.apDungCho === "chung";
                });
                const isGroupCollapsed = Boolean(collapsedPhuLieuGroups[nhom]);
                const nhomTotal = dsNhom.reduce((s, p) => s + p.soLuong * p.donGia, 0);
                const toggleGroup = () =>
                  setCollapsedPhuLieuGroups((prev) => ({
                    ...prev,
                    [nhom]: !prev[nhom],
                  }));
                const theme = nhom === "ao"
                  ? { box: "border-sky-200 bg-sky-50/40", head: "border-sky-200", span: "" }
                  : nhom === "quan"
                    ? { box: "border-violet-200 bg-violet-50/40", head: "border-violet-200", span: "" }
                    : { box: "border-amber-200 bg-amber-50/40", head: "border-amber-200", span: isBo ? "lg:col-span-2" : "" };
                return (
                  <div key={nhom} className={`rounded-xl border ${theme.box} ${theme.span} p-3`}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 ${!isGroupCollapsed ? `mb-3 pb-2 border-b ${theme.head}` : ""}`}>
                      <button
                        type="button"
                        onClick={toggleGroup}
                        aria-expanded={!isGroupCollapsed}
                        className="inline-flex items-center gap-2 text-left cursor-pointer group min-w-0"
                      >
                        <ChevronDown
                          className={`w-4 h-4 text-slate-600 shrink-0 transition-transform duration-200 ${
                            isGroupCollapsed ? "" : "rotate-180"
                          }`}
                        />
                        <h3 className="font-bold text-slate-800 text-xs sm:text-sm leading-snug">{tieuDe}</h3>
                        {isGroupCollapsed && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/90 text-slate-700 border border-slate-200 whitespace-nowrap">
                            {dsNhom.length} mục • {formatVNDShort(nhomTotal)}
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={toggleGroup}
                          aria-expanded={!isGroupCollapsed}
                          className="px-2.5 py-1 bg-white/90 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white text-xs font-semibold rounded transition inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{isGroupCollapsed ? "Hiện" : "Ẩn"}</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              isGroupCollapsed ? "" : "rotate-180"
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            userEditedPhuLieuRef.current = true;
                            setCollapsedPhuLieuGroups((prev) => ({ ...prev, [nhom]: false }));
                            setDsPhuLieu(prev => [...prev, { maPL: "", tenPL: "", soLuong: effectiveOrderQty || (tongSL as number) || 0, donGia: 0, dvt: "cái", apDungCho: nhom }]);
                          }}
                          className="px-3 py-1 bg-white border-2 border-[#2B4C3E] text-[#2B4C3E] text-xs rounded hover:bg-[#2B4C3E]/10 transition flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3"/> Nguyên liệu mới
                        </button>
                      </div>
                    </div>

                    {!isGroupCollapsed && (
                    <div className="space-y-1">
                      {/* Header */}
                      {dsNhom.length > 0 && (
                        <div className="hidden xl:grid xl:grid-cols-11 gap-2 px-2 pb-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          <div className="col-span-5">Tên nguyên liệu</div>
                          <div className="col-span-2 text-center">Số lượng (tổng lệnh)</div>
                          <div className="col-span-1 text-center">ĐVT</div>
                          <div className="col-span-2 text-center">Đơn giá</div>
                          <div className="col-span-1 text-right">Thành tiền</div>
                        </div>
                      )}
                      {dsNhom.length === 0 && <div className="text-xs text-slate-400 italic px-1">Chưa có vật tư nào</div>}
                      {dsNhom.map((p) => {
                        const idx = dsPhuLieu.indexOf(p);
                        // Chỉ dòng chủ động chuyển sang "nhập tự do" (mã PL-MOI-*) mới hiện ô gõ tên.
                        // Dòng mới thêm (maPL rỗng) và dòng đã gắn mã kho đều hiện dropdown CHỌN TỪ KHO.
                        const laNhapTay = typeof p.maPL === "string" && p.maPL.startsWith("PL-MOI-");
                        const normalizedMaPL = (p.maPL || "").trim().toLowerCase();
                        const matchedKhoItem = khoPhuLieuReals.find(
                          (v) => v.maVT.trim().toLowerCase() === normalizedMaPL
                        );
                        const fallbackKhoByName =
                          !matchedKhoItem && p.tenPL
                            ? khoPhuLieuReals.find(
                                (v) => v.tenVT.trim().toLowerCase() === p.tenPL.trim().toLowerCase()
                              )
                            : undefined;
                        const coTrongKho = Boolean(matchedKhoItem);
                        const visualTarget: PhuLieuRowVisualTarget = {
                          maPL: p.maPL || fallbackKhoByName?.maVT || "",
                          tenPL: p.tenPL,
                          soLuong: p.soLuong,
                          donGia: p.donGia,
                          dvt: p.dvt,
                          apDungCho: p.apDungCho,
                          matchedKho: matchedKhoItem || fallbackKhoByName,
                        };
                        return (
                          <div key={idx} className="flex flex-col xl:grid xl:grid-cols-11 gap-2 xl:items-center bg-white p-2.5 sm:p-2 rounded-lg border border-slate-100 shadow-sm min-w-0">
                            {laNhapTay ? (
                              <div className="xl:col-span-5 flex items-center gap-2 min-w-0 w-full">
                                <PhuLieuRowIcon
                                  item={visualTarget}
                                  hydratedImages={hydratedPhuLieuImages}
                                  onClick={() => setPreviewPhuLieu(visualTarget)}
                                />
                                <input
                                  className="flex-1 min-w-0 text-sm p-2 sm:p-1.5 border-2 border-amber-300 rounded-lg"
                                  placeholder="Tên nguyên liệu mới..."
                                  value={p.tenPL}
                                  onChange={e => {
                                    userEditedPhuLieuRef.current = true;
                                    const next = [...dsPhuLieu]; next[idx].tenPL = e.target.value; setDsPhuLieu(next);
                                  }}
                                />
                                <button
                                  type="button"
                                  title="Chọn từ Kho phụ liệu thay vì gõ tay"
                                  onClick={() => {
                                    const next = [...dsPhuLieu];
                                    next[idx] = { ...next[idx], maPL: "", tenPL: "", donGia: 0, dvt: "cái" };
                                    setDsPhuLieu(next);
                                  }}
                                  className="shrink-0 px-2 py-2 sm:py-1.5 text-[10px] font-bold text-[#2B4C3E] bg-[#2B4C3E]/10 border border-[#2B4C3E]/30 rounded-lg hover:bg-[#2B4C3E]/20 whitespace-nowrap"
                                >
                                  Chọn từ kho
                                </button>
                              </div>
                            ) : (
                              <div className="xl:col-span-5 flex items-center gap-2 min-w-0 w-full">
                                <PhuLieuRowIcon
                                  item={visualTarget}
                                  hydratedImages={hydratedPhuLieuImages}
                                  onClick={() => setPreviewPhuLieu(visualTarget)}
                                />
                                <select
                                  className={`flex-1 min-w-0 text-sm p-2 sm:p-1.5 rounded-lg truncate ${!p.maPL ? "border-2 border-amber-300 text-slate-500" : "border border-slate-300"}`}
                                  value={matchedKhoItem?.maVT || p.maPL}
                                  onChange={e => {
                                    userEditedPhuLieuRef.current = true;
                                    const val = e.target.value;
                                    const next = [...dsPhuLieu];
                                    if (val === "__TU_DO__") {
                                      next[idx] = { ...next[idx], maPL: `PL-MOI-${Date.now()}`, tenPL: "", donGia: 0, dvt: "cái" };
                                      setDsPhuLieu(next);
                                      return;
                                    }
                                    const v = khoPhuLieuReals.find(x => x.maVT === val);
                                    if (v) {
                                      next[idx] = { ...next[idx], maPL: v.maVT, tenPL: v.tenVT, donGia: v.donGia || 0, dvt: v.dvt || "cái" };
                                      setDsPhuLieu(next);
                                    }
                                  }}
                                >
                                  {!coTrongKho && (
                                    <option value={p.maPL}>
                                      {p.maPL ? `${p.tenPL || p.maPL} (ngoài kho)` : "-- Chọn nguyên liệu từ kho --"}
                                    </option>
                                  )}
                                  {khoPhuLieuReals.map(v => (
                                    <option key={v.maVT} value={v.maVT} className="text-black bg-white">
                                      {v.tenVT} ({v.maVT})
                                    </option>
                                  ))}
                                  <option value="__TU_DO__">➕ Nhập tên tự do (không có trong kho)</option>
                                </select>
                              </div>
                            )}
                            <div className="grid grid-cols-[1fr_auto] gap-2 xl:contents">
                              <div className="min-w-0 xl:col-span-2">
                                <span className="xl:hidden block text-[10px] font-bold text-slate-400 mb-0.5">Số lượng</span>
                                <input type="number" className="w-full text-sm p-1.5 border border-slate-300 rounded-lg min-w-0 text-center" value={p.soLuong} onChange={e => {
                                  userEditedPhuLieuRef.current = true;
                                  const next = [...dsPhuLieu]; next[idx].soLuong = parseInt(e.target.value) || 0; setDsPhuLieu(next);
                                }} placeholder="Số lượng..." />
                              </div>
                              <div className="min-w-[64px] xl:min-w-0 xl:col-span-1 flex flex-col justify-end xl:justify-center">
                                <span className="xl:hidden block text-[10px] font-bold text-slate-400 mb-0.5 text-center">ĐVT</span>
                                {laNhapTay ? (
                                  <input className="w-16 xl:w-full text-xs p-1.5 border border-slate-300 rounded-lg text-center" value={p.dvt} placeholder="ĐVT" onChange={e => {
                                    userEditedPhuLieuRef.current = true;
                                    const next = [...dsPhuLieu]; next[idx].dvt = e.target.value; setDsPhuLieu(next);
                                  }} />
                                ) : (
                                  <div className="w-16 xl:w-full py-1.5 text-xs font-semibold text-center text-slate-600 bg-slate-50 xl:bg-transparent rounded-lg border xl:border-0 border-slate-200">{p.dvt}</div>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-2 items-end xl:contents">
                              <div className="flex-1 min-w-0 xl:col-span-2">
                                <span className="xl:hidden block text-[10px] font-bold text-slate-400 mb-0.5">Đơn giá (đ)</span>
                                <input type="number" className="w-full text-sm p-1.5 border border-slate-300 rounded-lg min-w-0 text-center" value={p.donGia} onChange={e => {
                                  userEditedPhuLieuRef.current = true;
                                  const next = [...dsPhuLieu]; next[idx].donGia = parseInt(e.target.value) || 0; setDsPhuLieu(next);
                                }} placeholder="Đơn giá..." />
                              </div>
                              <div className="xl:col-span-1 text-right text-sm font-bold text-emerald-600 whitespace-nowrap pb-1.5 xl:pb-0">{formatVNDShort(p.soLuong * p.donGia)}</div>
                              <button onClick={() => { userEditedPhuLieuRef.current = true; setDsPhuLieu(prev => prev.filter((_, i) => i !== idx)); }} className="text-rose-500 p-1.5 flex justify-center shrink-0 pb-1.5 xl:pb-1"><Trash2 className="w-4 h-4"/></button>
                            </div>
                          </div>
                        );
                      })}
                      {/* Footer tổng */}
                      {dsNhom.length > 0 && (
                        <div className="flex justify-between items-center pt-2 border-t border-slate-200 mt-1 px-2 text-xs font-semibold text-slate-600">
                          <span>{dsNhom.length} khoản mục</span>
                          <span className="text-emerald-700 text-sm">{formatVNDShort(nhomTotal)} tổng</span>
                        </div>
                      )}
                    </div>
                    )}
                  </div>
                );
              })}
              </div>
              )}
            </div>

              {/* BẢNG THỐNG KÊ VẢI VÀ PHỤ LIỆU */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                <div className="bg-[#103D4A] text-white p-5 rounded-2xl shadow-xl shadow-[#103D4A]/20 flex flex-col justify-center relative overflow-hidden group">
                  <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  <div className="text-center text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Tổng chi phí vải / SP</div>
                  <div className="text-3xl font-black text-center text-white drop-shadow-md">
                    {formatVND(tongTienVai / validTongSL_Colors)}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-bold relative z-10">
                    <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 font-mono">
                      Tổng vải: {formatTonKhoVai(modalMaterialOverview.tongKg)} kg
                    </span>
                    {isBo && modalMaterialOverview.tongKgAo > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-slate-200 font-mono text-[11px]">
                        Áo {formatTonKhoVai(modalMaterialOverview.tongKgAo)} + Quần {formatTonKhoVai(modalMaterialOverview.tongKgQuan)} kg
                      </span>
                    )}
                  </div>
                  {modalMaterialOverview.vaiItems.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 relative z-10">
                      {modalMaterialOverview.vaiItems.map((vItem) => {
                        const isWarn = !vItem.matchedInKho || vItem.thieu > 0;
                        return (
                          <span
                            key={vItem.key}
                            className={`px-2 py-0.5 rounded text-[10.5px] font-mono border ${
                              isWarn
                                ? "bg-rose-500/20 border-rose-300/50 text-rose-100"
                                : "bg-white/10 border-white/15 text-slate-100"
                            }`}
                            title={
                              vItem.matchedInKho
                                ? `Tồn kho: ${formatTonKhoVai(vItem.tonKho)} kg · Cần: ${formatTonKhoVai(vItem.canDung)} kg`
                                : `Chưa khớp mã kho · Cần: ${formatTonKhoVai(vItem.canDung)} kg`
                            }
                          >
                            {vItem.sku || vItem.tenVT}: <b>{formatTonKhoVai(vItem.canDung)} kg</b>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div className="mt-4 pt-3 border-t border-white/10 text-xs font-medium text-slate-300 flex flex-wrap justify-between items-center gap-2 relative z-10">
                     <div><span className="opacity-70">Tổng tiền vải:</span> <span className="text-slate-100 ml-1">{formatVND(tongTienVai)}</span></div>
                     <div><span className="opacity-70">Số màu:</span> <span className="text-slate-100 ml-1 font-bold">{dsMau.length} ({modalMaterialOverview.vaiItems.length} mã vải)</span></div>
                  </div>
                </div>

                <div className="bg-[#103D4A] text-white p-5 rounded-2xl shadow-xl shadow-[#103D4A]/20 flex flex-col justify-center relative overflow-hidden group">
                  <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  <div className="text-center text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Tổng chi phí phụ liệu / SP</div>
                  <div className="text-3xl font-black text-center text-white drop-shadow-md">
                    {formatVND(binhQuanPhuLieu)}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-bold relative z-10">
                    {modalMaterialOverview.boCount > 0 && (
                      <span className={`px-2 py-0.5 rounded-full border font-mono text-[11px] ${
                        modalMaterialOverview.boShort > 0
                          ? "bg-amber-400/20 border-amber-300/40 text-amber-100"
                          : "bg-emerald-400/20 border-emerald-300/40 text-emerald-100"
                      }`}>
                        Bo cổ: {modalMaterialOverview.boCount} mục{modalMaterialOverview.boShort > 0 ? ` (${modalMaterialOverview.boShort} thiếu)` : ""}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full border font-mono text-[11px] ${
                      modalMaterialOverview.nvtShort > 0
                        ? "bg-rose-400/20 border-rose-300/40 text-rose-100"
                        : "bg-white/10 border-white/20 text-slate-100"
                    }`}>
                      Phụ liệu / NVT: {modalMaterialOverview.nvtCount} mục{modalMaterialOverview.nvtShort > 0 ? ` (${modalMaterialOverview.nvtShort} thiếu)` : ""}
                    </span>
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/10 text-xs font-medium text-slate-300 flex flex-wrap justify-between items-center gap-2 relative z-10">
                     <div><span className="opacity-70">Tổng phụ liệu:</span> <span className="text-slate-100 ml-1">{formatVND(tongTienPhuLieu)}</span></div>
                     <div><span className="opacity-70">Số khoản mục:</span> <span className="text-slate-100 ml-1 font-bold">{activePhuLieuCount}</span></div>
                  </div>
                </div>
              </div>

            </div>

          {/* KHỐI 3: GIA CÔNG VÀ ĐƠN GIÁ */}
          <div className="order-last bg-[#F1E2BE] p-3.5 sm:p-5 rounded-xl border border-amber-300/80 shadow-sm mb-2">
            <h2 className="text-base sm:text-xl font-bold text-slate-900 mb-4 sm:mb-6 uppercase tracking-wide drop-shadow-sm">
              MẪU CÔNG ĐOẠN & CHI PHÍ
            </h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              {/* Công đoạn */}
              <div className="bg-white/25 p-3 sm:p-4 rounded-xl flex flex-col gap-3 sm:gap-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/10 pb-2.5">
                  <h3 className="font-bold text-slate-800 text-sm sm:text-base">1. GIA CÔNG SẢN XUẤT</h3>
<div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
<select 
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border rounded-lg shadow-sm bg-white font-bold text-[#2B4C3E]"
                    value={mauCongDoan}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const prevTemplateId = mauCongDoan;
                      autoAppliedStageTemplateRef.current = false;
                      userEditedPhanCongRef.current = true;
                      setMauCongDoan(nextId);
                      const nextStages = cloneGiaCongStages(
                        nextId === "MCD-QUAN" && !dsMauCongDoan.some(x => x.id === "MCD-QUAN")
                          ? buildDefaultGiaCongForModal("Quan")
                          : ((dsMauCongDoan.find(x => x.id === nextId)?.giaCong || []) as any[])
                      );
                      const mergedStages =
                        !prevTemplateId && userEditedOutsourceManuallyRef.current
                          ? mergeManualOutsourceIntoTemplateStages(nextStages as any, phanCong, loaiSP)
                          : nextStages;
                      if (nextId) {
                        userEditedOutsourceManuallyRef.current = false;
                      }
                      setPhanCong(mergedStages as any);
                      syncInTheuFromStages(mergedStages as any);
                    }}
                  >
                    <option value="">-- Chọn mẫu công đoạn --</option>
                    {!dsMauCongDoan.some(m => m.id === "MCD-QUAN") && (
                      <option value="MCD-QUAN">Mẫu: Quần</option>
                    )}
                    {dsMauCongDoan.map(m => <option key={m.id} value={m.id}>Mẫu: {m.ten}</option>)}
                  </select>
<button
  type="button"
  onClick={() => {
    const baseStages = visiblePhanCong.length > 0
      ? cloneGiaCongStages(visiblePhanCong as any[])
      : buildDefaultGiaCongForModal(loaiSP);
    setNewMauCD({ id: `cd_${Date.now()}`, ten: "", giaCong: baseStages });
    setShowTaoMauCD(true);
  }}
  className="px-2 py-1 text-xs bg-violet-600 text-white rounded font-bold hover:bg-violet-700 whitespace-nowrap shadow-sm"
>+ Tạo mẫu</button>
</div>
                </div>
                
                <div className="space-y-2">
                  {visiblePhanCong.map((kh, idx) => {
                    if (!kh) return null;
                    return (
                      <div key={idx} className="flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center bg-white p-2.5 sm:p-2 rounded-lg shadow-sm min-w-0">
                        <div className="flex items-center justify-between gap-2 sm:contents">
                          <div className="sm:col-span-3 font-bold sm:font-semibold text-slate-800 sm:text-slate-700 text-xs sm:text-sm sm:truncate" title={kh.tenCongDoan}>{kh.tenCongDoan}</div>
                          <div className="w-28 sm:w-auto sm:col-span-3 sm:order-3 relative shrink-0">
                            <input 
                              type="number" min={0}
                              className={`w-full px-2 py-1.5 border rounded-lg text-sm text-right pr-6 ${Number(kh.donGia) > 0 ? "border-slate-200" : "border-rose-300 bg-rose-50/50"}`}
                              value={kh.donGia}
                              onChange={(e) => {
                                autoAppliedStageTemplateRef.current = false;
                                userEditedPhanCongRef.current = true;
                                const nextGia = parseInt(e.target.value, 10) || 0;
                                setPhanCong((p) =>
                                  updateStageEntryInPhanCong(
                                    p,
                                    { id: kh.id, tenCongDoan: kh.tenCongDoan },
                                    { donGia: nextGia }
                                  )
                                );
                              }}
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">đ</span>
                          </div>
                        </div>
                        <div className="sm:col-span-6 sm:order-2 flex items-center gap-2 min-w-0 w-full">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold overflow-hidden border flex-shrink-0 text-[10px] ${kh.loaiNguoi === "xuong_ngoai" || isOutsourceStage(kh.tenCongDoan) ? "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200" : "bg-blue-100 text-blue-700 border-blue-200"}`}>
                            {kh.nguoiMa ? (
                              INTERNAL_NAMES[kh.nguoiMa] ? INTERNAL_NAMES[kh.nguoiMa].substring(0, 2) :
                              (nhanVienOptions.find(x => x.ma === kh.nguoiMa)?.ten?.substring(0, 2) ||
                               mergedDoiTacList.find(x => x.ma === kh.nguoiMa)?.tenDonVi?.replace("Xưởng ", "")?.substring(0, 2) ||
                               (kh.nguoiTen ? kh.nguoiTen.replace("Xưởng ", "").substring(0, 2) : "GC"))
                            ) : (isOutsourceStage(kh.tenCongDoan) ? "GC" : "NV")}
                          </div>
                          {(() => {
                            const stageOpts = getDoiTuongOptions(kh.tenCongDoan, loaiSP, nhanVienOptions, mergedDoiTacList, partnerQuotaByCode, quotaMonthLabel);
                            return (
                              <SearchableAssigneeSelect
                                ariaLabel={`Chọn phụ trách công đoạn ${kh.tenCongDoan}`}
                                value={kh.nguoiMa || ""}
                                fallbackLabel={kh.nguoiTen || INTERNAL_NAMES[kh.nguoiMa] || kh.nguoiMa}
                                options={stageOpts}
                                invalid={!kh.nguoiMa}
                                onChange={(val) => {
                                  autoAppliedStageTemplateRef.current = false;
                                  userEditedPhanCongRef.current = true;
                                  const nv = nhanVienOptions.find(n => n.ma === val);
                                  const dt = mergedDoiTacList.find(d => d.ma === val);
                                  const selectedName = val ? (INTERNAL_NAMES[val] || nv?.ten || dt?.tenDonVi || val) : "";
                                  setPhanCong((p) =>
                                    updateStageEntryInPhanCong(
                                      p,
                                      { id: kh.id, tenCongDoan: kh.tenCongDoan },
                                      { nguoiMa: val, nguoiTen: selectedName }
                                    )
                                  );
                                }}
                              />
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
                
                {/* Summary block cho Gia công sản xuất */}
                <div className="bg-[#103D4A] text-white p-5 rounded-2xl shadow-xl shadow-[#103D4A]/20 mt-auto flex flex-col justify-center relative overflow-hidden group">
                  <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  <div className="text-center text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Tổng gia công sản xuất / SP</div>
                  <div className="text-3xl font-black text-center text-white drop-shadow-md">
                    {formatVND(giaCong1SP)}
                  </div>
                  <div className="mt-5 pt-4 border-t border-white/10 text-xs font-medium text-slate-300 flex flex-wrap justify-between items-center gap-2 relative z-10">
                     <div><span className="opacity-70">Nội bộ:</span> <span className="text-slate-100 ml-1">{formatVND(visiblePhanCong.filter(kh => !isOutsourceStage(kh.tenCongDoan)).reduce((sum, kh) => sum + (kh.donGia || 0), 0))}</span></div>
                     <div><span className="opacity-70">Gia công ngoài:</span> <span className="text-slate-100 ml-1">{formatVND(visiblePhanCong.filter(kh => isOutsourceStage(kh.tenCongDoan)).reduce((sum, kh) => sum + (kh.donGia || 0), 0))}</span></div>
                  </div>
                </div>
              </div>

              {/* Chi Phí Cố Định */}
              <div className="flex flex-col gap-4 min-w-0">
                <div className="bg-white/25 p-3 sm:p-4 rounded-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/10 pb-2.5 mb-3">
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base">2. CHI PHÍ CỐ ĐỊNH / SẢN PHẨM</h3>
                    <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
                      <select
                        aria-label="Mẫu chi phí cố định"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border rounded-lg shadow-sm bg-white font-bold text-[#2B4C3E]"
                        value={matchMauChiPhiId(dsMauChiPhi, chiPhiCoDinh, mauChiPhi)}
                        onChange={(e) => {
                          const selectedId = e.target.value;
                          userEditedChiPhiRef.current = true;
                          if (!selectedId) {
                            setMauChiPhi("");
                            setChiPhiCoDinh({});
                            return;
                          }
                          const m = dsMauChiPhi.find((x) => x.id === selectedId);
                          if (m) {
                            setMauChiPhi(m.id);
                            setChiPhiCoDinh(cloneChiPhiMap(m.chiPhi));
                          }
                        }}
                      >
                        <option value="">-- Chọn mẫu --</option>
                        {dsMauChiPhi.map(m => <option key={m.id} value={m.id}>Mẫu: {m.ten}</option>)}
                      </select>
                      <button type="button" onClick={() => setShowTaoMauChiPhi(true)} className="px-2 py-1 text-xs bg-violet-600 text-white rounded font-bold hover:bg-violet-700 whitespace-nowrap shadow-sm">+ Tạo mẫu</button>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(chiPhiCoDinh).map(([key, val]) => (
                      <div key={key} className="flex justify-between items-center bg-white p-2 rounded shadow-sm">
                        <span className="text-sm font-semibold text-slate-700">{key}</span>
                        <input type="number" className="w-24 px-2 py-1 text-sm text-right border rounded font-mono font-bold text-[#2B4C3E]" value={val} onChange={e => { userEditedChiPhiRef.current = true; setChiPhiCoDinh(p => ({...p, [key]: parseInt(e.target.value)||0})); }} />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Summary block cho Chi phí cố định */}
                <div className="bg-[#103D4A] text-white p-5 rounded-2xl shadow-xl shadow-[#103D4A]/20 mt-auto flex flex-col justify-center relative overflow-hidden group">
                  <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  <div className="text-center text-xs font-semibold text-slate-300 mb-2 uppercase tracking-wider">Tổng chi phí cố định / SP</div>
                  <div className="text-3xl font-black text-center text-white drop-shadow-md">
                    {formatVND(tongChiPhiCoDinh)}
                  </div>
                  <div className="mt-5 pt-4 border-t border-white/10 text-xs font-medium text-slate-300 flex justify-between items-center relative z-10">
                     <div><span className="opacity-70">Số khoản mục:</span> <span className="text-slate-100 ml-1 font-bold">{Object.keys(chiPhiCoDinh).length}</span></div>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Overall Summary Box - span full width */}
            <div className="bg-[#103D4A] text-white p-8 rounded-2xl shadow-2xl shadow-[#103D4A]/20 mt-8 flex flex-col justify-center relative overflow-hidden group">
               <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-400"></div>
               <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
               <div className="text-center text-sm font-bold text-slate-300 mb-3 uppercase tracking-[0.2em] relative z-10">Tổng chi phí bình quân / SP</div>
               <div className="text-5xl font-black text-center text-yellow-300 drop-shadow-lg tracking-tight relative z-10">
                 {formatVND(giaVonBinhQuan)}
               </div>
               <div className="mt-8 pt-5 border-t border-white/20 flex flex-wrap justify-center gap-x-12 gap-y-6 relative z-10">
                 <div className="flex flex-col items-center"><span className="text-slate-300/80 text-xs uppercase tracking-wider mb-1 font-semibold">Giá vải</span><span className="text-lg font-bold text-white drop-shadow-sm">{formatVND(binhQuanVai)}</span></div>
                 <div className="flex flex-col items-center"><span className="text-slate-300/80 text-xs uppercase tracking-wider mb-1 font-semibold">Nguyên liệu</span><span className="text-lg font-bold text-white drop-shadow-sm">{formatVND(binhQuanPhuLieu)}</span></div>
                 <div className="flex flex-col items-center"><span className="text-slate-300/80 text-xs uppercase tracking-wider mb-1 font-semibold">Gia công</span><span className="text-lg font-bold text-white drop-shadow-sm">{formatVND(giaCong1SP)}</span></div>
                 <div className="flex flex-col items-center"><span className="text-slate-300/80 text-xs uppercase tracking-wider mb-1 font-semibold">Cố định</span><span className="text-lg font-bold text-white drop-shadow-sm">{formatVND(tongChiPhiCoDinh)}</span></div>
               </div>
            </div>
          </div>
          
          {/* KHỐI 4: NHẬP THỰC TẾ - Đã chuyển sang kênh của tổ cắt */}

        </div>

        {/* Footer Buttons */}
        <div className="shrink-0 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 md:py-4 flex flex-col md:flex-row items-stretch md:items-center justify-between border-t border-slate-200 rounded-b-xl gap-2.5 md:gap-3 w-full">
          
          {/* Right Actions (Primary) - Đưa lên trên ở mobile */}
          <div className="grid grid-cols-2 sm:flex sm:flex-row items-stretch sm:items-center gap-2 md:gap-3 order-1 md:order-2 w-full md:w-auto">
            {/* Tam cap 2: xac nhan lenh da du dieu kien */}
            <button
              className={`flex-1 md:flex-none px-3 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-blue-700 bg-blue-50 border border-blue-200 transition-all text-center justify-center ${isLocked || isSaving || isWaitingDetail ? "opacity-50 cursor-not-allowed" : "hover:bg-blue-100 hover:border-blue-300"}`}
              onClick={() => handleSave("DaTao")}
              disabled={isLocked || isSaving || isWaitingDetail}
            >
              {isWaitingDetail ? "Đang tải chi tiết..." : isSaving ? "Đang lưu..." : "Hoàn tất lệnh"}
            </button>

            {/* Tam cap 1 (CTA chinh): chuyen sang khau san xuat tiep theo */}
            <button
              className={`flex-1 md:flex-none px-3 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white bg-[#F0A619] transition-all flex items-center justify-center gap-1.5 sm:gap-2 ${isLocked || isSaving || isWaitingDetail ? "opacity-50 cursor-not-allowed" : "hover:bg-[#d9930f] shadow-md shadow-[#F0A619]/30 hover:shadow-lg hover:shadow-[#F0A619]/40 hover:-translate-y-0.5"}`}
              onClick={() => handleSave("ChuyenTiep")}
              disabled={isLocked || isSaving || isWaitingDetail}
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>{isWaitingDetail ? "Đang tải..." : isSaving ? "Đang lưu..." : "Lưu & chuyển khâu"}</span>
            </button>
          </div>

          {/* Left Actions (Secondary) - Nằm dưới ở mobile */}
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 order-2 md:order-1 w-full md:w-auto">
            <button
              onClick={onClose}
              className="px-3 py-1.5 md:py-2 rounded-lg text-sm font-semibold text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-all"
            >
              Đóng
            </button>
            
            <span className="hidden md:block w-px h-6 bg-slate-200 mx-1" />
            
            <button
              className={`px-3 py-1.5 md:px-4 md:py-2 rounded-lg font-semibold text-sm text-slate-500 bg-transparent border border-slate-300 transition-all ${isLocked || isSaving || isWaitingDetail ? "opacity-50 cursor-not-allowed" : "hover:bg-slate-50 hover:border-slate-400"}`}
              onClick={() => handleSave("Nhap")}
              disabled={isLocked || isSaving || isWaitingDetail}
            >
              {isWaitingDetail ? "Đang tải..." : isSaving ? "Đang lưu..." : "Lưu nháp"}
            </button>
            
            <button
              onClick={handleInPhieuGiaCong}
              className="px-3 py-1.5 md:px-4 md:py-2 rounded-lg font-semibold text-sm text-slate-600 bg-transparent border border-slate-300 hover:bg-slate-50 hover:border-slate-400 transition-all flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> In phiếu
            </button>

            {editId && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Bạn có chắc chắn muốn xoá lệnh cắt ${editId}?\nHành động này sẽ xóa dữ liệu trên hệ thống và không thể hoàn tác.`)) {
                    xoaLenhCat(editId, user!);
                    toast.success(`Đã xoá lệnh cắt ${editId}`);
                    onClose();
                  }
                }}
                className="px-3 py-1.5 md:px-4 md:py-2 rounded-lg font-semibold text-sm text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 hover:border-rose-300 transition-all flex items-center gap-1.5"
                title="Xoá lệnh cắt này"
              >
                <Trash2 className="w-4 h-4" /> Xoá lệnh
              </button>
            )}
            
            <div className="relative">
              <button
                onClick={() => setZaloPickerOpen(v => !v)}
                className="px-3 py-1.5 md:px-4 md:py-2 rounded-lg font-semibold text-sm text-sky-600 bg-transparent border border-sky-300 hover:bg-sky-50 hover:border-sky-400 transition-all flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" /> Zalo
              </button>
              {zaloPickerOpen && (
                <div className="absolute bottom-full mb-2 left-0 md:left-auto md:right-0 w-[calc(100vw-32px)] md:w-72 max-w-[280px] bg-white border border-slate-200 rounded-xl shadow-xl z-[150] overflow-hidden">
                  <div className="px-3 py-2 text-xs font-bold text-slate-500 bg-slate-50 border-b border-slate-200">
                    Chọn người nhận - họ chỉ thấy giá của chính mình
                  </div>
                  {phanCong.length === 0 && (
                    <div className="px-3 py-3 text-xs text-slate-400">Chưa có phân công gia công nào</div>
                  )}
                  {visiblePhanCong.map((item, i) => (
                    <button
                      key={i}
                      onClick={() => handleShareZaloItem(item)}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-sky-50 border-b border-slate-100 last:border-0 flex items-center justify-between"
                    >
                      <span className="font-medium text-slate-700">{item.tenCongDoan} · {item.nguoiTen}</span>
                      <span className="text-xs text-slate-400">{item.soLuong ?? 0}×{(item.donGia ?? 0).toLocaleString("vi-VN")}đ</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>


  {/* Modal Tạo Mẫu Công Đoạn */}
  {showTaoMauCD && (
    <MauCDModal
      zIndexClass="z-[110]"
      dsMauCongDoan={dsMauCongDoan}
      newMauCD={newMauCD}
      setNewMauCD={setNewMauCD}
      customStepName={customStepName}
      setCustomStepName={setCustomStepName}
      onClose={() => setShowTaoMauCD(false)}
      onSave={() => {
        const resolvedId = newMauCD.id || "cd_" + Date.now();
        const clonedStages = cloneGiaCongStages(newMauCD.giaCong as any[]);
        themMauCongDoan({ id: resolvedId, ten: newMauCD.ten.trim(), giaCong: clonedStages as any });
        setShowTaoMauCD(false);
        autoAppliedStageTemplateRef.current = false;
        userEditedPhanCongRef.current = true;
        userEditedOutsourceManuallyRef.current = false;
        setMauCongDoan(resolvedId);
        setPhanCong(clonedStages as any);
      }}
    />
  )}

  {/* Modal Tạo Mẫu Chi Phí Cố Định */}
  {showTaoMauChiPhi && (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-bold mb-4 text-slate-900">Tạo Mẫu Chi Phí Mới</h3>
        <div className="space-y-3 mb-6">
          <div>
            <label className="block text-sm font-bold mb-1 text-slate-900">Tên Mẫu</label>
            <input className="w-full px-3 py-2 border rounded text-slate-900" placeholder="VD: Chi Phí Hàng Thun" value={newMauChiPhi.ten} onChange={e => setNewMauChiPhi(prev => ({ ...prev, ten: e.target.value, id: e.target.value.replace(/\s/g, "") || "cp_" + Date.now() }))} />
          </div>
          {Object.entries(newMauChiPhi.chiPhi).map(([tenKhoan, donGia]) => (
            <div key={tenKhoan} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1">
                <button onClick={() => {
                  const newChiPhi = { ...newMauChiPhi.chiPhi };
                  delete newChiPhi[tenKhoan];
                  setNewMauChiPhi(prev => ({ ...prev, chiPhi: newChiPhi }));
                }} className="text-rose-500 hover:bg-rose-100 p-1 rounded">
                  <Trash2 className="w-4 h-4" />
                </button>
                <span className="text-sm font-medium flex-1 text-slate-900">{tenKhoan}</span>
              </div>
              <div className="flex items-center gap-1 w-32 border rounded px-2">
                <input type="number" className="w-full py-1 focus:outline-none bg-transparent text-slate-900" placeholder="Đơn giá" value={donGia || ""} onChange={e => {
                  const newChiPhi = { ...newMauChiPhi.chiPhi };
                  newChiPhi[tenKhoan] = parseInt(e.target.value) || 0;
                  setNewMauChiPhi(prev => ({ ...prev, chiPhi: newChiPhi }));
                }} />
                <span className="text-xs text-slate-400">đ</span>
              </div>
            </div>
          ))}
          {/* Thêm khoản chi phí mới */}
          <div className="flex items-center gap-2 mt-4 pt-2 border-t border-slate-100">
            <input 
              className="flex-1 px-3 py-1.5 border rounded text-sm text-slate-900" 
              placeholder="Nhập khoản chi phí mới..." 
              value={customChiPhiName} 
              onChange={e => setCustomChiPhiName(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && customChiPhiName.trim()) {
                  setNewMauChiPhi(prev => ({ ...prev, chiPhi: { ...prev.chiPhi, [customChiPhiName.trim()]: 0 } }));
                  setCustomChiPhiName("");
                }
              }}
            />
            <button onClick={() => {
              if (customChiPhiName.trim()) {
                setNewMauChiPhi(prev => ({ ...prev, chiPhi: { ...prev.chiPhi, [customChiPhiName.trim()]: 0 } }));
                setCustomChiPhiName("");
              }
            }} className="px-3 py-1.5 bg-slate-100 text-slate-700 font-medium text-sm rounded hover:bg-slate-200 whitespace-nowrap">+ Thêm</button>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={() => setShowTaoMauChiPhi(false)} className="px-4 py-2 border rounded text-slate-600">Huỷ</button>
          <button onClick={() => {
            if (!newMauChiPhi.ten.trim()) { toast.error("Vui lòng nhập tên mẫu"); return; }
            const resolvedId = newMauChiPhi.id || "cp_" + Date.now();
            themMauChiPhi({ id: resolvedId, ten: newMauChiPhi.ten, chiPhi: newMauChiPhi.chiPhi });
            setShowTaoMauChiPhi(false);
            userEditedChiPhiRef.current = true;
            setMauChiPhi(resolvedId);
            setChiPhiCoDinh(cloneChiPhiMap(newMauChiPhi.chiPhi));
            toast.success("Đã lưu mẫu chi phí");
          }} className="px-4 py-2 bg-violet-600 text-white rounded font-bold">Lưu Mẫu</button>
        </div>
      </div>
    </div>
  )}


      </div>

    {previewImage && (
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4" onClick={() => setPreviewImage(null)}>
        <div className="relative max-w-[95vw] max-h-[92vh] rounded-xl bg-white p-3 shadow-2xl" onClick={e => e.stopPropagation()}>
          <img src={previewImage.url} alt={previewImage.name} className="max-w-[90vw] max-h-[82vh] object-contain rounded-lg" />
          <div className="flex justify-center gap-2 pt-3">
            <a href={previewImage.url} download={previewImage.name} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-bold">Tải về</a>
            <button type="button" onClick={() => setPreviewImage(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-sm font-bold">Đóng</button>
          </div>
        </div>
      </div>
    )}

    {previewPhuLieu && (
      <PhuLieuPreviewModal
        target={previewPhuLieu}
        hydratedImages={hydratedPhuLieuImages}
        onImageResolved={handlePhuLieuImageResolved}
        onClose={() => setPreviewPhuLieu(null)}
      />
    )}

    {/* ============ AI MOCKUP MODAL (MiniMax image-01) - component riêng ============ */}
    {aiMockupIdx !== null && (
      <AIMockupModal
        open={true}
        onClose={() => setAiMockupIdx(null)}
        onApply={applyAIMockup}
        colorIndex={aiMockupIdx}
        colorName={dsMau[aiMockupIdx]?.ten || ""}
        productName={tenSP}
        defaultPrompt={buildAiPrompt(aiMockupIdx)}
      />
    )}

    {/* ============ CHỌN PHIẾU IN A4 (LỆNH CẮT / KIỂM ĐẾM) ============ */}
    <ChonPhieuInModal
      open={printModalOpen}
      onClose={() => setPrintModalOpen(false)}
      lenhCat={currentPrintData}
    />

    {/* ============ TẠO BẢNG TỈ LỆ SIZE MODAL ============ */}
    {openAddSizeRatioModal && (
      <AddSizeRatioModal
        onClose={() => setOpenAddSizeRatioModal(false)}
        onSelectPreset={(p) => {
          setSelectedPresetId(p.id);
          setTiLeSize(p.value);
          handleSelectPreset(p.id);
          setOpenAddSizeRatioModal(false);
          toast.success(`Đã áp dụng bảng size: ${p.label}`);
        }}
      />
    )}

    <ConfirmDialog
      open={confirmForwardOpen}
      onClose={() => setConfirmForwardOpen(false)}
      onConfirm={() => {
        setConfirmForwardOpen(false);
        void handleSave("ChuyenTiep", true);
      }}
      loading={isSaving}
      variant="warning"
      title="Xác nhận chuyển khâu sang Tổ cắt"
      description={`Bạn có đồng ý chuyển khâu lệnh cắt ${editing?.id || maSP || ""}${tenSP ? ` (${tenSP})` : ""} sang Tổ cắt không?\n\nKhi xác nhận, lệnh cắt sẽ hiển thị tại mục Tổ Cắt – Việc của tôi và tự động xuất kho vải theo định mức.`}
      confirmLabel="Đồng ý chuyển khâu"
      cancelLabel="Huỷ"
    />
  </ResponsiveModal>
  );

}
