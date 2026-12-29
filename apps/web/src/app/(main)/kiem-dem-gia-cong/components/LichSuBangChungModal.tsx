"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  FileImage,
  History,
  Plus,
  Printer,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import {
  KIEM_DEM_STAGE_KEYS,
  KIEM_DEM_STAGE_LABELS,
  isRecordPendingRecount,
  type KiemDemOrderSummary,
  type KiemDemRecord,
  type KiemDemStageKey,
} from "@/lib/kiem-dem-gia-cong";
import { generatePhieuKiemDemA4HTML } from "@/lib/phieu-kiem-dem-print";

interface LichSuBangChungModalProps {
  open: boolean;
  onClose: () => void;
  summary: KiemDemOrderSummary | null;
  initialFilter?: "all" | KiemDemStageKey;
  canCreateRecord: boolean;
  canEditRecord?: boolean;
  canCancelRecord: boolean;
  currentUserName: string;
  onOpenReceive: (stage?: KiemDemStageKey) => void;
  onEditRecord?: (record: KiemDemRecord) => void;
  onCancelRecord: (
    id: string,
    reason: string
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
}

function formatDateTimeVN(iso: string): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LichSuBangChungModal({
  open,
  onClose,
  summary,
  initialFilter = "all",
  canCreateRecord,
  canEditRecord = true,
  canCancelRecord,
  currentUserName,
  onOpenReceive,
  onEditRecord,
  onCancelRecord,
}: LichSuBangChungModalProps) {
  const [stageFilter, setStageFilter] = useState<"all" | KiemDemStageKey>(
    initialFilter
  );

  useEffect(() => {
    if (open) setStageFilter(initialFilter);
  }, [open, initialFilter]);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [zoomGallery, setZoomGallery] = useState<string[]>([]);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [busyCancel, setBusyCancel] = useState<boolean>(false);

  const filteredRecords = useMemo(() => {
    if (!summary) return [];
    const list = summary.allRecords;
    if (stageFilter === "all") return list;
    return list.filter((r) => r.congDoan === stageFilter);
  }, [summary, stageFilter]);

  if (!summary) return null;

  const handleOpenPrintA4 = () => {
    const html = generatePhieuKiemDemA4HTML(summary.lenhCat, {
      ngayKiemDem: new Date().toLocaleDateString("vi-VN"),
      nguoiKiemDem: currentUserName,
      tenXuongGiaCong: [
        summary.stages.may_ao.apDung ? `Áo: ${summary.stages.may_ao.tenXuong}` : "",
        summary.stages.may_quan.apDung ? `Quần: ${summary.stages.may_quan.tenXuong}` : "",
        summary.stages.in_theu.apDung ? `In/Thêu: ${summary.stages.in_theu.tenXuong}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    });
    const w = window.open("", "_blank", "width=980,height=800");
    if (!w) {
      toast.error("Trình duyệt đang chặn popup, vui lòng cho phép mở cửa sổ in.");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const handleConfirmCancel = async (rec: KiemDemRecord) => {
    if (!cancelReason.trim()) {
      toast.error("Vui lòng nhập lý do hủy lượt kiểm đếm này.");
      return;
    }
    setBusyCancel(true);
    try {
      const res = await onCancelRecord(rec.id, cancelReason.trim());
      if (res.ok) {
        toast.success("Đã hủy lượt kiểm đếm sai (vẫn giữ vết lịch sử để đối soát).");
        setCancelingId(null);
        setCancelReason("");
      } else {
        toast.error(res.error || "Không thể hủy bản ghi.");
      }
    } finally {
      setBusyCancel(false);
    }
  };

  const openLightboxWith = (src: string, gallery: string[]) => {
    setZoomGallery(gallery);
    setZoomSrc(src);
  };

  return (
    <>
      <ResponsiveModal
        open={open}
        onClose={onClose}
        maxWidth="4xl"
        fullScreenMobile
        title={
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Lịch Sử Giao Nhận & Bằng Chứng
              </div>
              <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {summary.lenhCatId} • {summary.maSP} — {summary.tenSP} • Cần giao:{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {summary.slCanGiao.toLocaleString("vi-VN")} SP
                </strong>
              </div>
            </div>
          </div>
        }
      >
        <div className="p-4 sm:p-5 space-y-4">
          {/* Action bar & stage filter */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStageFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  stageFilter === "all"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/15"
                }`}
              >
                Tất cả ({summary.allRecords.length})
              </button>
              {KIEM_DEM_STAGE_KEYS.map((key) => {
                const st = summary.stages[key];
                if (!st.apDung) return null;
                const count = summary.allRecords.filter(
                  (r) => r.congDoan === key
                ).length;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStageFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      stageFilter === key
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/15"
                    }`}
                  >
                    {KIEM_DEM_STAGE_LABELS[key]} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenPrintA4}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                In Phiếu A4
              </button>
              {canCreateRecord && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReceive(
                      stageFilter === "all" ? undefined : stageFilter
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nhận thêm đợt
                </button>
              )}
            </div>
          </div>

          {/* Tóm tắt 3 đầu mối gia công */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {KIEM_DEM_STAGE_KEYS.map((key) => {
              const st = summary.stages[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-white">
                      {KIEM_DEM_STAGE_LABELS[key]}
                    </span>
                    {!st.apDung ? (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-[10px] text-slate-600 dark:text-slate-400">
                        {st.lyDoKhongApDung || "Miễn"}
                      </span>
                    ) : st.status === "du" ? (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                        Đủ 100%
                      </span>
                    ) : st.status === "chot_du_co_loi" ? (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">
                        Chốt có lỗi
                      </span>
                    ) : st.status === "thieu_can_bu" ? (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                        Thiếu {st.conThieu} cần bù
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                        Chưa giao
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
                    {st.tenXuong}
                  </div>
                  {st.apDung && (
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium">
                      <span className="text-slate-700 dark:text-slate-200">
                        Đạt: <strong>{st.tongDat}</strong>/{st.slCanGiao} SP
                      </span>
                      {st.tongLoi > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">
                          Lỗi: {st.tongLoi}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Timeline bằng chứng */}
          {filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có biên bản nhận hàng nào trong mục này.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRecords.map((rec, idx) => {
                const isCancelled = rec.trangThai === "da_huy";
                const allMedia = [
                  ...rec.hinhAnhUrls,
                  rec.chuKyNguoiGiaoUrl,
                  rec.chuKyNguoiNhanUrl,
                ].filter(Boolean);

                return (
                  <div
                    key={rec.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isCancelled
                        ? "border-rose-200 dark:border-rose-500/20 bg-rose-50/40 dark:bg-rose-500/[0.04] opacity-75"
                        : "border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02]"
                    }`}
                  >
                    {/* Header row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                            Đợt #{filteredRecords.length - idx}
                          </span>
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                            {KIEM_DEM_STAGE_LABELS[rec.congDoan]}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatDateTimeVN(rec.ngayGiaoThucTe)}
                          </span>
                          {isRecordPendingRecount(rec) && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                              <Clock className="w-3 h-3" /> Chờ kiểm đếm lại
                            </span>
                          )}
                          {isCancelled && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              <Ban className="w-3 h-3" />
                              ĐÃ HỦY: {rec.lyDoHuy || "Sai số liệu"}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            Xưởng: <strong className="text-slate-800 dark:text-slate-200">{rec.tenXuong}</strong>
                          </span>
                          <span>
                            Người giao: <strong className="text-slate-800 dark:text-slate-200">{rec.nguoiGiao || "—"}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Kiểm đếm: <strong className="text-slate-800 dark:text-slate-200">{rec.tenNvNhan}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <div
                            className={`text-sm font-bold ${
                              isCancelled
                                ? "line-through text-slate-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            +{rec.slDat.toLocaleString("vi-VN")} SP Đạt
                          </div>
                          {rec.slLoi > 0 && (
                            <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                              Lỗi: {rec.slLoi.toLocaleString("vi-VN")} SP
                            </div>
                          )}
                        </div>
                        {canEditRecord && !isCancelled && onEditRecord && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEditRecord(rec);
                            }}
                            title="Chỉnh sửa số lượng Đạt / Lỗi sau khi kiểm đếm lại"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Sửa SL</span>
                          </button>
                        )}
                        {canCancelRecord && !isCancelled && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelingId(rec.id);
                              setCancelReason("");
                            }}
                            title="Admin hủy lượt kiểm đếm nhập sai"
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {rec.chotHoanTat && (
                      <div className="rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 px-3 py-2 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                        <div>
                          <strong>Đã chốt hoàn tất (đủ có lỗi):</strong>{" "}
                          {rec.lyDoChot || "Xưởng báo hết hàng bù"}
                        </div>
                      </div>
                    )}

                    {rec.ghiChu && (
                      <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-white/[0.03] rounded-lg px-3 py-2">
                        Ghi chú: {rec.ghiChu}
                      </div>
                    )}

                    {/* Confirm inline cancel form (Admin only) */}
                    {cancelingId === rec.id && (
                      <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 p-3 space-y-2">
                        <div className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                          Xác nhận hủy lượt kiểm đếm này (giữ nguyên nhật ký lịch sử):
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Nhập lý do hủy (VD: Nhập nhầm từ 100 thành 1000)..."
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-rose-300 dark:border-rose-500/30 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCancelingId(null)}
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-white/15"
                            >
                              Thôi
                            </button>
                            <button
                              type="button"
                              disabled={busyCancel}
                              onClick={() => handleConfirmCancel(rec)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                            >
                              {busyCancel ? "Đang hủy..." : "Xác nhận hủy"}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Ảnh chụp + 2 chữ ký */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
                      <div className="md:col-span-6">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
                          <FileImage className="w-3.5 h-3.5" />
                          Ảnh thực tế ({rec.hinhAnhUrls.length} ảnh — bấm để phóng to)
                        </div>
                        {rec.hinhAnhUrls.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {rec.hinhAnhUrls.map((url, i) => (
                              <button
                                key={`${rec.id}-img-${i}`}
                                type="button"
                                onClick={() => openLightboxWith(url, allMedia)}
                                className="w-20 h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-white/15 hover:ring-2 hover:ring-emerald-500 transition-all bg-slate-100"
                              >
                                <img
                                  src={url}
                                  alt={`Bằng chứng ${i + 1}`}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[11px] italic text-slate-400">
                            Không có ảnh đính kèm (chốt hoàn tất)
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-6 grid grid-cols-2 gap-2.5">
                        <div>
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Chữ ký Người Giao
                          </div>
                          {rec.chuKyNguoiGiaoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                openLightboxWith(rec.chuKyNguoiGiaoUrl, allMedia)
                              }
                              className="w-full h-20 rounded-lg border border-slate-200 dark:border-white/15 bg-white p-1 hover:ring-2 hover:ring-emerald-500 transition-all overflow-hidden"
                            >
                              <img
                                src={rec.chuKyNguoiGiaoUrl}
                                alt="Chữ ký người giao"
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ) : (
                            <div className="h-20 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                              Chưa có
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Chữ ký Kiểm Đếm
                          </div>
                          {rec.chuKyNguoiNhanUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                openLightboxWith(rec.chuKyNguoiNhanUrl, allMedia)
                              }
                              className="w-full h-20 rounded-lg border border-slate-200 dark:border-white/15 bg-white p-1 hover:ring-2 hover:ring-emerald-500 transition-all overflow-hidden"
                            >
                              <img
                                src={rec.chuKyNguoiNhanUrl}
                                alt="Chữ ký người nhận"
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ) : (
                            <div className="h-20 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                              Chưa có
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ResponsiveModal>

      <ImageLightbox
        src={zoomSrc}
        gallery={zoomGallery}
        alt={`Bằng chứng ${summary.maSP}`}
        badge={summary.lenhCatId}
        onClose={() => setZoomSrc(null)}
        onChange={(next) => setZoomSrc(next)}
      />
    </>
  );
}
