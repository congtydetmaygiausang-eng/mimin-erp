"use client";

import React, { useState, useEffect, useMemo } from "react";
import { LenhCat, TrangThaiCongDoan, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, MauVai, LOAI_SP_LABELS, useLenhCat } from "@/lib/data/lenh-cat-store";
import TabBar from "./TabBar";
import { LayoutGrid, List, Search, X, Layers, Users, ArrowUpDown, RotateCcw, Filter, Building2, CheckCircle2, User } from "lucide-react";
import { ResponsiveModal } from "./ResponsiveModal";
import { LenhCatTableView, type StageKey } from "./LenhCatTableView";
import { StageCardActionsContext, type StageCardActions } from "./LenhCatCardV2";
import { useNhanSu, resolveTenNhanSu } from "@/lib/data/nhan-su-store";
import { congDoanKeTiep, tongHopChuyenKhauTheoMau } from "@/lib/data/cong-doan-helper";
import { isInTheuStage, isMayStage } from "@/lib/production-stage-order";
import {
  computeToCatMetrics,
  matchesToCatQuickFilter,
  resolveToCatStageStatus,
  type ToCatQuickFilterKey,
} from "@/lib/to-cat-logic";
import {
  computeInTheuMetrics,
  matchesInTheuQuickFilter,
  type InTheuQuickFilterKey,
} from "@/lib/in-theu-logic";
import { useSession } from "@/components/session-provider";
import { isOrderStageCompleted } from "@/lib/lenh-cat-complete";
import {
  canStageTransferReady,
  getStageMissingSupplementInfo,
  getStageTransferBlocker,
  prepareStageTransfer,
  syncMissingUpstreamColorsForTransfer,
  type StageTransferBlocker,
} from "@/lib/stage-transition";
import { computeStageColorEntryProgress } from "@/lib/stage-color-progress";
import { toast } from "sonner";

export interface ExtraTabItem {
  key: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  content: React.ReactNode;
}

interface Props {
  data: LenhCat[];
  stageKeyword?: string; // e.g. "cat", "may", "qc" to find the phanCong
  stage?: StageKey;
  renderCard: (lc: LenhCat) => React.ReactNode;
  emptyMessage?: string;
  isStageAccessible?: (pc: any) => boolean; // custom filter if needed
  getStagePC?: (lc: LenhCat) => any;
  onColorClick?: (lc: LenhCat, mau: MauVai, mauIdx?: number) => void;
  onTyLeClick?: (lc: LenhCat) => void;
  onGiaCongClick?: (lc: LenhCat, type?: "ao" | "quan") => void;
  onActionClick?: (lc: LenhCat) => void;
  onDeleteClick?: (lc: LenhCat) => void;
  onToggleHideClick?: (lc: LenhCat) => void;
  onReceiveStageClick?: (lc: LenhCat) => void;
  onTransferStageClick?: (lc: LenhCat) => void;
  onTransferBlockedClick?: (lc: LenhCat, blocker: StageTransferBlocker) => void;
  onRevertForwardClick?: (lc: LenhCat) => void;
  onResetToUnreceivedClick?: (lc: LenhCat) => void;
  extraActionLabel?: string;
  onExtraActionClick?: (lc: LenhCat) => void;
  getTransferCheckPCs?: (lc: LenhCat) => any[];
  extraTabs?: ExtraTabItem[];
}

const STORAGE_VIEW_KEY = "mimin_stagework_view_mode";

