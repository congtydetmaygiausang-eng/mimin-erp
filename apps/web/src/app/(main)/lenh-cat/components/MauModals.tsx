// ============ 2 MODAL: MAU CONG DOAN + MAU CHI PHI ============
// Tối ưu responsive PWA Mobile & đồng bộ phong cách MIMIN ERP

import { useEffect, useState } from "react";
import { Plus, Sparkles, Trash2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_CHI_PHI_CO_DINH_FALLBACK } from "@/lib/mau-chi-phi-defaults";
export { MauCDModal } from "@/components/modals/MauCongDoanModal";

const LEGACY_COST_LABELS: Record<string, string> = {
  baoBi: "Bao bì",
  temNhan: "Tem nhãn",
  khauHao: "Khấu hao",
};

interface CostRow {
  uid: string;
  name: string;
  amount: number;
}

function chiPhiRecordToRows(chiPhi: Record<string, any> | undefined): CostRow[] {
  return Object.entries(chiPhi || {}).map(([rawKey, val], idx) => ({
    uid: `cp_row_${idx}_${rawKey}`,
    name: LEGACY_COST_LABELS[rawKey] || rawKey,
    amount: Math.max(0, Number(val) || 0),
  }));
}

function rowsToChiPhiRecord(rows: CostRow[]): Record<string, number> {
  const next: Record<string, number> = {};
  rows.forEach((r, idx) => {
    const clean = r.name.trim() || `Khoản mục ${idx + 1}`;
    next[clean] = (next[clean] || 0) + (Number(r.amount) || 0);
  });
  return next;
}

