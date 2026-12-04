"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal, Save } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import {
  DEFAULT_DINH_MUC_KHAU,
  KHAU_BAO_CAO_DEFS,
  mergeDinhMucKhau,
  parseNonNegativeInt,
  type DinhMucKhauMap,
  type KhauBaoCao,
} from "@/lib/bao-cao-cong-viec-utils";

interface DinhMucKhauModalProps {
  open: boolean;
  onClose: () => void;
  quotas: DinhMucKhauMap;
  updatedBy?: string;
  onSave: (
    nextQuotas: DinhMucKhauMap,
    updatedBy?: string
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
}

export function DinhMucKhauModal({
  open,
  onClose,
  quotas,
  updatedBy,
  onSave,
}: DinhMucKhauModalProps) {
  const [draft, setDraft] = useState<Record<KhauBaoCao, string>>(() => ({
    cat: "",
    khuy_nut: "",
    ui: "",
    gap_xep: "",
    media: "",
    khac: "",
  }));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft({
      cat: quotas.cat > 0 ? String(quotas.cat) : "",
      khuy_nut: quotas.khuy_nut > 0 ? String(quotas.khuy_nut) : "",
      ui: quotas.ui > 0 ? String(quotas.ui) : "",
      gap_xep: quotas.gap_xep > 0 ? String(quotas.gap_xep) : "",
      media: quotas.media > 0 ? String(quotas.media) : "",
      khac: quotas.khac > 0 ? String(quotas.khac) : "",
    });
  }, [open, quotas]);

  const handleSave = async () => {
    const parsedMap: Partial<DinhMucKhauMap> = {};
    for (const def of KHAU_BAO_CAO_DEFS) {
      const raw = draft[def.key].trim();
      if (!raw) {
        parsedMap[def.key] = 0;
        continue;
      }
      const val = parseNonNegativeInt(raw);
      if (val === null) {
        toast.error(`Định mức khâu ${def.label} phải là số nguyên >= 0.`);
        return;
      }
      parsedMap[def.key] = val;
    }

    const nextQuotas = mergeDinhMucKhau(DEFAULT_DINH_MUC_KHAU, parsedMap);
    setSaving(true);
    try {
      const res = await onSave(nextQuotas, updatedBy);
      if (!res.ok) {
        toast.error(res.error || "Không lưu được định mức chuẩn.");
        return;
      }
      toast.success(
        res.synced
          ? "Đã cập nhật định mức/người/ngày lên Supabase (đồng bộ realtime)!"
          : "Đã lưu định mức tạm trên máy (chưa kết nối Supabase)."
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={() => !saving && onClose()}
      maxWidth="lg"
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-black text-slate-900 dark:text-white">
              Cài định mức chuẩn / người / ngày
            </div>
            <div className="text-xs text-slate-500 font-medium">
              Để trống hoặc 0 nếu khâu đó chưa áp định mức KPI
            </div>
          </div>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-3">
        {KHAU_BAO_CAO_DEFS.map((def) => (
          <div
            key={def.key}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60"
          >
            <div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Khâu {def.label}
              </div>
              <div className="text-[11px] text-slate-500">{def.description}</div>
            </div>
            <div className="relative w-full sm:w-48 shrink-0">
              <input
                type="number"
                min={0}
                value={draft[def.key]}
                onChange={(e) => setDraft((prev) => ({ ...prev, [def.key]: e.target.value }))}
                placeholder="Chưa cài..."
                className="input h-9 text-sm font-bold w-full pr-24"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">
                {def.unit}/ngày
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-200 dark:border-slate-700 px-4 py-3 sm:px-5 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-900/40 rounded-b-xl">
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          className="btn-secondary px-4 py-2 text-sm"
        >
          Huỷ
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Đang lưu..." : "Lưu định mức"}</span>
        </button>
      </div>
    </ResponsiveModal>
  );
}
