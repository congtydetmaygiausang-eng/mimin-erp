"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileText,
  Printer,
  Wallet,
  Wrench,
} from "lucide-react";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import {
  PHIEU_DAT_STATUS_COLORS,
  getSupplierDisplayStatusLabel,
  type SupplierDebtReconciliationResult,
} from "./phieu-dat-ncc-utils";

interface SupplierDebtReconciliationTabProps {
  supplierName: string;
  supplierCode: string;
  reconciliation: SupplierDebtReconciliationResult;
  isAccessorySupplier: boolean;
  onOpenOrderDetails?: (order: PhieuDatNccPhuLieu) => void;
  onOpenDefectModal?: (order: PhieuDatNccPhuLieu) => void;
  onPrintOrder?: (order: PhieuDatNccPhuLieu) => void;
}

export function SupplierDebtReconciliationTab({
  supplierName,
  supplierCode,
  reconciliation,
  isAccessorySupplier,
  onOpenOrderDetails,
  onOpenDefectModal,
  onPrintOrder,
}: SupplierDebtReconciliationTabProps) {
  const [subTab, setSubTab] = useState<"orders" | "defects">("orders");

  return (
    <section className="space-y-4 animate-fade-in">
      {/* 1. HEADER ĐỐI SOÁT CÔNG NỢ & LỖI */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#125263] to-emerald-700 p-4 sm:p-5 text-white">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10.5px] font-extrabold uppercase tracking-wider text-teal-100">
                <Calculator className="h-3 w-3" />
                <span>Đối Soát Công Nợ &amp; Khấu Trừ Lỗi · {supplierCode}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2">
                <Building2 className="h-5 w-5 text-emerald-300 shrink-0" />
                <span className="truncate">{supplierName}</span>
              </h2>
              <p className="text-xs text-teal-100/85">
                {isAccessorySupplier
                  ? "Tổng hợp tiền hàng, chi tiết từng lỗi / số lượng bị trừ và công nợ thực tế MIMIN thanh toán cho đối tác."
                  : "Theo dõi đối soát công nợ NCC sau khi tự động trừ các khoản lỗi / thiếu hàng đã ghi nhận."}
              </p>
            </div>

            <div className="rounded-2xl bg-white/12 border border-white/25 px-4 py-3 text-left md:text-right shrink-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-200 flex items-center md:justify-end gap-1">
                <Wallet className="h-3.5 w-3.5" />
                <span>Tổng Tiền Công Nợ Đối Soát</span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-0.5 tabular-nums">
                {formatVND(reconciliation.netPayableDebt)}
              </div>
              {reconciliation.pendingGrossAmount > 0 && (
                <div className="text-[11px] text-teal-100 mt-0.5">
                  Dự kiến gồm đơn đang làm:{" "}
                  <b className="font-mono text-amber-200">
                    {formatVND(reconciliation.projectedNetDebtWithPending)}
                  </b>
                </div>
              )}
            </div>
          </div>

          {/* 4 Thẻ KPI Công Nợ */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4">
            <div className="rounded-2xl bg-black/15 border border-white/15 p-3">
              <div className="text-[10.5px] font-bold uppercase text-teal-100/80">
                Công nợ sổ đầu kỳ
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-white mt-1 tabular-nums">
                {formatVND(reconciliation.baseCatalogDebt)}
              </div>
              <div className="text-[11px] text-teal-100/75 mt-0.5">Số dư danh bạ NCC</div>
            </div>

            <div className="rounded-2xl bg-emerald-500/20 border border-emerald-300/35 p-3">
              <div className="text-[10.5px] font-bold uppercase text-emerald-100">
                Đơn đã giao / hoàn thành
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-emerald-200 mt-1 tabular-nums">
                +{formatVND(reconciliation.deliveredGrossAmount)}
              </div>
              <div className="text-[11px] text-emerald-100/80 mt-0.5">
                Đang làm / chờ: +{formatVND(reconciliation.pendingGrossAmount)}
              </div>
            </div>

            <div
              className={`rounded-2xl border p-3 ${
                reconciliation.totalDefectDeduction > 0 || reconciliation.openDefectUnits > 0
                  ? "bg-rose-500/30 border-rose-300/60"
                  : "bg-black/15 border-white/15"
              }`}
            >
              <div className="text-[10.5px] font-bold uppercase text-rose-100 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 text-rose-200" />
                <span>Khấu trừ lỗi ({reconciliation.totalDefectUnits} SP)</span>
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-rose-200 mt-1 tabular-nums">
                -{formatVND(reconciliation.totalDefectDeduction)}
              </div>
              <div className="text-[11px] text-rose-100/90 mt-0.5">
                {reconciliation.openDefectCount} mở (-{formatVND(reconciliation.openDeductionAmount)}) ·{" "}
                {reconciliation.confirmedDeductionAmount > 0
                  ? `Chốt trừ ${formatVND(reconciliation.confirmedDeductionAmount)}`
                  : `${reconciliation.resolvedDefectCount} đã xử lý`}
              </div>
            </div>

            <div className="rounded-2xl bg-black/15 border border-white/15 p-3">
              <div className="text-[10.5px] font-bold uppercase text-teal-100/80 flex items-center gap-1">
                <CreditCard className="h-3 w-3 text-sky-300" />
                <span>Đã thanh toán NCC</span>
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-sky-200 mt-1 tabular-nums">
                -{formatVND(reconciliation.totalPaid)}
              </div>
              <div className="text-[11px] text-teal-100/75 mt-0.5">
                Phiếu chi / ủy nhiệm chi đã trả
              </div>
            </div>
          </div>
        </div>

        {/* Công thức tính minh bạch */}
        <div className="px-4 py-3 sm:px-5 bg-slate-50/90 dark:bg-slate-800/40 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
            <span>Công thức đối soát:</span>
            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 font-mono font-bold">
              {formatVND(reconciliation.baseCatalogDebt)}
            </span>
            <span>+</span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold">
              {formatVND(reconciliation.deliveredGrossAmount)}
            </span>
            <span>−</span>
            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-mono font-bold">
              {formatVND(reconciliation.deliveredDefectDeduction)}
            </span>
            <span>−</span>
            <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 font-mono font-bold">
              {formatVND(reconciliation.totalPaid)}
            </span>
            <span>=</span>
            <span className="px-2.5 py-0.5 rounded-md bg-[#0F3D4C] text-white font-mono font-black">
              {formatVND(reconciliation.netPayableDebt)}
            </span>
          </div>

          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSubTab("orders")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                subTab === "orders"
                  ? "bg-white dark:bg-slate-900 text-[#0F3D4C] dark:text-teal-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Theo từng đơn ({reconciliation.orderRows.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("defects")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 cursor-pointer ${
                subTab === "defects"
                  ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <span>Sổ chi tiết lỗi</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-black ${
                  reconciliation.openDefectCount > 0
                    ? "bg-rose-600 text-white"
                    : "bg-slate-300/80 text-slate-700"
                }`}
              >
                {reconciliation.totalDefectCount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. BẢNG ĐỐI SOÁT THEO TỪNG ĐƠN HOẶC SỔ CHI TIẾT LỖI */}
      {subTab === "orders" ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
          {reconciliation.orderRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Chưa có đơn hàng nào để đối soát công nợ.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5">Mã Phiếu / Ngày</th>
                    <th className="p-3.5 text-center">Công Đoạn</th>
                    <th className="p-3.5 text-right">Tổng SL</th>
                    <th className="p-3.5 text-right">Giá Trị Gốc</th>
                    <th className="p-3.5 text-right">SL Lỗi</th>
                    <th className="p-3.5 text-right">Tiền Trừ Lỗi</th>
                    <th className="p-3.5 text-right">Thực Tính Sau Lỗi</th>
                    <th className="p-3.5 text-center">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reconciliation.orderRows.map((row) => {
                    const statusClass =
                      PHIEU_DAT_STATUS_COLORS[row.trangThai] || "bg-slate-100 text-slate-700 border-slate-200";
                    return (
                      <tr key={row.orderId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="p-3.5">
                          <div className="font-mono font-bold text-[#0F3D4C] dark:text-teal-300">
                            {row.maPhieu}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Đặt: {row.ngayDat} · Hạn: {row.ngayGiao || "---"}
                          </div>
                        </td>
                        <td className="p-3.5 text-center">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border ${statusClass}`}>
                            {getSupplierDisplayStatusLabel(row.trangThai)}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold">
                          {row.totalQty.toLocaleString("vi-VN")}
                        </td>
                        <td className="p-3.5 text-right font-mono text-slate-700 dark:text-slate-300">
                          {formatVND(row.grossAmount)}
                        </td>
                        <td className="p-3.5 text-right font-mono">
                          {row.totalDefectUnits > 0 ? (
                            <span className="font-bold text-rose-600">
                              {row.totalDefectUnits.toLocaleString("vi-VN")} SP
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right font-mono">
                          {row.defectDeductionAmount > 0 ? (
                            <span className="font-bold text-rose-600">
                              -{formatVND(row.defectDeductionAmount)}
                            </span>
                          ) : (
                            <span className="text-slate-400">0 đ</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right font-mono font-black text-emerald-700 dark:text-emerald-400">
                          {formatVND(row.netAmount)}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            {onOpenDefectModal && (
                              <button
                                type="button"
                                onClick={() => onOpenDefectModal(row.order)}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Wrench className="h-3 w-3" /> Lỗi
                              </button>
                            )}
                            {onOpenOrderDetails && (
                              <button
                                type="button"
                                onClick={() => onOpenOrderDetails(row.order)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="h-3 w-3" /> Chi tiết
                              </button>
                            )}
                            {onPrintOrder && (
                              <button
                                type="button"
                                onClick={() => onPrintOrder(row.order)}
                                className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer"
                                title="In phiếu"
                              >
                                <Printer className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
          {reconciliation.defectLedger.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Chưa có lỗi sản xuất / thiếu hàng nào được ghi nhận.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5">Ngày Báo / Mã Phiếu</th>
                    <th className="p-3.5">Vật Tư / Màu Sắc</th>
                    <th className="p-3.5">Phân Loại &amp; Mô Tả</th>
                    <th className="p-3.5 text-right">SL Lỗi</th>
                    <th className="p-3.5 text-right">Đơn Giá</th>
                    <th className="p-3.5 text-right">Tiền Trừ Công Nợ</th>
                    <th className="p-3.5 text-center">Trạng Thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reconciliation.defectLedger.map((log) => (
                    <tr key={`${log.orderId}-${log.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3.5">
                        <div className="font-mono font-bold text-[#0F3D4C] dark:text-teal-300">
                          {log.maPhieu}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(log.ngayBao).toLocaleString("vi-VN")} · {log.nguoiBao}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {log.maVatTu && (
                            <span className="font-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-teal-800">
                              {log.maVatTu}
                            </span>
                          )}
                          {log.mauSac && (
                            <ColorSwatchBadge maVatTu={log.maVatTu} mauSac={log.mauSac} />
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 max-w-[260px]">
                        <div className="font-bold text-slate-900 dark:text-white">{log.loaiLoi}</div>
                        {log.moTa && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {log.moTa}
                          </div>
                        )}
                        {log.cachXuLy && (
                          <div className="text-[10.5px] text-emerald-700 mt-0.5 font-medium">
                            ↳ {log.cachXuLy}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold text-rose-600">
                        {log.soLuongLoi.toLocaleString("vi-VN")}
                      </td>
                      <td className="p-3.5 text-right font-mono text-slate-600">
                        {formatVND(log.resolvedDonGia)}
                      </td>
                      <td className="p-3.5 text-right font-mono font-black">
                        {log.isDeducted ? (
                          <span className="text-rose-600">-{formatVND(log.resolvedTienTru)}</span>
                        ) : (
                          <span className="text-emerald-600 line-through">
                            {formatVND(log.resolvedTienTru)}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                            log.trangThai === "da_khac_phuc"
                              ? log.hinhThucXuLy === "tru_cong_no"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : log.trangThai === "dang_xu_ly"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-rose-100 text-rose-800 border-rose-200"
                          }`}
                        >
                          {log.trangThai === "da_khac_phuc" ? (
                            log.hinhThucXuLy === "tru_cong_no" ? "Chốt trừ công nợ" : "Đã bù đạt"
                          ) : log.trangThai === "dang_xu_ly" ? (
                            <>
                              <Clock className="h-3 w-3" /> Đang xử lý
                            </>
                          ) : (
                            "Chờ xử lý"
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
