"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Coins,
  Layers,
  Loader2,
  PackageCheck,
  Plus,
  Save,
  Search,
  X,
} from "lucide-react";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { formatVND, type KhoVai } from "@/lib/data/real-data";
import {
  BOM_PART_LABELS,
  buildBomItemId,
  GROUP_BO_SKU,
  GROUP_NUT_SKU,
  getScopeWarning,
  isBoInventoryItem,
  isNutInventoryItem,
  PRODUCT_TYPE_DEFS,
  PRODUCT_TYPE_ORDER,
  reconcileBomItemWithInventory,
  type BomPartType,
  type BomTargetType,
  type ProductBomItem,
  type ProductTypeKey,
} from "../bom-stats-utils";

export interface BomItemModalProps {
  open: boolean;
  mode: "create" | "edit";
  onClose: () => void;
  inventory: KhoVai[];
  initialLoaiSP: ProductTypeKey;
  editingItem?: ProductBomItem | null;
  prefilledSku?: string | null;
  onSubmitCreate: (payload: {
    loaiSPList: ProductTypeKey[];
    targetType: BomTargetType;
    maVT: string;
    tenVTThamChieu: string;
    boPhan: BomPartType;
    soLuong1SP: number;
    dvtMacDinh: string;
    batBuoc: boolean;
    ghiChu: string;
  }) => Promise<void>;
  onSubmitEdit: (updated: ProductBomItem) => Promise<void>;
}