export function StageWorkList({ 
  data, 
  stageKeyword, 
  stage = "cat",
  renderCard, 
  emptyMessage = "Chưa có lệnh nào", 
  isStageAccessible,
  getStagePC,
  onColorClick,
  onTyLeClick,
  onGiaCongClick,
  onActionClick,
  onDeleteClick,
  onToggleHideClick,
  onReceiveStageClick,
  onTransferStageClick,
  onTransferBlockedClick,
  onRevertForwardClick,
  onResetToUnreceivedClick,
  extraActionLabel,
  onExtraActionClick,
  getTransferCheckPCs,
  extraTabs,
}: Props) {
  const { xoaLenhCat, suaLenhCat } = useLenhCat();
  let currentUser: any = null;
  try {
    const session = useSession();
    currentUser = session?.user;
  } catch {}
  const [activeTab, setActiveTab] = useState("dang_lam");
  // Mặc định luôn là Dạng Danh Sách theo yêu cầu của anh Cường
  const [viewMode, setViewMode] = useState<"card" | "list">("list");
  const [selectedLc, setSelectedLc] = useState<LenhCat | null>(null);

  // Bộ lọc tìm kiếm & sắp xếp
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLoaiSP, setSelectedLoaiSP] = useState("ALL");
  const [selectedGiaCong, setSelectedGiaCong] = useState("ALL");
  const [quickStatusFilter, setQuickStatusFilter] = useState<ToCatQuickFilterKey | InTheuQuickFilterKey>("ALL");
  const [sortBy, setSortBy] = useState<"id_desc" | "id_asc" | "deadline_asc" | "deadline_desc" | "sl_desc" | "sl_asc">("id_desc");
  let dsNhanSu: any[] = [];
  try {
    const ns = useNhanSu();
    dsNhanSu = ns.list || [];
  } catch {}

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_VIEW_KEY) as "card" | "list" | null;
    if (saved === "card" || saved === "list") {
      setViewMode(saved);
    } else {
      setViewMode("list");
      localStorage.setItem(STORAGE_VIEW_KEY, "list");
    }
    if (typeof window !== "undefined") {
      const idParam = new URLSearchParams(window.location.search).get("id")?.trim();
      if (idParam) {
        setSearchTerm(idParam);
      }
    }
  }, []);

  const handleSetViewMode = (mode: "card" | "list") => {
    setViewMode(mode);
    localStorage.setItem(STORAGE_VIEW_KEY, mode);
  };

  // Helper to find the relevant assignment for this stage
  const findPhanCong = (lc: LenhCat) => {
    if (getStagePC) return getStagePC(lc);
    if (!stageKeyword) return lc.phanCong?.[0];
    return lc.phanCong?.find((pc: any) => {
      const match = pc.id === stageKeyword || pc.tenCongDoan?.toLowerCase().includes(stageKeyword);
      if (match && isStageAccessible) {
        return isStageAccessible(pc);
      }
      return match;
    });
  };

  // Filter data that actually belongs to this stage (exclude hidden orders)
  const stageData = useMemo(() => {
    return data.filter(lc => {
      if (lc.daAn) return false;
      const pc = findPhanCong(lc);
      return pc !== undefined && pc !== null && (Array.isArray(pc) ? pc.length > 0 : true);
    });
  }, [data]);

  // Group by status (hỗ trợ kiểm tra đầy đủ các nhánh song song khi truyền getTransferCheckPCs)
  const getStageCompletionPCs = (lc: LenhCat) => {
    if (getTransferCheckPCs) {
      const checkList = getTransferCheckPCs(lc);
      if (Array.isArray(checkList) && checkList.length > 0) return checkList;
    }
    return findPhanCong(lc);
  };

  const dangLamList = useMemo(() => {
    return stageData.filter(lc => {
      const pc = getStageCompletionPCs(lc);
      if (!pc || (Array.isArray(pc) && pc.length === 0)) return false;
      return !isOrderStageCompleted(lc, pc);
    });
  }, [stageData]);

  const hoanThanhList = useMemo(() => {
    return stageData.filter(lc => {
      const pc = getStageCompletionPCs(lc);
      if (!pc || (Array.isArray(pc) && pc.length === 0)) return false;
      return isOrderStageCompleted(lc, pc);
    });
  }, [stageData]);

  const currentList = activeTab === "dang_lam" ? dangLamList : hoanThanhList;

  // Thu thập danh sách Loại SP xuất hiện trong dữ liệu
  const danhSachLoaiSP = useMemo(() => {
    const set = new Set<string>();
    stageData.forEach(lc => {
      if (lc.loaiSP) set.add(lc.loaiSP);
    });
    return Array.from(set);
  }, [stageData]);

  // Thu thập danh sách Người phụ trách / Gia công nhận khâu này
  const danhSachGiaCong = useMemo(() => {
    const set = new Set<string>();
    stageData.forEach(lc => {
      const pc = findPhanCong(lc);
      if (Array.isArray(pc)) {
        pc.forEach((p: any) => {
          if (p?.nguoiTen && p.nguoiTen.trim()) {
            set.add(resolveTenNhanSu(p.nguoiTen.trim(), dsNhanSu));
          }
        });
      } else if (pc?.nguoiTen && pc.nguoiTen.trim()) {
        set.add(resolveTenNhanSu(pc.nguoiTen.trim(), dsNhanSu));
      }
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi"));
  }, [stageData, dsNhanSu]);

  // Helper to evaluate transfer readiness cleanly for both quick filters and buttons
  const canStageTransfer = (lc: LenhCat, pc: any, tt: TrangThaiCongDoan) => {
    if (!onTransferStageClick || !pc) return false;
    const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : [pc];
    return canStageTransferReady({ lc, stage, tt, checkPCs });
  };

  // Lọc và Sắp xếp kết hợp
  const filteredAndSortedList = useMemo(() => {
    let result = currentList.filter(lc => {
      if (stage === "cat" && activeTab === "dang_lam" && quickStatusFilter !== "ALL") {
        const pcCat = findPhanCong(lc);
        const tt = resolveToCatStageStatus(lc, pcCat);
        const catMetrics = computeToCatMetrics(lc, pcCat);
        const canTransfer = canStageTransfer(lc, pcCat, tt);
        if (
          !matchesToCatQuickFilter(quickStatusFilter as ToCatQuickFilterKey, {
            tt,
            canTransfer,
            emptyColorNamesCount: catMetrics.emptyColorNamesCount,
          })
        ) {
          return false;
        }
      }
      if (stage === "in-theu" && activeTab === "dang_lam" && quickStatusFilter !== "ALL") {
        const inTheuPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : (lc.phanCong || []).filter(isInTheuStage);
        const metrics = computeInTheuMetrics(lc, inTheuPCs);
        const pc = findPhanCong(lc);
        const canTransfer = canStageTransfer(lc, pc, metrics.tt);
        if (
          !matchesInTheuQuickFilter(quickStatusFilter as InTheuQuickFilterKey, {
            tt: metrics.tt,
            canTransfer,
            hasMissingLogo: metrics.hasMissingLogo,
          })
        ) {
          return false;
        }
      }

      // 1. Tìm kiếm theo từ khóa (Mã LC, Mã SP, Tên SP, Tên gia công, Tên màu)
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchId = (lc.id || "").toLowerCase().includes(q);
        const matchMaSP = (lc.maSP || "").toLowerCase().includes(q);
        const matchTenSP = (lc.tenSP || "").toLowerCase().includes(q);
        
        const pc = findPhanCong(lc);
        const nguoiTenStr = (Array.isArray(pc) 
          ? pc.map((p: any) => p?.nguoiTen || "").join(" ") 
          : (pc?.nguoiTen || "")
        ).toLowerCase();
        const matchGiaCong = nguoiTenStr.includes(q);

        const matchMau = (lc.dsMau || []).some(m => 
          (m.ten || "").toLowerCase().includes(q) || 
          (m.maSKU || "").toLowerCase().includes(q)
        );

        if (!matchId && !matchMaSP && !matchTenSP && !matchGiaCong && !matchMau) {
          return false;
        }
      }

      // 2. Lọc theo Phân loại sản phẩm
      if (selectedLoaiSP !== "ALL" && lc.loaiSP !== selectedLoaiSP) {
        return false;
      }

      // 3. Lọc theo Tên đơn vị gia công / Người phụ trách
      if (selectedGiaCong !== "ALL") {
        const pc = findPhanCong(lc);
        const rawNames: string[] = Array.isArray(pc)
          ? pc.map((p: any) => (p?.nguoiTen || "").trim())
          : [(pc?.nguoiTen || "").trim()];
        const resolvedNames = rawNames.map(n => resolveTenNhanSu(n, dsNhanSu));
        const allCandidates = [...rawNames, ...resolvedNames].filter(Boolean);
        const match = allCandidates.some(c => c === selectedGiaCong || c.toLowerCase() === selectedGiaCong.toLowerCase());
        if (!match) {
          return false;
        }
      }

      return true;
    });

    // 4. Sắp xếp
    result = [...result].sort((a, b) => {
      if (sortBy === "id_desc") {
        return b.id.localeCompare(a.id, undefined, { numeric: true });
      }
      if (sortBy === "id_asc") {
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      }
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
      if (sortBy === "sl_desc") {
        return (b.tongSL || 0) - (a.tongSL || 0);
      }
      if (sortBy === "sl_asc") {
        return (a.tongSL || 0) - (b.tongSL || 0);
      }
      return 0;
    });

    return result;
  }, [currentList, searchTerm, selectedLoaiSP, selectedGiaCong, sortBy, stage, activeTab, quickStatusFilter]);

  const quickFilterChips = useMemo(() => {
    if (activeTab !== "dang_lam") return null;
    if (stage === "cat") {
      let choNhan = 0;
      let dangCat = 0;
      let sanSangChuyen = 0;
      let thieuTenMau = 0;
      currentList.forEach((lc) => {
        const pcCat = findPhanCong(lc);
        const tt = resolveToCatStageStatus(lc, pcCat);
        const m = computeToCatMetrics(lc, pcCat);
        const canTransfer = canStageTransfer(lc, pcCat, tt);
        if (tt === "cho_giao") choNhan++;
        else if (tt === "dang_lam" && canTransfer) sanSangChuyen++;
        else if (tt === "dang_lam") dangCat++;
        if (m.emptyColorNamesCount > 0) thieuTenMau++;
      });
      return [
        { key: "ALL" as const, label: "Tất cả", count: currentList.length, activeClass: "bg-slate-800 text-white border-slate-800" },
        { key: "cho_nhan" as const, label: "Chờ nhận việc", count: choNhan, activeClass: "bg-sky-600 text-white border-sky-600" },
        { key: "dang_cat" as const, label: "Đang cắt", count: dangCat, activeClass: "bg-amber-600 text-white border-amber-600" },
        { key: "san_sang_chuyen" as const, label: "Đủ màu · Chờ chuyển", count: sanSangChuyen, activeClass: "bg-emerald-600 text-white border-emerald-600" },
        ...(thieuTenMau > 0
          ? [{ key: "thieu_ten_mau" as const, label: "Thiếu tên màu", count: thieuTenMau, activeClass: "bg-rose-600 text-white border-rose-600" }]
          : []),
      ];
    }
    if (stage === "in-theu") {
      let choNhan = 0;
      let dangLam = 0;
      let sanSangChuyen = 0;
      let thieuMauIn = 0;
      currentList.forEach((lc) => {
        const inTheuPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : (lc.phanCong || []).filter(isInTheuStage);
        const metrics = computeInTheuMetrics(lc, inTheuPCs);
        const pc = findPhanCong(lc);
        const canTransfer = canStageTransfer(lc, pc, metrics.tt);
        if (metrics.tt === "cho_giao") choNhan++;
        else if (metrics.tt === "dang_lam" && canTransfer) sanSangChuyen++;
        else if (metrics.tt === "dang_lam") dangLam++;
        if (metrics.hasMissingLogo) thieuMauIn++;
      });
      return [
        { key: "ALL" as const, label: "Tất cả", count: currentList.length, activeClass: "bg-slate-800 text-white border-slate-800" },
        { key: "cho_nhan" as const, label: "Chờ nhận hàng", count: choNhan, activeClass: "bg-purple-600 text-white border-purple-600" },
        { key: "dang_lam" as const, label: "Đang làm", count: dangLam, activeClass: "bg-amber-600 text-white border-amber-600" },
        { key: "san_sang_chuyen" as const, label: "Đủ màu · Chờ chuyển May", count: sanSangChuyen, activeClass: "bg-emerald-600 text-white border-emerald-600" },
        ...(thieuMauIn > 0
          ? [{ key: "thieu_mau_in" as const, label: "Chưa có mẫu In/Thêu", count: thieuMauIn, activeClass: "bg-orange-600 text-white border-orange-600" }]
          : []),
      ];
    }
    return null;
  }, [currentList, stage, activeTab]);

  const hasActiveFilters = searchTerm !== "" || selectedLoaiSP !== "ALL" || selectedGiaCong !== "ALL" || quickStatusFilter !== "ALL" || sortBy !== "id_desc";

  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedLoaiSP("ALL");
    setSelectedGiaCong("ALL");
    setQuickStatusFilter("ALL");
    setSortBy("id_desc");
  };

  const isExtraTabActive = useMemo(() => {
    return extraTabs?.some((t) => t.key === activeTab) ?? false;
  }, [extraTabs, activeTab]);

  const activeExtraTab = useMemo(() => {
    return extraTabs?.find((t) => t.key === activeTab);
  }, [extraTabs, activeTab]);

  const effectiveDeleteClick = (lc: LenhCat) => {
    if (onDeleteClick) {
      onDeleteClick(lc);
      return;
    }
    const label = lc.id + (lc.tenSP ? ` (${lc.tenSP})` : "");
    if (confirm(`Bạn có chắc chắn muốn xoá lệnh cắt ${label}?\nHành động này sẽ xóa dữ liệu trên hệ thống và không thể hoàn tác.`)) {
      xoaLenhCat(lc.id, currentUser);
      toast.success(`Đã xoá lệnh cắt ${lc.id}`);
    }
  };

  const getStageMetrics = (lc: LenhCat) => {
    const pc = findPhanCong(lc);
    const inTheuPCs =
      stage === "in-theu"
        ? (getTransferCheckPCs ? getTransferCheckPCs(lc) : (lc.phanCong || []).filter(isInTheuStage))
        : [];
    const inTheuMetrics =
      stage === "in-theu" ? computeInTheuMetrics(lc, inTheuPCs.length > 0 ? inTheuPCs : (pc ? [pc] : [])) : null;
    const rawTT = pc?.trangThaiCD as any;
    const tt: TrangThaiCongDoan =
      stage === "cat"
        ? resolveToCatStageStatus(lc, pc)
        : inTheuMetrics
          ? inTheuMetrics.tt
          : rawTT === "dang_lam" || rawTT === "hoan_thanh" || rawTT === "cho_qc" || rawTT === "co_loi" || rawTT === "cho_giao"
            ? rawTT
            : rawTT === "chua_bat_dau"
              ? "cho_giao"
              : (lc.trangThai === "HoanThanh" ? "hoan_thanh" : lc.trangThai === "DangCat" ? "dang_lam" : "cho_giao");
    const catMetrics = computeToCatMetrics(lc, stage === "cat" ? pc : undefined);
    const slCatThucTe = catMetrics.slCatThucTe;
    let slHoanThanh = inTheuMetrics
      ? inTheuMetrics.slHoanThanh
      : (pc?.soLuongHoanThanh ?? (pc?.trangThaiCD === "hoan_thanh" ? (pc?.soLuong || slCatThucTe) : 0));
    let slLoi = inTheuMetrics ? inTheuMetrics.slLoi : (pc?.soLuongLoi || 0);
    if (stage === "qc" && pc?.trangThaiCD !== "hoan_thanh" && slHoanThanh === 0) {
      const mayStages = (lc.phanCong || []).filter((p: any) => isMayStage(p));
      if (mayStages.length > 0) {
        const mayCounts = mayStages.map((m: any) => m.soLuongHoanThanh ?? 0).filter((n: number) => n > 0);
        if (mayCounts.length > 0) slHoanThanh = Math.min(...mayCounts);
        slLoi = mayStages.reduce((s: number, m: any) => s + (m.soLuongLoi || 0), 0);
      }
    }
    return { pc, tt, slCatThucTe, slHoanThanh, slLoi };
  };

  const handleDefaultBlockedTransfer = async (lc: LenhCat, blocker: StageTransferBlocker) => {
    if (onTransferBlockedClick) {
      onTransferBlockedClick(lc, blocker);
      return;
    }
    if (!blocker.canAutoSyncMissingUpstream || !blocker.upstreamPC) {
      toast.error(blocker.reason, { duration: 7000 });
      return;
    }
    const msg =
      `${blocker.reason}\n\n` +
      `Khâu trước (${blocker.upstreamPC.tenCongDoan}) hiện đang bỏ trống ${blocker.missingColorIndices.length} màu (${blocker.missingColorNames.join(", ")}), trong khi khâu hiện tại đã nhập đủ ${blocker.enteredSum.toLocaleString("vi-VN")} SP.\n\n` +
      `• Bấm OK để đồng bộ bổ sung ${blocker.missingColorIndices.length} màu thiếu vào ${blocker.upstreamPC.tenCongDoan} (${blocker.upstreamCurrentTotal.toLocaleString("vi-VN")} → ${blocker.upstreamAfterSyncTotal.toLocaleString("vi-VN")} SP) và chuyển ngay sang ${blocker.nextLabel}.\n` +
      `• Bấm Hủy nếu anh muốn quay lại ${blocker.upstreamPC.tenCongDoan} để tự nhập tay.`;
    if (!window.confirm(msg)) return;

    const syncedLc = syncMissingUpstreamColorsForTransfer({
      lc,
      upstreamPC: blocker.upstreamPC,
      currentPC: blocker.pc,
    });
    const syncedCurrentPc = syncedLc.phanCong?.find((p) => p.id === blocker.pc.id) || blocker.pc;
    const nextStatus: TrangThaiCongDoan = stage === "may" ? "cho_qc" : "hoan_thanh";
    const plan = prepareStageTransfer({
      lc: syncedLc,
      pc: syncedCurrentPc,
      nextStatus,
      userName: currentUser?.name,
      confirmFn: () => true,
    });
    if (!plan.ok || !plan.patchData) {
      toast.error(plan.error || "Chưa thể chuyển khâu sau khi đồng bộ.", { duration: 6000 });
      return;
    }
    const nextPhanCong = (syncedLc.phanCong || []).map((p) =>
      p.id === syncedCurrentPc.id ? { ...p, ...plan.patchData } : p
    );
    try {
      await suaLenhCat(
        lc.id,
        {
          dsMau: syncedLc.dsMau,
          phanCong: nextPhanCong,
          ...(syncedLc.tongSLThucTe !== undefined ? { tongSLThucTe: syncedLc.tongSLThucTe } : {}),
        },
        currentUser
      );
      toast.success(
        `✅ Đã bổ sung ${blocker.upstreamPC.tenCongDoan} (${blocker.upstreamAfterSyncTotal.toLocaleString("vi-VN")} SP) và chuyển ${blocker.pc.tenCongDoan} → ${blocker.nextLabel}!`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể đồng bộ và chuyển khâu.");
    }
  };

  const cardActionsValue: StageCardActions = {
    stage,
    getTransferCheckPCs,
    onActionClick,
    onNhapSLClick: (lc) => {
      if (onTyLeClick) {
        onTyLeClick(lc);
        return;
      }
      if (!onColorClick) return;
      const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : undefined;
      const missingInfo = stage === "qc" ? null : getStageMissingSupplementInfo(lc, checkPCs);
      const progress = computeStageColorEntryProgress({ lc, stage, checkPCs });
      const targetIdx =
        missingInfo && missingInfo.firstMissingIdx >= 0
          ? missingInfo.firstMissingIdx
          : progress.firstUnenteredIdx >= 0
          ? progress.firstUnenteredIdx
          : 0;
      const targetMau = lc.dsMau?.[targetIdx] || lc.dsMau?.[0];
      if (targetMau) onColorClick(lc, targetMau, targetIdx);
    },
    onReceiveStageClick,
    canReceiveStage: (lc) => {
      if (!onReceiveStageClick || stage === "lenh-cat" || stage === "hoan-thien" || stage === "qc") return false;
      return getStageMetrics(lc).tt === "cho_giao";
    },
    onTransferStageClick,
    canShowTransferButton: (lc) => {
      const { pc, tt } = getStageMetrics(lc);
      return canStageTransfer(lc, pc, tt);
    },
    getTransferBlockerForOrder: (lc) => {
      const { pc, tt } = getStageMetrics(lc);
      const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : (pc ? [pc] : undefined);
      return getStageTransferBlocker({ lc, stage, tt, checkPCs });
    },
    onTransferBlockedClick: (lc, blocker) => {
      void handleDefaultBlockedTransfer(lc, blocker);
    },
    getNextStageLabel: (lc) => {
      const { pc } = getStageMetrics(lc);
      return pc ? congDoanKeTiep(lc, pc)?.label : undefined;
    },
    extraActionLabel,
    onExtraActionClick,
    onToggleHideClick,
    onDeleteClick: effectiveDeleteClick,
  };

  const cardSummary = useMemo(() => {
    let tongKeHoach = 0;
    let tongDat = 0;
    let tongLoi = 0;
    filteredAndSortedList.forEach(lc => {
      tongKeHoach += (lc.tongSL || 0);
      const m = getStageMetrics(lc);
      tongDat += (stage === "cat" ? m.slCatThucTe : m.slHoanThanh);
      tongLoi += (m.slLoi || 0);
    });
    const tyLe = tongKeHoach > 0 ? Math.round((tongDat / tongKeHoach) * 100) : 0;
    return { tongKeHoach, tongDat, tongLoi, tyLe };
  }, [filteredAndSortedList, stage]);

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 overflow-x-hidden">
      {/* ===== BỘ ĐIỀU KHIỂN & BỘ LỌC CHUẨN ERP ===== */}
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-sm p-3 sm:p-3.5 space-y-2.5 sm:space-y-3">
        {/* Hàng 1: Tabs Trạng thái và Toggle View (Mặc định Dạng Danh Sách) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
          <TabBar 
            tabs={[
              { key: "dang_lam", label: "Đang chờ / Làm", count: dangLamList.length },
              { key: "hoan_thanh", label: "Hoàn thành", count: hoanThanhList.length },
              ...(extraTabs?.map((t) => ({ key: t.key, label: t.label, count: t.count, icon: t.icon })) || [])
            ]}
            active={activeTab}
            onChange={(k) => setActiveTab(k)}
          />
          
          {/* Toggle [ Dạng Danh Sách ] (Mặc định) ⇋ [ Dạng Thẻ ] */}
          {!isExtraTabActive && (
            <div className="grid grid-cols-2 sm:inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 shadow-2xs w-full sm:w-auto shrink-0">
              <button 
                type="button"
                onClick={() => handleSetViewMode("list")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[34px] transition-all cursor-pointer ${viewMode === "list" ? "bg-teal-700 text-white shadow-xs" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"}`}
                title="Xem danh sách dạng dòng tối ưu"
              >
                <List className="w-3.5 h-3.5 shrink-0" /> Dạng Danh Sách
              </button>
              <button 
                type="button"
                onClick={() => handleSetViewMode("card")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[34px] transition-all cursor-pointer ${viewMode === "card" ? "bg-teal-700 text-white shadow-xs" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"}`}
                title="Xem danh sách dạng thẻ trực quan"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> Dạng Thẻ
              </button>
            </div>
          )}
        </div>

        {/* Hàng 2: Thanh tìm kiếm và các bộ lọc đa tiêu chí */}
        {!isExtraTabActive && (
          <>
            {quickFilterChips && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile flex-nowrap sm:flex-wrap pt-1.5 border-t border-slate-100">
                {quickFilterChips.map((chip) => {
                  const isActive = quickStatusFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setQuickStatusFilter(chip.key)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? `${chip.activeClass} shadow-2xs`
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span className={`font-mono text-[11px] px-1.5 py-0.2 rounded-md ${isActive ? "bg-white/20 text-white" : "bg-white text-slate-700 border border-slate-200"}`}>
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-12 gap-2 pt-1.5 border-t border-slate-100">
          {/* 1. Ô tìm kiếm Mã SP, Mã Lệnh, Tên SP */}
          <div className="col-span-2 lg:col-span-5 relative">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm mã SP (M01), mã lệnh (LC-...), màu..."
                className="w-full pl-9 pr-8 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium placeholder:text-slate-400 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 2. Dropdown Phân loại sản phẩm */}
          <div className="col-span-1 lg:col-span-3 relative">
            <div className="relative flex items-center">
              <Layers className="w-3.5 h-3.5 text-teal-600 absolute left-2.5 sm:left-3 pointer-events-none" />
              <select
                value={selectedLoaiSP}
                onChange={(e) => setSelectedLoaiSP(e.target.value)}
                className="w-full pl-8 pr-6 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer truncate"
              >
                <option value="ALL">Loại SP ({danhSachLoaiSP.length})</option>
                {danhSachLoaiSP.map((loai) => (
                  <option key={loai} value={loai}>
                    {LOAI_SP_LABELS[loai as keyof typeof LOAI_SP_LABELS] || loai}
                  </option>
                ))}
              </select>
              <div className="absolute right-2 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>
          </div>

          {/* 3. Dropdown Người phụ trách */}
          <div className="col-span-1 lg:col-span-2 relative">
            <div className="relative flex items-center">
              <User className="w-3.5 h-3.5 text-indigo-600 absolute left-2.5 sm:left-3 pointer-events-none" />
              <select
                value={selectedGiaCong}
                onChange={(e) => setSelectedGiaCong(e.target.value)}
                className="w-full pl-8 pr-6 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer truncate"
              >
                <option value="ALL">Phụ trách ({danhSachGiaCong.length})</option>
                {danhSachGiaCong.map((gc) => (
                  <option key={gc} value={gc}>
                    {gc}
                  </option>
                ))}
              </select>
              <div className="absolute right-2 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>
          </div>

          {/* 4. Dropdown Sắp xếp theo mã mới nhất / cũ nhất */}
          <div className="col-span-2 lg:col-span-2 relative">
            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-3 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer"
              >
                <option value="id_desc">Mã mới nhất ↓</option>
                <option value="id_asc">Mã cũ nhất ↑</option>
                <option value="deadline_asc">Hạn giao gần nhất</option>
                <option value="deadline_desc">Hạn giao xa nhất</option>
                <option value="sl_desc">Số lượng nhiều nhất</option>
                <option value="sl_asc">Số lượng ít nhất</option>
              </select>
              <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>
          </div>
        </div>

        {/* Dòng tóm tắt trạng thái bộ lọc & nút reset */}
        <div className="flex items-center justify-between flex-wrap gap-2 pt-1 text-xs text-slate-500">
          <div className="flex items-center gap-2 flex-wrap">
            <span>
              Tìm thấy: <b className="text-teal-700 font-mono text-sm">{filteredAndSortedList.length}</b> / {currentList.length} lệnh
            </span>
            {hasActiveFilters && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                <Filter className="w-3 h-3" /> Đang lọc kết quả
              </span>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-bold transition-colors"
            >
              <RotateCcw className="w-3 h-3" /> Đặt lại bộ lọc
            </button>
          )}
        </div>
          </>
        )}
      </div>

      {/* ===== HIỂN THỊ DỮ LIỆU ===== */}
      {isExtraTabActive ? (
        activeExtraTab?.content
      ) : filteredAndSortedList.length === 0 ? (
        <div className="text-center py-16 text-slate-400 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
            <Search className="w-6 h-6" />
          </div>
          <div className="font-bold text-slate-700">{emptyMessage}</div>
          {hasActiveFilters ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">Không có lệnh sản xuất nào khớp với điều kiện tìm kiếm hoặc bộ lọc hiện tại.</p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 text-teal-700 border border-teal-200 rounded-xl text-xs font-bold hover:bg-teal-100 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Xóa bộ lọc tìm kiếm
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Chưa có lệnh nào ở trạng thái này</p>
          )}
        </div>
      ) : (
        viewMode === "card" ? (
          <StageCardActionsContext.Provider value={cardActionsValue}>
            <div className="space-y-4">
              {filteredAndSortedList.map(lc => (
                <div key={lc.id}>
                  {renderCard(lc)}
                </div>
              ))}

              {/* Dòng tổng kết đồng bộ với Dạng Danh Sách */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-slate-800">
                <span className="uppercase tracking-wider font-black text-slate-700">
                  Tổng cộng ({filteredAndSortedList.length} lệnh sản xuất)
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Kế hoạch: <b className="font-mono font-black text-sm text-slate-800">{cardSummary.tongKeHoach.toLocaleString()} SP</b>
                  </span>
                  <span>
                    {stage === "cat" ? "Cắt TT" : "SL Đạt"}: <b className="font-mono font-black text-sm text-emerald-800">{cardSummary.tongDat.toLocaleString()} SP</b>
                  </span>
                  <span>
                    Lỗi / Hụt: <b className={`font-mono font-black text-sm ${cardSummary.tongLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>{cardSummary.tongLoi > 0 ? `-${cardSummary.tongLoi.toLocaleString()} SP` : "0 SP"}</b>
                  </span>
                  <span>
                    Tiến độ: <b className="font-mono font-black text-teal-700">{cardSummary.tyLe}%</b>
                  </span>
                </div>
              </div>
            </div>
          </StageCardActionsContext.Provider>
        ) : (
          <LenhCatTableView
            stage={stage}
            list={filteredAndSortedList}
            onColorClick={onColorClick}
            onTyLeClick={onTyLeClick}
            onGiaCongClick={onGiaCongClick}
            onActionClick={onActionClick}
            onDeleteClick={effectiveDeleteClick}
            onToggleHideClick={onToggleHideClick}
            onReceiveStageClick={onReceiveStageClick}
            onTransferStageClick={onTransferStageClick}
            onTransferBlockedClick={(lc, blocker) => { void handleDefaultBlockedTransfer(lc, blocker); }}
            onRevertForwardClick={onRevertForwardClick}
            onResetToUnreceivedClick={onResetToUnreceivedClick}
            extraActionLabel={extraActionLabel}
            onExtraActionClick={onExtraActionClick}
            getTransferCheckPCs={getTransferCheckPCs}
            getStagePC={getStagePC || findPhanCong}
            hideExpandedColorSummary
            renderExpandedRow={(lc) => (
              <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-2xs">
                {renderCard(lc)}
              </div>
            )}
          />
        )
      )}

      {/* Modal chi tiết cho dạng bảng */}
      {selectedLc && (
        <ResponsiveModal 
          open={!!selectedLc} 
          onClose={() => setSelectedLc(null)} 
          title={`Chi tiết lệnh ${selectedLc.id}`}
        >
          <div className="p-4 md:p-6 bg-slate-50/50">
            {renderCard(selectedLc)}
          </div>
        </ResponsiveModal>
      )}
    </div>
  );
}
