"use client";

import React, { useMemo } from "react";
import {
  Printer,
  Scissors,
  ClipboardCheck,
  X,
  Factory,
  Palette,
  Layers,
} from "lucide-react";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import { inPhieuLenhCatA4 } from "@/lib/phieu-lenh-cat-print";
import { inPhieuKiemDemA4 } from "@/lib/phieu-kiem-dem-print";
import {
  extractOutsourcePrintSlips,
  inPhieuGiaCongA4,
  type OutsourcePrintSlip,
} from "@/lib/phieu-gia-cong-print";

interface ChonPhieuInModalProps {
  open: boolean;
  onClose: () => void;
  lenhCat: Partial<LenhCat> | null;
}

export default function ChonPhieuInModal({
  open,
  onClose,
  lenhCat,
}: ChonPhieuInModalProps) {
  const outsourceSlips = useMemo(
    () => (lenhCat ? extractOutsourcePrintSlips(lenhCat) : []),
    [lenhCat]
  );

  if (!open || !lenhCat) return null;

  const maSP = lenhCat.maSP || "SP";
  const tenSP = lenhCat.tenSP || "Sản phẩm";
  const idLenhCat = lenhCat.id || "Lệnh Cắt";
  const tongSL = lenhCat.tongSL || lenhCat.tongSLThucTe || 0;

  const handlePrintLenhCat = () => {
    inPhieuLenhCatA4(lenhCat);
    onClose();
  };

  const handlePrintKiemDem = () => {
    inPhieuKiemDemA4(lenhCat);
    onClose();
  };

  const handlePrintAllOutsource = () => {
    if (outsourceSlips.length === 0) return;
    inPhieuGiaCongA4(lenhCat, outsourceSlips);
    onClose();
  };

  const handlePrintSingleOutsource = (slip: OutsourcePrintSlip) => {
    inPhieuGiaCongA4(lenhCat, [slip]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden transform transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20 shrink-0">
              <Printer className="w-5 h-5 text-teal-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base text-white flex items-center gap-2 flex-wrap">
                Chọn Loại Phiếu In A4
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 border border-teal-400/30">
                  {idLenhCat}
                </span>
              </h3>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                [{maSP}] {tenSP} &bull; {Number(tongSL).toLocaleString("vi-VN")} SP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 bg-slate-50/60 overflow-y-auto flex-1">
          {/* Nhóm 1: 2 Phiếu tổng hợp chung */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              1. Phiếu tổng hợp lệnh cắt &amp; kiểm đếm
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Lựa chọn 1: Phiếu Lệnh Cắt Sản Xuất */}
              <div
                onClick={handlePrintLenhCat}
                className="group relative p-3.5 rounded-xl bg-white hover:bg-slate-50 border-2 border-slate-200 hover:border-slate-800 transition-all cursor-pointer shadow-xs hover:shadow-md flex items-start gap-3 active:scale-[0.99]"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 group-hover:bg-slate-900 text-slate-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Scissors className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-sm text-slate-900">
                    Phiếu Lệnh Cắt Sản Xuất
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                    Tổng hợp quy trình, ảnh mẫu, bảng chia size từng màu &amp; ký nhận giao hàng.
                  </p>
                </div>
              </div>

              {/* Lựa chọn 2: Phiếu Kiểm Đếm & Theo Dõi Giao Nhận */}
              <div
                onClick={handlePrintKiemDem}
                className="group relative p-3.5 rounded-xl bg-blue-50/60 hover:bg-blue-50 border-2 border-blue-200 hover:border-blue-600 transition-all cursor-pointer shadow-xs hover:shadow-md flex items-start gap-3 active:scale-[0.99]"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-100 group-hover:bg-blue-700 text-blue-800 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-sm text-blue-950">
                    Phiếu Kiểm Đếm QC
                  </h4>
                  <p className="text-xs text-blue-900/85 mt-1 line-clamp-2 leading-relaxed">
                    Kiểm đếm chi tiết ÁO &amp; QUẦN, cột Thực nhận / SL Đạt / Lỗi &amp; ghi chú QC.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Nhóm 2: Phiếu bóc tách tự động theo từng gia công */}
          <div className="space-y-3 pt-2 border-t border-slate-200/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-teal-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-teal-600" />
                  2. Phiếu xuất kho bóc tách theo từng gia công ({outsourceSlips.length} xưởng)
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tự lọc đúng màu sắc, số lớp, vật tư/bo (May) hoặc tài liệu mẫu (In/Thêu) &amp; khung ký xác nhận xuất kho.
                </p>
              </div>
              {outsourceSlips.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrintAllOutsource}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In tất cả ({outsourceSlips.length} tờ A4)</span>
                </button>
              )}
            </div>

            {outsourceSlips.length === 0 ? (
              <div className="p-4 rounded-xl bg-white border border-dashed border-slate-300 text-center text-xs text-slate-500">
                Lệnh cắt này chưa gán đơn vị <b>Gia công ngoài</b> (ví dụ In/Thêu, May áo, May quần). Khi gắn xưởng gia công, hệ thống sẽ tự tạo phiếu giao nhận riêng ở đây.
              </div>
            ) : (
              <div className="space-y-2">
                {outsourceSlips.map((slip) => {
                  const isInTheu = slip.category === "in_theu";
                  return (
                    <div
                      key={`${slip.stageId}-${slip.xuongMa}`}
                      onClick={() => handlePrintSingleOutsource(slip)}
                      className="group p-3.5 rounded-xl bg-white hover:bg-teal-50/40 border border-slate-200 hover:border-teal-500 transition-all cursor-pointer shadow-2xs flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isInTheu
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : "bg-teal-50 text-teal-700 border border-teal-200"
                          }`}
                        >
                          {isInTheu ? <Palette className="w-4 h-4" /> : <Factory className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md border ${
                                isInTheu
                                  ? "bg-purple-50 text-purple-700 border-purple-200"
                                  : "bg-teal-50 text-teal-700 border-teal-200"
                              }`}
                            >
                              {slip.tenCongDoan}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                              {slip.scopeLabel}
                            </span>
                            <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                              {slip.xuongTen}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{slip.mauItems.length} màu · {slip.soLuong.toLocaleString("vi-VN")} SP</span>
                            <span>&bull;</span>
                            {isInTheu ? (
                              <span>Tài liệu mẫu &amp; ghi chú In/Thêu</span>
                            ) : (
                              <span>
                                Màu, phối, số lớp &amp; {slip.phuLieuItems.length} vật tư/bo đi kèm
                              </span>
                            )}
                            {slip.xuongSDT && (
                              <>
                                <span>&bull;</span>
                                <span className="font-mono">{slip.xuongSDT}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePrintSingleOutsource(slip);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 group-hover:bg-teal-700 text-slate-700 group-hover:text-white text-xs font-bold transition shrink-0 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>In phiếu</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-white border-t border-slate-100 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-600">
            Khổ in: <strong className="text-slate-700">A4 Portrait</strong> &bull; Tự động ngắt trang từng xưởng
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
