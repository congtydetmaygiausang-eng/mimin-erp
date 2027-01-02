"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  Package, AlertCircle, TrendingUp,
  Scissors, FileText, BarChart3, Plus, X,
  History, Search, ArrowDownToLine, ArrowUpFromLine, Filter,
  Sparkles, Layers, CheckCircle2, ChevronRight,
  ShieldCheck, Zap, Info, RefreshCw, SlidersHorizontal,
  LayoutGrid, List, Eye, Edit3, RotateCcw, Droplets, Printer, Download,
  Trash2, Loader2, AlertTriangle, ClipboardList, Clock
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { DropImageZone } from "@/components/ui/DropImageZone";
import { logAudit } from "@/lib/audit-log";
import { canEdit } from "@/lib/permissions";
import {
  getAllInventory, truTonKho, nhapKho, updateVaiInfo,
  getInventoryByMaVT, upsertInventoryItem, deleteInventoryItem, subscribeInventoryChanges,
  goiYVai, syncInventoryWithSupabase,
  baoCaoVaiTheoLSX, DINH_MUC_VAI, HAO_HUT_MAC_DINH,
  addNewVai, getVaiImages,
  type BaoCaoVai, type ThuongHieuVai, detectThuongHieuVai
} from "@/lib/inventory-engine";
import { KHO_VAI, formatVND, type KhoVai } from "@/lib/data/real-data";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { ALL_REAL_PHIEU } from "@/lib/real-workflow-data";
import { Portal } from "@/components/ui/Portal";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { useKho } from "@/lib/data/kho-store";
import { uploadProductFile } from "@/lib/product-upload";
import { KeHoachNhuomTab } from "./components/KeHoachNhuomTab";
import { VaiChinhSuaModal } from "./components/VaiChinhSuaModal";
import {
  getChiTietGia3Khau, saveChiTietGia3Khau, PRESETS_VAI_MAU,
  type ChiTietGia3Khau, type PresetVaiMau
} from "@/lib/fabric-cost-breakdown";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { getFabricSwatchImage, isMismatchedLegacySwatch } from "@/lib/fabric-swatches";
import { downloadBangMauVaiA4Html, openBangMauVaiA4PrintWindow } from "@/lib/bang-mau-vai-print";
import {
  NGUON_VAI_TON_KHO_VALUE,
  PRE_IMPORT_SOURCE,
  PRE_IMPORT_RETURN_SOURCE,
  buildPreImportLedger,
  buildVaiNhapSubmissionMeta,
  createPreImportEntryId,
  formatPreImportNote,
  formatPreImportReturnNote,
  getOpenPreImportsForSku,
  isFabricTransactionForDisplay,
  planPreImportReturnAllocations,
  resolveVaiNhapSourceChange,
  resolveVaiTonKhoUnitPrice,
  type PreImportEntry,
} from "@/lib/kho-vai-nhap-utils";

const LOAI_VAI_OPTIONS = ["Cotton 100%", "Cá sấu", "Polyester 4 chiều"] as const;
type KhoVaiWithImage = KhoVai & { imageUrl?: string };
type NewVaiForm = {
  tenVT: string;
  mauSac: string;
  maMau: string;
  maMauPtn: string;
  donGia: number;
  ghiChu: string;
  previewImg: string;
  thuongHieu: ThuongHieuVai;
};

type LoVaiMoc = {
  id: string;
  maLoMoc?: string;
  maLenhDet?: string;
  loaiVai?: string;
  soKg: number;
  soCay: number;
  soKgLoi: number;
  ngayNhap: string;
  kho?: string;
  trangThai?: string;
};

function dataUrlToFile(dataUrl: string, name: string): File {
  const [header, encoded] = dataUrl.split(",");
  const mime = header.match(/data:([^;]+)/)?.[1] || "image/jpeg";
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  return new File([bytes], name, { type: mime });
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const value = error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    return [value.message, value.details, value.hint, value.code].filter((item): item is string => typeof item === "string" && item.length > 0).join(" · ") || JSON.stringify(error);
  }
  return String(error || "Lỗi không xác định");
}

type NhapTruocVaiInfo = {
  kg: number;
  loId?: string;
  ghiChu?: string;
  at: string;
  by: string;
};

