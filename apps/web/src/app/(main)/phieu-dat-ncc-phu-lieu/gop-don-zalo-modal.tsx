"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Layers, Send, X } from "lucide-react";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import type { NhaCungCapSummary } from "@/lib/dieu-phoi-vat-tu";
import { consolidatePhieuDatNccOrders } from "@/lib/phieu-dat-bo-helpers";
import { formatSupplierOptionLabel } from "./phieu-dat-ncc-utils";

interface GopDonZaloModalProps {
  open: boolean;
  onClose: () => void;
  selectedOrders: PhieuDatNccPhuLieu[];
  dsLenhCat: LenhCat[];
  nccList: (NhaCungCapSummary & { id?: string })[];
  staffName?: string;
  onConfirmSend: (mergedOrder: PhieuDatNccPhuLieu, sourceOrderIds: string[]) => void;
}

export function GopDonZaloModal({
  open,
  onClose,
  selectedOrders,
  dsLenhCat,
  nccList,
  staffName,
  onConfirmSend,
}: GopDonZaloModalProps) {
  const [targetMaNcc, setTargetMaNcc] = useState("");
  const [ngayGiao, setNgayGiao] = useState("");
  const [ghiChu, setGhiChu] = useState("");

  const baseResult = useMemo(
    () =>
      consolidatePhieuDatNccOrders({
        selectedOrders,
        dsLenhCat,
        staffName,
      }),
    [selectedOrders, dsLenhCat, staffName]
  );

  useEffect(() => {
    if (!open) return;
    setTargetMaNcc(baseResult.distinctSuppliers[0] || "");
    setNgayGiao(baseResult.mergedOrder.ngayGiao || "");
    setGhiChu(baseResult.mergedOrder.ghiChu || "");
  }, [open, baseResult.distinctSuppliers, baseResult.mergedOrder.ngayGiao, baseResult.mergedOrder.ghiChu]);

  const finalResult = useMemo(
    () =>
      consolidatePhieuDatNccOrders({
        selectedOrders,
        dsLenhCat,
        targetMaNcc: targetMaNcc || undefined,
        ngayGiaoOverride: ngayGiao || undefined,
        ghiChuOverride: ghiChu || undefined,
        staffName,
      }),
    [selectedOrders, dsLenhCat, targetMaNcc, ngayGiao, ghiChu, staffName]
  );

  if (!open || selectedOrders.length === 0) return null;

  const supplierOptions = Array.from(
    new Set([...finalResult.distinctSuppliers, ...nccList.map((n) => n.ma_ncc).filter(Boolean)])
  );

  return (
    <div
      className="fixed inset-0 z-[10020] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#125263] to-[#0068FF] px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-100">
                Gom Nhiều Đơn & Cộng Dồn Số Lượng Gửi Nhóm Zalo
              </div>
              <h3 className="text-base font-black leading-tight">
                Tổng Hợp {finalResult.sourceOrderCodes.length} Đơn → {finalResult.accumulatedLines.length} Mục (
                {finalResult.totalQuantity.toLocaleString("vi-VN")} {finalResult.mergedOrder.donVi})
              </h3>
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Danh sách đơn nguồn đang gộp */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Các đơn đang gom ({finalResult.sourceOrderCodes.length} đơn · không nhân bản số liệu kế toán):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedOrders.map((po) => {
                const ncc = nccList.find((n) => n.ma_ncc === po.maNcc);
                return (
                  <span
                    key={po.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px]"
                  >
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {po.maPhieu}
                    </span>
                    {po.lenhCatId && (
                      <span className="font-mono font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.2 rounded">
                        {po.lenhCatId}
                      </span>
                    )}
                    <span className="text-slate-500 truncate max-w-[140px]">
                      · {ncc?.ten_ncc || po.maNcc || "NCC"}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>

          {finalResult.hasMultipleSuppliers && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <div className="font-bold">Các đơn đang chọn thuộc {finalResult.distinctSuppliers.length} NCC khác nhau</div>
                <div className="text-[11px] mt-0.5">
                  Hãy chọn đúng <b>Nhà cung cấp / Nhóm Zalo nhận đơn gộp</b> bên dưới trước khi gửi.
                </div>
              </div>
            </div>
          )}

          {/* Thông tin nhận & hạn giao */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Nhà cung cấp / Nhóm Zalo nhận đơn
              </label>
              <select
                value={targetMaNcc}
                onChange={(e) => setTargetMaNcc(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                {supplierOptions.map((ma) => {
                  const found = nccList.find((n) => n.ma_ncc === ma);
                  return (
                    <option key={ma} value={ma}>
                      {found ? formatSupplierOptionLabel(found as any) : ma}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Hạn giao chung (mặc định lấy hạn sớm nhất)
              </label>
              <input
                type="date"
                value={ngayGiao}
                onChange={(e) => setNgayGiao(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold"
              />
            </div>
          </div>

          {/* Bảng vật tư sau khi + dồn số lượng */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-slate-100/90 dark:bg-slate-800/80 px-3.5 py-2.5 flex items-center justify-between border-b border-slate-200 dark:border-slate-700">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                Chi tiết vật tư sau khi tự động + dồn số lượng ({finalResult.accumulatedLines.length} dòng)
              </span>
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                Tổng: {finalResult.totalQuantity.toLocaleString("vi-VN")} {finalResult.mergedOrder.donVi}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {finalResult.accumulatedLines.map((line) => (
                <div key={line.key} className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-3 min-w-0">
                    {line.hinhAnh ? (
                      <img
                        src={line.hinhAnh}
                        alt={line.tenVatTu}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[10px] font-bold text-amber-700 shrink-0">
                        BO
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                        {line.maVatTu && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {line.maVatTu}
                          </span>
                        )}
                        <span className="truncate">{line.tenVatTu}</span>
                      </div>
                      {line.mauSac && (
                        <div className="text-[11px] text-slate-500 mt-0.5">Màu/Quy cách: {line.mauSac}</div>
                      )}
                      <div className="text-[10.5px] text-sky-700 dark:text-sky-300 mt-1 font-medium">
                        Cộng dồn từ:{" "}
                        {line.contributors
                          .map(
                            (c) =>
                              `${c.maPhieu}${c.lenhCatIds.length > 0 ? ` (${c.lenhCatIds.join(",")})` : ""}: ${c.soLuong.toLocaleString("vi-VN")}`
                          )
                          .join(" + ")}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-black font-mono text-rose-600">
                      {line.soLuong.toLocaleString("vi-VN")} {line.donVi}
                    </div>
                    {line.contributors.length > 1 && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded mt-0.5">
                        <CheckCircle2 className="w-3 h-3" /> Đã + dồn {line.contributors.length} đơn
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Ghi chú gộp đơn (hiển thị trong phiếu ảnh & tin nhắn Zalo)
            </label>
            <input
              type="text"
              value={ghiChu}
              onChange={(e) => setGhiChu(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-[11px] text-slate-500">
            Khi gửi xong trên Zalo, cả <b>{finalResult.sourceOrderIds.length} đơn nguồn</b> sẽ tự động đánh dấu{" "}
            <span className="text-[#0068FF] font-bold">✓ Đã gửi Zalo</span>.
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => onConfirmSend(finalResult.mergedOrder, finalResult.sourceOrderIds)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0068FF] hover:bg-blue-600 text-white text-xs font-black shadow-sm transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Tạo Ảnh Gộp & Gửi Zalo 1 Lần</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