// ============ MODAL MAU CHI PHI ============
export function MauCPModal({
  dsMauChiPhi,
  newMauCP,
  setNewMauCP,
  customCostName,
  setCustomCostName,
  onClose,
  onSave,
}: {
  dsMauChiPhi: any[];
  newMauCP: any;
  setNewMauCP: (v: any) => void;
  customCostName: string;
  setCustomCostName: (v: string) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const isEditing = dsMauChiPhi.some((x: any) => x.id === newMauCP.id && newMauCP.id !== "");
  const [rows, setRows] = useState<CostRow[]>(() => chiPhiRecordToRows(newMauCP?.chiPhi));

  useEffect(() => {
    setRows(chiPhiRecordToRows(newMauCP?.chiPhi));
    // Chỉ đồng bộ lại khi mở/đổi sang mẫu khác
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newMauCP?.id]);

  const updateRowsAndParent = (updater: (prev: CostRow[]) => CostRow[]) => {
    setRows((prev) => {
      const next = updater(prev);
      setNewMauCP((p: any) => ({ ...p, chiPhi: rowsToChiPhiRecord(next) }));
      return next;
    });
  };

  const totalCost = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const handleAddCost = () => {
    const clean = customCostName.trim();
    if (!clean) {
      toast.error("Vui lòng nhập tên chi phí mới");
      return;
    }
    if (rows.some((r) => r.name.trim().toLowerCase() === clean.toLowerCase())) {
      toast.info(`Khoản mục "${clean}" đã có trong bảng`);
      return;
    }
    updateRowsAndParent((prev) => [
      ...prev,
      { uid: `cp_row_${Date.now()}_${prev.length}`, name: clean, amount: 0 },
    ]);
    setCustomCostName("");
  };

  const applyPresetRows = (tenMau: string, chiPhiMap: Record<string, number>) => {
    const presetRows = chiPhiRecordToRows(chiPhiMap);
    setRows(presetRows);
    setNewMauCP((prev: any) => ({
      ...prev,
      ten: prev.ten?.trim() ? prev.ten : tenMau,
      chiPhi: { ...chiPhiMap },
    }));
    toast.success(`Đã nạp mẫu "${tenMau}"`);
  };

  const handleSubmit = () => {
    if (!String(newMauCP?.ten || "").trim()) {
      toast.error("Vui lòng nhập tên bảng giá");
      return;
    }
    if (rows.length === 0) {
      toast.error("Bảng giá phải có ít nhất 1 khoản mục chi phí");
      return;
    }
    const emptyNameIdx = rows.findIndex((r) => !r.name.trim());
    if (emptyNameIdx !== -1) {
      toast.error(`Khoản mục #${emptyNameIdx + 1} chưa có tên`);
      return;
    }
    setNewMauCP((prev: any) => ({
      ...prev,
      ten: String(prev.ten || "").trim(),
      chiPhi: rowsToChiPhiRecord(rows),
    }));
    onSave();
    toast.success("Đã lưu bảng giá");
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 animate-in zoom-in-95">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3D4C] to-[#1a5668] text-white px-4 py-3 sm:px-5 sm:py-4 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold tracking-tight truncate">
                {isEditing ? "Cập Nhật Mẫu Chi Phí Cố Định" : "Tạo Mẫu Chi Phí Cố Định Mới"}
              </h3>
              <p className="hidden sm:block text-[11px] text-teal-100/85 mt-0.5">
                Định mức chi phí vận hành, bao bì, tem nhãn tính vào giá vốn/SP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng modal bảng chi phí"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 space-y-3">
          {/* Name + Summary */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Tên Bảng Giá <span className="text-rose-500">*</span>
              </label>
              <input
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                placeholder="VD: Bảng giá Áo Cổ Tròn, Chi Phí Cố Định..."
                value={newMauCP.ten}
                onChange={(e) => setNewMauCP((prev: any) => ({ ...prev, ten: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">Số khoản mục</div>
                <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white mt-0.5 tabular-nums">
                  {rows.length} mục
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5">
                <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  Tổng chi phí / SP
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {totalCost.toLocaleString("vi-VN")}đ
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 tab-scroll-mobile sm:flex-wrap">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                Nạp nhanh:
              </span>
              <button
                type="button"
                onClick={() => applyPresetRows("CHI PHÍ CỐ ĐỊNH", DEFAULT_CHI_PHI_CO_DINH_FALLBACK)}
                className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 transition shrink-0 whitespace-nowrap"
              >
                Vận hành chuẩn (4.000đ)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPresetRows("Bao bì & Tem nhãn", { "Bao bì": 700, "Tem nhãn": 300, "Khấu hao": 500 })
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition shrink-0 whitespace-nowrap"
              >
                Bao bì / Tem / Khấu hao
              </button>
            </div>
          </div>

          {/* Cost Rows */}
          <div className="space-y-2">
            {rows.length === 0 ? (
              <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-4 text-center text-xs text-slate-500">
                Chưa có khoản mục nào. Hãy bấm <strong>Nạp nhanh</strong> hoặc thêm khoản chi phí bên dưới.
              </div>
            ) : (
              rows.map((row, idx) => (
                <div
                  key={row.uid}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 px-2.5 py-1.5"
                >
                  <span className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    aria-label={`Tên khoản mục ${idx + 1}`}
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-white focus:border-teal-600 focus:outline-none"
                    value={row.name}
                    placeholder="Tên chi phí..."
                    onChange={(e) => {
                      const nextName = e.target.value;
                      updateRowsAndParent((prev) =>
                        prev.map((r) => (r.uid === row.uid ? { ...r, name: nextName } : r))
                      );
                    }}
                  />
                  <div className="flex items-center gap-1 w-[112px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shrink-0 focus-within:border-teal-600">
                    <input
                      type="number"
                      min={0}
                      aria-label={`Chi phí ${row.name || idx + 1}`}
                      className="w-full text-sm font-bold text-right bg-transparent focus:outline-none tabular-nums text-slate-800 dark:text-white"
                      placeholder="0"
                      value={row.amount || ""}
                      onChange={(e) => {
                        const nextVal = Math.max(0, parseInt(e.target.value, 10) || 0);
                        updateRowsAndParent((prev) =>
                          prev.map((r) => (r.uid === row.uid ? { ...r, amount: nextVal } : r))
                        );
                      }}
                    />
                    <span className="text-xs font-semibold text-slate-400 shrink-0">đ</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateRowsAndParent((prev) => prev.filter((r) => r.uid !== row.uid))}
                    aria-label={`Xóa khoản mục ${row.name || idx + 1}`}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Add Custom Row Bar */}
        <div className="px-3.5 py-2.5 sm:px-5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 shrink-0">
          <div className="flex items-center gap-2">
            <input
              className="flex-1 min-w-0 px-3 py-1.5 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
              placeholder="Nhập tên chi phí mới..."
              value={customCostName}
              onChange={(e) => setCustomCostName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCost();
                }
              }}
            />
            <button
              type="button"
              onClick={handleAddCost}
              className="inline-flex items-center gap-1 px-3 py-1.5 sm:py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs sm:text-sm rounded-xl whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Thêm
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0 safe-padding-bottom">
          <div className="text-[11px] sm:text-xs text-slate-500">
            Tổng: <span className="text-sm font-extrabold text-emerald-600 tabular-nums">{totalCost.toLocaleString("vi-VN")}đ/sp</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 transition"
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 py-2 rounded-xl bg-[#0F3D4C] hover:bg-[#155266] text-white text-xs sm:text-sm font-bold shadow-md transition"
            >
              Lưu Bảng Giá
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