export default function KhoVaiPage() {
  const { user } = useSession();
  const { giaoDich: rawStoreGiaoDich, themGiaoDich } = useKho();
  const isAdmin = canEdit(user?.role, "kho-vai");
  const [inventory, setInventory] = useState<KhoVai[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("mimin_kho_vai_v2_inventory");
        // Wait, where does getAllInventory get it from? I will just use getAllInventory()
        // since it's imported from @/lib/inventory-engine
        return getAllInventory();
      } catch { }
    }
    return [];
  });
  const [tab, setTab] = useState<"thanhpham" | "nhaptruoc" | "kehoachnhuom" | "baocao" | "danhmuc" | "lichsu" | "doinhapkho">(() => {
    if (typeof window !== "undefined") {
      try {
        const p = new URLSearchParams(window.location.search).get("tab");
        // "moc" gộp vào "kehoachnhuom" (bỏ tab Vải mộc riêng để khỏi trùng lặp với
        // phần Mẻ Nhuộm Từ Quy Trình trong Kế Hoạch Nhuộm) — link cũ vẫn mở đúng chỗ.
        if (p === "moc") return "kehoachnhuom";
        if (p === "kehoachnhuom" || p === "thanhpham" || p === "nhaptruoc" || p === "baocao" || p === "danhmuc" || p === "lichsu" || p === "doinhapkho") {
          return p as any;
        }
      } catch { }
    }
    return "thanhpham";
  });
  const [searchVai, setSearchVai] = useState("");
  const [thuongHieuFilter, setThuongHieuFilter] = useState<"ALL" | "manpj" | "polomimin">("ALL");
  const [filterLoaiGD, setFilterLoaiGD] = useState<"TAT_CA" | "NHAP" | "XUAT">("TAT_CA");
  const [nhapTruocFilter, setNhapTruocFilter] = useState<"TAT_CA" | "CHUA_TRA" | "DA_TRA_DU">("TAT_CA");
  const [baoCaoLenSX, setBaoCaoLenSX] = useState("LSX-2026-001");
  const [showNhap, setShowNhap] = useState<string | null>(null);
  const [showNhapMode, setShowNhapMode] = useState<"lo" | "ncc">("lo");
  const [showNhapLoId, setShowNhapLoId] = useState<string | null>(null);
  const [nhapTruocMap, setNhapTruocMap] = useState<Record<string, NhapTruocVaiInfo>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_vai_nhap_truoc_map");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [nhapTruocModal, setNhapTruocModal] = useState<{
    mode: "nhap" | "tra";
    vai: KhoVai;
    loId?: string;
    targetEntryId?: string;
  } | null>(null);
  const [nhapTruocKg, setNhapTruocKg] = useState<string>("");
  const [nhapTruocLoId, setNhapTruocLoId] = useState<string>("");
  const [nhapTruocLenhRef, setNhapTruocLenhRef] = useState<string>("");
  const [nhapTruocTargetEntryId, setNhapTruocTargetEntryId] = useState<string>("");
  const [nhapTruocGhiChu, setNhapTruocGhiChu] = useState<string>("");
  const [nhapTruocSaving, setNhapTruocSaving] = useState(false);

  const knownFabricSkus = useMemo(() => new Set(inventory.map((v) => v.maVT)), [inventory]);
  const giaoDich = useMemo(
    () =>
      rawStoreGiaoDich
        .filter((g) => isFabricTransactionForDisplay(g, knownFabricSkus))
        .sort((a, b) => (b.ngay || "").localeCompare(a.ngay || "") || (b.id || "").localeCompare(a.id || "")),
    [rawStoreGiaoDich, knownFabricSkus]
  );
  const preImportLedger = useMemo(
    () => buildPreImportLedger(giaoDich, nhapTruocMap),
    [giaoDich, nhapTruocMap]
  );
  const effectiveNhapTruocMap = useMemo<Record<string, NhapTruocVaiInfo>>(() => {
    const merged: Record<string, NhapTruocVaiInfo> = {};
    for (const [maVT, info] of Object.entries(preImportLedger.openSummaryByMaVT)) {
      const localLegacy = nhapTruocMap[maVT];
      merged[maVT] = {
        kg: info.totalOpenKg,
        loId: info.loId || localLegacy?.loId,
        ghiChu: localLegacy?.ghiChu || (info.latestLenhRef ? `Lệnh ${info.latestLenhRef}` : undefined),
        at: localLegacy?.at || "",
        by: localLegacy?.by || "",
      };
    }
    return merged;
  }, [preImportLedger.openSummaryByMaVT, nhapTruocMap]);
  const [showTaoMa, setShowTaoMa] = useState(false);
  const [uploadingVT, setUploadingVT] = useState<string | null>(null);
  const [editingVT, setEditingVT] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<KhoVai>>({});
  const [deletingVai, setDeletingVai] = useState<KhoVai | null>(null);
  const [viewingVai, setViewingVai] = useState<KhoVai | null>(null);
  const [editingDanhMucVai, setEditingDanhMucVai] = useState<KhoVai | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [vaiImages, setVaiImages] = useState<Record<string, string>>({});
  const [vaiColorCodes, setVaiColorCodes] = useState<Record<string, { maMau?: string; maMauPTN?: string }>>({});
  const [danhMucFilter, setDanhMucFilter] = useState<"all" | "polomimin" | "manpj">("all");
  const [danhMucSearch, setDanhMucSearch] = useState("");
  const [previewImage, setPreviewImage] = useState<{ src: string; alt: string } | null>(null);
  const [vaiMoc, setVaiMoc] = useState<LoVaiMoc[]>([]);
  // Form tạo mã vải mới — bind thật
  const [newVaiForm, setNewVaiForm] = useState<NewVaiForm>({
    tenVT: LOAI_VAI_OPTIONS[0],
    mauSac: "",
    maMau: "",
    maMauPtn: "",
    donGia: 0,
    ghiChu: "",
    previewImg: "",
    thuongHieu: "polomimin",
  });
  const [draftMauCodes, setDraftMauCodes] = useState<Record<string, { maMau: string; maMauPtn: string }>>({});
  const [savingMauCodeSkus, setSavingMauCodeSkus] = useState<Record<string, boolean>>({});
  const newVaiImgRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const getEffectiveVaiImage = (v: KhoVai) => {
    const swatch = getFabricSwatchImage(v.mauSac || v.tenVT, v.maVT);
    const custom = vaiImages[v.maVT] || (v as KhoVaiWithImage).imageUrl;
    if (
      custom &&
      !custom.includes("1787667") &&
      !custom.includes("1787648") &&
      !(custom.includes("san-pham-media/kho-vai-moi/") && swatch.startsWith("/swatches/vai/")) &&
      !isMismatchedLegacySwatch(custom, v.mauSac || v.tenVT, v.maVT)
    ) {
      return custom;
    }
    return swatch;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && uploadingVT) {
      try {
        const imageUrl = await uploadProductFile(file, `kho-vai-${uploadingVT}`);
        const currentVai = inventory.find(v => v.maVT === uploadingVT);
        if (currentVai) {
          const updatedVai: KhoVaiWithImage = { ...currentVai, imageUrl };
          await upsertInventoryItem(updatedVai);
          updateVaiInfo(uploadingVT, { imageUrl } as Partial<KhoVai>, { skipRemoteSync: true });
          setVaiImages(prev => ({ ...prev, [uploadingVT]: imageUrl }));
          setInventory(prev => prev.map(v => v.maVT === uploadingVT ? updatedVai : v));
          setEditingDanhMucVai(prev => (prev && prev.maVT === uploadingVT ? updatedVai : prev));
          setViewingVai(prev => (prev && prev.maVT === uploadingVT ? updatedVai : prev));
        }
        toast.success("Đã tải ảnh lên và lưu thành công (nén tự động)!");
      } catch (err) {
        toast.error("Lỗi khi xử lý ảnh");
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadingVT(null);
  };

  useEffect(() => {
    setInventory(getAllInventory());
    const localImages = getVaiImages();
    setVaiImages(localImages); // Load ảnh persistent từ localStorage
    try {
      const rawCodes = localStorage.getItem("mimin_kho_vai_color_codes");
      const saved: Record<string, { maMau?: string; maMauPTN?: string; phanLoai?: string }> = rawCodes ? JSON.parse(rawCodes) : {};
      const defaults: Record<string, { maMau: string; maMauPTN: string; phanLoai: string }> = {
        "VAI-01": { maMau: "GSA-D0-WH-0-01-00-0008", maMauPTN: "D0-WH-0-01-00-0008", phanLoai: "POLOMIMIN" },
        "VAI-02": { maMau: "MVA-D0-GY-0-01-00-0129", maMauPTN: "D0-GY-0-01-00-0129", phanLoai: "MAN PJ" },
        "VAI-03": { maMau: "GSA-D0-YL-0-01-00-0013", maMauPTN: "D0-YL-0-01-00-0013", phanLoai: "POLOMIMIN" },
        "VAI-04": { maMau: "GSA-D0-YL-0-01-00-0005", maMauPTN: "D0-YL-0-01-00-0005", phanLoai: "POLOMIMIN" },
        "VAI-06": { maMau: "", maMauPTN: "D0-GY-0-01-00-0132", phanLoai: "POLOMIMIN" },
        "VAI-08": { maMau: "MVA-D0-GR-0-01-00-0066", maMauPTN: "D0-GR-0-01-00-0066", phanLoai: "MAN PJ" },
        "VAI-09": { maMau: "GSA-D0-GY-0-02-00-0018", maMauPTN: "D0-GY-0-02-00-0018", phanLoai: "POLOMIMIN" },
        "VAI-10": { maMau: "GSA-D0-GY-0-01-00-0017", maMauPTN: "D0-GY-0-01-00-0017", phanLoai: "POLOMIMIN" },
        "VAI-11": { maMau: "GSA-D0-BL-0-03-00-0017", maMauPTN: "D0-BL-0-03-00-0017", phanLoai: "POLOMIMIN" },
        "VAI-12": { maMau: "GSA-D0-BL-0-06-00-0018", maMauPTN: "D0-BL-0-06-00-0018", phanLoai: "POLOMIMIN" },
        "VAI-13": { maMau: "", maMauPTN: "D0-BK-0-11-00-0014", phanLoai: "POLOMIMIN" },
        "VAI-14": { maMau: "MVA-D0-BK-0-12-00-0104", maMauPTN: "D0-BK-0-12-00-0104", phanLoai: "POLOMIMIN" },
        "VAI-15": { maMau: "MVA-D0-BL-0-05-00-0111", maMauPTN: "D0-BL-0-05-00-0111", phanLoai: "POLOMIMIN" },
        "VAI-16": { maMau: "MVA-D0-BL-0-01-00-0117", maMauPTN: "D0-BL-0-01-00-0117", phanLoai: "MAN PJ" },
        "VAI-17": { maMau: "MVA-D0-BR-0-01-00-0068", maMauPTN: "D0-BR-0-01-00-0068", phanLoai: "POLOMIMIN" },
        "VAI-18": { maMau: "GSA-D0-BR-0-01-00-0016", maMauPTN: "D0-BR-0-01-00-0016", phanLoai: "POLOMIMIN" },
        "VAI-20": { maMau: "GSA-D0-GY-0-01-00-0019", maMauPTN: "D0-GY-0-01-00-0019", phanLoai: "POLOMIMIN" },
        "VAI-22": { maMau: "GSA-D0-BR-0-02-00-0017", maMauPTN: "D0-BR-0-02-00-0017", phanLoai: "POLOMIMIN" },
        "VAI-23": { maMau: "GSA-D0-GY-0-04-00-0035", maMauPTN: "D0-GY-0-04-00-0035", phanLoai: "POLOMIMIN" },
        "VAI-26": { maMau: "MVA-D0-BR-0-02-00-0069", maMauPTN: "D0-BR-0-02-00-0069", phanLoai: "MAN PJ" },
        "VAI-28": { maMau: "GSA-D0-WH-0-01-00-0011", maMauPTN: "D0-WH-0-01-00-0011", phanLoai: "POLOMIMIN" },
        "VAI-32": { maMau: "GSA-D0-YL-0-01-00-0019", maMauPTN: "D0-YL-0-01-00-0019", phanLoai: "POLOMIMIN" },
        "VAI-33": { maMau: "GSA-D0-GY-0-01-00-0039", maMauPTN: "D0-GY-0-01-00-0039", phanLoai: "POLOMIMIN" },
        "VAI-34": { maMau: "", maMauPTN: "D0-RD0-09-00-0081", phanLoai: "POLOMIMIN" },
      };
      const merged = { ...saved };
      for (const [sku, def] of Object.entries(defaults)) {
        const cur = merged[sku] || {};
        merged[sku] = {
          maMau: cur.maMau ? cur.maMau : def.maMau,
          maMauPTN: cur.maMauPTN ? cur.maMauPTN : def.maMauPTN,
          phanLoai: cur.phanLoai ? cur.phanLoai : def.phanLoai,
        };
      }
      localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(merged));
      setVaiColorCodes(merged);
    } catch { /* ignore */ }
    try {
      const rawMoc = localStorage.getItem("mimin_lo_moc");
      setVaiMoc(rawMoc ? JSON.parse(rawMoc) : []);
    } catch { setVaiMoc([]); }
    syncInventoryWithSupabase().then(async () => {
      const syncedInventory = getAllInventory();
      // Tự chuyển các ảnh cũ chỉ có trên máy người nhập lên dữ liệu dùng chung.
      await Promise.all(
        syncedInventory.map(async (vai) => {
          const localImage = localImages[vai.maVT];
          const remoteImage = (vai as KhoVaiWithImage).imageUrl;
          if (!localImage || remoteImage) return;
          const sharedUrl = localImage.startsWith("data:")
            ? await uploadProductFile(dataUrlToFile(localImage, `${vai.maVT}.jpg`), `kho-vai-${vai.maVT}`)
            : localImage;
          await upsertInventoryItem({ ...vai, imageUrl: sharedUrl } as KhoVaiWithImage);
        }),
      ).catch(() => undefined);
      localStorage.removeItem("mimin_kho_vai_images");
      await syncInventoryWithSupabase();
      setInventory(getAllInventory());
    });
    return subscribeInventoryChanges(() => {
      setInventory(getAllInventory());
    });
  }, []);

  const refresh = () => {
    setInventory(getAllInventory());
    try {
      const rawMoc = localStorage.getItem("mimin_lo_moc");
      setVaiMoc(rawMoc ? JSON.parse(rawMoc) : []);
    } catch { setVaiMoc([]); }
  };

  // Chế độ xem: Dạng Danh Sách (list) hoặc Dạng Thẻ (card)
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("mimin_kho_vai_view_mode") as ViewMode | null;
        if (saved === "list" || saved === "card") return saved;
      } catch { }
    }
    return "list"; // Mặc định Dạng Danh Sách theo thói quen quản lý của anh Cường
  });

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("mimin_kho_vai_view_mode", mode);
    }
  };

  // Bộ lọc nâng cao: Loại vải, Tình trạng tồn kho, Sắp xếp
  const [loaiVaiFilter, setLoaiVaiFilter] = useState<string>("ALL");
  const [tonKhoFilter, setTonKhoFilter] = useState<"ALL" | "DOI_DAO" | "BINH_THUONG" | "SAP_HET" | "HET_HANG">("ALL");
  const [sortBy, setSortBy] = useState<"ma_asc" | "ton_desc" | "ton_asc" | "gia_desc" | "gia_asc" | "ten_asc">("ma_asc");
  const [zoomImage, setZoomImage] = useState<{ src: string; alt?: string } | null>(null);

  // Helper đảm bảo lấy đơn giá vải hợp lệ, chuẩn hoá giá rác > 200k về giá 3 khâu chuẩn
  const getValidDonGiaVai = (v: KhoVai): number => {
    if (v.donGia > 0 && v.donGia <= 250000) {
      return v.donGia;
    }
    const ct = getChiTietGia3Khau(v.maVT, v.tenVT, v.mauSac, v.donGia);
    return ct.donGiaQuyDoi || 74000;
  };

  const getTonKhoColor = (tonKho: number) => {
    if (tonKho === 0) return "text-rose-600 dark:text-rose-400";
    if (tonKho < 100) return "text-amber-600 dark:text-amber-400";
    if (tonKho >= 300) return "text-emerald-600 dark:text-emerald-400";
    return "text-teal-700 dark:text-teal-400";
  };

  const getTonKhoBadge = (tonKho: number) => {
    if (tonKho === 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
          Hết hàng
        </span>
      );
    }
    if (tonKho < 100) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
          Sắp hết ({tonKho}kg)
        </span>
      );
    }
    if (tonKho >= 300) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          Dồi dào
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800 whitespace-nowrap shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
        Bình thường
      </span>
    );
  };

  const totalTonKho = useMemo(() => inventory.reduce((s, v) => s + v.tonKho, 0), [inventory]);
  const totalDonGia = useMemo(() => inventory.reduce((s, v) => s + v.tonKho * getValidDonGiaVai(v), 0), [inventory]);
  const nextVaiNumber = inventory.reduce((max, item) => {
    const value = Number(item.maVT.match(/VAI-(\d+)/i)?.[1] || 0);
    return Math.max(max, value);
  }, 0) + 1;

  // Thống kê số lượng theo 2 loại thương hiệu: Vải ManPJ & Vải Polomimin
  const thuongHieuCounts = useMemo(() => {
    let manpj = 0;
    let polomimin = 0;
    for (const v of inventory) {
      const th = detectThuongHieuVai(v);
      if (th === "manpj") manpj++;
      else polomimin++;
    }
    return {
      all: inventory.length,
      manpj,
      polomimin,
    };
  }, [inventory]);

  // Danh sách các loại vải duy nhất trong kho
  const loaiVaiOptions = useMemo(() => {
    const set = new Set<string>();
    inventory.forEach((v) => {
      if (v.tenVT && v.tenVT.trim()) set.add(v.tenVT.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [inventory]);

  // Thống kê phân loại theo mức tồn kho
  const stockStats = useMemo(() => {
    let doiDao = 0;
    let binhThuong = 0;
    let sapHet = 0;
    let hetHang = 0;
    for (const v of inventory) {
      if (v.tonKho === 0) hetHang++;
      else if (v.tonKho < 100) sapHet++;
      else if (v.tonKho <= 300) binhThuong++;
      else doiDao++;
    }
    return { doiDao, binhThuong, sapHet, hetHang };
  }, [inventory]);

  // Lọc danh sách vải theo ô tìm kiếm, thương hiệu, loại vải, tình trạng tồn kho, và sắp xếp
  const filteredInventory = useMemo(() => {
    let list = inventory.filter((v) => {
      if (searchVai.trim()) {
        const q = searchVai.toLowerCase().trim();
        const matchSearch =
          v.maVT.toLowerCase().includes(q) ||
          v.tenVT.toLowerCase().includes(q) ||
          (v.mauSac && v.mauSac.toLowerCase().includes(q));
        if (!matchSearch) return false;
      }
      if (thuongHieuFilter !== "ALL") {
        const th = detectThuongHieuVai(v);
        if (th !== thuongHieuFilter) return false;
      }
      if (loaiVaiFilter !== "ALL") {
        if (v.tenVT !== loaiVaiFilter) return false;
      }
      if (tonKhoFilter === "DOI_DAO" && v.tonKho < 300) return false;
      if (tonKhoFilter === "BINH_THUONG" && (v.tonKho < 100 || v.tonKho >= 300)) return false;
      if (tonKhoFilter === "SAP_HET" && (v.tonKho <= 0 || v.tonKho >= 100)) return false;
      if (tonKhoFilter === "HET_HANG" && v.tonKho > 0) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === "ton_desc") return b.tonKho - a.tonKho;
      if (sortBy === "ton_asc") return a.tonKho - b.tonKho;
      if (sortBy === "gia_desc") return getValidDonGiaVai(b) - getValidDonGiaVai(a);
      if (sortBy === "gia_asc") return getValidDonGiaVai(a) - getValidDonGiaVai(b);
      if (sortBy === "ten_asc") return a.tenVT.localeCompare(b.tenVT, "vi");
      return a.maVT.localeCompare(b.maVT, undefined, { numeric: true });
    });

    return list;
  }, [inventory, searchVai, thuongHieuFilter, loaiVaiFilter, tonKhoFilter, sortBy]);

  const filteredTonKho = useMemo(() => filteredInventory.reduce((s, v) => s + v.tonKho, 0), [filteredInventory]);
  const filteredThanhTien = useMemo(() => filteredInventory.reduce((s, v) => s + v.tonKho * getValidDonGiaVai(v), 0), [filteredInventory]);

  const hasActiveFilters =
    searchVai !== "" ||
    thuongHieuFilter !== "ALL" ||
    loaiVaiFilter !== "ALL" ||
    tonKhoFilter !== "ALL" ||
    sortBy !== "ma_asc";

  const handleResetFilters = () => {
    setSearchVai("");
    setThuongHieuFilter("ALL");
    setLoaiVaiFilter("ALL");
    setTonKhoFilter("ALL");
    setSortBy("ma_asc");
  };

  // Chuyển đổi nhanh thương hiệu trực tiếp trên thẻ vải
  const handleToggleThuongHieu = async (v: KhoVai, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentTH = detectThuongHieuVai(v);
    const nextTH: ThuongHieuVai = currentTH === "manpj" ? "polomimin" : "manpj";
    const nextLabel = nextTH === "manpj" ? "Vải ManPJ" : "Vải Polomimin";
    const updated: KhoVai = { ...v, thuongHieu: nextTH };

    try {
      await upsertInventoryItem(updated);
      updateVaiInfo(v.maVT, { thuongHieu: nextTH }, { skipRemoteSync: true });
      refresh();
      toast.success(`Đã chuyển ${v.maVT} sang "${nextLabel}"`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || "Không xác định");
      console.error("Lỗi sync supabase:", error);
      toast.error(`Chưa chuyển được phân loại ${v.maVT} lên Supabase: ${msg}`);
    }
  };

  // Lưu nhanh Mã Màu & Mã Màu (Ptn) từ bảng Danh mục vải lên Supabase (`public.kho.ghi_chu`)
  const handleSaveMauCode = async (
    v: KhoVai,
    override?: { maMau: string; maMauPtn: string }
  ) => {
    if (savingMauCodeSkus[v.maVT]) return;
    const draft = override ?? draftMauCodes[v.maVT];
    if (!draft) return;

    const nextMaMau = draft.maMau.trim();
    const nextMaMauPtn = draft.maMauPtn.trim();
    const prevMaMau = (v.maMau || "").trim();
    const prevMaMauPtn = (v.maMauPtn || "").trim();

    if (nextMaMau === prevMaMau && nextMaMauPtn === prevMaMauPtn) {
      setDraftMauCodes((prev) => {
        if (!(v.maVT in prev)) return prev;
        const next = { ...prev };
        delete next[v.maVT];
        return next;
      });
      return;
    }

    setSavingMauCodeSkus((prev) => ({ ...prev, [v.maVT]: true }));
    const updated: KhoVai = { ...v, maMau: nextMaMau, maMauPtn: nextMaMauPtn };

    try {
      await upsertInventoryItem(updated);
      updateVaiInfo(
        v.maVT,
        { maMau: nextMaMau, maMauPtn: nextMaMauPtn },
        { skipRemoteSync: true }
      );
      setInventory((prev) => prev.map((row) => (row.maVT === v.maVT ? updated : row)));
      setVaiColorCodes((prev) => {
        const next = {
          ...prev,
          [v.maVT]: { ...(prev[v.maVT] || {}), maMau: nextMaMau, maMauPTN: nextMaMauPtn },
        };
        try {
          localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(next));
        } catch { /* ignore */ }
        return next;
      });
      setDraftMauCodes((prev) => {
        const next = { ...prev };
        delete next[v.maVT];
        return next;
      });
      toast.success(`Đã lưu mã màu cho ${v.maVT} lên Supabase`);
    } catch (error) {
      const msg = getErrorMessage(error);
      console.error("Lỗi lưu mã màu Supabase:", error);
      toast.error(`Chưa lưu được mã màu ${v.maVT} lên Supabase: ${msg}`);
    } finally {
      setSavingMauCodeSkus((prev) => {
        const next = { ...prev };
        delete next[v.maVT];
        return next;
      });
    }
  };

  // Xóa vĩnh viễn mã vải khỏi Supabase (`public.kho`) và cache cục bộ
  const handleDeleteVai = async (item: KhoVai) => {
    setIsDeleting(true);
    try {
      await deleteInventoryItem(item.maVT);
      setInventory((prev) => prev.filter((row) => row.maVT !== item.maVT));
      setVaiImages((prev) => {
        const next = { ...prev };
        delete next[item.maVT];
        return next;
      });
      if (editingVT === item.maVT) setEditingVT(null);
      if (showNhap === item.maVT) setShowNhap(null);
      if (uploadingVT === item.maVT) setUploadingVT(null);
      if (user) {
        logAudit({
          user,
          action: "delete",
          module: "kho-vai",
          description: `Xóa mã vải ${item.maVT} (${item.tenVT} - ${item.mauSac})`,
          resourceId: item.maVT,
          resourceName: `${item.tenVT} - ${item.mauSac}`,
          success: true,
        });
      }
      setDeletingVai(null);
      toast.success(`🗑️ Đã xóa vĩnh viễn vải ${item.maVT} (${item.tenVT} - ${item.mauSac}) trên hệ thống!`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Lỗi không xác định khi xóa vải";
      toast.error(`Không thể xóa ${item.maVT}: ${message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTruKho = (phieuId: string) => {
    const p = ALL_REAL_PHIEU.find((x) => x.id === phieuId);
    if (!p) return;
    const results = truTonKho(p, user);
    if (results[0]?.ok) {
      toast.success(results[0].message);
      refresh();
    } else {
      toast.error(results[0]?.message || "Lỗi");
    }
  };

  const handleTruAllCAT = () => {
    if (!confirm(`Trừ tồn kho cho tất cả phiếu Cắt (6 LSX)?`)) return;
    let count = 0;
    ALL_REAL_PHIEU
      .filter((p) => p.id.startsWith("CAT_"))
      .forEach((p) => {
        const r = truTonKho(p, user);
        if (r[0]?.ok) count++;
      });
    toast.success(`✅ Đã trừ kho cho ${count} phiếu cắt`);
    refresh();
  };

  const handleNhapKho = (maVT: string, loId?: string) => {
    setShowNhapMode("lo");
    setShowNhapLoId(loId || null);
    setShowNhap(maVT);
  };

  const saveNhapTruocMap = (next: Record<string, NhapTruocVaiInfo>) => {
    setNhapTruocMap(next);
    try {
      localStorage.setItem("mimin_vai_nhap_truoc_map", JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const openNhapTruocModal = (
    mode: "nhap" | "tra",
    vai: KhoVai,
    options?: { loId?: string; defaultKg?: number; targetEntryId?: string }
  ) => {
    const openForSku = getOpenPreImportsForSku(preImportLedger.entries, vai.maVT);
    const existing = effectiveNhapTruocMap[vai.maVT];
    if (mode === "tra") {
      const targetId = options?.targetEntryId || (openForSku.length === 1 ? openForSku[0].entryId : "");
      const matchedEntry = targetId ? openForSku.find((item) => item.entryId === targetId) : undefined;
      const initialKg = Number(
        options?.defaultKg ?? matchedEntry?.conLaiKg ?? existing?.kg ?? 0
      );
      setNhapTruocTargetEntryId(targetId);
      setNhapTruocKg(initialKg > 0 ? String(initialKg) : "");
      setNhapTruocLoId(options?.loId || matchedEntry?.loId || existing?.loId || "");
      setNhapTruocLenhRef(matchedEntry?.lenhRef || "");
      setNhapTruocGhiChu("Trả lại hàng nhập trước sau khi lô nhuộm đã về");
    } else {
      const initialKg = Number(options?.defaultKg ?? 0);
      setNhapTruocTargetEntryId("");
      setNhapTruocKg(initialKg > 0 ? String(initialKg) : "");
      setNhapTruocLoId(options?.loId || "");
      setNhapTruocLenhRef("");
      setNhapTruocGhiChu("Nhập trước khi lô nhuộm chưa về");
    }
    setNhapTruocModal({
      mode,
      vai,
      loId: options?.loId,
      targetEntryId: options?.targetEntryId,
    });
  };

  const decrementLegacyNhapTruocMap = (maVT: string, returnedKg: number) => {
    const existingLocal = nhapTruocMap[maVT];
    if (!existingLocal) return;
    const remain = Math.round(((existingLocal.kg || 0) - returnedKg) * 100) / 100;
    const nextMap = { ...nhapTruocMap };
    if (remain <= 0.01) {
      delete nextMap[maVT];
    } else {
      nextMap[maVT] = {
        ...existingLocal,
        kg: remain,
        at: new Date().toISOString(),
        by: user?.name || existingLocal.by || "Admin",
      };
    }
    saveNhapTruocMap(nextMap);
  };

  const handleSubmitNhapTruocModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nhapTruocModal) return;
    const { mode, vai } = nhapTruocModal;
    const kg = Math.round((Number(nhapTruocKg) || 0) * 100) / 100;
    if (!Number.isFinite(kg) || kg <= 0) {
      toast.error("Vui lòng nhập số kg hợp lệ (> 0).");
      return;
    }
    const prevTonKho = Number(vai.tonKho) || 0;
    const existing = effectiveNhapTruocMap[vai.maVT];

    if (mode === "tra") {
      if (kg > prevTonKho + 0.01) {
        toast.error(`Số kg trả lại (${kg}kg) vượt quá tồn kho hiện tại (${prevTonKho}kg).`);
        return;
      }
      if (existing && kg > existing.kg + 0.01) {
        toast.error(`Số kg trả lại (${kg}kg) vượt quá số đang nhập trước (${existing.kg}kg).`);
        return;
      }
    }

    setNhapTruocSaving(true);
    const today = new Date().toISOString().slice(0, 10);
    const nguoiThucHien = user?.name || "Admin";
    const donGia = Number(vai.donGia) || 0;

    try {
      if (mode === "nhap") {
        const entryId = createPreImportEntryId();
        const noteText = formatPreImportNote({
          entryId,
          lenhRef: nhapTruocLenhRef,
          loId: nhapTruocLoId,
          note: nhapTruocGhiChu,
        });
        const res = nhapKho(vai.maVT, kg, user, noteText, {
          ngay: today,
          donGia,
          nguonNhap: PRE_IMPORT_SOURCE,
          nguoiThucHien,
          skipRemoteSync: true,
        });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        const updated = getInventoryByMaVT(vai.maVT);
        if (updated) {
          try {
            await upsertInventoryItem(updated);
          } catch (err) {
            updateVaiInfo(vai.maVT, { tonKho: prevTonKho }, { skipRemoteSync: true });
            toast.error(`Chưa lưu được tồn kho lên Supabase: ${getErrorMessage(err)}`);
            return;
          }
        }
        const savedTx = await themGiaoDich({
          ngay: today,
          loai: "NHAP",
          loaiKho: "vai",
          maVT: vai.maVT,
          tenVT: vai.tenVT,
          soLuong: kg,
          donVi: "kg",
          donGia,
          thanhTien: Math.round(kg * donGia),
          nguonNhap: PRE_IMPORT_SOURCE,
          nguoiThucHien,
          ghiChu: noteText,
        });
        if (!savedTx) {
          updateVaiInfo(vai.maVT, { tonKho: prevTonKho }, { skipRemoteSync: true });
          const reverted = getInventoryByMaVT(vai.maVT);
          if (reverted) {
            await upsertInventoryItem(reverted).catch(() => undefined);
          }
          toast.error("Không ghi được lịch sử Nhập trước lên Supabase — đã hoàn tác tồn kho.");
          return;
        }
        toast.success(
          `Đã lập phiếu ${entryId} nhập trước +${kg.toLocaleString("vi-VN")}kg cho ${vai.maVT} (${vai.mauSac || vai.tenVT})`
        );
      } else {
        const plan = planPreImportReturnAllocations({
          openEntries: preImportLedger.entries,
          maVT: vai.maVT,
          returnKg: kg,
          targetEntryId: nhapTruocTargetEntryId || undefined,
        });
        if (!plan.ok) {
          toast.error(plan.error || "Số lượng trả lại không hợp lệ.");
          return;
        }

        const nextTonKho = Math.max(0, Math.round((prevTonKho - kg) * 100) / 100);
        updateVaiInfo(vai.maVT, { tonKho: nextTonKho }, { skipRemoteSync: true });
        const updated = getInventoryByMaVT(vai.maVT);
        if (updated) {
          try {
            await upsertInventoryItem(updated);
          } catch (err) {
            updateVaiInfo(vai.maVT, { tonKho: prevTonKho }, { skipRemoteSync: true });
            toast.error(`Chưa lưu được tồn kho lên Supabase: ${getErrorMessage(err)}`);
            return;
          }
        }

        for (const alloc of plan.allocations) {
          const isLegacyTarget = !alloc.entryId || alloc.entryId.startsWith("LEGACY-");
          const returnNote = formatPreImportReturnNote({
            targetEntryId: isLegacyTarget ? undefined : alloc.entryId,
            returnedToLoId: nhapTruocLoId.trim() || alloc.loId,
            note: nhapTruocGhiChu,
          });
          const savedTx = await themGiaoDich({
            ngay: today,
            loai: "XUAT",
            loaiKho: "vai",
            maVT: vai.maVT,
            tenVT: vai.tenVT,
            soLuong: alloc.kg,
            donVi: "kg",
            donGia,
            thanhTien: Math.round(alloc.kg * donGia),
            nguonNhap: PRE_IMPORT_RETURN_SOURCE,
            nguoiThucHien,
            ghiChu: returnNote,
          });
          if (!savedTx) {
            updateVaiInfo(vai.maVT, { tonKho: prevTonKho }, { skipRemoteSync: true });
            const reverted = getInventoryByMaVT(vai.maVT);
            if (reverted) {
              await upsertInventoryItem(reverted).catch(() => undefined);
            }
            toast.error("Không ghi được phiếu trả lại lên Supabase — đã hoàn tác tồn kho.");
            return;
          }
        }

        decrementLegacyNhapTruocMap(vai.maVT, kg);
        toast.success(
          `Đã trả lại -${kg.toLocaleString("vi-VN")}kg hàng nhập trước cho ${vai.maVT} (${vai.mauSac || vai.tenVT})`
        );
      }
      refresh();
      setNhapTruocModal(null);
    } finally {
      setNhapTruocSaving(false);
    }
  };

  // Báo cáo theo LSX
  const baoCao: BaoCaoVai[] = baoCaoVaiTheoLSX(ALL_REAL_PHIEU, baoCaoLenSX);
  const lenhSXVailable = Array.from(new Set(ALL_REAL_PHIEU.map((p) => p.lenhSX)));

  return (
    <div className="space-y-5 animate-fade-in w-full max-w-full pb-10">
      <div className="w-full max-w-[1800px] mx-auto px-2 sm:px-4 md:px-6 space-y-5">
        {/* ============ HEADER TỔNG QUAN KHO VẢI THÀNH PHẨM (PREMIUM HEADER) ============ */}
        <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 rounded-3xl p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-teal-200/90 mb-1 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" /> MIMIN ERP · KHO & NGUYÊN PHỤ LIỆU
              </div>
              <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2.5 drop-shadow-sm">
                <Package className="w-7 h-7 text-teal-200" /> Kho Vải Thành Phẩm & Định Mức Vải
              </h1>
              <p className="text-xs sm:text-sm text-teal-100/90 mt-1 max-w-2xl font-medium">
                Quản lý tồn kho {inventory.length} loại vải · Quy đổi chi phí 3 khâu chuẩn Sợi - Dệt - Nhuộm · Tự động trừ tồn kho khi cắt
              </p>
            </div>

            {/* Quick Action buttons */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={refresh}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs sm:text-sm transition flex items-center gap-1.5 backdrop-blur-sm cursor-pointer shadow-xs"
                title="Làm mới và đồng bộ lại dữ liệu tồn kho"
              >
                <RefreshCw className="w-4 h-4" /> Đồng bộ
              </button>
              <button
                type="button"
                onClick={() => {
                  const source = filteredInventory.length > 0 ? filteredInventory : inventory;
                  const ok = openBangMauVaiA4PrintWindow(source);
                  if (!ok) {
                    downloadBangMauVaiA4Html(source);
                    toast.info("Trình duyệt đang chặn popup — đã tải file HTML In Bảng Màu A4 (10 màu/tờ)!");
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-yellow-300 hover:bg-yellow-200 text-yellow-950 border border-yellow-400 font-bold text-xs sm:text-sm transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                title="In Bảng Màu Vàng khổ A4 (đúng 10 màu vải / 1 tờ A4 để bấm mẫu vải gửi khách)"
              >
                <Printer className="w-4 h-4" /> In Bảng Màu A4
              </button>
              <button
                type="button"
                onClick={() => {
                  const source = filteredInventory.length > 0 ? filteredInventory : inventory;
                  downloadBangMauVaiA4Html(source);
                  toast.success("Đã tải file In Bảng Màu Vàng A4 (10 màu/tờ)!");
                }}
                className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs sm:text-sm transition flex items-center gap-1.5 backdrop-blur-sm cursor-pointer shadow-xs"
                title="Tải file HTML Bảng Màu Vàng A4 về máy"
              >
                <Download className="w-4 h-4" /> Tải Bảng Màu
              </button>
              <button
                type="button"
                onClick={handleTruAllCAT}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs sm:text-sm transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                title="Trừ vải xuất cho tất cả 6 LSX lệnh cắt"
              >
                <Scissors className="w-4 h-4" /> Trừ vải cắt
              </button>
              <button
                type="button"
                onClick={() => setTab("danhmuc")}
                className="px-4 py-2 rounded-xl bg-white hover:bg-teal-50 text-teal-800 font-bold text-xs sm:text-sm transition flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm vải mới
              </button>
            </div>
          </div>

          {/* 4 THẺ KPI TỔNG QUAN */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-5">
            {/* Card 1: Tổng tồn kho */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[125px] flex flex-col justify-between shadow-sm">
              <div className="text-xs font-semibold text-teal-200 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-teal-300" /> Tổng Tồn Kho Vải
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-500/20 text-teal-200 border border-teal-400/30">
                  Kho vải
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-2 font-mono">
                <span className="text-2xl lg:text-3xl font-black text-white">
                  {(totalTonKho / 1000).toFixed(1)}
                </span>
                <span className="text-xs font-bold text-teal-200 uppercase">tấn</span>
              </div>
              <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal">
                {totalTonKho.toLocaleString()} kg · ≈ {(totalTonKho / 20).toFixed(0)} cây vải
              </div>
            </div>

            {/* Card 2: Giá trị tồn */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[125px] flex flex-col justify-between shadow-sm">
              <div className="text-xs font-semibold text-teal-200 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-300" /> Tổng Giá Trị Tồn Kho
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  Giá trị kho
                </span>
              </div>
              <div className="text-xl sm:text-2xl lg:text-3xl font-black mt-2 font-mono text-emerald-200 truncate" title={formatVND(totalDonGia)}>
                {formatVND(totalDonGia)}
              </div>
              <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal">
                Đơn giá quy đổi chuẩn 3 khâu Sợi - Dệt - Nhuộm
              </div>
            </div>

            {/* Card 3: Phân loại thương hiệu */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[125px] flex flex-col justify-between shadow-sm">
              <div className="text-xs font-semibold text-teal-200 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-cyan-300" /> Phân Loại Thương Hiệu
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                  Thương hiệu
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-2 font-mono">
                <span className="text-2xl lg:text-3xl font-black text-indigo-200">{thuongHieuCounts.manpj}</span>
                <span className="text-sm opacity-60">/</span>
                <span className="text-2xl lg:text-3xl font-black text-emerald-200">{thuongHieuCounts.polomimin}</span>
                <span className="text-xs font-semibold text-teal-100/80 ml-1">loại vải</span>
              </div>
              <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal">
                👔 {thuongHieuCounts.manpj} ManPJ · 👕 {thuongHieuCounts.polomimin} Polomimin
              </div>
            </div>

            {/* Card 4: Tình trạng tồn */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[125px] flex flex-col justify-between shadow-sm">
              <div className="text-xs font-semibold text-teal-200 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-300" /> Cảnh Báo Tồn Kho
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  Cảnh báo
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-2 font-mono text-amber-200">
                <span className="text-2xl lg:text-3xl font-black">
                  {stockStats.sapHet + stockStats.hetHang}
                </span>
                <span className="text-xs font-bold text-white">loại vải</span>
              </div>
              <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal">
                {stockStats.sapHet > 0 ? (stockStats.sapHet + " sắp hết (<100kg)") : "Không có sắp hết"} · {stockStats.hetHang} hết hàng
              </div>
            </div>
          </div>

          {/* TAB NAVIGATION */}
          <div className="flex overflow-x-auto no-scrollbar tab-scroll-mobile gap-1.5 bg-black/20 backdrop-blur-md rounded-2xl p-1.5 mt-5 border border-white/15">
            {[
              { key: "thanhpham", label: "Vải thành phẩm", icon: <Package className="w-4 h-4" />, count: inventory.length },
              { key: "nhaptruoc", label: "Lịch sử Nhập trước", icon: <ClipboardList className="w-4 h-4" />, count: preImportLedger.totalOpenEntries },
              { key: "lichsu", label: "Lịch sử GD", icon: <History className="w-4 h-4" />, count: giaoDich.length },
              { key: "danhmuc", label: "Danh mục vải", icon: <Plus className="w-4 h-4" /> },
              { key: "doinhapkho", label: "Lô vải nhuộm", icon: <ArrowDownToLine className="w-4 h-4" /> },
            ].map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key as any)}
                  className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm rounded-xl flex items-center gap-2 font-bold transition-all ${active
                      ? "bg-white text-teal-800 shadow-md"
                      : "text-white/80 hover:text-white hover:bg-white/10"
                    }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                  {typeof t.count === "number" && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${active ? "bg-teal-100 text-teal-800 font-bold" : "bg-white/20 text-white"
                        }`}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ============ TAB: VẢI THÀNH PHẨM ============ */}
        {tab === "thanhpham" && (
          <>
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />

            {/* BỘ LỌC TÌM KIẾM NÂNG CAO */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3.5">
              {/* HÀNG 1: PHÂN LOẠI THƯƠNG HIỆU & TÌNH TRẠNG KHO */}
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                {/* Thương hiệu */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
                    Thương hiệu:
                  </span>
                  <button
                    type="button"
                    onClick={() => setThuongHieuFilter("ALL")}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition border ${thuongHieuFilter === "ALL"
                        ? "bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 shadow-sm"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                      }`}
                  >
                    <span>Tất cả</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 dark:bg-slate-900/20 font-mono">
                      {thuongHieuCounts.all}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setThuongHieuFilter("manpj")}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition border ${thuongHieuFilter === "manpj"
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100/60"
                      }`}
                  >
                    <span>👔 Vải ManPJ</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 font-mono">
                      {thuongHieuCounts.manpj}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setThuongHieuFilter("polomimin")}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition border ${thuongHieuFilter === "polomimin"
                        ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                        : "bg-teal-50/60 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800 hover:bg-teal-100/60"
                      }`}
                  >
                    <span>👕 Vải Polomimin</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 font-mono">
                      {thuongHieuCounts.polomimin}
                    </span>
                  </button>
                </div>

                {/* Tình trạng tồn kho */}
                <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto overflow-x-auto no-scrollbar">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
                    Tình trạng:
                  </span>
                  {[
                    { id: "ALL", label: "Tất cả mức tồn" },
                    { id: "DOI_DAO", label: "Dồi dào (>300kg)", dot: "bg-emerald-500" },
                    { id: "BINH_THUONG", label: "Bình thường", dot: "bg-teal-500" },
                    { id: "SAP_HET", label: "Sắp hết (<100kg)", dot: "bg-amber-500" },
                    { id: "HET_HANG", label: "Hết hàng (0kg)", dot: "bg-rose-500" },
                  ].map((item) => {
                    const active = tonKhoFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTonKhoFilter(item.id as any)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 border cursor-pointer ${active
                            ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 shadow-xs"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                          }`}
                      >
                        {item.dot && <span className={`w-2 h-2 rounded-full ${item.dot}`} />}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* HÀNG 2: TÌM KIẾM, CHỌN LOẠI VẢI, SẮP XẾP, RESET */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                {/* Ô tìm kiếm */}
                <div className="lg:col-span-5 relative">
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      value={searchVai}
                      onChange={(e) => setSearchVai(e.target.value)}
                      placeholder="Tìm theo mã vải (VAI-01...), tên vải (Cá sấu...), màu sắc..."
                      className="w-full pl-9 pr-8 py-2 text-xs md:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium placeholder:text-slate-400 text-slate-800 dark:text-slate-100 transition"
                    />
                    {searchVai && (
                      <button
                        type="button"
                        onClick={() => setSearchVai("")}
                        className="absolute right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Lọc loại vải */}
                <div className="lg:col-span-3">
                  <select
                    value={loaiVaiFilter}
                    onChange={(e) => setLoaiVaiFilter(e.target.value)}
                    className="w-full py-2 px-3 text-xs md:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="ALL">-- Tất cả loại vải ({loaiVaiOptions.length}) --</option>
                    {loaiVaiOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sắp xếp */}
                <div className="lg:col-span-3">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="w-full py-2 px-3 text-xs md:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="ma_asc">Sắp xếp: Mã vải (VAI-01 → VAI-41)</option>
                    <option value="ton_desc">Sắp xếp: Tồn kho nhiều nhất</option>
                    <option value="ton_asc">Sắp xếp: Tồn kho ít nhất</option>
                    <option value="gia_desc">Sắp xếp: Đơn giá cao nhất</option>
                    <option value="gia_asc">Sắp xếp: Đơn giá thấp nhất</option>
                    <option value="ten_asc">Sắp xếp: Tên loại vải (A - Z)</option>
                  </select>
                </div>

                {/* Reset Filters button */}
                <div className="lg:col-span-1 flex items-center">
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="w-full py-2 px-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 hover:bg-rose-100 font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                      title="Đặt lại tất cả bộ lọc"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="sm:inline">Xóa</span>
                    </button>
                  ) : (
                    <div className="w-full text-center text-[11px] text-slate-400 font-medium py-2">
                      Mặc định
                    </div>
                  )}
                </div>
              </div>

              {/* HÀNG 3: KẾT QUẢ ĐẾM & CÁC NÚT HÀNH ĐỘNG NHẬP / TẠO MỚI / CHẾ ĐỘ XEM */}
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                  <span>
                    Hiển thị: <b className="text-teal-700 dark:text-teal-400 text-sm font-mono">{filteredInventory.length}</b> / {inventory.length} loại vải
                  </span>
                  <span>•</span>
                  <span>
                    Tổng tồn lọc: <b className="text-slate-800 dark:text-slate-200 font-mono font-bold">{filteredTonKho.toLocaleString()} kg</b> (≈ {(filteredTonKho / 20).toFixed(0)} cây)
                  </span>
                  <span>•</span>
                  <span>
                    Trị giá: <b className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">{formatVND(filteredThanhTien)}</b>
                  </span>
                </div>

                {/* CÁC NÚT HÀNH ĐỘNG NHẬP VẢI & TẠO MÃ & TOGGLE VIEW */}
                <div className="shrink-0 flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNhapMode("ncc");
                      setShowNhap(filteredInventory[0]?.maVT || inventory[0]?.maVT || "VAI-01");
                    }}
                    className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition hover:scale-105 cursor-pointer"
                    title="Nhập kho vải trực tiếp từ nhà cung cấp"
                  >
                    <ArrowDownToLine className="w-4 h-4 stroke-[2.5]" />
                    <span>+ Nhập nhà cung cấp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowTaoMa(true)}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition hover:scale-105 cursor-pointer"
                    title="Thêm quy cách / mã vải mới vào danh mục"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>+ Thêm Vải Mới</span>
                  </button>

                  <div className="h-6 w-[1px] bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:block" />

                  <DataViewToggle value={viewMode} onChange={handleViewModeChange} modes={["list", "card"]} />
                </div>
              </div>
            </div>

            {/* ============ NỘI DUNG: DẠNG DANH SÁCH (TABLE) HOẶC DẠNG THẺ (CARD) ============ */}
            {viewMode === "list" ? (
              /* DẠNG DANH SÁCH (TABLE VIEW) CHUẨN ERP */
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead className="bg-slate-50/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-2 text-center w-9 whitespace-nowrap">#</th>
                        <th className="py-3 px-2.5 whitespace-nowrap">Mã Vải</th>
                        <th className="py-3 px-2.5 whitespace-nowrap">Hình ảnh & Màu Sắc</th>
                        <th className="py-3 px-2.5 whitespace-nowrap">Tên Loại Vải</th>
                        <th className="py-3 px-2 text-center whitespace-nowrap">Phân Loại</th>
                        <th className="py-3 px-2.5 text-right whitespace-nowrap">Tồn Kho & Quy Đổi</th>
                        <th className="py-3 px-2.5 text-right whitespace-nowrap">Đơn Giá (/kg)</th>
                        <th className="py-3 px-2.5 text-right whitespace-nowrap">Thành Tiền</th>
                        <th className="py-3 px-2 text-center whitespace-nowrap">Tình Trạng</th>
                        <th className="py-3 px-2.5 text-center whitespace-nowrap sticky right-0 bg-slate-100 dark:bg-slate-800 z-20 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.08)] min-w-[296px] w-[296px]">
                          Thao Tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredInventory.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-12 text-center text-slate-400">
                            <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                            Không tìm thấy loại vải nào phù hợp với bộ lọc hiện tại.
                          </td>
                        </tr>
                      ) : (
                        filteredInventory.map((v, index) => {
                          const validDonGia = getValidDonGiaVai(v);
                          const thanhTien = v.tonKho * validDonGia;
                          const isManPJ = detectThuongHieuVai(v) === "manpj";
                          const imgUrl = getEffectiveVaiImage(v);

                          return (
                            <tr
                              key={v.maVT}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group"
                            >
                              {/* STT */}
                              <td className="py-3 px-2 text-center text-xs font-bold text-slate-400 whitespace-nowrap">
                                {index + 1}
                              </td>

                              {/* Mã Vải */}
                              <td className="py-3 px-2.5 whitespace-nowrap">
                                <span className="font-mono font-bold text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap inline-block">
                                  {v.maVT}
                                </span>
                              </td>

                              {/* Hình ảnh & Màu Sắc */}
                              <td className="py-3 px-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  <div
                                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 cursor-pointer relative group/img bg-slate-100 dark:bg-slate-800 flex items-center justify-center shadow-xs"
                                    style={{ backgroundColor: imgUrl ? "transparent" : getColorHex(v.mauSac) }}
                                    onClick={() => {
                                      if (imgUrl) setZoomImage({ src: imgUrl, alt: `${v.tenVT} - ${v.mauSac}` });
                                      else {
                                        setUploadingVT(v.maVT);
                                        fileInputRef.current?.click();
                                      }
                                    }}
                                    title="Bấm để phóng to ảnh hoặc tải ảnh mới"
                                  >
                                    {imgUrl ? (
                                      <img
                                        src={imgUrl}
                                        alt={v.mauSac}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                          const target = e.currentTarget;
                                          const num = v.maVT.match(/\d+/)?.[0];
                                          if (num) {
                                            const local = `/swatches/vai-${num.padStart(2, "0")}.jpg`;
                                            if (target.src !== local && !target.src.endsWith(local)) {
                                              target.src = local;
                                            }
                                          }
                                        }}
                                      />
                                    ) : (
                                      <span className="text-[9px] font-bold text-white/90 drop-shadow-sm">+ Ảnh</span>
                                    )}
                                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center text-white">
                                      <Eye className="w-3.5 h-3.5" />
                                    </div>
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                                      <span
                                        className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shadow-xs shrink-0"
                                        style={{ backgroundColor: getColorHex(v.mauSac) }}
                                      />
                                      <span className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate">
                                        {v.mauSac}
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-slate-400 font-mono block mt-0.5 whitespace-nowrap">
                                      {v.maVT}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              {/* Tên loại vải */}
                              <td className="py-3 px-2.5 whitespace-nowrap">
                                <span className="font-bold text-slate-800 dark:text-slate-100 text-sm">
                                  {v.tenVT}
                                </span>
                              </td>

                              {/* Phân loại thương hiệu */}
                              <td className="py-3 px-2 text-center whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={(e) => handleToggleThuongHieu(v, e)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer hover:scale-105 active:scale-95 shadow-xs whitespace-nowrap shrink-0 ${isManPJ
                                      ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800"
                                      : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                                    }`}
                                  title="Bấm để chuyển đổi phân loại giữa Vải ManPJ và Vải Polomimin"
                                >
                                  <span>{isManPJ ? "👔" : "👕"}</span>
                                  <span>{isManPJ ? "Vải ManPJ" : "Vải Polomimin"}</span>
                                </button>
                              </td>

                              {/* Tồn kho (kg) & Quy đổi hợp nhất */}
                              <td className="py-3 px-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex flex-col items-end gap-0.5">
                                  <div className="inline-flex items-baseline gap-1">
                                    <span className={`font-mono font-black text-sm md:text-base ${getTonKhoColor(v.tonKho)}`}>
                                      {v.tonKho.toLocaleString()}
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-400">kg</span>
                                  </div>
                                  <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                    ≈ {(v.tonKho / 20).toFixed(1)} cây · {(v.tonKho * 2).toFixed(0)}m
                                  </span>
                                  {effectiveNhapTruocMap[v.maVT]?.kg > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openNhapTruocModal("tra", v)}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors"
                                      title={`Đang nhập trước ${effectiveNhapTruocMap[v.maVT].kg.toLocaleString("vi-VN")}kg — bấm để trả lại`}
                                    >
                                      Ứng trước: +{effectiveNhapTruocMap[v.maVT].kg.toLocaleString("vi-VN")} kg
                                    </button>
                                  )}
                                </div>
                              </td>

                              {/* Đơn giá */}
                              <td className="py-3 px-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-baseline gap-1">
                                  <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-300">
                                    {formatVND(validDonGia)}
                                  </span>
                                  <span className="text-[10px] text-slate-400">/kg</span>
                                </div>
                              </td>

                              {/* Thành tiền */}
                              <td className="py-3 px-2.5 text-right whitespace-nowrap">
                                <span className="font-mono font-bold text-xs text-teal-700 dark:text-teal-400">
                                  {formatVND(thanhTien)}
                                </span>
                              </td>

                              {/* Tình trạng */}
                              <td className="py-3 px-2 text-center whitespace-nowrap">
                                {getTonKhoBadge(v.tonKho)}
                              </td>

                              {/* Thao tác (CỐ ĐỊNH 4 Ô ĐỒNG NHẤT 1 HÀNG NGANG — KHÔNG XÔ LỆCH, KHÔNG CẮT MÉP PHẢI) */}
                              <td className="py-2.5 px-2.5 text-right whitespace-nowrap sticky right-0 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] w-[296px] min-w-[296px]">
                                <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                  {effectiveNhapTruocMap[v.maVT]?.kg > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => openNhapTruocModal("tra", v)}
                                      className="w-[72px] h-[30px] rounded-lg bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
                                      title={`Đang ứng trước ${effectiveNhapTruocMap[v.maVT].kg.toLocaleString("vi-VN")}kg — bấm để trả lại hoặc chọn từng phiếu`}
                                    >
                                      <RotateCcw className="w-3 h-3 stroke-[2.5] shrink-0" />
                                      <span>Trả lại</span>
                                    </button>
                                  ) : (
                                    <span className="w-[72px] shrink-0" aria-hidden="true" />
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => openNhapTruocModal("nhap", v)}
                                    className="w-[90px] h-[30px] rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] inline-flex items-center justify-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
                                    title="Nhập trước số lượng vải khi chưa có lô nhuộm (tạo phiếu theo dõi riêng)"
                                  >
                                    <ArrowDownToLine className="w-3 h-3 stroke-[2.2] shrink-0" />
                                    <span>Nhập trước</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleNhapKho(v.maVT)}
                                    className="w-[66px] h-[30px] rounded-lg bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap shrink-0"
                                    title="Nhập thêm số lượng tồn kho vải (đơn giá chốt ở tab Danh mục vải)"
                                  >
                                    <ArrowDownToLine className="w-3 h-3 stroke-[2.5] shrink-0" />
                                    <span>+ Nhập</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setDeletingVai(v)}
                                    aria-label={`Xóa mã vải ${v.maVT}`}
                                    className="w-[30px] h-[30px] rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold inline-flex items-center justify-center shadow-2xs transition cursor-pointer shrink-0"
                                    title={`Xóa mã vải ${v.maVT} trên hệ thống & Supabase`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {filteredInventory.length > 0 && (
                      <tfoot className="bg-slate-50 dark:bg-slate-800/80 font-bold text-xs border-t-2 border-slate-200 dark:border-slate-700">
                        <tr>
                          <td colSpan={5} className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            Tổng cộng ({filteredInventory.length} loại vải đang hiển thị):
                          </td>
                          <td className="py-3 px-3.5 text-right font-mono text-sm text-teal-700 dark:text-teal-400">
                            <div>{filteredTonKho.toLocaleString()} kg</div>
                            <div className="text-[10px] text-slate-400 font-normal">≈ {(filteredTonKho / 20).toFixed(0)} cây</div>
                          </td>
                          <td className="py-3 px-3 text-right text-slate-400">—</td>
                          <td className="py-3 px-3.5 text-right font-mono text-sm text-emerald-700 dark:text-emerald-400">
                            {formatVND(filteredThanhTien)}
                          </td>
                          <td className="py-3 px-2.5 text-slate-400 text-center">—</td>
                          <td className="py-3 px-3 text-center sticky right-0 bg-slate-50 dark:bg-slate-800 z-10 font-bold text-teal-700">
                            MIMIN
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            ) : (
              /* DẠNG THẺ (CARD VIEW) HIỆN ĐẠI */
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {filteredInventory.map((v) => {
                  const isEditing = editingVT === v.maVT;
                  const validDonGia = getValidDonGiaVai(v);
                  const thanhTien = v.tonKho * validDonGia;
                  const isManPJ = detectThuongHieuVai(v) === "manpj";
                  const imgUrl = getEffectiveVaiImage(v);

                  return (
                    <div
                      key={v.maVT}
                      className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-md hover:border-teal-400 dark:hover:border-teal-600 transition-all relative flex flex-col justify-between"
                    >
                      <div>
                        {/* Top row: ID and actions */}
                        <div className="flex justify-between items-center mb-3 gap-2">
                          <div className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md text-xs font-mono font-bold text-slate-700 dark:text-slate-300 tracking-wider">
                            {v.maVT}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => handleToggleThuongHieu(v, e)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer hover:scale-105 active:scale-95 shadow-xs ${isManPJ
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800"
                                : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                              }`}
                            title="Bấm để chuyển đổi phân loại giữa Vải ManPJ và Vải Polomimin"
                          >
                            <span>{isManPJ ? "👔" : "👕"}</span>
                            <span>{isManPJ ? "Vải ManPJ" : "Vải Polomimin"}</span>
                          </button>
                        </div>

                        {/* Image & swatch */}
                        <div className="flex flex-col gap-3 mb-3 relative group/imgwrap">
                          <div
                            className="w-full h-40 rounded-xl border border-slate-200 dark:border-slate-700 shadow-inner overflow-hidden cursor-pointer relative group/img flex items-center justify-center bg-slate-100 dark:bg-slate-800 transition"
                            style={{ backgroundColor: imgUrl ? "transparent" : getColorHex(v.mauSac) }}
                            onClick={() => {
                              if (imgUrl) setZoomImage({ src: imgUrl, alt: `${v.tenVT} - ${v.mauSac}` });
                              else {
                                setUploadingVT(v.maVT);
                                fileInputRef.current?.click();
                              }
                            }}
                            title="Bấm để xem ảnh lớn hoặc tải ảnh mới"
                          >
                            {imgUrl ? (
                              <img
                                src={imgUrl}
                                alt={v.mauSac}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  const num = v.maVT.match(/\d+/)?.[0];
                                  if (num) {
                                    const local = `/swatches/vai-${num.padStart(2, "0")}.jpg`;
                                    if (target.src !== local && !target.src.endsWith(local)) {
                                      target.src = local;
                                    }
                                  }
                                }}
                              />
                            ) : (
                              <span className="text-xs text-white/90 font-bold drop-shadow-md">+ Thêm ảnh</span>
                            )}
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setUploadingVT(v.maVT);
                                fileInputRef.current?.click();
                              }}
                              className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-md opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center text-xs"
                              title="Đổi ảnh vải"
                            >
                              +
                            </button>
                          </div>

                          {/* Title & color info */}
                          <div className="w-full min-w-0">
                            <h3 className="font-bold text-slate-800 dark:text-slate-100 leading-snug truncate text-sm" title={v.tenVT}>
                              {v.tenVT}
                            </h3>
                            <div className="flex items-center justify-between mt-1">
                              <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 truncate">
                                <span
                                  className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                                  style={{ backgroundColor: getColorHex(v.mauSac) }}
                                />
                                <span className="font-medium truncate">{v.mauSac}</span>
                              </p>
                              {getTonKhoBadge(v.tonKho)}
                            </div>
                          </div>
                        </div>

                        {/* Stats Box: Tồn kho & Quy đổi */}
                        <div className="grid grid-cols-2 gap-2 mb-3 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                          <div>
                            <div className="text-[11px] text-slate-400 font-semibold mb-0.5">Tồn kho</div>
                            <div className={`font-mono font-black text-lg ${getTonKhoColor(v.tonKho)}`}>
                              {v.tonKho.toLocaleString()} <span className="text-[11px] font-normal text-slate-400">kg</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] text-slate-400 font-semibold mb-0.5">Quy đổi</div>
                            <div className="font-bold text-xs text-slate-700 dark:text-slate-200">
                              ≈ {(v.tonKho / 20).toFixed(1)} cây
                            </div>
                            <div className="text-[10px] text-slate-400">
                              ≈ {(v.tonKho * 3.2).toFixed(0)} m
                            </div>
                          </div>
                        </div>

                        {/* Price Box */}
                        <div className="flex items-center justify-between text-xs py-1.5 px-2 bg-teal-50/50 dark:bg-teal-950/20 rounded-lg border border-teal-100 dark:border-teal-900/40 mb-3">
                          <div>
                            <span className="text-[10px] text-slate-400 block">Đơn giá</span>
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                              {formatVND(validDonGia)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 block">Thành tiền</span>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {formatVND(thanhTien)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Footer Actions — đồng nhất 1 hàng gọn trên mọi thẻ */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                        <div className="shrink-0">
                          {effectiveNhapTruocMap[v.maVT]?.kg > 0 && (
                            <button
                              type="button"
                              onClick={() => openNhapTruocModal("tra", v)}
                              className="px-2 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                              title={`Trả lại ${effectiveNhapTruocMap[v.maVT].kg.toLocaleString("vi-VN")}kg đã nhập trước`}
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" /> Trả ({effectiveNhapTruocMap[v.maVT].kg.toLocaleString("vi-VN")}kg)
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openNhapTruocModal("nhap", v)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                            title="Nhập trước khi lô nhuộm chưa về"
                          >
                            <ArrowDownToLine className="w-3 h-3 shrink-0" /> Nhập trước
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNhapKho(v.maVT)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-xs transition cursor-pointer whitespace-nowrap"
                            title="Nhập thêm số lượng tồn kho vải"
                          >
                            <ArrowDownToLine className="w-3 h-3 shrink-0" /> + Nhập
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingVai(v)}
                            aria-label={`Xóa mã vải ${v.maVT}`}
                            className="w-[30px] h-[30px] rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold inline-flex items-center justify-center transition cursor-pointer shrink-0"
                            title={`Xóa mã vải ${v.maVT} trên hệ thống & Supabase`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "kehoachnhuom" && (
          <KeHoachNhuomTab inventory={inventory} vaiMoc={vaiMoc} onReload={() => setInventory(getAllInventory())} nguoiDung={user} />
        )}

        {/* Tab: Báo cáo vải */}
        {tab === "baocao" && (
          <>
            <div className="card p-4 flex items-center gap-3">
              <label className="text-sm font-semibold">Lệnh SX:</label>
              <select
                value={baoCaoLenSX}
                onChange={(e) => setBaoCaoLenSX(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              >
                {lenhSXVailable.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr>
                    <th className="p-2 text-left">Phiếu</th>
                    <th className="p-2 text-left">SP</th>
                    <th className="p-2 text-left">Loại</th>
                    <th className="p-2 text-left">Màu</th>
                    <th className="p-2 text-left">Vải</th>
                    <th className="p-2 text-right">Cần (m)</th>
                    <th className="p-2 text-right">Đạt (m)</th>
                    <th className="p-2 text-right">Hao hụt (m)</th>
                    <th className="p-2 text-right">Đơn giá</th>
                    <th className="p-2 text-right">Tiền vải</th>
                  </tr>
                </thead>
                <tbody>
                  {baoCao.map((r) => (
                    <tr key={r.phieuId} className="border-t border-slate-200 dark:border-slate-700">
                      <td className="p-2 font-mono text-xs">{r.phieuId}</td>
                      <td className="p-2 font-mono">{r.maSP}</td>
                      <td className="p-2 text-xs">{r.phanLoai}</td>
                      <td className="p-2 text-xs">{r.mau}</td>
                      <td className="p-2 text-xs">{r.vai}</td>
                      <td className="p-2 text-right font-semibold">{r.soMetCan}m</td>
                      <td className="p-2 text-right text-emerald-600">{r.soMetDat}m</td>
                      <td className="p-2 text-right text-rose-600">{r.soMetTon}m</td>
                      <td className="p-2 text-right text-xs">{r.donGiaVai.toLocaleString()}</td>
                      <td className="p-2 text-right font-bold text-violet-600">{(r.tienVai / 1000).toFixed(0)}K</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/50 font-semibold">
                    <td colSpan={5} className="p-2 text-right">TỔNG</td>
                    <td className="p-2 text-right">{baoCao.reduce((s, r) => s + r.soMetCan, 0).toFixed(0)}m</td>
                    <td className="p-2 text-right text-emerald-600">{baoCao.reduce((s, r) => s + r.soMetDat, 0).toFixed(0)}m</td>
                    <td className="p-2 text-right text-rose-600">{baoCao.reduce((s, r) => s + r.soMetTon, 0).toFixed(0)}m</td>
                    <td></td>
                    <td className="p-2 text-right text-violet-600">{(baoCao.reduce((s, r) => s + r.tienVai, 0) / 1_000_000).toFixed(2)}tr</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ============ TAB: LỊCH SỬ NHẬP TRƯỚC & ĐỐI SOÁT TRẢ LẠI ============ */}
        {tab === "nhaptruoc" && (() => {
          const filteredEntries = preImportLedger.entries.filter((entry) => {
            const matchStatus =
              nhapTruocFilter === "TAT_CA" ||
              (nhapTruocFilter === "CHUA_TRA" && entry.conLaiKg > 0.01) ||
              (nhapTruocFilter === "DA_TRA_DU" && entry.conLaiKg <= 0.01);
            if (!matchStatus) return false;
            const q = searchVai.trim().toLowerCase();
            if (!q) return true;
            const vaiObj = inventory.find((v) => v.maVT === entry.maVT);
            return (
              entry.entryId.toLowerCase().includes(q) ||
              entry.maVT.toLowerCase().includes(q) ||
              (entry.tenVT || "").toLowerCase().includes(q) ||
              (vaiObj?.mauSac || "").toLowerCase().includes(q) ||
              (entry.lenhRef || "").toLowerCase().includes(q) ||
              (entry.loId || "").toLowerCase().includes(q) ||
              (entry.ghiChu || "").toLowerCase().includes(q)
            );
          });
          const settledCount = preImportLedger.entries.filter((e) => e.conLaiKg <= 0.01).length;

          return (
            <div className="space-y-4">
              {/* Banner hướng dẫn nghiệp vụ Nhập trước -> Trả lại */}
              <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50/60 to-white dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900 dark:border-amber-800/50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Sổ theo dõi Nhập trước vải (chưa qua Lô nhuộm) & Đối soát Trả lại
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      Mỗi lần anh bấm <b>Nhập trước</b> ở tab Vải thành phẩm sẽ ghi nhận 1 phiếu riêng (lưu đồng bộ trên Supabase). Khi lô vải nhuộm về, bấm <b>Trả lại</b> ngay trên phiếu tương ứng hoặc tích chọn cấn trừ trực tiếp trong cửa sổ <b>+ Nhập</b> để tồn kho khớp 100%, không bị cộng trùng.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("thanhpham")}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer self-start lg:self-center"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  <span>Về Vải thành phẩm để Nhập trước</span>
                </button>
              </div>

              {/* KPI Tổng quan Nhập trước */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="card p-3.5">
                  <div className="text-xs text-slate-500 font-medium">Phiếu đang nợ chờ trả</div>
                  <div className="text-2xl font-black text-amber-600 mt-1">
                    {preImportLedger.totalOpenEntries} <span className="text-xs font-semibold text-slate-400">phiếu</span>
                  </div>
                </div>
                <div className="card p-3.5">
                  <div className="text-xs text-slate-500 font-medium">Tổng kg chưa trả lại</div>
                  <div className="text-2xl font-black text-orange-600 mt-1 font-mono">
                    {preImportLedger.totalOpenKg.toLocaleString("vi-VN")} <span className="text-xs font-semibold text-slate-400">kg</span>
                  </div>
                </div>
                <div className="card p-3.5">
                  <div className="text-xs text-slate-500 font-medium">Phiếu đã trả đủ</div>
                  <div className="text-2xl font-black text-emerald-600 mt-1">
                    {settledCount} <span className="text-xs font-semibold text-slate-400">phiếu</span>
                  </div>
                </div>
                <div className="card p-3.5">
                  <div className="text-xs text-slate-500 font-medium">Tổng lượt nhập trước</div>
                  <div className="text-2xl font-black text-slate-800 dark:text-white mt-1">
                    {preImportLedger.totalEntries} <span className="text-xs font-semibold text-slate-400">lượt</span>
                  </div>
                </div>
              </div>

              {/* Bộ lọc & Tìm kiếm */}
              <div className="card p-3 flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                  <Filter className="w-3.5 h-3.5" /> Trạng thái:
                </div>
                {[
                  { key: "TAT_CA", label: "Tất cả", count: preImportLedger.totalEntries },
                  { key: "CHUA_TRA", label: "Còn nợ chưa trả", count: preImportLedger.totalOpenEntries },
                  { key: "DA_TRA_DU", label: "Đã trả đủ", count: settledCount },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setNhapTruocFilter(f.key as any)}
                    className={`px-3 py-1.5 text-xs rounded-lg font-bold transition-all cursor-pointer ${
                      nhapTruocFilter === f.key
                        ? f.key === "CHUA_TRA"
                          ? "bg-amber-600 text-white shadow-sm"
                          : f.key === "DA_TRA_DU"
                            ? "bg-emerald-600 text-white shadow-sm"
                            : "bg-teal-600 text-white shadow-sm"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                    }`}
                  >
                    {f.label} <span className="ml-1 opacity-80">({f.count})</span>
                  </button>
                ))}
                <div className="flex items-center gap-2 ml-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Tìm mã phiếu NT, mã vải, lệnh cắt, lô..."
                    className="text-xs bg-transparent outline-none text-slate-700 dark:text-slate-200 placeholder:text-slate-400 w-56"
                    value={searchVai}
                    onChange={(e) => setSearchVai(e.target.value)}
                  />
                </div>
              </div>

              {/* Bảng chi tiết từng phiếu Nhập trước */}
              <div className="card overflow-hidden">
                {filteredEntries.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 text-slate-400">
                    <ClipboardList className="w-11 h-11 mb-2.5 opacity-30" />
                    <p className="font-semibold text-sm text-slate-600 dark:text-slate-300">
                      {preImportLedger.totalEntries === 0
                        ? "Chưa có phiếu Nhập trước nào"
                        : "Không có phiếu nào khớp bộ lọc"}
                    </p>
                    <p className="text-xs mt-1 text-slate-400">
                      Khi bấm &quot;Nhập trước&quot; ở tab Vải thành phẩm hoặc Lô vải nhuộm, phiếu sẽ hiển thị tại đây để theo dõi và trả lại.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[980px] text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-3 px-3.5 text-left font-bold">Mã phiếu & Ngày</th>
                          <th className="py-3 px-3.5 text-left font-bold">Mã vải & Màu</th>
                          <th className="py-3 px-3.5 text-left font-bold">Lệnh cắt / Lô dự kiến</th>
                          <th className="py-3 px-3.5 text-right font-bold">Đã nhập trước</th>
                          <th className="py-3 px-3.5 text-right font-bold">Đã trả lại</th>
                          <th className="py-3 px-3.5 text-right font-bold">Còn phải trả</th>
                          <th className="py-3 px-3.5 text-center font-bold">Trạng thái</th>
                          <th className="py-3 px-3.5 text-left font-bold">Ghi chú & Lịch sử trả</th>
                          <th className="py-3 px-3.5 text-center font-bold">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredEntries.map((entry) => {
                          const vaiObj = inventory.find((v) => v.maVT === entry.maVT);
                          const isSettled = entry.conLaiKg <= 0.01;
                          return (
                            <tr key={entry.entryId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 align-top">
                              <td className="py-3 px-3.5 whitespace-nowrap">
                                <div className="font-mono font-extrabold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-md inline-block">
                                  {entry.entryId}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  <span>{entry.ngay || "—"}</span>
                                </div>
                              </td>

                              <td className="py-3 px-3.5 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                    style={{ backgroundColor: getColorHex(vaiObj?.mauSac || entry.tenVT || "") }}
                                  />
                                  <div>
                                    <div className="font-mono font-bold text-teal-700 dark:text-teal-400">
                                      {entry.maVT}
                                    </div>
                                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                                      {vaiObj?.mauSac || entry.tenVT}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3.5">
                                <div className="space-y-1">
                                  {entry.lenhRef ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono font-bold text-[11px]">
                                      Lệnh: {entry.lenhRef}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">Chưa gắn lệnh cắt</span>
                                  )}
                                  {entry.loId && (
                                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                      Lô: <span className="font-bold">{entry.loId}</span>
                                    </div>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3.5 text-right font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                +{entry.soLuongNhap.toLocaleString("vi-VN")} kg
                              </td>

                              <td className="py-3 px-3.5 text-right font-mono font-bold text-emerald-600 whitespace-nowrap">
                                {entry.daTraKg > 0 ? `-${entry.daTraKg.toLocaleString("vi-VN")} kg` : "0 kg"}
                              </td>

                              <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                <span
                                  className={`font-mono font-black text-sm ${
                                    isSettled ? "text-slate-400" : "text-amber-600 dark:text-amber-400"
                                  }`}
                                >
                                  {entry.conLaiKg.toLocaleString("vi-VN")} kg
                                </span>
                              </td>

                              <td className="py-3 px-3.5 text-center whitespace-nowrap">
                                {entry.trangThai === "DA_TRA_DU" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                                    <CheckCircle2 className="w-3 h-3" /> Đã trả đủ
                                  </span>
                                ) : entry.trangThai === "TRA_MOT_PHAN" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 font-bold text-[11px]">
                                    Đã trả 1 phần
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                                    Chờ lô về trả
                                  </span>
                                )}
                              </td>

                              <td className="py-3 px-3.5 max-w-[260px]">
                                <div className="text-slate-700 dark:text-slate-200 leading-snug">
                                  {entry.ghiChu || "—"}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  Người nhập: {entry.nguoiThucHien || "—"}
                                </div>
                                {entry.traLaiLogs.length > 0 && (
                                  <div className="mt-1.5 space-y-1 border-t border-slate-100 dark:border-slate-800 pt-1">
                                    {entry.traLaiLogs.map((log, lIdx) => (
                                      <div
                                        key={log.txId || lIdx}
                                        className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1 flex-wrap"
                                      >
                                        <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                        <span className="font-mono font-bold">-{log.soLuong}kg</span>
                                        <span className="text-slate-400">({log.ngay})</span>
                                        {log.loId && (
                                          <span className="font-mono text-[10px] bg-emerald-50 dark:bg-emerald-950/40 px-1 rounded">
                                            Về lô: {log.loId}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-3.5 text-center whitespace-nowrap">
                                {!isSettled && vaiObj ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openNhapTruocModal("tra", vaiObj, {
                                        targetEntryId: entry.entryId,
                                        loId: entry.loId,
                                        defaultKg: entry.conLaiKg,
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-xs transition cursor-pointer"
                                    title={`Trả lại cho phiếu ${entry.entryId} (${entry.conLaiKg}kg)`}
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Trả lại ({entry.conLaiKg}kg)</span>
                                  </button>
                                ) : isSettled ? (
                                  <span className="text-[11px] font-semibold text-emerald-600">Hoàn tất</span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Tab: Lịch sử Giao dịch */}
        {tab === "lichsu" && (
          <>
            {/* Filter bar */}
            <div className="card p-3 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-400">
                <Filter className="w-4 h-4" /> Lọc:
              </div>
              {(["TAT_CA", "NHAP", "XUAT"] as const).map((loai) => (
                <button
                  key={loai}
                  onClick={() => setFilterLoaiGD(loai)}
                  className={`px-3 py-1.5 text-xs rounded-lg font-bold transition-all ${filterLoaiGD === loai
                      ? loai === "NHAP" ? "bg-emerald-500 text-white shadow-sm" : loai === "XUAT" ? "bg-rose-500 text-white shadow-sm" : "bg-teal-600 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200"
                    }`}
                >
                  {loai === "TAT_CA" ? "Tất cả" : loai === "NHAP" ? "📥 Nhập kho" : "📤 Xuất kho"}
                  {loai !== "TAT_CA" && (
                    <span className="ml-1.5 opacity-80">
                      ({giaoDich.filter(g => g.loai === loai).length})
                    </span>
                  )}
                </button>
              ))}
              <div className="flex items-center gap-2 ml-auto">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm mã vải, tên..."
                  className="text-sm bg-transparent outline-none text-slate-700 dark:text-slate-300 placeholder:text-slate-400"
                  value={searchVai}
                  onChange={(e) => setSearchVai(e.target.value)}
                />
              </div>
            </div>

            {/* KPI tổng hợp */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="card p-3 text-center">
                <div className="text-xs text-slate-500 mb-1">Tổng GD</div>
                <div className="text-2xl font-black text-slate-800 dark:text-white">{giaoDich.length}</div>
              </div>
              <div className="card p-3 text-center">
                <div className="text-xs text-slate-500 mb-1 flex items-center justify-center gap-1"><ArrowDownToLine className="w-3 h-3 text-emerald-500" />Nhập</div>
                <div className="text-2xl font-black text-emerald-600">{giaoDich.filter(g => g.loai === "NHAP").length}</div>
              </div>
              <div className="card p-3 text-center">
                <div className="text-xs text-slate-500 mb-1 flex items-center justify-center gap-1"><ArrowUpFromLine className="w-3 h-3 text-rose-500" />Xuất</div>
                <div className="text-2xl font-black text-rose-600">{giaoDich.filter(g => g.loai === "XUAT").length}</div>
              </div>
              <div className="card p-3 text-center">
                <div className="text-xs text-slate-500 mb-1">Tổng giá trị nhập</div>
                <div className="text-lg font-black text-violet-600">
                  {formatVND(giaoDich.filter(g => g.loai === "NHAP").reduce((s: number, g: any) => s + (g.thanhTien || 0), 0))}
                </div>
              </div>
            </div>

            {/* Bảng giao dịch */}
            <div className="card overflow-hidden">
              {giaoDich.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <History className="w-12 h-12 mb-3 opacity-30" />
                  <p className="font-medium">Chưa có giao dịch nào</p>
                  <p className="text-sm mt-1">Nhập kho hoặc xuất kho để thấy lịch sử ở đây</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-3 px-4 text-left font-semibold">Mã GD</th>
                        <th className="py-3 px-4 text-left font-semibold">Loại</th>
                        <th className="py-3 px-4 text-left font-semibold">Ngày</th>
                        <th className="py-3 px-4 text-left font-semibold">Mã Vải</th>
                        <th className="py-3 px-4 text-left font-semibold">Tên Vải</th>
                        <th className="py-3 px-4 text-right font-semibold">SL (kg)</th>
                        <th className="py-3 px-4 text-right font-semibold">Đơn giá</th>
                        <th className="py-3 px-4 text-right font-semibold">Thành tiền</th>
                        <th className="py-3 px-4 text-left font-semibold">Nguồn / Ghi chú</th>
                        <th className="py-3 px-4 text-left font-semibold">Người TH</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {giaoDich
                        .filter(g => {
                          const matchLoai = filterLoaiGD === "TAT_CA" || g.loai === filterLoaiGD;
                          const matchSearch = !searchVai || (g.maVT || "").toLowerCase().includes(searchVai.toLowerCase()) || (g.tenVT || "").toLowerCase().includes(searchVai.toLowerCase());
                          return matchLoai && matchSearch;
                        })
                        .sort((a: any, b: any) => (b.ngay || "").localeCompare(a.ngay || ""))
                        .map((g: any, idx: number) => (
                          <tr key={g.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{g.id || `GD-${idx + 1}`}</td>
                            <td className="py-2.5 px-4">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${g.loai === "NHAP"
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400"
                                  : "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400"
                                }`}>
                                {g.loai === "NHAP" ? <ArrowDownToLine className="w-3 h-3" /> : <ArrowUpFromLine className="w-3 h-3" />}
                                {g.loai}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{g.ngay || "—"}</td>
                            <td className="py-2.5 px-4 font-mono text-xs text-teal-700 dark:text-teal-400">{g.maVT}</td>
                            <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200 max-w-[160px] truncate" title={g.tenVT}>{g.tenVT}</td>
                            <td className="py-2.5 px-4 text-right font-bold">{(g.soLuong || 0).toLocaleString()} {g.donVi || "kg"}</td>
                            <td className="py-2.5 px-4 text-right text-xs text-slate-500">{(g.donGia || 0).toLocaleString()}đ</td>
                            <td className={`py-2.5 px-4 text-right font-bold ${g.loai === "NHAP" ? "text-emerald-600" : "text-rose-600"
                              }`}>
                              {formatVND(g.thanhTien || 0)}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-500 max-w-[140px] truncate" title={g.nguonNhap || g.ghiChu}>
                              {g.nguonNhap || g.ghiChu || "—"}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-500">{g.nguoiThucHien || "—"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* Tab: Lô vải nhuộm */}
        {tab === "doinhapkho" && (
          <LoVaiDoiNhapKhoTab
            inventory={inventory}
            nhapTruocMap={effectiveNhapTruocMap}
            onOpenNhapTruoc={(vai, loId, defaultKg) => openNhapTruocModal("nhap", vai, { loId, defaultKg })}
            onOpenTraLai={(vai, loId, defaultKg) => openNhapTruocModal("tra", vai, { loId, defaultKg })}
            onNhapKho={(maVT, loId) => handleNhapKho(maVT, loId)}
            onApplyGiaVon={(maVT, donGia) => {
              setInventory((prev) => prev.map((v) => (v.maVT === maVT ? { ...v, donGia } : v)));
              try {
                const rawMap = localStorage.getItem("mimin_kho_vai_don_gia_von_map");
                const map = rawMap ? JSON.parse(rawMap) : {};
                map[maVT] = donGia;
                localStorage.setItem("mimin_kho_vai_don_gia_von_map", JSON.stringify(map));
              } catch { /* ignore */ }
            }}
          />
        )}

        {/* Tab: Quản lý danh mục */}
        {tab === "danhmuc" && (
          <div className="space-y-4">
            {/* Danh sách vải hiện có */}
            <div className="card p-4 sm:p-5 overflow-hidden">
              {(() => {
                const poloCount = inventory.filter(v => detectThuongHieuVai(v) !== "manpj").length;
                const manpjCount = inventory.filter(v => detectThuongHieuVai(v) === "manpj").length;
                const qDanhMuc = danhMucSearch.trim().toLowerCase();
                const filteredDanhMuc = inventory.filter(v => {
                  if (danhMucFilter !== "all" && detectThuongHieuVai(v) !== danhMucFilter) return false;
                  if (!qDanhMuc) return true;
                  const savedCode = vaiColorCodes[v.maVT] || {};
                  const maMau = (v.maMau !== undefined && v.maMau !== "" ? v.maMau : savedCode.maMau || "").toLowerCase();
                  const maMauPtn = (v.maMauPtn !== undefined && v.maMauPtn !== "" ? v.maMauPtn : savedCode.maMauPTN || "").toLowerCase();
                  return (
                    v.maVT.toLowerCase().includes(qDanhMuc) ||
                    v.tenVT.toLowerCase().includes(qDanhMuc) ||
                    (v.mauSac || "").toLowerCase().includes(qDanhMuc) ||
                    maMau.includes(qDanhMuc) ||
                    maMauPtn.includes(qDanhMuc)
                  );
                });
                return (
                  <>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mr-1">
                          <Package className="w-4 h-4 text-teal-600 shrink-0" />
                          <span>Danh sách mã vải ({filteredDanhMuc.length}{filteredDanhMuc.length !== inventory.length ? `/${inventory.length}` : ""} loại)</span>
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDanhMucFilter("all")}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${danhMucFilter === "all"
                                ? "bg-slate-800 text-white border-slate-800 dark:bg-white dark:text-slate-900"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                              }`}
                          >
                            Tất cả ({inventory.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setDanhMucFilter("polomimin")}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${danhMucFilter === "polomimin"
                                ? "bg-teal-600 text-white border-teal-600"
                                : "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                              }`}
                          >
                            👕 Polomimin ({poloCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setDanhMucFilter("manpj")}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${danhMucFilter === "manpj"
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800"
                              }`}
                          >
                            👔 ManPJ ({manpjCount})
                          </button>
                        </div>
                      </div>

                      <div className="relative w-full lg:w-72 shrink-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={danhMucSearch}
                          onChange={(e) => setDanhMucSearch(e.target.value)}
                          placeholder="Tìm mã vải, tên, màu, mã PTN..."
                          className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                        />
                        {danhMucSearch && (
                          <button
                            type="button"
                            onClick={() => setDanhMucSearch("")}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                            aria-label="Xóa tìm kiếm"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Mobile / Tablet Card View (< md) */}
                    <div className="grid grid-cols-1 gap-2.5 md:hidden">
                      {filteredDanhMuc.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          Không tìm thấy mã vải phù hợp.
                        </div>
                      ) : filteredDanhMuc.map(v => {
                        const savedCode = vaiColorCodes[v.maVT] || {};
                        const autoMaMau = (v.mauSac || "").match(/\b\d{2,4}[A-Z]?\b/i)?.[0] || "";
                        const baseMaMau = v.maMau !== undefined && v.maMau !== "" ? v.maMau : (savedCode.maMau ?? "");
                        const baseMaMauPtn = v.maMauPtn !== undefined && v.maMauPtn !== "" ? v.maMauPtn : (savedCode.maMauPTN ?? "");
                        const draftCode = draftMauCodes[v.maVT];
                        const maMauVal = draftCode ? draftCode.maMau : baseMaMau;
                        const maMauPTNVal = draftCode ? draftCode.maMauPtn : baseMaMauPtn;
                        const isCodeDirty =
                          !!draftCode &&
                          (draftCode.maMau.trim() !== (v.maMau || "").trim() ||
                            draftCode.maMauPtn.trim() !== (v.maMauPtn || "").trim());
                        const isSavingCode = !!savingMauCodeSkus[v.maVT];
                        const imgSrc = getEffectiveVaiImage(v);
                        const isManPJ = detectThuongHieuVai(v) === "manpj";

                        return (
                          <div key={v.maVT} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2.5 shadow-2xs">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {imgSrc ? (
                                  <img
                                    src={imgSrc}
                                    alt={v.tenVT}
                                    onClick={() => setPreviewImage({ src: imgSrc, alt: v.tenVT })}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 cursor-pointer"
                                  />
                                ) : (
                                  <div
                                    className="w-10 h-10 rounded-lg border border-slate-200 shrink-0"
                                    style={{ backgroundColor: getColorHex(v.mauSac) }}
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-xs font-black text-teal-700 dark:text-teal-400">{v.maVT}</span>
                                    <button
                                      type="button"
                                      onClick={(e) => handleToggleThuongHieu(v, e)}
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${isManPJ
                                          ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300"
                                          : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300"
                                        }`}
                                    >
                                      {isManPJ ? "👔 ManPJ" : "👕 Polomimin"}
                                    </button>
                                  </div>
                                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{v.tenVT}</div>
                                  <div className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                    <span className="w-2.5 h-2.5 rounded-full border shrink-0" style={{ backgroundColor: getColorHex(v.mauSac) }} />
                                    <span className="truncate">{v.mauSac}</span>
                                  </div>
                                </div>
                              </div>
                              <div className="text-right font-mono text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0">
                                {v.donGia.toLocaleString("vi-VN")}đ
                              </div>
                            </div>

                            <div>
                              <div className="text-[10px] font-bold text-slate-400 mb-0.5">Mã màu (PTN)</div>
                              {maMauPTNVal ? (
                                <span
                                  style={{ fontFeatureSettings: '"zero" 0' }}
                                  className="inline-block rounded-md border border-violet-200 bg-violet-50/80 dark:bg-violet-950/40 dark:border-violet-800 px-2.5 py-1 text-xs font-sans font-bold tracking-wide text-violet-800 dark:text-violet-200"
                                >
                                  {maMauPTNVal}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </div>

                            <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                              {(isCodeDirty || isSavingCode) && (
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => void handleSaveMauCode(v)}
                                  disabled={isSavingCode}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  {isSavingCode ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                  Lưu
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setViewingVai(v)}
                                className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" /> Xem
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setEditingDanhMucVai(v)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Sửa
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeletingVai(v)}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Xóa
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table View (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm border-collapse">
                        <thead className="bg-slate-50/90 dark:bg-slate-800/80 text-slate-500 text-xs uppercase tracking-wider border-y border-slate-200/80 dark:border-slate-700">
                          <tr>
                            <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Mã vải</th>
                            <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Tên vải</th>
                            <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Màu</th>
                            <th className="py-2.5 px-2.5 text-left whitespace-nowrap min-w-[155px]">Mã màu (PTN)</th>
                            <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Đơn giá</th>
                            <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Phân loại</th>
                            <th className="py-2.5 px-2 text-center whitespace-nowrap">Ảnh</th>
                            <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredDanhMuc.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-10 text-center text-xs text-slate-400">
                                Không tìm thấy mã vải phù hợp.
                              </td>
                            </tr>
                          ) : filteredDanhMuc.map(v => {
                            const savedCode = vaiColorCodes[v.maVT] || {};
                            const autoMaMau = (v.mauSac || "").match(/\b\d{2,4}[A-Z]?\b/i)?.[0] || "";
                            const baseMaMau = v.maMau !== undefined && v.maMau !== "" ? v.maMau : (savedCode.maMau ?? "");
                            const baseMaMauPtn = v.maMauPtn !== undefined && v.maMauPtn !== "" ? v.maMauPtn : (savedCode.maMauPTN ?? "");
                            const draftCode = draftMauCodes[v.maVT];
                            const maMauVal = draftCode ? draftCode.maMau : baseMaMau;
                            const maMauPTNVal = draftCode ? draftCode.maMauPtn : baseMaMauPtn;
                            const isCodeDirty =
                              !!draftCode &&
                              (draftCode.maMau.trim() !== (v.maMau || "").trim() ||
                                draftCode.maMauPtn.trim() !== (v.maMauPtn || "").trim());
                            const isSavingCode = !!savingMauCodeSkus[v.maVT];
                            const imgSrc = getEffectiveVaiImage(v);
                            return (
                              <tr key={v.maVT} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                                <td className="py-2.5 px-2.5 font-mono text-xs text-teal-700 dark:text-teal-400 font-bold whitespace-nowrap align-middle">{v.maVT}</td>
                                <td className="py-2.5 px-2.5 font-semibold text-xs text-slate-800 dark:text-slate-100 align-middle whitespace-nowrap">Cá sấu poly</td>
                                <td className="py-2.5 px-2.5 text-xs whitespace-nowrap align-middle">
                                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                                    <span className="w-3 h-3 rounded-full border border-slate-300/80 shrink-0" style={{ backgroundColor: getColorHex(v.mauSac) }} />
                                    {v.mauSac || v.tenVT}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                                  {maMauPTNVal ? (
                                    <span
                                      style={{ fontFeatureSettings: '"zero" 0' }}
                                      title="Đồng bộ từ Danh mục mã màu vải — bấm Sửa để chỉnh"
                                      className="inline-block rounded-md border border-violet-200 bg-violet-50/80 dark:bg-violet-950/40 dark:border-violet-800 px-2.5 py-1 text-xs font-sans font-bold tracking-wide text-violet-800 dark:text-violet-200 select-all"
                                    >
                                      {maMauPTNVal}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 text-right font-mono text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap tabular-nums align-middle">{v.donGia.toLocaleString("vi-VN")}đ</td>
                                <td className="py-2.5 px-2.5 text-center whitespace-nowrap align-middle">
                                  {(() => {
                                    const isManPJ = detectThuongHieuVai(v) === "manpj";
                                    return (
                                      <button
                                        type="button"
                                        onClick={(e) => handleToggleThuongHieu(v, e)}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer hover:scale-105 active:scale-95 whitespace-nowrap ${isManPJ
                                            ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300"
                                            : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300"
                                          }`}
                                        title="Bấm để chuyển đổi phân loại"
                                      >
                                        {isManPJ ? "👔 ManPJ" : "👕 Polomimin"}
                                      </button>
                                    );
                                  })()}
                                </td>
                                <td className="py-2 px-2 text-center align-middle">
                                  {imgSrc ? (
                                    <img src={imgSrc} className="w-8 h-8 rounded-lg object-cover border border-slate-200/80 mx-auto cursor-pointer hover:scale-110 transition" alt={v.tenVT} onClick={() => setPreviewImage({ src: imgSrc, alt: v.tenVT })} />
                                  ) : (
                                    <span className="text-slate-300 text-xs">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-right whitespace-nowrap align-middle">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {(isCodeDirty || isSavingCode) && (
                                      <button
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => void handleSaveMauCode(v)}
                                        disabled={isSavingCode}
                                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                                        title="Lưu mã màu lên Supabase"
                                      >
                                        {isSavingCode ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <CheckCircle2 className="w-3 h-3" />
                                        )}
                                        <span>Lưu</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setViewingVai(v)}
                                      className="px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer"
                                      title={`Xem chi tiết mã vải ${v.maVT}`}
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Xem</span>
                                    </button>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingDanhMucVai(v)}
                                        className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer"
                                        title={`Sửa thông tin mã vải ${v.maVT}`}
                                      >
                                        <Edit3 className="w-3 h-3" />
                                        <span>Sửa</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setDeletingVai(v)}
                                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] inline-flex items-center gap-1 transition cursor-pointer"
                                      title={`Xóa mã vải ${v.maVT}`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Xóa</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Form tạo mã vải mới */}
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-blue-600" /> Tạo mã vải mới
                </h3>
                <span className="text-xs text-slate-400 font-mono">Mã: VAI-{String(nextVaiNumber).padStart(2, "0")}</span>
              </div>

              {/* Ẩnh preview */}
              <input
                type="file"
                ref={newVaiImgRef}
                className="hidden"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const sharedUrl = await uploadProductFile(file, "kho-vai-moi");
                    setNewVaiForm(f => ({ ...f, previewImg: sharedUrl }));
                    toast.success("Đã tải ảnh lên Supabase Storage");
                  } catch (error) {
                    toast.error(`Không tải được ảnh: ${getErrorMessage(error)}`);
                  }
                  if (newVaiImgRef.current) newVaiImgRef.current.value = "";
                }}
              />

              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Loại vải *</label>
                    <select
                      className="input-field h-12 text-base font-semibold cursor-pointer"
                      value={newVaiForm.tenVT}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, tenVT: e.target.value }))}
                    >
                      {LOAI_VAI_OPTIONS.map((loaiVai) => (
                        <option key={loaiVai} value={loaiVai}>{loaiVai}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Màu sắc *</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="VD: Đỏ tươi"
                      value={newVaiForm.mauSac}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, mauSac: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Ảnh màu vải</label>
                    <DropImageZone
                      onFiles={async (files) => {
                        const file = files[0];
                        if (!file) return;
                        try {
                          const sharedUrl = await uploadProductFile(file, "kho-vai-moi");
                          setNewVaiForm(f => ({ ...f, previewImg: sharedUrl }));
                          toast.success("Đã tải ảnh lên Supabase Storage");
                        } catch (error) {
                          toast.error(`Không tải được ảnh: ${getErrorMessage(error)}`);
                        }
                      }}
                      dropLabel="Thả ảnh màu vải"
                    >
                      <button
                        type="button"
                        onClick={() => newVaiImgRef.current?.click()}
                        className="w-full min-h-24 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center gap-3 cursor-pointer hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-slate-800 transition-colors overflow-hidden"
                      >
                        {newVaiForm.previewImg ? (
                          <img src={newVaiForm.previewImg} className="w-24 h-20 rounded-lg object-cover" alt="Ảnh màu vải" />
                        ) : (
                          <Plus className="w-4 h-4 text-slate-400" />
                        )}
                        <span className="text-sm text-slate-500">{newVaiForm.previewImg ? "Đổi ảnh" : "Kéo thả hoặc chọn ảnh tải lên"}</span>
                      </button>
                    </DropImageZone>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Mã màu</label>
                    <input
                      type="text"
                      className="input-field font-mono"
                      placeholder="VD: 063 hoặc GSA-..."
                      value={newVaiForm.maMau}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, maMau: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Mã màu (PTN)</label>
                    <input
                      type="text"
                      className="input-field font-mono"
                      placeholder="VD: PTN-063"
                      value={newVaiForm.maMauPtn}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, maMauPtn: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Đơn giá (đ/kg)</label>
                    <input
                      type="number"
                      min={0}
                      className="input-field"
                      placeholder="0"
                      value={newVaiForm.donGia || ""}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, donGia: Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Ghi chú</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Vải chính, lô mới..."
                      value={newVaiForm.ghiChu}
                      onChange={(e) => setNewVaiForm(f => ({ ...f, ghiChu: e.target.value }))}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Phân loại thương hiệu *</label>
                    <div className="grid grid-cols-2 gap-2 h-11">
                      <button
                        type="button"
                        onClick={() => setNewVaiForm(f => ({ ...f, thuongHieu: "polomimin" }))}
                        className={`rounded-xl border-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${newVaiForm.thuongHieu === "polomimin"
                            ? "bg-teal-50 border-teal-500 text-teal-700 dark:bg-teal-950 dark:text-teal-300 shadow-sm"
                            : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50"
                          }`}
                      >
                        👕 Vải Polomimin
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewVaiForm(f => ({ ...f, thuongHieu: "manpj" }))}
                        className={`rounded-xl border-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${newVaiForm.thuongHieu === "manpj"
                            ? "bg-indigo-50 border-indigo-500 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 shadow-sm"
                            : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50"
                          }`}
                      >
                        👔 Vải ManPJ
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setNewVaiForm({ tenVT: LOAI_VAI_OPTIONS[0], mauSac: "", maMau: "", maMauPtn: "", donGia: 0, ghiChu: "", previewImg: "", thuongHieu: "polomimin" })}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    Xóa form
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newVaiForm.tenVT.trim()) { toast.error("Vui lòng nhập tên vải"); return; }
                      if (!newVaiForm.mauSac.trim()) { toast.error("Vui lòng nhập màu sắc"); return; }
                      const maVT = `VAI-${String(nextVaiNumber).padStart(2, "0")}`;

                      const newVai = {
                        maVT,
                        tenVT: newVaiForm.tenVT.trim(),
                        mauSac: newVaiForm.mauSac.trim(),
                        maMau: newVaiForm.maMau.trim(),
                        maMauPtn: newVaiForm.maMauPtn.trim(),
                        donGia: newVaiForm.donGia || 0,
                        tonToiThieu: 0,
                        loai: "Vải",
                        dvt: "kg",
                        tonKho: 0,
                        ghiChu: newVaiForm.ghiChu.trim(),
                        imageUrl: newVaiForm.previewImg || "",
                        thuongHieu: newVaiForm.thuongHieu,
                      };

                      try {
                        await upsertInventoryItem(newVai as KhoVaiWithImage);
                      } catch (error) {
                        const message = getErrorMessage(error);
                        toast.error(`Supabase chưa nhận mã ${maVT}: ${message}. Thẻ chưa được tạo, anh bấm lưu lại.`);
                        return;
                      }

                      const ok = addNewVai(newVai as KhoVaiWithImage);
                      if (!ok) { toast.error(`Mã ${maVT} đã tồn tại!`); return; }

                      if (newVaiForm.previewImg) {
                        setVaiImages(prev => ({ ...prev, [maVT]: newVaiForm.previewImg }));
                      }
                      toast.success(`✅ Đã lưu ${maVT} và đồng bộ cho toàn hệ thống`);

                      setNewVaiForm({ tenVT: LOAI_VAI_OPTIONS[0], mauSac: "", maMau: "", maMauPtn: "", donGia: 0, ghiChu: "", previewImg: "", thuongHieu: "polomimin" });
                      refresh();
                    }}
                    className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg shadow-md hover:shadow-lg transition-all flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" /> Lưu mã vải
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Xem chi tiết mã vải */}
        {viewingVai && (() => {
          const savedCode = vaiColorCodes[viewingVai.maVT] || {};
          const autoMaMau = (viewingVai.mauSac || "").match(/\b\d{2,4}[A-Z]?\b/i)?.[0] || "";
          const displayMaMau = (viewingVai.maMau !== undefined && viewingVai.maMau !== "" ? viewingVai.maMau : savedCode.maMau) || autoMaMau || "—";
          const displayMaMauPtn = (viewingVai.maMauPtn !== undefined && viewingVai.maMauPtn !== "" ? viewingVai.maMauPtn : savedCode.maMauPTN) || "—";
          const isManPJ = detectThuongHieuVai(viewingVai) === "manpj";
          const imgSrc = getEffectiveVaiImage(viewingVai);
          return (
            <ResponsiveModal
              open={Boolean(viewingVai)}
              onClose={() => setViewingVai(null)}
              title={`Chi tiết mã vải ${viewingVai.maVT} — ${viewingVai.tenVT}`}
              maxWidth="xl"
            >
              <div className="p-5 sm:p-6 space-y-4 text-sm">
                <div className="flex flex-col sm:flex-row items-start gap-4">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={viewingVai.tenVT}
                      onClick={() => setPreviewImage({ src: imgSrc, alt: viewingVai.tenVT })}
                      className="w-24 h-24 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer hover:opacity-90 shadow-xs"
                    />
                  ) : (
                    <div
                      className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
                      style={{ backgroundColor: getColorHex(viewingVai.mauSac) }}
                    />
                  )}
                  <div className="grid grid-cols-2 gap-x-5 gap-y-3 flex-1 min-w-0 w-full text-xs">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Mã vải</div>
                      <div className="font-mono font-bold text-teal-700 dark:text-teal-400 mt-0.5">{viewingVai.maVT}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Phân loại</div>
                      <span className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${isManPJ ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300" : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300"}`}>
                        {isManPJ ? "👔 ManPJ" : "👕 Polomimin"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Tên vải</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 mt-0.5 break-words">{viewingVai.tenVT}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Màu</div>
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                        <span className="w-3 h-3 rounded-full border border-slate-300 shrink-0" style={{ backgroundColor: getColorHex(viewingVai.mauSac) }} />
                        <span className="break-words">{viewingVai.mauSac}</span>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Mã màu</div>
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5 break-all">{displayMaMau}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Mã màu (PTN)</div>
                      <div className="font-mono font-bold text-violet-700 dark:text-violet-300 mt-0.5 break-all">{displayMaMauPtn}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Đơn giá chốt vốn</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{viewingVai.donGia.toLocaleString("vi-VN")}đ/kg</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Tồn kho hiện tại</div>
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">{(Number(viewingVai.tonKho) || 0).toLocaleString("vi-VN")} kg</div>
                    </div>
                  </div>
                </div>
                {viewingVai.ghiChu && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <b className="text-slate-500 dark:text-slate-400">Ghi chú:</b> {viewingVai.ghiChu}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingVai;
                        setViewingVai(null);
                        setEditingDanhMucVai(target);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Sửa mã vải
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingVai;
                      setViewingVai(null);
                      setDeletingVai(target);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa mã vải
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingVai(null)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </ResponsiveModal>
          );
        })()}

        {/* Modal Sửa nhanh gọn chỉ các thông tin trong Danh mục vải */}
        {isAdmin && editingDanhMucVai && (
          <DanhMucVaiEditModal
            vai={editingDanhMucVai}
            imageSrc={getEffectiveVaiImage(editingDanhMucVai)}
            colorCode={{
              maMau: editingDanhMucVai.maMau !== undefined ? editingDanhMucVai.maMau : vaiColorCodes[editingDanhMucVai.maVT]?.maMau,
              maMauPTN: editingDanhMucVai.maMauPtn !== undefined ? editingDanhMucVai.maMauPtn : vaiColorCodes[editingDanhMucVai.maVT]?.maMauPTN,
            }}
            onUploadImage={() => {
              setUploadingVT(editingDanhMucVai.maVT);
              fileInputRef.current?.click();
            }}
            onClose={() => setEditingDanhMucVai(null)}
            onSave={async (payload) => {
              const maVT = editingDanhMucVai.maVT;
              const nextVai: KhoVai = {
                ...editingDanhMucVai,
                tenVT: payload.tenVT,
                mauSac: payload.mauSac,
                maMau: payload.maMau,
                maMauPtn: payload.maMauPTN,
                donGia: payload.donGia,
                ghiChu: payload.ghiChu,
                thuongHieu: payload.thuongHieu,
              };
              try {
                await upsertInventoryItem(nextVai);
              } catch (err) {
                const msg = getErrorMessage(err);
                console.error("Sync danh mục vải error:", err);
                toast.error(`Chưa lưu được mã vải ${maVT} lên Supabase: ${msg}`);
                return;
              }
              updateVaiInfo(
                maVT,
                {
                  tenVT: payload.tenVT,
                  mauSac: payload.mauSac,
                  maMau: payload.maMau,
                  maMauPtn: payload.maMauPTN,
                  donGia: payload.donGia,
                  ghiChu: payload.ghiChu,
                  thuongHieu: payload.thuongHieu,
                },
                { skipRemoteSync: true }
              );
              setVaiColorCodes(prev => {
                const next = {
                  ...prev,
                  [maVT]: { maMau: payload.maMau, maMauPTN: payload.maMauPTN },
                };
                try {
                  localStorage.setItem("mimin_kho_vai_color_codes", JSON.stringify(next));
                } catch { /* ignore */ }
                return next;
              });
              setDraftMauCodes(prev => {
                if (!(maVT in prev)) return prev;
                const next = { ...prev };
                delete next[maVT];
                return next;
              });
              refresh();
              setEditingDanhMucVai(null);
              toast.success(`Đã cập nhật & lưu Supabase mã vải ${maVT}`);
            }}
          />
        )}

        {/* Modal Chỉnh sửa chi tiết mẻ vải: Nhà cung cấp 3 khâu (Sợi, Dệt, Nhuộm), đơn giá, tồn kho & quy đổi */}
        {isAdmin && editingVT && (
          <VaiChinhSuaModal
            maVT={editingVT}
            vatTu={inventory.find((item) => item.maVT === editingVT)}
            inventory={inventory}
            onClose={() => setEditingVT(null)}
            onSuccess={() => {
              refresh();
              setEditingVT(null);
            }}
          />
        )}

        {/* Modal Nhập kho vải (chuẩn hoá theo form Kho Phụ liệu) */}
        {showNhap && (
          <VaiNhapKho
            maVT={showNhap}
            mode={showNhapMode}
            initialLoId={showNhapLoId || ""}
            vatTu={inventory.find((item) => item.maVT === showNhap)}
            inventory={inventory}
            preImportEntries={preImportLedger.entries}
            onClearLegacyNhapTruoc={decrementLegacyNhapTruocMap}
            user={user}
            onClose={() => {
              setShowNhap(null);
              setShowNhapLoId(null);
            }}
            onSuccess={() => refresh()}
          />
        )}

        {/* Modal Tạo mã vải mới (Popup tạo nhanh trên màn hình Vải thành phẩm) */}
        {showTaoMa && (
          <ModalTaoMaVai
            isOpen={showTaoMa}
            onClose={() => setShowTaoMa(false)}
            nextVaiNumber={nextVaiNumber}
            addNewVai={addNewVai}
            upsertInventoryItem={upsertInventoryItem}
            setVaiImages={setVaiImages}
            refresh={refresh}
          />
        )}
        {/* Modal xác nhận xóa mã vải (giống chuẩn Kho phụ liệu) */}
        <ResponsiveModal
          open={Boolean(deletingVai)}
          onClose={() => !isDeleting && setDeletingVai(null)}
          maxWidth="md"
          className="bg-white dark:bg-[#1C2128] overflow-hidden"
        >
          {deletingVai && (
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0 text-red-600">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Xác nhận xóa vải</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Xóa khỏi danh mục và đồng bộ xóa vĩnh viễn trên Supabase (không hiện lại khi F5)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeleting && setDeletingVai(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Mã vải:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                    {deletingVai.maVT}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Loại vải &amp; màu sắc:</span>
                  <span className="font-bold text-slate-900 dark:text-white text-right">
                    {deletingVai.tenVT} · {deletingVai.mauSac || "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tồn kho hiện tại:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                    {(Number(deletingVai.tonKho) || 0).toLocaleString("vi-VN")} {deletingVai.dvt || "kg"}
                  </span>
                </div>
              </div>

              {(Number(deletingVai.tonKho) || 0) > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Lưu ý: Mã vải này vẫn còn <b>{Number(deletingVai.tonKho).toLocaleString("vi-VN")} {deletingVai.dvt || "kg"}</b> tồn kho. Nếu chắc chắn bỏ mã này, bấm <b>Xóa vĩnh viễn</b>.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingVai(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleDeleteVai(deletingVai)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang xóa...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa vĩnh viễn</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </ResponsiveModal>

        {/* Modal Nhập trước / Trả lại hàng nhập trước */}
        <ResponsiveModal
          open={Boolean(nhapTruocModal)}
          onClose={() => !nhapTruocSaving && setNhapTruocModal(null)}
          maxWidth="md"
          className="bg-white dark:bg-[#1C2128] overflow-hidden"
        >
          {nhapTruocModal && (() => {
            const openForVai = getOpenPreImportsForSku(preImportLedger.entries, nhapTruocModal.vai.maVT);
            const totalOpenKgForVai = openForVai.reduce((s, item) => s + item.conLaiKg, 0);
            const previewKg = Math.round((Number(nhapTruocKg) || 0) * 100) / 100;
            const currentTon = Number(nhapTruocModal.vai.tonKho || 0);
            const afterTon =
              nhapTruocModal.mode === "nhap"
                ? Math.round((currentTon + previewKg) * 100) / 100
                : Math.max(0, Math.round((currentTon - previewKg) * 100) / 100);

            return (
              <form onSubmit={handleSubmitNhapTruocModal} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        nhapTruocModal.mode === "nhap"
                          ? "bg-amber-50 border-amber-200 text-amber-700"
                          : "bg-orange-50 border-orange-200 text-orange-700"
                      }`}
                    >
                      {nhapTruocModal.mode === "nhap" ? (
                        <ArrowDownToLine className="w-5 h-5" />
                      ) : (
                        <RotateCcw className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {nhapTruocModal.mode === "nhap"
                          ? "Nhập trước vải (không qua Lô nhuộm)"
                          : "Trả lại hàng đã nhập trước"}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Mã <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{nhapTruocModal.vai.maVT}</span> ·{" "}
                        <span className="font-semibold">{nhapTruocModal.vai.mauSac || nhapTruocModal.vai.tenVT}</span> · Tồn hiện tại:{" "}
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                          {currentTon.toLocaleString("vi-VN")} kg
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={nhapTruocSaving}
                    onClick={() => setNhapTruocModal(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {nhapTruocModal.mode === "tra" && openForVai.length > 0 && (
                  <div className="space-y-2">
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                      Đang có <b>{openForVai.length}</b> phiếu nhập trước còn nợ (Tổng:{" "}
                      <span className="font-mono font-extrabold">
                        +{Math.round(totalOpenKgForVai * 100) / 100} kg
                      </span>
                      ). Chọn đúng phiếu cần trả lại khi lô nhuộm về để đối soát chuẩn:
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Chọn phiếu Nhập trước cần trả lại
                      </label>
                      <select
                        value={nhapTruocTargetEntryId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setNhapTruocTargetEntryId(nextId);
                          const chosen = openForVai.find((item) => item.entryId === nextId);
                          if (chosen) {
                            setNhapTruocKg(String(chosen.conLaiKg));
                            if (chosen.loId && !nhapTruocLoId) setNhapTruocLoId(chosen.loId);
                          } else {
                            setNhapTruocKg(String(Math.round(totalOpenKgForVai * 100) / 100));
                          }
                        }}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        {openForVai.length > 1 && (
                          <option value="">
                            Tất cả {openForVai.length} phiếu — Tự động trừ FIFO (Tổng {Math.round(totalOpenKgForVai * 100) / 100} kg)
                          </option>
                        )}
                        {openForVai.map((item) => (
                          <option key={item.entryId} value={item.entryId}>
                            {item.entryId} · Ngày {item.ngay} · Còn {item.conLaiKg} kg
                            {item.lenhRef ? ` · Lệnh ${item.lenhRef}` : ""}
                            {item.loId ? ` · Lô ${item.loId}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {nhapTruocModal.mode === "nhap" ? "Số lượng nhập trước (kg) *" : "Số lượng trả lại (kg) *"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={nhapTruocKg}
                      onChange={(e) => setNhapTruocKg(e.target.value)}
                      placeholder="VD: 200"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    {previewKg > 0 && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        ≈ {(previewKg / 20).toFixed(1)} cây · Tồn sau thao tác:{" "}
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                          {afterTon.toLocaleString("vi-VN")} kg
                        </span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {nhapTruocModal.mode === "nhap" ? "Mã lô nhuộm dự kiến (tuỳ chọn)" : "Mã lô nhuộm đã về (tuỳ chọn)"}
                    </label>
                    <input
                      type="text"
                      value={nhapTruocLoId}
                      onChange={(e) => setNhapTruocLoId(e.target.value)}
                      placeholder="VD: IDLSXV-202612..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {nhapTruocModal.mode === "nhap" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Lệnh cắt / Đơn hàng sử dụng (tuỳ chọn)
                    </label>
                    <input
                      type="text"
                      value={nhapTruocLenhRef}
                      onChange={(e) => setNhapTruocLenhRef(e.target.value)}
                      placeholder="VD: LC-2026-0445 hoặc TINA-10"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ghi chú
                  </label>
                  <input
                    type="text"
                    value={nhapTruocGhiChu}
                    onChange={(e) => setNhapTruocGhiChu(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={nhapTruocSaving}
                    onClick={() => setNhapTruocModal(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={nhapTruocSaving}
                    className={`px-4 py-2 rounded-xl text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 ${
                      nhapTruocModal.mode === "nhap"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : "bg-orange-600 hover:bg-orange-700"
                    }`}
                  >
                    {nhapTruocSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : nhapTruocModal.mode === "nhap" ? (
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {nhapTruocSaving
                        ? "Đang lưu..."
                        : nhapTruocModal.mode === "nhap"
                        ? "Xác nhận lập phiếu nhập trước"
                        : "Xác nhận trả lại"}
                    </span>
                  </button>
                </div>
              </form>
            );
          })()}
        </ResponsiveModal>

        {zoomImage && (
          <ImageLightbox
            src={zoomImage.src}
            alt={zoomImage.alt}
            onClose={() => setZoomImage(null)}
          />
        )}
        {previewImage && (
          <ImageLightbox
            src={previewImage.src}
            alt={previewImage.alt}
            onClose={() => setPreviewImage(null)}
          />
        )}
      </div>
    </div>
  );
}

// ============ HELPER COLOR SWATCH ============
function getColorHex(mau: string) {
  if (!mau) return "#ccc";
  const m = mau.toLowerCase().trim();
  if (m.includes("trắng in") || m.includes("trang in")) return "#f1f5f9";
  if (m.includes("trắng bột") || m.includes("trang bot") || m.includes("bột 100")) return "#f8fafc";
  if (m.includes("xám trắng") || m.includes("xam trang")) return "#E1E1E1";
  if (m.includes("trắng") || m.includes("trang") || m.includes("white")) return "#FFFFFF";
  if (m.includes("kem vàng") || m.includes("kem vang")) return "#fef3c7";
  if (m.includes("kem") || m.includes("cream") || m.includes("029")) return "#FBF6DB";
  if (m.includes("gừng") || m.includes("gung") || m.includes("040")) return "#F0E3BA";
  if (m.includes("7036") || m.includes("đậu") || m.includes("dau") || m.includes("beige") || m.includes("begi")) return "#d9c3a3";
  if (m.includes("xám 005") || m.includes("xam 005") || m.includes("005")) return "#69727d";
  if (m.includes("bò 027") || m.includes("bo 027") || m.includes("027")) return "#965b2d";
  if (m.includes("bò 068") || m.includes("bo 068") || m.includes("068")) return "#4A452E";
  if (m.includes("bò") || m.includes("bo")) return "#4A452E";
  if (m.includes("rêu 036") || m.includes("reu 036") || m.includes("036")) return "#596255";
  if (m.includes("rêu") || m.includes("reu")) return "#5B6C4E";
  if (m.includes("xám chì 035") || m.includes("xam chi 035") || m.includes("035")) return "#535C60";
  if (m.includes("xám chì 066") || m.includes("xam chi 066") || m.includes("066")) return "#383f47";
  if (m.includes("xám chì") || m.includes("xam chi")) return "#535C60";
  if (m.includes("cổ vịt") || m.includes("co vit") || m.includes("012")) return "#214259";
  if (m.includes("xanh đen cm") || m.includes("xanh den cm")) return "#102234";
  if (m.includes("xanh đen") || m.includes("xanh den")) return "#102234";
  if (m.includes("đen cm") || m.includes("den cm") || m.includes("030")) return "#121212";
  if (m.includes("đen thường") || m.includes("den thuong") || m.includes("đen") || m.includes("den")) return "#121212";
  if (m.includes("xanh đá") || m.includes("xanh da") || m.includes("08")) return "#738B96";
  if (m.includes("cà phê") || m.includes("ca phe") || m.includes("cafe")) return "#D3AE6D";
  if (m.includes("cỏ úa") || m.includes("co ua") || m.includes("044")) return "#635832";
  if (m.includes("xám lợt 06") || m.includes("xam lot 06") || m.includes("xám lợt") || m.includes("xam lot")) return "#a8b0b8";
  if (m.includes("ca cao") || m.includes("cacao") || m.includes("063")) return "#6e4732";
  if (m.includes("xanh nhớt") || m.includes("xanh nhot") || m.includes("069")) return "#35523E";
  if (m.includes("xám nhạt 05") || m.includes("xam nhat 05") || m.includes("xám nhạt 81") || m.includes("xam nhat 81") || m.includes("81") || m.includes("xám nhạt") || m.includes("xam nhat")) return "#B8B8B8";
  if (m.includes("xám ghi") || m.includes("xam ghi")) return "#A8A8A8";
  if (m.includes("nâu 11") || m.includes("nau 11") || m.includes("nâu") || m.includes("nau")) return "#664228";
  if (m.includes("xám xanh") || m.includes("xam xanh") || m.includes("111")) return "#5d6b75";
  if (m.includes("xám môn") || m.includes("xam mon") || m.includes("109")) return "#99929e";
  if (m.includes("xanh bích") || m.includes("xanh bich") || m.includes("bích")) return "#1d4ed8";
  if (m.includes("xanh ngọc") || m.includes("xanh ngoc")) return "#0d9488";
  if (m.includes("xanh lá") || m.includes("xanh la") || m === "green") return "#1D5730";
  if (m.includes("đỏ") || m.includes("do")) return "#b91c1c";
  if (m.includes("xám") || m.includes("xam")) return "#94a3b8";
  return "#dfe4ea";
}

// ============ MODAL NHẬP KHO VẢI (QUY ĐỔI NGUỒN GIÁ 3 KHÂU: SỢI - DỆT - NHUỘM) ============
function VaiNhapKho({
  maVT: initialMaVT,
  mode = "lo",
  initialLoId = "",
  vatTu,
  inventory = [],
  preImportEntries = [],
  onClearLegacyNhapTruoc,
  user,
  onClose,
  onSuccess,
}: {
  maVT: string;
  mode?: "lo" | "ncc";
  initialLoId?: string;
  vatTu?: KhoVai;
  inventory?: KhoVai[];
  preImportEntries?: PreImportEntry[];
  onClearLegacyNhapTruoc?: (maVT: string, returnedKg: number) => void;
  user: any;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [maVT, setMaVT] = useState(initialMaVT);
  const vt = inventory.find((v) => v.maVT === maVT) || (maVT === initialMaVT ? vatTu : undefined) || KHO_VAI.find((v) => v.maVT === maVT);
  const { list: nccList, suaNCC } = useNhaCungCap();
  const { themGiaoDich } = useKho();
  const [checkedReturnEntryIds, setCheckedReturnEntryIds] = useState<Record<string, boolean>>({});
  const openPreImportsForVai = useMemo(
    () => getOpenPreImportsForSku(preImportEntries, maVT),
    [preImportEntries, maVT]
  );
  const selectedReturnEntries = useMemo(
    () => openPreImportsForVai.filter((entry) => Boolean(checkedReturnEntryIds[entry.entryId])),
    [openPreImportsForVai, checkedReturnEntryIds]
  );
  const selectedReturnKg = useMemo(
    () => Math.round(selectedReturnEntries.reduce((sum, entry) => sum + entry.conLaiKg, 0) * 100) / 100,
    [selectedReturnEntries]
  );

  useEffect(() => {
    setCheckedReturnEntryIds({});
  }, [maVT]);

  // Danh sách NCC theo nghiệp vụ 3 khâu thực tế đang có trên hệ thống MIMIN ERP
  const nccSoiOptions = useMemo(() => {
    const list = nccList.filter(n => {
      const v = (n.loai || "").toLowerCase();
      return v.includes("sợi") || v.includes("soi") || n.ma_ncc === "NCC-001" || n.ma_ncc === "NCC-002" || n.ma_ncc === "NCC-01" || n.ma_ncc === "NCC-02";
    });
    if (list.length > 0) return list;
    return [
      { id: "NCC-002", ma_ncc: "NCC-002", ten_ncc: "CT TNHH TM Quốc tế Sammoon", don_gia: "42.000 đ/kg", loai: "Bán sợi", cong_no: 909052000 },
      { id: "NCC-001", ma_ncc: "NCC-001", ten_ncc: "Công ty Lucky Avanti", don_gia: "45.000 đ/kg", loai: "Bán sợi", cong_no: 0 },
    ];
  }, [nccList]);

  const nccDetOptions = useMemo(() => {
    const list = nccList.filter(n => {
      const v = (n.loai || "").toLowerCase();
      return v.includes("dệt") || v.includes("det") || n.ma_ncc === "NCC-003" || n.ma_ncc === "NCC-03";
    });
    if (list.length > 0) return list;
    return [
      { id: "NCC-003", ma_ncc: "NCC-003", ten_ncc: "CT TNHH SX TM Dệt May Hải Dương", don_gia: "10.000 đ/kg", loai: "Dệt", cong_no: 183944000 },
    ];
  }, [nccList]);

  const nccNhuomOptions = useMemo(() => {
    const list = nccList.filter(n => {
      const v = (n.loai || "").toLowerCase();
      return v.includes("nhuộm") || v.includes("nhuom") || n.ma_ncc === "NCC-004" || n.ma_ncc === "NCC-014" || n.ma_ncc === "NCC-04" || n.ma_ncc === "NCC-14";
    });
    if (list.length > 0) return list;
    return [
      { id: "NCC-004", ma_ncc: "NCC-004", ten_ncc: "CT TNHH MTV Dệt Nhuộm Thái Thành", don_gia: "22.000 đ/kg", loai: "Nhuộm", cong_no: 0 },
      { id: "NCC-014", ma_ncc: "NCC-014", ten_ncc: "CÔNG TY GIGATEX = Dệt Nhuộm Thái Thành (anh Hùng)", don_gia: "22.000 đ/kg", loai: "Nhuộm", cong_no: 639347450 },
    ];
  }, [nccList]);

  // Chuẩn hóa giá: Khắc phục triệt để số lỗi ảo > 200.000 (như 7474040), đưa về giá thực tế của vải 74.000 đ/kg
  const donGiaKhoHopLe = useMemo(() => {
    if (vt?.donGia && vt.donGia > 0 && vt.donGia < 200000) {
      return vt.donGia;
    }
    return 74000;
  }, [vt?.donGia]);

  // Đọc cấu thành giá 3 khâu từ cache hoặc khởi tạo chuẩn từ NCC thực tế
  const [initialGia3Khau] = useState<ChiTietGia3Khau>(() =>
    getChiTietGia3Khau(maVT, donGiaKhoHopLe, vt?.tenVT, vt?.mauSac)
  );

  const [form, setForm] = useState({
    ngay: new Date().toISOString().split("T")[0],
    soLuong: 0,
    nguoiThucHien: user?.name || user?.id || "Hồ Minh Sang",
    ghiChu: "",
    maLoNhap: `LO-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${maVT.slice(-4)}`,
  });

  // 1. Khâu Sợi (Sammoon / Lucky Avanti)
  const [nccSoi, setNccSoi] = useState(initialGia3Khau.nccSoi || "CT TNHH TM Quốc tế Sammoon");
  const [loaiSoi, setLoaiSoi] = useState(initialGia3Khau.loaiSoi || "Sợi 30s Poly Spandex (Sammoon)");
  const [giaSoi, setGiaSoi] = useState<number>(initialGia3Khau.giaSoi || 42000);
  const [dinhMucSoi, setDinhMucSoi] = useState<number>(initialGia3Khau.dinhMucSoi || 1.0);
  const [haoHutSoi, setHaoHutSoi] = useState<number>(initialGia3Khau.haoHutSoi || 0);
  const [vatSoi, setVatSoi] = useState<number>(initialGia3Khau.vatSoi || 0);

  // 2. Khâu Dệt vải mộc (Dệt May Hải Dương - đơn giá hệ thống là 10.000 đ/kg)
  const [nccDet, setNccDet] = useState(initialGia3Khau.nccDet || "CT TNHH SX TM Dệt May Hải Dương");
  const [kieuDet, setKieuDet] = useState(initialGia3Khau.kieuDet || (vt?.loai || "Cá sấu 4 chiều (Pique)"));
  const [giaDet, setGiaDet] = useState<number>(initialGia3Khau.giaDet || 10000);
  const [haoHutDet, setHaoHutDet] = useState<number>(initialGia3Khau.haoHutDet || 0);
  const [vatDet, setVatDet] = useState<number>(initialGia3Khau.vatDet || 0);

  // 3. Khâu Nhuộm & hoàn tất (Dệt Nhuộm Thái Thành / Gigatex)
  const [nccNhuom, setNccNhuom] = useState(initialGia3Khau.nccNhuom || "CT TNHH MTV Dệt Nhuộm Thái Thành");
  const [kieuNhuom, setKieuNhuom] = useState(initialGia3Khau.kieuNhuom || "Nhuộm cao áp OZ chống nhiễm màu");
  const [giaNhuom, setGiaNhuom] = useState<number>(initialGia3Khau.giaNhuom || 22000);
  const [phuPhiNhuom, setPhuPhiNhuom] = useState<number>(initialGia3Khau.phuPhiNhuom || 0);
  const [haoHutNhuom, setHaoHutNhuom] = useState<number>(initialGia3Khau.haoHutNhuom || 0);
  const [vatNhuom, setVatNhuom] = useState<number>(initialGia3Khau.vatNhuom || 0);

  if (!vt) return null;

  // Tính quy đổi giá thời gian thực (Bao gồm Hao hụt và VAT từng khâu)
  // Công thức: Đơn giá khâu = Giá gốc * (1 + Hao hụt %) * (1 + VAT %)
  const heSoSoi = (1 + (haoHutSoi || 0) / 100) * (1 + (vatSoi || 0) / 100);
  const chiPhiSoiQuyDoi = Math.round((giaSoi || 0) * (dinhMucSoi || 1.0) * heSoSoi);

  const heSoDet = (1 + (haoHutDet || 0) / 100) * (1 + (vatDet || 0) / 100);
  const chiPhiDetQuyDoi = Math.round((giaDet || 0) * heSoDet);

  const heSoNhuom = (1 + (haoHutNhuom || 0) / 100) * (1 + (vatNhuom || 0) / 100);
  const chiPhiNhuomQuyDoi = Math.round(((giaNhuom || 0) + (phuPhiNhuom || 0)) * heSoNhuom);

  const donGiaQuyDoi = chiPhiSoiQuyDoi + chiPhiDetQuyDoi + chiPhiNhuomQuyDoi;
  const thanhTien = Math.round((form.soLuong || 0) * donGiaQuyDoi);

  // Tìm đối tượng NCC chính xác trong danh sách NCC của hệ thống
  const timNCC = (tenHoacMa: string, keyword: string, fallbackMa: string) => {
    if (!tenHoacMa) return nccList.find(n => n.ma_ncc === fallbackMa) || null;
    const lower = tenHoacMa.toLowerCase();
    let found = nccList.find(n => n.ma_ncc === tenHoacMa || n.ten_ncc === tenHoacMa);
    if (found) return found;
    found = nccList.find(n => n.ten_ncc.toLowerCase().includes(lower) || lower.includes(n.ten_ncc.toLowerCase()));
    if (found) return found;
    found = nccList.find(n => n.ten_ncc.toLowerCase().includes(keyword.toLowerCase()));
    if (found) return found;
    return nccList.find(n => n.ma_ncc === fallbackMa) || null;
  };

  const targetNccSoi = timNCC(nccSoi, "Sammoon", "NCC-002") || nccSoiOptions[0];
  const targetNccDet = timNCC(nccDet, "Hải Dương", "NCC-003") || nccDetOptions[0];
  const targetNccNhuom = timNCC(nccNhuom, "Thái Thành", "NCC-004") || nccNhuomOptions[0];

  // Tính số tiền công nợ tự động phát sinh cho từng NCC theo số kg nhập
  const soKg = Number(form.soLuong) || 0;
  const congNoSoi = Math.round(soKg * chiPhiSoiQuyDoi);
  const congNoDet = Math.round(soKg * chiPhiDetQuyDoi);
  const congNoNhuom = Math.round(soKg * chiPhiNhuomQuyDoi);
  const tongCongNoPhatSinh = congNoSoi + congNoDet + congNoNhuom;

  // Tỷ trọng %
  const tongChiPhi = Math.max(1, donGiaQuyDoi);
  const pctSoi = Math.round((chiPhiSoiQuyDoi / tongChiPhi) * 100);
  const pctDet = Math.round((chiPhiDetQuyDoi / tongChiPhi) * 100);
  const pctNhuom = Math.max(0, 100 - pctSoi - pctDet);

  const handleApplyPreset = (preset: PresetVaiMau) => {
    setNccSoi(preset.khauSoi.nccSoi);
    setLoaiSoi(preset.khauSoi.loaiSoi);
    setGiaSoi(preset.khauSoi.giaSoi);
    setDinhMucSoi(preset.khauSoi.dinhMucSoi);
    setHaoHutSoi(preset.khauSoi.haoHutSoi || 0);
    setVatSoi(preset.khauSoi.vatSoi || 0);

    setNccDet(preset.khauDet.nccDet);
    setKieuDet(preset.khauDet.kieuDet);
    setGiaDet(preset.khauDet.giaDet);
    setHaoHutDet(preset.khauDet.haoHutDet || 0);
    setVatDet(preset.khauDet.vatDet || 0);

    setNccNhuom(preset.khauNhuom.nccNhuom);
    setKieuNhuom(preset.khauNhuom.kieuNhuom);
    setGiaNhuom(preset.khauNhuom.giaNhuom);
    setPhuPhiNhuom(preset.khauNhuom.phuPhiNhuom);
    setHaoHutNhuom(preset.khauNhuom.haoHutNhuom || 0);
    setVatNhuom(preset.khauNhuom.vatNhuom || 0);

    toast.success(`Đã nạp công thức giá chuẩn NCC: ${preset.tenPreset} (${formatVND(preset.donGiaMau)}/kg)`);
  };

  const resetChuanHeThong = () => {
    setNccSoi("CT TNHH TM Quốc tế Sammoon");
    setLoaiSoi("Sợi 30s Poly Spandex (Sammoon)");
    setGiaSoi(42000);
    setDinhMucSoi(1.0);
    setHaoHutSoi(0);
    setVatSoi(0);

    setNccDet("CT TNHH SX TM Dệt May Hải Dương");
    setKieuDet(vt.loai || "Cá sấu 4 chiều");
    setGiaDet(10000);
    setHaoHutDet(0);
    setVatDet(0);

    setNccNhuom("CT TNHH MTV Dệt Nhuộm Thái Thành");
    setKieuNhuom("Nhuộm cao áp OZ chống nhiễm");
    setGiaNhuom(22000);
    setPhuPhiNhuom(0);
    setHaoHutNhuom(0);
    setVatNhuom(0);

    toast.success("Đã khôi phục bảng giá chuẩn theo đúng thông tin NCC của anh (74.000 đ/kg)");
  };

  const [loNhuomList, setLoNhuomList] = useState<any[]>([]);
  const [doneNhuomMap, setDoneNhuomMap] = useState<Record<string, { kgTP?: number; soCayTP?: number; giaVonVaiTP?: number }>>({});
  const [selectedLoId, setSelectedLoId] = useState<string>(initialLoId);
  const [selectedNccId, setSelectedNccId] = useState<string>("");
  const [customNccName, setCustomNccName] = useState<string>("");
  const [nccDonGia, setNccDonGia] = useState<number>(() => Number(vt?.donGia) || 0);
  const soLuongInputRef = useRef<HTMLInputElement>(null);
  const autoNoteRef = useRef(false);
  const autoQtyRef = useRef(false);

  useEffect(() => {
    setNccDonGia(Number(vt?.donGia) || 0);
  }, [vt?.maVT, vt?.donGia]);

  useEffect(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("mimin_nhuom_da_xong_ids") : null;
      setDoneNhuomMap(raw ? JSON.parse(raw) : {});
    } catch { /* ignore */ }
    void (async () => {
      try {
        const { supabase: sb } = await import("@/lib/supabase/client");
        if (!sb) return;
        const { data } = await sb
          .from("lenh_det_nhuom")
          .select("*")
          .eq("trang_thai", "Hoan_thanh")
          .order("ngay_tao", { ascending: false })
          .limit(100);
        if (data) setLoNhuomList(data);
      } catch { /* ignore */ }
    })();
  }, []);

  const selectedLoObj = useMemo(
    () => loNhuomList.find((l) => l.id === selectedLoId) || null,
    [loNhuomList, selectedLoId]
  );

  const isVaiTonKhoSource = mode !== "ncc" && selectedLoId === NGUON_VAI_TON_KHO_VALUE;

  const donGiaKhoHienTai = useMemo(() => {
    if (mode === "ncc") {
      return Number(nccDonGia) || 0;
    }
    let cachedMapDonGia = 0;
    try {
      const rawMap = typeof window !== "undefined" ? localStorage.getItem("mimin_kho_vai_don_gia_von_map") : null;
      const map = rawMap ? JSON.parse(rawMap) : {};
      cachedMapDonGia = Number(map?.[maVT]) || 0;
    } catch { /* ignore */ }

    if (isVaiTonKhoSource) {
      return resolveVaiTonKhoUnitPrice({
        vtDonGia: vt?.donGia,
        cachedMapDonGia,
        fallbackQuyDoi: donGiaQuyDoi,
      });
    }
    if (selectedLoObj) {
      const loGia = Number(doneNhuomMap[selectedLoObj.id]?.giaVonVaiTP) || Number(selectedLoObj.gia_von_vai) || 0;
      if (loGia > 0) return Math.round(loGia);
    }
    return resolveVaiTonKhoUnitPrice({
      vtDonGia: vt?.donGia,
      cachedMapDonGia,
      fallbackQuyDoi: donGiaQuyDoi,
    });
  }, [mode, nccDonGia, isVaiTonKhoSource, selectedLoObj, doneNhuomMap, maVT, vt?.donGia, donGiaQuyDoi]);

  const handleSelectLoNhuom = (loId: string) => {
    const prevSourceId = selectedLoId;
    const defaultMaLo = `LO-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${maVT.slice(-4)}`;
    const nextState = resolveVaiNhapSourceChange({
      nextSourceId: loId,
      prevSourceId,
      currentSoLuong: form.soLuong,
      currentGhiChu: form.ghiChu,
      currentMaLoNhap: form.maLoNhap,
      wasAutoNote: autoNoteRef.current,
      wasAutoQty: autoQtyRef.current,
      defaultMaLoNhap: defaultMaLo,
      maVT,
      mauSac: vt?.mauSac,
      loNhuomList,
      doneNhuomMap,
    });
    setSelectedLoId(nextState.selectedLoId);
    autoNoteRef.current = nextState.isAutoNote;
    autoQtyRef.current = nextState.isAutoQty;
    setForm((prev) => ({
      ...prev,
      soLuong: nextState.soLuong,
      maLoNhap: nextState.maLoNhap,
      ghiChu: nextState.ghiChu,
    }));
    if (loId === NGUON_VAI_TON_KHO_VALUE && typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        soLuongInputRef.current?.focus();
        soLuongInputRef.current?.select();
      });
    }
  };

  useEffect(() => {
    if (initialLoId && loNhuomList.length > 0) {
      handleSelectLoNhuom(initialLoId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLoId, loNhuomList.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.soLuong <= 0) {
      toast.error("Số lượng nhập kho phải lớn hơn 0 kg");
      return;
    }
    const pickedNcc = nccList.find((n) => n.id === selectedNccId || n.ma_ncc === selectedNccId);
    const nccLabel = pickedNcc
      ? `${pickedNcc.ma_ncc ? `${pickedNcc.ma_ncc} - ` : ""}${pickedNcc.ten_ncc}`
      : customNccName.trim();
    if (mode === "ncc" && !nccLabel) {
      toast.error("Vui lòng chọn hoặc nhập tên nhà cung cấp");
      return;
    }

    const { nguonNhapFinal, ghiChuClean, thanhTienNhap } = buildVaiNhapSubmissionMeta({
      mode,
      selectedLoId,
      maLoNhap: form.maLoNhap,
      nccLabel,
      ghiChu: form.ghiChu,
      soLuong: form.soLuong,
      donGia: donGiaKhoHienTai,
      tonKhoHienTai: vt?.tonKho || 0,
    });

    if (!getInventoryByMaVT(maVT)) {
      await syncInventoryWithSupabase();
    }
    const latestVt = getInventoryByMaVT(maVT) || vt;
    const prevTonKho = Number(latestVt.tonKho) || 0;
    const prevDonGia = Number(latestVt.donGia) || 0;
    if (selectedReturnKg > 0 && prevTonKho + form.soLuong - selectedReturnKg < -0.01) {
      toast.error(
        `Không thể trả lại ${selectedReturnKg} kg vì tồn sau nhập (${(prevTonKho + form.soLuong).toLocaleString("vi-VN")} kg) nhỏ hơn số cần trả.`
      );
      return;
    }

    const r = nhapKho(maVT, form.soLuong, user, ghiChuClean, {
      ngay: form.ngay,
      donGia: donGiaKhoHienTai,
      nguonNhap: nguonNhapFinal,
      nguoiThucHien: form.nguoiThucHien,
      fallbackItem: latestVt,
      skipRemoteSync: true,
    });

    if (r.ok) {
      const netTonKho =
        selectedReturnKg > 0
          ? Math.max(0, Math.round((prevTonKho + form.soLuong - selectedReturnKg) * 100) / 100)
          : r.tonKhoSau ?? prevTonKho + form.soLuong;
      if (selectedReturnKg > 0) {
        updateVaiInfo(maVT, { tonKho: netTonKho }, { skipRemoteSync: true });
      }
      const updated = getInventoryByMaVT(maVT) || {
        ...latestVt,
        tonKho: netTonKho,
        donGia: donGiaKhoHienTai,
      };
      if (updated) {
        try {
          await upsertInventoryItem({ ...updated, tonKho: netTonKho });
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error || "Không xác định");
          console.warn("Chưa đồng bộ Supabase:", error);
          updateVaiInfo(maVT, { tonKho: prevTonKho, donGia: prevDonGia }, { skipRemoteSync: true });
          toast.error(`Chưa lưu được tồn kho lên Supabase: ${msg}`);
          return;
        }
      }

      const savedTx = await themGiaoDich({
        ngay: form.ngay,
        loai: "NHAP",
        loaiKho: "vai",
        maVT: vt.maVT,
        tenVT: vt.tenVT,
        soLuong: form.soLuong,
        donVi: "kg",
        donGia: donGiaKhoHienTai,
        thanhTien: thanhTienNhap,
        nguonNhap: nguonNhapFinal,
        nguoiThucHien: form.nguoiThucHien,
        ghiChu: ghiChuClean,
      });

      if (!savedTx) {
        // Hoàn tác tồn kho nếu giao dịch lịch sử bị Supabase từ chối để tránh lệch giữa bảng kho và sổ giao dịch
        updateVaiInfo(maVT, { tonKho: prevTonKho, donGia: prevDonGia }, { skipRemoteSync: true });
        const reverted = getInventoryByMaVT(maVT);
        if (reverted) {
          await upsertInventoryItem(reverted).catch((err) =>
            console.warn("Hoàn tác tồn kho trên Supabase thất bại:", err)
          );
        }
        return;
      }

      if (selectedReturnEntries.length > 0) {
        const settledLoId =
          selectedLoId && selectedLoId !== NGUON_VAI_TON_KHO_VALUE
            ? selectedLoId
            : form.maLoNhap.trim();
        for (const preEntry of selectedReturnEntries) {
          const isLegacyTarget = !preEntry.entryId || preEntry.entryId.startsWith("LEGACY-");
          const savedReturnTx = await themGiaoDich({
            ngay: form.ngay,
            loai: "XUAT",
            loaiKho: "vai",
            maVT: vt.maVT,
            tenVT: vt.tenVT,
            soLuong: preEntry.conLaiKg,
            donVi: "kg",
            donGia: donGiaKhoHienTai,
            thanhTien: Math.round(preEntry.conLaiKg * donGiaKhoHienTai),
            nguonNhap: PRE_IMPORT_RETURN_SOURCE,
            nguoiThucHien: form.nguoiThucHien,
            ghiChu: formatPreImportReturnNote({
              targetEntryId: isLegacyTarget ? undefined : preEntry.entryId,
              returnedToLoId: settledLoId || preEntry.loId,
              note: `Cấn trừ khi nhập kho${settledLoId ? ` lô ${settledLoId}` : ""}`,
            }),
          });
          if (!savedReturnTx) {
            toast.error(`Lỗi ghi nhận trả lại phiếu ${preEntry.entryId} — vui lòng kiểm tra tab Lịch sử Nhập trước.`);
            break;
          }
        }
        onClearLegacyNhapTruoc?.(maVT, selectedReturnKg);
      }

      const netAddedKg = Math.round((form.soLuong - selectedReturnKg) * 100) / 100;
      toast.success(
        selectedReturnKg > 0
          ? `✅ Đã nhập +${form.soLuong.toLocaleString()} kg & cấn trừ trả lại -${selectedReturnKg.toLocaleString("vi-VN")} kg nhập trước (Thực tăng: ${netAddedKg >= 0 ? "+" : ""}${netAddedKg.toLocaleString("vi-VN")} kg)`
          : `✅ Đã nhập ${form.soLuong.toLocaleString()} kg vải "${vt.tenVT}" vào kho thành phẩm!`
      );
      onSuccess();
      onClose();
    } else {
      toast.error(r.message);
    }
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-auto animate-slide-up max-h-[92vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* HEADER MODAL */}
          <div className="flex items-start justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-sky-600 flex items-center justify-center text-white shadow-md shadow-teal-500/20">
                <Layers className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300">
                    Kho Vải Thành Phẩm
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-500">{vt.maVT}</span>
                  {inventory && inventory.length > 0 && (
                    <select
                      value={maVT}
                      onChange={(e) => {
                        const nextMa = e.target.value;
                        setMaVT(nextMa);
                        if (isVaiTonKhoSource && autoNoteRef.current) {
                          const nextVt = inventory.find((v) => v.maVT === nextMa);
                          const colorSuffix = nextVt?.mauSac ? ` (${nextVt.mauSac})` : "";
                          setForm((prev) => ({
                            ...prev,
                            ghiChu: `Nhập vải tồn kho vào kho vải thành phẩm (${nextMa}${colorSuffix})`,
                          }));
                        }
                      }}
                      className="text-xs font-bold py-0.5 px-2 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 text-teal-900 dark:text-teal-200 focus:outline-none focus:ring-1 focus:ring-teal-500 max-w-[200px]"
                      title="Chọn loại vải cần nhập"
                    >
                      {inventory.map((item) => (
                        <option key={item.maVT} value={item.maVT}>
                          {item.maVT} - {item.tenVT} ({item.mauSac})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">
                  {mode === "ncc" ? "Nhập nhà cung cấp" : "Nhập kho vải thành phẩm"}: {vt.tenVT} - {vt.mauSac}
                </h3>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 transition"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* CUỘN NỘI DUNG */}
          <div className="overflow-y-auto pr-1 flex-1 py-4 space-y-4">
            {/* THẺ TỔNG QUAN VẬT TƯ */}
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span><span className="text-slate-500">Mã vật tư:</span> <b className="font-mono text-slate-800 dark:text-white">{vt.maVT}</b></span>
                <span><span className="text-slate-500">Loại vải:</span> <b>{vt.loai || "Vải dệt"}</b></span>
                <span><span className="text-slate-500">Màu sắc:</span> <b>{vt.mauSac || "—"}</b></span>
                <span><span className="text-slate-500">Tồn kho hiện tại:</span> <b className="text-teal-600 dark:text-teal-400 font-bold">{vt.tonKho.toLocaleString()} kg</b></span>
                <span><span className="text-slate-500">Giá vốn / kg:</span> <b className="text-indigo-600 dark:text-indigo-400 font-bold font-mono">{formatVND(donGiaKhoHienTai)}</b></span>
              </div>
            </div>

            <form id="form-nhap-vai-3-khau" onSubmit={handleSubmit} className="space-y-4">
              {/* KHỐI 1: THÔNG TIN LÔ NHẬP & SỐ LƯỢNG */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Ngày nhập kho *
                  </label>
                  <input
                    type="date"
                    required
                    className="input w-full text-sm"
                    value={form.ngay}
                    onChange={(e) => setForm({ ...form, ngay: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Số lượng nhập (kg) *
                  </label>
                  <input
                    ref={soLuongInputRef}
                    type="number"
                    required
                    min={0.1}
                    step="any"
                    placeholder={isVaiTonKhoSource ? "Nhập số kg mong muốn..." : "VD: 500"}
                    className={`input w-full text-sm font-bold text-teal-700 dark:text-teal-400 bg-teal-50/50 dark:bg-teal-950/30 ${
                      isVaiTonKhoSource
                        ? "border-emerald-500 ring-2 ring-emerald-500/20"
                        : "border-teal-300 dark:border-teal-700"
                    }`}
                    value={form.soLuong || ""}
                    onChange={(e) => {
                      autoQtyRef.current = false;
                      setForm({ ...form, soLuong: Number(e.target.value) });
                    }}
                  />
                  {isVaiTonKhoSource && (
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Nhập tự do số kg vải tồn kho cần cộng vào kho thành phẩm.
                    </p>
                  )}
                </div>
                {mode === "ncc" ? (
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Nhà cung cấp *
                    </label>
                    <select
                      className="input w-full text-xs font-bold"
                      value={selectedNccId}
                      onChange={(e) => setSelectedNccId(e.target.value)}
                    >
                      <option value="">— Chọn nhà cung cấp (hoặc nhập tay) —</option>
                      {nccList.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.ma_ncc ? `${n.ma_ncc} — ` : ""}{n.ten_ncc}
                        </option>
                      ))}
                    </select>
                    {!selectedNccId && (
                      <input
                        type="text"
                        className="input w-full text-xs mt-1.5"
                        value={customNccName}
                        onChange={(e) => setCustomNccName(e.target.value)}
                        placeholder="Hoặc nhập tên / mã nhà cung cấp..."
                      />
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Chọn từ Lô vải nhuộm
                    </label>
                    <select
                      className="input w-full text-xs font-mono font-bold"
                      value={selectedLoId}
                      onChange={(e) => handleSelectLoNhuom(e.target.value)}
                    >
                      <option value="">— Chọn lô vải nhuộm (hoặc nhập tay) —</option>
                      <option value={NGUON_VAI_TON_KHO_VALUE}>📦 Vải tồn kho — Nhập số lượng mong muốn</option>
                      {loNhuomList.map((lo) => {
                        const d = doneNhuomMap[lo.id];
                        const kgTP = Number(d?.kgTP) || Number(lo.so_kg_vai_tp) || 0;
                        const soCay = Number(d?.soCayTP) || Number(lo.so_cay_moc) || 0;
                        const giaVon = Math.round(Number(d?.giaVonVaiTP) || Number(lo.gia_von_vai) || 0);
                        const isMatch = String(lo.mau_nhuom || "").trim().toLowerCase() === String(vt?.mauSac || "").trim().toLowerCase();
                        return (
                          <option key={lo.id} value={lo.id}>
                            {isMatch ? "★ " : ""}{lo.id} · {lo.mau_nhuom || "—"} · {kgTP}kg ({soCay} cây){giaVon > 0 ? ` · ${giaVon.toLocaleString("vi-VN")}đ/kg` : ""}
                          </option>
                        );
                      })}
                    </select>
                    {selectedLoId === "" && (
                      <input
                        type="text"
                        className="input w-full text-xs font-mono mt-1.5"
                        value={form.maLoNhap}
                        onChange={(e) => setForm({ ...form, maLoNhap: e.target.value })}
                        placeholder="Hoặc nhập mã lô thủ công..."
                      />
                    )}
                    {isVaiTonKhoSource && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <span>Nguồn: Vải tồn kho</span>
                        <span>·</span>
                        <span>Nhập trực tiếp vào kho TP</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Giá vốn & Thành tiền dự kiến */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-600">{mode === "ncc" ? "Đơn giá nhập NCC (đ/kg):" : "Đơn giá vốn hiện tại:"}</span>
                  {mode === "ncc" ? (
                    <input
                      type="number"
                      min={0}
                      value={nccDonGia || ""}
                      onChange={(e) => setNccDonGia(Number(e.target.value) || 0)}
                      className="input w-32 text-xs font-mono font-bold text-indigo-700 bg-white py-1"
                    />
                  ) : (
                    <b className="font-mono text-sm font-black text-indigo-700">{formatVND(donGiaKhoHienTai)}/kg</b>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <span className="text-slate-600">Tồn sau nhập dự kiến:</span>{" "}
                    <b className="font-mono text-sm font-black text-teal-700">
                      {(Math.round(((Number(vt?.tonKho) || 0) + (Number(form.soLuong) || 0)) * 100) / 100).toLocaleString("vi-VN")} kg
                    </b>
                  </div>
                  <div>
                    <span className="text-slate-600">Thành tiền dự kiến:</span>{" "}
                    <b className="font-mono text-sm font-black text-emerald-700">
                      {formatVND(Math.round((form.soLuong || 0) * donGiaKhoHienTai))}
                    </b>
                  </div>
                </div>
              </div>
              {/* KHỐI 4: THÔNG TIN NGƯỜI THỰC HIỆN & GHI CHÚ */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Người thực hiện
                    </label>
                    <input
                      className="input w-full text-xs"
                      value={form.nguoiThucHien}
                      onChange={(e) => setForm({ ...form, nguoiThucHien: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Ghi chú phiếu nhập kho
                    </label>
                    <input
                      type="text"
                      className="input w-full text-xs"
                      value={form.ghiChu}
                      onChange={(e) => {
                        autoNoteRef.current = false;
                        setForm({ ...form, ghiChu: e.target.value });
                      }}
                      placeholder="VD: Nhập lô sợi dệt nhuộm đạt tiêu chuẩn sản xuất..."
                    />
                  </div>
                </div>
              </div>

              {/* KHỐI ĐỐI SOÁT TRẢ LẠI PHIẾU NHẬP TRƯỚC (NẾU MÃ VẢI NÀY ĐANG CÓ NHẬP TRƯỚC) */}
              {openPreImportsForVai.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                        Phát hiện {openPreImportsForVai.length} phiếu đang Nhập trước cho {maVT} — Trả lại cùng lô nhập này?
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const allChecked = openPreImportsForVai.every((e) => checkedReturnEntryIds[e.entryId]);
                        if (allChecked) {
                          setCheckedReturnEntryIds({});
                        } else {
                          const next: Record<string, boolean> = {};
                          for (const e of openPreImportsForVai) next[e.entryId] = true;
                          setCheckedReturnEntryIds(next);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {openPreImportsForVai.every((e) => checkedReturnEntryIds[e.entryId])
                        ? "Bỏ chọn tất cả"
                        : "Chọn trả tất cả"}
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {openPreImportsForVai.map((entry) => {
                      const checked = Boolean(checkedReturnEntryIds[entry.entryId]);
                      return (
                        <label
                          key={entry.entryId}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition ${
                            checked
                              ? "bg-white dark:bg-slate-900 border-amber-500 shadow-xs"
                              : "bg-white/60 dark:bg-slate-900/40 border-amber-200/80 dark:border-amber-900/60 hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setCheckedReturnEntryIds((prev) => ({
                                  ...prev,
                                  [entry.entryId]: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 accent-amber-600 rounded"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">
                                  {entry.entryId}
                                </span>
                                <span className="text-[11px] text-slate-500">{entry.ngay}</span>
                                {entry.lenhRef && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono text-[10px] font-bold">
                                    Lệnh: {entry.lenhRef}
                                  </span>
                                )}
                                {entry.loId && (
                                  <span className="font-mono text-[10px] text-slate-500">
                                    (Lô: {entry.loId})
                                  </span>
                                )}
                              </div>
                              {entry.ghiChu && (
                                <div className="text-[11px] text-slate-500 truncate">{entry.ghiChu}</div>
                              )}
                            </div>
                          </div>
                          <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                            -{entry.conLaiKg.toLocaleString("vi-VN")} kg
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {selectedReturnKg > 0 && (
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">
                        Nhập mới: <b className="text-emerald-600">+{form.soLuong} kg</b> · Cấn trừ trả lại:{" "}
                        <b className="text-amber-600">-{selectedReturnKg} kg</b>
                      </span>
                      <span className="font-extrabold text-teal-700 dark:text-teal-400">
                        Thực tăng tồn kho:{" "}
                        {Math.round((form.soLuong - selectedReturnKg) * 100) / 100 >= 0 ? "+" : ""}
                        {(Math.round((form.soLuong - selectedReturnKg) * 100) / 100).toLocaleString("vi-VN")} kg
                      </span>
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* FOOTER ACTIONS */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition cursor-pointer"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="form-nhap-vai-3-khau"
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:from-emerald-700 hover:to-sky-700 text-white font-bold text-sm shadow-lg shadow-teal-500/25 transition flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Xác nhận nhập kho ({formatVND(donGiaKhoHienTai)}/kg)
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

// ============ MODAL TẠO MÃ VẢI MỚI (POPUP THÊM VẢI TRỰC TIẾP TRÊN MÀN HÌNH CHÍNH) ============
function ModalTaoMaVai({
  isOpen,
  onClose,
  nextVaiNumber,
  addNewVai,
  upsertInventoryItem,
  setVaiImages,
  refresh,
}: {
  isOpen: boolean;
  onClose: () => void;
  nextVaiNumber: number;
  addNewVai: (vai: KhoVaiWithImage) => boolean;
  upsertInventoryItem: (item: KhoVaiWithImage) => Promise<any>;
  setVaiImages: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  refresh: () => void;
}) {
  const [tenVT, setTenVT] = useState(LOAI_VAI_OPTIONS[0]);
  const [mauSac, setMauSac] = useState("");
  const [maMau, setMaMau] = useState("");
  const [maMauPtn, setMaMauPtn] = useState("");
  const [donGia, setDonGia] = useState<number>(74000);
  const [thuongHieu, setThuongHieu] = useState<"polomimin" | "manpj">("polomimin");
  const [ghiChu, setGhiChu] = useState("");
  const [previewImg, setPreviewImg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const maVTDukien = `VAI-${String(nextVaiNumber).padStart(2, "0")}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenVT.trim()) {
      toast.error("Vui lòng chọn hoặc nhập tên loại vải");
      return;
    }
    if (!mauSac.trim()) {
      toast.error("Vui lòng nhập tên màu sắc");
      return;
    }

    setIsSubmitting(true);
    const newVai: KhoVaiWithImage = {
      maVT: maVTDukien,
      tenVT: tenVT.trim(),
      mauSac: mauSac.trim(),
      maMau: maMau.trim(),
      maMauPtn: maMauPtn.trim(),
      donGia: donGia || 74000,
      tonToiThieu: 0,
      loai: "Vải",
      dvt: "kg",
      tonKho: 0,
      ghiChu: ghiChu.trim(),
      imageUrl: previewImg || "",
      thuongHieu,
    };

    try {
      await upsertInventoryItem(newVai);
    } catch (error) {
      const message = getErrorMessage(error);
      toast.error(`Chưa thể đồng bộ mã ${maVTDukien} lên Supabase: ${message}. Vui lòng thử lại.`);
      setIsSubmitting(false);
      return;
    }

    const ok = addNewVai(newVai);
    if (!ok) {
      toast.error(`Mã ${maVTDukien} đã tồn tại trong kho!`);
      setIsSubmitting(false);
      return;
    }

    if (previewImg) {
      setVaiImages((prev) => ({ ...prev, [maVTDukien]: previewImg }));
    }

    toast.success(`🎉 Đã tạo thành công mã vải ${maVTDukien} (${tenVT} - ${mauSac})`);
    refresh();
    setIsSubmitting(false);
    onClose();
  };

  const processFabricImageFile = async (file?: File) => {
    if (!file) return;
    try {
      toast.loading("Đang tải ảnh mẫu vải...");
      const publicUrl = await uploadProductFile(file);
      toast.dismiss();
      if (publicUrl) {
        setPreviewImg(publicUrl);
        toast.success("Tải ảnh thành công");
      }
    } catch (err) {
      toast.dismiss();
      toast.error(err instanceof Error ? err.message : "Không tải được ảnh");
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    await processFabricImageFile(file);
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-auto animate-slide-up"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Thêm Mã Vải Mới Vào Kho
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Mã hệ thống tự cấp: <span className="text-blue-600 dark:text-blue-400 font-bold">{maVTDukien}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 pt-4">
            {/* Ảnh đại diện mẫu vải */}
            <DropImageZone
              onFiles={(files) => void processFabricImageFile(files[0])}
              dropLabel="Thả ảnh vải"
            >
              <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700/80">
                <div
                  className="w-16 h-16 rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden shrink-0 cursor-pointer relative group flex items-center justify-center shadow-inner"
                  style={{ backgroundColor: previewImg ? "transparent" : (mauSac ? getColorHex(mauSac) : "#e2e8f0") }}
                  onClick={() => imgInputRef.current?.click()}
                  title="Bấm để chọn ảnh từ máy"
                >
                  {previewImg ? (
                    <img src={previewImg} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] font-bold text-slate-500 text-center px-1">
                      + Tải ảnh
                    </span>
                  )}
                </div>
                <input
                  type="file"
                  ref={imgInputRef}
                  className="hidden"
                  accept="image/*"
                  onChange={handleUploadImage}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Hình ảnh đại diện vải
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Kéo thả hoặc bấm ô bên cạnh để tải ảnh chụp thớ vải thực tế (hoặc hệ thống tự tạo swatch màu theo tên màu).
                  </p>
                </div>
              </div>
            </DropImageZone>

            {/* Phân loại thương hiệu */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Phân loại thương hiệu *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setThuongHieu("polomimin")}
                  className={`py-2 px-3 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${thuongHieu === "polomimin"
                      ? "bg-teal-50 border-teal-500 text-teal-700 dark:bg-teal-950 dark:text-teal-300 shadow-xs"
                      : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50"
                    }`}
                >
                  👕 Vải Polomimin
                </button>
                <button
                  type="button"
                  onClick={() => setThuongHieu("manpj")}
                  className={`py-2 px-3 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${thuongHieu === "manpj"
                      ? "bg-indigo-50 border-indigo-500 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 shadow-xs"
                      : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50"
                    }`}
                >
                  👔 Vải ManPJ
                </button>
              </div>
            </div>

            {/* Loại vải & Tên màu */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tên loại vải *
                </label>
                <select
                  value={tenVT}
                  onChange={(e) => setTenVT(e.target.value)}
                  className="w-full text-xs font-medium p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  {LOAI_VAI_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Màu sắc & Mã màu *
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Xanh lá 15, Đen 01, Nâu 11..."
                  value={mauSac}
                  onChange={(e) => setMauSac(e.target.value)}
                  className="w-full text-xs font-medium p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Mã Màu & Mã Màu (Ptn) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Mã Màu
                </label>
                <input
                  type="text"
                  placeholder="VD: 029, 036, M-01..."
                  value={maMau}
                  onChange={(e) => setMaMau(e.target.value)}
                  className="w-full text-xs font-mono font-medium p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Mã Màu (Ptn)
                </label>
                <input
                  type="text"
                  placeholder="VD: 19-4024 TCX..."
                  value={maMauPtn}
                  onChange={(e) => setMaMauPtn(e.target.value)}
                  className="w-full text-xs font-mono font-medium p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Đơn giá & Ghi chú */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Đơn giá cơ sở (/kg)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={donGia}
                  onChange={(e) => setDonGia(Number(e.target.value))}
                  placeholder="74000"
                  className="w-full text-xs font-bold p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Đơn giá chuẩn hệ thống: 74.000 đ/kg
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Ghi chú
                </label>
                <input
                  type="text"
                  placeholder="VD: Dùng cho dòng áo Polo cao cấp..."
                  value={ghiChu}
                  onChange={(e) => setGhiChu(e.target.value)}
                  className="w-full text-xs font-medium p-2.5 border rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs shadow-md shadow-blue-500/25 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{isSubmitting ? "Đang lưu..." : "Tạo & Lưu Mã Vải"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}

function Stat({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: any; color: string }) {
  const colors: Record<string, string> = {
    blue: "from-blue-500/10 to-cyan-500/10 text-blue-600",
    emerald: "from-emerald-500/10 to-green-500/10 text-emerald-600",
    rose: "from-rose-500/10 to-red-500/10 text-rose-600",
    violet: "from-violet-500/10 to-purple-500/10 text-violet-600",
  };
  return (
    <div className={`card p-3 bg-gradient-to-br ${colors[color]}`}>
      <div className="flex items-center gap-1.5 opacity-80 text-xs">{icon}<span>{label}</span></div>
      <div className="text-xl font-bold mt-1">{value}</div>
    </div>
  );
}

function LoVaiDoiNhapKhoTab({
  inventory,
  nhapTruocMap = {},
  onOpenNhapTruoc,
  onOpenTraLai,
  onNhapKho,
  onApplyGiaVon,
}: {
  inventory: KhoVai[];
  nhapTruocMap?: Record<string, NhapTruocVaiInfo>;
  onOpenNhapTruoc?: (vai: KhoVai, loId?: string, defaultKg?: number) => void;
  onOpenTraLai?: (vai: KhoVai, loId?: string, defaultKg?: number) => void;
  onNhapKho: (maVT: string, loId?: string) => void;
  onApplyGiaVon?: (maVT: string, donGia: number) => void;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"hoanthanh" | "dangnhuom" | "all">("hoanthanh");
  const [doneMap, setDoneMap] = useState<Record<string, { giaVonVaiTP?: number; giaVonMoc?: number; hhNhuomPt?: number; kgTP?: number; soCayTP?: number }>>({});
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState<string>("");
  const [appliedMap, setAppliedMap] = useState<Record<string, { sku: string; donGia: number; prevDonGia?: number; at: string }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("mimin_applied_gia_von_ids");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const load = async () => {
    setLoading(true);
    try {
      try {
        const raw = localStorage.getItem("mimin_nhuom_da_xong_ids");
        setDoneMap(raw ? JSON.parse(raw) : {});
      } catch { /* ignore */ }
      const { supabase: sb } = await import("@/lib/supabase/client");
      if (!sb) {
        setRows([]);
        return;
      }
      const { data } = await sb
        .from("lenh_det_nhuom")
        .select("*")
        .in("trang_thai", ["Da_det", "Dang_nhuom", "Hoan_thanh"])
        .order("ngay_tao", { ascending: false })
        .limit(100);
      setRows(data || []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const hoanThanh = rows.filter((r) => r.trang_thai === "Hoan_thanh");
  const dangNhuom = rows.filter((r) => r.trang_thai === "Dang_nhuom");
  const visible =
    filter === "hoanthanh" ? hoanThanh : filter === "dangnhuom" ? dangNhuom : rows;

  const findMatchingVai = (mauNhuom?: string | null) => {
    const clean = String(mauNhuom || "").trim().toLowerCase();
    if (!clean) return null;
    const aliasSkuMap: Record<string, string> = {
      "đò đô - bm45": "VAI-34",
      "đỏ đô - bm45": "VAI-34",
      "đen 01": "VAI-14",
      "xanh đen 02": "VAI-15",
    };
    const aliasSku = aliasSkuMap[clean];
    if (aliasSku) {
      const hitAlias = inventory.find((v) => v.maVT === aliasSku);
      if (hitAlias) return hitAlias;
    }
    return inventory.find((v) => {
      const ms = String(v.mauSac || "").trim().toLowerCase();
      const tv = String(v.tenVT || "").trim().toLowerCase();
      return (ms && (ms === clean || ms.includes(clean) || clean.includes(ms))) ||
        (tv && (tv === clean || tv.includes(clean)));
    });
  };

  const handleApplyGiaVon = async (r: any, matched: KhoVai, giaVonTP: number) => {
    const rounded = Math.round(giaVonTP);
    if (rounded <= 0) {
      toast.error("Lô vải này chưa có giá vốn hợp lệ để áp dụng.");
      return;
    }
    setApplyingId(r.id);
    try {
      const { supabase: sb } = await import("@/lib/supabase/client");
      if (sb) {
        const { error } = await sb
          .from("kho")
          .update({ don_gia: rounded })
          .eq("sku", matched.maVT);
        if (error) {
          toast.error(`Lỗi cập nhật giá vốn kho vải: ${error.message}`);
          return;
        }
      }
      if (onApplyGiaVon) onApplyGiaVon(matched.maVT, rounded);
      const prevDonGia = appliedMap[r.id]?.prevDonGia ?? Number(matched.donGia || 0);
      const next = {
        ...appliedMap,
        [r.id]: { sku: matched.maVT, donGia: rounded, prevDonGia, at: new Date().toISOString() },
      };
      setAppliedMap(next);
      try {
        localStorage.setItem("mimin_applied_gia_von_ids", JSON.stringify(next));
      } catch { /* ignore */ }
      toast.success(`Đã áp dụng giá vốn ${rounded.toLocaleString("vi-VN")}đ/kg vào mã vải ${matched.maVT} (${matched.mauSac || matched.tenVT})`);
    } finally {
      setApplyingId(null);
    }
  };

  const handleRestoreGiaVon = async (r: any, matched: KhoVai) => {
    const info = appliedMap[r.id];
    const fallbackSeed = KHO_VAI.find((x) => x.maVT === matched.maVT)?.donGia ?? 0;
    const restorePrice = info?.prevDonGia !== undefined ? Number(info.prevDonGia) : Number(fallbackSeed);
    setApplyingId(r.id);
    try {
      const { supabase: sb } = await import("@/lib/supabase/client");
      if (sb) {
        const { error } = await sb
          .from("kho")
          .update({ don_gia: restorePrice })
          .eq("sku", matched.maVT);
        if (error) {
          toast.error(`Lỗi khôi phục giá vốn kho vải: ${error.message}`);
          return;
        }
      }
      if (onApplyGiaVon) onApplyGiaVon(matched.maVT, restorePrice);
      const next = { ...appliedMap };
      delete next[r.id];
      setAppliedMap(next);
      try {
        localStorage.setItem("mimin_applied_gia_von_ids", JSON.stringify(next));
      } catch { /* ignore */ }
      toast.success(`Đã khôi phục giá vốn mã ${matched.maVT} về ${restorePrice.toLocaleString("vi-VN")}đ/kg`);
    } finally {
      setApplyingId(null);
    }
  };

  const handleSaveEditedGiaVon = async (r: any, matched: KhoVai) => {
    const parsed = Math.round(Number(String(editingPriceVal).replace(/[^\d]/g, "")));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error("Vui lòng nhập đơn giá hợp lệ (> 0)");
      return;
    }
    await handleApplyGiaVon(r, matched, parsed);
    setEditingPriceId(null);
    setEditingPriceVal("");
  };

  return (
    <div className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <ArrowDownToLine className="w-4 h-4 text-teal-600" />
            Lô vải nhuộm ({hoanThanh.length} lô hoàn thành)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi các lô vải từ khâu nhuộm đã hoàn thành và giá vốn của 1 kg vải thành phẩm
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setFilter("hoanthanh")}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${filter === "hoanthanh"
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
              }`}
          >
            ✅ Đã nhuộm xong ({hoanThanh.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("dangnhuom")}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${filter === "dangnhuom"
                ? "bg-rose-600 text-white border-rose-600"
                : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
              }`}
          >
            🎨 Đang nhuộm ({dangNhuom.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${filter === "all"
                ? "bg-slate-800 text-white border-slate-800"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
          >
            Tất cả ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Tải lại
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-8 text-center text-xs text-slate-400">Đang tải danh sách lô vải từ khâu nhuộm...</p>
      ) : visible.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-400">
          {filter === "hoanthanh"
            ? "Chưa có lô vải nhuộm nào hoàn thành."
            : "Không có lô vải nào phù hợp bộ lọc."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-3 text-left">Mã lệnh</th>
                <th className="py-2.5 px-3 text-left">Mã lot sợi / Loại sợi</th>
                <th className="py-2.5 px-3 text-left">Màu nhuộm</th>
                <th className="py-2.5 px-3 text-left">Xưởng nhuộm</th>
                <th className="py-2.5 px-3 text-right">Giá vốn / kg</th>
                <th className="py-2.5 px-3 text-right">Kg mộc</th>
                <th className="py-2.5 px-3 text-right">Kg vải TP</th>
                <th className="py-2.5 px-3 text-right">Số cây</th>
                <th className="py-2.5 px-3 text-center">Trạng thái</th>
                <th className="py-2.5 px-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.map((r) => {
                const isDone = r.trang_thai === "Hoan_thanh";
                const d = doneMap[r.id];
                const giaVonTP = Number(d?.giaVonVaiTP) || Number(r.gia_von_vai) || 0;
                const hhNhuom = d?.hhNhuomPt != null ? Number(d.hhNhuomPt) : null;
                const matched = findMatchingVai(r.mau_nhuom);
                const preInfo = matched ? nhapTruocMap[matched.maVT] : undefined;
                const applied = appliedMap[r.id];
                return (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px] font-bold text-violet-700">{r.ma_lo_soi || "—"}</div>
                      <div className="text-[11px] text-slate-500">{r.ten_soi || "—"}</div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full border shrink-0"
                          style={{ backgroundColor: getColorHex(r.mau_nhuom || "") }}
                        />
                        {r.mau_nhuom || "—"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {r.ten_ncc_nhuom || r.xuong_nhuom || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {giaVonTP > 0 ? (
                        <div>
                          <div className="font-mono font-black text-indigo-700">
                            {Math.round(giaVonTP).toLocaleString("vi-VN")}đ/kg
                          </div>
                          {hhNhuom !== null && (
                            <div className="text-[10px] text-slate-400">HH nhuộm: {hhNhuom.toFixed(1)}%</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {(Number(r.so_kg_det_thuc_te) || 0).toLocaleString("vi-VN")} kg
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                      {r.so_kg_vai_tp != null ? `${Number(r.so_kg_vai_tp).toLocaleString("vi-VN")} kg` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap">
                      {r.so_cay_moc ? `${r.so_cay_moc} cây` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isDone ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                          ✅ Đã nhuộm xong
                        </span>
                      ) : r.trang_thai === "Dang_nhuom" ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                          🎨 Đang nhuộm
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                          ⏳ Chờ nhuộm
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isDone && matched ? (
                        <div className="inline-flex items-center gap-1.5">
                          {giaVonTP > 0 && (
                            editingPriceId === r.id ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={1000}
                                  step={500}
                                  value={editingPriceVal}
                                  onChange={(e) => setEditingPriceVal(e.target.value)}
                                  className="w-24 rounded-lg border border-amber-400 bg-white px-2 py-1 text-[11px] font-mono font-bold text-slate-900 focus:outline-none"
                                  placeholder="Giá đ/kg"
                                />
                                <button
                                  type="button"
                                  disabled={applyingId === r.id}
                                  onClick={() => void handleSaveEditedGiaVon(r, matched)}
                                  className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPriceId(null);
                                    setEditingPriceVal("");
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                                >
                                  Huỷ
                                </button>
                              </div>
                            ) : applied && applied.sku === matched.maVT ? (
                              <>
                                <span
                                  className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 font-bold text-[11px]"
                                  title={`Đã áp dụng ${applied.donGia.toLocaleString("vi-VN")}đ/kg vào ${matched.maVT}`}
                                >
                                  ✅ Đã áp dụng ({applied.donGia.toLocaleString("vi-VN")}đ)
                                </span>
                                <button
                                  type="button"
                                  disabled={applyingId === r.id}
                                  onClick={() => {
                                    setEditingPriceId(r.id);
                                    setEditingPriceVal(String(applied.donGia || Math.round(giaVonTP)));
                                  }}
                                  className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Sửa lại giá đã áp dụng cho lô này"
                                >
                                  <Edit3 className="w-3 h-3" /> Sửa
                                </button>
                                <button
                                  type="button"
                                  disabled={applyingId === r.id}
                                  onClick={() => void handleRestoreGiaVon(r, matched)}
                                  className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Khôi phục lại lô đã áp dụng giá về giá cũ"
                                >
                                  <RotateCcw className="w-3 h-3" /> Khôi phục
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={applyingId === r.id}
                                onClick={() => void handleApplyGiaVon(r, matched, giaVonTP)}
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                              >
                                {applyingId === r.id ? "Đang áp dụng..." : `💰 Áp dụng giá vốn (${matched.maVT})`}
                              </button>
                            )
                          )}
                          {preInfo && preInfo.kg > 0 && onOpenTraLai && (
                            <button
                              type="button"
                              onClick={() => onOpenTraLai(matched, r.id, preInfo.kg)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              title={`Trả lại ${preInfo.kg}kg đã nhập trước`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              Trả lại ({preInfo.kg}kg)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onNhapKho(matched.maVT, r.id)}
                            className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                            title={`Nhập kho vải từ lô ${r.id}`}
                          >
                            <ArrowDownToLine className="w-3 h-3" />
                            Nhập kho
                          </button>
                        </div>
                      ) : !isDone && matched ? (
                        <div className="inline-flex items-center gap-1.5">
                          {preInfo && preInfo.kg > 0 && onOpenTraLai ? (
                            <button
                              type="button"
                              onClick={() => onOpenTraLai(matched, r.id, preInfo.kg)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              title={`Trả lại ${preInfo.kg}kg đã nhập trước`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              Trả lại ({preInfo.kg}kg)
                            </button>
                          ) : onOpenNhapTruoc ? (
                            <button
                              type="button"
                              onClick={() => onOpenNhapTruoc(matched, r.id, Number(r.so_kg_det_thuc_te || 0))}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              title={`Nhập trước số lượng từ lô ${r.id} khi nhuộm chưa về`}
                            >
                              <ArrowDownToLine className="w-3 h-3" />
                              Nhập trước
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </div>
                      ) : isDone && !matched ? (
                        <span className="text-[11px] text-amber-600 font-semibold">Chưa khớp mã vải</span>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DanhMucVaiEditModal({
  vai,
  imageSrc,
  colorCode,
  onUploadImage,
  onSave,
  onClose,
}: {
  vai: KhoVai;
  imageSrc?: string;
  colorCode: { maMau?: string; maMauPTN?: string };
  onUploadImage: () => void;
  onSave: (payload: {
    tenVT: string;
    mauSac: string;
    maMau: string;
    maMauPTN: string;
    donGia: number;
    ghiChu: string;
    thuongHieu: ThuongHieuVai;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const autoMaMau = (vai.mauSac || "").match(/\b\d{2,4}[A-Z]?\b/i)?.[0] || "";
  const [tenVT, setTenVT] = useState(vai.tenVT || "");
  const [mauSac, setMauSac] = useState(vai.mauSac || "");
  const [maMau, setMaMau] = useState(colorCode.maMau !== undefined ? colorCode.maMau : autoMaMau);
  const [maMauPTN, setMaMauPTN] = useState(colorCode.maMauPTN ?? "");
  const [donGia, setDonGia] = useState(String(vai.donGia ?? 0));
  const [ghiChu, setGhiChu] = useState(vai.ghiChu || "");
  const [thuongHieu, setThuongHieu] = useState<ThuongHieuVai>(detectThuongHieuVai(vai));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenVT.trim()) {
      toast.error("Vui lòng nhập Tên vải");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        tenVT: tenVT.trim(),
        mauSac: mauSac.trim(),
        maMau: maMau.trim(),
        maMauPTN: maMauPTN.trim(),
        donGia: Math.max(0, Number(donGia) || 0),
        ghiChu: ghiChu.trim(),
        thuongHieu,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open
      onClose={onClose}
      title={`Sửa mã vải ${vai.maVT}`}
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 text-xs">
        <div className="flex items-center gap-4">
          {imageSrc ? (
            <img
              src={imageSrc}
              alt={tenVT}
              className="w-20 h-20 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
            />
          ) : (
            <div
              className="w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
              style={{ backgroundColor: getColorHex(mauSac) }}
            />
          )}
          <div className="space-y-2 flex-1">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Mã vải</div>
              <div className="font-mono text-sm font-black text-teal-700 dark:text-teal-400">{vai.maVT}</div>
            </div>
            <button
              type="button"
              onClick={onUploadImage}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
            >
              📷 {imageSrc ? "Đổi ảnh vải" : "Tải ảnh vải"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="block sm:col-span-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Tên vải *</span>
            <input
              type="text"
              value={tenVT}
              onChange={(e) => setTenVT(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold focus:border-teal-500 focus:outline-none"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Màu</span>
            <div className="mt-1 flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full border border-slate-300 shrink-0"
                style={{ backgroundColor: getColorHex(mauSac) }}
              />
              <input
                type="text"
                value={mauSac}
                onChange={(e) => setMauSac(e.target.value)}
                placeholder="VD: CA CAO 063"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </label>

          <label className="block">
            <span className="font-bold text-slate-700 dark:text-slate-200">Mã màu</span>
            <input
              type="text"
              value={maMau}
              onChange={(e) => setMaMau(e.target.value)}
              placeholder="VD: 063"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono font-bold focus:border-teal-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-bold text-slate-700 dark:text-slate-200">Mã màu (PTN)</span>
            <input
              type="text"
              value={maMauPTN}
              onChange={(e) => setMaMauPTN(e.target.value)}
              placeholder="VD: PTN-063"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono font-bold text-violet-700 dark:text-violet-300 focus:border-violet-500 focus:outline-none"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Đơn giá chốt vốn (đ/kg)</span>
            <input
              type="number"
              min="0"
              value={donGia}
              onChange={(e) => setDonGia(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold text-emerald-700 dark:text-emerald-400 focus:border-teal-500 focus:outline-none"
            />
            <span className="mt-1 block text-[11px] text-slate-400">
              Chốt đơn giá vốn sau khi tính hao hụt từ các đợt lệnh Sợi - Dệt - Nhuộm. Tồn kho hiện tại được giữ nguyên.
            </span>
          </label>

          <label className="block sm:col-span-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Ghi chú</span>
            <input
              type="text"
              value={ghiChu}
              onChange={(e) => setGhiChu(e.target.value)}
              placeholder="VD: Vải chính Polomimin..."
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Phân loại</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setThuongHieu("polomimin")}
                className={`py-2 rounded-xl font-bold text-xs border transition cursor-pointer ${thuongHieu === "polomimin"
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"
                  }`}
              >
                👕 Polomimin
              </button>
              <button
                type="button"
                onClick={() => setThuongHieu("manpj")}
                className={`py-2 rounded-xl font-bold text-xs border transition cursor-pointer ${thuongHieu === "manpj"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                  }`}
              >
                👔 ManPJ
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-teal-600 text-white font-bold text-xs hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Đang lưu..." : "✓ Lưu thay đổi"}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
