"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  PackageCheck,
  PenTool,
  QrCode,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import { SignaturePad } from "@/components/ui/SignaturePad";
import {
  KIEM_DEM_STAGE_KEYS,
  KIEM_DEM_STAGE_LABELS,
  extractKyDoiSoat,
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
  currentUser: { maNV?: string; name: string };
  addRecord: (
    rec: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai">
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
  currentUser,
  addRecord,
  onSaved,
}: NhanHangGiaCongModalProps) {
  const [stage, setStage] = useState<KiemDemStageKey>("may_ao");
  const [ngayGiao, setNgayGiao] = useState<string>(getLocalDateTimeInputValue());
  const [nguoiGiao, setNguoiGiao] = useState<string>("");
  const [slDatStr, setSlDatStr] = useState<string>("");
  const [slLoiStr, setSlLoiStr] = useState<string>("0");
  const [chotHoanTat, setChotHoanTat] = useState<boolean>(false);
  const [lyDoChot, setLyDoChot] = useState<string>("");
  const [ghiChu, setGhiChu] = useState<string>("");
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [chuKyGiao, setChuKyGiao] = useState<string>("");
  const [chuKyNhan, setChuKyNhan] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!open || !summary) return;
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

    setStage(chosen);
    setNgayGiao(getLocalDateTimeInputValue());
    setNguoiGiao(qrPrefill ? qrPrefill.nguoiGiao : "");
    setSlDatStr(qrPrefill && qrPrefill.slDat > 0 ? String(qrPrefill.slDat) : "");
    setSlLoiStr(qrPrefill ? String(Math.max(0, qrPrefill.slLoi)) : "0");
    setChotHoanTat(false);
    setLyDoChot("");
    setGhiChu(qrPrefill ? qrPrefill.ghiChu : "");
    setUploadedFiles(
      qrPrefill?.evidenceDataUrl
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
  }, [open, summary, initialStage, qrPrefill]);

  const stageSummary = useMemo(() => {
    if (!summary) return null;
    return summary.stages[stage];
  }, [summary, stage]);

  if (!summary || !stageSummary) return null;

  const slDatNum = Math.max(0, Math.round(Number(slDatStr) || 0));
  const slLoiNum = Math.max(0, Math.round(Number(slLoiStr) || 0));
  const tongDatSauDot = stageSummary.tongDat + slDatNum;
  const conThieuSauDot = Math.max(0, stageSummary.slCanGiao - tongDatSauDot);
  const isCloseShortfallOnly = chotHoanTat && slDatNum === 0 && slLoiNum === 0;

  const handleStageSwitch = (nextStage: KiemDemStageKey) => {
    if (!summary.stages[nextStage].apDung) return;
    setStage(nextStage);
    setSlDatStr("");
    setSlLoiStr("0");
    setChotHoanTat(false);
    setLyDoChot("");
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

    setSubmitting(true);
    try {
      const stamp = Date.now();
      const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
      const recordId = `KD-${stamp}-${rand}`;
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

      const res = await addRecord({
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
        hinhAnhUrls: imgUrls.filter(Boolean),
        chuKyNguoiGiaoUrl: signGiaoUrl,
        chuKyNguoiNhanUrl: signNhanUrl,
        ghiChu: ghiChu.trim(),
      });

      if (res.ok) {
        toast.success(
          res.synced
            ? `Đã lưu biên bản nhận ${KIEM_DEM_STAGE_LABELS[stage]} (${summary.maSP}) & đồng bộ lên cloud.`
            : `Đã lưu biên bản nhận ${KIEM_DEM_STAGE_LABELS[stage]} tại máy (sẽ đồng bộ khi có mạng).`
        );
        await onSaved?.({
          stage,
          pcId: qrPrefill?.congDoan === stage ? qrPrefill.pcId : undefined,
          slDatDotNay: slDatNum,
          slLoiDotNay: slLoiNum,
          tongDatSauDot,
          tongLoiSauDot: stageSummary.tongLoi + slLoiNum,
          conThieuSauDot,
          chotHoanTat: chotHoanTat && conThieuSauDot > 0,
          imgUrls: imgUrls.filter(Boolean),
          fromQr: Boolean(qrPrefill && qrPrefill.congDoan === stage),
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
    <ResponsiveModal
      open={open}
      onClose={onClose}
      maxWidth="3xl"
      fullScreenMobile
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <PackageCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-white leading-tight">
              Nhận Hàng Gia Công & Ký Xác Nhận
            </div>
            <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
              {summary.lenhCatId} • {summary.maSP} — {summary.tenSP}
            </div>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-5">
        {qrPrefill && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50/90 dark:bg-emerald-950/30 p-3 sm:p-3.5 flex items-start gap-2.5">
            <QrCode className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs leading-relaxed">
              <div className="font-extrabold text-emerald-800 dark:text-emerald-200">
                {qrPrefill.bannerTitle}
              </div>
              <div className="text-emerald-700 dark:text-emerald-300 mt-0.5">
                {qrPrefill.bannerDetail}
              </div>
            </div>
          </div>
        )}

        {/* 1. Chọn đầu mối gia công nhận đợt này */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
            1. Chọn công đoạn gia công nhận hàng
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {KIEM_DEM_STAGE_KEYS.map((key) => {
              const st = summary.stages[key];
              const isSelected = stage === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!st.apDung}
                  onClick={() => handleStageSwitch(key)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    !st.apDung
                      ? "opacity-45 cursor-not-allowed bg-slate-50 dark:bg-white/[0.02] border-slate-200 dark:border-white/5"
                      : isSelected
                        ? "bg-emerald-500/10 border-emerald-500 shadow-sm ring-1 ring-emerald-500/40"
                        : "bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-emerald-400/60"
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
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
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
        </div>

        {/* 2. Thông tin đối soát hiện tại của công đoạn */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Xưởng gia công</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {stageSummary.tenXuong}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              Cần giao ({summary.nguonSL === "cat_thuc_te" ? "Cắt TT" : "Dự kiến"})
            </div>
            <div className="font-bold text-slate-900 dark:text-white mt-0.5 text-sm">
              {stageSummary.slCanGiao.toLocaleString("vi-VN")} SP
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Đã đạt trước</div>
            <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 text-sm">
              {stageSummary.tongDat.toLocaleString("vi-VN")} SP
              {stageSummary.tongLoi > 0 && (
                <span className="text-rose-500 font-medium text-xs ml-1">
                  ({stageSummary.tongLoi} lỗi)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Còn thiếu</div>
            <div
              className={`font-bold mt-0.5 text-sm ${
                stageSummary.conThieu > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {stageSummary.conThieu.toLocaleString("vi-VN")} SP
            </div>
          </div>
        </div>

        {/* 3. Thời gian giao & Số lượng */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-600" />
              Thời gian giao nhận thực tế <span className="text-rose-500">*</span>
            </label>
            <input
              type="datetime-local"
              value={ngayGiao}
              onChange={(e) => setNgayGiao(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Người giao hàng / Tài xế xưởng
            </label>
            <input
              type="text"
              value={nguoiGiao}
              onChange={(e) => setNguoiGiao(e.target.value)}
              placeholder={`Mặc định: ${stageSummary.tenXuong}`}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                SL Đạt nhận đợt này (SP) <span className="text-rose-500">*</span>
              </label>
              {stageSummary.conThieu > 0 && (
                <button
                  type="button"
                  onClick={() => setSlDatStr(String(stageSummary.conThieu))}
                  className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Điền đủ thiếu ({stageSummary.conThieu})
                </button>
              )}
            </div>
            <input
              type="number"
              min={0}
              step={1}
              value={slDatStr}
              onChange={(e) => setSlDatStr(e.target.value)}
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
              value={slLoiStr}
              onChange={(e) => setSlLoiStr(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-rose-600 dark:text-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>
        </div>

        {/* Cảnh báo thiếu bù / Chốt hoàn tất khi xưởng báo hết hàng bù */}
        {conThieuSauDot > 0 ? (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                Sau đợt giao này tổng đạt{" "}
                <strong>
                  {tongDatSauDot.toLocaleString("vi-VN")}/
                  {stageSummary.slCanGiao.toLocaleString("vi-VN")} SP
                </strong>
                . Hệ thống mặc định ghi nhận:{" "}
                <strong className="text-rose-700 dark:text-rose-300">
                  Thiếu {conThieuSauDot.toLocaleString("vi-VN")} cái cần bù
                </strong>
                .
              </div>
            </div>

            <label className="flex items-start gap-2.5 pt-2 border-t border-amber-200/80 dark:border-amber-500/20 cursor-pointer select-none">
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
              <div>
                <input
                  type="text"
                  value={lyDoChot}
                  onChange={(e) => setLyDoChot(e.target.value)}
                  placeholder="Nhập lý do chốt (VD: Xưởng báo hết vải bù 5 cái lỗi, chốt thanh toán theo SL đạt)..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-3 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Sau đợt giao này công đoạn{" "}
              <strong>{KIEM_DEM_STAGE_LABELS[stage]}</strong> đã đạt{" "}
              <strong>
                {tongDatSauDot.toLocaleString("vi-VN")}/
                {stageSummary.slCanGiao.toLocaleString("vi-VN")} SP (Đủ 100%)
              </strong>
              .
            </span>
          </div>
        )}

        {/* 4. Ảnh chụp thực tế */}
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
            <Camera className="w-3.5 h-3.5 text-emerald-600" />
            2. Ảnh chụp thực tế hàng giao & hàng lỗi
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
            hint="Hỗ trợ chụp trực tiếp từ camera điện thoại (tự động nén nhẹ)"
          />
        </div>

        {/* 5. Hai chữ ký tay */}
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
            <PenTool className="w-3.5 h-3.5 text-emerald-600" />
            3. Chữ ký xác nhận 2 bên (Ký trực tiếp bằng tay hoặc chuột)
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
        </div>

        {/* 6. Ghi chú thêm */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Ghi chú kiểm đếm (tình trạng hàng, size lẻ, bao bì...)
          </label>
          <textarea
            rows={2}
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            placeholder="VD: Thiếu 3 áo size XL xưởng hẹn ngày mai giao bù..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>

        {/* Footer buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Người nhận hệ thống:{" "}
            <strong className="text-slate-700 dark:text-slate-200">
              {currentUser.name}
            </strong>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang tải ảnh & lưu...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Lưu Biên Bản Nhận Hàng
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </ResponsiveModal>
  );
}
