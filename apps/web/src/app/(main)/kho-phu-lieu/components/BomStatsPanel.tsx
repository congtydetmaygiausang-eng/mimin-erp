"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Edit2,
  Layers,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Shirt,
  Table2,
  Trash2,
} from "lucide-react";
import { formatVND, type KhoVai } from "@/lib/data/real-data";
import type { BomStorageBackend } from "../bom-stats-storage";
import {
  BOM_PART_LABELS,
  findUnassignedKhoItems,
  PRODUCT_TYPE_DEFS,
  PRODUCT_TYPE_ORDER,
  summarizeProductBom,
  type BomPartType,
  type ProductBomItem,
  type ProductTypeKey,
  type ReconciledBomRow,
} from "../bom-stats-utils";
import { parsePhuLieuGhiChuAndImage } from "./InventoryTable";

export interface BomStatsPanelProps {
  inventory: KhoVai[];
  inventoryImages: Record<string, string>;
  bomItems: ProductBomItem[];
  bomLoading: boolean;
  bomSaving: boolean;
  storageBackend: BomStorageBackend;
  hasPersistedConfig: boolean;
  onAddNew: (loaiSP: ProductTypeKey, prefilledSku?: string) => void;
  onEditItem: (item: ProductBomItem) => void;
  onDeleteItem: (item: ProductBomItem) => Promise<void>;
  onResetFromKho: (loaiSP?: ProductTypeKey) => Promise<void>;
  onPersistInitialToSupabase: () => Promise<void>;
  onQuickNhapKho: (maVT: string) => void;
}

const BATCH_PRESETS = [100, 300, 500, 1000] as const;

