"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, CheckCircle2, Info, Sparkles, Tag, X } from "lucide-react";
import { formatVND } from "@/lib/data/real-data";
import type { Order } from "./types";
import {
  calcOrderCompanyVatSupportAmount,
  calcOrderSubtotalAmount,
  calcVatCreditShirtEquivalent,
  getOrderVatCreditDiscount,
  resolveOrderAverageUnitPrice,
  type CustomerVatCreditSummary,
} from "./vat-credit-utils";

interface VatSplitAndCreditBoxProps {
  order: Order;
  vatSummary: CustomerVatCreditSummary;
  onChange: (patch: Partial<Order>) => void;
}

export function VatSplitAndCreditBox({
  order,
  vatSummary,
  onChange,
}: VatSplitAndCreditBoxProps) {
  const subtotal = useMemo(() => calcOrderSubtotalAmount(order), [order]);
  const thueVAT = Math.max(0, Number(order.thueVAT) || 0);
  const tienVAT = thueVAT > 0 ? Math.round((subtotal * thueVAT) / 100) : 0;

  const vatCongTyChiu = Math.max(0, Number(order.vatCongTyChiu) || 0);
  const vatKhachChiu =
    order.vatKhachChiu !== undefined
      ? Math.max(0, Number(order.vatKhachChiu) || 0)
      : Math.max(0, thueVAT - vatCongTyChiu);
  const tienVatCongTy = calcOrderCompanyVatSupportAmount(order);
  const tienVatKhach = Math.max(0, tienVAT - tienVatCongTy);

  const [showSplitInputs, setShowSplitInputs] = useState(vatCongTyChiu > 0);
  useEffect(() => {
    if (vatCongTyChiu > 0) setShowSplitInputs(true);
  }, [vatCongTyChiu]);

  const itemPriceOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const it of order.items || []) {
      const price = Number(it.donGia) || 0;
      if (price > 0 && !map.has(price)) {
        map.set(price, it.spTen || "Sản phẩm");
      }
    }
    return Array.from(map.entries()).map(([price, name]) => ({ price, name }));
  }, [order.items]);

  const avgPrice = useMemo(() => resolveOrderAverageUnitPrice(order), [order]);
  const [unitPriceInput, setUnitPriceInput] = useState<number>(
    () => order.vatCreditQuyDoi?.donGiaQuyDoi || avgPrice || 0
  );

  useEffect(() => {
    if (order.vatCreditQuyDoi?.donGiaQuyDoi && order.vatCreditQuyDoi.donGiaQuyDoi > 0) {
      setUnitPriceInput(order.vatCreditQuyDoi.donGiaQuyDoi);
    } else if (unitPriceInput <= 0 && avgPrice > 0) {
      setUnitPriceInput(avgPrice);
    }
  }, [order.vatCreditQuyDoi?.donGiaQuyDoi, avgPrice, unitPriceInput]);

  const effectiveUnitPrice = unitPriceInput > 0 ? unitPriceInput : avgPrice;
  const phiVC = Number(order.shipping?.phiVanChuyen) || 0;
  const manualDiscount = Math.max(0, Number(order.giamGia) || 0);
  const maxAllowedCredit = Math.max(
    0,
    Math.min(
      vatSummary.availableBalance,
      Math.max(0, subtotal + tienVAT + phiVC - manualDiscount)
    )
  );
  const appliedCredit = getOrderVatCreditDiscount(order);
  const previewBaseAmount = appliedCredit > 0 ? appliedCredit : vatSummary.availableBalance;
  const shirtEq = useMemo(
    () => calcVatCreditShirtEquivalent(vatSummary.availableBalance, effectiveUnitPrice),
    [vatSummary.availableBalance, effectiveUnitPrice]
  );
  const appliedShirtEq = useMemo(
    () => calcVatCreditShirtEquivalent(previewBaseAmount, effectiveUnitPrice),
    [previewBaseAmount, effectiveUnitPrice]
  );

  const handleTotalVatChange = (nextTotal: number) => {
    const cleanTotal = Math.max(0, Math.min(100, nextTotal));
    if (cleanTotal === 0) {
      onChange({
        thueVAT: 0,
        vatKhachChiu: 0,
        vatCongTyChiu: 0,
        tienVatCongTyChiu: 0,
      });
      return;
    }
    const nextCty = vatCongTyChiu > 0 ? Math.min(vatCongTyChiu, cleanTotal) : 0;
    const nextKhach = Math.round((cleanTotal - nextCty) * 100) / 100;
    onChange({
      thueVAT: cleanTotal,
      vatKhachChiu: nextKhach,
      vatCongTyChiu: nextCty,
      tienVatCongTyChiu: nextCty > 0 ? Math.round((subtotal * nextCty) / 100) : 0,
    });
  };

  const handleKhachChiuChange = (val: number) => {
    const nextKhach = Math.max(0, Math.min(100, val));
    const nextTotal = thueVAT >= nextKhach ? thueVAT : nextKhach;
    const nextCty = Math.round(Math.max(0, nextTotal - nextKhach) * 100) / 100;
    onChange({
      thueVAT: nextTotal,
      vatKhachChiu: nextKhach,
      vatCongTyChiu: nextCty,
      tienVatCongTyChiu: nextCty > 0 ? Math.round((subtotal * nextCty) / 100) : 0,
    });
  };

  const handleCongTyChiuChange = (val: number) => {
    const nextCty = Math.max(0, Math.min(100, val));
    let nextTotal = thueVAT;
    let nextKhach = vatKhachChiu;
    if (thueVAT > 0 && nextCty <= thueVAT) {
      nextKhach = Math.round((thueVAT - nextCty) * 100) / 100;
    } else {
      nextTotal = Math.round((nextKhach + nextCty) * 100) / 100;
    }
    onChange({
      thueVAT: nextTotal,
      vatKhachChiu: nextKhach,
      vatCongTyChiu: nextCty,
      tienVatCongTyChiu: nextCty > 0 ? Math.round((subtotal * nextCty) / 100) : 0,
    });
  };

  const applyVatSplitPreset = (totalPct: number, khachPct: number, ctyPct: number) => {
    setShowSplitInputs(ctyPct > 0);
    onChange({
      thueVAT: totalPct,
      vatKhachChiu: khachPct,
      vatCongTyChiu: ctyPct,
      tienVatCongTyChiu: ctyPct > 0 ? Math.round((subtotal * ctyPct) / 100) : 0,
    });
  };

  const applyCreditAmount = (rawAmount: number, unitPrice: number) => {
    const clean = Math.max(0, Math.min(maxAllowedCredit, Math.round(rawAmount)));
    if (clean <= 0) {
      onChange({
        vatCreditGiamTru: 0,
        vatCreditQuyDoi: undefined,
      });
      return;
    }
    const eq = calcVatCreditShirtEquivalent(clean, unitPrice);
    const matchingItem = itemPriceOptions.find((x) => x.price === unitPrice);
    onChange({
      vatCreditGiamTru: clean,
      vatCreditQuyDoi: {
        soLuongAo: eq.exactShirts,
        donGiaQuyDoi: unitPrice > 0 ? Math.round(unitPrice) : 0,
        tenSP: matchingItem?.name,
        nguonMaDH: vatSummary.sourceOrders.map((s) => s.maDH),
      },
    });
  };

  const totalAfterVat = subtotal + tienVAT;
  const showCreditSection = vatSummary.availableBalance > 0 || appliedCredit > 0;

  return (
    <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-cyan-200 dark:border-cyan-800/70 shadow-sm space-y-3">
      <div className="flex justify-between items-center text-sm">
        <span className="font-semibold text-slate-600 dark:text-slate-400">Tạm tính hàng hóa:</span>
        <span className="font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
          {formatVND(subtotal)}
        </span>
      </div>

      {/* Tổng VAT (%) */}
      <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-600 dark:text-slate-400">Thuế VAT (%):</span>
          <input
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={order.thueVAT || ""}
            placeholder="0"
            onChange={(e) => handleTotalVatChange(Number(e.target.value) || 0)}
            className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center font-semibold focus:ring-2 focus:ring-cyan-500 outline-none transition"
          />
          <div className="flex flex-wrap items-center gap-1">
            {[0, 8, 10].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => handleTotalVatChange(v)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition ${
                  thueVAT === v && vatCongTyChiu === 0
                    ? "border-cyan-500 bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-300"
                }`}
              >
                {v}%
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyVatSplitPreset(8, 6, 2)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition ${
                thueVAT === 8 && vatKhachChiu === 6 && vatCongTyChiu === 2
                  ? "border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300"
                  : "border-violet-200 dark:border-violet-800/70 text-violet-600 dark:text-violet-300 hover:bg-violet-50/70"
              }`}
              title="Tổng 8% VAT: Khách chịu 6%, Công ty chịu 2% trừ vào đơn sau"
            >
              8% (6% + 2%)
            </button>
            <button
              type="button"
              onClick={() => setShowSplitInputs((v) => !v)}
              className="px-2 py-0.5 rounded-md text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              {showSplitInputs ? "Ẩn chia %" : "Chia % Khách/Cty"}
            </button>
          </div>
        </div>
        <span className="font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
          {formatVND(tienVAT)}
        </span>
      </div>

      {/* Chia tỷ lệ VAT Khách chịu vs Công ty chịu */}
      {showSplitInputs && (
        <div className="rounded-xl border border-violet-200 dark:border-violet-800/80 bg-violet-50/60 dark:bg-violet-950/25 p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-violet-800 dark:text-violet-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              Phân bổ % VAT (Tổng thu khách đủ {thueVAT}% — phần Cty chịu trừ đơn sau)
            </span>
            {vatCongTyChiu > 0 && (
              <button
                type="button"
                onClick={() => applyVatSplitPreset(thueVAT, thueVAT, 0)}
                className="text-[11px] font-semibold text-slate-500 hover:text-rose-600"
              >
                Bỏ chia %
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-700 dark:text-slate-200">Khách chịu (%)</div>
                <div className="text-[11px] text-slate-500">Quy ra: {formatVND(tienVatKhach)}</div>
              </div>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={vatKhachChiu || ""}
                placeholder="0"
                onChange={(e) => handleKhachChiuChange(Number(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-center font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-violet-700 dark:text-violet-300">Công ty chịu (%)</div>
                <div className="text-[11px] font-semibold text-violet-600 dark:text-violet-400">
                  Ghi có đơn sau: {formatVND(tienVatCongTy)}
                </div>
              </div>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={vatCongTyChiu || ""}
                placeholder="0"
                onChange={(e) => handleCongTyChiuChange(Number(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded-lg border border-violet-300 dark:border-violet-600 bg-violet-50/50 dark:bg-slate-800 text-center font-bold text-violet-700 dark:text-violet-200 outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </div>

          {vatCongTyChiu > 0 && (
            <div className="flex items-start gap-1.5 text-[11px] text-violet-900 dark:text-violet-200 bg-white/80 dark:bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-violet-200/80 dark:border-violet-800/60">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-violet-600" />
              <span>
                Đơn này tính đủ <b>{thueVAT}% VAT</b> ({formatVND(tienVAT)}) vào công nợ/hóa đơn. Khoản Công ty chịu{" "}
                <b>{vatCongTyChiu}% ({formatVND(tienVatCongTy)})</b> sẽ tự động lưu vào quỹ của khách{" "}
                <b>{order.khachHang || "hiện tại"}</b> để trừ vào đơn hàng tiếp theo.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Cấn trừ quỹ VAT từ đơn hàng trước của cùng khách hàng */}
      {showCreditSection && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-emerald-600" />
              Quỹ VAT Công ty hỗ trợ từ đơn trước:
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-extrabold">
                {formatVND(vatSummary.availableBalance)}
              </span>
            </div>
            {appliedCredit > 0 && (
              <button
                type="button"
                onClick={() => applyCreditAmount(0, effectiveUnitPrice)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 text-rose-600 font-semibold hover:bg-rose-50 transition"
              >
                <X className="w-3 h-3" /> Bỏ cấn trừ
              </button>
            )}
          </div>

          {vatSummary.sourceOrders.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[11px] text-emerald-800 dark:text-emerald-300">
              <span className="font-semibold">Nguồn ghi nhận:</span>
              {vatSummary.sourceOrders.map((src) => (
                <span
                  key={src.id}
                  className="px-2 py-0.5 rounded-md bg-white/90 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 font-medium"
                >
                  {src.maDH} ({src.vatCongTyChiu}% = {formatVND(src.amount)})
                </span>
              ))}
            </div>
          )}

          {/* Quy đổi sang số lượng áo tham khảo + chọn số tiền trừ */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white/90 dark:bg-slate-900/90 p-2.5 rounded-lg border border-emerald-200/80 dark:border-emerald-800">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <Calculator className="inline w-3 h-3 mr-1 text-emerald-600" />
                Đơn giá 1 áo quy đổi (đ)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={unitPriceInput || ""}
                placeholder={avgPrice > 0 ? String(avgPrice) : "VD: 90000"}
                onChange={(e) => {
                  const nextPrice = Math.max(0, Number(e.target.value) || 0);
                  setUnitPriceInput(nextPrice);
                  if (appliedCredit > 0) {
                    applyCreditAmount(appliedCredit, nextPrice);
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {itemPriceOptions.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {itemPriceOptions.slice(0, 3).map((opt) => (
                    <button
                      key={opt.price}
                      type="button"
                      onClick={() => {
                        setUnitPriceInput(opt.price);
                        if (appliedCredit > 0) {
                          applyCreditAmount(appliedCredit, opt.price);
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition ${
                        effectiveUnitPrice === opt.price
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {formatVND(opt.price)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Số tiền trừ vào đơn này (đ)
              </label>
              <input
                type="number"
                min={0}
                max={maxAllowedCredit}
                step={1000}
                value={appliedCredit || ""}
                placeholder="0"
                onChange={(e) => applyCreditAmount(Number(e.target.value) || 0, effectiveUnitPrice)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-slate-800 font-extrabold text-emerald-800 dark:text-emerald-200 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="text-[10px] text-slate-500 mt-1">
                {effectiveUnitPrice > 0 && previewBaseAmount > 0 ? (
                  <>
                    Quy đổi: <b className="text-emerald-700 dark:text-emerald-300">~{appliedShirtEq.exactShirts} áo</b>
                    {appliedShirtEq.roundedDownShirts > 0 && ` (${appliedShirtEq.roundedDownShirts} áo tròn)`}
                  </>
                ) : (
                  "Nhập đơn giá áo để quy đổi số áo"
                )}
              </div>
            </div>

            <div className="sm:col-span-3 flex flex-col gap-1">
              {maxAllowedCredit > 0 && (
                <button
                  type="button"
                  onClick={() => applyCreditAmount(maxAllowedCredit, effectiveUnitPrice)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition cursor-pointer"
                >
                  Trừ hết ({formatVND(maxAllowedCredit)})
                </button>
              )}
              {shirtEq.roundedDownShirts >= 1 &&
                shirtEq.roundedShirtAmount > 0 &&
                shirtEq.roundedShirtAmount <= maxAllowedCredit &&
                shirtEq.roundedShirtAmount < maxAllowedCredit && (
                  <button
                    type="button"
                    onClick={() => applyCreditAmount(shirtEq.roundedShirtAmount, effectiveUnitPrice)}
                    className="w-full px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-400 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 font-bold text-[11px] transition cursor-pointer"
                  >
                    Trừ {shirtEq.roundedDownShirts} áo ({formatVND(shirtEq.roundedShirtAmount)})
                  </button>
                )}
            </div>
          </div>

          {appliedCredit > 0 && (
            <div className="flex items-start gap-1.5 text-[11px] text-emerald-900 dark:text-emerald-200 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
              <span>
                Giữ nguyên số lượng áo ({order.items.reduce((s, i) => s + (i.soLuong || 0), 0).toLocaleString("vi-VN")} SP) để trừ tồn kho chính xác.
                Tổng thanh toán đã trừ <b>{formatVND(appliedCredit)}</b> từ quỹ VAT đơn trước
                {effectiveUnitPrice > 0 ? ` (tương đương ~${appliedShirtEq.exactShirts} áo)` : ""}.
              </span>
            </div>
          )}
        </div>
      )}

      {appliedCredit > 0 && (
        <div className="flex justify-between items-center text-sm text-emerald-700 dark:text-emerald-300 font-semibold">
          <span>
            Trừ quỹ VAT (2% đơn trước{order.vatCreditQuyDoi?.soLuongAo ? ` · ~${order.vatCreditQuyDoi.soLuongAo} áo` : ""}):
          </span>
          <span className="font-bold whitespace-nowrap tabular-nums">-{formatVND(appliedCredit)}</span>
        </div>
      )}

      <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 flex justify-between items-center">
        <span className="font-bold text-slate-800 dark:text-slate-100">
          {appliedCredit > 0 ? "Tổng tiền hàng + VAT (sau trừ quỹ VAT):" : "Tổng giá trị hàng + VAT:"}
        </span>
        <span className="font-extrabold text-lg text-cyan-700 dark:text-cyan-300 whitespace-nowrap tabular-nums">
          {formatVND(Math.max(0, totalAfterVat - manualDiscount - appliedCredit))}
        </span>
      </div>
    </div>
  );
}
