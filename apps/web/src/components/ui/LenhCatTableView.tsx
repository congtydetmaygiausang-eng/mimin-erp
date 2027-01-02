"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Scissors, Package, Calendar, CheckCircle2, Clock,
  AlertTriangle, AlertCircle, Eye, EyeOff, Users, ChevronDown, ChevronUp,
  Sparkles, ShieldCheck, Shirt, Palette, Wind, ClipboardList,
  ExternalLink, Layers, Printer, Edit2, Building2, UserCheck, CheckSquare, List, Maximize2, User,
  Trash2, ArrowRight, Play, Copy, UsersRound, Calculator, Wallet, Search, RotateCcw, MessageSquare
} from "lucide-react";
import { LenhCatCommentPanel } from "./LenhCatCommentPanel";
import { useLenhCatComments } from "@/lib/use-lenh-cat-comments";
import { canRevertForwardToLenhCat, hasLenhCatDeductedStock } from "@/lib/lenh-cat-stock-sync";
import { canResetToCatToUnreceived } from "@/lib/to-cat-logic";
import { RowActionMenu, type RowActionMenuItem } from "./RowActionMenu";
import ImageLightbox from "@/components/ui/ImageLightbox";
import type { LenhCat, MauVai, CongDoanItem, TrangThaiCongDoan, TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";
import { useLenhCat, LOAI_SP_LABELS, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, TRANG_THAI_LC_LABELS, TRANG_THAI_LC_STYLE, detectLoaiSP } from "@/lib/data/lenh-cat-store";
import { BrandLogoBadge } from "./BrandLogoBadge";
import { formatVND } from "@/lib/data/real-data";
import { congDoanKeTiep, laHangBo, sanSangChoCongDoan, tongHopChuyenKhauTheoMau } from "@/lib/data/cong-doan-helper";
import { isInTheuStage, isMayStage, isUiStage } from "@/lib/production-stage-order";
import { resolveEffectiveStageStatus } from "@/lib/lenh-cat-complete";
import {
  canStageTransferReady,
  getStageMissingSupplementInfo,
  getStageTransferBlocker,
  type StageMissingSupplementInfo,
  type StageTransferBlocker,
} from "@/lib/stage-transition";
import { BoWaitingReminderButton } from "./BoWaitingReminderButton";
import {
  buildBoComponentTableCards,
  resolveInTheuScopeSummary,
  summarizeBoMayBranches,
  summarizeBoQcBranches,
  type BoComponentTableCardItem,
} from "@/lib/bo-delivery-status";
import {
  BoBranchMobileCardPair,
  BoBranchStatusBadge,
  BoComponentPill,
} from "./BoComponentCards";
import { useSession } from "@/components/session-provider";
import { toast } from "sonner";
import { useNhanSu, resolveTenNhanSu } from "@/lib/data/nhan-su-store";
import { DateDisplay } from "./DateDisplay";
import { inPhieuLenhCatA4 } from "@/lib/phieu-lenh-cat-print";
import ChonPhieuInModal from "./ChonPhieuInModal";
import { LenhCatSummaryModal, type LenhCatSummaryView } from "@/app/(main)/lenh-cat/components/LenhCatSummaryModal";
import { resolveInTheuCellState } from "@/lib/in-theu-display";
import { computeToCatMetrics, resolveToCatStageStatus } from "@/lib/to-cat-logic";
import { computeInTheuMetrics } from "@/lib/in-theu-logic";
import type { LenhCatMaterialShortageSummary } from "@/lib/lenh-cat-material-alert";
import {
  computeLenhCatFabricKg,
  getLenhCatStatusSelectClasses,
  resolveLoaiSPInfo,
  summarizeFilteredLenhCatProduction,
  summarizeLenhCatWorkflowProgress,
} from "@/lib/lenh-cat-list-helpers";
import { computeStageColorEntryProgress, type StageColorProgressSummary } from "@/lib/stage-color-progress";
import { StageTimelineCell } from "./StageTimelineCell";

export type StageKey =
  | "lenh-cat"
  | "cat"
  | "in-theu"
  | "may"
  | "qc"
  | "khuy-nut"
  | "ui"
  | "dong-goi"
  | "hoan-thien";

interface Props {
  stage: StageKey;
  list: LenhCat[];
  onColorClick?: (lc: LenhCat, mau: MauVai, mauIdx?: number) => void;
  onTyLeClick?: (lc: LenhCat) => void;
  onGiaCongClick?: (lc: LenhCat, type?: "ao" | "quan") => void;
  onActionClick?: (lc: LenhCat) => void;
  onDuplicateClick?: (lc: LenhCat) => void;
  onChangeStatusClick?: (lc: LenhCat, tt: TrangThaiLenhCat) => void;
  onDeleteClick?: (lc: LenhCat) => void;
  onToggleHideClick?: (lc: LenhCat) => void;
  onReceiveStageClick?: (lc: LenhCat) => void;
  onTransferStageClick?: (lc: LenhCat) => void;
  onTransferBlockedClick?: (lc: LenhCat, blocker: StageTransferBlocker) => void;
  onRevertForwardClick?: (lc: LenhCat) => void;
  onResetToUnreceivedClick?: (lc: LenhCat) => void;
  onDeductStockClick?: (lc: LenhCat) => void;
  onRefundStockClick?: (lc: LenhCat) => void;
  extraActionLabel?: string;
  onExtraActionClick?: (lc: LenhCat) => void;
  getTransferCheckPCs?: (lc: LenhCat) => any[];
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: (checked: boolean) => void;
  getStagePC?: (lc: LenhCat) => any;
  renderExpandedRow?: (lc: LenhCat) => React.ReactNode;
  hideExpandedColorSummary?: boolean;
  materialShortagesById?: Record<string, LenhCatMaterialShortageSummary>;
}

function MaterialShortageAlertBadge({
  lcId,
  shortage,
}: {
  lcId: string;
  shortage?: LenhCatMaterialShortageSummary;
}) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placement: "bottom" | "top" }>({
    top: 0,
    left: 0,
    placement: "bottom",
  });

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const tooltipWidth = 400;
    const itemCount = shortage?.allItems?.length || shortage?.items.length || 1;
    const estimatedHeight = Math.min(360, 88 + itemCount * 36);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: "bottom" | "top" = spaceBelow >= estimatedHeight || spaceBelow >= rect.top ? "bottom" : "top";
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - tooltipWidth - 12));
    const top = placement === "bottom" ? rect.bottom + 6 : rect.top - 6;
    setPos({ top, left, placement });
  };

  useEffect(() => {
    if (!pinned) return;
    const onDocClick = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
        const portalEl = document.getElementById(`material-tooltip-${lcId}`);
        if (portalEl && portalEl.contains(e.target as Node)) return;
        setPinned(false);
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      const portalEl = document.getElementById(`material-tooltip-${lcId}`);
      if (portalEl && e.target instanceof Node && portalEl.contains(e.target)) return;
      updatePosition();
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pinned, lcId]);

  const displayItems =
    shortage?.allItems && shortage.allItems.length > 0
      ? shortage.allItems
      : shortage?.items || [];

  if (!shortage || (!shortage.hasShortage && displayItems.length === 0)) return null;

  const isVisible = open || pinned;
  const vaiItems = displayItems.filter((i) => i.nhom === "vai");
  const boItems = displayItems.filter((i) => i.nhom === "bo");
  const nvtItems = displayItems.filter((i) => i.nhom === "nvt");
  const shortVai = vaiItems.filter((i) => i.isShortage).length;
  const shortBo = boItems.filter((i) => i.isShortage).length;
  const shortNvt = nvtItems.filter((i) => i.isShortage).length;

  const groupSummary = shortage.hasShortage
    ? [
        shortVai > 0 ? `${shortVai} vải` : "",
        shortBo > 0 ? `${shortBo} bo` : "",
        shortNvt > 0 ? `${shortNvt} phụ liệu` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "Đủ tồn kho";

  const formatMatQty = (val: number, dvt?: string) =>
    new Intl.NumberFormat("vi-VN", {
      maximumFractionDigits: dvt?.toLowerCase() === "kg" ? 3 : 2,
    }).format(val);

  const tongVaiLabel = formatMatQty(shortage.tongVaiCanKg || 0, "kg");

  const tooltipNode =
    isVisible && typeof document !== "undefined"
      ? createPortal(
          <div
            id={`material-tooltip-${lcId}`}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              transform: pos.placement === "top" ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className={`w-[400px] max-w-[calc(100vw-24px)] rounded-xl border bg-white/98 backdrop-blur-md shadow-2xl p-3 text-left ${
              shortage.hasShortage ? "border-amber-200" : "border-emerald-200"
            } ${pinned ? "pointer-events-auto" : "pointer-events-none"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                {shortage.hasShortage ? (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                ) : (
                  <Package className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span>Vật tư lệnh ({lcId})</span>
              </div>
              <div className="flex items-center gap-1">
                {shortage.tongVaiCanKg > 0 && (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                    Vải: {tongVaiLabel} kg
                  </span>
                )}
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                    shortage.hasShortage
                      ? "bg-amber-50 text-amber-800 border-amber-200/80"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  }`}
                >
                  {shortage.hasShortage ? `Thiếu: ${groupSummary}` : "Đủ tồn kho"}
                </span>
              </div>
            </div>
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-0.5 text-[11px]">
              {[
                {
                  label: `Vải (${vaiItems.length} mã${shortage.tongVaiCanKg > 0 ? ` · ${tongVaiLabel} kg` : ""})`,
                  list: vaiItems,
                  badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
                },
                {
                  label: `Bo cổ (${boItems.length})`,
                  list: boItems,
                  badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
                },
                {
                  label: `Nguyên vật tư / Phụ liệu (${nvtItems.length})`,
                  list: nvtItems,
                  badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
                },
              ]
                .filter((g) => g.list.length > 0)
                .map((group) => (
                  <div key={group.label} className="space-y-1">
                    <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border ${group.badgeClass}`}>
                      {group.label}
                    </span>
                    <ul className="space-y-1 pl-1">
                      {group.list.map((item, idx) => (
                        <li key={`${item.sku || item.tenVT}-${idx}`} className="text-slate-700 leading-snug">
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0">
                              • <span className="font-semibold text-slate-900">{item.tenVT}</span>
                              {item.sku ? <span className="font-mono text-[10px] text-slate-500"> ({item.sku})</span> : null}
                            </span>
                            <span className="font-mono font-bold text-[10.5px] text-slate-800 shrink-0 tabular-nums">
                              {formatMatQty(item.canDung, item.dvt)} {item.dvt}
                            </span>
                          </div>
                          <div
                            className={`text-[10px] font-medium pl-2.5 tabular-nums ${
                              item.isShortage ? "text-rose-600" : "text-emerald-700"
                            }`}
                          >
                            {item.conCan <= 0
                              ? `Đã xuất đủ ${formatMatQty(item.canDung, item.dvt)} ${item.dvt}`
                              : !item.isShortage
                              ? `Đủ tồn kho (Cần ${formatMatQty(item.conCan, item.dvt)}, tồn ${formatMatQty(item.tonKho, item.dvt)} ${item.dvt})`
                              : item.matchedInKho
                              ? `Thiếu ${formatMatQty(item.thieu, item.dvt)} ${item.dvt} (Cần ${formatMatQty(item.conCan, item.dvt)}, tồn ${formatMatQty(item.tonKho, item.dvt)})`
                              : `Chưa có trong kho (Cần ${formatMatQty(item.conCan, item.dvt)} ${item.dvt})`}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
            {!pinned && displayItems.length > 5 && (
              <div className="mt-1.5 pt-1 border-t border-slate-100 text-[9.5px] text-slate-400 text-center">
                Bấm vào icon để ghim &amp; cuộn xem đủ vật tư
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={
          shortage.hasShortage
            ? `Cảnh báo thiếu ${groupSummary} cho lệnh ${lcId}`
            : `Xem vật tư lệnh ${lcId} (Tổng vải ${tongVaiLabel} kg)`
        }
        onMouseEnter={() => {
          updatePosition();
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (!pinned) setOpen(false);
        }}
        onFocus={() => {
          updatePosition();
          setOpen(true);
        }}
        onBlur={() => {
          if (!pinned) setOpen(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          updatePosition();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        className={`w-[18px] h-[18px] rounded-full border inline-flex items-center justify-center shrink-0 transition-colors cursor-help ${
          shortage.hasShortage
            ? "bg-amber-50/90 hover:bg-amber-100 text-amber-600 border-amber-200/90"
            : "bg-emerald-50/90 hover:bg-emerald-100 text-emerald-700 border-emerald-200/90"
        }`}
      >
        {shortage.hasShortage ? (
          <AlertCircle className="w-3 h-3" />
        ) : (
          <Package className="w-3 h-3" />
        )}
      </button>
      {tooltipNode}
    </>
  );
}

export function resolveLenhCatImage(lc: LenhCat): string {
  // 1. Kiểm tra ảnh đại diện chính của lệnh cắt (loại trừ các file pdf/phiếu cắt)
  if (lc.hinhAnh && typeof lc.hinhAnh === "string" && !lc.hinhAnh.includes("/phieu-cat/")) {
    return lc.hinhAnh;
  }
  // 2. Tìm ảnh màu thật của lệnh cắt
  const colorImg = lc.dsMau?.find((m) => m.img && typeof m.img === "string" && !m.img.includes("/phieu-cat/"))?.img;
  if (colorImg) return colorImg;

  // 3. Hình mẫu in thêu nếu có
  if ((lc as any).hinhMauInTheu && typeof (lc as any).hinhMauInTheu === "string") {
    return (lc as any).hinhMauInTheu;
  }

  // 4. Fallback theo mã sản phẩm chuẩn (M01 -> M28, M288, M336, FCASA04, AAS02, v.v.)
  if (lc.maSP) {
    const clean = String(lc.maSP).trim().toUpperCase();
    return `/product-models/${clean}.png`;
  }

  return "";
}

export function resolveSpCode(lc: LenhCat): string {
  if (lc.maSP && typeof lc.maSP === "string" && lc.maSP.trim()) {
    return lc.maSP.trim();
  }
  if (lc.tenSP) {
    const match = lc.tenSP.match(/\b(M\d+|BPJ-[\w-]+|PBJ-[\w-]+|TINA-[\w-]+|[A-Z]{2,6}\d{1,4})\b/i);
    if (match) return match[0].toUpperCase();
  }
  return "";
}

export function isChuyenNhietOrder(lc?: Partial<LenhCat> | null, spCode?: string): boolean {
  if (!lc && !spCode) return false;
  const IN_CHUYEN_NHIET_CODES = new Set([
    "FCASA04", "AAS02", "AAS03", "KLAS17", "KLAS16", "DYAS04", 
    "HKAS5", "HKAS6", "KLAS14", "KLAS15", "NTAS4", "FCASA03", "NTAS5"
  ]);
  const code = (spCode || lc?.maSP || "").trim().toUpperCase();
  if (IN_CHUYEN_NHIET_CODES.has(code)) return true;
  if (lc?.ghiChuInTheu?.toLowerCase().includes("chuyển nhiệt")) return true;
  if (lc?.ghiChuInTheu?.toLowerCase().includes("chuyen nhiet")) return true;
  if (lc?.tenSP?.toLowerCase().includes("chuyển nhiệt")) return true;
  if (lc?.tenSP?.toLowerCase().includes("chuyen nhiet")) return true;
  if (Array.isArray(lc?.phanCong) && lc.phanCong.some((pc: any) => 
    pc?.nguoiMa === "GC-IN-004" || 
    pc?.tenCongDoan?.toLowerCase().includes("chuyển nhiệt") || 
    pc?.tenCongDoan?.toLowerCase().includes("chuyen nhiet")
  )) return true;
  return false;
}

// Tổng số lượng ĐÃ CẮT của riêng 1 màu — cùng nguyên tắc với slCatThucTe cấp lệnh cắt
// (ưu tiên slThucTe nhập tay, rồi tới tổng phanBoSize, cuối cùng fallback slDuKien).
export function getMauSlCat(mau: MauVai): number {
  if (mau.slThucTe) return mau.slThucTe;
  if (mau.phanBoSize && mau.phanBoSize.length > 0) {
    return mau.phanBoSize.reduce((s, b) => s + (b.sl || 0), 0);
  }
  return mau.slDuKien || 0;
}

export function getLoaiSPInfo(lc: Partial<LenhCat>): { label: string; style: string } {
  return resolveLoaiSPInfo(lc);
}

export function LenhCatListView({
  stage,
  list,
  onColorClick,
  onTyLeClick,
  onGiaCongClick,
  onActionClick,
  onDuplicateClick,
  onChangeStatusClick,
  onDeleteClick,
  onToggleHideClick,
  onReceiveStageClick,
  onTransferStageClick,
  onTransferBlockedClick,
  onRevertForwardClick,
  onResetToUnreceivedClick,
  onDeductStockClick,
  onRefundStockClick,
  extraActionLabel,
  onExtraActionClick,
  getTransferCheckPCs,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  getStagePC,
  renderExpandedRow,
  hideExpandedColorSummary = false,
  materialShortagesById,
}: Props) {
  const selectable = Boolean(selectedIds && onToggleSelect);
  const allSelected = selectable && list.length > 0 && list.every((lc) => selectedIds!.has(lc.id));
  const someSelected = selectable && list.some((lc) => selectedIds!.has(lc.id)) && !allSelected;
  const { xoaLenhCat } = useLenhCat();
  let currentUser: any = null;
  try {
    const session = useSession();
    currentUser = session?.user;
  } catch {}

  const handleDelete = (lc: LenhCat) => {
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

  const buildOrderRowMenuItems = (lc: LenhCat): RowActionMenuItem[] => {
    const items: RowActionMenuItem[] = [];
    if (onActionClick) {
      items.push({
        key: "edit",
        label: "Xem / Sửa lệnh",
        icon: <Edit2 className="w-3.5 h-3.5 text-slate-600" />,
        onClick: () => onActionClick(lc),
      });
    }
    if (onDuplicateClick) {
      items.push({
        key: "duplicate",
        label: "Nhân bản lệnh cắt",
        icon: <Copy className="w-3.5 h-3.5 text-violet-600" />,
        onClick: () => onDuplicateClick(lc),
      });
    }
    items.push({
      key: "print",
      label: "In phiếu A4",
      icon: <Printer className="w-3.5 h-3.5 text-slate-600" />,
      onClick: () => setPrintModalLC(lc),
    });
    if (lc.trangThai === "Nhap" || lc.trangThai === "DaTao") {
      const daTru = hasLenhCatDeductedStock(lc);
      if (!daTru && onDeductStockClick) {
        items.push({
          key: "deduct-stock",
          label: "Trừ tồn kho vật tư",
          icon: <Package className="w-3.5 h-3.5 text-emerald-700" />,
          onClick: () => onDeductStockClick(lc),
        });
      } else if (daTru && onRefundStockClick) {
        items.push({
          key: "refund-stock",
          label: "Hoàn kho để sửa vật tư",
          icon: <RotateCcw className="w-3.5 h-3.5 text-amber-700" />,
          variant: "warning",
          onClick: () => onRefundStockClick(lc),
        });
      }
    }
    if (onResetToUnreceivedClick && stage === "cat" && canResetToCatToUnreceived(lc)) {
      items.push({
        key: "reset-unreceived",
        label: "Về Chưa nhận việc",
        icon: <RotateCcw className="w-3.5 h-3.5 text-sky-700" />,
        variant: "warning",
        onClick: () => onResetToUnreceivedClick(lc),
      });
    }
    if (onRevertForwardClick && canRevertForwardToLenhCat(lc).ok) {
      items.push({
        key: "revert",
        label: "Hoàn chuyển tiếp về Lệnh cắt",
        icon: <RotateCcw className="w-3.5 h-3.5 text-amber-700" />,
        variant: "warning",
        onClick: () => onRevertForwardClick(lc),
      });
    }
    if (onToggleHideClick) {
      items.push({
        key: "toggle-hide",
        label: lc.daAn ? "Hiện lại lệnh cắt" : "Ẩn lệnh cắt",
        icon: lc.daAn ? <Eye className="w-3.5 h-3.5 text-emerald-700" /> : <EyeOff className="w-3.5 h-3.5 text-amber-700" />,
        variant: lc.daAn ? "default" : "warning",
        onClick: () => onToggleHideClick(lc),
      });
    }
    items.push({
      key: "delete",
      label: "Xóa lệnh cắt",
      icon: <Trash2 className="w-3.5 h-3.5 text-rose-600" />,
      variant: "danger",
      dividerBefore: items.length > 0,
      onClick: () => handleDelete(lc),
    });
    return items;
  };

  const [zoomImg, setZoomImg] = useState<{ url: string; alt?: string; badge?: string } | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [commentRowId, setCommentRowId] = useState<string | null>(null);
  const { commentsByOrder } = useLenhCatComments();
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncHighlightFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const targetId = params.get("highlight");
      const openComment = params.get("comment") === "1";
      if (!targetId) return;
      setHighlightedId(targetId);
      if (openComment) {
        setCommentRowId(targetId);
      }
      requestAnimationFrame(() => {
        const el =
          document.getElementById(`lenh-cat-row-${targetId}`) ||
          document.getElementById(`lenh-cat-mobile-${targetId}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    };
    syncHighlightFromUrl();
    window.addEventListener("popstate", syncHighlightFromUrl);
    return () => window.removeEventListener("popstate", syncHighlightFromUrl);
  }, [list.length]);
  const [printModalLC, setPrintModalLC] = useState<LenhCat | null>(null);
  const [summaryModal, setSummaryModal] = useState<{ lc: LenhCat; view: LenhCatSummaryView } | null>(null);
  let dsNhanSu: any[] = [];
  try {
    const ns = useNhanSu();
    dsNhanSu = ns.list || [];
  } catch {}

  // Helper tính số lượng và lỗi theo khâu
  function getStageMetrics(lc: LenhCat) {
    const pc = getStagePC ? getStagePC(lc) : (lc.phanCong || []).find((p: any) => {
      if (stage === "cat") return p.id === "cat" || p.tenCongDoan?.toLowerCase().includes("cắt");
      if (stage === "in-theu") return isInTheuStage(p);
      if (stage === "may") return isMayStage(p) && sanSangChoCongDoan(lc, p);
      if (stage === "qc") return p.id === "qc" || p.tenCongDoan?.toLowerCase().includes("qc");
      if (stage === "khuy-nut") return p.id === "khuy_nut" || p.tenCongDoan?.toLowerCase().includes("khuy");
      if (stage === "ui") return isUiStage(p);
      if (stage === "dong-goi") return p.id === "dong_goi" || p.tenCongDoan?.toLowerCase().includes("đóng gói");
      if (stage === "lenh-cat") {
        const inProgress = (lc.phanCong || []).find((pItem: any) => pItem.trangThaiCD === "dang_lam");
        if (inProgress) return p.id === inProgress.id;
        const lastActive = (lc.phanCong || []).slice().reverse().find((pItem: any) => pItem.trangThaiCD === "hoan_thanh");
        if (lastActive) return p.id === lastActive.id;
        return (lc.phanCong || [])[0] ? p.id === (lc.phanCong || [])[0].id : true;
      }
      return false;
    });

    // Tính SL thực tế cắt (Single source of truth - tuyệt đối không dùng SL dự kiến làm SL đạt Tổ Cắt)
    const catMetrics = computeToCatMetrics(lc, stage === "cat" ? pc : undefined);
    const slCatThucTe = catMetrics.slCatThucTe;
    const hasCatEntered = catMetrics.hasCatEntered;
    const emptyColorNamesCount = catMetrics.emptyColorNamesCount;

    const inTheuPCs =
      stage === "in-theu"
        ? (getTransferCheckPCs ? getTransferCheckPCs(lc) : (lc.phanCong || []).filter(isInTheuStage))
        : [];
    const inTheuMetrics =
      stage === "in-theu" ? computeInTheuMetrics(lc, inTheuPCs.length > 0 ? inTheuPCs : (pc ? [pc] : [])) : null;

    // SL Đạt của khâu (riêng QC khi chưa chốt thì preview theo tổ May đã báo cáo)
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
    const lyDoLoi = pc?.lyDoLoi || "";
    const rawNguoiTen = stage === "lenh-cat"
      ? ((lc as any).phuTrachSX || (lc as any).phuTrachCat || pc?.nguoiTen || "Xưởng nhà")
      : (pc?.nguoiTen || (pc as any)?.nguoiPhuTrach?.ten || "Chưa phân công");
    const nguoiTen = resolveTenNhanSu(rawNguoiTen, dsNhanSu);
    let tt: TrangThaiCongDoan = "cho_giao";
    if (stage === "lenh-cat") {
      if (lc.trangThai === "DangCat") tt = "dang_lam";
      else if (lc.trangThai === "HoanThanh") tt = "hoan_thanh";
      else if (lc.trangThai === "ChuyenTiep") tt = "dang_lam";
      else tt = "cho_giao";
    } else if (stage === "cat") {
      tt = resolveToCatStageStatus(lc, pc);
    } else if (inTheuMetrics) {
      tt = inTheuMetrics.tt;
    } else {
      tt = resolveEffectiveStageStatus(lc, pc);
    }

    return {
      pc,
      slCatThucTe,
      hasCatEntered,
      emptyColorNamesCount,
      slHoanThanh,
      slLoi,
      lyDoLoi,
      nguoiTen,
      tt
    };
  }

  // Helper kiểm tra lệnh cắt đã nhập đủ SL các màu cho khâu hiện tại chưa
  function getOrderColorProgress(lc: LenhCat): StageColorProgressSummary {
    const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : undefined;
    return computeStageColorEntryProgress({ lc, stage, checkPCs });
  }

  function getOrderMissingSupplement(lc: LenhCat): StageMissingSupplementInfo {
    if (stage === "lenh-cat" || stage === "hoan-thien" || stage === "qc") {
      return { count: 0, missingIndices: [], firstMissingIdx: -1, missingColorNames: [] };
    }
    const pc = getStagePC ? getStagePC(lc) : getStageMetrics(lc).pc;
    const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : (pc ? [pc] : undefined);
    return getStageMissingSupplementInfo(lc, checkPCs);
  }

  function openNhapSLForOrder(lc: LenhCat, progress: StageColorProgressSummary) {
    if (onTyLeClick) {
      onTyLeClick(lc);
      return;
    }
    const missingInfo = getOrderMissingSupplement(lc);
    const targetIdx =
      missingInfo.firstMissingIdx >= 0
        ? missingInfo.firstMissingIdx
        : progress.firstUnenteredIdx >= 0
        ? progress.firstUnenteredIdx
        : 0;
    const targetMau = lc.dsMau?.[targetIdx] || lc.dsMau?.[0];
    if (targetMau && onColorClick) {
      onColorClick(lc, targetMau, targetIdx);
    }
  }

  function getNhapSlButtonProps(
    progress: StageColorProgressSummary,
    missingInfo?: StageMissingSupplementInfo
  ) {
    if (missingInfo && missingInfo.count > 0) {
      return {
        label: `Bổ sung (${missingInfo.count} màu)`,
        title: `Còn ${missingInfo.count} màu đang bằng 0 (${missingInfo.missingColorNames.join(", ")}) chưa nhập ở khâu sau - Bấm để nhập bổ sung`,
        className: "bg-amber-500 hover:bg-amber-600 text-white",
        isComplete: false,
      };
    }
    const { status, enteredColorsCount, totalColors } = progress;
    if (status === "complete") {
      return {
        label: totalColors > 1 ? `Đã nhập (${enteredColorsCount}/${totalColors})` : "Đã nhập SL",
        title: `Đã nhập đủ số lượng (${enteredColorsCount}/${totalColors} màu) - Bấm để xem hoặc sửa lại`,
        className:
          "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300",
        isComplete: true,
      };
    }
    if (status === "partial") {
      return {
        label: `Nhập tiếp (${enteredColorsCount}/${totalColors})`,
        title: `Đã nhập ${enteredColorsCount}/${totalColors} màu - Bấm để nhập tiếp các màu còn lại`,
        className: "bg-amber-500 hover:bg-amber-600 text-white",
        isComplete: false,
      };
    }
    return {
      label: "Nhập SL",
      title: "Nhập số lượng & tỷ lệ size",
      className: "bg-teal-600 hover:bg-teal-700 text-white",
      isComplete: false,
    };
  }

  function canShowTransferButton(lc: LenhCat, metrics: ReturnType<typeof getStageMetrics>) {
    if (!onTransferStageClick || !metrics.pc) return false;
    const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : [metrics.pc];
    return canStageTransferReady({ lc, stage, tt: metrics.tt, checkPCs });
  }

  function getOrderTransferBlocker(lc: LenhCat, metrics: ReturnType<typeof getStageMetrics>): StageTransferBlocker | null {
    if (!onTransferStageClick || !metrics.pc) return null;
    const checkPCs = getTransferCheckPCs ? getTransferCheckPCs(lc) : [metrics.pc];
    return getStageTransferBlocker({ lc, stage, tt: metrics.tt, checkPCs });
  }

  // Tổng hợp số liệu toàn danh sách (Footer Summary Row)
  const summary = useMemo(() => {
    let tongKeHoach = 0;
    let tongDat = 0;
    let tongCat = 0;
    let tongLoi = 0;
    let tongKgVai = 0;

    list.forEach(lc => {
      tongKeHoach += (lc.tongSL || 0);
      const m = getStageMetrics(lc);
      tongDat += (stage === "cat" ? m.slCatThucTe : m.slHoanThanh);
      tongCat += (m.slCatThucTe || 0);
      tongLoi += (m.slLoi || 0);
      if (stage === "lenh-cat") {
        tongKgVai += computeLenhCatFabricKg(lc);
      }
    });

    const tyLe = tongKeHoach > 0 ? Math.round((tongDat / tongKeHoach) * 100) : 0;
    const lenhCatProd = stage === "lenh-cat" ? summarizeFilteredLenhCatProduction(list) : null;
    return {
      tongKeHoach,
      tongDat,
      tongCat,
      tongLoi,
      tongKgVai: Math.round(tongKgVai * 1000) / 1000,
      tyLe,
      lenhCatProd,
    };
  }, [list, stage]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const isCompactProgressStage = stage !== "lenh-cat" && stage !== "cat";

  const tableColWidths = useMemo(() => {
    const hasStagePrimaryActions = Boolean(
      onTransferStageClick || onReceiveStageClick || extraActionLabel
    );
    const hasExtraAction = Boolean(extraActionLabel);
    const hasReceiveOrTransfer = Boolean(onReceiveStageClick || onTransferStageClick);
    const hasBoBadge = stage === "in-theu" || stage === "may" || stage === "qc";

    const actionColWidth =
      stage === "lenh-cat"
        ? 248
        : stage === "cat"
        ? 264
        : isCompactProgressStage
        ? hasExtraAction && hasReceiveOrTransfer
          ? 258
          : 244
        : hasExtraAction && hasReceiveOrTransfer
        ? 410
        : hasExtraAction
        ? 340
        : hasBoBadge && hasStagePrimaryActions
        ? 372
        : hasStagePrimaryActions
        ? 318
        : 248;

    if (stage === "lenh-cat") {
      return [
        ...(selectable ? [34] : []), // Checkbox
        36,  // # STT
        56,  // Ảnh
        94,  // Mã SP
        88,  // Loại SP
        116, // Thương Hiệu
        204, // Lệnh Cắt & Sản Phẩm
        112, // Hạn Giao (đủ cho icon lịch + dd/mm/yyyy không đè cột Kế hoạch)
        142, // SL & Tiến độ (gộp Kế hoạch / Cắt / Lỗi + kg vải)
        126, // Người phụ trách
        132, // Trạng Thái + Tiến độ 10 bước
        112, // Màu Sắc
        94,  // In / Thêu
        actionColWidth, // Thao Tác
      ];
    }

    if (isCompactProgressStage) {
      return [
        ...(selectable ? [32] : []), // Checkbox
        34,  // # STT
        292, // Sản phẩm & Lệnh cắt
        124, // SL / Hạn giao
        stage === "may" || stage === "qc" || stage === "ui" ? 206 : 186, // Phụ trách & Trạng thái
        228, // Tiến độ các khâu (Live)
        126, // Màu sắc & Mẫu
        actionColWidth, // Thao tác (2 tầng: Chính + Tiện ích)
      ];
    }

    return [
      ...(selectable ? [32] : []), // Checkbox
      30,  // # STT
      52,  // Ảnh
      74,  // Mã SP
      74,  // Loại SP
      108, // Thương Hiệu
      152, // Lệnh Cắt & Sản Phẩm
      104, // Hạn Giao
      70,  // Kế Hoạch
      68,  // SL Đạt / Cắt TT
      68,  // Lỗi / Hụt
      102, // Người phụ trách
      94,  // Trạng Thái
      94,  // Màu Sắc
      88,  // In / Thêu
      actionColWidth, // Thao Tác
    ];
  }, [selectable, stage, isCompactProgressStage, onTransferStageClick, onReceiveStageClick, extraActionLabel]);

  const colCount = tableColWidths.length;

  const tableMinWidth = useMemo(
    () => tableColWidths.reduce((sum, w) => sum + w, 0),
    [tableColWidths]
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-300 shadow-sm overflow-hidden w-full max-w-full">
      {/* ===== MOBILE COMPACT LIST VIEW (< md) ===== */}
      <div className="block md:hidden divide-y-2 divide-slate-300">
        {list.length === 0 ? (
          <div className="py-12 text-center text-slate-400 p-4">
            <Package className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <div className="font-bold text-sm">Không có lệnh sản xuất nào ở khâu này</div>
          </div>
        ) : (
          list.map((lc, index) => {
            const mainImg = resolveLenhCatImage(lc);
            const spCode = resolveSpCode(lc);
            const isChuyenNhiet = isChuyenNhietOrder(lc, spCode);
            const loaiInfo = getLoaiSPInfo(lc);
            const inTheuState = resolveInTheuCellState(lc);
            const logoUrl = inTheuState.logoUrl;
            const metrics = getStageMetrics(lc);
            const style = TRANG_THAI_CD_STYLE[metrics.tt] || TRANG_THAI_CD_STYLE["cho_giao"];
            const isExpanded = expandedRowId === lc.id;
            const currentDone = stage === "cat" ? metrics.slCatThucTe : metrics.slHoanThanh;
            const isOverdue = lc.hanHoanThanh && lc.hanHoanThanh < todayStr && metrics.tt !== "hoan_thanh";
            const boCards = buildBoComponentTableCards({ lc, stage, nhanSuList: dsNhanSu });
            const colorProgress = getOrderColorProgress(lc);
            const missingSupplement = getOrderMissingSupplement(lc);
            const missingColorIdxSet = new Set(missingSupplement.missingIndices);
            const nhapSlUi = getNhapSlButtonProps(colorProgress, missingSupplement);

            const isSelected = selectable && selectedIds!.has(lc.id);
            const isCommentOpen = commentRowId === lc.id;
            const commentCount = (commentsByOrder[lc.id] || []).length;

            // Danh sách Lệnh Cắt trên PWA Mobile: chuẩn hóa bố cục gọn khít, đồng bộ trạng thái LC,
            // đủ Hạn giao / Kế hoạch / Cắt TT / Đạt / Lỗi / Màu sắc / Thao tác, không thừa khoảng trắng.
            if (stage === "lenh-cat") {
              const giaVon1SP = lc.bangCOGS?.giaVon1SP ?? lc.bangCOGS?.giaVonBinhQuan ?? 0;
              const lcStyle = TRANG_THAI_LC_STYLE[lc.trangThai] || { bg: "bg-slate-100", color: "text-slate-700" };
              return (
                <div
                  key={lc.id}
                  id={`lenh-cat-mobile-${lc.id}`}
                  className={`p-2.5 sm:p-3 space-y-2 transition-colors border-l-4 ${
                    index % 2 === 1 ? "border-l-indigo-400" : "border-l-teal-500"
                  } ${
                    highlightedId === lc.id
                      ? "ring-2 ring-teal-500 bg-teal-50/40"
                      : isSelected
                      ? "bg-teal-50/50"
                      : index % 2 === 1
                      ? "bg-slate-100/60"
                      : "bg-white"
                  }`}
                >
                  {/* Row 1: Checkbox + STT + Mã LC + Mã SP + Thương hiệu + Trạng thái chuẩn LC */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {selectable && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(lc.id)}
                          aria-label={`Chọn lệnh cắt ${lc.id}`}
                          className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
                        />
                      )}
                      <span className="text-[11px] font-bold text-slate-400">#{index + 1}</span>
                      <span className="font-mono font-black text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded text-[11px] border border-teal-200">
                        {lc.id}
                      </span>
                      <MaterialShortageAlertBadge lcId={lc.id} shortage={materialShortagesById?.[lc.id]} />
                      {lc.maSP && (
                        <span className="font-mono font-black text-[11px] text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                          {lc.maSP}
                        </span>
                      )}
                      <BrandLogoBadge thuongHieu={lc.thuongHieu} size="xs" />
                    </div>

                    {onChangeStatusClick ? (
                      <select
                        value={lc.trangThai}
                        onChange={(e) => onChangeStatusClick(lc, e.target.value as TrangThaiLenhCat)}
                        aria-label={`Trạng thái lệnh cắt ${lc.id}`}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 text-[11px] shrink-0 focus:ring-2 focus:ring-teal-500/30 cursor-pointer"
                      >
                        {(["Nhap", "DaTao", "DangCat", "HoanThanh", "ChuyenTiep"] as TrangThaiLenhCat[]).map((k) => (
                          <option key={k} value={k}>{TRANG_THAI_LC_LABELS[k]}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-bold rounded-md shrink-0 border border-current/20 ${lcStyle.bg} ${lcStyle.color}`}>
                        {TRANG_THAI_LC_LABELS[lc.trangThai] || lc.trangThai}
                      </span>
                    )}
                  </div>

                  {/* Row 2: Ảnh + Tên SP + Loại SP + Hạn giao + Giá vốn + Phụ trách + In/Thêu */}
                  <div className="flex items-start gap-2.5">
                    <div
                      onClick={() => mainImg && setZoomImg({ url: mainImg, alt: lc.tenSP, badge: isChuyenNhiet ? undefined : spCode })}
                      style={{ width: "54px", height: "68px", minWidth: "54px", maxWidth: "54px", minHeight: "68px", maxHeight: "68px" }}
                      className="rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 cursor-zoom-in shadow-2xs relative group"
                      title="Bấm để xem ảnh to phóng lớn"
                    >
                      {mainImg ? (
                        <>
                          <img
                            src={mainImg}
                            alt={lc.tenSP}
                            style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }}
                            onError={(e) => {
                              if (spCode && !e.currentTarget.src.includes(`/product-models/${spCode}.png`)) {
                                e.currentTarget.src = `/product-models/${spCode}.png`;
                              } else {
                                e.currentTarget.style.display = 'none';
                              }
                            }}
                          />
                          {spCode && !isChuyenNhiet && (
                            <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 py-0.5 px-0.5 text-center pointer-events-none z-10 border-t border-amber-400/40">
                              <span className="font-mono font-black text-[8.5px] text-amber-300 tracking-tight block truncate leading-tight">
                                {spCode}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[9px] font-bold text-slate-300">NO</div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div
                        onClick={() => onActionClick?.(lc)}
                        className="font-bold text-slate-900 text-[13px] leading-snug line-clamp-2 cursor-pointer hover:text-teal-600 transition-colors"
                      >
                        {lc.tenSP}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                        <span className={`font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${loaiInfo.style}`}>
                          {loaiInfo.label}
                        </span>
                        <span className={`inline-flex items-center gap-1 font-semibold ${isOverdue ? "text-rose-600 font-bold" : "text-slate-600"}`}>
                          <Calendar className={`w-3 h-3 shrink-0 ${isOverdue ? "text-rose-500" : "text-slate-400"}`} />
                          <DateDisplay value={lc.hanHoanThanh} format="dd/MM/yyyy" />
                          {isOverdue && <span className="text-[9px] bg-rose-50 text-rose-600 px-1 rounded border border-rose-200 font-bold">Trễ</span>}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Calculator className="w-3 h-3 text-amber-600 shrink-0" />
                          <b className="font-mono text-amber-700">{giaVon1SP > 0 ? formatVND(giaVon1SP) : "Chưa tính"}</b>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                          <User className="w-3 h-3 text-indigo-500 shrink-0" />
                          <b className="text-slate-700 truncate">{metrics.nguoiTen}</b>
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <Palette className="w-3 h-3 text-purple-500 shrink-0" />
                          {inTheuState.status === "has_logo" ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setZoomImg({ url: logoUrl, alt: `Hình In/Thêu - ${lc.tenSP}` });
                              }}
                              className="text-purple-700 font-bold hover:underline"
                            >
                              {inTheuState.stageLabel} (xem mẫu)
                            </button>
                          ) : inTheuState.status === "missing_logo" ? (
                            <span className="text-orange-700 font-semibold">{inTheuState.stageLabel} · Chưa có mẫu</span>
                          ) : (
                            <span>Không in/thêu</span>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Thanh chỉ số 4 cột đều nhau (không thừa khoảng trắng) */}
                  <div className="grid grid-cols-4 gap-1.5 bg-slate-50/90 px-2 py-1.5 rounded-xl text-center border border-slate-100">
                    <div>
                      <div className="text-[9.5px] text-slate-500 font-bold uppercase">Kế hoạch</div>
                      <div className="font-mono font-bold text-slate-800 text-xs mt-0.5 tabular-nums">
                        {(lc.tongSL || 0).toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-teal-700 font-bold uppercase">Cắt TT</div>
                      <div className={`font-mono font-black text-xs mt-0.5 tabular-nums ${metrics.hasCatEntered ? "text-teal-700" : "text-slate-400"}`}>
                        {metrics.hasCatEntered ? (metrics.slCatThucTe || 0).toLocaleString() : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-emerald-700 font-bold uppercase">SL Đạt</div>
                      <div className={`font-mono font-black text-xs mt-0.5 tabular-nums ${metrics.slHoanThanh > 0 ? "text-emerald-700" : "text-slate-400"}`}>
                        {metrics.slHoanThanh > 0 ? (metrics.slHoanThanh || 0).toLocaleString() : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-rose-600 font-bold uppercase">Lỗi/Hụt</div>
                      <div className={`font-mono font-black text-xs mt-0.5 tabular-nums ${metrics.slLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>
                        {metrics.slLoi > 0 ? `-${metrics.slLoi}` : "0"}
                      </div>
                    </div>
                  </div>

                  {/* Row 4: Màu sắc swatches + Logo (nếu có) */}
                  {((lc.dsMau && lc.dsMau.length > 0) || logoUrl) && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile py-0.5">
                        <span className="text-[10px] font-bold text-slate-400 uppercase mr-0.5 shrink-0">Màu:</span>
                        {lc.dsMau?.slice(0, 5).map((mau, mi) => {
                          const swatchSrc = (mau.img && !mau.img.includes('/phieu-cat/')) ? mau.img : (lc.hinhAnh && !lc.hinhAnh.includes('/phieu-cat/') ? lc.hinhAnh : "");
                          const cItem = colorProgress.perColor[mi];
                          return (
                            <button
                              key={mi}
                              type="button"
                              onClick={() => onColorClick?.(lc, mau, mi)}
                              style={{ width: "24px", height: "30px", minWidth: "24px", maxWidth: "24px" }}
                              className={`rounded overflow-hidden shrink-0 shadow-2xs relative ${
                                cItem?.entered
                                  ? "border-2 border-emerald-500"
                                  : cItem?.partial
                                  ? "border-2 border-amber-400"
                                  : "border border-slate-200"
                              }`}
                              title={
                                cItem?.entered
                                  ? `${mau.ten} · Đã nhập SL (${cItem.totalDat.toLocaleString()} SP) - Bấm để xem/sửa`
                                  : `${mau.ten} · Chưa nhập SL - Bấm để nhập`
                              }
                            >
                              {swatchSrc ? (
                                <img
                                  src={swatchSrc}
                                  alt={mau.ten}
                                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                />
                              ) : (
                                <span className="w-full h-full flex items-center justify-center bg-slate-100 text-[8.5px] font-bold text-slate-500">
                                  {mau.ten?.slice(0, 1)}
                                </span>
                              )}
                              {cItem?.entered && (
                                <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                                  ✓
                                </span>
                              )}
                            </button>
                          );
                        })}
                        {(lc.dsMau?.length || 0) > 5 && (
                          <button
                            type="button"
                            onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                            className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0"
                          >
                            +{lc.dsMau!.length - 5}
                          </button>
                        )}
                      </div>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomImg({ url: logoUrl, alt: `Hình In/Thêu - ${lc.tenSP}` });
                          }}
                          style={{ width: "24px", height: "30px", minWidth: "24px", maxWidth: "24px" }}
                          className="rounded border border-purple-300 bg-purple-50 p-0.5 overflow-hidden shrink-0"
                          title="Logo In/Thêu - Bấm xem to"
                        >
                          <img src={logoUrl} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Row 5: Thao tác gọn 1 hàng không thừa khoảng trống */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                      className="flex-1 justify-center px-2 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Chi tiết</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openNhapSLForOrder(lc, colorProgress)}
                      className={`flex-1 justify-center px-2 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 whitespace-nowrap shadow-2xs transition-colors ${nhapSlUi.className}`}
                      title={nhapSlUi.title}
                    >
                      {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                      <span>{nhapSlUi.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommentRowId(isCommentOpen ? null : lc.id)}
                      className={`px-2 py-1.5 rounded-lg border font-bold text-[11px] flex items-center gap-1 whitespace-nowrap transition-colors ${
                        isCommentOpen
                          ? "bg-teal-600 text-white border-teal-600"
                          : commentCount > 0
                          ? "bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                      title="Mở bình luận & tag @ nhân sự"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>({commentCount})</span>
                    </button>
                    <RowActionMenu
                      items={buildOrderRowMenuItems(lc)}
                      buttonLabel="Thao tác"
                      buttonTitle={`Mở menu thao tác cho ${lc.id}`}
                    />
                  </div>

                  {isCommentOpen && (
                    <div className="pt-1.5">
                      <LenhCatCommentPanel lc={lc} stage={stage} onClose={() => setCommentRowId(null)} />
                    </div>
                  )}

                  {/* "Xem chi tiết" bung ra: tổng số lượng ĐÃ CẮT theo từng màu + tiến trình */}
                  {isExpanded && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider flex items-center gap-1">
                        <Palette className="w-3.5 h-3.5 text-teal-600" /> Chi tiết màu ({lc.dsMau?.length || 0} màu)
                      </div>
                      <div className="space-y-1.5">
                        {lc.dsMau?.map((mau, mi) => {
                          const slCatMau = getMauSlCat(mau);
                          const swatchSrc = (mau.img && !mau.img.includes('/phieu-cat/')) ? mau.img : "";
                          return (
                            <div
                              key={mi}
                              onClick={() => onColorClick?.(lc, mau, mi)}
                              className="bg-slate-50 p-2 rounded-lg border border-slate-200 cursor-pointer flex items-center gap-2 hover:border-teal-400 transition"
                            >
                              <div style={{ width: "30px", height: "38px", minWidth: "30px" }} className="rounded overflow-hidden border border-slate-200 shrink-0">
                                {swatchSrc ? (
                                  <img src={swatchSrc} alt={mau.ten} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-slate-100 text-[9px] text-slate-400 font-bold">NO</div>
                                )}
                              </div>
                              <span className="font-bold text-xs text-slate-800 truncate flex-1">{mau.ten}</span>
                              <div className="text-right shrink-0">
                                <span className="font-mono font-black text-xs text-emerald-700">{slCatMau.toLocaleString()}</span>
                                <span className="text-[10px] text-slate-400 ml-1">SP</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {renderExpandedRow && renderExpandedRow(lc)}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={lc.id}
                id={`lenh-cat-mobile-${lc.id}`}
                className={`p-3 space-y-2.5 transition-colors border-l-4 ${
                  index % 2 === 1 ? "border-l-indigo-400" : "border-l-teal-500"
                } ${
                  highlightedId === lc.id
                    ? "ring-2 ring-teal-500 bg-teal-50/40"
                    : isSelected
                    ? "bg-teal-50/50"
                    : index % 2 === 1
                    ? "bg-slate-100/60"
                    : "bg-white"
                }`}
              >
                {/* Row 1: Checkbox + STT + Mã LC + Cột Mã SP riêng + Loại SP riêng + Trạng Thái */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    {selectable && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect?.(lc.id)}
                        aria-label={`Chọn lệnh cắt ${lc.id}`}
                        className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
                      />
                    )}
                    <span className="text-xs font-bold text-slate-400">#{index + 1}</span>
                    <span className="font-mono font-black text-teal-800 bg-teal-50 px-2 py-0.5 rounded text-xs border border-teal-200">
                      {lc.id}
                    </span>
                    {lc.maSP && (
                      <span className="font-mono font-black text-xs text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 shadow-2xs">
                        {lc.maSP}
                      </span>
                    )}
                    <span className={`font-bold text-[11px] px-2 py-0.5 rounded border shadow-2xs whitespace-nowrap ${loaiInfo.style}`}>
                      {loaiInfo.label}
                    </span>
                    <BrandLogoBadge thuongHieu={lc.thuongHieu} size="xs" />
                  </div>
                  {boCards ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-black rounded-md shrink-0 border bg-amber-50 text-amber-800 border-amber-300">
                      BỘ · TÁCH ÁO/QUẦN
                    </span>
                  ) : (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-black rounded-md shrink-0 border ${style.bg} ${style.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                      {TRANG_THAI_CD_LABELS[metrics.tt] || metrics.tt}
                    </span>
                  )}
                </div>

                {/* Row 2: Thumbnail kích thước chuẩn + Tên SP + Phân Loại + Hạn Giao + Gia Công */}
                <div className="flex items-start gap-3">
                  <div
                    onClick={() => mainImg && setZoomImg({ url: mainImg, alt: lc.tenSP, badge: isChuyenNhiet ? undefined : spCode })}
                    style={{ width: "50px", height: "62px", minWidth: "50px", maxWidth: "50px", minHeight: "62px", maxHeight: "62px" }}
                    className="rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 cursor-zoom-in shadow-2xs relative group"
                    title="Bấm để xem ảnh to phóng lớn"
                  >
                    {mainImg ? (
                      <>
                        <img 
                          src={mainImg} 
                          alt={lc.tenSP} 
                          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} 
                          onError={(e) => {
                            if (spCode && !e.currentTarget.src.includes(`/product-models/${spCode}.png`)) {
                              e.currentTarget.src = `/product-models/${spCode}.png`;
                            } else {
                              e.currentTarget.style.display = 'none';
                            }
                          }}
                        />

                        {/* ĐÓNG DẤU GHI MÃ SẢN PHẨM Ở DƯỚI ĐÁY TẤM HÌNH (trừ 13 mã in chuyển nhiệt vì đã có sẵn mã trong ảnh gốc) */}
                        {spCode && !isChuyenNhiet && (
                          <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 backdrop-blur-[1px] py-0.5 px-0.5 text-center pointer-events-none z-10 border-t border-amber-400/40">
                            <span className="font-mono font-black text-[9px] text-amber-300 tracking-tight block truncate leading-tight drop-shadow-xs">
                              {spCode}
                            </span>
                          </div>
                        )}

                        <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white z-20">
                          <Maximize2 className="w-3.5 h-3.5 drop-shadow" />
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[9px] font-bold text-slate-300">NO</div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div 
                      onClick={() => onActionClick?.(lc)}
                      className="font-bold text-slate-800 text-sm leading-snug line-clamp-1 cursor-pointer hover:text-teal-600 transition-colors" 
                      title={`${lc.tenSP} - Nhấp để xem/sửa`}
                    >
                      {lc.tenSP}
                    </div>
                    <div className="text-xs text-slate-500 font-medium mt-1 flex items-center gap-2 flex-wrap">
                      <span className={`flex items-center gap-1 font-semibold ${isOverdue ? "text-rose-600 font-bold" : "text-slate-600"}`}>
                        <Calendar className={`w-3 h-3 ${isOverdue ? "text-rose-500" : "text-slate-400"} shrink-0`} />
                        <DateDisplay value={lc.hanHoanThanh} format="dd/MM/yyyy" />
                        {isOverdue && <span className="text-[9px] bg-rose-50 text-rose-600 px-1 rounded border border-rose-200 font-bold">Trễ</span>}
                      </span>
                    </div>
                    {!boCards && (
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-1 truncate">
                        <User className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span className="truncate">Người phụ trách: <b className="text-slate-700">{metrics.nguoiTen}</b></span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Số liệu — Tách 2 thẻ Quần & Áo rõ ràng cho Bộ Trụ / Bộ Tròn */}
                {boCards ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 bg-slate-50/90 px-2.5 py-1.5 rounded-lg border border-slate-100">
                      <span className="uppercase tracking-wider text-slate-500">Kế hoạch bộ</span>
                      <span className="font-mono font-black text-slate-800">{(lc.tongSL || 0).toLocaleString()} SP</span>
                    </div>
                    <BoBranchMobileCardPair cards={boCards} />
                  </div>
                ) : (
                <div className="grid grid-cols-3 gap-2 bg-slate-50/80 p-2.5 rounded-lg text-center text-xs border border-slate-100">
                  <div>
                    <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Kế hoạch</div>
                    <div className="font-mono font-bold text-slate-800 text-sm mt-0.5">{(lc.tongSL || 0).toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider">
                      {stage === "cat" ? "Cắt TT" : "SL Đạt"}
                    </div>
                    <div className="font-mono font-black text-emerald-700 text-sm mt-0.5">
                      {currentDone > 0 ? (currentDone || 0).toLocaleString() : "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-rose-600 font-bold uppercase tracking-wider">Lỗi / Hụt</div>
                    <div className={`font-mono font-black text-sm mt-0.5 ${metrics.slLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>
                      {metrics.slLoi > 0 ? `-${metrics.slLoi}` : "0"}
                    </div>
                  </div>
                </div>
                )}

                {/* Thanh tiến trình các khâu đang chạy (Mobile In / Thêu & Tổ May) */}
                {isCompactProgressStage && (
                  <div className="bg-slate-50/90 border border-slate-100 rounded-xl px-2.5 py-2">
                    <StageTimelineCell lc={lc} dsNhanSu={dsNhanSu} compact />
                  </div>
                )}

                {/* Row 4: Swatches Màu sắc + Logo In/Thêu tách hàng riêng trên PWA mobile */}
                {((lc.dsMau && lc.dsMau.length > 0) || logoUrl) && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile py-0.5 flex-1 min-w-0">
                      <span className="text-[10px] font-bold text-slate-400 uppercase mr-0.5 shrink-0">Màu:</span>
                      {lc.dsMau?.slice(0, 5).map((mau, mi) => {
                        const swatchSrc = (mau.img && !mau.img.includes('/phieu-cat/')) ? mau.img : (lc.hinhAnh && !lc.hinhAnh.includes('/phieu-cat/') ? lc.hinhAnh : "");
                        const cItem = colorProgress.perColor[mi];
                        const needsSupplement = missingColorIdxSet.has(mi);
                        return (
                          <button
                            key={mi}
                            type="button"
                            onClick={() => onColorClick?.(lc, mau, mi)}
                            style={{ width: "26px", height: "32px", minWidth: "26px", maxWidth: "26px" }}
                            className={`rounded-md overflow-hidden shrink-0 shadow-2xs hover:scale-105 transition-transform relative ${
                              needsSupplement
                                ? "border-2 border-amber-500 ring-1 ring-amber-300/70"
                                : cItem?.entered
                                ? "border-2 border-emerald-500"
                                : cItem?.partial
                                ? "border-2 border-amber-400"
                                : "border border-slate-200"
                            }`}
                            title={
                              needsSupplement
                                ? `${mau.ten} · Màu thiếu (0 Đạt) - Bấm để nhập bổ sung`
                                : cItem?.entered
                                ? `${mau.ten} · Đã nhập SL (${cItem.totalDat.toLocaleString()} SP)`
                                : `${mau.ten} · Chưa nhập SL`
                            }
                          >
                            {swatchSrc ? (
                              <img 
                                src={swatchSrc} 
                                alt={mau.ten} 
                                style={{ width: "100%", height: "100%", objectFit: "cover" }} 
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                            ) : (
                              <span className="w-full h-full flex items-center justify-center bg-slate-100 text-[9px] font-bold text-slate-500">
                                {mau.ten?.slice(0, 1)}
                              </span>
                            )}
                            {needsSupplement ? (
                              <span className="absolute bottom-0 right-0 w-3 h-3 bg-amber-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                                !
                              </span>
                            ) : cItem?.entered ? (
                              <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                                ✓
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {(lc.dsMau?.length || 0) > 5 && (
                        <button
                          type="button"
                          onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                          className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0 cursor-pointer"
                        >
                          +{lc.dsMau!.length - 5}
                        </button>
                      )}
                    </div>

                    {logoUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomImg({
                            url: logoUrl,
                            alt: `Hình In/Thêu - ${lc.tenSP}`,
                          });
                        }}
                        style={{ width: "26px", height: "32px", minWidth: "26px", maxWidth: "26px" }}
                        className="rounded-md border border-purple-300 bg-purple-50 p-0.5 overflow-hidden shrink-0 shadow-2xs relative cursor-pointer"
                        title="Logo In/Thêu - Bấm xem to"
                      >
                        <img
                          src={logoUrl}
                          alt="Logo"
                          style={{ width: "100%", height: "100%", objectFit: "contain" }}
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      </button>
                    )}
                  </div>
                )}

                {/* Row 5: Thanh thao tác đồng bộ 2 tầng gọn gàng cho tất cả khâu trên PWA mobile */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  {/* Tầng 1: Nút nghiệp vụ chính của khâu (Nhập SL / Nhận việc / Chuyển khâu / Nhập kho) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {stage !== "hoan-thien" && stage !== "qc" && metrics.tt === "cho_giao" && onReceiveStageClick && (
                      <button
                        type="button"
                        onClick={() => onReceiveStageClick(lc)}
                        className="flex-1 min-w-[110px] justify-center min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>Nhận việc</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openNhapSLForOrder(lc, colorProgress)}
                      className={`flex-1 min-w-[120px] justify-center min-h-[36px] px-3 py-1.5 rounded-xl font-bold text-xs shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${nhapSlUi.className}`}
                      title={nhapSlUi.title}
                    >
                      {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                      <span>{nhapSlUi.label}</span>
                    </button>
                    {extraActionLabel && onExtraActionClick && (
                      <button
                        type="button"
                        onClick={() => onExtraActionClick(lc)}
                        className="flex-1 min-w-[110px] justify-center min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                        <span>{extraActionLabel}</span>
                      </button>
                    )}
                    {canShowTransferButton(lc, metrics) ? (() => {
                      const nextInfo = metrics.pc ? congDoanKeTiep(lc, metrics.pc) : null;
                      return (
                        <button
                          type="button"
                          onClick={() => onTransferStageClick!(lc)}
                          className="flex-1 min-w-[115px] justify-center min-h-[36px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700 text-white font-bold text-xs shadow-2xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          title={`Chuyển sang ${nextInfo?.label || "khâu kế tiếp"}`}
                        >
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          <span>{nextInfo?.label ? `→ ${nextInfo.label}` : "Chuyển khâu"}</span>
                        </button>
                      );
                    })() : (() => {
                      const blocker = getOrderTransferBlocker(lc, metrics);
                      if (!blocker) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => onTransferBlockedClick ? onTransferBlockedClick(lc, blocker) : toast.error(blocker.reason, { duration: 7000 })}
                          className="flex-1 min-w-[115px] justify-center min-h-[36px] px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs shadow-2xs flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          title={blocker.reason}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                          <span className="truncate">{blocker.canAutoSyncMissingUpstream ? `Khớp ${blocker.upstreamPC?.tenCongDoan || "trước"}` : "Kiểm tra SL"}</span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* Tầng 2: Tiện ích phụ gọn đều 1 hàng (Chi tiết · Nhắc Bộ · Về chờ nhận · Bình luận · Thao tác) */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                      className="flex-1 justify-center h-8 px-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <span>Chi tiết</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {stage === "cat" && metrics.tt !== "cho_giao" && onResetToUnreceivedClick && canResetToCatToUnreceived(lc, metrics.pc, "active_cutting") && (
                      <button
                        type="button"
                        onClick={() => onResetToUnreceivedClick(lc)}
                        className="h-8 px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        title="Đưa lệnh này về Chờ nhận việc để bấm Nhận việc lại từ đầu"
                      >
                        <RotateCcw className="w-3 h-3" /> Về Chờ nhận
                      </button>
                    )}
                    {(stage === "in-theu" || stage === "may" || stage === "qc") && (
                      <BoWaitingReminderButton lc={lc} compact stage={stage} />
                    )}
                    <button
                      type="button"
                      onClick={() => setCommentRowId(isCommentOpen ? null : lc.id)}
                      className={`h-8 px-2.5 rounded-lg border font-bold text-[11px] flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                        isCommentOpen
                          ? "bg-teal-600 text-white border-teal-600"
                          : commentCount > 0
                          ? "bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                      title="Mở bình luận & tag @ nhân sự"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>({commentCount})</span>
                    </button>
                    <RowActionMenu
                      items={buildOrderRowMenuItems(lc)}
                      buttonLabel="Thao tác"
                      buttonTitle={`Mở menu thao tác cho ${lc.id}`}
                    />
                  </div>
                </div>

                {isCommentOpen && (
                  <div className="pt-1.5">
                    <LenhCatCommentPanel lc={lc} stage={stage} onClose={() => setCommentRowId(null)} />
                  </div>
                )}

                {/* Expanded Details on Mobile */}
                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider flex items-center gap-1">
                      <Palette className="w-3.5 h-3.5 text-teal-600" /> Chi tiết các màu ({lc.dsMau?.length || 0} màu)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {lc.dsMau?.map((mau, mi) => {
                        const cItem = colorProgress.perColor[mi];
                        return (
                        <div
                          key={mi}
                          onClick={() => onColorClick?.(lc, mau, mi)}
                          className={`p-2 rounded-lg border cursor-pointer flex items-center gap-2.5 transition ${
                            cItem?.entered
                              ? "bg-emerald-50/70 border-emerald-300 hover:border-emerald-400"
                              : "bg-slate-50 border-slate-200 hover:border-teal-400"
                          }`}
                        >
                          <div style={{ width: "36px", height: "44px", minWidth: "36px" }} className="rounded overflow-hidden border border-slate-200 shrink-0 relative">
                            {mau.img ? (
                              <img src={mau.img} alt={mau.ten} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-slate-100 text-[9px] text-slate-400 font-bold">NO</div>
                            )}
                            {cItem?.entered && (
                              <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-600 text-white text-[9px] font-black leading-none flex items-center justify-center rounded-tl">
                                ✓
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-xs text-slate-800 truncate block">{mau.ten}</span>
                            {cItem?.entered ? (
                              <span className="text-[10px] text-emerald-700 font-bold mt-0.5 block">
                                ✓ Đã nhập ({cItem.totalDat.toLocaleString()} SP)
                              </span>
                            ) : cItem?.partial ? (
                              <span className="text-[10px] text-amber-700 font-semibold mt-0.5 block">
                                Đang nhập ({cItem.savedStageCount}/{cItem.expectedStageCount}) →
                              </span>
                            ) : (
                              <span className="text-[10px] text-sky-600 font-semibold mt-0.5 block">Nhập SL →</span>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                    {renderExpandedRow && renderExpandedRow(lc)}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* ===== DÒNG TỔNG KẾT DANH SÁCH TRÊN MOBILE (< md) ===== */}
        {list.length > 0 && (
          <div className="bg-slate-100/90 border-t-2 border-slate-200 px-3 py-2.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-700">
              <span>Tổng cộng ({list.length} lệnh)</span>
              <span className="text-teal-700 font-mono">Tiến độ: {summary.tyLe}%</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-xl border border-slate-200/80 py-1.5 px-2">
              <div>
                <div className="text-[9.5px] font-bold text-slate-400 uppercase">Kế hoạch</div>
                <div className="font-mono font-black text-xs text-slate-800 tabular-nums">
                  {summary.tongKeHoach.toLocaleString()} <span className="text-[9px] font-normal text-slate-400">SP</span>
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold text-emerald-700 uppercase">{stage === "cat" ? "Cắt TT" : "SL Đạt"}</div>
                <div className="font-mono font-black text-xs text-emerald-700 tabular-nums">
                  {summary.tongDat.toLocaleString()} <span className="text-[9px] font-normal text-emerald-600">SP</span>
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold text-rose-600 uppercase">Lỗi / Hụt</div>
                <div className={`font-mono font-black text-xs tabular-nums ${summary.tongLoi > 0 ? "text-rose-600" : "text-slate-400"}`}>
                  {summary.tongLoi > 0 ? `-${summary.tongLoi.toLocaleString()}` : "0"} <span className="text-[9px] font-normal">SP</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===== DESKTOP LIST VIEW (>= md) ===== */}
      {/* Đảm bảo đủ 1-1 <col> cho mọi cột (kể cả Thương Hiệu), chữ tự xuống dòng thay vì bị cắt/che */}
      <div className="hidden md:block overflow-x-auto">
        <table
          className="w-full text-left border-collapse text-xs table-fixed"
          style={{ minWidth: `${tableMinWidth}px` }}
        >
          <colgroup>
            {tableColWidths.map((width, idx) => (
              <col key={idx} style={{ width: `${width}px` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-slate-100/95 border-b-2 border-slate-300 text-[11px] font-bold uppercase text-slate-600 tracking-wider">
              {selectable && (
                <th className="py-3 px-2 text-center">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = Boolean(someSelected);
                    }}
                    onChange={(e) => onToggleSelectAll?.(e.target.checked)}
                    aria-label="Chọn tất cả lệnh cắt đang hiển thị"
                    title="Chọn tất cả"
                    className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                  />
                </th>
              )}
              <th className="py-3 px-1.5 text-center whitespace-nowrap">#</th>
              {isCompactProgressStage ? (
                <>
                  <th className="py-3 px-2.5 text-left leading-tight">Sản phẩm &amp; Lệnh cắt</th>
                  <th className="py-3 px-2 text-center leading-tight">SL / Hạn giao</th>
                  <th className="py-3 px-2 text-left leading-tight">Phụ trách &amp; Trạng thái</th>
                  <th className="py-3 px-2.5 text-left leading-tight">Tiến độ các khâu</th>
                  <th className="py-3 px-2 text-center leading-tight">Màu sắc &amp; Mẫu</th>
                  <th className="py-3 pl-2 pr-2.5 text-right whitespace-nowrap">Thao tác chính</th>
                </>
              ) : (
                <>
                  <th className="py-3 px-1.5 text-center whitespace-nowrap">Ảnh</th>
                  <th className="py-3 px-1.5 text-center leading-tight">Mã SP</th>
                  <th className="py-3 px-1.5 text-center leading-tight">Loại SP</th>
                  <th className="py-3 px-1.5 text-center leading-tight">Thương Hiệu</th>
                  <th className="py-3 px-2 text-left leading-tight">Lệnh Cắt &amp; Sản Phẩm</th>
                  <th className="py-3 px-1.5 text-center leading-tight">Hạn Giao</th>
                  {stage === "lenh-cat" ? (
                    <th className="py-3 px-2.5 text-left whitespace-nowrap">SL &amp; Tiến độ</th>
                  ) : (
                    <>
                      <th className="py-3 px-1.5 text-center leading-tight">Kế Hoạch</th>
                      <th className="py-3 px-1.5 text-center leading-tight">{stage === "cat" ? "Cắt TT" : "SL Đạt"}</th>
                      <th className="py-3 px-1.5 text-center leading-tight">Lỗi / Hụt</th>
                    </>
                  )}
                  <th className="py-3 px-2 text-left leading-tight">Người phụ trách</th>
                  <th className="py-3 px-2 text-center leading-tight">Trạng Thái</th>
                  <th className="py-3 px-1.5 text-center leading-tight">Màu Sắc</th>
                  <th className="py-3 px-1.5 text-center leading-tight">In / Thêu</th>
                  <th className="py-3 pl-2 pr-2.5 text-right whitespace-nowrap">Thao Tác</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="bg-white">
            {list.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="py-16 text-center text-slate-400">
                  <Package className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <div className="font-bold text-sm text-slate-600">Không có lệnh sản xuất nào ở khâu này</div>
                </td>
              </tr>
            ) : (
              list.map((lc, index) => {
                const mainImg = resolveLenhCatImage(lc);
                const spCode = resolveSpCode(lc);
                const isChuyenNhiet = isChuyenNhietOrder(lc, spCode);
                const loaiInfo = getLoaiSPInfo(lc);
                const inTheuState = resolveInTheuCellState(lc);
                const logoUrl = inTheuState.logoUrl;
                const metrics = getStageMetrics(lc);
                const style = TRANG_THAI_CD_STYLE[metrics.tt] || TRANG_THAI_CD_STYLE["cho_giao"];
                const boMaySummary = stage === "may" ? summarizeBoMayBranches(lc, dsNhanSu) : null;
                const boQcSummary = stage === "qc" ? summarizeBoQcBranches(lc, dsNhanSu) : null;
                const inTheuScope = resolveInTheuScopeSummary(lc);
                const fabricKg = stage === "lenh-cat" ? computeLenhCatFabricKg(lc) : 0;
                const workflowProgress =
                  stage === "lenh-cat" ? summarizeLenhCatWorkflowProgress(lc) : null;
                const isExpanded = expandedRowId === lc.id;
                const isCommentOpen = commentRowId === lc.id;
                const commentCount = (commentsByOrder[lc.id] || []).length;
                const isOverdue = lc.hanHoanThanh && lc.hanHoanThanh < todayStr && metrics.tt !== "hoan_thanh";
                const boCards = buildBoComponentTableCards({ lc, stage, nhanSuList: dsNhanSu });
                const sharedRowSpan = boCards ? 2 : undefined;
                const colorProgress = getOrderColorProgress(lc);
                const missingSupplement = getOrderMissingSupplement(lc);
                const missingColorIdxSet = new Set(missingSupplement.missingIndices);
                const nhapSlUi = getNhapSlButtonProps(colorProgress, missingSupplement);

                const renderBoBranchCells = (card: BoComponentTableCardItem) => {
                  if (isCompactProgressStage) {
                    return (
                      <td className="py-2 px-2 align-middle overflow-hidden">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5 flex-wrap">
                            <BoComponentPill component={card.component} />
                            <BoBranchStatusBadge item={card} />
                          </div>
                          <div
                            className={`text-[11.5px] leading-snug whitespace-normal break-words ${
                              card.tone === "amber" && card.waitingNote
                                ? "text-slate-500 font-medium"
                                : "text-slate-800 font-semibold"
                            }`}
                            title={`${card.componentLabel}: ${resolveTenNhanSu(card.contractorName, dsNhanSu)}`}
                          >
                            {resolveTenNhanSu(card.contractorName, dsNhanSu)}
                          </div>
                          {(card.slDat > 0 || card.slLoi > 0) && (
                            <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-bold tabular-nums">
                              {card.slDat > 0 && (
                                <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80">
                                  Đạt: {card.slDat.toLocaleString("vi-VN")}
                                </span>
                              )}
                              {card.slLoi > 0 && (
                                <span className="text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200/80">
                                  -{card.slLoi.toLocaleString("vi-VN")} SP
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  }

                  return (
                    <>
                      {/* SL Đạt riêng cho Quần / Áo */}
                      <td className="py-2 px-2.5 text-center align-middle whitespace-nowrap tabular-nums">
                        {card.slDat > 0 ? (
                          <span className="font-mono font-bold text-emerald-800 text-sm bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200/90 shadow-2xs">
                            {card.slDat.toLocaleString("vi-VN")}
                          </span>
                        ) : (
                          <span className="font-mono text-slate-300 text-xs">—</span>
                        )}
                      </td>

                      {/* Lỗi / Hụt riêng cho Quần / Áo */}
                      <td className="py-2 px-2.5 text-center align-middle whitespace-nowrap tabular-nums">
                        {card.slLoi > 0 ? (
                          <span className="font-mono font-bold text-rose-700 text-xs bg-rose-50 px-2 py-0.5 rounded border border-rose-200 shadow-2xs inline-block">
                            -{card.slLoi.toLocaleString("vi-VN")} SP
                          </span>
                        ) : (
                          <span className="text-slate-300 font-mono font-medium text-xs">0</span>
                        )}
                      </td>

                      {/* Thẻ Người phụ trách (QUẦN / ÁO tách biệt, badge nằm gọn phía trên để không ép ngang) */}
                      <td className="py-2 px-2 align-middle overflow-hidden">
                        <div
                          className="flex flex-col items-start gap-1 text-[11.5px] text-slate-700 font-medium leading-snug min-w-0"
                          title={`${card.componentLabel}: ${resolveTenNhanSu(card.contractorName, dsNhanSu)}`}
                        >
                          <BoComponentPill component={card.component} />
                          <span className={`w-full whitespace-normal break-words ${card.tone === "amber" && card.waitingNote ? "text-slate-500" : "text-slate-800 font-semibold"}`}>
                            {resolveTenNhanSu(card.contractorName, dsNhanSu)}
                          </span>
                        </div>
                      </td>

                      {/* Trạng thái riêng cho Quần / Áo */}
                      <td className="py-2 px-1.5 text-center align-middle overflow-hidden">
                        <BoBranchStatusBadge item={card} fullWidth />
                      </td>
                    </>
                  );
                };

                const receiveBtnMeta = (() => {
                  if (stage === "hoan-thien" || stage === "qc" || !onReceiveStageClick) return null;
                  if (stage === "may" && boMaySummary) {
                    const waitingToReceive = [boMaySummary.quan, boMaySummary.ao].filter(
                      (b) => b.ready && b.status === "cho_giao"
                    );
                    if (waitingToReceive.length === 0) return null;
                    const label =
                      waitingToReceive.length === 1
                        ? `Nhận (${waitingToReceive[0].component === "quan" ? "Quần" : "Áo"})`
                        : "Nhận việc";
                    return { kind: "receive" as const, label, title: "Nhận việc bắt đầu khâu này" };
                  }
                  if (metrics.tt !== "cho_giao") {
                    if (
                      stage === "cat" &&
                      onResetToUnreceivedClick &&
                      canResetToCatToUnreceived(lc, metrics.pc, "active_cutting")
                    ) {
                      return {
                        kind: "reset" as const,
                        label: "Về Chờ nhận",
                        title: "Đưa lệnh này quay lại Chờ nhận việc để hiện nút Nhận việc",
                      };
                    }
                    return null;
                  }
                  return { kind: "receive" as const, label: "Nhận việc", title: "Nhận việc bắt đầu khâu này" };
                })();

                const transferBtnMeta = (() => {
                  if (canShowTransferButton(lc, metrics)) {
                    const nextInfo = metrics.pc ? congDoanKeTiep(lc, metrics.pc) : null;
                    const isPartialQc = stage === "qc" && boQcSummary && !boQcSummary.bothDelivered;
                    const partialQcText = isPartialQc
                      ? boQcSummary.quan.waitingCheck
                        ? "✓ Kiểm xong (Quần)"
                        : "✓ Kiểm xong (Áo)"
                      : null;
                    const partialMayText = (() => {
                      if (stage !== "may" || !boMaySummary) return null;
                      const qSum =
                        boMaySummary.quan.ready && boMaySummary.quan.status === "dang_lam"
                          ? tongHopChuyenKhauTheoMau(lc, boMaySummary.quan.pc)
                          : null;
                      const aSum =
                        boMaySummary.ao.ready && boMaySummary.ao.status === "dang_lam"
                          ? tongHopChuyenKhauTheoMau(lc, boMaySummary.ao.pc)
                          : null;
                      const qReady = Boolean(qSum && qSum.ok && qSum.daNhapDuMau);
                      const aReady = Boolean(aSum && aSum.ok && aSum.daNhapDuMau);
                      if (qReady && !aReady) return "→ QC (Quần)";
                      if (aReady && !qReady) return "→ QC (Áo)";
                      return null;
                    })();
                    return {
                      kind: "ready" as const,
                      isPartialQc,
                      label:
                        partialQcText ||
                        partialMayText ||
                        (nextInfo?.label ? `→ ${nextInfo.label}` : "Chuyển khâu"),
                      title: isPartialQc
                        ? "Chốt kiểm Đạt cho phần đã về QC, đợi phần còn lại về kiểm tiếp"
                        : partialMayText
                        ? `Chuyển riêng ${partialMayText.includes("Quần") ? "Quần" : "Áo"} sang QC`
                        : `Chuyển sang khâu kế tiếp: ${nextInfo?.label || "Khâu sau"}`,
                    };
                  }
                  const blocker = getOrderTransferBlocker(lc, metrics);
                  if (!blocker) return null;
                  return {
                    kind: "blocked" as const,
                    blocker,
                    label: blocker.canAutoSyncMissingUpstream
                      ? `Khớp ${blocker.upstreamPC?.tenCongDoan || "khâu trước"}`
                      : `Vượt SL ${blocker.upstreamPC?.tenCongDoan || "trước"}`,
                    title: blocker.reason,
                  };
                })();

                const renderThumbnailBox = (extraClass = "mx-auto") => (
                  <div
                    onClick={() =>
                      mainImg &&
                      setZoomImg({
                        url: mainImg,
                        alt: lc.tenSP,
                        badge: isChuyenNhiet ? undefined : spCode,
                      })
                    }
                    style={{
                      width: "48px",
                      height: "60px",
                      minWidth: "48px",
                      maxWidth: "48px",
                      minHeight: "60px",
                      maxHeight: "60px",
                    }}
                    className={`${extraClass} rounded-lg bg-slate-100 border border-slate-200/90 overflow-hidden shrink-0 cursor-zoom-in hover:border-teal-500 hover:shadow-md transition-all shadow-2xs group relative`}
                    title="Bấm để xem ảnh to phóng lớn"
                  >
                    {mainImg ? (
                      <>
                        <img
                          src={mainImg}
                          alt={lc.tenSP}
                          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }}
                          className="group-hover:scale-110 transition-transform duration-300"
                          onError={(e) => {
                            if (spCode && !e.currentTarget.src.includes(`/product-models/${spCode}.png`)) {
                              e.currentTarget.src = `/product-models/${spCode}.png`;
                            } else {
                              e.currentTarget.style.display = "none";
                            }
                          }}
                        />
                        {spCode && !isChuyenNhiet && (
                          <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 backdrop-blur-[1px] py-0.5 px-0.5 text-center pointer-events-none z-10 border-t border-amber-400/40">
                            <span className="font-mono font-black text-[9px] text-amber-300 tracking-tight block truncate leading-tight drop-shadow-xs">
                              {spCode}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white z-20">
                          <Maximize2 className="w-3.5 h-3.5 drop-shadow" />
                        </div>
                      </>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[9px] font-bold text-slate-300">
                        NO
                      </div>
                    )}
                  </div>
                );

                const renderColorSwatches = (maxCount = 3) => (
                  <div className="flex items-center justify-center gap-1 flex-nowrap">
                    {lc.dsMau?.slice(0, maxCount).map((mau, mi) => {
                      const swatchSrc =
                        mau.img && !mau.img.includes("/phieu-cat/")
                          ? mau.img
                          : lc.hinhAnh && !lc.hinhAnh.includes("/phieu-cat/")
                          ? lc.hinhAnh
                          : "";
                      const cItem = colorProgress.perColor[mi];
                      const needsSupplement = missingColorIdxSet.has(mi);
                      return (
                        <button
                          key={mi}
                          onClick={() => onColorClick?.(lc, mau, mi)}
                          style={{ width: "24px", height: "30px", minWidth: "24px", maxWidth: "24px" }}
                          className={`rounded overflow-hidden relative shadow-2xs hover:scale-110 transition-transform cursor-pointer shrink-0 ${
                            needsSupplement
                              ? "border-2 border-amber-500 ring-1 ring-amber-300/70"
                              : cItem?.entered
                              ? "border-2 border-emerald-500 ring-1 ring-emerald-300/60"
                              : cItem?.partial
                              ? "border-2 border-amber-400"
                              : "border border-slate-200"
                          }`}
                          title={
                            needsSupplement
                              ? `${mau.ten} · Màu thiếu (0 Đạt) - Bấm để nhập bổ sung`
                              : cItem?.entered
                              ? `${mau.ten} · ✓ Đã nhập SL (${cItem.totalDat.toLocaleString()} SP) - Bấm để xem/sửa`
                              : cItem?.partial
                              ? `${mau.ten} · Đã nhập ${cItem.savedStageCount}/${cItem.expectedStageCount} vế - Bấm để nhập tiếp`
                              : `${mau.ten} · Chưa nhập SL - Bấm để nhập`
                          }
                        >
                          {swatchSrc ? (
                            <img
                              src={swatchSrc}
                              alt={mau.ten}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            <span className="w-full h-full flex items-center justify-center bg-slate-100 text-[8px] font-bold text-slate-400">
                              {mau.ten?.slice(0, 1)}
                            </span>
                          )}
                          {needsSupplement ? (
                            <span className="absolute bottom-0 right-0 w-3 h-3 bg-amber-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                              !
                            </span>
                          ) : cItem?.entered ? (
                            <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                              ✓
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                    {(lc.dsMau?.length || 0) > maxCount && (
                      <span
                        onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                        className="text-[10px] font-bold text-slate-600 cursor-pointer bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 hover:bg-slate-200 shrink-0 whitespace-nowrap"
                      >
                        +{lc.dsMau!.length - maxCount}
                      </span>
                    )}
                  </div>
                );

                const renderInTheuLogoBadge = (compactLogo = false) => {
                  if (logoUrl) {
                    return (
                      <div className={compactLogo ? "flex items-center justify-center gap-1" : "flex flex-col items-center justify-center"}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomImg({
                              url: logoUrl,
                              alt: `Hình In/Thêu - ${lc.tenSP}`,
                            });
                          }}
                          style={
                            compactLogo
                              ? { width: "26px", height: "30px", minWidth: "26px", maxWidth: "26px" }
                              : { width: "30px", height: "36px", minWidth: "30px", maxWidth: "30px" }
                          }
                          className="rounded-lg border border-purple-300 bg-white hover:border-purple-500 shadow-2xs p-0.5 flex items-center justify-center overflow-hidden hover:scale-110 transition-transform cursor-pointer group relative shrink-0"
                          title="Logo In/Thêu - Bấm xem to rõ nét"
                        >
                          <img
                            src={logoUrl}
                            alt="Logo"
                            style={{ width: "100%", height: "100%", objectFit: "contain" }}
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                          <div className="absolute inset-0 bg-purple-900/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-purple-700">
                            <Maximize2 className="w-2.5 h-2.5 drop-shadow" />
                          </div>
                        </button>
                        {inTheuScope && (
                          <span
                            title={inTheuScope.tooltip}
                            className={`${compactLogo ? "" : "mt-1 "}inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold border whitespace-nowrap ${
                              inTheuScope.scope === "ao"
                                ? "bg-sky-50 text-sky-800 border-sky-200"
                                : inTheuScope.scope === "quan"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            {inTheuScope.badgeLabel}
                          </span>
                        )}
                      </div>
                    );
                  }
                  if (inTheuState.status === "missing_logo") {
                    return (
                      <span
                        className="inline-flex flex-col items-center justify-center max-w-full px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200 leading-tight text-center"
                        title={inTheuScope?.tooltip || `${inTheuState.stageLabel} — Chưa tải hình mẫu In/Thêu`}
                      >
                        <span className="text-[10.5px] font-bold whitespace-nowrap">
                          {inTheuState.stageLabel} · Chưa mẫu
                        </span>
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center justify-center max-w-full px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold leading-tight text-center whitespace-nowrap">
                      Không in/thêu
                    </span>
                  );
                };

                const isSelected = selectable && selectedIds!.has(lc.id);
                const isOddOrder = index % 2 === 1;
                const orderTopBorderClass = index > 0 ? "border-t-2 border-slate-300" : "";
                const orderAccentBorderClass = `border-l-[3px] ${isOddOrder ? "border-l-indigo-400" : "border-l-teal-500"}`;
                const orderRowBgClass =
                  highlightedId === lc.id
                    ? "bg-teal-50/70 ring-2 ring-inset ring-teal-500"
                    : isSelected
                    ? "bg-teal-50/50"
                    : isExpanded
                    ? "bg-teal-50/25"
                    : isOddOrder
                    ? "bg-slate-100/65"
                    : "bg-white";
                return (
                  <React.Fragment key={lc.id}>
                    <tr
                      id={`lenh-cat-row-${lc.id}`}
                      className={`hover:bg-teal-50/35 transition-colors ${orderTopBorderClass} ${orderRowBgClass}`}
                    >
                      {selectable && (
                        <td rowSpan={sharedRowSpan} className={`py-2.5 px-2 text-center align-middle ${orderAccentBorderClass}`}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleSelect?.(lc.id)}
                            aria-label={`Chọn lệnh cắt ${lc.id}`}
                            className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                          />
                        </td>
                      )}
                      {/* # STT */}
                      <td rowSpan={sharedRowSpan} className={`py-2.5 px-2 text-center font-bold text-slate-500 text-xs font-mono align-middle ${!selectable ? orderAccentBorderClass : ""}`}>
                        {index + 1}
                      </td>

                      {isCompactProgressStage ? (
                        <>
                          {/* CỘT GỘP ĐỊNH DANH: Ảnh + Mã SP + Loại SP + Thương hiệu + Mã lệnh & Tên SP */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 px-2.5 align-middle">
                            <div className="flex items-start gap-2.5 min-w-0">
                              {renderThumbnailBox("")}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1 flex-wrap">
                                  {lc.maSP && (
                                    <span className="font-mono font-bold text-[11px] text-indigo-700 bg-indigo-50/90 px-1.5 py-0.5 rounded border border-indigo-200/80 leading-tight">
                                      {lc.maSP}
                                    </span>
                                  )}
                                  <span className={`font-bold text-[10.5px] px-1.5 py-0.5 rounded border leading-tight ${loaiInfo.style}`}>
                                    {loaiInfo.label}
                                  </span>
                                  {lc.thuongHieu && <BrandLogoBadge thuongHieu={lc.thuongHieu} size="xs" />}
                                </div>
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="font-mono font-bold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded text-[10.5px] border border-teal-200/80 whitespace-nowrap">
                                    {lc.id}
                                  </span>
                                  <MaterialShortageAlertBadge lcId={lc.id} shortage={materialShortagesById?.[lc.id]} />
                                </div>
                                <div
                                  onClick={() => onActionClick?.(lc)}
                                  className="font-bold text-slate-900 text-[12.5px] whitespace-normal break-words cursor-pointer hover:text-teal-700 transition-colors leading-snug"
                                  title={`${lc.tenSP} - Nhấp để xem/sửa`}
                                >
                                  {lc.tenSP}
                                </div>
                                {stage === "in-theu" && metrics.emptyColorNamesCount > 0 && (
                                  <span
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                                    title="Có màu chưa nhập tên màu trong Lệnh cắt"
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    Thiếu tên {metrics.emptyColorNamesCount} màu
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* SL / Hạn giao */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 px-2 text-center align-middle tabular-nums">
                            <div className="font-mono font-extrabold text-slate-800 text-sm whitespace-nowrap">
                              {lc.tongSL?.toLocaleString() || "0"}{" "}
                              <span className="text-[10px] font-normal text-slate-400">SP</span>
                            </div>
                            {!boCards && (metrics.slHoanThanh > 0 || metrics.slLoi > 0) && (
                              <div className="flex items-center justify-center gap-1 flex-wrap mt-1 text-[10.5px] font-mono font-bold">
                                {metrics.slHoanThanh > 0 && (
                                  <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                    Đạt {metrics.slHoanThanh.toLocaleString()}
                                  </span>
                                )}
                                {metrics.slLoi > 0 && (
                                  <span className="text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                                    -{metrics.slLoi}
                                  </span>
                                )}
                              </div>
                            )}
                            <div className={`text-[11px] mt-1 inline-flex items-center justify-center gap-1 whitespace-nowrap ${isOverdue ? "text-rose-600 font-bold" : "text-slate-600 font-medium"}`}>
                              <Calendar className={`w-3 h-3 ${isOverdue ? "text-rose-500" : "text-slate-400"} shrink-0`} />
                              <DateDisplay value={lc.hanHoanThanh} format="dd/MM/yyyy" />
                            </div>
                            {isOverdue && (
                              <div>
                                <span className="inline-block mt-0.5 text-[9px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                                  Quá hạn
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Phụ trách & Trạng thái (tách 2 hàng Quần / Áo khi boCards) */}
                          {boCards ? (
                            renderBoBranchCells(boCards[0])
                          ) : (
                            <td className="py-2.5 px-2 align-middle">
                              <div className="space-y-1.5">
                                <div className="flex items-start gap-1.5 text-xs text-slate-700 font-semibold" title={metrics.nguoiTen}>
                                  <User className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                  <span className="whitespace-normal break-words leading-snug">{metrics.nguoiTen}</span>
                                </div>
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold border shadow-2xs leading-tight ${style.bg} ${style.text}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
                                    <span>{TRANG_THAI_CD_LABELS[metrics.tt] || metrics.tt}</span>
                                  </span>
                                  {stage === "in-theu" && inTheuScope && inTheuScope.scope !== "bo" && (
                                    <span
                                      title={inTheuScope.tooltip}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border leading-tight ${
                                        inTheuScope.scope === "ao"
                                          ? "bg-sky-50 text-sky-800 border-sky-300"
                                          : "bg-amber-50 text-amber-800 border-amber-300"
                                      }`}
                                    >
                                      <BoComponentPill component={inTheuScope.scope} />
                                      <span>{inTheuScope.badgeLabel}</span>
                                    </span>
                                  )}
                                </div>
                                {stage === "in-theu" && inTheuScope?.subHint && (
                                  <div className="text-[10px] font-semibold text-amber-700 leading-tight">
                                    ↳ {inTheuScope.subHint}
                                  </div>
                                )}
                              </div>
                            </td>
                          )}

                          {/* CỘT MỚI: Thanh tiến trình các khâu đang chạy (Live từ lc.phanCong) */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 px-2.5 align-middle">
                            <StageTimelineCell lc={lc} dsNhanSu={dsNhanSu} />
                          </td>

                          {/* Màu sắc & Mẫu In/Thêu */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 px-2 align-middle">
                            <div className="flex flex-col items-center gap-1.5">
                              {renderColorSwatches(3)}
                              {renderInTheuLogoBadge(true)}
                            </div>
                          </td>

                          {/* PHƯƠNG ÁN A: Thao tác chia 2 tầng cố định (Hàng 1 Chính · Hàng 2 Tiện ích) */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 pl-2 pr-2.5 text-right align-middle">
                            {(() => {
                              const hasWorkflowBtns = Boolean(onReceiveStageClick || onTransferStageClick);
                              const putExtraInUtilityRow = Boolean(
                                extraActionLabel && onExtraActionClick && hasWorkflowBtns
                              );
                              const nhapSlCompactBtn = (
                                <button
                                  type="button"
                                  onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                  className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                  title={nhapSlUi.title}
                                >
                                  {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                                  <span>{nhapSlUi.label}</span>
                                </button>
                              );
                              return (
                            <div className={`${putExtraInUtilityRow ? "w-[244px]" : "w-[228px]"} ml-auto space-y-1.5`}>
                              {/* Hàng 1: Hành động chính */}
                              <div className="flex items-center gap-1.5">
                                {transferBtnMeta?.kind === "ready" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onTransferStageClick!(lc)}
                                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-white font-bold text-[11.5px] shadow-2xs transition-all whitespace-nowrap active:scale-95 cursor-pointer ${
                                        transferBtnMeta.isPartialQc
                                          ? "bg-emerald-600 hover:bg-emerald-700"
                                          : "bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700"
                                      }`}
                                      title={transferBtnMeta.title}
                                    >
                                      <ArrowRight className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{transferBtnMeta.label}</span>
                                    </button>
                                    {nhapSlCompactBtn}
                                  </>
                                ) : transferBtnMeta?.kind === "blocked" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onTransferBlockedClick
                                          ? onTransferBlockedClick(lc, transferBtnMeta.blocker)
                                          : toast.error(transferBtnMeta.blocker.reason, { duration: 7000 })
                                      }
                                      className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] shadow-2xs transition-all whitespace-nowrap active:scale-95 cursor-pointer"
                                      title={transferBtnMeta.title}
                                    >
                                      <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                                      <span className="truncate">{transferBtnMeta.label}</span>
                                    </button>
                                    {nhapSlCompactBtn}
                                  </>
                                ) : receiveBtnMeta?.kind === "receive" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onReceiveStageClick!(lc)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer"
                                      title={receiveBtnMeta.title}
                                    >
                                      <Play className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{receiveBtnMeta.label}</span>
                                    </button>
                                    {nhapSlCompactBtn}
                                  </>
                                ) : extraActionLabel && onExtraActionClick && !putExtraInUtilityRow ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onExtraActionClick(lc)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer"
                                      title={extraActionLabel}
                                    >
                                      <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">{extraActionLabel}</span>
                                    </button>
                                    {nhapSlCompactBtn}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                    title={nhapSlUi.title}
                                  >
                                    {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                                    <span className="truncate">{nhapSlUi.label}</span>
                                  </button>
                                )}
                              </div>

                              {/* Hàng 2: Tiện ích cố định thẳng hàng */}
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1 min-w-0">
                                  {putExtraInUtilityRow && extraActionLabel && onExtraActionClick && (
                                    <button
                                      type="button"
                                      onClick={() => onExtraActionClick(lc)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
                                      title={extraActionLabel}
                                    >
                                      <ClipboardList className="w-3 h-3" />
                                      <span>{extraActionLabel}</span>
                                    </button>
                                  )}
                                  {(stage === "in-theu" || stage === "may" || stage === "qc") && (
                                    <BoWaitingReminderButton lc={lc} stage={stage} compact />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setCommentRowId(isCommentOpen ? null : lc.id)}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                                      isCommentOpen
                                        ? "bg-teal-600 text-white border-teal-600 shadow-xs"
                                        : commentCount > 0
                                        ? "bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200"
                                        : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                                    }`}
                                    title={`Bình luận (${commentCount}) — Mở bình luận & tag @ nhân sự phụ trách`}
                                  >
                                    <MessageSquare className="w-3 h-3" />
                                    <span>{commentCount}</span>
                                  </button>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <RowActionMenu
                                    items={buildOrderRowMenuItems(lc)}
                                    buttonLabel="Thêm"
                                    buttonTitle={`Mở menu thao tác cho ${lc.id}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                                    className={`inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                                      isExpanded
                                        ? "bg-teal-50 text-teal-700 border-teal-300"
                                        : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                                    }`}
                                    title={isExpanded ? "Thu gọn" : "Mở chi tiết màu, tiến trình & thao tác khâu"}
                                  >
                                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>
                            </div>
                              );
                            })()}
                          </td>
                        </>
                      ) : (
                        <>
                      {/* CỘT ẢNH: Khung chữ nhật đứng (tỷ lệ 4:5) chuẩn thời trang, click để xem phóng lớn */}
                      <td rowSpan={sharedRowSpan} className="py-2 px-2 text-center align-middle">
                        <div
                          onClick={() => mainImg && setZoomImg({ url: mainImg, alt: lc.tenSP, badge: isChuyenNhiet ? undefined : spCode })}
                          style={{ width: "48px", height: "60px", minWidth: "48px", maxWidth: "48px", minHeight: "60px", maxHeight: "60px" }}
                          className="mx-auto rounded-lg bg-slate-100 border border-slate-200/90 overflow-hidden shrink-0 cursor-zoom-in hover:border-teal-500 hover:shadow-md transition-all shadow-2xs group relative"
                          title="Bấm để xem ảnh to phóng lớn"
                        >
                          {mainImg ? (
                            <>
                              <img 
                                src={mainImg} 
                                alt={lc.tenSP} 
                                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} 
                                className="group-hover:scale-110 transition-transform duration-300"
                                onError={(e) => {
                                  if (spCode && !e.currentTarget.src.includes(`/product-models/${spCode}.png`)) {
                                    e.currentTarget.src = `/product-models/${spCode}.png`;
                                  } else {
                                    e.currentTarget.style.display = 'none';
                                  }
                                }}
                              />

                              {/* ĐÓNG DẤU GHI MÃ SẢN PHẨM Ở DƯỚI ĐÁY TẤM HÌNH (trừ 13 mã in chuyển nhiệt vì đã có sẵn mã trong ảnh gốc) */}
                              {spCode && !isChuyenNhiet && (
                                <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 backdrop-blur-[1px] py-0.5 px-0.5 text-center pointer-events-none z-10 border-t border-amber-400/40">
                                  <span className="font-mono font-black text-[9px] text-amber-300 tracking-tight block truncate leading-tight drop-shadow-xs">
                                    {spCode}
                                  </span>
                                </div>
                              )}

                              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white z-20">
                                <Maximize2 className="w-3.5 h-3.5 drop-shadow" />
                              </div>
                            </>
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[9px] font-bold text-slate-300">NO</div>
                          )}
                        </div>
                      </td>

                      {/* CỘT RIÊNG: MÃ SẢN PHẨM */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-1.5 text-center align-middle">
                        {lc.maSP ? (
                          <span className="font-mono font-bold text-xs text-indigo-700 bg-indigo-50/90 px-2 py-0.5 rounded-md border border-indigo-200/80 shadow-2xs inline-block max-w-full whitespace-normal break-words leading-tight text-center tracking-wide">
                            {lc.maSP}
                          </span>
                        ) : (
                          <span className="text-slate-300 font-mono text-xs">---</span>
                        )}
                      </td>

                      {/* CỘT RIÊNG: LOẠI SẢN PHẨM (Áo trụ, Áo cổ tròn, Bộ trụ, Bộ tròn...) */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-1.5 text-center align-middle">
                        <span className={`font-bold text-xs px-2 py-1 rounded-md border shadow-2xs inline-block max-w-full whitespace-normal break-words leading-tight text-center tracking-wide ${loaiInfo.style}`}>
                          {loaiInfo.label}
                        </span>
                      </td>

                      {/* CỘT RIÊNG: THƯƠNG HIỆU (Man PJ / Polomimin) */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-1 text-center align-middle overflow-hidden">
                        {lc.thuongHieu ? (
                          <BrandLogoBadge thuongHieu={lc.thuongHieu} size="xs" />
                        ) : (
                          <span className="text-slate-300 font-mono text-xs">---</span>
                        )}
                      </td>

                      {/* Lệnh cắt & Tên sản phẩm */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-2.5 align-middle">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className="font-mono font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded text-[11px] border border-teal-200/80 whitespace-nowrap inline-block">
                              {lc.id}
                            </span>
                            <MaterialShortageAlertBadge lcId={lc.id} shortage={materialShortagesById?.[lc.id]} />
                          </div>
                          <div
                            onClick={() => onActionClick?.(lc)}
                            className="font-bold text-slate-900 text-[13px] whitespace-normal break-words cursor-pointer hover:text-teal-700 transition-colors leading-snug"
                            title={`${lc.tenSP} - Nhấp để xem/sửa`}
                          >
                            {lc.tenSP}
                          </div>
                          {(stage === "lenh-cat" || stage === "cat") && metrics.emptyColorNamesCount > 0 && (
                            <span
                              className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                              title="Có màu chưa nhập tên màu trong Lệnh cắt — nên cập nhật để tránh nhầm màu ở khâu sau"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Thiếu tên {metrics.emptyColorNamesCount} màu
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Hạn Giao */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-1.5 text-center align-middle">
                        <div className={`font-medium text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums ${isOverdue ? "text-rose-600 font-bold" : "text-slate-700"}`}>
                          <Calendar className={`w-3.5 h-3.5 ${isOverdue ? "text-rose-500" : "text-slate-400"} shrink-0`} />
                          <DateDisplay value={lc.hanHoanThanh} format="dd/MM/yyyy" />
                        </div>
                        {isOverdue && (
                          <div>
                            <span className="inline-block mt-0.5 text-[9px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                              Quá hạn
                            </span>
                          </div>
                        )}
                      </td>

                      {stage === "lenh-cat" ? (
                        <td className="py-2.5 px-2.5 text-left align-middle tabular-nums">
                          <div className="flex flex-wrap items-baseline gap-1.5 leading-tight">
                            <span className="font-mono font-extrabold text-slate-800 text-sm">
                              {(lc.tongSL || 0).toLocaleString()}
                            </span>
                            <span className="text-[10px] text-slate-400 font-semibold">SP</span>
                            {fabricKg > 0 && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-mono text-[10px] font-bold"
                                title="Tổng khối lượng vải chính xác của lệnh cắt"
                              >
                                {(fabricKg || 0).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} kg
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight">
                            <span className="text-slate-500 font-medium">
                              Cắt:{" "}
                              <b className={`font-mono ${metrics.hasCatEntered && metrics.slCatThucTe > 0 ? "text-emerald-700" : "text-slate-600"}`}>
                                {(metrics.slCatThucTe || 0).toLocaleString()}
                              </b>
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className={metrics.slLoi > 0 ? "text-rose-700 font-bold" : "text-slate-500 font-medium"}>
                              Lỗi:{" "}
                              <b className="font-mono">
                                {metrics.slLoi > 0 ? (metrics.slLoi || 0).toLocaleString() : "0"}
                              </b>
                            </span>
                          </div>
                        </td>
                      ) : (
                        <>
                          {/* Kế Hoạch */}
                          <td rowSpan={sharedRowSpan} className="py-2.5 px-1.5 text-center align-middle whitespace-nowrap tabular-nums">
                            <span className="font-mono font-bold text-slate-800 text-sm">
                              {lc.tongSL?.toLocaleString() || "0"}
                            </span>
                            <span className="text-[10px] text-slate-400 font-normal ml-1">SP</span>
                          </td>

                          {boCards ? (
                            renderBoBranchCells(boCards[0])
                          ) : (
                            <>
                              {/* SL Đạt */}
                              <td className="py-2.5 px-2.5 text-center align-middle whitespace-nowrap tabular-nums">
                                {stage === "cat" ? (
                                  metrics.hasCatEntered && metrics.slCatThucTe > 0 ? (
                                    <span className="font-mono font-bold text-emerald-800 text-sm bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200/90 shadow-2xs">
                                      {(metrics.slCatThucTe || 0).toLocaleString()}
                                    </span>
                                  ) : (
                                    <span className="font-mono text-slate-300 text-xs" title="Chưa nhập số lượng cắt thực tế">—</span>
                                  )
                                ) : metrics.slHoanThanh > 0 || metrics.slLoi > 0 ? (
                                  <span className="font-mono font-bold text-emerald-800 text-sm bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200/90 shadow-2xs">
                                    {metrics.slHoanThanh?.toLocaleString()}
                                  </span>
                                ) : (
                                  <span className="font-mono text-slate-300 text-xs">—</span>
                                )}
                              </td>

                              {/* Lỗi / Hụt */}
                              <td className="py-2.5 px-2.5 text-center align-middle whitespace-nowrap tabular-nums">
                                {metrics.slLoi > 0 ? (
                                  <span className="font-mono font-bold text-rose-700 text-xs bg-rose-50 px-2 py-0.5 rounded border border-rose-200 shadow-2xs inline-block">
                                    -{metrics.slLoi} SP
                                  </span>
                                ) : (
                                  <span className="text-slate-300 font-mono font-medium text-xs">0</span>
                                )}
                              </td>
                            </>
                          )}
                        </>
                      )}

                      {!boCards && (
                        <>
                      {/* Người phụ trách */}
                      <td className="py-2.5 px-2.5 align-middle">
                        <div className="space-y-1">
                          <div className="flex items-start gap-1.5 text-xs text-slate-700 font-medium" title={metrics.nguoiTen}>
                            <User className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                            <span className="whitespace-normal break-words leading-snug">{metrics.nguoiTen}</span>
                          </div>
                        </div>
                      </td>

                      {/* Trạng thái */}
                      <td className="py-2.5 px-2.5 text-center align-middle">
                        {stage === "lenh-cat" && onChangeStatusClick ? (
                          <div className="flex flex-col items-center gap-1 w-full">
                            <select
                              value={lc.trangThai}
                              onChange={(e) => onChangeStatusClick(lc, e.target.value as TrangThaiLenhCat)}
                              className={`w-full max-w-[144px] px-1.5 py-1 rounded-lg border font-bold text-[11px] focus:ring-2 focus:ring-teal-500/30 cursor-pointer transition-colors ${getLenhCatStatusSelectClasses(lc.trangThai)}`}
                              title="Đổi trạng thái lệnh cắt"
                            >
                              {(["Nhap", "ChuyenTiep", "DangCat", "HoanThanh", "DaTao"] as TrangThaiLenhCat[]).map((k) => (
                                <option key={k} value={k}>{TRANG_THAI_LC_LABELS[k]}</option>
                              ))}
                            </select>
                            {workflowProgress && (
                              <div
                                className="w-full max-w-[144px] text-left"
                                title={`Tiến độ công đoạn: ${workflowProgress.doneCount}/${workflowProgress.totalCount} (${workflowProgress.percent}%) · ${workflowProgress.currentLabel}`}
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] leading-tight mb-0.5">
                                  <span
                                    className={`truncate font-bold ${
                                      workflowProgress.statusKind === "hoan_tat"
                                        ? "text-emerald-700"
                                        : workflowProgress.statusKind === "co_loi"
                                        ? "text-rose-700"
                                        : workflowProgress.statusKind === "dang_lam"
                                        ? "text-teal-700"
                                        : workflowProgress.statusKind === "cho_qc"
                                        ? "text-amber-700"
                                        : "text-slate-600"
                                    }`}
                                  >
                                    {workflowProgress.currentLabel}
                                  </span>
                                  {workflowProgress.totalCount > 0 && (
                                    <span className="font-mono font-bold text-[9.5px] text-slate-500 shrink-0 tabular-nums">
                                      {workflowProgress.doneCount}/{workflowProgress.totalCount}
                                    </span>
                                  )}
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      workflowProgress.statusKind === "hoan_tat"
                                        ? "bg-emerald-500"
                                        : workflowProgress.statusKind === "co_loi"
                                        ? "bg-rose-500"
                                        : workflowProgress.statusKind === "dang_lam"
                                        ? "bg-teal-500"
                                        : workflowProgress.statusKind === "cho_qc"
                                        ? "bg-amber-500"
                                        : workflowProgress.statusKind === "cho_giao"
                                        ? "bg-indigo-400"
                                        : "bg-slate-300"
                                    }`}
                                    style={{ width: `${Math.max(workflowProgress.percent, workflowProgress.totalCount > 0 ? 6 : 0)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className={`inline-flex items-center justify-center gap-1.5 text-xs px-2 py-0.5 rounded-full font-bold border shadow-2xs max-w-full whitespace-normal leading-tight text-center ${style.bg} ${style.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
                            <span>{TRANG_THAI_CD_LABELS[metrics.tt] || metrics.tt}</span>
                          </span>
                        )}
                      </td>
                        </>
                      )}

                      {/* Màu sắc (Chỉ swatches màu áo / quần) */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-2.5 align-middle">
                        <div className="flex items-center justify-center gap-1 flex-nowrap">
                          {lc.dsMau?.slice(0, 3).map((mau, mi) => {
                            const swatchSrc = (mau.img && !mau.img.includes('/phieu-cat/')) ? mau.img : (lc.hinhAnh && !lc.hinhAnh.includes('/phieu-cat/') ? lc.hinhAnh : "");
                            const cItem = colorProgress.perColor[mi];
                            const needsSupplement = missingColorIdxSet.has(mi);
                            return (
                              <button
                                key={mi}
                                onClick={() => onColorClick?.(lc, mau, mi)}
                                style={{ width: "24px", height: "30px", minWidth: "24px", maxWidth: "24px" }}
                                className={`rounded overflow-hidden relative shadow-2xs hover:scale-110 transition-transform cursor-pointer shrink-0 ${
                                  needsSupplement
                                    ? "border-2 border-amber-500 ring-1 ring-amber-300/70"
                                    : cItem?.entered
                                    ? "border-2 border-emerald-500 ring-1 ring-emerald-300/60"
                                    : cItem?.partial
                                    ? "border-2 border-amber-400"
                                    : "border border-slate-200"
                                }`}
                                title={
                                  needsSupplement
                                    ? `${mau.ten} · Màu thiếu (0 Đạt) - Bấm để nhập bổ sung`
                                    : cItem?.entered
                                    ? `${mau.ten} · ✓ Đã nhập SL (${cItem.totalDat.toLocaleString()} SP) - Bấm để xem/sửa`
                                    : cItem?.partial
                                    ? `${mau.ten} · Đã nhập ${cItem.savedStageCount}/${cItem.expectedStageCount} vế - Bấm để nhập tiếp`
                                    : `${mau.ten} · Chưa nhập SL - Bấm để nhập`
                                }
                              >
                                {swatchSrc ? (
                                  <img 
                                    src={swatchSrc} 
                                    alt={mau.ten} 
                                    style={{ width: "100%", height: "100%", objectFit: "cover" }} 
                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                  />
                                ) : (
                                  <span className="w-full h-full flex items-center justify-center bg-slate-100 text-[8px] font-bold text-slate-400">
                                    {mau.ten?.slice(0, 1)}
                                  </span>
                                )}
                                {needsSupplement ? (
                                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-amber-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                                    !
                                  </span>
                                ) : cItem?.entered ? (
                                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-600 text-white text-[8px] font-black leading-none flex items-center justify-center rounded-tl">
                                    ✓
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}
                          {(lc.dsMau?.length || 0) > 3 && (
                            <span
                              onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                              className="text-[10px] font-bold text-slate-600 cursor-pointer bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 hover:bg-slate-200 shrink-0 whitespace-nowrap"
                            >
                              +{lc.dsMau!.length - 3}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* CỘT RIÊNG: LOGO IN / THÊU (Kế cột Màu Sắc) */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 px-2 text-center align-middle overflow-hidden">
                        {logoUrl ? (
                          <div className="flex flex-col items-center justify-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setZoomImg({
                                  url: logoUrl,
                                  alt: `Hình In/Thêu - ${lc.tenSP}`,
                                });
                              }}
                              style={{ width: "30px", height: "36px", minWidth: "30px", maxWidth: "30px" }}
                              className="rounded-lg border border-purple-300 bg-white hover:border-purple-500 shadow-2xs p-0.5 flex items-center justify-center overflow-hidden hover:scale-110 transition-transform cursor-pointer group relative"
                              title="Logo In/Thêu - Bấm xem to rõ nét"
                            >
                              <img
                                src={logoUrl}
                                alt="Logo"
                                style={{ width: "100%", height: "100%", objectFit: "contain" }}
                                onError={(e) => { e.currentTarget.style.display = "none"; }}
                              />
                              <div className="absolute inset-0 bg-purple-900/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-purple-700">
                                <Maximize2 className="w-2.5 h-2.5 drop-shadow" />
                              </div>
                            </button>
                            {inTheuScope && (
                              <span
                                title={inTheuScope.tooltip}
                                className={`mt-1 inline-flex items-center px-1.5 py-0.2 rounded text-[9.5px] font-bold border whitespace-nowrap ${
                                  inTheuScope.scope === "ao"
                                    ? "bg-sky-50 text-sky-800 border-sky-200"
                                    : inTheuScope.scope === "quan"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-50 text-slate-600 border-slate-200"
                                }`}
                              >
                                {inTheuScope.badgeLabel}
                              </span>
                            )}
                          </div>
                        ) : inTheuState.status === "missing_logo" ? (
                          <span
                            className="inline-flex flex-col items-center justify-center max-w-full px-2 py-1 rounded-md bg-orange-50 text-orange-700 border border-orange-200 leading-tight text-center"
                            title={inTheuScope?.tooltip || `${inTheuState.stageLabel} — Chưa tải hình mẫu In/Thêu`}
                          >
                            <span className="text-[11px] font-bold whitespace-nowrap">{inTheuState.stageLabel}</span>
                            <span className="text-[10px] font-medium text-orange-600 whitespace-nowrap">Chưa có mẫu</span>
                            {inTheuScope && inTheuScope.scope !== "bo" && (
                              <span className="text-[9.5px] font-bold text-sky-800 mt-0.5 whitespace-nowrap">
                                {inTheuScope.badgeLabel}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center max-w-full px-2 py-1 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-semibold leading-tight text-center">
                            Không có in/thêu
                          </span>
                        )}
                      </td>

                      {/* Thao tác */}
                      <td rowSpan={sharedRowSpan} className="py-2.5 pl-2 pr-2.5 text-right align-middle overflow-hidden">
                        {stage === "cat" ? (
                          <div className="w-full max-w-[248px] ml-auto space-y-1.5">
                            {/* Hàng 1: Hành động chính (Chuyển khâu / Nhận việc + Nhập SL) */}
                            <div className="flex items-center justify-end gap-1.5">
                              {transferBtnMeta?.kind === "ready" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onTransferStageClick!(lc)}
                                    className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-white font-bold text-[11px] shadow-2xs transition-all whitespace-nowrap active:scale-95 cursor-pointer ${
                                      transferBtnMeta.isPartialQc
                                        ? "bg-emerald-600 hover:bg-emerald-700"
                                        : "bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700"
                                    }`}
                                    title={transferBtnMeta.title}
                                  >
                                    <ArrowRight className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{transferBtnMeta.label}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                    title={nhapSlUi.title}
                                  >
                                    {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                                    <span>{nhapSlUi.label}</span>
                                  </button>
                                </>
                              ) : transferBtnMeta?.kind === "blocked" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onTransferBlockedClick
                                        ? onTransferBlockedClick(lc, transferBtnMeta.blocker)
                                        : toast.error(transferBtnMeta.blocker.reason, { duration: 7000 })
                                    }
                                    className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] shadow-2xs transition-all whitespace-nowrap active:scale-95 cursor-pointer"
                                    title={transferBtnMeta.title}
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                                    <span className="truncate">{transferBtnMeta.label}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                    title={nhapSlUi.title}
                                  >
                                    {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                                    <span>{nhapSlUi.label}</span>
                                  </button>
                                </>
                              ) : receiveBtnMeta?.kind === "receive" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onReceiveStageClick!(lc)}
                                    className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer"
                                    title={receiveBtnMeta.title}
                                  >
                                    <Play className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{receiveBtnMeta.label}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                    title={nhapSlUi.title}
                                  >
                                    {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                                    <span>{nhapSlUi.label}</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openNhapSLForOrder(lc, colorProgress)}
                                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold text-[11px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 cursor-pointer ${nhapSlUi.className}`}
                                  title={nhapSlUi.title}
                                >
                                  {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <CheckSquare className="w-3.5 h-3.5 shrink-0" />}
                                  <span className="truncate">{nhapSlUi.label}</span>
                                </button>
                              )}
                            </div>

                            {/* Hàng 2: Tiện ích (Về Chờ nhận + Bình luận + Menu + Chi tiết) */}
                            <div className="flex items-center justify-end gap-1">
                              {receiveBtnMeta?.kind === "reset" && (
                                <button
                                  type="button"
                                  onClick={() => onResetToUnreceivedClick!(lc)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[10.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
                                  title={receiveBtnMeta.title}
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>{receiveBtnMeta.label}</span>
                                </button>
                              )}

                              {extraActionLabel && onExtraActionClick && (
                                <button
                                  type="button"
                                  onClick={() => onExtraActionClick(lc)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
                                  title={extraActionLabel}
                                >
                                  <ClipboardList className="w-3 h-3 shrink-0" />
                                  <span>{extraActionLabel}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setCommentRowId(isCommentOpen ? null : lc.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                                  isCommentOpen
                                    ? "bg-teal-600 text-white border-teal-600 shadow-xs"
                                    : commentCount > 0
                                    ? "bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200"
                                    : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                                }`}
                                title={`Bình luận (${commentCount}) — Mở bình luận & tag @ nhân sự phụ trách`}
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>{commentCount}</span>
                              </button>

                              <RowActionMenu
                                items={buildOrderRowMenuItems(lc)}
                                buttonTitle={`Mở menu thao tác cho ${lc.id}`}
                              />

                              <button
                                type="button"
                                onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                                className={`inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                                  isExpanded
                                    ? "bg-teal-50 text-teal-700 border-teal-300"
                                    : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                                }`}
                                title={isExpanded ? "Thu gọn" : "Mở chi tiết màu, tiến trình & thao tác khâu"}
                              >
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        ) : (
                        <div className="flex items-center justify-end gap-1 flex-nowrap">
                          {/* Nhập SL (luôn giữ ngoài ở tất cả các khâu) */}
                          <button
                            onClick={() => openNhapSLForOrder(lc, colorProgress)}
                            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0 ${nhapSlUi.className}`}
                            title={nhapSlUi.title}
                          >
                            {nhapSlUi.isComplete ? <CheckCircle2 className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                            <span>{nhapSlUi.label}</span>
                          </button>

                          {/* Nút thao tác đặc thù theo khâu (VD: Đối soát / Nhập kho) */}
                          {extraActionLabel && onExtraActionClick && (
                            <button
                              onClick={() => onExtraActionClick(lc)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0"
                              title={extraActionLabel}
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              <span>{extraActionLabel}</span>
                            </button>
                          )}

                          {/* Nhận việc / Chuyển sang khâu kế tiếp */}
                          {receiveBtnMeta?.kind === "receive" && (
                            <button
                              onClick={() => onReceiveStageClick!(lc)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0"
                              title={receiveBtnMeta.title}
                            >
                              <Play className="w-3 h-3" />
                              <span>{receiveBtnMeta.label}</span>
                            </button>
                          )}

                          {receiveBtnMeta?.kind === "reset" && (
                            <button
                              type="button"
                              onClick={() => onResetToUnreceivedClick!(lc)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[11.5px] shadow-2xs transition-colors whitespace-nowrap active:scale-95 shrink-0"
                              title={receiveBtnMeta.title}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{receiveBtnMeta.label}</span>
                            </button>
                          )}

                          {transferBtnMeta?.kind === "ready" && (
                            <button
                              onClick={() => onTransferStageClick!(lc)}
                              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-white font-bold text-[11.5px] shadow-2xs transition-all whitespace-nowrap active:scale-95 shrink-0 max-w-[126px] ${
                                transferBtnMeta.isPartialQc
                                  ? "bg-emerald-600 hover:bg-emerald-700"
                                  : "bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700"
                              }`}
                              title={transferBtnMeta.title}
                            >
                              <ArrowRight className="w-3 h-3 shrink-0" />
                              <span className="truncate">{transferBtnMeta.label}</span>
                            </button>
                          )}

                          {transferBtnMeta?.kind === "blocked" && (
                            <button
                              onClick={() =>
                                onTransferBlockedClick
                                  ? onTransferBlockedClick(lc, transferBtnMeta.blocker)
                                  : toast.error(transferBtnMeta.blocker.reason, { duration: 7000 })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11.5px] shadow-2xs transition-all whitespace-nowrap active:scale-95 shrink-0 max-w-[140px]"
                              title={transferBtnMeta.title}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                              <span className="truncate">{transferBtnMeta.label}</span>
                            </button>
                          )}

                          {/* Mở bình luận & tag @ nhân sự phụ trách */}
                          <button
                            type="button"
                            onClick={() => setCommentRowId(isCommentOpen ? null : lc.id)}
                            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors shrink-0 whitespace-nowrap ${
                              isCommentOpen
                                ? "bg-teal-600 text-white border-teal-600 shadow-xs"
                                : commentCount > 0
                                ? "bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-200"
                                : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                            title={`Bình luận (${commentCount}) — Mở bình luận & tag @ nhân sự phụ trách`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{commentCount}</span>
                          </button>

                          {/* Menu chọn gom gọn (Sửa, Nhân bản, In, Hoàn chuyển, Ẩn/Hiện, Xóa) */}
                          <RowActionMenu
                            items={buildOrderRowMenuItems(lc)}
                            buttonTitle={`Mở menu thao tác cho ${lc.id}`}
                          />

                          {/* Mở rộng chi tiết màu & thao tác khâu */}
                          <button
                            onClick={() => setExpandedRowId(isExpanded ? null : lc.id)}
                            className={`inline-flex items-center gap-1 p-1.5 rounded-lg border text-xs font-bold transition-colors shrink-0 ${
                              isExpanded
                                ? "bg-teal-50 text-teal-700 border-teal-300"
                                : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                            title={isExpanded ? "Thu gọn" : "Mở chi tiết màu, tiến trình & thao tác khâu"}
                          >
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        )}
                      </td>
                        </>
                      )}
                    </tr>

                    {/* HÀNG 2 CHO HÀNG BỘ: Thẻ ÁO tách riêng với Thẻ QUẦN (cùng nền lệnh, ngăn cách nét đứt bên trong) */}
                    {boCards && (
                      <tr
                        className={`hover:bg-teal-50/35 transition-colors border-t border-dashed border-slate-300 ${orderRowBgClass}`}
                      >
                        {renderBoBranchCells(boCards[1])}
                      </tr>
                    )}

                    {/* DÒNG MỞ RỘNG (EXPANDED ROW) */}
                    {isExpanded && (
                      <tr className={`bg-slate-50/90 border-t border-dashed border-slate-300 ${orderAccentBorderClass}`}>
                        <td colSpan={colCount} className="p-4">
                          <div className="space-y-3.5">
                            {!hideExpandedColorSummary && (
                              <div>
                                <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                  <Palette className="w-3.5 h-3.5 text-teal-600" /> Chi tiết các màu ({lc.dsMau?.length || 0} màu)
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                                  {lc.dsMau?.map((mau, mi) => (
                                    <div
                                      key={mi}
                                      onClick={() => onColorClick?.(lc, mau, mi)}
                                      className="bg-white p-2.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:shadow-sm transition-all cursor-pointer flex flex-col items-center group relative"
                                    >
                                      <div style={{ width: "54px", height: "66px" }} className="rounded overflow-hidden border border-slate-100 mb-1.5 relative">
                                        {mau.img ? (
                                          <>
                                            <img 
                                              src={mau.img} 
                                              alt={mau.ten} 
                                              style={{ width: "100%", height: "100%", objectFit: "cover" }} 
                                              className="group-hover:scale-105 transition-transform" 
                                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                            />
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setZoomImg({ url: mau.img!, alt: `${mau.ten} - ${lc.tenSP}`, badge: isChuyenNhiet ? undefined : spCode });
                                              }}
                                              className="absolute bottom-1 right-1 p-1 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                                              title="Xem to ảnh màu"
                                            >
                                              <Maximize2 className="w-2.5 h-2.5" />
                                            </button>
                                          </>
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center bg-slate-100 text-[9px] text-slate-400 font-bold">NO</div>
                                        )}
                                      </div>
                                      <span className="font-bold text-xs text-slate-800 truncate w-full text-center">{mau.ten}</span>
                                      <span className="text-[10px] text-sky-700 font-bold mt-1 bg-sky-50 px-2 py-0.5 rounded border border-sky-100">
                                        Nhập số lượng
                                      </span>
                                    </div>
                                  ))}

                                  {/* Ô LOGO IN / THÊU TRONG DÒNG MỞ RỘNG */}
                                  {logoUrl && (
                                    <div
                                      onClick={() => setZoomImg({ url: logoUrl, alt: `Hình In/Thêu - ${lc.tenSP}` })}
                                      className="bg-purple-50/60 p-2.5 rounded-lg border border-purple-200 hover:border-purple-400 hover:shadow-sm transition-all cursor-pointer flex flex-col items-center group relative"
                                      title="Logo In/Thêu - Nhấp để xem ảnh to rõ nét"
                                    >
                                      <div style={{ width: "54px", height: "66px" }} className="rounded bg-white border border-purple-200/80 mb-1.5 p-1 flex items-center justify-center relative overflow-hidden">
                                        <img
                                          src={logoUrl}
                                          alt="Logo In/Thêu"
                                          style={{ width: "100%", height: "100%", objectFit: "contain" }}
                                          className="group-hover:scale-105 transition-transform"
                                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                        />
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setZoomImg({ url: logoUrl, alt: `Hình In/Thêu - ${lc.tenSP}` });
                                          }}
                                          className="absolute bottom-1 right-1 p-1 rounded bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                                          title="Xem to logo"
                                        >
                                          <Maximize2 className="w-2.5 h-2.5" />
                                        </button>
                                      </div>
                                      <span className="font-bold text-xs text-purple-900 truncate w-full text-center">Logo In/Thêu</span>
                                      <span className="text-[10px] text-purple-700 font-bold mt-1 bg-white px-2 py-0.5 rounded border border-purple-200">
                                        Xem ảnh to
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {renderExpandedRow && (
                              <div className={hideExpandedColorSummary ? "" : "pt-2 border-t border-slate-200/80"}>
                                {renderExpandedRow(lc)}
                              </div>
                            )}

                            {!hideExpandedColorSummary && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSummaryModal({ lc, view: "owners" })}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-200 transition-colors"
                                  >
                                    <UsersRound className="w-3.5 h-3.5" /> Phụ trách
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSummaryModal({ lc, view: "cost" })}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-xs border border-amber-200 transition-colors"
                                  >
                                    <Calculator className="w-3.5 h-3.5" /> Giá vốn
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSummaryModal({ lc, view: "debt" })}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-colors"
                                  >
                                    <Wallet className="w-3.5 h-3.5" /> Công nợ
                                  </button>
                                </div>

                                {onGiaCongClick && (() => {
                                  const isBo = (lc.loaiSP || "").toLowerCase().includes("bo");
                                  const isQuanOnly = lc.loaiSP === "Quan" || ((lc.loaiSP || "").toLowerCase().includes("quan") && !isBo);
                                  const isAo = !isQuanOnly && ((lc.loaiSP || "").toLowerCase().includes("ao") || isBo || !lc.loaiSP);
                                  return (
                                    <div className="flex items-center gap-2">
                                      {isAo && (
                                        <button
                                          onClick={() => onGiaCongClick(lc, "ao")}
                                          className="px-3 py-1.5 rounded-md bg-violet-50 text-violet-700 hover:bg-violet-100 font-bold text-xs border border-violet-200 transition-colors"
                                        >
                                          Gia công áo
                                        </button>
                                      )}
                                      {(isBo || isQuanOnly) && (
                                        <button
                                          onClick={() => onGiaCongClick(lc, "quan")}
                                          className="px-3 py-1.5 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs border border-indigo-200 transition-colors"
                                        >
                                          Gia công quần
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* KHUNG BÌNH LUẬN & TAG @ NHÂN SỰ (BẤM "BÌNH LUẬN (X)" ĐỂ MỞ GỌN DƯỚI LỆNH) */}
                    {isCommentOpen && (
                      <tr className={`bg-teal-50/30 border-t border-dashed border-teal-200 ${orderAccentBorderClass}`}>
                        <td colSpan={colCount} className="px-4 py-3">
                          <div className="sticky left-3 w-full max-w-[min(960px,calc(100vw-250px))]">
                            <LenhCatCommentPanel
                              lc={lc}
                              stage={stage}
                              onClose={() => setCommentRowId(null)}
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>

          {/* ===== DÒNG TỔNG KẾT DANH SÁCH (TFOOT) CHUẨN ERP ===== */}
          {list.length > 0 && (
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-800">
                {isCompactProgressStage ? (
                  <>
                    <td colSpan={selectable ? 3 : 2} className="py-3 px-3 uppercase tracking-wider font-black text-slate-700">
                      Tổng cộng ({list.length} lệnh sản xuất)
                    </td>
                    <td className="py-3 px-2 text-center tabular-nums">
                      <div className="font-mono font-black text-slate-800 text-sm whitespace-nowrap">
                        {summary.tongKeHoach.toLocaleString()}{" "}
                        <span className="text-[10px] font-normal text-slate-500">SP</span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] font-semibold">
                        <span className="text-emerald-700 font-mono">Đạt: {summary.tongDat.toLocaleString()}</span>
                        {" · "}
                        <span className={summary.tongLoi > 0 ? "text-rose-600 font-mono font-bold" : "text-slate-400 font-mono"}>
                          Lỗi: {summary.tongLoi > 0 ? `-${summary.tongLoi}` : "0"}
                        </span>
                      </div>
                    </td>
                    <td colSpan={2} className="py-3 px-2 text-center text-xs font-bold text-slate-600">
                      Tiến độ: <span className="text-teal-700 font-mono font-black">{summary.tyLe}%</span>
                    </td>
                    <td colSpan={2} className="py-3 px-2 text-right text-[11px] text-slate-500 font-medium">
                      MIMIN ERP
                    </td>
                  </>
                ) : stage === "lenh-cat" ? (
                  <td colSpan={selectable ? 14 : 13} className="p-0">
                    {(() => {
                      const prod = summary.lenhCatProd;
                      const tyLeCut = prod?.tyLeCat ?? summary.tyLe;
                      return (
                        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 tabular-nums">
                          {/* Trái: Nhãn Tổng cộng + tách Bộ / Lẻ */}
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                              Tổng cộng ({list.length} lệnh sản xuất)
                            </div>
                            {prod?.hasBoOrders && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
                                <span>
                                  Gốc cắt:{" "}
                                  <b className="font-bold text-slate-700">
                                    {summary.tongCat.toLocaleString("vi-VN")}
                                  </b>
                                </span>
                                <span className="text-slate-300">·</span>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200/80 text-[10.5px] font-bold">
                                  Bộ ×2: {prod.tongCatBoGoc.toLocaleString("vi-VN")} →{" "}
                                  {prod.tongCatBoSP.toLocaleString("vi-VN")} SP
                                </span>
                                {prod.tongCatLeSP > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200/80 text-[10.5px] font-bold">
                                    Áo/Quần lẻ: {prod.tongCatLeSP.toLocaleString("vi-VN")} SP
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Phải: 3 cụm số liệu thẳng hàng, sạch sẽ, không xuống dòng vỡ chữ */}
                          <div className="flex flex-wrap items-center gap-5 sm:gap-7">
                            {/* Cụm 1: Kế hoạch & Định lượng vải */}
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Kế hoạch &amp; Vải
                              </div>
                              <div className="mt-0.5 flex items-baseline gap-2 whitespace-nowrap">
                                <span className="text-sm sm:text-base font-extrabold text-slate-800">
                                  {(prod?.tongKeHoachSP ?? summary.tongKeHoach).toLocaleString("vi-VN")}
                                  <span className="ml-1 text-[11px] font-semibold text-slate-400">SP</span>
                                </span>
                                {prod?.hasBoOrders && (
                                  <span className="text-[11px] font-medium text-slate-500">
                                    (gốc {summary.tongKeHoach.toLocaleString("vi-VN")})
                                  </span>
                                )}
                                {summary.tongKgVai > 0 && (
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                                    {summary.tongKgVai.toLocaleString("vi-VN", { maximumFractionDigits: 3 })} kg
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Cụm 2: Thực tế cắt & Lỗi */}
                            <div className="sm:border-l sm:border-slate-200 sm:pl-5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Thực tế cắt (quy đổi)
                              </div>
                              <div className="mt-0.5 flex items-baseline gap-2.5 whitespace-nowrap">
                                <span className="text-sm sm:text-base font-black text-emerald-700">
                                  {(prod?.tongCatSP ?? summary.tongCat).toLocaleString("vi-VN")}
                                  <span className="ml-1 text-[11px] font-semibold text-emerald-600/80">SP</span>
                                </span>
                                <span
                                  className={`text-xs font-bold ${
                                    summary.tongLoi > 0 ? "text-rose-600" : "text-slate-400"
                                  }`}
                                >
                                  Lỗi: {summary.tongLoi.toLocaleString("vi-VN")}
                                </span>
                              </div>
                            </div>

                            {/* Cụm 3: Tiến độ */}
                            <div className="sm:border-l sm:border-slate-200 sm:pl-5 min-w-[110px]">
                              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <span>Tiến độ cắt</span>
                                <span className="text-xs font-black text-teal-700">{tyLeCut}%</span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-28 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all duration-300"
                                  style={{ width: `${Math.min(100, Math.max(0, tyLeCut))}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                ) : (
                  <>
                    <td colSpan={selectable ? 8 : 7} className="py-3 px-3 uppercase tracking-wider font-black text-slate-700">
                      Tổng cộng ({list.length} lệnh sản xuất)
                    </td>
                    <>
                      <td className="py-3 px-2.5 text-center font-mono font-black text-slate-800 text-sm whitespace-nowrap tabular-nums">
                        {summary.tongKeHoach.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">SP</span>
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono font-black text-emerald-800 text-sm whitespace-nowrap tabular-nums">
                        {summary.tongDat.toLocaleString()} <span className="text-[10px] font-normal text-emerald-600">SP</span>
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono font-black text-sm whitespace-nowrap tabular-nums">
                        {summary.tongLoi > 0 ? (
                          <span className="text-rose-600">-{summary.tongLoi.toLocaleString()} SP</span>
                        ) : (
                          <span className="text-slate-400">0 SP</span>
                        )}
                      </td>
                    </>
                    <td colSpan={2} className="py-3 px-2 text-center text-xs font-bold text-slate-600">
                      Tiến độ: <span className="text-teal-700 font-mono font-black">{summary.tyLe}%</span>
                    </td>
                    <td colSpan={3} className="py-3 px-2 text-right text-[11px] text-slate-500 font-medium">
                      MIMIN ERP
                    </td>
                  </>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {zoomImg && (
        <ImageLightbox src={zoomImg.url} alt={zoomImg.alt} badge={zoomImg.badge} onClose={() => setZoomImg(null)} />
      )}

      {printModalLC && (
        <ChonPhieuInModal
          open={!!printModalLC}
          onClose={() => setPrintModalLC(null)}
          lenhCat={printModalLC}
        />
      )}

      {summaryModal && (
        <LenhCatSummaryModal
          lc={summaryModal.lc}
          view={summaryModal.view}
          onClose={() => setSummaryModal(null)}
        />
      )}
    </div>
  );
}

// Giữ lại alias LenhCatTableView cho tương thích ngược
export const LenhCatTableView = LenhCatListView;