export function BomStatsPanel({
  inventory,
  inventoryImages,
  bomItems,
  bomLoading,
  bomSaving,
  storageBackend,
  hasPersistedConfig,
  onAddNew,
  onEditItem,
  onDeleteItem,
  onResetFromKho,
  onPersistInitialToSupabase,
  onQuickNhapKho,
}: BomStatsPanelProps) {
  const [selectedView, setSelectedView] = useState<ProductTypeKey | "all">("AoTru");
  const [batchQty, setBatchQty] = useState<number>(300);
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showUnassigned, setShowUnassigned] = useState<boolean>(true);

  const byProductType = useMemo(() => {
    return Object.fromEntries(
      PRODUCT_TYPE_ORDER.map((key) => [
        key,
        summarizeProductBom(key, bomItems, inventory, batchQty),
      ])
    ) as Record<ProductTypeKey, ReturnType<typeof summarizeProductBom>>;
  }, [bomItems, inventory, batchQty]);

  const activeType: ProductTypeKey = selectedView === "all" ? "AoTru" : selectedView;
  const activeResult = byProductType[activeType];

  const unassignedItems = useMemo(
    () => findUnassignedKhoItems(activeType, bomItems, inventory),
    [activeType, bomItems, inventory]
  );

  // Tập hợp danh sách vật tư duy nhất dùng cho bảng Ma Trận So Sánh 4 Mẫu
  const comparisonRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        targetType: ProductBomItem["targetType"];
        maVT: string;
        displayName: string;
        displayCode: string;
        dvt: string;
        donGiaKho: number;
        tonKho: number;
        status: ReconciledBomRow["status"];
        boPhan: BomPartType;
        cells: Partial<Record<ProductTypeKey, ReconciledBomRow>>;
      }
    >();

    for (const typeKey of PRODUCT_TYPE_ORDER) {
      for (const row of byProductType[typeKey].rows) {
        const key = `${row.bom.targetType}:${row.bom.maVT.toUpperCase()}`;
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            key,
            targetType: row.bom.targetType,
            maVT: row.bom.maVT,
            displayName: row.displayName,
            displayCode: row.displayCode,
            dvt: row.dvt,
            donGiaKho: row.donGiaKho,
            tonKho: row.tonKho,
            status: row.status,
            boPhan: row.bom.boPhan,
            cells: { [typeKey]: row },
          });
        } else {
          existing.cells[typeKey] = row;
        }
      }
    }

    const partOrder: Record<BomPartType, number> = { ao: 1, quan: 2, chung: 3 };
    return Array.from(map.values()).sort(
      (a, b) => partOrder[a.boPhan] - partOrder[b.boPhan] || a.displayName.localeCompare(b.displayName, "vi")
    );
  }, [byProductType]);

  const renderStatusBadge = (row: ReconciledBomRow) => {
    if (row.status === "missing_in_kho") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertTriangle className="w-3 h-3" /> Chưa có trong Kho
        </span>
      );
    }
    if (row.status === "out_of_stock") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          Hết tồn kho (0)
        </span>
      );
    }
    if (row.status === "low_stock") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
          Thiếu {row.shortfallForBatch.toLocaleString("vi-VN")} {row.dvt}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" /> Khớp & đủ kho
      </span>
    );
  };

  const renderGroupSection = (part: BomPartType, rows: ReconciledBomRow[]) => {
    const partRows = rows.filter((r) => r.bom.boPhan === part);
    const showEmptyPantsNote = part === "quan" && !PRODUCT_TYPE_DEFS[activeType].hasPants && partRows.length === 0;
    if (partRows.length === 0 && !showEmptyPantsNote) return null;

    const partBorder =
      part === "ao"
        ? "border-sky-200/80 bg-sky-50/40"
        : part === "quan"
          ? "border-violet-200/80 bg-violet-50/40"
          : "border-slate-200 bg-slate-50/60";
    const partBadge =
      part === "ao"
        ? "bg-sky-100 text-sky-800 border-sky-200"
        : part === "quan"
          ? "bg-violet-100 text-violet-800 border-violet-200"
          : "bg-slate-200/70 text-slate-700 border-slate-300";

    return (
      <div key={part} className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${partBorder}`}>
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${partBadge}`}>
              {BOM_PART_LABELS[part]}
            </span>
            <span className="text-xs font-bold text-slate-700">
              {partRows.length} vật tư
            </span>
          </div>
          {partRows.length > 0 && (
            <div className="text-xs font-bold text-slate-600">
              Chi phí phần này:{" "}
              <span className="text-teal-700">
                {formatVND(partRows.reduce((s, r) => s + r.costPerProduct, 0))}/sp
              </span>
            </div>
          )}
        </div>

        {showEmptyPantsNote ? (
          <div className="px-4 py-3 text-xs text-slate-500 italic">
            Mẫu {PRODUCT_TYPE_DEFS[activeType].label} là áo lẻ — không sử dụng vật tư Quần (Dây kéo, Thun quần...).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3.5">Vật Tư Đối Chiếu Từ Kho</th>
                  <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Định mức / 1 SP</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Đơn giá Kho</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Chi phí / 1 SP</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    Cần cho {batchQty.toLocaleString("vi-VN")} SP
                  </th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Tồn Kho Hiện Có</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Đối Chiếu & Tối Đa</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {partRows.map((row) => {
                  const isGroup = row.bom.targetType !== "sku";
                  const isExpanded = expandedGroupKey === row.bom.id;
                  const imgInfo = row.matchedItem
                    ? parsePhuLieuGhiChuAndImage(
                        row.matchedItem.ghiChu,
                        row.matchedItem.hinhAnh,
                        row.matchedItem.maVT,
                        inventoryImages,
                        row.matchedItem.mauSac,
                        row.matchedItem.tenVT,
                        row.matchedItem.loai
                      )
                    : { note: "", imageUrl: "" };

                  return (
                    <React.Fragment key={row.bom.id}>
                      <tr className="hover:bg-teal-50/25 transition-colors">
                        {/* Cột 1: Tên + Mã + Ảnh */}
                        <td className="py-3 px-3.5 min-w-[240px]">
                          <div className="flex items-start gap-2.5">
                            <div className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                              {imgInfo.imageUrl ? (
                                <img
                                  src={imgInfo.imageUrl}
                                  alt={row.displayName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Boxes className="w-4 h-4 text-teal-600/70" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-extrabold text-slate-800 text-xs sm:text-sm">
                                  {row.displayName}
                                </span>
                                {!row.bom.batBuoc && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                    Tùy chọn
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                  {row.displayCode}
                                </span>
                                <span className="text-[11px] text-slate-500 font-medium">
                                  {row.loaiKho}
                                </span>
                                {isGroup && row.groupItems.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedGroupKey(isExpanded ? null : row.bom.id)
                                    }
                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 px-1.5 py-0.5 rounded border border-teal-200 cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <>
                                        <ChevronUp className="w-3 h-3" /> Ẩn {row.groupItems.length} màu
                                      </>
                                    ) : (
                                      <>
                                        <ChevronDown className="w-3 h-3" /> Xem tồn {row.groupItems.length} màu ({row.inStockVariantCount} màu còn hàng)
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                              {row.bom.ghiChu && (
                                <div className="text-[11px] text-slate-500 mt-1">{row.bom.ghiChu}</div>
                              )}
                              {row.scopeWarning && (
                                <div className="text-[11px] font-semibold text-amber-700 mt-1 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" /> {row.scopeWarning}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Cột 2: Định mức / 1 SP */}
                        <td className="py-3 px-2.5 text-center whitespace-nowrap">
                          <div className="font-black text-slate-800 text-sm tabular-nums">
                            {row.bom.soLuong1SP.toLocaleString("vi-VN")}
                          </div>
                          <div className="text-[10px] text-slate-500 font-semibold">{row.dvt} / sp</div>
                        </td>

                        {/* Cột 3: Đơn giá kho */}
                        <td className="py-3 px-2.5 text-right whitespace-nowrap font-mono text-slate-700 font-semibold">
                          {formatVND(row.donGiaKho)}
                          <div className="text-[10px] text-slate-400 font-sans">/{row.dvt}</div>
                        </td>

                        {/* Cột 4: Chi phí / 1 SP */}
                        <td className="py-3 px-2.5 text-right whitespace-nowrap font-mono font-bold text-teal-800">
                          {formatVND(row.costPerProduct)}
                        </td>

                        {/* Cột 5: Cần cho batchQty */}
                        <td className="py-3 px-2.5 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-800 tabular-nums">
                            {row.requiredForBatch.toLocaleString("vi-VN")} {row.dvt}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {formatVND(row.totalCostForBatch)}
                          </div>
                        </td>

                        {/* Cột 6: Tồn kho hiện có */}
                        <td className="py-3 px-2.5 text-right whitespace-nowrap">
                          <div
                            className={`font-black tabular-nums ${
                              row.tonKho > 0 ? "text-emerald-700" : "text-rose-600"
                            }`}
                          >
                            {row.tonKho.toLocaleString("vi-VN")} {row.dvt}
                          </div>
                          {isGroup && (
                            <div className="text-[10px] text-slate-500">
                              {row.inStockVariantCount}/{row.totalVariantCount} màu &gt; 0
                            </div>
                          )}
                        </td>

                        {/* Cột 7: Đối chiếu */}
                        <td className="py-3 px-3 text-center whitespace-nowrap space-y-1">
                          <div>{renderStatusBadge(row)}</div>
                          {row.maxProducibleUnits !== null && (
                            <div className="text-[10px] text-slate-500 font-medium">
                              Làm tối đa:{" "}
                              <b className="text-slate-800">
                                {row.maxProducibleUnits.toLocaleString("vi-VN")}
                              </b>{" "}
                              SP
                            </div>
                          )}
                        </td>

                        {/* Cột 8: Thao tác */}
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!isGroup && row.matchedItem && (
                              <button
                                type="button"
                                onClick={() => onQuickNhapKho(row.matchedItem!.maVT)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition cursor-pointer"
                                title="Nhập thêm mã phụ liệu này vào Kho"
                              >
                                + Nhập
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditItem(row.bom)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition cursor-pointer"
                              title="Chỉnh sửa định mức"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === row.bom.id ? (
                              <button
                                type="button"
                                disabled={bomSaving}
                                onClick={async () => {
                                  await onDeleteItem(row.bom);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold transition cursor-pointer"
                              >
                                Xác nhận
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(row.bom.id)}
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                                title="Xóa khỏi định mức"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Breakdown tồn kho theo từng màu nếu là nhóm Bo cổ / Nút */}
                      {isGroup && isExpanded && row.groupItems.length > 0 && (
                        <tr>
                          <td colSpan={8} className="bg-slate-50/90 px-4 py-3 border-t border-slate-200/80">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[11px] font-bold text-slate-700">
                                Chi tiết tồn kho {row.groupItems.length} màu trong Kho phụ liệu:
                              </span>
                              <span className="text-[11px] text-slate-500">
                                Tổng tồn: <b>{row.tonKho.toLocaleString("vi-VN")}</b> {row.dvt}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-60 overflow-y-auto pr-1">
                              {row.groupItems.map((variant) => {
                                const vStock = Number(variant.tonKho) || 0;
                                return (
                                  <div
                                    key={variant.maVT}
                                    className={`p-2 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
                                      vStock > 0
                                        ? "bg-white border-emerald-200"
                                        : "bg-slate-100/70 border-slate-200 text-slate-500"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="font-mono font-bold text-[10px] text-teal-800 truncate">
                                        {variant.maVT}
                                      </div>
                                      <div className="truncate font-medium text-slate-700" title={variant.tenVT}>
                                        {variant.mauSac || variant.tenVT}
                                      </div>
                                      <div
                                        className={`font-bold tabular-nums ${
                                          vStock > 0 ? "text-emerald-700" : "text-rose-600"
                                        }`}
                                      >
                                        {vStock.toLocaleString("vi-VN")} {variant.dvt}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onQuickNhapKho(variant.maVT)}
                                      className="px-1.5 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                                      title={`Nhập kho ${variant.maVT}`}
                                    >
                                      +
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 1. Thanh điều khiển trên cùng: Giả lập lô SX + Trạng thái Supabase + Actions */}
      <div className="bg-white/95 rounded-2xl border border-slate-200/90 shadow-sm p-4 md:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                <Layers className="w-5 h-5 text-teal-700" />
                <span>Thống Kê & Đối Chiếu Vật Tư 4 Mẫu Sản Phẩm</span>
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  hasPersistedConfig && storageBackend !== "local"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                <Database className="w-3 h-3" />
                {bomSaving
                  ? "Đang đồng bộ Supabase..."
                  : hasPersistedConfig && storageBackend !== "local"
                    ? `Đã lưu đồng bộ Supabase (${storageBackend})`
                    : "Bản tự đối chiếu trực tiếp từ Kho hiện có"}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Đơn giá, tên vật tư và tồn kho được đối chiếu trực tiếp từ <b>{inventory.length} mã phụ liệu</b> đang có trong Kho. Áo tách riêng Quần — không bị lẫn vật tư.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasPersistedConfig && (
              <button
                type="button"
                disabled={bomSaving || bomLoading}
                onClick={onPersistInitialToSupabase}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Lưu bộ chuẩn lên Supabase</span>
              </button>
            )}
            <button
              type="button"
              disabled={bomSaving || bomLoading}
              onClick={() => onResetFromKho(selectedView === "all" ? undefined : selectedView)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              title="Quét lại Kho phụ liệu hiện có và khôi phục chuẩn đối chiếu"
            >
              <RotateCcw className="w-3.5 h-3.5 text-teal-700" />
              <span>
                {selectedView === "all"
                  ? "Đối chiếu chuẩn cả 4 mẫu từ Kho"
                  : `Đối chiếu chuẩn ${PRODUCT_TYPE_DEFS[activeType].shortLabel}`}
              </span>
            </button>
            <button
              type="button"
              disabled={bomSaving}
              onClick={() => onAddNew(activeType)}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm vật tư vào định mức</span>
            </button>
          </div>
        </div>

        {/* Bộ tính nhanh theo số lượng SX */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-700">Ước tính nhu cầu cho lô hàng:</span>
            <div className="flex items-center gap-1.5">
              {BATCH_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBatchQty(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    batchQty === preset
                      ? "bg-teal-700 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {preset.toLocaleString("vi-VN")} SP
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                step={10}
                value={batchQty || ""}
                onChange={(e) => setBatchQty(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-black text-slate-800 text-center focus:bg-white focus:border-teal-500"
              />
              <span className="text-slate-500 font-medium">SP</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedView("all")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                selectedView === "all"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>So sánh 4 mẫu</span>
            </button>
            {PRODUCT_TYPE_ORDER.map((key) => {
              const def = PRODUCT_TYPE_DEFS[key];
              const active = selectedView === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedView(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-teal-700 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {def.shortLabel} ({byProductType[key].summary.totalItems})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. 4 Thẻ Tổng Quan 4 Loại Sản Phẩm */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {PRODUCT_TYPE_ORDER.map((key) => {
          const def = PRODUCT_TYPE_DEFS[key];
          const { summary } = byProductType[key];
          const isSelected = selectedView === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedView(key)}
              className={`text-left rounded-2xl border p-4 transition-all cursor-pointer shadow-2xs ${
                isSelected
                  ? "bg-white border-teal-600 ring-2 ring-teal-500/20 shadow-md"
                  : "bg-white/90 border-slate-200/90 hover:border-teal-300 hover:bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className={`inline-flex px-2 py-0.5 rounded-lg text-[10px] font-black border ${def.badgeClass}`}>
                    {def.shortLabel}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 mt-1.5">{def.label}</h3>
                </div>
                <Shirt className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400 font-semibold">Chi phí PL / 1 SP</div>
                  <div className="font-black text-teal-800 text-sm tabular-nums mt-0.5">
                    {formatVND(summary.costPerProduct)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400 font-semibold">
                    Kho đủ làm tối đa
                  </div>
                  <div
                    className={`font-black text-sm tabular-nums mt-0.5 ${
                      (summary.maxProducibleUnits || 0) > 0 ? "text-emerald-700" : "text-rose-600"
                    }`}
                  >
                    {summary.maxProducibleUnits === null
                      ? "—"
                      : `${summary.maxProducibleUnits.toLocaleString("vi-VN")} SP`}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="text-slate-500">
                  {summary.totalItems} mục (Áo: {summary.aoCount}
                  {def.hasPants ? ` · Quần: ${summary.quanCount}` : ""} · Chung: {summary.chungCount})
                </span>
                {summary.shortfallItemCount > 0 ? (
                  <span className="text-rose-600 font-bold">
                    Thiếu {summary.shortfallItemCount} mục cho {batchQty} SP
                  </span>
                ) : (
                  <span className="text-emerald-700 font-bold">Đủ cho lô {batchQty} SP</span>
                )}
              </div>
              {summary.limitingItemName && (summary.maxProducibleUnits ?? 0) < batchQty && (
                <div className="mt-1 text-[10px] text-amber-700 truncate" title={summary.limitingItemName}>
                  Giới hạn tại: <b>{summary.limitingItemName}</b>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. Nội dung chính: Ma trận so sánh 4 mẫu HOẶC Bảng chi tiết 1 mẫu */}
      {bomLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-teal-600" />
          <span>Đang tải & đối chiếu bảng thống kê vật tư từ Supabase...</span>
        </div>
      ) : selectedView === "all" ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Bảng Ma Trận Đối Chiếu Vật Tư: Áo Tròn · Áo Trụ · Bộ Tròn · Bộ Trụ
              </h3>
              <p className="text-xs text-slate-500">
                Hiển thị định mức sử dụng cho 1 SP của từng loại & tồn kho thực tế trong Kho phụ liệu (bấm vào tên cột hoặc từng thẻ ở trên để chỉnh sửa chi tiết).
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 text-slate-600 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200">
                  <th className="py-3 px-3.5">Vật Tư Trong Kho</th>
                  <th className="py-3 px-2.5 text-center">Bộ phận</th>
                  <th className="py-3 px-2.5 text-right">Đơn giá Kho</th>
                  <th className="py-3 px-2.5 text-right">Tồn Kho</th>
                  {PRODUCT_TYPE_ORDER.map((typeKey) => (
                    <th key={typeKey} className="py-3 px-2.5 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedView(typeKey)}
                        className="hover:text-teal-700 underline decoration-dotted cursor-pointer font-extrabold"
                      >
                        {PRODUCT_TYPE_DEFS[typeKey].shortLabel}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisonRows.map((row) => (
                  <tr key={row.key} className="hover:bg-teal-50/25 transition-colors">
                    <td className="py-2.5 px-3.5">
                      <div className="font-bold text-slate-800">{row.displayName}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                          {row.displayCode}
                        </span>
                        <span className="text-[10px] text-slate-400">ĐVT: {row.dvt}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                        {BOM_PART_LABELS[row.boPhan]}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-mono font-semibold text-slate-700">
                      {formatVND(row.donGiaKho)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                      <span className={`font-black tabular-nums ${row.tonKho > 0 ? "text-emerald-700" : "text-rose-600"}`}>
                        {row.tonKho.toLocaleString("vi-VN")} {row.dvt}
                      </span>
                    </td>
                    {PRODUCT_TYPE_ORDER.map((typeKey) => {
                      const cell = row.cells[typeKey];
                      return (
                        <td key={typeKey} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          {cell ? (
                            <button
                              type="button"
                              onClick={() => onEditItem(cell.bom)}
                              className="inline-flex flex-col items-center px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-900 transition cursor-pointer"
                              title="Bấm để chỉnh sửa định mức này"
                            >
                              <span className="font-black text-xs">
                                {cell.bom.soLuong1SP} {cell.dvt}
                              </span>
                              <span className="text-[10px] text-teal-700 font-mono">
                                {formatVND(cell.costPerProduct)}
                              </span>
                            </button>
                          ) : (
                            <span className="text-slate-300 font-bold">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-bold border-t-2 border-slate-200 text-xs">
                  <td colSpan={4} className="py-3 px-3.5 text-right text-slate-700">
                    Tổng chi phí phụ liệu / 1 SP (ước tính theo giá Kho hiện có):
                  </td>
                  {PRODUCT_TYPE_ORDER.map((typeKey) => (
                    <td key={typeKey} className="py-3 px-2.5 text-center font-mono font-black text-teal-800">
                      {formatVND(byProductType[typeKey].summary.costPerProduct)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Header chi tiết của mẫu đang chọn */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-lg text-xs font-black border ${PRODUCT_TYPE_DEFS[activeType].badgeClass}`}>
                  {PRODUCT_TYPE_DEFS[activeType].label}
                </span>
                <span className="text-xs text-slate-500">
                  {PRODUCT_TYPE_DEFS[activeType].description}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-600">
                <span>
                  Chi phí PL / 1 SP:{" "}
                  <b className="text-teal-800 font-mono text-sm">
                    {formatVND(activeResult.summary.costPerProduct)}
                  </b>
                </span>
                <span>•</span>
                <span>
                  Dự toán lô {batchQty.toLocaleString("vi-VN")} SP:{" "}
                  <b className="text-slate-900 font-mono text-sm">
                    {formatVND(activeResult.summary.totalBatchCost)}
                  </b>
                </span>
                <span>•</span>
                <span>
                  Khớp kho:{" "}
                  <b className="text-emerald-700">
                    {activeResult.summary.matchedKhoCount}/{activeResult.summary.totalItems} mục
                  </b>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAddNew(activeType)}
              className="px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm vật tư cho {PRODUCT_TYPE_DEFS[activeType].shortLabel}</span>
            </button>
          </div>

          {activeResult.rows.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center space-y-2">
              <Boxes className="w-8 h-8 mx-auto text-slate-300" />
              <div className="text-sm font-bold text-slate-700">
                Chưa có vật tư nào trong định mức {PRODUCT_TYPE_DEFS[activeType].label}
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onResetFromKho(activeType)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Tự đối chiếu chuẩn từ Kho
                </button>
                <button
                  type="button"
                  onClick={() => onAddNew(activeType)}
                  className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                >
                  + Thêm thủ công
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {(["ao", "quan", "chung"] as BomPartType[]).map((part) =>
                renderGroupSection(part, activeResult.rows)
              )}
            </div>
          )}

          {/* Khối đối chiếu các mã phụ liệu còn lại đang có trong Kho */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowUnassigned((v) => !v)}
              className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <div>
                  <div className="text-xs font-black text-slate-800">
                    Đối chiếu Kho phụ liệu — {unassignedItems.length} mã phù hợp khác trong Kho chưa gắn vào {PRODUCT_TYPE_DEFS[activeType].shortLabel}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Giúp anh rà soát các mã bọc đóng gói khác hoặc phụ liệu mới thêm (PL-*) để gắn nhanh vào mẫu này
                  </div>
                </div>
              </div>
              {showUnassigned ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {showUnassigned && (
              <div className="p-4">
                {unassignedItems.length === 0 ? (
                  <div className="text-xs text-slate-500 italic text-center py-2">
                    Toàn bộ các mã phụ liệu phù hợp trong Kho đều đã được đối chiếu cho {PRODUCT_TYPE_DEFS[activeType].label}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {unassignedItems.map((item) => (
                      <div
                        key={item.maVT}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white flex items-center justify-between gap-2.5 transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                              {item.maVT}
                            </span>
                            <span className="text-[10px] text-slate-500">{item.loai}</span>
                          </div>
                          <div className="font-bold text-xs text-slate-800 truncate mt-1" title={item.tenVT}>
                            {item.tenVT}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Giá: <b className="text-slate-700">{formatVND(item.donGia)}</b>/{item.dvt} · Tồn:{" "}
                            <b className={Number(item.tonKho) > 0 ? "text-emerald-700" : "text-rose-600"}>
                              {(Number(item.tonKho) || 0).toLocaleString("vi-VN")}
                            </b>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddNew(activeType, item.maVT)}
                          className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          + Gắn
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
