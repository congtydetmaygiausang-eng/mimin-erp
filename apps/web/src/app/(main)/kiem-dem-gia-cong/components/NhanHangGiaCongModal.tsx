"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  Maximize2,
  PackageCheck,
  Palette,
  PenTool,
  QrCode,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import { SignaturePad } from "@/components/ui/SignaturePad";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { resolveLenhCatImage } from "@/components/ui/LenhCatTableView";
import {
  KIEM_DEM_STAGE_KEYS,
  KIEM_DEM_STAGE_LABELS,
  PENDING_RECOUNT_TAG,
  buildKiemDemColorSizeRows,
  extractKiemDemColorSizeRowsFromRecord,
  extractKyDoiSoat,
  formatKiemDemColorSizeBreakdownNote,
  isRecordPendingRecount,
  stripMetadataFromKiemDemNote,
  type KiemDemColorInspectionRow,
  type KiemDemOrderSummary,
  type KiemDemQrPrefill,
  type KiemDemRecord,
  type KiemDemStageKey,
} from "@/lib/kiem-dem-gia-cong";
import { uploadKiemDemEvidenceImage } from "@/lib/use-kiem-dem-gia-cong";

interface NhanHangGiaCongModalProps {
  open: boolean;
  onClose: () => void;
  summary: KiemDemOrderSummary | null;
  initialStage?: KiemDemStageKey;
  qrPrefill?: KiemDemQrPrefill | null;
  editRecord?: KiemDemRecord | null;
  currentUser: { maNV?: string; name: string };
  addRecord: (
    rec: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai">
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  updateRecord?: (
    id: string,
    patch: Partial<
      Pick<
        KiemDemRecord,
        | "ngayGiaoThucTe"
        | "kyDoiSoat"
        | "slDat"
        | "slLoi"
        | "chotHoanTat"
        | "lyDoChot"
        | "nguoiGiao"
        | "maNvNhan"
        | "tenNvNhan"
        | "hinhAnhUrls"
        | "chuKyNguoiGiaoUrl"
        | "chuKyNguoiNhanUrl"
        | "ghiChu"
      >
    >
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  onSaved?: (savedInfo?: {
    stage: KiemDemStageKey;
    pcId?: string;
    slDatDotNay: number;
    slLoiDotNay: number;
    tongDatSauDot: number;
    tongLoiSauDot: number;
    conThieuSauDot: number;
    chotHoanTat: boolean;
    imgUrls: string[];
    fromQr: boolean;
    isEdit: boolean;
    isPendingRecount: boolean;
  }) => void | Promise<void>;
}

function getLocalDateTimeInputValue(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

export function NhanHangGiaCongModal({
  open,
  onClose,
  summary,
  initialStage,
  qrPrefill,
  editRecord,
  currentUser,
  addRecord,
  updateRecord,
  onSaved,
}: NhanHangGiaCongModalProps) {
  const [stage, setStage] = useState<KiemDemStageKey>("may_ao");
  const [ngayGiao, setNgayGiao] = useState<string>(getLocalDateTimeInputValue());
  const [nguoiGiao, setNguoiGiao] = useState<string>("");
  const [colorRows, setColorRows] = useState<KiemDemColorInspectionRow[]>([]);
  const [manualSlDatStr, setManualSlDatStr] = useState<string>("");
  const [manualSlLoiStr, setManualSlLoiStr] = useState<string>("0");
  const [pendingRecount, setPendingRecount] = useState<boolean>(false);
  const [chotHoanTat, setChotHoanTat] = useState<boolean>(false);
  const [lyDoChot, setLyDoChot] = useState<string>("");
  const [ghiChu, setGhiChu] = useState<string>("");
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [chuKyGiao, setChuKyGiao] = useState<string>("");
  const [chuKyNhan, setChuKyNhan] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [zoomSwatch, setZoomSwatch] = useState<{ url: string; alt: string } | null>(null);

  const isEditMode = Boolean(editRecord);

  useEffect(() => {
    if (!open || !summary) return;

    if (editRecord) {
      const chosen = editRecord.congDoan;
      const stSummary = summary.stages[chosen];
      setStage(chosen);
      setNgayGiao(editRecord.ngayGiaoThucTe || getLocalDateTimeInputValue());
      setNguoiGiao(editRecord.nguoiGiao || stSummary.tenXuong || "");
      setColorRows(
        extractKiemDemColorSizeRowsFromRecord({
          record: editRecord,
          lc: summary.lenhCat,
          slCanStage: stSummary.slCanGiao,
        })
      );
      setManualSlDatStr(String(Math.max(0, editRecord.slDat)));
      setManualSlLoiStr(String(Math.max(0, editRecord.slLoi)));
      setPendingRecount(false);
      setChotHoanTat(Boolean(editRecord.chotHoanTat));
      setLyDoChot(editRecord.lyDoChot || "");
      setGhiChu(stripMetadataFromKiemDemNote(editRecord.ghiChu));
      setUploadedFiles(
        (editRecord.hinhAnhUrls || []).map((url, idx) => ({
          id: `existing-img-${editRecord.id}-${idx}`,
          name: `Anh_kiem_dem_${idx + 1}.jpg`,
          type: "image/jpeg",
          size: 0,
          dataUrl: url,
          category: "kiem-dem-gia-cong",
          uploadedAt: editRecord.createdAt || new Date().toISOString(),
        }))
      );
      setChuKyGiao(editRecord.chuKyNguoiGiaoUrl || "");
      setChuKyNhan(editRecord.chuKyNguoiNhanUrl || "");
      setSubmitting(false);
      return;
    }

    const applicableKeys = KIEM_DEM_STAGE_KEYS.filter(
      (k) => summary.stages[k].apDung
    );
    const preferredStage = qrPrefill?.congDoan || initialStage;
    const chosen =
      preferredStage && summary.stages[preferredStage].apDung
        ? preferredStage
        : applicableKeys.find(
            (k) =>
              summary.stages[k].status === "chua_giao" ||
              summary.stages[k].status === "thieu_can_bu"
          ) ||
          applicableKeys[0] ||
          "may_ao";

    const stSummary = summary.stages[chosen];
    const hasQrForChosen = Boolean(qrPrefill && qrPrefill.congDoan === chosen);
    const initDat = hasQrForChosen ? qrPrefill!.slDat : 0;
    const initLoi = hasQrForChosen ? Math.max(0, qrPrefill!.slLoi) : 0;

    setStage(chosen);
    setNgayGiao(getLocalDateTimeInputValue());
    setNguoiGiao(hasQrForChosen ? qrPrefill!.nguoiGiao : "");
    setColorRows(
      buildKiemDemColorSizeRows({
        lc: summary.lenhCat,
        stage: chosen,
        slCanStage: stSummary.slCanGiao,
        initialDat: initDat,
        initialLoi: initLoi,
      })
    );
    setManualSlDatStr(hasQrForChosen && initDat > 0 ? String(initDat) : "");
    setManualSlLoiStr(hasQrForChosen ? String(initLoi) : "0");
    // Khi quét QR nhận hàng: mặc định ở chế độ Tạm nhận đủ để hàng vào kho, sau kiểm đếm lại sẽ vào Sửa SL
    setPendingRecount(hasQrForChosen);
    setChotHoanTat(false);
    setLyDoChot("");
    setGhiChu(hasQrForChosen ? qrPrefill!.ghiChu : "");
    setUploadedFiles(
      hasQrForChosen && qrPrefill?.evidenceDataUrl
        ? [
            {
              id: `qr-evidence-${Date.now()}`,
              name: `Phieu_QR_${summary.lenhCatId}.jpg`,
              type: "image/jpeg",
              size: qrPrefill.evidenceDataUrl.length,
              dataUrl: qrPrefill.evidenceDataUrl,
              category: "kiem-dem-gia-cong",
              uploadedAt: new Date().toISOString(),
            },
          ]
        : []
    );
    setChuKyGiao("");
    setChuKyNhan("");
    setSubmitting(false);
  }, [open, summary, initialStage, qrPrefill, editRecord]);

  const stageSummary = useMemo(() => {
    if (!summary) return null;
    return summary.stages[stage];
  }, [summary, stage]);

  const hasColorMatrix = colorRows.length > 0;

  const matrixTotals = useMemo(() => {
    if (!hasColorMatrix) {
      const dat = Math.max(0, Math.round(Number(manualSlDatStr) || 0));
      const loi = Math.max(0, Math.round(Number(manualSlLoiStr) || 0));
      return { totalDat: dat, totalLoi: loi, totalCan: stageSummary?.slCanGiao || 0 };
    }
    let totalDat = 0;
    let totalLoi = 0;
    let totalCan = 0;
    for (const row of colorRows) {
      for (const sz of row.sizes) {
        totalDat += Math.max(0, Number(sz.slDat) || 0);
        totalLoi += Math.max(0, Number(sz.slLoi) || 0);
        totalCan += Math.max(0, Number(sz.slCan) || 0);
      }
    }
    return { totalDat, totalLoi, totalCan };
  }, [colorRows, hasColorMatrix, manualSlDatStr, manualSlLoiStr, stageSummary?.slCanGiao]);

  const issueBreakdown = useMemo(() => {
    const items: Array<{ mau: string; size: string; slCan: number; slDat: number; slLoi: number; thieu: number }> = [];
    for (const row of colorRows) {
      for (const sz of row.sizes) {
        const thieu = Math.max(0, sz.slCan - sz.slDat - sz.slLoi);
        if (sz.slLoi > 0 || (thieu > 0 && (sz.slDat > 0 || matrixTotals.totalDat > 0))) {
          items.push({
            mau: row.tenMau,
            size: sz.size,
            slCan: sz.slCan,
            slDat: sz.slDat,
            slLoi: sz.slLoi,
            thieu,
          });
        }
      }
    }
    return items;
  }, [colorRows, matrixTotals.totalDat]);

  if (!summary || !stageSummary) return null;

  const slDatNum = matrixTotals.totalDat;
  const slLoiNum = matrixTotals.totalLoi;
  const alreadyDatOtherBatches = isEditMode && editRecord
    ? Math.max(0, stageSummary.tongDat - Math.max(0, editRecord.slDat))
    : stageSummary.tongDat;
  const alreadyLoiOtherBatches = isEditMode && editRecord
    ? Math.max(0, stageSummary.tongLoi - Math.max(0, editRecord.slLoi))
    : stageSummary.tongLoi;
  const remainingNeedBeforeBatch = Math.max(0, stageSummary.slCanGiao - alreadyDatOtherBatches);
  const tongDatSauDot = alreadyDatOtherBatches + slDatNum;
  const conThieuSauDot = Math.max(0, stageSummary.slCanGiao - tongDatSauDot);
  const isCloseShortfallOnly = chotHoanTat && slDatNum === 0 && slLoiNum === 0;
  const productThumb = resolveLenhCatImage(summary.lenhCat) || summary.hinhAnh || "";

  const handleStageSwitch = (nextStage: KiemDemStageKey) => {
    if (isEditMode) return;
    if (!summary.stages[nextStage].apDung) return;
    const nextSummary = summary.stages[nextStage];
    const hasQrForNext = Boolean(qrPrefill && qrPrefill.congDoan === nextStage);
    const nextDat = hasQrForNext ? qrPrefill!.slDat : 0;
    const nextLoi = hasQrForNext ? Math.max(0, qrPrefill!.slLoi) : 0;
    setStage(nextStage);
    setColorRows(
      buildKiemDemColorSizeRows({
        lc: summary.lenhCat,
        stage: nextStage,
        slCanStage: nextSummary.slCanGiao,
        initialDat: nextDat,
        initialLoi: nextLoi,
      })
    );
    setManualSlDatStr(hasQrForNext && nextDat > 0 ? String(nextDat) : "");
    setManualSlLoiStr(hasQrForNext ? String(nextLoi) : "0");
    setChotHoanTat(false);
    setLyDoChot("");
  };

  const handleUpdateSizeDat = (mauIdx: number, sizeIdx: number, rawVal: number) => {
    const val = Math.max(0, Math.round(rawVal || 0));
    setColorRows((prev) =>
      prev.map((row) => {
        if (row.mauIdx !== mauIdx) return row;
        return {
          ...row,
          sizes: row.sizes.map((sz, idx) =>
            idx === sizeIdx ? { ...sz, slDat: val } : sz
          ),
        };
      })
    );
  };

  const handleUpdateSizeLoi = (mauIdx: number, sizeIdx: number, rawVal: number) => {
    const validLoi = Math.max(0, Math.round(rawVal || 0));
    setColorRows((prev) =>
      prev.map((row) => {
        if (row.mauIdx !== mauIdx) return row;
        return {
          ...row,
          sizes: row.sizes.map((sz, idx) => {
            if (idx !== sizeIdx) return sz;
            // Nếu trước đó Đạt đang điền full, tự giảm Đạt tương ứng với SL Lỗi vừa phát hiện
            const nextDat =
              sz.slCan > 0 && sz.slDat + validLoi > sz.slCan
                ? Math.max(0, sz.slCan - validLoi)
                : sz.slDat;
            return { ...sz, slDat: nextDat, slLoi: validLoi };
          }),
        };
      })
    );
  };

  const handleFillFullColor = (mauIdx: number) => {
    setColorRows((prev) =>
      prev.map((row) => {
        if (row.mauIdx !== mauIdx) return row;
        return {
          ...row,
          sizes: row.sizes.map((sz) => ({ ...sz, slDat: sz.slCan, slLoi: 0 })),
        };
      })
    );
  };

  const handleFillAllRemaining = () => {
    if (!hasColorMatrix) {
      setManualSlDatStr(String(stageSummary.conThieu));
      setManualSlLoiStr("0");
      return;
    }
    setColorRows(
      buildKiemDemColorSizeRows({
        lc: summary.lenhCat,
        stage,
        slCanStage: stageSummary.slCanGiao,
        initialDat: remainingNeedBeforeBatch > 0 ? remainingNeedBeforeBatch : stageSummary.slCanGiao,
        initialLoi: 0,
      })
    );
  };

  const handleClearAllQuantities = () => {
    if (!hasColorMatrix) {
      setManualSlDatStr("");
      setManualSlLoiStr("0");
      return;
    }
    setColorRows((prev) =>
      prev.map((row) => ({
        ...row,
        sizes: row.sizes.map((sz) => ({ ...sz, slDat: 0, slLoi: 0 })),
      }))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageSummary.apDung) {
      toast.error("Công đoạn này không áp dụng cho mã hàng hiện tại.");
      return;
    }
    if (!ngayGiao) {
      toast.error("Vui lòng chọn thời gian giao nhận thực tế.");
      return;
    }
    if (!isCloseShortfallOnly && slDatNum <= 0 && slLoiNum <= 0) {
      toast.error("Vui lòng nhập Số lượng Đạt hoặc Số lượng Lỗi thực nhận.");
      return;
    }
    if (chotHoanTat && conThieuSauDot > 0 && !lyDoChot.trim()) {
      toast.error("Vui lòng nhập lý do chốt hoàn tất khi còn thiếu hàng bù.");
      return;
    }
    if (!isCloseShortfallOnly && uploadedFiles.length === 0) {
      toast.error("Vui lòng chụp hoặc tải ít nhất 1 ảnh bằng chứng thực tế.");
      return;
    }
    if (!chuKyGiao) {
      toast.error("Thiếu chữ ký Người Giao (Xưởng / Shipper).");
      return;
    }
    if (!chuKyNhan) {
      toast.error("Thiếu chữ ký Người Nhận (Nhân sự kiểm đếm).");
      return;
    }

    const breakdownText = hasColorMatrix
      ? formatKiemDemColorSizeBreakdownNote(colorRows)
      : "";
    const cleanedFreeNote = stripMetadataFromKiemDemNote(ghiChu);
    const noteLines = [
      pendingRecount ? PENDING_RECOUNT_TAG : "",
      cleanedFreeNote,
      breakdownText,
    ].filter(Boolean);
    const finalNote = noteLines.join("\n");

    setSubmitting(true);
    try {
      const recordId = isEditMode && editRecord
        ? editRecord.id
        : `KD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const basePath = `${summary.lenhCatId}/${stage}/${recordId}`;

      const [imgUrls, signGiaoUrl, signNhanUrl] = await Promise.all([
        Promise.all(
          uploadedFiles.map((f, idx) =>
            uploadKiemDemEvidenceImage(
              f.dataUrl,
              `${basePath}/proof-${idx + 1}.jpg`
            )
          )
        ),
        uploadKiemDemEvidenceImage(chuKyGiao, `${basePath}/sign-giao.png`),
        uploadKiemDemEvidenceImage(chuKyNhan, `${basePath}/sign-nhan.png`),
      ]);

      const uploadedCleanUrls = imgUrls.filter(Boolean);
      const res =
        isEditMode && editRecord && updateRecord
          ? await updateRecord(editRecord.id, {
              ngayGiaoThucTe: ngayGiao,
              kyDoiSoat: extractKyDoiSoat(ngayGiao),
              slDat: slDatNum,
              slLoi: slLoiNum,
              chotHoanTat: chotHoanTat && conThieuSauDot > 0,
              lyDoChot: chotHoanTat ? lyDoChot.trim() : "",
              nguoiGiao: nguoiGiao.trim() || stageSummary.tenXuong,
              maNvNhan: currentUser.maNV || editRecord.maNvNhan || "",
              tenNvNhan: currentUser.name,
              hinhAnhUrls: uploadedCleanUrls,
              chuKyNguoiGiaoUrl: signGiaoUrl,
              chuKyNguoiNhanUrl: signNhanUrl,
              ghiChu: finalNote,
            })
          : await addRecord({
              id: recordId,
              lenhCatId: summary.lenhCatId,
              maSP: summary.maSP,
              tenSP: summary.tenSP,
              loaiSP: String(summary.loaiSP),
              congDoan: stage,
              maXuong: stageSummary.maXuong,
              tenXuong: stageSummary.tenXuong,
              ngayGiaoThucTe: ngayGiao,
              kyDoiSoat: extractKyDoiSoat(ngayGiao),
              slDat: slDatNum,
              slLoi: slLoiNum,
              chotHoanTat: chotHoanTat && conThieuSauDot > 0,
              lyDoChot: chotHoanTat ? lyDoChot.trim() : "",
              nguoiGiao: nguoiGiao.trim() || stageSummary.tenXuong,
              maNvNhan: currentUser.maNV || "",
              tenNvNhan: currentUser.name,
              hinhAnhUrls: uploadedCleanUrls,
              chuKyNguoiGiaoUrl: signGiaoUrl,
              chuKyNguoiNhanUrl: signNhanUrl,
              ghiChu: finalNote,
            });

      if (res.ok) {
        toast.success(
          isEditMode
            ? res.synced
              ? `Đã cập nhật kết quả kiểm đếm ${KIEM_DEM_STAGE_LABELS[stage]} (${summary.maSP}) & đồng bộ Supabase.`
              : `Đã cập nhật kiểm đếm tại máy (sẽ đồng bộ khi có mạng).`
            : res.synced
              ? `Đã lưu biên bản nhận ${KIEM_DEM_STAGE_LABELS[stage]} (${summary.maSP}) & đồng bộ lên cloud.`
              : `Đã lưu biên bản nhận ${KIEM_DEM_STAGE_LABELS[stage]} tại máy (sẽ đồng bộ khi có mạng).`
        );
        await onSaved?.({
          stage,
          pcId: qrPrefill?.congDoan === stage ? qrPrefill.pcId : undefined,
          slDatDotNay: slDatNum,
          slLoiDotNay: slLoiNum,
          tongDatSauDot,
          tongLoiSauDot: alreadyLoiOtherBatches + slLoiNum,
          conThieuSauDot,
          chotHoanTat: chotHoanTat && conThieuSauDot > 0,
          imgUrls: uploadedCleanUrls,
          fromQr: Boolean(qrPrefill && qrPrefill.congDoan === stage),
          isEdit: isEditMode,
          isPendingRecount: pendingRecount,
        });
        onClose();
      } else {
        toast.error(res.error || "Không thể lưu biên bản kiểm đếm.");
      }
    } catch (err) {
      toast.error(
        `Lỗi khi lưu bằng chứng: ${(err as Error)?.message || "Không xác định"}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <ResponsiveModal
        open={open}
        onClose={onClose}
        maxWidth="5xl"
        fullScreenMobile
        title={
          <div className="flex items-center gap-3">
            {productThumb ? (
              <img
                src={productThumb}
                alt={summary.maSP}
                className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-white/15 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <PackageCheck className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight truncate flex items-center gap-2">
                <span>
                  {isEditMode
                    ? "Cập Nhật Số Lượng Sau Kiểm Đếm"
                    : "Nhận Hàng Gia Công & Ký Xác Nhận"}
                </span>
                {isEditMode && editRecord && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/30">
                    Chỉnh sửa · {KIEM_DEM_STAGE_LABELS[stage]}
                  </span>
                )}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                  {summary.lenhCatId}
                </span>
                <span>•</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  {summary.maSP}
                </span>
                <span className="truncate">{summary.tenSP}</span>
                {summary.tiLeSize && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[10.5px] font-bold">
                    Size: {summary.tiLeSize}
                  </span>
                )}
              </div>
            </div>
          </div>
        }
      >
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-5">
          {isEditMode && editRecord && (
            <div className="rounded-2xl border border-indigo-300 dark:border-indigo-500/35 bg-indigo-50/90 dark:bg-indigo-950/30 p-3.5 flex items-start gap-2.5">
              <PackageCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div className="min-w-0 text-xs leading-relaxed">
                <div className="font-extrabold text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center gap-2">
                  <span>Đang chỉnh sửa số lượng kiểm đếm thực tế cho biên bản {editRecord.id}</span>
                  {isRecordPendingRecount(editRecord) && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold">
                      Trước đó tạm nhận đủ để kiểm lại
                    </span>
                  )}
                </div>
                <div className="text-indigo-800 dark:text-indigo-300 mt-0.5">
                  Chỉnh lại đúng số <strong>Đạt / Lỗi</strong> ở từng size bên dưới, thêm ảnh hàng lỗi (nếu có) và bấm lưu — chữ ký 2 bên ban đầu được giữ nguyên.
                </div>
              </div>
            </div>
          )}

          {!isEditMode && qrPrefill && (
            <div className="rounded-2xl border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50/90 dark:bg-emerald-950/30 p-3.5 flex items-start gap-2.5">
              <QrCode className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0 text-xs leading-relaxed">
                <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
                  {qrPrefill.bannerTitle}
                </div>
                <div className="text-emerald-800 dark:text-emerald-300 mt-0.5">
                  {qrPrefill.bannerDetail}
                </div>
              </div>
            </div>
          )}

          {/* KHỐI 1: CÔNG ĐOẠN, ĐỐI SOÁT & NGƯỜI GIAO */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 sm:p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                1. Công đoạn &amp; Thông tin giao nhận
              </h3>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Nguồn SL: {summary.nguonSL === "cat_thuc_te" ? "Cắt thực tế" : "Dự kiến"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {KIEM_DEM_STAGE_KEYS.map((key) => {
                const st = summary.stages[key];
                const isSelected = stage === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!st.apDung || (isEditMode && !isSelected)}
                    onClick={() => handleStageSwitch(key)}
                    className={`text-left p-2.5 sm:p-3 rounded-xl border transition-all ${
                      !st.apDung || (isEditMode && !isSelected)
                        ? "opacity-45 cursor-not-allowed bg-slate-100/70 dark:bg-white/[0.02] border-slate-200 dark:border-white/5"
                        : isSelected
                          ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 shadow-sm ring-1 ring-emerald-500/40"
                          : "bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/10 hover:border-emerald-400/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {KIEM_DEM_STAGE_LABELS[key]}
                      </span>
                      {!st.apDung ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-400">
                          Miễn
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          {st.tongDat}/{st.slCanGiao}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {st.apDung ? st.tenXuong : st.lyDoKhongApDung}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 pt-1">
              <div className="rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 px-3 py-2 col-span-2 lg:col-span-1">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">Xưởng GC</div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-0.5 truncate" title={stageSummary.tenXuong}>
                  {stageSummary.tenXuong}
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 px-3 py-2">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">Cần giao</div>
                <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {stageSummary.slCanGiao.toLocaleString("vi-VN")} SP
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 px-3 py-2">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">
                  {isEditMode ? "Đợt khác đã đạt" : "Đã đạt trước"}
                </div>
                <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {alreadyDatOtherBatches.toLocaleString("vi-VN")} SP
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 px-3 py-2">
                <div className="text-[10.5px] font-bold uppercase text-slate-400">
                  {isEditMode ? "Cần đạt đợt này" : "Còn thiếu"}
                </div>
                <div className={`text-sm font-black mt-0.5 tabular-nums ${remainingNeedBeforeBatch > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                  {remainingNeedBeforeBatch.toLocaleString("vi-VN")} SP
                </div>
              </div>
              <div className="col-span-2 lg:col-span-1">
                <label className="flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  <Clock className="w-3 h-3 text-emerald-600" />
                  Thời gian nhận <span className="text-rose-500">*</span>
                </label>
                <input
                  type="datetime-local"
                  value={ngayGiao}
                  onChange={(e) => setNgayGiao(e.target.value)}
                  required
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div className="col-span-2 lg:col-span-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Người giao / Tài xế
                </label>
                <input
                  type="text"
                  value={nguoiGiao}
                  onChange={(e) => setNguoiGiao(e.target.value)}
                  placeholder={stageSummary.tenXuong}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>
          </section>

          {/* KHỐI 2: KIỂM ĐẾM CHI TIẾT THEO MÀU SẮC & SIZE ÁO */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-3.5 sm:p-4 space-y-3.5">
            {/* Chọn nhanh trạng thái kiểm đếm của phiếu này */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingRecount(true)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                  pendingRecount
                    ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 ring-1 ring-indigo-500/40"
                    : "border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] hover:border-indigo-300"
                }`}
              >
                <div className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <span>⏳ Tạm nhận đủ hàng tới kho (Kiểm đếm lại sau)</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Xác nhận hàng đã giao đến công ty đủ SL; sau khi khui kiểm từng cái sẽ vào <strong>Chỉnh sửa</strong> để nhập số Đạt/Lỗi thực tế.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPendingRecount(false)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                  !pendingRecount
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 ring-1 ring-emerald-500/40"
                    : "border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] hover:border-emerald-300"
                }`}
              >
                <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <span>✅ Đã kiểm đếm xong số lượng thực tế</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Chốt số lượng Đạt / Lỗi / Thiếu chính xác theo từng màu &amp; từng size sau khi đã đếm kỹ.
                </div>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-emerald-600" />
                  2. Kiểm đếm chi tiết theo Màu sắc &amp; Size ({hasColorMatrix ? `${colorRows.length} màu` : "Tổng SL"})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Nhập trực tiếp số <strong>Đạt</strong> và số <strong>Lỗi / Hư</strong> theo từng size. Hệ thống tự cộng tổng &amp; đánh dấu size bị thiếu.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleFillAllRemaining}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Điền đủ ({remainingNeedBeforeBatch > 0 ? remainingNeedBeforeBatch : stageSummary.slCanGiao})
                </button>
                <button
                  type="button"
                  onClick={handleClearAllQuantities}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Về 0
                </button>
              </div>
            </div>

            {hasColorMatrix ? (
              <div className="space-y-3">
                {colorRows.map((row) => {
                  const rowDat = row.sizes.reduce((s, z) => s + z.slDat, 0);
                  const rowLoi = row.sizes.reduce((s, z) => s + z.slLoi, 0);
                  const rowThieu = Math.max(0, row.slCanMau - rowDat - rowLoi);
                  return (
                    <div
                      key={row.mauIdx}
                      className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-3 space-y-2.5"
                    >
                      {/* Header từng màu */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {row.imgUrl ? (
                            <button
                              type="button"
                              onClick={() => setZoomSwatch({ url: row.imgUrl, alt: `${summary.maSP} - ${row.tenMau}` })}
                              className="group relative w-11 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-white/15 shrink-0 cursor-zoom-in"
                              title="Bấm phóng to ảnh màu"
                            >
                              <img
                                src={row.imgUrl}
                                alt={row.tenMau}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute bottom-0.5 right-0.5 p-0.5 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                                <Maximize2 className="w-2.5 h-2.5" />
                              </span>
                            </button>
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-slate-200/70 dark:bg-white/10 flex items-center justify-center text-slate-400 shrink-0">
                              <Palette className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-black text-slate-900 dark:text-white">
                                {row.tenMau}
                              </span>
                              {row.mauPhoi.length > 0 && (
                                <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                                  Phối: {row.mauPhoi.join(", ")}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                              <span>
                                Định mức màu: <strong className="text-slate-800 dark:text-slate-200">{row.slCanMau}</strong> SP
                              </span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                Đạt: {rowDat}
                              </span>
                              {rowLoi > 0 && (
                                <span className="text-rose-600 dark:text-rose-400 font-bold">
                                  Lỗi: {rowLoi}
                                </span>
                              )}
                              {rowThieu > 0 && rowDat > 0 && (
                                <span className="text-amber-700 dark:text-amber-400 font-bold">
                                  Thiếu: {rowThieu}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleFillFullColor(row.mauIdx)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-white/10 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer shrink-0"
                        >
                          Đủ màu này ({row.slCanMau})
                        </button>
                      </div>

                      {/* Grid từng Size của màu này */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                        {row.sizes.map((sz, sizeIdx) => {
                          const szThieu = Math.max(0, sz.slCan - sz.slDat - sz.slLoi);
                          const isFull = sz.slCan > 0 && sz.slDat >= sz.slCan && sz.slLoi === 0;
                          const hasDefectOrShortfall = sz.slLoi > 0 || (szThieu > 0 && (sz.slDat > 0 || slDatNum > 0));
                          return (
                            <div
                              key={`${row.mauIdx}-${sz.size}-${sizeIdx}`}
                              className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                                sz.slLoi > 0
                                  ? "border-rose-300 bg-rose-50/70 dark:bg-rose-950/25 dark:border-rose-500/40"
                                  : isFull
                                    ? "border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-500/35"
                                    : hasDefectOrShortfall
                                      ? "border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-500/35"
                                      : "border-slate-200 dark:border-white/10 bg-white dark:bg-[#11161d]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black">
                                    {sz.size}
                                  </span>
                                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                    Cần: <strong className="text-slate-800 dark:text-slate-200">{sz.slCan}</strong>
                                  </span>
                                </div>
                                {isFull ? (
                                  <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                    ✓ Đủ
                                  </span>
                                ) : sz.slLoi > 0 || (szThieu > 0 && slDatNum > 0) ? (
                                  <span className="text-[10px] font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                                    {sz.slLoi > 0 ? `Lỗi ${sz.slLoi}` : ""}
                                    {sz.slLoi > 0 && szThieu > 0 ? " · " : ""}
                                    {szThieu > 0 ? `Thiếu ${szThieu}` : ""}
                                  </span>
                                ) : null}
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase mb-0.5">
                                    Đạt
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={sz.slDat}
                                    onChange={(e) =>
                                      handleUpdateSizeDat(row.mauIdx, sizeIdx, Number(e.target.value))
                                    }
                                    className="w-full px-2 py-1.5 text-sm font-black text-slate-900 dark:text-white rounded-lg border border-slate-300 dark:border-white/20 bg-white dark:bg-[#0d1117] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase mb-0.5">
                                    Lỗi / Hư
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={sz.slLoi}
                                    onChange={(e) =>
                                      handleUpdateSizeLoi(row.mauIdx, sizeIdx, Number(e.target.value))
                                    }
                                    className="w-full px-2 py-1.5 text-sm font-black text-rose-600 dark:text-rose-400 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#0d1117] focus:outline-none focus:ring-2 focus:ring-rose-500/40 tabular-nums"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    SL Đạt nhận đợt này (SP) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={manualSlDatStr}
                    onChange={(e) => setManualSlDatStr(e.target.value)}
                    placeholder="Nhập số lượng hàng đạt đếm thực tế..."
                    className="w-full px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    SL Lỗi / Hư phát hiện đợt này (SP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={manualSlLoiStr}
                    onChange={(e) => setManualSlLoiStr(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>
              </div>
            )}

            {/* Thanh tổng hợp & chi tiết size lỗi/thiếu */}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-2.5 sm:p-3 text-center">
              <div>
                <div className="text-[10.5px] font-bold uppercase text-slate-500">Tổng Đạt đợt này</div>
                <div className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {slDatNum.toLocaleString("vi-VN")} SP
                </div>
              </div>
              <div className="border-x border-slate-200 dark:border-white/10">
                <div className="text-[10.5px] font-bold uppercase text-slate-500">Tổng Lỗi / Hư</div>
                <div className={`text-base sm:text-lg font-black tabular-nums ${slLoiNum > 0 ? "text-rose-600" : "text-slate-500"}`}>
                  {slLoiNum.toLocaleString("vi-VN")} SP
                </div>
              </div>
              <div>
                <div className="text-[10.5px] font-bold uppercase text-slate-500">Còn thiếu sau đợt</div>
                <div className={`text-base sm:text-lg font-black tabular-nums ${conThieuSauDot > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                  {conThieuSauDot.toLocaleString("vi-VN")} SP
                </div>
              </div>
            </div>

            {issueBreakdown.length > 0 && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/20 p-3 space-y-1.5">
                <div className="text-[11px] font-extrabold text-rose-800 dark:text-rose-300 uppercase">
                  Chi tiết size đang thiếu / bị lỗi cần theo dõi:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {issueBreakdown.map((item, idx) => (
                    <span
                      key={`${item.mau}-${item.size}-${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/40 text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums"
                    >
                      <span>{item.mau} · {item.size}:</span>
                      <span className="text-emerald-700 dark:text-emerald-400">{item.slDat}/{item.slCan}</span>
                      {item.slLoi > 0 && <span className="text-rose-600">Lỗi {item.slLoi}</span>}
                      {item.thieu > 0 && <span className="text-amber-600">Thiếu {item.thieu}</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Cảnh báo thiếu bù / Chốt hoàn tất */}
            {conThieuSauDot > 0 ? (
              <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 space-y-2">
                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Sau đợt này tổng đạt{" "}
                    <strong>
                      {tongDatSauDot.toLocaleString("vi-VN")}/{stageSummary.slCanGiao.toLocaleString("vi-VN")} SP
                    </strong>
                    {" "}— Ghi nhận:{" "}
                    <strong className="text-rose-700 dark:text-rose-300">
                      Thiếu {conThieuSauDot.toLocaleString("vi-VN")} cái cần bù
                    </strong>.
                  </span>
                </div>

                <label className="flex items-start gap-2 pt-2 border-t border-amber-200/80 dark:border-amber-500/20 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={chotHoanTat}
                    onChange={(e) => setChotHoanTat(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-xs text-slate-800 dark:text-slate-200">
                    <span className="font-semibold flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                      Xưởng báo hết vải/hết hàng bù — Chốt hoàn tất (Đủ có lỗi)
                    </span>
                    <span className="block text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Chỉ tick chọn khi Admin/Kiểm đếm đồng ý kết thúc công đoạn mà không chờ xưởng giao bù nữa.
                    </span>
                  </span>
                </label>

                {chotHoanTat && (
                  <input
                    type="text"
                    value={lyDoChot}
                    onChange={(e) => setLyDoChot(e.target.value)}
                    placeholder="Nhập lý do chốt (VD: Xưởng báo hết vải bù 5 cái lỗi size XL)..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Sau đợt giao này công đoạn{" "}
                  <strong>{KIEM_DEM_STAGE_LABELS[stage]}</strong> đã đạt{" "}
                  <strong>
                    {tongDatSauDot.toLocaleString("vi-VN")}/{stageSummary.slCanGiao.toLocaleString("vi-VN")} SP (Đủ 100%)
                  </strong>.
                </span>
              </div>
            )}
          </section>

          {/* KHỐI 3: ẢNH BẰNG CHỨNG & GHI CHÚ CHI TIẾT */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 sm:p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <Camera className="w-4 h-4 text-emerald-600" />
                3. Ảnh chụp thực tế hàng giao &amp; hàng lỗi
              </div>
              <ImageUploader
                files={uploadedFiles}
                onChange={setUploadedFiles}
                category="kiem-dem-gia-cong"
                accept="image/*"
                multiple
                label={
                  isCloseShortfallOnly
                    ? "Ảnh xác nhận chốt (không bắt buộc nếu chỉ chốt đóng thiếu)"
                    : "Chụp ảnh kiện hàng / phiếu xưởng / sản phẩm lỗi *"
                }
                hint="Hỗ trợ chụp trực tiếp từ camera điện thoại hoặc Ctrl+V dán ảnh từ Zalo"
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
              <div className="space-y-1.5 flex-1 flex flex-col">
                <label className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Ghi chú kiểm đếm (size thiếu, lỗi vải, bao bì...)
                </label>
                <textarea
                  rows={5}
                  value={ghiChu}
                  onChange={(e) => setGhiChu(e.target.value)}
                  placeholder="VD: Thiếu 2 áo Trắng size XL, lỗi 1 áo size 2XL rách nách xưởng hẹn bù..."
                  className="w-full flex-1 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Hệ thống tự đính kèm bảng tổng hợp màu &amp; size vào biên bản khi bấm Lưu.
              </div>
            </div>
          </section>

          {/* KHỐI 4: CHỮ KÝ XÁC NHẬN 2 BÊN */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <PenTool className="w-4 h-4 text-emerald-600" />
              4. Chữ ký xác nhận 2 bên (Ký trực tiếp bằng tay hoặc chuột)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SignaturePad
                label="Chữ ký Người Giao (Xưởng)"
                signerName={nguoiGiao.trim() || stageSummary.tenXuong}
                value={chuKyGiao}
                onChange={setChuKyGiao}
                required
              />
              <SignaturePad
                label="Chữ ký Người Nhận (Kiểm đếm)"
                signerName={`${currentUser.name}${currentUser.maNV ? ` (${currentUser.maNV})` : ""}`}
                value={chuKyNhan}
                onChange={setChuKyNhan}
                required
              />
            </div>
          </section>

          {/* Footer */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Người nhận hệ thống:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {currentUser.name}
              </strong>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang tải ảnh &amp; lưu...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {isEditMode
                      ? "Lưu Kết Quả Sau Kiểm Đếm"
                      : pendingRecount
                        ? "Xác Nhận Hàng Đã Tới (Chờ Kiểm Lại)"
                        : "Lưu Biên Bản Nhận Hàng"}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </ResponsiveModal>

      <ImageLightbox
        src={zoomSwatch?.url || null}
        alt={zoomSwatch?.alt}
        onClose={() => setZoomSwatch(null)}
      />
    </>
  );
}
