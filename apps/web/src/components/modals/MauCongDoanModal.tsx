"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Factory,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui";
import {
  cloneGiaCongStages,
  inferStageLoaiNguoi,
  isStageOutsourceType,
  moveStageImmutable,
  removeStageAtIndexImmutable,
  sortStagesByStandardOrder,
  STANDARD_MAU_CONG_DOAN,
  summarizeMauCongDoan,
  type StandardMauCongDoanItem,
} from "@/lib/mau-cong-doan-defaults";

export type MauCongDoanFormState = {
  id: string;
  ten: string;
  giaCong: any[];
};

export interface MauCDModalProps {
  dsMauCongDoan: any[];
  newMauCD: MauCongDoanFormState;
  setNewMauCD: Dispatch<SetStateAction<MauCongDoanFormState>>;
  customStepName: string;
  setCustomStepName: (v: string) => void;
  onClose: () => void;
  onSave: () => void;
  zIndexClass?: string;
}

export function MauCDModal({
  dsMauCongDoan,
  newMauCD,
  setNewMauCD,
  customStepName,
  setCustomStepName,
  onClose,
  onSave,
  zIndexClass = "z-[70]",
}: MauCDModalProps) {
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | null>(null);
  const [pendingPreset, setPendingPreset] = useState<StandardMauCongDoanItem | null>(null);

  const stages = Array.isArray(newMauCD?.giaCong) ? newMauCD.giaCong : [];
  const summary = summarizeMauCongDoan(stages);
  const isEditing = dsMauCongDoan.some(
    (x: any) => x.id === newMauCD.id && Boolean(newMauCD.id)
  );
  const pendingStage =
    pendingDeleteIndex !== null && pendingDeleteIndex >= 0 && pendingDeleteIndex < stages.length
      ? stages[pendingDeleteIndex]
      : null;

  const handleAddCustomStep = () => {
    const name = customStepName.trim();
    if (!name) {
      toast.error("Vui lòng nhập tên công đoạn mới");
      return;
    }
    const newId = "cd_" + Date.now();
    const loaiNguoi = inferStageLoaiNguoi(name);
    setNewMauCD((prev) => ({
      ...prev,
      giaCong: [
        ...(Array.isArray(prev.giaCong) ? prev.giaCong : []),
        {
          id: newId,
          tenCongDoan: name,
          loaiNguoi,
          nguoiMa: "",
          nguoiTen: "",
          donGia: 0,
          soLuong: 0,
          thanhTien: 0,
          daThanhToan: 0,
          conLai: 0,
          trangThaiTT: "chua_tra",
        },
      ],
    }));
    setCustomStepName("");
  };

  const handleConfirmDeleteStage = () => {
    if (pendingDeleteIndex === null || pendingDeleteIndex < 0 || pendingDeleteIndex >= stages.length) {
      setPendingDeleteIndex(null);
      return;
    }
    const stageName = String(stages[pendingDeleteIndex]?.tenCongDoan || `Công đoạn #${pendingDeleteIndex + 1}`).trim();
    const targetIdx = pendingDeleteIndex;
    setNewMauCD((prev) => ({
      ...prev,
      giaCong: removeStageAtIndexImmutable(prev.giaCong || [], targetIdx),
    }));
    setPendingDeleteIndex(null);
    toast.info(`Đã xóa công đoạn "${stageName}"`);
  };

  const applyPreset = (preset: StandardMauCongDoanItem) => {
    setNewMauCD((prev) => ({
      ...prev,
      ten: prev.ten.trim() ? prev.ten : preset.ten,
      giaCong: cloneGiaCongStages(preset.giaCong),
    }));
    setPendingPreset(null);
    toast.success(`Đã nạp bộ công đoạn chuẩn "${preset.ten}" (${preset.giaCong.length} khâu)`);
  };

  const handleRequestPreset = (preset: StandardMauCongDoanItem) => {
    if (stages.length > 0) {
      setPendingPreset(preset);
      return;
    }
    applyPreset(preset);
  };

  const handleSave = () => {
    if (!newMauCD.ten.trim()) {
      toast.error("Vui lòng nhập tên mẫu công đoạn");
      return;
    }
    if (stages.length === 0) {
      toast.error("Mẫu công đoạn phải có ít nhất 1 công đoạn");
      return;
    }
    const emptyStageIdx = stages.findIndex((s: any) => !String(s?.tenCongDoan || "").trim());
    if (emptyStageIdx !== -1) {
      toast.error(`Công đoạn B${emptyStageIdx + 1} chưa có tên, vui lòng nhập tên hoặc xóa bớt`);
      return;
    }
    onSave();
    toast.success("Đã lưu mẫu công đoạn");
  };

  const previewNewLoai = customStepName.trim() ? inferStageLoaiNguoi(customStepName.trim()) : null;

  return (
    <>
      <div className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4`}>
        <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-3xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 animate-in zoom-in-95">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0F3D4C] to-[#1a5668] text-white px-3.5 py-2.5 sm:px-5 sm:py-4 flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5 text-teal-200" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-lg font-bold tracking-tight truncate">
                  {isEditing ? "Cập Nhật Mẫu Công Đoạn" : "Tạo Mẫu Công Đoạn Mới"}
                </h3>
                <p className="hidden sm:block text-xs text-teal-100/85 mt-0.5">
                  Quản lý thứ tự quy trình, phân loại Nội bộ / Gia công ngoài và đơn giá trên mỗi sản phẩm
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng modal mẫu công đoạn"
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body (Template Info + KPIs + Stage List) so mobile PWA never squeezes the list */}
          <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-900">
            {/* Template Name + Summary KPIs */}
            <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Tên Mẫu Công Đoạn <span className="text-rose-500">*</span>
                  </label>
                  <input
                    className="w-full px-3 py-1.5 sm:px-3.5 sm:py-2 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                    placeholder="VD: Áo Cổ Tròn Chuẩn, Bộ Cổ Trụ..."
                    value={newMauCD.ten}
                    onChange={(e) => setNewMauCD((prev) => ({ ...prev, ten: e.target.value }))}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewMauCD((prev) => ({
                      ...prev,
                      giaCong: sortStagesByStandardOrder(prev.giaCong || []),
                    }));
                    toast.success("Đã sắp xếp lại theo thứ tự 10 bước chuẩn");
                  }}
                  disabled={stages.length < 2}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shadow-xs transition shrink-0"
                  title="Sắp xếp công đoạn theo đúng thứ tự quy trình sản xuất 10 bước"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-teal-600" />
                  Sắp đúng 10 bước
                </button>
              </div>

              {/* Live KPI Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 sm:px-3 sm:py-2">
                  <div className="text-[10px] sm:text-[11px] font-medium text-slate-500">Tổng công đoạn</div>
                  <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white mt-0.5 tabular-nums">
                    {summary.totalStages} khâu
                  </div>
                </div>
                <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800 px-2.5 py-1.5 sm:px-3 sm:py-2">
                  <div className="text-[10px] sm:text-[11px] font-medium text-teal-700 dark:text-teal-300">
                    Nội bộ ({summary.noiBoCount})
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-teal-200 mt-0.5 tabular-nums">
                    {summary.noiBoDonGia.toLocaleString("vi-VN")}đ
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800 px-2.5 py-1.5 sm:px-3 sm:py-2">
                  <div className="text-[10px] sm:text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    GC ngoài ({summary.ngoaiCount})
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-amber-200 mt-0.5 tabular-nums">
                    {summary.ngoaiDonGia.toLocaleString("vi-VN")}đ
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 sm:px-3 sm:py-2">
                  <div className="text-[10px] sm:text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    Tổng đơn giá / SP
                  </div>
                  <div className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                    {summary.totalDonGia.toLocaleString("vi-VN")}đ
                  </div>
                </div>
              </div>

              {/* Preset quick-fill (horizontal swipe on mobile) */}
              <div className="flex items-center gap-1.5 pt-0.5 tab-scroll-mobile sm:flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-0.5 shrink-0">
                  <Sparkles className="w-3 h-3 text-teal-600" />
                  Nạp mẫu:
                </span>
                {STANDARD_MAU_CONG_DOAN.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleRequestPreset(preset)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-teal-50 hover:border-teal-300 dark:hover:bg-teal-950/50 text-xs font-semibold text-[#0F3D4C] dark:text-teal-300 transition shrink-0 whitespace-nowrap"
                  >
                    {preset.ten} ({preset.giaCong.length})
                  </button>
                ))}
              </div>
            </div>

            {/* Stage List */}
            <div className="px-3 py-2.5 sm:px-5 sm:py-3 space-y-2">
              <div className="hidden sm:grid grid-cols-12 gap-2 px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <div className="col-span-2">Thứ tự</div>
                <div className="col-span-5">Công đoạn &amp; Phụ trách</div>
                <div className="col-span-2 text-center">Phân loại</div>
                <div className="col-span-2 text-right">Đơn giá / SP</div>
                <div className="col-span-1 text-center">Xóa</div>
              </div>

              {stages.length === 0 ? (
                <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-5 text-center text-sm text-slate-500">
                  Chưa có công đoạn nào. Hãy nhập tên công đoạn bên dưới hoặc bấm <strong>Nạp mẫu</strong> ở trên.
                </div>
              ) : (
                stages.map((item: any, index: number) => {
                  const isOutsource = isStageOutsourceType(item);
                  const stageName = String(item?.tenCongDoan || "");
                  return (
                    <div
                      key={`${item?.id || "stage"}-${index}`}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-12 gap-x-2 gap-y-2 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:border-teal-400/60 hover:bg-white dark:hover:bg-slate-800 px-2.5 py-2 sm:px-3 transition"
                    >
                      {/* Step Number + Move */}
                      <div className="sm:col-span-2 flex items-center gap-1 shrink-0">
                        <span
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center shrink-0 ${
                            isOutsource
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                          }`}
                        >
                          B{index + 1}
                        </span>
                        <div className="flex items-center">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() =>
                              setNewMauCD((prev) => ({
                                ...prev,
                                giaCong: moveStageImmutable(prev.giaCong || [], index, "up"),
                              }))
                            }
                            aria-label={`Đưa công đoạn ${stageName} lên`}
                            title="Di chuyển lên"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 disabled:opacity-25 disabled:pointer-events-none"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === stages.length - 1}
                            onClick={() =>
                              setNewMauCD((prev) => ({
                                ...prev,
                                giaCong: moveStageImmutable(prev.giaCong || [], index, "down"),
                              }))
                            }
                            aria-label={`Đưa công đoạn ${stageName} xuống`}
                            title="Di chuyển xuống"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 disabled:opacity-25 disabled:pointer-events-none"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Stage Name + Default Assignee (sm:) */}
                      <div className="sm:col-span-5 min-w-0">
                        <input
                          aria-label={`Tên công đoạn B${index + 1}`}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-800 dark:text-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 focus:outline-none transition"
                          value={stageName}
                          onChange={(e) => {
                            const nextTen = e.target.value;
                            setNewMauCD((prev) => ({
                              ...prev,
                              giaCong: (prev.giaCong || []).map((row: any, idx: number) =>
                                idx === index ? { ...row, tenCongDoan: nextTen } : row
                              ),
                            }));
                          }}
                        />
                        {item?.nguoiTen && (
                          <div className="hidden sm:block text-[11px] text-slate-500 truncate mt-1 px-0.5">
                            Phụ trách mặc định: <span className="font-medium text-slate-600 dark:text-slate-300">{item.nguoiTen}</span>
                          </div>
                        )}
                      </div>

                      {/* Delete button - Row 1 right on mobile, last col on sm: */}
                      <div className="sm:col-span-1 sm:order-last flex justify-end sm:justify-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteIndex(index);
                          }}
                          aria-label={`Xóa công đoạn ${stageName || `B${index + 1}`}`}
                          title="Xóa công đoạn này"
                          className="p-1.5 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Mobile Row 2: Noi bo + Assignee + Don gia cleanly in 1 line without empty gaps */}
                      <div className="col-span-3 flex items-center justify-between gap-2 sm:contents">
                        <div className="sm:col-span-2 flex items-center gap-1.5 min-w-0 sm:justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              const nextLoai = isOutsource ? "noi_bo" : "xuong_ngoai";
                              setNewMauCD((prev) => ({
                                ...prev,
                                giaCong: (prev.giaCong || []).map((row: any, idx: number) =>
                                  idx === index ? { ...row, loaiNguoi: nextLoai } : row
                                ),
                              }));
                            }}
                            title="Bấm để đổi phân loại Nội bộ / Gia công ngoài"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition whitespace-nowrap shrink-0 ${
                              isOutsource
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                                : "bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800"
                            }`}
                          >
                            {isOutsource ? (
                              <>
                                <Factory className="w-3 h-3" />
                                GC ngoài
                              </>
                            ) : (
                              <>
                                <Building2 className="w-3 h-3" />
                                Nội bộ
                              </>
                            )}
                          </button>
                          {item?.nguoiTen && (
                            <span className="sm:hidden text-[11px] text-slate-500 truncate">
                              {item.nguoiTen}
                            </span>
                          )}
                        </div>

                        {/* Unit Price */}
                        <div className="w-[116px] sm:w-auto sm:col-span-2 flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20 shrink-0">
                          <input
                            type="number"
                            min={0}
                            aria-label={`Đơn giá công đoạn ${stageName}`}
                            className="w-full text-sm font-bold text-right text-slate-800 dark:text-white bg-transparent focus:outline-none tabular-nums"
                            placeholder="0"
                            value={item?.donGia ?? ""}
                            onChange={(e) => {
                              const nextDonGia = Math.max(0, parseInt(e.target.value, 10) || 0);
                              setNewMauCD((prev) => ({
                                ...prev,
                                giaCong: (prev.giaCong || []).map((row: any, idx: number) =>
                                  idx === index ? { ...row, donGia: nextDonGia } : row
                                ),
                              }));
                            }}
                          />
                          <span className="text-xs font-semibold text-slate-400 shrink-0">đ</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Add New Stage Input */}
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  className="w-full px-3 py-1.5 sm:px-3.5 sm:py-2 border border-slate-300 dark:border-slate-600 rounded-xl text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 pr-20"
                  placeholder="Thêm công đoạn (VD: Ủi, Thêu)..."
                  value={customStepName}
                  onChange={(e) => setCustomStepName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && pendingDeleteIndex === null && !pendingPreset) {
                      e.preventDefault();
                      handleAddCustomStep();
                    }
                  }}
                />
                {previewNewLoai && (
                  <span
                    className={`absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                      previewNewLoai === "xuong_ngoai"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-teal-100 text-teal-800"
                    }`}
                  >
                    {previewNewLoai === "xuong_ngoai" ? "GC ngoài" : "Nội bộ"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddCustomStep}
                className="inline-flex items-center gap-1 px-3 py-2 sm:px-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition shadow-xs shrink-0"
              >
                <Plus className="w-4 h-4" />
                Thêm
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0 safe-padding-bottom">
            <div className="text-[11px] sm:text-xs text-slate-500">
              <span className="hidden sm:inline">Tổng chi phí gia công: </span>
              <span className="sm:hidden">Tổng: </span>
              <span className="text-sm sm:text-base font-extrabold text-emerald-600 ml-0.5 tabular-nums">
                {summary.totalDonGia.toLocaleString("vi-VN")}đ/sp
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 sm:px-4 rounded-xl border border-slate-300 dark:border-slate-600 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-4 py-2 sm:px-5 rounded-xl bg-[#0F3D4C] hover:bg-[#155266] text-white text-xs sm:text-sm font-bold shadow-md transition"
              >
                Lưu Mẫu
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Deleting a Stage */}
      <ConfirmDialog
        open={Boolean(pendingStage)}
        onClose={() => setPendingDeleteIndex(null)}
        onConfirm={handleConfirmDeleteStage}
        variant="danger"
        title="Xác nhận xóa công đoạn"
        description={
          pendingStage && pendingDeleteIndex !== null
            ? `Bạn có đồng ý xóa công đoạn "${String(pendingStage.tenCongDoan || `B${pendingDeleteIndex + 1}`).trim()}" (Đơn giá: ${(Number(pendingStage.donGia) || 0).toLocaleString("vi-VN")}đ/sp) khỏi mẫu "${newMauCD.ten.trim() || "đang chỉnh sửa"}" không?\n\nCông đoạn này sẽ bị gỡ khỏi danh sách khi bạn bấm Đồng ý xóa.`
            : ""
        }
        confirmLabel="Đồng ý xóa"
        cancelLabel="Huỷ"
      />

      {/* Confirmation Dialog for Replacing Stages with Standard Preset */}
      <ConfirmDialog
        open={Boolean(pendingPreset)}
        onClose={() => setPendingPreset(null)}
        onConfirm={() => pendingPreset && applyPreset(pendingPreset)}
        variant="warning"
        title="Xác nhận nạp mẫu chuẩn"
        description={
          pendingPreset
            ? `Danh sách hiện tại đang có ${stages.length} công đoạn. Bạn có đồng ý thay thế bằng bộ chuẩn "${pendingPreset.ten}" (${pendingPreset.giaCong.length} công đoạn) không?`
            : ""
        }
        confirmLabel="Đồng ý nạp mẫu"
        cancelLabel="Huỷ"
      />
    </>
  );
}