export function BomItemModal({
  open,
  mode,
  onClose,
  inventory,
  initialLoaiSP,
  editingItem,
  prefilledSku,
  onSubmitCreate,
  onSubmitEdit,
}: BomItemModalProps) {
  const [selectedTypes, setSelectedTypes] = useState<ProductTypeKey[]>([initialLoaiSP]);
  const [targetKey, setTargetKey] = useState<string>("");
  const [boPhan, setBoPhan] = useState<BomPartType>("chung");
  const [soLuong1SP, setSoLuong1SP] = useState<string>("1");
  const [batBuoc, setBatBuoc] = useState<boolean>(true);
  const [ghiChu, setGhiChu] = useState<string>("");
  const [pickerSearch, setPickerSearch] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const boCount = useMemo(() => inventory.filter(isBoInventoryItem).length, [inventory]);
  const nutCount = useMemo(() => inventory.filter(isNutInventoryItem).length, [inventory]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmitting(false);
    setPickerSearch("");

    if (mode === "edit" && editingItem) {
      setSelectedTypes([editingItem.loaiSP]);
      setTargetKey(
        editingItem.targetType === "group_bo"
          ? GROUP_BO_SKU
          : editingItem.targetType === "group_nut"
            ? GROUP_NUT_SKU
            : editingItem.maVT
      );
      setBoPhan(editingItem.boPhan);
      setSoLuong1SP(String(editingItem.soLuong1SP));
      setBatBuoc(editingItem.batBuoc);
      setGhiChu(editingItem.ghiChu || "");
      return;
    }

    setSelectedTypes([initialLoaiSP]);
    if (prefilledSku) {
      setTargetKey(prefilledSku);
      const found = inventory.find((item) => item.maVT === prefilledSku);
      const tenLower = `${found?.tenVT || ""} ${found?.maVT || ""}`.toLowerCase();
      if (tenLower.includes("quần") || tenLower.includes("quan") || tenLower.includes("thun") || tenLower.includes("kéo") || tenLower.includes("tui lot") || tenLower.includes("túi lót")) {
        setBoPhan(PRODUCT_TYPE_DEFS[initialLoaiSP].hasPants ? "quan" : "chung");
      } else if (isBoInventoryItem(found || { maVT: prefilledSku, tenVT: "", loai: "" }) || isNutInventoryItem(found || { maVT: prefilledSku, tenVT: "", loai: "" }) || tenLower.includes("cổ")) {
        setBoPhan("ao");
      } else {
        setBoPhan("chung");
      }
    } else {
      setTargetKey("");
      setBoPhan("chung");
    }
    setSoLuong1SP("1");
    setBatBuoc(true);
    setGhiChu("");
  }, [open, mode, editingItem, initialLoaiSP, prefilledSku, inventory]);

  const parsedTarget = useMemo<{
    targetType: BomTargetType;
    maVT: string;
    tenVTThamChieu: string;
    dvtMacDinh: string;
  }>(() => {
    if (targetKey === GROUP_BO_SKU) {
      return {
        targetType: "group_bo",
        maVT: GROUP_BO_SKU,
        tenVTThamChieu: `Bo cổ theo màu (${boCount} màu trong kho)`,
        dvtMacDinh: "bộ",
      };
    }
    if (targetKey === GROUP_NUT_SKU) {
      return {
        targetType: "group_nut",
        maVT: GROUP_NUT_SKU,
        tenVTThamChieu: `Nút áo theo màu (${nutCount} màu trong kho)`,
        dvtMacDinh: "bộ",
      };
    }
    const found = inventory.find((item) => item.maVT.toUpperCase() === targetKey.trim().toUpperCase());
    if (found) {
      return {
        targetType: "sku",
        maVT: found.maVT,
        tenVTThamChieu: found.tenVT,
        dvtMacDinh: found.dvt || "sp",
      };
    }
    return {
      targetType: "sku",
      maVT: targetKey.trim(),
      tenVTThamChieu: editingItem?.tenVTThamChieu || targetKey.trim(),
      dvtMacDinh: editingItem?.dvtMacDinh || "sp",
    };
  }, [targetKey, boCount, nutCount, inventory, editingItem]);

  const filteredInventory = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = inventory.filter((item) => {
      if (!q) return true;
      return [item.maVT, item.tenVT, item.loai, item.mauSac].some((v) =>
        (v || "").toLowerCase().includes(q)
      );
    });
    // Đưa nhóm Phụ liệu lên đầu để anh chọn nhanh trước 56 mã màu Bo/Nút
    return [...list].sort((a, b) => {
      const aGroup = isBoInventoryItem(a) || isNutInventoryItem(a) ? 1 : 0;
      const bGroup = isBoInventoryItem(b) || isNutInventoryItem(b) ? 1 : 0;
      if (aGroup !== bGroup) return aGroup - bGroup;
      return a.maVT.localeCompare(b.maVT, "vi");
    });
  }, [inventory, pickerSearch]);

  const previewReconcile = useMemo(() => {
    if (!parsedTarget.maVT) return null;
    const rate = Math.max(0, Number(soLuong1SP) || 0);
    const sampleBom: ProductBomItem = {
      id: buildBomItemId(selectedTypes[0] || initialLoaiSP, parsedTarget.targetType, parsedTarget.maVT),
      loaiSP: selectedTypes[0] || initialLoaiSP,
      targetType: parsedTarget.targetType,
      maVT: parsedTarget.maVT,
      tenVTThamChieu: parsedTarget.tenVTThamChieu,
      boPhan,
      soLuong1SP: rate,
      dvtMacDinh: parsedTarget.dvtMacDinh,
      batBuoc,
      ghiChu,
      thuTu: 1,
    };
    return reconcileBomItemWithInventory(sampleBom, inventory, 100);
  }, [parsedTarget, soLuong1SP, selectedTypes, initialLoaiSP, boPhan, batBuoc, ghiChu, inventory]);

  const scopeWarnings = useMemo(() => {
    if (!parsedTarget.maVT) return [];
    const matched = previewReconcile?.matchedItem || null;
    return selectedTypes
      .map((t) => getScopeWarning(t, parsedTarget.targetType, matched))
      .filter((w): w is string => Boolean(w));
  }, [selectedTypes, parsedTarget, previewReconcile]);

  const toggleType = (key: ProductTypeKey) => {
    setSelectedTypes((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((item) => item !== key) : prev;
      }
      return [...prev, key];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedTarget.maVT) {
      setError("Vui lòng chọn vật tư từ Kho phụ liệu");
      return;
    }
    const rate = Number(soLuong1SP);
    if (!Number.isFinite(rate) || rate <= 0) {
      setError("Định mức / 1 SP phải lớn hơn 0");
      return;
    }
    if (selectedTypes.length === 0) {
      setError("Vui lòng chọn ít nhất 1 loại sản phẩm");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (mode === "edit" && editingItem) {
        await onSubmitEdit({
          ...editingItem,
          targetType: parsedTarget.targetType,
          maVT: parsedTarget.maVT,
          tenVTThamChieu: parsedTarget.tenVTThamChieu,
          boPhan,
          soLuong1SP: rate,
          dvtMacDinh: parsedTarget.dvtMacDinh,
          batBuoc,
          ghiChu: ghiChu.trim(),
        });
      } else {
        await onSubmitCreate({
          loaiSPList: selectedTypes,
          targetType: parsedTarget.targetType,
          maVT: parsedTarget.maVT,
          tenVTThamChieu: parsedTarget.tenVTThamChieu,
          boPhan,
          soLuong1SP: rate,
          dvtMacDinh: parsedTarget.dvtMacDinh,
          batBuoc,
          ghiChu: ghiChu.trim(),
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu định mức vật tư");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={() => !submitting && onClose()}
      maxWidth="2xl"
      className="bg-white dark:bg-[#1C2128] overflow-hidden"
    >
      <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              {mode === "create" ? <Plus className="w-5 h-5" /> : <Layers className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black truncate">
                {mode === "create" ? "Thêm vật tư vào Bảng thống kê mẫu SP" : "Chỉnh sửa định mức vật tư"}
              </h2>
              <p className="text-xs text-teal-100/90 truncate">
                Liên kết trực tiếp với dữ liệu Kho phụ liệu & lưu đồng bộ lên Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Chọn loại sản phẩm */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              {mode === "create" ? "Áp dụng cho loại sản phẩm (có thể chọn nhiều):" : "Loại sản phẩm:"}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRODUCT_TYPE_ORDER.map((key) => {
                const def = PRODUCT_TYPE_DEFS[key];
                const active = selectedTypes.includes(key);
                const disabled = mode === "edit" && editingItem?.loaiSP !== key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={disabled}
                    onClick={() => mode === "create" && toggleType(key)}
                    className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      active
                        ? "border-teal-600 bg-teal-50 text-teal-900 shadow-2xs ring-2 ring-teal-500/20"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-extrabold text-xs">{def.shortLabel}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">{def.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chọn vật tư đối chiếu từ Kho */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                Vật tư liên kết từ Kho Phụ Liệu ({inventory.length} mã hiện có):
              </label>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Lọc nhanh mã hoặc tên VT..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-teal-500"
                />
              </div>
            </div>

            <select
              value={targetKey}
              onChange={(e) => setTargetKey(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 focus:bg-white focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            >
              <option value="">-- Chọn nhóm màu hoặc mã phụ liệu trong kho --</option>
              <optgroup label="Nhóm theo màu (Tự đối chiếu toàn bộ màu trong Kho)">
                <option value={GROUP_BO_SKU}>
                  [NHÓM MÀU] Bo cổ theo màu vải ({boCount} mã BO-* trong kho)
                </option>
                <option value={GROUP_NUT_SKU}>
                  [NHÓM MÀU] Nút áo theo màu vải ({nutCount} mã NUT-* trong kho)
                </option>
              </optgroup>
              <optgroup label={`Mã cụ thể trong Kho (${filteredInventory.length} mã)`}>
                {filteredInventory.map((item) => (
                  <option key={item.maVT} value={item.maVT}>
                    {item.maVT} — {item.tenVT} ({formatVND(item.donGia)}/{item.dvt} · Tồn: {(Number(item.tonKho) || 0).toLocaleString("vi-VN")})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Preview đối chiếu live */}
          {previewReconcile && (
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/50 p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-teal-900">
                  <PackageCheck className="w-4 h-4 text-teal-700" />
                  <span>Đối chiếu trực tiếp với Kho hiện tại:</span>
                </div>
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-teal-200 text-teal-800">
                  {previewReconcile.displayCode}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                  <div className="text-slate-400">ĐVT trong kho</div>
                  <div className="font-bold text-slate-800 mt-0.5">{previewReconcile.dvt}</div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                  <div className="text-slate-400">Đơn giá kho</div>
                  <div className="font-bold text-slate-800 mt-0.5">{formatVND(previewReconcile.donGiaKho)}</div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                  <div className="text-slate-400">Tồn kho hiện có</div>
                  <div className={`font-bold mt-0.5 ${previewReconcile.tonKho > 0 ? "text-emerald-700" : "text-rose-600"}`}>
                    {previewReconcile.tonKho.toLocaleString("vi-VN")} {previewReconcile.dvt}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                  <div className="text-slate-400">Chi phí / 1 SP</div>
                  <div className="font-bold text-teal-700 mt-0.5 flex items-center gap-1">
                    <Coins className="w-3 h-3" />
                    {formatVND(previewReconcile.costPerProduct)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {scopeWarnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div className="space-y-0.5">
                <div className="font-bold">Cảnh báo logic bộ phận:</div>
                {scopeWarnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            </div>
          )}

          {/* Bộ phận + Định mức + Bắt buộc */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Bộ phận sử dụng:</label>
              <select
                value={boPhan}
                onChange={(e) => setBoPhan(e.target.value as BomPartType)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-teal-500"
              >
                {(Object.entries(BOM_PART_LABELS) as [BomPartType, string][]).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Định mức / 1 SP ({parsedTarget.dvtMacDinh}):
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={soLuong1SP}
                onChange={(e) => setSoLuong1SP(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-teal-500"
                placeholder="VD: 1 hoặc 2"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Tính vào năng lực tồn kho:</label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={batBuoc}
                  onChange={(e) => setBatBuoc(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span className="text-xs font-semibold text-slate-700">
                  {batBuoc ? "Bắt buộc phải đủ kho" : "Tùy chọn / tham khảo"}
                </span>
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">Ghi chú kỹ thuật / quy cách dùng:</label>
            <input
              type="text"
              value={ghiChu}
              onChange={(e) => setGhiChu(e.target.value)}
              placeholder="VD: Xuất cho xưởng may quần (2 dây kéo túi hông) hoặc theo màu phối..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:bg-white focus:border-teal-500"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang lưu Supabase...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{mode === "create" ? "Thêm & Lưu Supabase" : "Lưu thay đổi"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
