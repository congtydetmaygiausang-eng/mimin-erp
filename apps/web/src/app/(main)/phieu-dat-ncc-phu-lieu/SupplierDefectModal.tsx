"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Plus, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import type {
  LoaiLoiPhieuDatNcc,
  PhieuDatNccLoiLog,
  PhieuDatNccPhuLieu,
  TrangThaiXuLyLoiNcc,
} from "@/lib/data/phieu-dat-ncc";
import { getNormalizedOrderItems, getOrderDefectSummary } from "./phieu-dat-ncc-utils";
import { ColorSwatchBadge } from "./ColorSwatchBadge";

const LOAI_LOI_OPTIONS: LoaiLoiPhieuDatNcc[] = [
  "Lệch màu / Sọc bo",
  "Thiếu số lượng",
  "Lỗi dệt / Xước sợi",
  "Sai quy cách",
  "Trễ hạn giao",
  "Khác",
];

const DEFECT_STATUS_META: Record<
  TrangThaiXuLyLoiNcc,
  { label: string; badgeClass: string }
> = {
  cho_xu_ly: {
    label: "Chờ xử lý",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
  },
  dang_xu_ly: {
    label: "Đang xử lý",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  da_khac_phuc: {
    label: "Đã khắc phục",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

interface SupplierDefectModalProps {
  open: boolean;
  order: PhieuDatNccPhuLieu | null;
  actorName: string;
  onClose: () => void;
  onSaveDefect: (orderId: string, defect: PhieuDatNccLoiLog) => Promise<void>;
}

export function SupplierDefectModal({
  open,
  order,
  actorName,
  onClose,
  onSaveDefect,
}: SupplierDefectModalProps) {
  const items = order ? getNormalizedOrderItems(order) : [];
  const [selectedItemIdx, setSelectedItemIdx] = useState(0);
  const [loaiLoi, setLoaiLoi] = useState<string>(LOAI_LOI_OPTIONS[0]);
  const [soLuongLoi, setSoLuongLoi] = useState("10");
  const [moTa, setMoTa] = useState("");
  const [cachXuLyMap, setCachXuLyMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelectedItemIdx(0);
    setMoTa("");
    setSoLuongLoi("10");
  }, [order?.id, open]);

  if (!open || !order) return null;

  const summary = getOrderDefectSummary(order);
  const pickedItem = items[Math.min(selectedItemIdx, Math.max(0, items.length - 1))];

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(0, Number(soLuongLoi) || 0);
    if (!moTa.trim() && qty <= 0) {
      toast.error("Vui lòng nhập mô tả lỗi hoặc số lượng lỗi");
      return;
    }
    setSaving(true);
    try {
      const newDefect: PhieuDatNccLoiLog = {
        id: `LOI-${Date.now()}`,
        ngayBao: new Date().toISOString(),
        nguoiBao: actorName,
        loaiLoi,
        soLuongLoi: qty,
        maVatTu: pickedItem?.maVatTu || order.maVatTu,
        mauSac: pickedItem?.mauSac || order.mauSac,
        moTa: moTa.trim() || `${loaiLoi} (${qty} ${pickedItem?.donVi || order.donVi})`,
        trangThai: "cho_xu_ly",
      };
      await onSaveDefect(order.id, newDefect);
      toast.success(`Đã ghi nhận lỗi cho đơn ${order.maPhieu}`);
      setMoTa("");
      setSoLuongLoi("0");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu báo lỗi");
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceDefect = async (
    defect: PhieuDatNccLoiLog,
    nextState: TrangThaiXuLyLoiNcc
  ) => {
    setSaving(true);
    try {
      const note = (cachXuLyMap[defect.id] ?? defect.cachXuLy ?? "").trim();
      await onSaveDefect(order.id, {
        ...defect,
        trangThai: nextState,
        cachXuLy: note || defect.cachXuLy || (nextState === "da_khac_phuc" ? "Đã dệt bù / xử lý đạt" : "Đang kiểm tra xử lý"),
        ngayXuLy: new Date().toISOString(),
        nguoiXuLy: actorName,
      });
      toast.success(
        nextState === "da_khac_phuc"
          ? "Đã đánh dấu khắc phục xong lỗi"
          : "Đã chuyển sang Đang xử lý lỗi"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật xử lý lỗi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10045] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 px-4 py-3.5 sm:px-6 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Wrench className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase text-amber-100">
                Theo dõi &amp; Xử lý lỗi sản xuất Bo / Phụ liệu
              </div>
              <h3 className="text-base font-black font-mono truncate">
                {order.maPhieu} · {summary.openDefects} cần xử lý / {summary.resolvedDefects} đã xong
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Danh sách lỗi hiện có trên đơn */}
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              <span>Danh sách lỗi đã ghi nhận ({summary.totalDefects})</span>
            </div>

            {summary.logs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500">
                Đơn này chưa ghi nhận lỗi phát sinh. Dùng form bên dưới nếu cần báo lỗi / thiếu hàng / lệch màu.
              </div>
            ) : (
              <div className="space-y-2.5">
                {summary.logs.map((d) => {
                  const meta = DEFECT_STATUS_META[d.trangThai] || DEFECT_STATUS_META.cho_xu_ly;
                  const resolutionText = cachXuLyMap[d.id] ?? d.cachXuLy ?? "";
                  return (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-900 dark:text-white">
                              {d.loaiLoi}
                            </span>
                            {d.soLuongLoi > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-mono font-bold">
                                SL lỗi: {d.soLuongLoi.toLocaleString("vi-VN")}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          </div>
                          {(d.maVatTu || d.mauSac) && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {d.maVatTu && (
                                <span className="font-mono text-[10.5px] font-bold text-teal-800 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                                  {d.maVatTu}
                                </span>
                              )}
                              {d.mauSac && (
                                <ColorSwatchBadge maVatTu={d.maVatTu} mauSac={d.mauSac} />
                              )}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Báo bởi <b>{d.nguoiBao}</b> · {new Date(d.ngayBao).toLocaleString("vi-VN")}
                        </span>
                      </div>

                      {d.moTa && (
                        <div className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 px-3 py-2">
                          {d.moTa}
                        </div>
                      )}

                      {d.trangThai !== "da_khac_phuc" ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={resolutionText}
                            onChange={(e) =>
                              setCachXuLyMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                            }
                            placeholder="Nhập phương án xử lý (VD: Đã dệt bù 20 bộ, hẹn giao kèm ngày...)"
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            {d.trangThai === "cho_xu_ly" && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleAdvanceDefect(d, "dang_xu_ly")}
                                className="py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Clock className="h-3.5 w-3.5" /> Nhận xử lý lỗi
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleAdvanceDefect(d, "da_khac_phuc")}
                              className={`${
                                d.trangThai === "cho_xu_ly" ? "" : "col-span-2"
                              } py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Đã khắc phục xong
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          ✓ Khắc phục bởi <b>{d.nguoiXuLy || actorName}</b>
                          {d.cachXuLy ? `: ${d.cachXuLy}` : ""}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Form báo lỗi mới */}
          <form
            onSubmit={handleSubmitNew}
            className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3"
          >
            <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <Plus className="h-4 w-4" /> Ghi nhận lỗi / vấn đề phát sinh mới
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Dòng vật tư / Màu sắc bị lỗi
                </label>
                <select
                  value={selectedItemIdx}
                  onChange={(e) => setSelectedItemIdx(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                >
                  {items.map((it, idx) => (
                    <option key={`${it.id || idx}`} value={idx}>
                      [{it.maVatTu || "VT"}] {it.mauSac || it.tenVatTu} ({it.soLuong} {it.donVi})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Phân loại lỗi
                  </label>
                  <select
                    value={loaiLoi}
                    onChange={(e) => setLoaiLoi(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                  >
                    {LOAI_LOI_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    SL lỗi / thiếu
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={soLuongLoi}
                    onChange={(e) => setSoLuongLoi(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Mô tả chi tiết lỗi &amp; hướng xử lý đề xuất
              </label>
              <textarea
                rows={2}
                value={moTa}
                onChange={(e) => setMoTa(e.target.value)}
                placeholder="VD: Sợi bo bị xước / Lệch ánh màu xanh đen cần nhuộm lại / Thiếu 15 bộ..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{saving ? "Đang lưu..." : "Ghi nhận lỗi lên đơn hàng"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
