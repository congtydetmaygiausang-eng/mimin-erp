"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { Scissors, Eye, EyeOff, Trash2, CheckSquare, Square, X, PackageCheck, Loader2, ShoppingBag, FileText } from "lucide-react";
import { toast } from "sonner";
import { LenhCatModal } from "@/components/LenhCatModal";
import { GiaCongModal } from "@/components/modals/GiaCongModal";
import { TyLeSizeModal } from "@/components/modals/TyLeSizeModal";
import { DatVatTuNhanhModal } from "../ke-hoach-san-xuat/components/DatVatTuNhanhModal";
import { LenhCatBaoGiaPdfModal } from "./components/LenhCatBaoGiaPdfModal";
import { useLenhCat, generateLenhCatId, TRANG_THAI_LC_LABELS, type LenhCat, type TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import { useDieuPhoiKHSX } from "@/lib/data/dieu-phoi-khsx-store";
import { buildBoOrderTargetFromLenhCats, type LenhCatBoOrderTarget } from "@/lib/phieu-dat-bo-helpers";
import { useDanhMucSP } from "@/lib/data/danh-muc-sp-store";
import { checkSupabase, supabaseFetchAllRawWithStatus, supabaseUpsertRaw } from "@/lib/supabase/sync-helper";
import {
  buildKhoThanhPhamDbRowsFromPlan,
  buildSanPhamDbPayloadFromPlan,
  scanHiddenOrdersForProductSync,
  type HiddenSyncScanResult,
} from "@/lib/hidden-lenh-cat-sync";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { useSession } from "@/components/session-provider";
import { isOrderAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import { ConfirmDialog, EmptyState, LenhCatTableView } from "@/components/ui";
import { shouldConfirmForwardToToCat } from "@/lib/to-cat-visibility";
import { syncCuttingStageFromSizes } from "@/lib/to-cat-logic";
import { canRevertForwardToLenhCat, describeRevertForwardAction, executeRevertForwardOrder, hasPendingFabricDeduction, hoanTonKhoVatTuTheoLenhCat, reconcileLenhCatStockOnTransition } from "@/lib/lenh-cat-stock-sync";
import { isCuttingStage } from "@/lib/production-stage-order";
import { shouldShowLenhCatInTab } from "@/lib/lenh-cat-complete";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import { PremiumHeader } from "./components/Header";
import { LenhCatCard } from "./components/LCard";
import { MauCDModal, MauCPModal } from "./components/MauModals";
import { type FilterLenhCatTab } from "./data";
import { FilterBar, MauSection, type LenhCatLoaiSPOption, type LenhCatMonthOption } from "./components/FilterBar";
import { useNhanSu, resolveTenNhanSu } from "@/lib/data/nhan-su-store";
import { buildDefaultGiaCongForModal, cloneGiaCongStages, cloneMauCongDoanItem } from "@/lib/mau-cong-doan-defaults";
import { KHO_VAT_TU, type KhoVai } from "@/lib/data/real-data";
import { getAllInventory, subscribeInventoryChanges, syncInventoryWithSupabase } from "@/lib/inventory-engine";
import {
  loadKhoPhuLieuLightweight,
  readCachedAccessoryInventory,
  subscribeAccessoryChanges,
} from "@/lib/kho-phu-lieu-sync";
import type { KhoAccessoryItem } from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { evaluateLenhCatMaterialShortage, type LenhCatMaterialShortageSummary } from "@/lib/lenh-cat-material-alert";
import {
  formatMonthKeyLabel,
  formatMonthRangeLabel,
  getLocalTodayIsoDate,
  isOrderMissingDiagram,
  isOrderUrgentOrOverdue,
  matchesLenhCatLoaiSPFilter,
  resolveConsistentLenhCatStatus,
  resolveLenhCatBrand,
  resolveLenhCatMonthKey,
  resolveCanonicalLoaiSP,
  summarizeFilteredLenhCatProduction,
  type LenhCatBrandFilter,
  type LenhCatQuickFilterKey,
} from "@/lib/lenh-cat-list-helpers";

export default function LenhCatPage() {
  // suaLenhCat + user được dùng ở onSaveTyLe/onSaveGiaCong bên dưới nhưng trước
  // đây không hề được lấy ra -> lưu tỷ lệ size hoặc giao việc là lỗi "suaLenhCat
  // is not defined" ngay tại chỗ.
  const router = useRouter();
  const { dsLenhCat, themLenhCat, xoaLenhCat, xoaNhieuLenhCat, anNhieuLenhCat, suaLenhCat, capNhatTrangThai, themMauCongDoan, themMauChiPhi, dsMauCongDoan, dsMauChiPhi, xoaMauCongDoan, xoaMauChiPhi, loading } = useLenhCat();
  const { dsSanPham: dsDanhMucSP, refresh: refreshDanhMucSP } = useDanhMucSP();
  const { list: dsNcc } = useNhaCungCap();
  const { orders: dsPhieuDat } = usePhieuDatNcc();
  const { getDieuPhoi, capNhatDieuPhoi } = useDieuPhoiKHSX();
  const { user } = useSession();
  const { list: dsNhanSu } = useNhanSu();
  const [boOrderModalTarget, setBoOrderModalTarget] = useState<LenhCatBoOrderTarget | null>(null);
  const [showBatchQuotationModal, setShowBatchQuotationModal] = useState(false);

  const [showTaoMauCD, setShowTaoMauCD] = useState(false);
  const [showTaoMauCP, setShowTaoMauCP] = useState(false);
  const [customStepName, setCustomStepName] = useState("");
  const [customCostName, setCustomCostName] = useState("");
  const [newMauCD, setNewMauCD] = useState<{ id: string; ten: string; giaCong: any[] }>(() => ({
    id: "",
    ten: "",
    giaCong: buildDefaultGiaCongForModal("BoTru"),
  }));
  const [newMauCP, setNewMauCP] = useState<{ id: string; ten: string; chiPhi: Record<string, number> }>({
    id: "",
    ten: "",
    chiPhi: { "Bao bì": 0, "Tem nhãn": 0, "Khấu hao": 0 },
  });

  const [showModal, setShowModal] = useState(false);
  const deletingIdsRef = useRef<Set<string>>(new Set());
  const [editId, setEditId] = useState<string | null>(null);
  const [draftData, setDraftData] = useState<any>(null);
  const [modalTyLeMau, setModalTyLeMau] = useState<{ lcId: string; mauIdx: number } | null>(null);
  const [modalGiaCong, setModalGiaCong] = useState<{ lcId: string; type: "ao" | "quan" } | null>(null);
  const [filterTrangThai, setFilterTrangThai] = useState<FilterLenhCatTab>("ALL");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [pendingForwardAction, setPendingForwardAction] = useState<{ lc: LenhCat; targetStatus: TrangThaiLenhCat } | null>(null);
  const [confirmForwardLoading, setConfirmForwardLoading] = useState(false);
  const [pendingRevertAction, setPendingRevertAction] = useState<{ lc: LenhCat; targetStatus: "DaTao" | "Nhap" } | null>(null);
  const [confirmRevertLoading, setConfirmRevertLoading] = useState(false);
  const [pendingCompleteOrder, setPendingCompleteOrder] = useState<LenhCat | null>(null);
  const [confirmCompleteLoading, setConfirmCompleteLoading] = useState(false);
  const [pendingReopenOrder, setPendingReopenOrder] = useState<LenhCat | null>(null);
  const [confirmReopenLoading, setConfirmReopenLoading] = useState(false);
  // Mặc định luôn là Dạng Danh Sách theo yêu cầu của anh Cường
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [expandedMauCD, setExpandedMauCD] = useState<string | null>(null);
  const [expandedMauCP, setExpandedMauCP] = useState<string | null>(null);
  const [showDanhSachMau, setShowDanhSachMau] = useState(false);

  // Bộ lọc tìm kiếm & phân loại chuẩn ERP cho Lệnh Cắt
  const [searchTerm, setSearchTerm] = useState("");
  const handledQueryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const idParam = new URLSearchParams(window.location.search).get("id")?.trim();
    if (!idParam || handledQueryIdRef.current === idParam) return;
    setSearchTerm(idParam);
    const matched = dsLenhCat.find((lc) => lc.id.toUpperCase() === idParam.toUpperCase());
    if (matched) {
      handledQueryIdRef.current = idParam;
      setEditId(matched.id);
      setShowModal(true);
    }
  }, [dsLenhCat]);
  const [selectedThuongHieu, setSelectedThuongHieu] = useState<LenhCatBrandFilter>("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [selectedLoaiSP, setSelectedLoaiSP] = useState("ALL");
  const [selectedGiaCong, setSelectedGiaCong] = useState("ALL");
  const [sortBy, setSortBy] = useState<"id_desc" | "id_asc" | "deadline_asc" | "deadline_desc" | "sl_desc" | "sl_asc">("id_desc");
  const [quickChipFilter, setQuickChipFilter] = useState<LenhCatQuickFilterKey>("ALL");
  const [hiddenSyncScan, setHiddenSyncScan] = useState<HiddenSyncScanResult | null>(null);
  const [hiddenSyncModalOpen, setHiddenSyncModalOpen] = useState(false);
  const [hiddenSyncScanning, setHiddenSyncScanning] = useState(false);
  const [hiddenSyncExecuting, setHiddenSyncExecuting] = useState(false);
  const [khoVaiAlertList, setKhoVaiAlertList] = useState<KhoVai[]>(() =>
    typeof window !== "undefined" ? getAllInventory() : []
  );
  const [khoPhuLieuAlertList, setKhoPhuLieuAlertList] = useState<KhoAccessoryItem[]>(() =>
    typeof window !== "undefined" ? readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[]) : []
  );

  useEffect(() => {
    let active = true;
    const applyFabric = () => {
      if (active) setKhoVaiAlertList(getAllInventory());
    };
    const refreshAccessory = () => {
      void loadKhoPhuLieuLightweight(KHO_VAT_TU as KhoAccessoryItem[])
        .then((res) => {
          if (active && res.items.length > 0) setKhoPhuLieuAlertList(res.items);
        })
        .catch(() => {});
    };

    applyFabric();
    void syncInventoryWithSupabase().then(applyFabric).catch(() => {});
    refreshAccessory();

    const unsubFabric = subscribeInventoryChanges(applyFabric);
    const unsubAccessory = subscribeAccessoryChanges(refreshAccessory);
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", refreshAccessory);
    }
    return () => {
      active = false;
      unsubFabric();
      unsubAccessory();
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", refreshAccessory);
      }
    };
  }, []);

  useEffect(() => {
    const editIdToOpen = localStorage.getItem("mimin_edit_lenh_cat_id");
    if (editIdToOpen) {
      localStorage.removeItem("mimin_edit_lenh_cat_id");
      setEditId(editIdToOpen);
      setShowModal(true);
      return;
    }
    if (localStorage.getItem("mimin_open_lenh_cat") === "1") {
      localStorage.removeItem("mimin_open_lenh_cat");

      const draftStr = localStorage.getItem("mimin_draft_lenh_cat");
      if (draftStr) {
        try {
          setDraftData(JSON.parse(draftStr));
        } catch (e) {
          console.error("Lỗi parse draft data:", e);
        }
        localStorage.removeItem("mimin_draft_lenh_cat");
      }

      setEditId(null);
      setShowModal(true);
    }
  }, []);

  const scopedLenhCat = useMemo(
    () => (shouldFilterByAssignedUser(user) ? dsLenhCat.filter((l) => isOrderAssignedToUser(l, user)) : dsLenhCat),
    [dsLenhCat, user]
  );
  const activeLenhCat = useMemo(() => scopedLenhCat.filter((l) => !l.daAn), [scopedLenhCat]);
  const hiddenLenhCat = useMemo(() => scopedLenhCat.filter((l) => Boolean(l.daAn)), [scopedLenhCat]);

  // KPIs (chỉ tính trên các lệnh cắt đang hiển thị, không tính lệnh đã ẩn)
  const stats = {
    tongLC: activeLenhCat.length,
    nhap: activeLenhCat.filter((l) => l.trangThai === "Nhap").length,
    daTao: activeLenhCat.filter((l) => l.trangThai === "DaTao").length,
    dangCat: activeLenhCat.filter((l) => l.trangThai === "DangCat").length,
    hoanThanh: activeLenhCat.filter((l) => l.trangThai === "HoanThanh").length,
    chuyenTiep: activeLenhCat.filter((l) => l.trangThai === "ChuyenTiep").length,
    tongSL: activeLenhCat.reduce((s, l) => s + (Number(l.tongSL) || 0), 0),
    tongGiaVon: activeLenhCat.reduce((s, l) => s + ((l.bangCOGS as any)?.tongGiaVon ?? (l.bangCOGS as any)?.giaVonBinhQuan ?? 0) * (Number(l.tongSL) || 0), 0),
    giaVonTBSP: (() => {
      const valid = activeLenhCat.filter((l) => (Number(l.tongSL) || 0) > 0 && l.bangCOGS);
      if (valid.length === 0) return 0;
      return valid.reduce((s, l) => s + (Number(l.tongSL) || 0) * ((l.bangCOGS as any)?.giaVon1SP ?? (l.bangCOGS as any)?.giaVonBinhQuan ?? 0), 0) /
        valid.reduce((s, l) => s + (Number(l.tongSL) || 0), 0);
    })(),
  };

  const filterCounts: Record<string, number> = {
    Nhap: stats.nhap, DaTao: stats.daTao, DangCat: stats.dangCat,
    HoanThanh: stats.hoanThanh, ChuyenTiep: stats.chuyenTiep,
    DA_AN: hiddenLenhCat.length,
  };
  const activeRunningCount = useMemo(
    () => activeLenhCat.filter((l) => shouldShowLenhCatInTab(l, "ALL")).length,
    [activeLenhCat]
  );

  const sourceList = filterTrangThai === "DA_AN" ? hiddenLenhCat : activeLenhCat;

  const tabScopedList = useMemo(
    () => sourceList.filter((l) => shouldShowLenhCatInTab(l, filterTrangThai)),
    [sourceList, filterTrangThai]
  );

  // Thống kê số lượng lệnh theo Thương hiệu trong tab trạng thái hiện tại
  const brandCounts = useMemo(() => {
    let manpj = 0;
    let polomimin = 0;
    for (const lc of tabScopedList) {
      if (resolveLenhCatBrand(lc) === "ManPJ") manpj += 1;
      else polomimin += 1;
    }
    return { ALL: tabScopedList.length, ManPJ: manpj, Polomimin: polomimin };
  }, [tabScopedList]);

  // Danh sách các tháng (tính từ ngày nhập/bắt đầu lệnh cắt đến hết cuối tháng) theo tab + thương hiệu đang chọn
  const monthOptions = useMemo<LenhCatMonthOption[]>(() => {
    const map = new Map<string, number>();
    for (const lc of tabScopedList) {
      if (selectedThuongHieu !== "ALL" && resolveLenhCatBrand(lc) !== selectedThuongHieu) continue;
      const key = resolveLenhCatMonthKey(lc);
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, count]) => ({
        key,
        label: formatMonthKeyLabel(key),
        count,
      }));
  }, [tabScopedList, selectedThuongHieu]);

  // Thu thập danh sách Loại SP (giữ tương thích) & tùy chọn tách rõ Bộ Tròn / Bộ Trụ (×2) và Áo Trụ / Áo Cổ Tròn / Quần
  const danhSachLoaiSP = useMemo(() => {
    const set = new Set<string>();
    sourceList.forEach(lc => { if (lc.loaiSP) set.add(lc.loaiSP); });
    return Array.from(set);
  }, [sourceList]);

  const loaiSPOptions = useMemo<LenhCatLoaiSPOption[]>(() => {
    const counts = {
      BoCoTron: 0,
      BoTru: 0,
      AoTru: 0,
      AoCoTron: 0,
      Quan: 0,
      PhuKien: 0,
    };
    for (const lc of tabScopedList) {
      if (selectedThuongHieu !== "ALL" && resolveLenhCatBrand(lc) !== selectedThuongHieu) continue;
      if (selectedMonth !== "ALL" && resolveLenhCatMonthKey(lc) !== selectedMonth) continue;
      const k = resolveCanonicalLoaiSP(lc);
      counts[k] += 1;
    }
    const opts: LenhCatLoaiSPOption[] = [
      { value: "BoCoTron", label: "Bộ Cổ Tròn (×2 SP)", count: counts.BoCoTron },
      { value: "BoTru", label: "Bộ Trụ (×2 SP)", count: counts.BoTru },
      { value: "GROUP_BO", label: "Tất cả Hàng Bộ (Tròn + Trụ ×2)", count: counts.BoCoTron + counts.BoTru },
      { value: "AoTru", label: "Áo Trụ (tính riêng)", count: counts.AoTru },
      { value: "AoCoTron", label: "Áo Cổ Tròn (tính riêng)", count: counts.AoCoTron },
      { value: "GROUP_AO_LE", label: "Tất cả Áo lẻ (Trụ + Tròn)", count: counts.AoTru + counts.AoCoTron },
    ];
    if (counts.Quan > 0 || selectedLoaiSP === "Quan") {
      opts.push({ value: "Quan", label: "Quần lẻ (tính riêng)", count: counts.Quan });
    }
    if (counts.PhuKien > 0 || selectedLoaiSP === "PhuKien") {
      opts.push({ value: "PhuKien", label: "Phụ Kiện", count: counts.PhuKien });
    }
    return opts;
  }, [tabScopedList, selectedThuongHieu, selectedMonth, selectedLoaiSP]);

  // Thu thập danh sách Người phụ trách / Gia công
  const danhSachGiaCong = useMemo(() => {
    const set = new Set<string>();
    sourceList.forEach(lc => {
      const ptSX = (lc as any).phuTrachSX?.trim();
      if (ptSX) set.add(resolveTenNhanSu(ptSX, dsNhanSu));
      const ptCat = (lc as any).phuTrachCat?.trim();
      if (ptCat) set.add(resolveTenNhanSu(ptCat, dsNhanSu));
      (lc.phanCong || []).forEach((pc: any) => {
        if (pc?.nguoiTen && pc.nguoiTen.trim()) {
          set.add(resolveTenNhanSu(pc.nguoiTen.trim(), dsNhanSu));
        }
      });
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi"));
  }, [sourceList, dsNhanSu]);

  const baseFilteredLC = useMemo(() => {
    let result = tabScopedList.filter((l) => {
      // 1. Filter Thương hiệu (ManPJ / Polomimin)
      if (selectedThuongHieu !== "ALL" && resolveLenhCatBrand(l) !== selectedThuongHieu) return false;

      // 2. Filter Tháng (tính từ ngày nhập/bắt đầu lệnh cắt đến cuối tháng)
      if (selectedMonth !== "ALL" && resolveLenhCatMonthKey(l) !== selectedMonth) return false;

      // 3. Filter Từ khóa (Mã LC, Mã SP, Tên SP, Tên gia công, Tên màu)
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchId = (l.id || "").toLowerCase().includes(q);
        const matchMaSP = (l.maSP || "").toLowerCase().includes(q);
        const matchTenSP = (l.tenSP || "").toLowerCase().includes(q);
        const ptSX = (l as any).phuTrachSX || "";
        const ptCat = (l as any).phuTrachCat || "";
        const resolvedSX = resolveTenNhanSu(ptSX, dsNhanSu);
        const resolvedCat = resolveTenNhanSu(ptCat, dsNhanSu);
        const pcStr = (
          (l.phanCong || []).map((p: any) => `${p?.nguoiTen || ""} ${resolveTenNhanSu(p?.nguoiTen, dsNhanSu)}`).join(" ") +
          ` ${ptSX} ${resolvedSX} ${ptCat} ${resolvedCat}`
        ).toLowerCase();
        const matchGiaCong = pcStr.includes(q);
        const matchMau = (l.dsMau || []).some(m => (m.ten || "").toLowerCase().includes(q) || (m.maSKU || "").toLowerCase().includes(q));
        if (!matchId && !matchMaSP && !matchTenSP && !matchGiaCong && !matchMau) return false;
      }

      // 4. Filter Loại SP (tách riêng Bộ Cổ Tròn / Bộ Trụ / Áo Trụ / Áo Cổ Tròn / Quần)
      if (!matchesLenhCatLoaiSPFilter(l, selectedLoaiSP)) return false;

      // 5. Filter Người phụ trách
      if (selectedGiaCong !== "ALL") {
        const ptSX = ((l as any).phuTrachSX || "").trim();
        const ptCat = ((l as any).phuTrachCat || "").trim();
        const resolvedSX = resolveTenNhanSu(ptSX, dsNhanSu);
        const resolvedCat = resolveTenNhanSu(ptCat, dsNhanSu);
        const pcNames = (l.phanCong || []).map((p: any) => (p?.nguoiTen || "").trim());
        const resolvedPCNames = pcNames.map((n: string) => resolveTenNhanSu(n, dsNhanSu));

        const candidates = [ptSX, ptCat, resolvedSX, resolvedCat, ...pcNames, ...resolvedPCNames].filter(Boolean);
        const match = candidates.some(c => c === selectedGiaCong || c.toLowerCase() === selectedGiaCong.toLowerCase());
        if (!match) return false;
      }

      return true;
    });

    // 6. Sắp xếp
    result = [...result].sort((a, b) => {
      if (sortBy === "id_desc") return b.id.localeCompare(a.id, undefined, { numeric: true });
      if (sortBy === "id_asc") return a.id.localeCompare(b.id, undefined, { numeric: true });
      if (sortBy === "deadline_asc") {
        const timeA = a.hanHoanThanh ? new Date(a.hanHoanThanh).getTime() : Infinity;
        const timeB = b.hanHoanThanh ? new Date(b.hanHoanThanh).getTime() : Infinity;
        return timeA - timeB;
      }
      if (sortBy === "deadline_desc") {
        const timeA = a.hanHoanThanh ? new Date(a.hanHoanThanh).getTime() : 0;
        const timeB = b.hanHoanThanh ? new Date(b.hanHoanThanh).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === "sl_desc") return (b.tongSL || 0) - (a.tongSL || 0);
      if (sortBy === "sl_asc") return (a.tongSL || 0) - (b.tongSL || 0);
      return 0;
    });

    return result;
  }, [tabScopedList, selectedThuongHieu, selectedMonth, searchTerm, selectedLoaiSP, selectedGiaCong, sortBy, dsNhanSu]);

  const materialShortagesById = useMemo<Record<string, LenhCatMaterialShortageSummary>>(() => {
    const map: Record<string, LenhCatMaterialShortageSummary> = {};
    for (const lc of baseFilteredLC) {
      map[lc.id] = evaluateLenhCatMaterialShortage(lc, {
        khoVaiList: khoVaiAlertList,
        khoPhuLieuList: khoPhuLieuAlertList,
      });
    }
    return map;
  }, [baseFilteredLC, khoVaiAlertList, khoPhuLieuAlertList]);

  const todayLocalIso = getLocalTodayIsoDate();

  const quickChipCounts = useMemo(() => {
    let thieuVatTu = 0;
    let gapQuaHan = 0;
    let chuaSoDo = 0;
    for (const lc of baseFilteredLC) {
      if (materialShortagesById[lc.id]?.hasShortage) thieuVatTu += 1;
      if (isOrderUrgentOrOverdue(lc, todayLocalIso)) gapQuaHan += 1;
      if (isOrderMissingDiagram(lc)) chuaSoDo += 1;
    }
    return { thieuVatTu, gapQuaHan, chuaSoDo };
  }, [baseFilteredLC, materialShortagesById, todayLocalIso]);

  const filteredLC = useMemo(() => {
    if (quickChipFilter === "THIEU_VAT_TU") {
      return baseFilteredLC.filter((lc) => Boolean(materialShortagesById[lc.id]?.hasShortage));
    }
    if (quickChipFilter === "GAP_QUA_HAN") {
      return baseFilteredLC.filter((lc) => isOrderUrgentOrOverdue(lc, todayLocalIso));
    }
    if (quickChipFilter === "CHUA_SO_DO") {
      return baseFilteredLC.filter((lc) => isOrderMissingDiagram(lc));
    }
    return baseFilteredLC;
  }, [baseFilteredLC, quickChipFilter, materialShortagesById, todayLocalIso]);

  const filteredProductionSummary = useMemo(
    () => summarizeFilteredLenhCatProduction(filteredLC),
    [filteredLC]
  );

  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterTrangThai]);

  const visibleSelectedIds = useMemo(
    () => filteredLC.filter((l) => selectedIds.has(l.id)).map((l) => l.id),
    [filteredLC, selectedIds]
  );
  const selectedIdSet = useMemo(() => new Set(visibleSelectedIds), [visibleSelectedIds]);
  const selectedOrdersForQuotation = useMemo(
    () => filteredLC.filter((l) => selectedIdSet.has(l.id)),
    [filteredLC, selectedIdSet]
  );
  const allVisibleSelected = filteredLC.length > 0 && visibleSelectedIds.length === filteredLC.length;

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedThuongHieu !== "ALL" ||
    selectedMonth !== "ALL" ||
    selectedLoaiSP !== "ALL" ||
    selectedGiaCong !== "ALL" ||
    sortBy !== "id_desc";

  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedThuongHieu("ALL");
    setSelectedMonth("ALL");
    setSelectedLoaiSP("ALL");
    setSelectedGiaCong("ALL");
    setSortBy("id_desc");
  };

  // Handlers
  const handleEdit = (lc: (typeof dsLenhCat)[number]) => {
    // Trước đây lệnh đã "ChuyenTiep" (đã cắt/đã chuyển khâu) bị đẩy sang trang xem
    // chi tiết chỉ-đọc (/lenh-cat/[id]) thay vì mở form sửa — nên "chỉnh sửa rồi lưu"
    // không bao giờ tới được chỗ có nút Lưu. Giờ luôn mở form sửa như lệnh còn nháp;
    // nút Lưu trong form (đã bỏ khóa cứng ở handleSave) sẽ lưu lại bình thường.
    setDraftData(null);
    setEditId(lc.id);
    setShowModal(true);
  };
  // Tạm dùng lại LenhCatModal: wizard /lenh-cat/tao-moi chưa chạy được
  // (thiếu framer-motion + @/components/ui/button), đã chuyển vào _tao-moi.
  const handleCreate = () => {
    setDraftData(null);
    setEditId(null);
    setShowModal(true);
  };
  const handleDelete = async (id: string) => {
    if (deletingIdsRef.current.has(id)) return;
    const target = dsLenhCat.find((item) => item.id === id);
    const label = target ? `${id} (${target.maSP} - ${target.tenSP})` : id;
    if (confirm(`Xoá ${label}? Hành động này không thể hoàn tác.`)) {
      deletingIdsRef.current.add(id);
      try {
        await xoaLenhCat(id, user!);
        setSelectedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        toast.success(`Đã xoá ${id}`);
      } catch {
        // xoaLenhCat đã rollback & hiển thị toast lỗi Supabase
      } finally {
        deletingIdsRef.current.delete(id);
      }
    }
  };
  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const handleToggleSelectAll = (checked: boolean) => {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(filteredLC.map((l) => l.id)));
  };
  const handleToggleHideOne = async (lc: (typeof dsLenhCat)[number]) => {
    const nextAn = !lc.daAn;
    await anNhieuLenhCat([lc.id], nextAn, user!);
    setSelectedIds((prev) => {
      if (!prev.has(lc.id)) return prev;
      const next = new Set(prev);
      next.delete(lc.id);
      return next;
    });
    toast.success(nextAn ? `Đã ẩn lệnh cắt ${lc.id}` : `Đã hiện lại lệnh cắt ${lc.id}`);
  };
  const handleBulkHide = async (an: boolean) => {
    if (visibleSelectedIds.length === 0 || isBulkProcessing) return;
    setIsBulkProcessing(true);
    try {
      await anNhieuLenhCat(visibleSelectedIds, an, user!);
      toast.success(
        an
          ? `Đã ẩn ${visibleSelectedIds.length} lệnh cắt`
          : `Đã hiện lại ${visibleSelectedIds.length} lệnh cắt`
      );
      setSelectedIds(new Set());
    } finally {
      setIsBulkProcessing(false);
    }
  };
  const handleBulkDelete = async () => {
    if (visibleSelectedIds.length === 0 || isBulkProcessing) return;
    if (!confirm(`Xoá vĩnh viễn ${visibleSelectedIds.length} lệnh cắt đã chọn? Hành động này không thể hoàn tác.`)) {
      return;
    }
    setIsBulkProcessing(true);
    try {
      await xoaNhieuLenhCat(visibleSelectedIds, user!);
      toast.success(`Đã xoá ${visibleSelectedIds.length} lệnh cắt`);
      setSelectedIds(new Set());
    } catch {
      // xoaNhieuLenhCat đã rollback & hiển thị toast lỗi Supabase
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleOpenBoOrderForSelected = () => {
    if (visibleSelectedIds.length === 0 || isBulkProcessing) return;
    const selectedOrders = visibleSelectedIds
      .map((id) => filteredLC.find((lc) => lc.id === id))
      .filter((lc): lc is LenhCat => Boolean(lc));
    if (selectedOrders.length === 0) return;

    const target = buildBoOrderTargetFromLenhCats({
      selectedOrders,
      khoVaiList: khoVaiAlertList,
      khoPhuLieuList: khoPhuLieuAlertList,
      nhaCungCapList: dsNcc,
      openPhieuDatList: dsPhieuDat,
    });

    if (target.lines.length === 0) {
      toast.info("Các lệnh đã chọn không có Bo cổ cần đặt (chỉ Quần / Phụ kiện hoặc chưa có dữ liệu màu).");
      return;
    }

    if (target.skippedOrderIds.length > 0) {
      toast.info(
        `Đã bỏ qua ${target.skippedOrderIds.length} lệnh không dùng Bo cổ (${target.skippedOrderIds.join(", ")}).`
      );
    }

    setBoOrderModalTarget(target);
  };

  const handleOpenHiddenSyncPreview = async () => {
    if (hiddenSyncScanning) return;
    setHiddenSyncScanning(true);
    try {
      let existingKhoRows: any[] = [];
      let existingDanhMucRows: any[] = dsDanhMucSP || [];

      if (checkSupabase()) {
        const [khoRes, spRes] = await Promise.all([
          supabaseFetchAllRawWithStatus<any>("kho_thanh_pham", "ma_sp", true).catch(() => ({ rows: [], ok: false })),
          supabaseFetchAllRawWithStatus<any>("san_pham", "ma_sp", true).catch(() => ({ rows: [], ok: false })),
        ]);
        if (khoRes.ok) existingKhoRows = khoRes.rows;
        if (spRes.ok) existingDanhMucRows = spRes.rows;
      }

      if (existingKhoRows.length === 0 && typeof window !== "undefined") {
        try {
          existingKhoRows = JSON.parse(localStorage.getItem("mimin_kho_thanh_pham_v2") || "[]");
        } catch { /* ignore */ }
      }
      if (existingDanhMucRows.length === 0 && typeof window !== "undefined") {
        try {
          existingDanhMucRows = JSON.parse(localStorage.getItem("mimin_danh_muc_v2") || "[]");
        } catch { /* ignore */ }
      }

      const scan = scanHiddenOrdersForProductSync({
        orders: hiddenLenhCat as any,
        existingKhoRows,
        existingDanhMucRows,
        minDistinctColorImages: 4,
      });
      setHiddenSyncScan(scan);
      setHiddenSyncModalOpen(true);
    } catch (err) {
      toast.error(`Không thể kiểm tra danh sách đồng bộ: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHiddenSyncScanning(false);
    }
  };

  const handleConfirmHiddenSync = async () => {
    if (!hiddenSyncScan || hiddenSyncScan.eligible.length === 0 || hiddenSyncExecuting) return;
    setHiddenSyncExecuting(true);
    try {
      const ktpRowsToInsert = hiddenSyncScan.eligible.flatMap((plan) => buildKhoThanhPhamDbRowsFromPlan(plan));
      const spRowsToInsert = hiddenSyncScan.eligible.map((plan) => buildSanPhamDbPayloadFromPlan(plan));

      if (checkSupabase()) {
        await Promise.all(
          ktpRowsToInsert.map((row) => supabaseUpsertRaw("kho_thanh_pham", row))
        );
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          for (const spPayload of spRowsToInsert) {
            const { data: existingRows } = await supabase
              .from("san_pham")
              .select("id")
              .ilike("ma_sp", spPayload.ma_sp)
              .limit(1);
            if (existingRows && existingRows.length > 0) continue;
            const { error } = await supabase.from("san_pham").insert([spPayload]);
            if (error) {
              throw new Error(`san_pham (${spPayload.ma_sp}): ${error.message}`);
            }
          }
        }
      }

      if (typeof window !== "undefined") {
        try {
          const khoKey = "mimin_kho_thanh_pham_v2";
          const currentKho = JSON.parse(localStorage.getItem(khoKey) || "[]");
          const { fromSupabaseRow } = await import("@/app/(main)/kho-thanh-pham/data");
          const appRows = ktpRowsToInsert.map(fromSupabaseRow);
          const addedIds = new Set(appRows.map((r: any) => r.id));
          localStorage.setItem(
            khoKey,
            JSON.stringify([...appRows, ...(Array.isArray(currentKho) ? currentKho.filter((x: any) => !addedIds.has(x.id)) : [])])
          );
        } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent("mimin:kho-thanh-pham-changed"));
        window.dispatchEvent(new CustomEvent("mimin:danh-muc-sp-changed"));
      }
      refreshDanhMucSP();

      toast.success(
        `Đã đồng bộ ${hiddenSyncScan.eligible.length} mã (${ktpRowsToInsert.length} biến thể màu) sang Kho thành phẩm & Danh mục sản phẩm!`
      );
      setHiddenSyncModalOpen(false);
      setHiddenSyncScan(null);
    } catch (err) {
      toast.error(`Lỗi khi đồng bộ sang Kho TP / Danh mục SP: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHiddenSyncExecuting(false);
    }
  };

  // Nhân bản lệnh cắt: giữ nguyên sản phẩm/màu/vải/định mức/công đoạn (giá, người phụ
  // trách) để khỏi gõ lại từ đầu cho đơn hàng lặp lại — nhưng reset về Bản nháp và xoá
  // sạch mọi tiến độ thực tế (số lượng đã làm, trạng thái từng công đoạn, thanh toán,
  // tỉ lệ size đã cắt thật...) vì đây là 1 lệnh cắt MỚI, chưa ai làm gì cả.
  const handleDuplicate = async (lc: LenhCat) => {
    const homNay = new Date().toISOString().slice(0, 10);
    const newId = generateLenhCatId(dsLenhCat);
    const banSao: LenhCat = {
      ...lc,
      id: newId,
      daAn: false,
      trangThai: "Nhap",
      ngayTao: homNay,
      ngayBatDau: homNay,
      tongSLThucTe: undefined,
      tongSLThucTeAo: undefined,
      tongSLThucTeQuan: undefined,
      dsMau: (lc.dsMau || []).map((mau) => ({
        ...mau,
        slThucTe: undefined,
        kgThucTe: undefined,
        haoHut: undefined,
        tyLeSizeChiTiet: undefined,
        aoDuTheoSize: undefined,
        quanDuTheoSize: undefined,
      })),
      phanCong: (lc.phanCong || []).map((pc) => ({
        ...pc,
        soLuong: 0,
        thanhTien: 0,
        daThanhToan: 0,
        conLai: 0,
        trangThaiTT: "chua_tra",
        trangThaiCD: "cho_giao",
        soLuongHoanThanh: undefined,
        soLuongLoi: undefined,
        lyDoLoi: undefined,
        ngayNhanViec: undefined,
        ngayHoanThanh: undefined,
        ngayThanhToan: undefined,
        chiTietMau: undefined,
        catChiTiet: pc.catChiTiet ? {
          nhanLieu: pc.catChiTiet.nhanLieu === "khong_can" ? "khong_can" : "cho_lam",
          traiVai: pc.catChiTiet.traiVai === "khong_can" ? "khong_can" : "cho_lam",
          catHang: pc.catChiTiet.catHang === "khong_can" ? "khong_can" : "cho_lam",
          epNhan: pc.catChiTiet.epNhan === "khong_can" ? "khong_can" : "cho_lam",
          epKeo: pc.catChiTiet.epKeo === "khong_can" ? "khong_can" : "cho_lam",
        } : undefined,
      })),
    };
    try {
      await themLenhCat(banSao, user!);
      toast.success(`Đã nhân bản thành ${newId} (Bản nháp) — giữ nguyên sản phẩm/màu/vải/công đoạn, chưa có tiến độ`);
    } catch (err: any) {
      toast.error("Không nhân bản được: " + (err?.message || err));
    }
  };
  const handleCreateCD = () => {
    setCustomStepName("");
    setNewMauCD({ id: "cd_" + Date.now(), ten: "", giaCong: buildDefaultGiaCongForModal("BoTru") });
    setShowTaoMauCD(true);
  };
  const handleCreateCP = () => {
    setCustomCostName("");
    setNewMauCP({ id: "cp_" + Date.now(), ten: "", chiPhi: { "Bao bì": 0, "Tem nhãn": 0, "Khấu hao": 0 } });
    setShowTaoMauCP(true);
  };

  const handleChangeOrderStatus = async (lc: LenhCat, tt: TrangThaiLenhCat) => {
    if (tt === lc.trangThai) return;
    if (tt === "HoanThanh") {
      setPendingCompleteOrder(lc);
      return;
    }
    if (lc.trangThai === "HoanThanh" && tt === "DangCat") {
      setPendingReopenOrder(lc);
      return;
    }
    if ((lc.trangThai === "ChuyenTiep" || lc.trangThai === "DangCat") && (tt === "DaTao" || tt === "Nhap")) {
      const check = canRevertForwardToLenhCat(lc);
      if (!check.ok) {
        toast.error(check.reason || "Không thể hoàn chuyển tiếp lệnh này.");
        return;
      }
      setPendingRevertAction({ lc, targetStatus: tt });
      return;
    }
    if (shouldConfirmForwardToToCat(tt, lc.trangThai) || (tt === "DangCat" && hasPendingFabricDeduction(lc))) {
      setPendingForwardAction({ lc, targetStatus: tt });
      return;
    }
    await capNhatTrangThai(lc.id, tt, user);
  };

  const handleConfirmRevertOrder = async () => {
    if (!pendingRevertAction || confirmRevertLoading) return;
    const { lc, targetStatus } = pendingRevertAction;
    setConfirmRevertLoading(true);
    try {
      const res = await executeRevertForwardOrder({
        lc,
        targetStatus,
        nguoiThucHien: user?.email || user?.name || "system",
        suaLenhCat,
        user: user!,
      });
      if (!res.ok) {
        toast.error(`Chưa thể hoàn chuyển tiếp ${lc.id}:\n• ${res.error}`, { duration: 9000 });
        return;
      }
      const refundedAll = [...res.daHoanVai, ...res.daHoanPhuLieu];
      if (refundedAll.length > 0) {
        toast.info(`↩️ Đã hoàn kho vật tư cho ${lc.id}:\n• ${refundedAll.join("\n• ")}`, { duration: 7000 });
      }
      toast.success(`↩️ Đã hoàn chuyển tiếp ${lc.id} về trạng thái ${targetStatus === "Nhap" ? "Bản nháp" : "Đã tạo"}`);
      setPendingRevertAction(null);
    } finally {
      setConfirmRevertLoading(false);
    }
  };

  const handleConfirmCompleteOrder = async () => {
    if (!pendingCompleteOrder || confirmCompleteLoading) return;
    const lc = pendingCompleteOrder;
    setConfirmCompleteLoading(true);
    try {
      await capNhatTrangThai(lc.id, "HoanThanh", user);
      toast.success(`🎉 Đã chốt Hoàn thành toàn bộ quy trình cho ${lc.id}`, {
        description: "Lệnh đã được đồng bộ lên Supabase, chuyển vào mục Hoàn thành ở Lệnh cắt và mục Đã hoàn thành tại tất cả các khâu đến Hoàn Thiện Tổng Hợp.",
        duration: 6000,
      });
      setPendingCompleteOrder(null);
    } catch {
      // capNhatTrangThai đã rollback và hiển thị lỗi Supabase
    } finally {
      setConfirmCompleteLoading(false);
    }
  };

  const handleConfirmReopenOrder = async () => {
    if (!pendingReopenOrder || confirmReopenLoading) return;
    const lc = pendingReopenOrder;
    setConfirmReopenLoading(true);
    try {
      await capNhatTrangThai(lc.id, "DangCat", user);
      toast.success(`🔄 Đã mở lại ${lc.id} về trạng thái Đang làm`, {
        description:
          "• Toàn bộ khâu đặt lại Đang làm & SL = 0, ẩn khỏi mục Hoàn thành.\n• Công nợ chưa thanh toán chuyển sang Đang làm.\n• Không cộng lại và không trừ thêm tồn kho Vải/Phụ liệu.",
        duration: 7000,
      });
      setPendingReopenOrder(null);
    } catch {
      // capNhatTrangThai đã rollback và hiển thị lỗi Supabase
    } finally {
      setConfirmReopenLoading(false);
    }
  };

  const handleConfirmForwardToToCat = async () => {
    if (!pendingForwardAction || confirmForwardLoading) return;
    const { lc, targetStatus } = pendingForwardAction;
    setConfirmForwardLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const isDirectStart = targetStatus === "DangCat";
      const hasCatStage = (lc.phanCong || []).some((p) => isCuttingStage(p));
      const basePhanCong = hasCatStage
        ? lc.phanCong
        : [
            {
              id: "cat",
              tenCongDoan: "Cắt",
              loaiNguoi: "noi_bo",
              nguoiMa: lc.phuTrachCat || "XUONG_NHA",
              nguoiTen: "Xưởng nhà",
              donGia: 0,
              soLuong: lc.tongSL,
              thanhTien: 0,
              daThanhToan: 0,
              conLai: 0,
              trangThaiTT: "chua_tra",
              trangThaiCD: isDirectStart ? "dang_lam" : "cho_giao",
              ...(isDirectStart ? { ngayNhanViec: today } : {}),
            } as any,
            ...(lc.phanCong || []),
          ];

      const nextPhanCong = (basePhanCong || []).map((pc) => {
        if (!isCuttingStage(pc)) return pc;
        if (isDirectStart) {
          const nextSt =
            !pc.trangThaiCD || pc.trangThaiCD === "cho_giao" || pc.trangThaiCD === "chua_bat_dau"
              ? "dang_lam"
              : pc.trangThaiCD;
          return {
            ...pc,
            trangThaiCD: nextSt,
            ngayNhanViec: pc.ngayNhanViec || today,
          };
        }
        return {
          ...pc,
          trangThaiCD: pc.trangThaiCD && pc.trangThaiCD !== "chua_bat_dau" ? pc.trangThaiCD : "cho_giao",
        };
      });

      const stockResult = await reconcileLenhCatStockOnTransition({
        lc,
        nguoiThucHien: user?.email || user?.name || "system",
      });

      if (!stockResult.ok) {
        toast.error(
          `Chưa thể chuyển ${lc.id} sang Tổ cắt vì kho vải không đủ (không trừ tồn kho):\n• ${stockResult.loi.join("\n• ")}`,
          { duration: 10000 }
        );
        setPendingForwardAction(null);
        return;
      }

      const patchPayload: Partial<LenhCat> = {
        trangThai: targetStatus,
        phanCong: nextPhanCong,
      };
      if (stockResult.hasChanges) {
        patchPayload.bangCOGS = {
          ...(lc.bangCOGS || {}),
          ...(stockResult.nextKhoDaTru !== undefined ? { khoDaTru: stockResult.nextKhoDaTru } : {}),
          ...(stockResult.nextPhuLieuDaTru !== undefined ? { phuLieuDaTru: stockResult.nextPhuLieuDaTru } : {}),
        } as any;
      }

      try {
        if (user) {
          await suaLenhCat(lc.id, patchPayload, user);
        } else {
          await capNhatTrangThai(lc.id, targetStatus, user);
        }
      } catch (saveErr) {
        await stockResult.rollback();
        throw saveErr;
      }

      const exportedList = [...stockResult.daXuatVai, ...stockResult.daXuatPhuLieu];
      if (exportedList.length > 0) {
        toast.success(`📦 Đã xuất kho tự động cho ${lc.id}:\n• ${exportedList.join("\n• ")}`, { duration: 7000 });
      }
      if (stockResult.loi.length > 0) {
        toast.warning(`⚠️ Lưu ý tồn kho ${lc.id}:\n• ${stockResult.loi.join("\n• ")}`, { duration: 9000 });
      }

      toast.success(
        isDirectStart
          ? `✂️ Đã chuyển ${lc.id} sang Đang cắt (Tổ Cắt đang làm)`
          : `✂️ Đã chuyển khâu ${lc.id} sang Tổ cắt!`,
        {
          description: isDirectStart
            ? "Khâu Cắt đã kích hoạt Đang làm và đối soát trừ kho vật tư."
            : "Lệnh đã chuyển sang mục Chuyển tiếp và hiển thị tại Tổ Cắt – Việc của tôi để tổ cắt bấm Nhận việc.",
          duration: 5000,
        }
      );
      setPendingForwardAction(null);
    } catch (err: any) {
      toast.error("Chưa thể chuyển trạng thái lệnh cắt: " + (err?.message || err));
    } finally {
      setConfirmForwardLoading(false);
    }
  };

  const handleSaveTyLeOrder = (lc: LenhCat, mauIdx: number, newTyLe: any, fixedPhanCong?: any) => {
    const newDsMau = [...(lc.dsMau || [])];
    if (!newDsMau[mauIdx]) return;
    newDsMau[mauIdx] = { ...newDsMau[mauIdx], tyLeSizeChiTiet: { ...newDsMau[mauIdx].tyLeSizeChiTiet, ...newTyLe } };

    const catKeySync = Object.keys(newTyLe).find(k =>
      k.toLowerCase().includes("cat") ||
      (fixedPhanCong?.find((p: any) => p.id === k)?.tenCongDoan || "").toLowerCase().includes("cắt") ||
      (lc.phanCong?.find((p: any) => p.id === k)?.tenCongDoan || "").toLowerCase().includes("cắt")
    );
    if (catKeySync && newTyLe[catKeySync]) {
      newDsMau[mauIdx].phanBoSize = newTyLe[catKeySync].map((sz: any) => ({
        size: sz.size,
        sl: sz.sl || 0,
      }));
    }

    const synced = syncCuttingStageFromSizes(
      lc,
      newDsMau,
      fixedPhanCong && fixedPhanCong.length > 0 ? fixedPhanCong : undefined
    );

    const nextTrangThai = resolveConsistentLenhCatStatus({
      ...lc,
      phanCong: synced.phanCong,
      tongSLThucTe: synced.tongSLThucTe,
      dsMau: synced.dsMau,
    });

    Promise.resolve(
      suaLenhCat(
        lc.id,
        {
          dsMau: synced.dsMau,
          phanCong: synced.phanCong,
          tongSLThucTe: synced.tongSLThucTe,
          ...(nextTrangThai !== lc.trangThai ? { trangThai: nextTrangThai } : {}),
        },
        user!
      )
    )
      .then(() => {
        toast.success("Đã cập nhật tỷ lệ size và đồng bộ Tổ Cắt!");
        if (synced.emptyColorNamesCount > 0) {
          toast.warning(`Lưu ý: Lệnh ${lc.id} có ${synced.emptyColorNamesCount} màu chưa đặt tên màu.`);
        }
      })
      .catch((err: any) => toast.error("Lỗi khi lưu tỷ lệ size: " + (err?.message || err)));
  };

  const handleSaveGiaCongOrder = async (lc: LenhCat, slThucTe: number, dsPhanCong: any, newDsMau?: any[]) => {
    const updatePayload: any = { phanCong: dsPhanCong };
    if (newDsMau) {
      updatePayload.dsMau = newDsMau;
      const hasMayAo = dsPhanCong.some((pc: any) => pc.tenCongDoan?.toLowerCase().includes("may áo"));
      if (hasMayAo) updatePayload.tongSLThucTeAo = slThucTe;
      else updatePayload.tongSLThucTeQuan = slThucTe;
    }
    try {
      await suaLenhCat(lc.id, updatePayload, user!);
      toast.success("Đã cập nhật giao việc và chi tiết size gia công thành công!");
    } catch (err: any) {
      toast.error("Lỗi lưu phân công gia công: " + (err?.message || err));
    }
  };

  const isCatEntered = (lc: LenhCat) =>
    (lc.dsMau || []).some(mau => {
      const catKey = Object.keys(mau.tyLeSizeChiTiet || {}).find(
        k => k.toLowerCase().includes("cat") || (lc.phanCong?.find(p => p.id === k)?.tenCongDoan || "").toLowerCase().includes("cắt")
      );
      if (!catKey) return false;
      return (mau.tyLeSizeChiTiet![catKey] || []).reduce((s, sz) => s + (sz.sl || 0), 0) > 0;
    });

  const activeTyLeLC = modalTyLeMau ? dsLenhCat.find((l) => l.id === modalTyLeMau.lcId) : undefined;
  const activeGiaCongLC = modalGiaCong ? dsLenhCat.find((l) => l.id === modalGiaCong.lcId) : undefined;

  const handleManualDeductStock = async (lc: LenhCat) => {
    try {
      const stockResult = await reconcileLenhCatStockOnTransition({
        lc,
        nguoiThucHien: user?.email || user?.name || "system",
      });

      if (!stockResult.ok) {
        toast.error(
          `Chưa thể trừ kho cho ${lc.id} vì vật tư không đủ (không trừ tồn kho, không chuyển khâu được):\n• ${stockResult.loi.join("\n• ")}`,
          { duration: 10000 }
        );
        return;
      }

      if (stockResult.hasChanges) {
        const nextBangCOGS = {
          ...(lc.bangCOGS || {}),
          ...(stockResult.nextKhoDaTru !== undefined ? { khoDaTru: stockResult.nextKhoDaTru } : {}),
          ...(stockResult.nextPhuLieuDaTru !== undefined ? { phuLieuDaTru: stockResult.nextPhuLieuDaTru } : {}),
        } as LenhCat["bangCOGS"];
        try {
          if (user) await suaLenhCat(lc.id, { bangCOGS: nextBangCOGS }, user);
        } catch (saveErr) {
          await stockResult.rollback();
          throw saveErr;
        }
      }
      await syncInventoryWithSupabase().catch(() => {});

      const exportedList = [...stockResult.daXuatVai, ...stockResult.daXuatPhuLieu];
      if (exportedList.length > 0) {
        toast.success(`Đã trừ tồn kho vật tư cho ${lc.id}:\n• ${exportedList.join("\n• ")}`, { duration: 8000 });
      } else {
        toast.success(`Tồn kho vật tư của ${lc.id} đã khớp đủ!`);
      }
      if (stockResult.loi.length > 0) {
        toast.warning(`Lưu ý tồn kho ${lc.id}:\n• ${stockResult.loi.join("\n• ")}`, { duration: 9000 });
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không thể trừ tồn kho vật tư");
    }
  };

  const handleManualRefundStock = async (lc: LenhCat) => {
    if (!confirm(`Hoàn lại toàn bộ vải & phụ liệu đã trừ của ${lc.id} về tồn kho để chỉnh sửa vật tư?`)) return;
    try {
      const refundRes = await hoanTonKhoVatTuTheoLenhCat({
        lc,
        nguoiThucHien: user?.email || user?.name || "system",
      });
      if (!refundRes.ok) {
        toast.error(`Chưa thể hoàn kho cho ${lc.id}:\n• ${refundRes.loi.join("\n• ")}`, { duration: 9000 });
        return;
      }
      try {
        if (user) await suaLenhCat(lc.id, { bangCOGS: refundRes.nextBangCOGS }, user);
      } catch (saveErr) {
        await refundRes.rollback();
        throw saveErr;
      }
      await syncInventoryWithSupabase().catch(() => {});
      const refundedList = [...refundRes.daHoanVai, ...refundRes.daHoanPhuLieu];
      toast.success(
        refundedList.length > 0
          ? `Đã hoàn kho cho ${lc.id} — anh có thể chỉnh sửa lại vật tư:\n• ${refundedList.join("\n• ")}`
          : `Đã gỡ trạng thái trừ kho của ${lc.id} — anh có thể chỉnh sửa lại vật tư.`,
        { duration: 8000 }
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không thể hoàn kho vật tư");
    }
  };

  return (
    <div className="space-y-4 animate-fade-in w-full max-w-full overflow-x-hidden">
      <PremiumHeader stats={stats} onCreate={handleCreate} />

      <FilterBar
        filterTrangThai={filterTrangThai}
        setFilterTrangThai={setFilterTrangThai}
        totalCount={activeRunningCount}
        counts={filterCounts}
        onCreateCD={handleCreateCD}
        onCreateCP={handleCreateCP}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        selectedThuongHieu={selectedThuongHieu}
        setSelectedThuongHieu={setSelectedThuongHieu}
        brandCounts={brandCounts}
        selectedMonth={selectedMonth}
        setSelectedMonth={setSelectedMonth}
        monthOptions={monthOptions}
        selectedLoaiSP={selectedLoaiSP}
        setSelectedLoaiSP={setSelectedLoaiSP}
        danhSachLoaiSP={danhSachLoaiSP}
        loaiSPOptions={loaiSPOptions}
        selectedGiaCong={selectedGiaCong}
        setSelectedGiaCong={setSelectedGiaCong}
        danhSachGiaCong={danhSachGiaCong}
        sortBy={sortBy}
        setSortBy={setSortBy}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      />

      {/* Bảng thống kê nhanh Sản lượng cắt thực tế (tự ×2 cho Bộ Cổ Tròn & Bộ Trụ, tách riêng Áo Trụ / Áo Cổ Tròn / Quần) */}
      {filteredLC.length > 0 && (() => {
        const activeCategories = (
          [
            {
              bucket: filteredProductionSummary.byLoai.BoCoTron,
              dotClass: "bg-amber-500",
              badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
              activeClass: "border-amber-500 bg-amber-50/90 ring-2 ring-amber-400/25 shadow-xs",
              idleClass: "border-slate-200/90 bg-slate-50/60 hover:bg-amber-50/50 hover:border-amber-300",
              valueClass: "text-amber-900",
            },
            {
              bucket: filteredProductionSummary.byLoai.BoTru,
              dotClass: "bg-purple-500",
              badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
              activeClass: "border-purple-500 bg-purple-50/90 ring-2 ring-purple-400/25 shadow-xs",
              idleClass: "border-slate-200/90 bg-slate-50/60 hover:bg-purple-50/50 hover:border-purple-300",
              valueClass: "text-purple-900",
            },
            {
              bucket: filteredProductionSummary.byLoai.AoTru,
              dotClass: "bg-blue-500",
              badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
              activeClass: "border-blue-500 bg-blue-50/90 ring-2 ring-blue-400/25 shadow-xs",
              idleClass: "border-slate-200/90 bg-slate-50/60 hover:bg-blue-50/50 hover:border-blue-300",
              valueClass: "text-blue-900",
            },
            {
              bucket: filteredProductionSummary.byLoai.AoCoTron,
              dotClass: "bg-teal-500",
              badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
              activeClass: "border-teal-500 bg-teal-50/90 ring-2 ring-teal-400/25 shadow-xs",
              idleClass: "border-slate-200/90 bg-slate-50/60 hover:bg-teal-50/50 hover:border-teal-300",
              valueClass: "text-teal-900",
            },
            {
              bucket: filteredProductionSummary.byLoai.Quan,
              dotClass: "bg-emerald-500",
              badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
              activeClass: "border-emerald-500 bg-emerald-50/90 ring-2 ring-emerald-400/25 shadow-xs",
              idleClass: "border-slate-200/90 bg-slate-50/60 hover:bg-emerald-50/50 hover:border-emerald-300",
              valueClass: "text-emerald-900",
            },
          ] as const
        ).filter(({ bucket }) => bucket.orders > 0 || selectedLoaiSP === bucket.key);

        return (
          <div className="bg-white/95 rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-center">
              {/* Tổng KPI cắt thực tế bên trái */}
              <div className="xl:col-span-4 xl:border-r xl:border-slate-100 xl:pr-4">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 shrink-0">
                    <Scissors className="w-3 h-3" />
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Sản lượng cắt thực tế
                  </span>
                  {selectedThuongHieu !== "ALL" && (
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                      {selectedThuongHieu === "ManPJ" ? "Man PJ" : "Polomimin"}
                    </span>
                  )}
                  {selectedMonth !== "ALL" && (
                    <span
                      title={`Tính lệnh cắt có ngày nhập từ ${formatMonthRangeLabel(selectedMonth)}`}
                      className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold"
                    >
                      {formatMonthKeyLabel(selectedMonth)} ({formatMonthRangeLabel(selectedMonth)})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-2xl sm:text-[26px] font-black text-emerald-700 tabular-nums tracking-tight leading-none">
                    {filteredProductionSummary.tongCatSP.toLocaleString("vi-VN")}
                  </span>
                  <span className="text-xs font-bold text-slate-400">SP</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 tabular-nums">
                    {filteredProductionSummary.tyLeCat}% kế hoạch
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
                  <span title="Tổng SL kế hoạch dự kiến của các lệnh đang lọc sau khi nhân ×2 Hàng Bộ (cùng đơn vị SP với Sản lượng cắt thực tế)">
                    KH quy đổi:{" "}
                    <b className="font-bold text-slate-700">
                      {filteredProductionSummary.tongKeHoachSP.toLocaleString("vi-VN")} SP
                    </b>
                    {filteredProductionSummary.hasBoOrders && (
                      <span className="text-slate-400">
                        {" "}({filteredProductionSummary.tongKeHoachGoc.toLocaleString("vi-VN")} gốc)
                      </span>
                    )}
                  </span>
                  {filteredProductionSummary.hasBoOrders && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span>
                        Cắt gốc:{" "}
                        <b className="font-bold text-slate-700">
                          {filteredProductionSummary.tongCatGoc.toLocaleString("vi-VN")}
                        </b>{" "}
                        <span className="text-purple-700 font-semibold">(Hàng Bộ ×2)</span>
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Các nhóm sản phẩm tách riêng bên phải */}
              <div
                className={`xl:col-span-8 grid grid-cols-2 sm:grid-cols-3 ${
                  activeCategories.length >= 5
                    ? "lg:grid-cols-5"
                    : activeCategories.length === 4
                    ? "lg:grid-cols-4"
                    : "lg:grid-cols-3"
                } gap-2`}
              >
                {activeCategories.map(
                  ({ bucket, dotClass, badgeClass, activeClass, idleClass, valueClass }) => {
                    const isActive = selectedLoaiSP === bucket.key;
                    return (
                      <button
                        key={bucket.key}
                        type="button"
                        onClick={() =>
                          setSelectedLoaiSP((prev) => (prev === bucket.key ? "ALL" : bucket.key))
                        }
                        className={`rounded-xl border px-3 py-2 text-left transition-all cursor-pointer tabular-nums ${
                          isActive ? activeClass : idleClass
                        }`}
                        title={
                          bucket.multiplier === 2
                            ? `${bucket.label}: ${bucket.orders} lệnh · Đã cắt ${bucket.catGoc.toLocaleString("vi-VN")} bộ × 2 = ${bucket.catSP.toLocaleString("vi-VN")} SP`
                            : `${bucket.label}: ${bucket.orders} lệnh · Đã cắt ${bucket.catSP.toLocaleString("vi-VN")} SP`
                        }
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 truncate">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                            <span className="truncate">{bucket.label}</span>
                          </span>
                          {bucket.multiplier === 2 && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9.5px] font-extrabold border shrink-0 ${badgeClass}`}
                            >
                              ×2
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span
                            className={`text-[15px] sm:text-base font-extrabold tracking-tight leading-tight ${valueClass}`}
                          >
                            {bucket.catSP.toLocaleString("vi-VN")}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">SP</span>
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-slate-500 truncate">
                          {bucket.multiplier === 2
                            ? `${bucket.catGoc.toLocaleString("vi-VN")} bộ · ${bucket.orders} lệnh`
                            : `${bucket.orders} lệnh · tính riêng`}
                        </div>
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <MauSection
        dsMauCongDoan={dsMauCongDoan}
        dsMauChiPhi={dsMauChiPhi}
        showDanhSachMau={showDanhSachMau}
        setShowDanhSachMau={setShowDanhSachMau}
        expandedMauCD={expandedMauCD}
        setExpandedMauCD={setExpandedMauCD}
        expandedMauCP={expandedMauCP}
        setExpandedMauCP={setExpandedMauCP}
        onEditCD={(m) => { setCustomStepName(""); setNewMauCD(cloneMauCongDoanItem(m)); setShowTaoMauCD(true); }}
        onEditCP={(m) => { setNewMauCP(m); setShowTaoMauCP(true); }}
        onDeleteCD={(id) => { xoaMauCongDoan(id); toast.success("Đã xoá mẫu"); }}
        onDeleteCP={(id) => { xoaMauChiPhi(id); toast.success("Đã xoá bảng giá"); }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-1 px-0.5 sm:px-1">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
            Hiển thị: <b className="text-teal-700">{filteredLC.length}</b>/{filterTrangThai === "ALL" ? activeRunningCount : (filterCounts[filterTrangThai] ?? activeRunningCount)} lệnh
            {filterTrangThai === "DA_AN" ? " (đang ẩn)" : ""}
          </span>

          {filteredLC.length > 0 && (
            <button
              type="button"
              onClick={() => handleToggleSelectAll(!allVisibleSelected)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] sm:text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              {allVisibleSelected ? (
                <CheckSquare className="w-3.5 h-3.5 text-teal-600" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400" />
              )}
              {allVisibleSelected ? "Bỏ chọn" : `Chọn tất cả (${filteredLC.length})`}
            </button>
          )}

          {/* 3 chip lọc 1 chạm: Thiếu vật tư / Gấp & Quá hạn / Chưa có sơ đồ */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setQuickChipFilter((prev) => (prev === "THIEU_VAT_TU" ? "ALL" : "THIEU_VAT_TU"))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                quickChipFilter === "THIEU_VAT_TU"
                  ? "bg-amber-600 text-white border-amber-700 shadow-xs"
                  : quickChipCounts.thieuVatTu > 0
                  ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300"
                  : "bg-white hover:bg-slate-50 text-slate-500 border-slate-200"
              }`}
              title="Lọc nhanh các lệnh cắt đang thiếu vải, bo cổ hoặc phụ liệu"
            >
              <span aria-hidden="true">⚠️</span>
              <span>Thiếu vật tư</span>
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                  quickChipFilter === "THIEU_VAT_TU"
                    ? "bg-white/20 text-white"
                    : quickChipCounts.thieuVatTu > 0
                    ? "bg-amber-200/80 text-amber-900"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {quickChipCounts.thieuVatTu}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setQuickChipFilter((prev) => (prev === "GAP_QUA_HAN" ? "ALL" : "GAP_QUA_HAN"))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                quickChipFilter === "GAP_QUA_HAN"
                  ? "bg-rose-600 text-white border-rose-700 shadow-xs"
                  : quickChipCounts.gapQuaHan > 0
                  ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300"
                  : "bg-white hover:bg-slate-50 text-slate-500 border-slate-200"
              }`}
              title="Lọc các lệnh chưa hoàn thành còn ≤ 3 ngày hoặc đã quá hạn giao"
            >
              <span aria-hidden="true">🔥</span>
              <span>Gấp / Quá hạn</span>
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                  quickChipFilter === "GAP_QUA_HAN"
                    ? "bg-white/20 text-white"
                    : quickChipCounts.gapQuaHan > 0
                    ? "bg-rose-200/80 text-rose-900"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {quickChipCounts.gapQuaHan}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setQuickChipFilter((prev) => (prev === "CHUA_SO_DO" ? "ALL" : "CHUA_SO_DO"))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                quickChipFilter === "CHUA_SO_DO"
                  ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
                  : quickChipCounts.chuaSoDo > 0
                  ? "bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300"
                  : "bg-white hover:bg-slate-50 text-slate-500 border-slate-200"
              }`}
              title="Lọc các lệnh chưa hoàn thành nhưng chưa tải sơ đồ cắt"
            >
              <span aria-hidden="true">📐</span>
              <span>Chưa có sơ đồ</span>
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                  quickChipFilter === "CHUA_SO_DO"
                    ? "bg-white/20 text-white"
                    : quickChipCounts.chuaSoDo > 0
                    ? "bg-indigo-200/80 text-indigo-900"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {quickChipCounts.chuaSoDo}
              </span>
            </button>

            {quickChipFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setQuickChipFilter("ALL")}
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                title="Bỏ lọc chip nhanh"
              >
                <X className="w-3 h-3" /> Bỏ lọc
              </button>
            )}

            {filterTrangThai === "DA_AN" && (
              <button
                type="button"
                disabled={hiddenSyncScanning || hiddenLenhCat.length === 0}
                onClick={() => void handleOpenHiddenSyncPreview()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
                title="Lọc các lệnh cắt đang ẩn có đủ từ 4 ảnh màu áo trở lên và đồng bộ sang Kho thành phẩm & Danh mục sản phẩm (bỏ qua mã đã tồn tại)"
              >
                {hiddenSyncScanning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <PackageCheck className="w-3.5 h-3.5" />
                )}
                <span>Đồng bộ ≥4 ảnh màu → Kho TP & SP</span>
              </button>
            )}
          </div>

          {visibleSelectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-50/90 border border-teal-200 shadow-xs">
              <span className="text-xs font-bold text-teal-800 mr-1">
                Đã chọn {visibleSelectedIds.length} lệnh
              </span>

              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={handleOpenBoOrderForSelected}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-[#0F3D4C] hover:bg-[#125263] text-white disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                title="Tạo phiếu đặt Bo cổ NCC cho các lệnh cắt đã chọn và chuyển sang Đặt NCC phụ liệu để gửi Zalo"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Đặt bo NCC ({visibleSelectedIds.length})
              </button>

              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={() => setShowBatchQuotationModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                title="Xuất bảng báo giá cơ cấu giá vốn & màu sắc sản phẩm thành file PDF (A4 ngang)"
              >
                <FileText className="w-3.5 h-3.5" />
                Xuất Báo Giá PDF ({visibleSelectedIds.length})
              </button>

              {filterTrangThai === "DA_AN" ? (
                <button
                  type="button"
                  disabled={isBulkProcessing}
                  onClick={() => handleBulkHide(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Hiện lại ({visibleSelectedIds.length})
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBulkProcessing}
                  onClick={() => handleBulkHide(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Ẩn ({visibleSelectedIds.length})
                </button>
              )}

              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa ({visibleSelectedIds.length})
              </button>

              <button
                type="button"
                disabled={isBulkProcessing}
                onClick={() => setSelectedIds(new Set())}
                title="Bỏ chọn"
                className="p-1 rounded-md text-slate-500 hover:text-slate-700 hover:bg-white/80 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
        <DataViewToggle value={viewMode} onChange={setViewMode} />
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white/50 rounded-2xl border border-white/20 shadow-sm backdrop-blur-sm">
          <div className="w-12 h-12 border-4 border-violet-500/30 border-t-violet-500 rounded-full animate-spin mb-4"></div>
          <div className="text-slate-500 font-medium">Đang đồng bộ dữ liệu từ Supabase...</div>
        </div>
      ) : filteredLC.length === 0 ? (
        <EmptyState
          icon={filterTrangThai === "DA_AN" ? <EyeOff className="w-7 h-7 text-amber-500 opacity-70" /> : <Scissors className="w-7 h-7 text-violet-500 opacity-60" />}
          title={filterTrangThai === "DA_AN" ? "Chưa có lệnh cắt nào bị ẩn" : "Chưa có lệnh cắt nào"}
          description={filterTrangThai === "DA_AN" ? "Chọn lệnh cắt ở tab Tất cả và bấm Ẩn để chuyển vào đây" : "Bấm 'Tạo lệnh cắt' để bắt đầu"}
        />
      ) : viewMode === "card" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {filteredLC.map((lc) => (
              <LenhCatCard
                key={lc.id}
                lc={lc}
                selected={selectedIdSet.has(lc.id)}
                onToggleSelect={() => handleToggleSelect(lc.id)}
                onToggleHide={() => handleToggleHideOne(lc)}
                onEdit={() => handleEdit(lc)}
                onDelete={() => handleDelete(lc.id)}
                onDuplicate={() => handleDuplicate(lc)}
                onChangeStatus={(tt) => handleChangeOrderStatus(lc, tt)}
                onSaveTyLe={(mauIdx, newTyLe, _tongDuCat, fixedPhanCong) => handleSaveTyLeOrder(lc, mauIdx, newTyLe, fixedPhanCong)}
                onSaveGiaCong={(slThucTe, dsPhanCong, newDsMau) => handleSaveGiaCongOrder(lc, slThucTe, dsPhanCong, newDsMau)}
              />
            ))}
          </div>
          {filteredLC.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold uppercase tracking-wider text-slate-700">
                  Tổng cộng ({filteredLC.length} lệnh sản xuất)
                </span>
                {filteredProductionSummary.hasBoOrders && (
                  <span className="text-[11px] font-medium text-slate-500">
                    (Gốc cắt {filteredProductionSummary.tongCatGoc.toLocaleString("vi-VN")} · Bộ ×2 ={" "}
                    <b className="text-purple-700">{filteredProductionSummary.tongCatBoSP.toLocaleString("vi-VN")} SP</b>
                    {filteredProductionSummary.tongCatLeSP > 0
                      ? ` + Áo/Quần lẻ ${filteredProductionSummary.tongCatLeSP.toLocaleString("vi-VN")} SP`
                      : ""}
                    )
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span className="font-semibold text-slate-600">
                  Kế hoạch:{" "}
                  <b className="text-sm font-extrabold text-slate-900">
                    {filteredProductionSummary.tongKeHoachSP.toLocaleString("vi-VN")} SP
                  </b>
                </span>
                <span className="font-semibold text-slate-600">
                  Thực tế cắt:{" "}
                  <b className="text-sm font-extrabold text-emerald-700">
                    {filteredProductionSummary.tongCatSP.toLocaleString("vi-VN")} SP
                  </b>
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                  {filteredProductionSummary.tyLeCat}%
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <LenhCatTableView
          stage="lenh-cat"
          list={filteredLC}
          materialShortagesById={materialShortagesById}
          onActionClick={(lc) => handleEdit(lc)}
          onDuplicateClick={(lc) => handleDuplicate(lc)}
          onChangeStatusClick={(lc, tt) => { void handleChangeOrderStatus(lc, tt); }}
          onColorClick={(lc, _mau, mauIdx) => setModalTyLeMau({ lcId: lc.id, mauIdx: mauIdx ?? 0 })}
          onTyLeClick={(lc) => {
            if (lc.dsMau && lc.dsMau.length > 0) setModalTyLeMau({ lcId: lc.id, mauIdx: 0 });
            else handleEdit(lc);
          }}
          onGiaCongClick={(lc, type) => {
            if (!isCatEntered(lc)) {
              toast.error("Cần nhập số lượng Cắt (Nhập SL) trước khi giao gia công Áo/Quần.");
              return;
            }
            setModalGiaCong({ lcId: lc.id, type: type || "ao" });
          }}
          onDeleteClick={(lc) => handleDelete(lc.id)}
          onRevertForwardClick={(lc) => setPendingRevertAction({ lc, targetStatus: "DaTao" })}
          onDeductStockClick={(lc) => { void handleManualDeductStock(lc); }}
          onRefundStockClick={(lc) => { void handleManualRefundStock(lc); }}
          onToggleHideClick={(lc) => handleToggleHideOne(lc)}
          selectedIds={selectedIdSet}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          renderExpandedRow={(lc) => (
            lc.phanCong && lc.phanCong.length > 0 ? (
              <div className="bg-white rounded-xl p-4 border border-slate-200 overflow-x-auto">
                <div className="flex items-center gap-2 mb-4">
                  <span className="w-1.5 h-4 bg-teal-500 rounded-full" />
                  <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến trình đơn hàng</span>
                </div>
                <div className="flex items-start justify-between gap-2 min-w-[540px]">
                  {[...lc.phanCong].sort((a, b) => {
                    const STAGE_ORDER = ["cat", "in", "theu", "in_theu", "may_ao", "may_quan", "may", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"];
                    const aRank = STAGE_ORDER.findIndex(k => (a.id || "").toLowerCase().includes(k));
                    const bRank = STAGE_ORDER.findIndex(k => (b.id || "").toLowerCase().includes(k));
                    return (aRank >= 0 ? aRank : 999) - (bRank >= 0 ? bRank : 999);
                  }).map((pc, i, arr) => {
                    const tt = (pc.trangThaiCD as any) || "cho_giao";
                    const isCompleted = tt === "hoan_thanh";
                    const isWorking = tt === "dang_lam";
                    const isQCWaiting = tt === "cho_qc";
                    const isError = tt === "co_loi";
                    const dotColor = isCompleted ? "bg-emerald-500 border-emerald-100 text-white" : isWorking ? "bg-teal-500 border-teal-100 text-white" : isQCWaiting ? "bg-amber-400 border-amber-100 text-white" : isError ? "bg-rose-500 border-rose-100 text-white" : "bg-slate-200 border-white";
                    const textColor = isCompleted ? "text-emerald-700 font-bold" : isWorking ? "text-teal-700 font-black" : isQCWaiting ? "text-amber-600 font-bold" : isError ? "text-rose-600 font-bold" : "text-slate-400";
                    return (
                      <div key={pc.id} className="flex-1 flex flex-col items-center relative">
                        {i < arr.length - 1 && (
                          <div className={`absolute top-[10px] left-[50%] w-full h-[3px] z-0 ${isCompleted ? "bg-emerald-500" : "bg-slate-200"}`} />
                        )}
                        <div className={`w-5 h-5 rounded-full border-2 z-10 flex items-center justify-center mb-1.5 ${dotColor}`}>
                          {isCompleted && <span className="text-[10px] font-black">✓</span>}
                        </div>
                        <span className={`text-[10px] text-center leading-tight ${textColor}`}>{pc.tenCongDoan}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null
          )}
        />
      )}

      {activeTyLeLC && modalTyLeMau && (
        <TyLeSizeModal
          lc={activeTyLeLC}
          mauIdx={modalTyLeMau.mauIdx}
          onClose={() => setModalTyLeMau(null)}
          onSave={(mauIdx, newTyLe, _tongDuCat, fixedPhanCong) => handleSaveTyLeOrder(activeTyLeLC, mauIdx, newTyLe, fixedPhanCong)}
        />
      )}

      {activeGiaCongLC && modalGiaCong && (
        <GiaCongModal
          lc={activeGiaCongLC}
          type={modalGiaCong.type}
          onClose={() => setModalGiaCong(null)}
          onSave={(slThucTe, dsPhanCong, newDsMau) => handleSaveGiaCongOrder(activeGiaCongLC, slThucTe, dsPhanCong, newDsMau)}
        />
      )}

      {showTaoMauCD && (
        <MauCDModal
          dsMauCongDoan={dsMauCongDoan}
          newMauCD={newMauCD}
          setNewMauCD={setNewMauCD}
          customStepName={customStepName}
          setCustomStepName={setCustomStepName}
          onClose={() => setShowTaoMauCD(false)}
          onSave={() => {
            themMauCongDoan({
              ...newMauCD,
              id: newMauCD.id || "cd_" + Date.now(),
              ten: newMauCD.ten.trim(),
              giaCong: cloneGiaCongStages(newMauCD.giaCong as any[]),
            });
            setShowTaoMauCD(false);
          }}
        />
      )}

      {showTaoMauCP && (
        <MauCPModal
          dsMauChiPhi={dsMauChiPhi}
          newMauCP={newMauCP}
          setNewMauCP={setNewMauCP}
          customCostName={customCostName}
          setCustomCostName={setCustomCostName}
          onClose={() => setShowTaoMauCP(false)}
          onSave={() => {
            themMauChiPhi({ ...newMauCP, id: newMauCP.id || "cp_" + Date.now() });
            setShowTaoMauCP(false);
          }}
        />
      )}

      {showModal && (
        <LenhCatModal
          isOpen={true}
          onClose={() => { setShowModal(false); setEditId(null); setDraftData(null); }}
          editId={editId}
          initialSP={draftData}
          onCreated={(created) => {
            if (filterTrangThai !== "ALL" && filterTrangThai !== created.trangThai) {
              setFilterTrangThai("ALL");
            }
            setSearchTerm("");
            setSelectedLoaiSP("ALL");
            setSelectedGiaCong("ALL");
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingForwardAction)}
        onClose={() => !confirmForwardLoading && setPendingForwardAction(null)}
        onConfirm={() => { void handleConfirmForwardToToCat(); }}
        loading={confirmForwardLoading}
        variant="warning"
        title={
          pendingForwardAction?.targetStatus === "DangCat"
            ? "Xác nhận chuyển thẳng sang Đang cắt?"
            : "Xác nhận chuyển khâu sang Tổ cắt"
        }
        description={
          pendingForwardAction
            ? pendingForwardAction.targetStatus === "DangCat"
              ? `Lệnh ${pendingForwardAction.lc.id}${pendingForwardAction.lc.tenSP ? ` (${pendingForwardAction.lc.tenSP})` : ""} đang ở "${TRANG_THAI_LC_LABELS[pendingForwardAction.lc.trangThai]}".\n\nThông thường nên chọn "Chuyển tiếp" để Tổ Cắt tự bấm Nhận việc. Nếu chuyển thẳng sang "Đang làm", hệ thống sẽ tự động kích hoạt khâu Cắt đang làm và trừ kho vải/phụ liệu (nếu chưa trừ).`
              : `Bạn có đồng ý chuyển khâu lệnh cắt ${pendingForwardAction.lc.id}${pendingForwardAction.lc.tenSP ? ` (${pendingForwardAction.lc.tenSP})` : ""} từ trạng thái "${TRANG_THAI_LC_LABELS[pendingForwardAction.lc.trangThai]}" sang Tổ cắt không?\n\nKhi chuyển tiếp, lệnh cắt sẽ hiển thị tại mục Tổ Cắt – Việc của tôi (trạng thái Chờ nhận) và đối soát trừ kho vật tư theo định mức.`
            : ""
        }
        confirmLabel={
          pendingForwardAction?.targetStatus === "DangCat"
            ? "Chuyển thẳng & Trừ kho"
            : "Đồng ý chuyển khâu"
        }
        cancelLabel="Huỷ"
      />

      <ConfirmDialog
        open={Boolean(pendingRevertAction)}
        onClose={() => !confirmRevertLoading && setPendingRevertAction(null)}
        onConfirm={() => { void handleConfirmRevertOrder(); }}
        loading={confirmRevertLoading}
        variant="warning"
        title="Xác nhận Hoàn chuyển tiếp lệnh cắt?"
        description={pendingRevertAction ? describeRevertForwardAction(pendingRevertAction.lc, pendingRevertAction.targetStatus) : ""}
        confirmLabel="Hoàn chuyển tiếp & Hoàn kho"
        cancelLabel="Huỷ"
      />

      <ConfirmDialog
        open={Boolean(pendingCompleteOrder)}
        onClose={() => !confirmCompleteLoading && setPendingCompleteOrder(null)}
        onConfirm={() => { void handleConfirmCompleteOrder(); }}
        loading={confirmCompleteLoading}
        variant="primary"
        title="Xác nhận Hoàn thành toàn bộ lệnh cắt?"
        description={
          pendingCompleteOrder
            ? `Lệnh ${pendingCompleteOrder.id}${pendingCompleteOrder.tenSP ? ` (${pendingCompleteOrder.tenSP})` : ""} sẽ chuyển sang trạng thái Hoàn thành đến tận bước Hoàn Thiện Tổng Hợp.\n\n• Lưu đồng bộ trạng thái lệnh và toàn bộ công đoạn lên Supabase.\n• Lệnh chuyển sang mục Hoàn thành trên tab Lệnh cắt.\n• Tất cả các khâu (Cắt, In/Thêu, May, QC, Khuy nút, Ủi, Đóng gói, Hoàn thiện) vẫn giữ lệnh này tại mục Đã hoàn thành để tra cứu & đối soát.`
            : ""
        }
        confirmLabel="Xác nhận Hoàn thành"
        cancelLabel="Huỷ"
      />

      <ConfirmDialog
        open={Boolean(pendingReopenOrder)}
        onClose={() => !confirmReopenLoading && setPendingReopenOrder(null)}
        onConfirm={() => { void handleConfirmReopenOrder(); }}
        loading={confirmReopenLoading}
        variant="warning"
        title="Mở lại lệnh đã Hoàn thành về Đang làm?"
        description={
          pendingReopenOrder
            ? `Lệnh ${pendingReopenOrder.id}${pendingReopenOrder.tenSP ? ` (${pendingReopenOrder.tenSP})` : ""} sẽ chuyển ngược từ Hoàn thành về Đang làm để anh cập nhật lại từ đầu:\n\n• Toàn bộ các khâu (Cắt, In/Thêu, May, QC, Khuy nút, Ủi, Đóng gói) trở về trạng thái Đang làm & reset SL về 0.\n• Ẩn lệnh khỏi mục Hoàn thành ở tab Lệnh cắt và ở tất cả các khâu.\n• Công nợ công đoạn chưa thanh toán của lệnh này chuyển từ "Hoàn thành" sang "Đang làm" (SL = 0).\n• GIỮ NGUYÊN 100% tồn kho Vải & Phụ liệu (không cộng lại và không trừ thêm vật tư).`
            : ""
        }
        confirmLabel="Xác nhận về Đang làm"
        cancelLabel="Huỷ"
      />

      <ResponsiveModal
        open={hiddenSyncModalOpen}
        onClose={() => !hiddenSyncExecuting && setHiddenSyncModalOpen(false)}
        maxWidth="2xl"
        className="bg-white overflow-hidden"
      >
        {hiddenSyncScan && (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Đồng bộ Lệnh cắt ẩn (≥4 ảnh màu) → Kho TP & Danh mục SP
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chỉ đồng bộ mã chưa tồn tại trong Kho thành phẩm hoặc Danh mục sản phẩm; giữ đúng số lượng & chi tiết size từ lệnh cắt.
                </p>
              </div>
              <button
                type="button"
                disabled={hiddenSyncExecuting}
                onClick={() => setHiddenSyncModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
                <div className="text-[11px] font-bold text-emerald-700">Sẵn sàng đồng bộ</div>
                <div className="text-xl font-black text-emerald-800">{hiddenSyncScan.eligible.length}</div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                <div className="text-[11px] font-bold text-slate-600">Đã có sẵn (bỏ qua)</div>
                <div className="text-xl font-black text-slate-700">{hiddenSyncScan.skippedExisting.length}</div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5">
                <div className="text-[11px] font-bold text-amber-700">Chưa đủ 4 ảnh màu</div>
                <div className="text-xl font-black text-amber-800">{hiddenSyncScan.skippedNotEnoughImages.length}</div>
              </div>
            </div>

            {hiddenSyncScan.eligible.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs font-semibold text-emerald-800">
                Tất cả các mã lệnh cắt ẩn có đủ ≥4 ảnh màu áo đều đã có trong Kho thành phẩm hoặc Danh mục sản phẩm.
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {hiddenSyncScan.eligible.map((plan) => (
                  <div key={plan.orderId} className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-teal-700">{plan.maSP}</span>
                        <span className="font-mono text-[11px] text-slate-400">({plan.orderId})</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                          {plan.thuongHieu}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-800 truncate mt-0.5">{plan.tenSP}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {plan.variants.length} màu: {plan.variants.map((v) => `${v.mauTen} (${v.soLuong})`).join(" · ")}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-black text-emerald-700 text-sm">
                        {plan.tongSL.toLocaleString("vi-VN")} SP
                      </div>
                      <div className="text-[10px] text-slate-400">{plan.variants.length} ảnh màu</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={hiddenSyncExecuting}
                onClick={() => setHiddenSyncModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Đóng
              </button>
              {hiddenSyncScan.eligible.length > 0 && (
                <button
                  type="button"
                  disabled={hiddenSyncExecuting}
                  onClick={() => void handleConfirmHiddenSync()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {hiddenSyncExecuting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PackageCheck className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {hiddenSyncExecuting
                      ? "Đang đồng bộ..."
                      : `Xác nhận đồng bộ ${hiddenSyncScan.eligible.length} mã`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </ResponsiveModal>

      {boOrderModalTarget && (
        <DatVatTuNhanhModal
          open={Boolean(boOrderModalTarget)}
          onClose={() => setBoOrderModalTarget(null)}
          title={boOrderModalTarget.title}
          lenhCatId={boOrderModalTarget.lenhCatId}
          lenhCatIds={boOrderModalTarget.lenhCatIds}
          lenhCatBreakdowns={boOrderModalTarget.lenhCatBreakdowns}
          lenhCat={
            boOrderModalTarget.lenhCatId
              ? dsLenhCat.find((x) => x.id === boOrderModalTarget.lenhCatId) || null
              : null
          }
          nhom="bo"
          lines={boOrderModalTarget.lines}
          preferFullRequiredQty
          submitLabel="Lưu & Chuyển Sang Đặt NCC"
          onOrderCreated={(maPhieu, orderedKeys, lcIdsIncluded) => {
            const targetIds = Array.from(
              new Set([
                ...(lcIdsIncluded || []),
                ...(boOrderModalTarget.lenhCatIds || []),
                ...(boOrderModalTarget.lenhCatId ? [boOrderModalTarget.lenhCatId] : []),
              ])
            ).filter(Boolean);
            const now = new Date().toISOString();
            for (const lcId of targetIds) {
              const lcObj = dsLenhCat.find((x) => x.id === lcId) || ({ id: lcId } as LenhCat);
              const current = getDieuPhoi(lcObj);
              const nextXacNhan = { ...(current.xacNhanVatTu || {}) };
              for (const key of orderedKeys) {
                nextXacNhan[key] = {
                  trangThai: "da_dat",
                  maPhieuDat: maPhieu,
                  capNhatLuc: now,
                };
              }
              capNhatDieuPhoi(
                lcId,
                {
                  trangThaiBo: "cho_det",
                  xacNhanVatTu: nextXacNhan,
                },
                user?.name
              );
            }
            setBoOrderModalTarget(null);
            setSelectedIds(new Set());
            router.push(`/phieu-dat-ncc-phu-lieu/?tab=list&highlight=${encodeURIComponent(maPhieu)}`);
          }}
        />
      )}

      <LenhCatBaoGiaPdfModal
        open={showBatchQuotationModal && selectedOrdersForQuotation.length > 0}
        onClose={() => setShowBatchQuotationModal(false)}
        selectedOrders={selectedOrdersForQuotation}
        khoVaiList={khoVaiAlertList}
      />
    </div>
  );
}
