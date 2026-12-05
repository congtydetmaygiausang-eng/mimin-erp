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
      <div className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-3 sm:p-4`}>
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 animate-in zoom-in-95">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#0F3D4C] to-[#1a5668] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5 text-teal-200" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold tracking-tight">
                  {isEditing ? "Cập Nhật Mẫu Công Đoạn" : "Tạo Mẫu Công Đoạn Mới"}
                </h3>
                <p className="text-xs text-teal-100/85 mt-0.5">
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

          {/* Template Name + Summary KPIs */}
          <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 space-y-3 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Tên Mẫu Công Đoạn <span className="text-rose-500">*</span>
                </label>
                <input
                  className="w-full px-3.5 py-2 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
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
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shadow-xs transition"
                title="Sắp xếp công đoạn theo đúng thứ tự quy trình sản xuất 10 bước"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-teal-600" />
                Sắp đúng 10 bước
              </button>
            </div>

            {/* Live KPI Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2">
                <div className="text-[11px] font-medium text-slate-500">Tổng công đoạn</div>
                <div className="text-sm font-bold text-slate-800 dark:text-white mt-0.5">
                  {summary.totalStages} khâu
                </div>
              </div>
              <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800 px-3 py-2">
                <div className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                  Nội bộ ({summary.noiBoCount})
                </div>
                <div className="text-sm font-bold text-teal-800 dark:text-teal-200 mt-0.5">
                  {summary.noiBoDonGia.toLocaleString("vi-VN")}đ
                </div>
              </div>
              <div className="rounded-xl bg-fuchsia-50/70 dark:bg-fuchsia-950/30 border border-fuchsia-200/80 dark:border-fuchsia-800 px-3 py-2">
                <div className="text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-300">
                  GC ngoài ({summary.ngoaiCount})
                </div>
                <div className="text-sm font-bold text-fuchsia-800 dark:text-fuchsia-200 mt-0.5">
                  {summary.ngoaiDonGia.toLocaleString("vi-VN")}đ
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3 py-2">
                <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Tổng đơn giá / SP
                </div>
                <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {summary.totalDonGia.toLocaleString("vi-VN")}đ
                </div>
              </div>
            </div>

            {/* Preset quick-fill */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
                <Sparkles className="w-3 h-3 text-violet-500" />
                Nạp mẫu chuẩn:
              </span>
              {STANDARD_MAU_CONG_DOAN.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleRequestPreset(preset)}
                  className="px-2.5 py-1 rounded-lg border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 hover:bg-violet-50 dark:hover:bg-violet-950/50 text-xs font-semibold text-violet-700 dark:text-violet-300 transition"
                >
                  {preset.ten} ({preset.giaCong.length})
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Stage List */}
          <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2 bg-white dark:bg-slate-900">
            <div className="hidden sm:grid grid-cols-12 gap-2 px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <div className="col-span-2">Thứ tự</div>
              <div className="col-span-5">Công đoạn &amp; Phụ trách</div>
              <div className="col-span-2 text-center">Phân loại</div>
              <div className="col-span-2 text-right">Đơn giá / SP</div>
              <div className="col-span-1 text-center">Xóa</div>
            </div>

            {stages.length === 0 ? (
              <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-6 text-center text-sm text-slate-500">
                Chưa có công đoạn nào. Hãy nhập tên công đoạn bên dưới hoặc bấm <strong>Nạp mẫu chuẩn</strong> ở trên.
              </div>
            ) : (
              stages.map((item: any, index: number) => {
                const isOutsource = isStageOutsourceType(item);
                const stageName = String(item?.tenCongDoan || "");
                return (
                  <div
                    key={`${item?.id || "stage"}-${index}`}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:border-teal-400/60 hover:bg-white dark:hover:bg-slate-800 px-3 py-2 transition"
                  >
                    {/* Step Number + Move */}
                    <div className="sm:col-span-2 flex items-center gap-1.5">
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                          isOutsource
                            ? "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/60 dark:text-fuchsia-300"
                            : "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                        }`}
                      >
                        B{index + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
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

            {/* Stage Name + Default Assignee */}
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
                <div className="text-[11px] text-slate-500 truncate mt-1 px-0.5">
                  Phụ trách mặc định: <span className="font-medium text-slate-600 dark:text-slate-300">{item.nguoiTen}</span>
                </div>
              )}
            </div>

                    {/* Noi bo / GC ngoai Toggle */}
                    <div className="sm:col-span-2 flex sm:justify-center">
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
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition whitespace-nowrap ${
                          isOutsource
                            ? "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 hover:bg-fuchsia-100 dark:bg-fuchsia-950/40 dark:text-fuchsia-300 dark:border-fuchsia-800"
                            : "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800"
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
                    </div>

                    {/* Unit Price */}
                    <div className="sm:col-span-2 flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Đơn giá công đoạn ${stageName}`}
                        className="w-full text-sm font-bold text-right text-slate-800 dark:text-white bg-transparent focus:outline-none"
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

                    {/* Delete Stage Button -> always opens ConfirmDialog */}
                    <div className="sm:col-span-1 flex justify-end sm:justify-center">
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
                  </div>
                );
              })
            )}
          </div>

          {/* Add New Stage Input */}
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  className="w-full px-3.5 py-2 border border-slate-300 dark:border-slate-600 rounded-xl text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 pr-24"
                  placeholder="Nhập tên công đoạn mới (VD: Thêu logo, Khuy nút, Ủi)..."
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
                    className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      previewNewLoai === "xuong_ngoai"
                        ? "bg-fuchsia-100 text-fuchsia-700"
                        : "bg-teal-100 text-teal-700"
                    }`}
                  >
                    {previewNewLoai === "xuong_ngoai" ? "GC ngoài" : "Nội bộ"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddCustomStep}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold whitespace-nowrap transition shadow-xs"
              >
                <Plus className="w-4 h-4" />
                Thêm
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-slate-500">
              Tổng chi phí gia công:{" "}
              <span className="text-base font-extrabold text-emerald-600 ml-1">
                {summary.totalDonGia.toLocaleString("vi-VN")}đ/sp
              </span>
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2 rounded-xl bg-[#0F3D4C] hover:bg-[#155266] text-white text-sm font-bold shadow-md transition"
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
