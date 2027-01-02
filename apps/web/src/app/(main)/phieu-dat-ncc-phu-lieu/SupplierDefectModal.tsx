"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, Plus, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import type {
  HinhThucXuLyLoiNcc,
  LoaiLoiPhieuDatNcc,
  PhieuDatNccLoiLog,
  PhieuDatNccPhuLieu,
  TrangThaiXuLyLoiNcc,
} from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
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
    label: "Đã xử lý",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

interface SupplierDefectModalProps {
  open: boolean;
  order: PhieuDatNccPhuLieu | null;
  actorName: string;
  isSupplierUser?: boolean;
  onClose: () => void;
  onSaveDefect: (orderId: string, defect: PhieuDatNccLoiLog) => Promise<void>;
}

export function SupplierDefectModal({
  open,
  order,
  actorName,
  isSupplierUser = false,
  onClose,
  onSaveDefect,
}: SupplierDefectModalProps) {
  const items = order ? getNormalizedOrderItems(order) : [];
  const [selectedItemIdx, setSelectedItemIdx] = useState(0);
  const [loaiLoi, setLoaiLoi] = useState<string>(LOAI_LOI_OPTIONS[0]);
  const [soLuongLoi, setSoLuongLoi] = useState("10");
  const [donGiaLoiInput, setDonGiaLoiInput] = useState("");
  const [reportMode, setReportMode] = useState<"cho_xac_nhan" | "tru_cong_no">("cho_xac_nhan");
  const [moTa, setMoTa] = useState("");
  const [cachXuLyMap, setCachXuLyMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const pickedItem = items[Math.min(selectedItemIdx, Math.max(0, items.length - 1))];

  useEffect(() => {
    setSelectedItemIdx(0);
    setMoTa("");
    setSoLuongLoi("10");
    setReportMode("cho_xac_nhan");
    const firstPrice = Number(items[0]?.donGiaMua || order?.donGiaMua || 0);
    setDonGiaLoiInput(firstPrice > 0 ? String(firstPrice) : "0");
  }, [order?.id, open]);

  useEffect(() => {
    if (!pickedItem) return;
    const itemPrice = Number(pickedItem.donGiaMua || order?.donGiaMua || 0);
    setDonGiaLoiInput(itemPrice > 0 ? String(itemPrice) : "0");
  }, [selectedItemIdx]);

  if (!open || !order) return null;

  const summary = getOrderDefectSummary(order);
  const qtyNum = Math.max(0, Number(soLuongLoi) || 0);
  const unitPriceNum = Math.max(0, Number(donGiaLoiInput) || 0);
  const previewTienTru = qtyNum * unitPriceNum;

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moTa.trim() && qtyNum <= 0) {
      toast.error("Vui lòng nhập mô tả lỗi hoặc số lượng lỗi");
      return;
    }
    setSaving(true);
    try {
      const isDirectDeduct = reportMode === "tru_cong_no";
      const newDefect: PhieuDatNccLoiLog = {
        id: `LOI-${Date.now()}`,
        ngayBao: new Date().toISOString(),
        nguoiBao: actorName,
        loaiLoi,
        soLuongLoi: qtyNum,
        donGiaLoi: unitPriceNum,
        tienTruLoi: previewTienTru,
        hinhThucXuLy: isDirectDeduct ? "tru_cong_no" : "cho_xac_nhan",
        maVatTu: pickedItem?.maVatTu || order.maVatTu,
        mauSac: pickedItem?.mauSac || order.mauSac,
        moTa: moTa.trim() || `${loaiLoi} (${qtyNum} ${pickedItem?.donVi || order.donVi})`,
        trangThai: isDirectDeduct ? "da_khac_phuc" : "cho_xu_ly",
        ...(isDirectDeduct
          ? {
              cachXuLy: `Chốt trừ thẳng vào công nợ NCC (${formatVND(previewTienTru)})`,
              ngayXuLy: new Date().toISOString(),
              nguoiXuLy: actorName,
            }
          : {}),
      };
      await onSaveDefect(order.id, newDefect);
      toast.success(
        `Đã ghi nhận ${qtyNum} SP lỗi (${formatVND(previewTienTru)}) lên đơn ${order.maPhieu} — NCC sẽ thấy & đối soát ngay`
      );
      setMoTa("");
      setSoLuongLoi("0");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu báo lỗi");
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceDefect = async (
    defect: typeof summary.financialLogs[number],
    nextState: TrangThaiXuLyLoiNcc,
    hinhThucXuLy?: HinhThucXuLyLoiNcc
  ) => {
    setSaving(true);
    try {
      const resolvedMode: HinhThucXuLyLoiNcc =
        hinhThucXuLy ||
        (nextState === "da_khac_phuc" ? "doi_bu_hang" : "cho_xac_nhan");
      const defaultNote =
        nextState === "da_khac_phuc"
          ? resolvedMode === "tru_cong_no"
            ? `Chốt trừ tiền công nợ (-${formatVND(defect.resolvedTienTru)})`
            : "Đã dệt bù / xử lý đạt đủ hàng"
          : "Đã tiếp nhận, đang xử lý bù lỗi";
      const note = (cachXuLyMap[defect.id] ?? defect.cachXuLy ?? "").trim();

      await onSaveDefect(order.id, {
        ...defect,
        donGiaLoi: defect.resolvedDonGia,
        tienTruLoi: defect.resolvedTienTru,
        trangThai: nextState,
        hinhThucXuLy: resolvedMode,
        cachXuLy: note || defaultNote,
        ngayXuLy: new Date().toISOString(),
        nguoiXuLy: actorName,
      });
      toast.success(
        resolvedMode === "tru_cong_no"
          ? `Đã chốt trừ ${formatVND(defect.resolvedTienTru)} vào công nợ NCC`
          : nextState === "da_khac_phuc"
          ? "Đã cập nhật hoàn thành xử lý / bù hàng đạt"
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
                Theo dõi &amp; Đối soát Lỗi sản xuất Bo / Phụ liệu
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

        {/* Thanh tóm tắt tài chính lỗi của đơn */}
        <div className="px-4 py-2.5 sm:px-6 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs shrink-0">
          <div>
            <span className="text-[10.5px] text-slate-500 block">Giá trị đơn gốc</span>
            <b className="font-mono text-slate-900 dark:text-white">{formatVND(summary.grossOrderAmount)}</b>
          </div>
          <div>
            <span className="text-[10.5px] text-rose-600 font-semibold block">
              Khấu trừ lỗi ({summary.totalDefectUnits.toLocaleString("vi-VN")} SP)
            </span>
            <b className="font-mono text-rose-600">
              -{formatVND(summary.totalDeductionAmount)}
            </b>
          </div>
          <div className="text-right">
            <span className="text-[10.5px] text-emerald-700 font-semibold block">Thực tính đối soát</span>
            <b className="font-mono text-emerald-700 dark:text-emerald-400">
              {formatVND(summary.netOrderAmount)}
            </b>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Danh sách lỗi hiện có trên đơn */}
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              <span>Danh sách lỗi đã ghi nhận ({summary.totalDefects})</span>
            </div>

            {summary.financialLogs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500">
                Đơn này chưa ghi nhận lỗi phát sinh. Dùng form bên dưới để báo lỗi / thiếu hàng và tự động lưu đối soát công nợ.
              </div>
            ) : (
              <div className="space-y-2.5">
                {summary.financialLogs.map((d) => {
                  const meta = DEFECT_STATUS_META[d.trangThai] || DEFECT_STATUS_META.cho_xu_ly;
                  const resolutionText = cachXuLyMap[d.id] ?? d.cachXuLy ?? "";
                  return (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-slate-900 dark:text-white">
                              {d.loaiLoi}
                            </span>
                            {d.soLuongLoi > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-mono font-bold">
                                SL lỗi: {d.soLuongLoi.toLocaleString("vi-VN")}
                              </span>
                            )}
                            {d.resolvedTienTru > 0 && (
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold ${
                                  d.isDeducted
                                    ? "bg-rose-600 text-white border-rose-600"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200 line-through"
                                }`}
                              >
                                {d.isDeducted ? `-${formatVND(d.resolvedTienTru)}` : `${formatVND(d.resolvedTienTru)} (Đã bù)`}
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
                              {d.resolvedDonGia > 0 && (
                                <span className="text-[10.5px] text-slate-500 font-mono">
                                  · Đơn giá: {formatVND(d.resolvedDonGia)}
                                </span>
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
                            placeholder="Nhập phương án xử lý (VD: Đã dệt bù 10 bộ ngày 05/01, hoặc xác nhận trừ tiền công nợ...)"
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {d.trangThai === "cho_xu_ly" && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleAdvanceDefect(d, "dang_xu_ly", "cho_xac_nhan")}
                                className="py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Clock className="h-3.5 w-3.5" /> Nhận xử lý lỗi
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleAdvanceDefect(d, "da_khac_phuc", "doi_bu_hang")}
                              className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Đã bù hàng đạt (0đ trừ)
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleAdvanceDefect(d, "da_khac_phuc", "tru_cong_no")}
                              className={`${
                                d.trangThai !== "cho_xu_ly" ? "sm:col-span-2" : ""
                              } py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer`}
                            >
                              <MinusCircle className="h-3.5 w-3.5" /> Chốt trừ công nợ (-{formatVND(d.resolvedTienTru)})
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`text-[11px] font-semibold rounded-xl px-3 py-2 border ${
                            d.hinhThucXuLy === "tru_cong_no"
                              ? "text-rose-800 bg-rose-50 border-rose-200"
                              : "text-emerald-700 bg-emerald-50 border-emerald-200"
                          }`}
                        >
                          {d.hinhThucXuLy === "tru_cong_no"
                            ? `✓ Đã chốt trừ ${formatVND(d.resolvedTienTru)} vào công nợ NCC`
                            : `✓ Đã bù hàng đạt (không trừ công nợ)`}{" "}
                          · bởi <b>{d.nguoiXuLy || actorName}</b>
                          {d.cachXuLy ? ` — ${d.cachXuLy}` : ""}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Form báo lỗi mới (chỉ hiển thị cho nội bộ MIMIN; NCC xem & phản hồi lỗi ở trên) */}
          {!isSupplierUser && (
            <form
              onSubmit={handleSubmitNew}
              className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Plus className="h-4 w-4" /> Ghi nhận lỗi / thiếu hàng mới
                </div>
                <span className="text-[11px] font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                  Khấu trừ dự kiến: -{formatVND(previewTienTru)}
                </span>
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
                        [{it.maVatTu || "VT"}] {it.mauSac || it.tenVatTu} ({it.soLuong} {it.donVi} · {formatVND(it.donGiaMua)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Phân loại lỗi
                    </label>
                    <select
                      value={loaiLoi}
                      onChange={(e) => setLoaiLoi(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-xs font-semibold"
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
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Đơn giá trừ
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={donGiaLoiInput}
                      onChange={(e) => setDonGiaLoiInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="reportMode"
                    checked={reportMode === "cho_xac_nhan"}
                    onChange={() => setReportMode("cho_xac_nhan")}
                    className="accent-amber-600"
                  />
                  <span>Tạm giữ công nợ · Gửi NCC kiểm tra xử lý / bù hàng</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="reportMode"
                    checked={reportMode === "tru_cong_no"}
                    onChange={() => setReportMode("tru_cong_no")}
                    className="accent-rose-600"
                  />
                  <span className="font-semibold text-rose-700">Chốt trừ thẳng công nợ NCC (-{formatVND(previewTienTru)})</span>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Mô tả chi tiết lỗi &amp; hướng xử lý đề xuất
                </label>
                <textarea
                  rows={2}
                  value={moTa}
                  onChange={(e) => setMoTa(e.target.value)}
                  placeholder="VD: Sợi bo bị xước / Lệch ánh màu xanh đen cần nhuộm lại / Thiếu 10 bộ..."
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
                  <span>{saving ? "Đang lưu..." : "Ghi nhận lỗi & Lưu đối soát"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
