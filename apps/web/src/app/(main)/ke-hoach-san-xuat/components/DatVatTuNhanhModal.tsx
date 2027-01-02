"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Phone, Send, Building2, AlertTriangle, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { usePhieuDatNcc } from "@/lib/data/phieu-dat-ncc-store";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import type { UploadedFile } from "@/components/ui/ImageUploader";
import { useSession } from "@/components/session-provider";
import { formatVND } from "@/lib/data/real-data";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import {
  extractPoLenhCatIds,
  getRemainingOrderQtyForLine,
  type MauAoBoChiTiet,
  type VatTuKhoLine,
} from "@/lib/dieu-phoi-vat-tu";

export interface DatVatTuDraftLine {
  key: string;
  sku: string;
  tenVT: string;
  mauSac: string;
  dvt: string;
  soLuongDat: number;
  donGiaMua: number;
  nhom: "vai" | "bo" | "nvt";
  hinhAnhVatTu?: string;
  mauAoChiTiet?: MauAoBoChiTiet[];
}

interface DatVatTuNhanhModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  lenhCatId?: string;
  lenhCatIds?: string[];
  lenhCatBreakdowns?: PhieuDatNccPhuLieu["lenhCatBreakdowns"];
  lenhCat?: LenhCat | null;
  nhom: "vai" | "bo" | "nvt";
  lines: VatTuKhoLine[];
  preferFullRequiredQty?: boolean;
  submitLabel?: string;
  onZoomImg?: (url: string) => void;
  onOrderCreated?: (
    maPhieu: string,
    orderedKeys: string[],
    lenhCatIdsIncluded: string[]
  ) => void;
}

function makeOrderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pdn-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeOrderCode(maNcc: string): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PDN-${ymd}-${(maNcc || "NCC").slice(0, 6)}-${rnd}`;
}

export function DatVatTuNhanhModal({
  open,
  onClose,
  title,
  lenhCatId,
  lenhCatIds,
  lenhCatBreakdowns,
  lenhCat,
  nhom,
  lines,
  preferFullRequiredQty = false,
  submitLabel,
  onZoomImg,
  onOrderCreated,
}: DatVatTuNhanhModalProps) {
  const { list: dsNcc } = useNhaCungCap();
  const { orders: dsPhieuDat, saveOrder } = usePhieuDatNcc();
  const { user } = useSession();

  const [selectedNcc, setSelectedNcc] = useState("");
  const [ngayGiao, setNgayGiao] = useState(() =>
    new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
  );
  const [ghiChu, setGhiChu] = useState("");
  const [draftLines, setDraftLines] = useState<DatVatTuDraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const suggestedNccs = useMemo(() => {
    const map = new Map<string, typeof dsNcc[number]>();
    for (const l of lines) {
      for (const n of l.nccGoiY || []) {
        const full = dsNcc.find((item) => item.ma_ncc === n.ma_ncc);
        if (full) map.set(full.ma_ncc, full);
      }
    }
    const prioritized = Array.from(map.values());
    const others = dsNcc.filter((n) => !map.has(n.ma_ncc));
    return { prioritized, all: [...prioritized, ...others] };
  }, [dsNcc, lines]);

  useEffect(() => {
    if (!open) return;
    const resolvePreferredQty = (l: VatTuKhoLine) => {
      if (preferFullRequiredQty) {
        const remFull = Math.max(0, Math.round((l.canDung - (Number(l.daDatNccSL) || 0)) * 100) / 100);
        return remFull > 0 ? remFull : l.canDung;
      }
      const remaining = getRemainingOrderQtyForLine(l);
      return remaining > 0 ? remaining : l.thieu > 0 ? l.thieu : l.canDung;
    };
    const activeLines = lines.filter((l) => resolvePreferredQty(l) > 0);
    const source = activeLines.length > 0 ? activeLines : lines;
    setDraftLines(
      source.map((l) => ({
        key: l.key,
        sku: l.sku,
        tenVT: l.tenVT,
        mauSac: l.mauSac,
        dvt: l.dvt || "cái",
        soLuongDat: resolvePreferredQty(l),
        donGiaMua: l.donGia || 0,
        nhom: l.nhom,
        hinhAnhVatTu: l.hinhAnhVatTu,
        mauAoChiTiet: l.mauAoChiTiet,
      }))
    );
    const firstSuggested =
      lines.flatMap((l) => l.nccGoiY || [])[0]?.ma_ncc ||
      suggestedNccs.prioritized[0]?.ma_ncc ||
      "";
    setSelectedNcc(firstSuggested);
    const effectiveLcIds = Array.from(
      new Set(
        (lenhCatIds && lenhCatIds.length > 0 ? lenhCatIds : lenhCatId ? [lenhCatId] : [])
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    setGhiChu(
      effectiveLcIds.length > 1
        ? `Đặt gộp ${effectiveLcIds.length} lệnh cắt (${effectiveLcIds.join(", ")}) từ Điều phối KHSX`
        : lenhCatId
        ? `Đặt bù vật tư thiếu cho Lệnh cắt ${lenhCatId} từ Điều phối KHSX`
        : "Đặt bù vật tư thiếu tổng hợp từ Kế hoạch SX"
    );
  }, [lenhCatId, lenhCatIds, lines, open, preferFullRequiredQty, suggestedNccs.prioritized]);

  if (!open) return null;

  const chosenNccObj = dsNcc.find((n) => n.ma_ncc === selectedNcc);
  const tongTien = draftLines.reduce((s, d) => s + (d.soLuongDat || 0) * (d.donGiaMua || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNcc) {
      toast.error("Vui lòng chọn Nhà cung cấp để tạo phiếu đặt!");
      return;
    }
    const validLines = draftLines.filter((d) => (Number(d.soLuongDat) || 0) > 0);
    if (validLines.length === 0) {
      toast.error("Cần ít nhất 1 vật tư có số lượng đặt > 0");
      return;
    }

    const targetLcIds = Array.from(
      new Set(
        [...(lenhCatIds || []), lenhCat?.id || lenhCatId || ""]
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const resolvedLcId = lenhCat?.id || lenhCatId || (targetLcIds.length === 1 ? targetLcIds[0] : "");
    const OPEN_STATUSES = new Set(["Đã gửi NCC", "NCC xác nhận", "Đang dệt"]);
    let conflictedLc = "";
    const duplicateLine = validLines.find((v) => {
      const targetSku = v.sku.trim().toUpperCase();
      const targetName = v.tenVT.trim().toLowerCase();
      const lineLcIds =
        lenhCatBreakdowns && lenhCatBreakdowns.length > 0
          ? Array.from(
              new Set(
                lenhCatBreakdowns
                  .filter((b) => (b.sku || "").trim().toUpperCase() === targetSku)
                  .map((b) => b.lenhCatId.trim().toUpperCase())
              )
            )
          : targetLcIds;
      const effectiveCheckLcs = lineLcIds.length > 0 ? lineLcIds : targetLcIds;

      return dsPhieuDat.some((po) => {
        if (!OPEN_STATUSES.has(po.trangThai)) return false;
        const poLcIds = extractPoLenhCatIds(po);
        if (effectiveCheckLcs.length > 0) {
          const matchedLc = effectiveCheckLcs.find((id) => poLcIds.includes(id));
          if (!matchedLc) return false;
          conflictedLc = matchedLc;
        } else if (poLcIds.length > 0) {
          return false;
        }
        const poItems =
          Array.isArray(po.items) && po.items.length > 0
            ? po.items
            : [{ maVatTu: po.maVatTu, tenVatTu: po.tenVatTu }];
        return poItems.some(
          (it) =>
            (targetSku && (it.maVatTu || "").trim().toUpperCase() === targetSku) ||
            (targetName && (it.tenVatTu || "").trim().toLowerCase() === targetName)
        );
      });
    });

    if (duplicateLine) {
      toast.error(
        `Mã "${duplicateLine.tenVT}" đã có phiếu đặt đang mở cho lệnh ${conflictedLc || resolvedLcId || "này"}, không thể đặt trùng!`
      );
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const maPhieu = makeOrderCode(selectedNcc);
      const nhomLabel = nhom === "bo" ? "Bo cổ" : nhom === "vai" ? "Vải thành phẩm" : "Phụ liệu / NVT";

      // Thu thập hình mẫu sản phẩm & bo đính kèm phiếu đặt NCC
      const uniqueUrls = new Set<string>();
      const attachedFiles: UploadedFile[] = [];
      const addThumb = (url: string | undefined, name: string) => {
        if (!url || uniqueUrls.has(url) || attachedFiles.length >= 6) return;
        uniqueUrls.add(url);
        attachedFiles.push({
          id: makeOrderId(),
          name,
          type: "image/jpeg",
          size: 0,
          dataUrl: url,
          category: "Ảnh sản phẩm",
          uploadedAt: now,
        });
      };
      for (const v of validLines) {
        addThumb(v.hinhAnhVatTu, `${v.tenVT || v.sku || "Vat-tu"}.jpg`);
        for (const m of v.mauAoChiTiet || []) {
          addThumb(m.img || m.imgQuan, `Ao-${m.tenMau}.jpg`);
        }
      }
      for (const m of lenhCat?.dsMau || []) {
        addThumb(m.img || m.imgQuan, `Mau-${m.ten || "SP"}.jpg`);
      }

      const cleanNote = ghiChu.trim();
      const internalNote = cleanNote.startsWith("[Đặt cho MIMIN]")
        ? cleanNote
        : `[Đặt cho MIMIN] ${cleanNote}`;
      const multiColorLabel = validLines
        .map((v) => v.mauSac)
        .filter(Boolean)
        .join(", ")
        .slice(0, 140);

      await saveOrder({
        id: makeOrderId(),
        maPhieu,
        ngayDat: now.slice(0, 10),
        ngayGiao: ngayGiao || now.slice(0, 10),
        nguoiTao: user?.name || "POLOMIMIN",
        maKhachHang: "",
        maNcc: selectedNcc,
        ownerOrganizationId: "mimin",
        supplierOrganizationId: `ncc:${selectedNcc}`,
        maVatTu: validLines[0].sku || "",
        tenVatTu: validLines.map((v) => `${v.tenVT} (${v.soLuongDat} ${v.dvt})`).join(", ").slice(0, 220),
        mauSac: validLines.length === 1 ? validLines[0].mauSac : multiColorLabel,
        quyCach: nhomLabel,
        donVi: validLines[0].dvt || "cái",
        soLuong: validLines.reduce((s, v) => s + v.soLuongDat, 0),
        donGiaMua: validLines[0].donGiaMua || 0,
        donGiaBan: 0,
        phiVanChuyen: 0,
        chiPhiKhac: 0,
        thueVat: 0,
        giaoThangKhach: false,
        diaChiGiao: "Kho phụ liệu MIMIN",
        ghiChu: internalNote,
        hinhAnh: attachedFiles,
        items: validLines.map((v) => ({
          id: makeOrderId(),
          maVatTu: v.sku,
          tenVatTu: v.tenVT,
          mauSac: v.mauSac,
          quyCach: nhomLabel,
          donVi: v.dvt,
          soLuong: v.soLuongDat,
          donGiaMua: v.donGiaMua,
          donGiaBan: 0,
          hinhAnh: v.hinhAnhVatTu || v.mauAoChiTiet?.[0]?.img || v.mauAoChiTiet?.[0]?.imgQuan || "",
        })),
        trangThai: "Đã gửi NCC",
        createdAt: now,
        lenhCatId: resolvedLcId || undefined,
        lenhCatIds: targetLcIds.length > 0 ? targetLcIds : undefined,
        lenhCatBreakdowns:
          lenhCatBreakdowns && lenhCatBreakdowns.length > 0
            ? lenhCatBreakdowns.filter((b) =>
                validLines.some(
                  (v) =>
                    (v.sku && b.sku && v.sku.trim().toUpperCase() === b.sku.trim().toUpperCase()) ||
                    (v.key && b.sku && v.key.trim().toUpperCase() === b.sku.trim().toUpperCase()) ||
                    v.tenVT.trim().toLowerCase() === (b.tenVT || "").trim().toLowerCase()
                )
              )
            : undefined,
        tenSanPhamLC: lenhCat?.tenSP || undefined,
        maSanPhamLC: lenhCat?.maSP || undefined,
        hanHoanThanhLC: lenhCat?.hanHoanThanh || undefined,
      });

      toast.success(
        targetLcIds.length > 1
          ? `Đã đặt gộp thành công phiếu ${maPhieu} cho ${targetLcIds.length} lệnh (${targetLcIds.join(", ")})!`
          : `Đã đặt thành công phiếu ${maPhieu} (${chosenNccObj?.ten_ncc || selectedNcc}) và lưu sang Đặt NCC phụ liệu!`
      );
      onOrderCreated?.(maPhieu, validLines.map((v) => v.key), targetLcIds);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo phiếu đặt NCC");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden my-auto">
        <div className="bg-gradient-to-r from-rose-700 via-rose-600 to-amber-600 px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-100">
                Đặt Bù Vật Tư Thiếu → Lưu Supabase (Phiếu Đặt NCC)
              </div>
              <h3 className="text-base font-black">{title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/15 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Gợi ý NCC liên hệ nhanh */}
          {suggestedNccs.prioritized.length > 0 && (
            <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5 space-y-2">
              <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Nhà cung cấp phù hợp — bấm chọn hoặc gọi đặt ngay:</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {suggestedNccs.prioritized.map((n) => (
                  <div
                    key={n.ma_ncc}
                    onClick={() => setSelectedNcc(n.ma_ncc)}
                    className={`p-2.5 rounded-xl border text-xs transition cursor-pointer flex items-center justify-between gap-2 ${
                      selectedNcc === n.ma_ncc
                        ? "bg-white dark:bg-slate-900 border-teal-500 ring-2 ring-teal-500/20"
                        : "bg-white/80 dark:bg-slate-800/60 border-amber-200/70 dark:border-slate-700 hover:border-teal-400"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{n.ten_ncc}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {n.nguoi_lh || n.ma_ncc} · {n.loai}
                      </div>
                    </div>
                    {n.sdt && (
                      <a
                        href={`tel:${n.sdt}`}
                        onClick={(ev) => ev.stopPropagation()}
                        className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1"
                        title={`Gọi ${n.sdt}`}
                      >
                        <Phone className="w-3 h-3" />
                        <span>{n.sdt}</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Chọn Nhà cung cấp nhận đơn *</span>
              </label>
              <select
                value={selectedNcc}
                onChange={(e) => setSelectedNcc(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="">-- Chọn nhà cung cấp --</option>
                {suggestedNccs.all.map((n) => (
                  <option key={n.ma_ncc} value={n.ma_ncc}>
                    {n.ten_ncc} ({n.loai}) {n.sdt ? `- ${n.sdt}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300 mb-1 block">
                Ngày cần nhận hàng dự kiến
              </label>
              <input
                type="date"
                value={ngayGiao}
                onChange={(e) => setNgayGiao(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          {/* Danh sách vật tư cần đặt */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span>Danh sách vật tư sẽ tạo phiếu đặt ({draftLines.length} mục):</span>
              <span className="font-mono text-teal-700 dark:text-teal-400">
                Dự kiến: {formatVND(tongTien)}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              {draftLines.map((line, idx) => (
                <div key={line.key} className="p-3 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {(line.mauAoChiTiet?.[0]?.img || line.hinhAnhVatTu) && (
                      <div className="flex items-center gap-1 shrink-0">
                        {line.mauAoChiTiet?.[0]?.img && (
                          <button
                            type="button"
                            onClick={() => onZoomImg?.(line.mauAoChiTiet![0].img!)}
                            title={`Mẫu áo màu ${line.mauAoChiTiet[0].tenMau}`}
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-zoom-in shrink-0"
                          >
                            <img src={line.mauAoChiTiet[0].img} alt={line.mauAoChiTiet[0].tenMau} className="w-full h-full object-cover" />
                            <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[8px] font-bold text-center">Áo</span>
                          </button>
                        )}
                        {line.hinhAnhVatTu && (
                          <button
                            type="button"
                            onClick={() => onZoomImg?.(line.hinhAnhVatTu!)}
                            title={`Ảnh bo ${line.tenVT}`}
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-rose-200 bg-rose-50 cursor-zoom-in shrink-0"
                          >
                            <img src={line.hinhAnhVatTu} alt={line.tenVT} className="w-full h-full object-cover" />
                            <span className="absolute bottom-0 inset-x-0 bg-rose-700/85 text-white text-[8px] font-bold text-center">
                              {line.nhom === "bo" ? "Bo" : line.nhom === "vai" ? "Vải" : "NVT"}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {line.tenVT}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {line.sku || "Chưa có mã SKU"} {line.mauSac ? `· Màu: ${line.mauSac}` : ""}
                      </div>
                      {line.mauAoChiTiet && line.mauAoChiTiet.length > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {line.mauAoChiTiet.map((m) => `${m.tenMau}${m.mauPhoi?.length ? ` (phối ${m.mauPhoi.join(", ")})` : ""}`).join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-24">
                      <label className="text-[10px] text-slate-400 block">SL đặt ({line.dvt})</label>
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        value={line.soLuongDat}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setDraftLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, soLuongDat: val } : item))
                          );
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-bold text-rose-600"
                      />
                    </div>
                    <div className="w-28">
                      <label className="text-[10px] text-slate-400 block">Đơn giá</label>
                      <input
                        type="number"
                        min={0}
                        value={line.donGiaMua}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setDraftLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, donGiaMua: val } : item))
                          );
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
              Ghi chú gửi nhà cung cấp
            </label>
            <input
              type="text"
              value={ghiChu}
              onChange={(e) => setGhiChu(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Phiếu được lưu đồng bộ sang mục <b>Đặt NCC phụ liệu</b> (đơn nội bộ MIMIN).
            </span>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? "Đang gửi phiếu..." : submitLabel || "Tạo Phiếu Đặt NCC Ngay"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
