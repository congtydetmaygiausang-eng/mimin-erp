"use client";

// ============================================
// InvoicePrint - In hoa don A4 cho POLOMIMIN
// Phase 3: format A4, header POLOMIMIN, bang SP, tong tien, chu ky
// 2026-08-06
// ============================================
//
// Usage:
//   const [print, setPrint] = useState(false);
//   <button onClick={() => setPrint(true)}>In hóa đơn</button>
//   {print && <InvoicePrint order={order} onClose={() => setPrint(false)} />}
//
// Khi mo: tu dong goi window.print() sau 500ms
// User in xong nhan ESC hoac Close de dong

import { useEffect, useMemo, useRef, useState } from "react";
import { X, Printer, Download, Package } from "lucide-react";
import { toPng } from "html-to-image";
import { toast } from "sonner";
import { formatVND } from "@/lib/data/real-data";
import type { Order } from "./types";
import {
  PHUONG_THUC_THANH_TOAN_LABELS, PHUONG_THUC_VAN_CHUYEN_LABELS, LOAI_DON_HANG_LABELS,
  NGAN_HANG_OPTIONS,
} from "./types";
import { calcOrderTotal, calcPaidTotal } from "./helpers";
import {
  groupOrderItemsForInvoice,
  type InvoiceLenhCatLookup,
  type InvoiceProductLookup,
} from "./invoice-print-utils";
import {
  calcOrderCompanyVatSupportAmount,
  getOrderTotalDiscount,
  getOrderVatCreditDiscount,
} from "./vat-credit-utils";

interface Props {
  order: Order;
  onClose: () => void;
  /** Auto print khi mo (default true) */
  autoPrint?: boolean;
  /** Danh mục sản phẩm & lệnh cắt để tự bổ sung ảnh / phân loại khi item đặt theo lô */
  spList?: InvoiceProductLookup[];
  lenhCatList?: InvoiceLenhCatLookup[];
}

function InvoiceProductThumb({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
    />
  );
}

export default function InvoicePrint({
  order,
  onClose,
  autoPrint = true,
  spList,
  lenhCatList,
}: Props) {
  const [printing, setPrinting] = useState(false);
  const [downloadingImg, setDownloadingImg] = useState(false);
  const printRef = useRef<HTMLDivElement | null>(null);

  // Auto print
  useEffect(() => {
    if (autoPrint) {
      const t = setTimeout(() => {
        window.print();
        setPrinting(true);
      }, 500);
      return () => clearTimeout(t);
    }
  }, [autoPrint]);

  const handlePrint = () => {
    window.print();
    setPrinting(true);
  };

  const handleDownloadImage = async () => {
    if (!printRef.current || downloadingImg) return;
    setDownloadingImg(true);
    try {
      const dataUrl = await toPng(printRef.current, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `phieu-${order.maDH || "don-hang"}.png`;
      a.click();
      toast.success(`Đã tải ảnh phiếu ${order.maDH}!`);
    } catch {
      toast.error("Không thể tạo ảnh phiếu, anh thử bấm In ngay -> Lưu PDF giúp em nhé.");
    } finally {
      setDownloadingImg(false);
    }
  };

  // Build days
  const ngayDat = order.ngayDat ? new Date(order.ngayDat) : new Date();
  const ngayGiao = order.ngayGiao ? new Date(order.ngayGiao) : new Date();
  const fmtDate = (d: Date) => d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  const fmtDateTime = (d: Date) => d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  const tongTien = calcOrderTotal(order.items);
  const tienVAT = (order.thueVAT || 0) > 0 ? Math.round((tongTien * (order.thueVAT || 0)) / 100) : 0;
  const phiVC = order.shipping?.phiVanChuyen || 0;
  const giamGia = Math.max(0, Number(order.giamGia) || 0);
  const vatCreditGiamTru = getOrderVatCreditDiscount(order);
  const tongThanhToan = Math.max(0, tongTien + tienVAT + phiVC - getOrderTotalDiscount(order));
  const daThanhToan = calcPaidTotal(order.payments);
  const conLai = Math.max(0, tongThanhToan - daThanhToan);
  const tienVatCongTy = calcOrderCompanyVatSupportAmount(order);
  const invoiceRows = useMemo(
    () => groupOrderItemsForInvoice(order, { spList, lenhCatList }),
    [order, spList, lenhCatList]
  );

  return (
    <>
      {/* Print-only styles */}
      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #invoice-print, #invoice-print * { visibility: visible; }
          #invoice-print { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
        @page {
          size: A4;
          margin: 10mm;
        }
        #invoice-print {
          font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          color: #1a1a1a;
          background: #fff;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        #invoice-print .iv-title { font-size: 20px; font-weight: 800; color: #0f766e; line-height: 1.1; }
        #invoice-print .iv-section { margin-bottom: 10px; }
        #invoice-print .iv-table { width: 100%; border-collapse: collapse; }
        #invoice-print .iv-table th { background: #0f766e; color: #fff; padding: 6px 7px; text-align: left; font-size: 11px; }
        #invoice-print .iv-table td { padding: 6px 7px; border-bottom: 1px solid #e5e7eb; font-size: 11px; vertical-align: middle; }
        #invoice-print .iv-table tr:nth-child(even) td { background: #f9fafb; }
        #invoice-print .iv-info-row { display: flex; gap: 10px; }
        #invoice-print .iv-info-block { flex: 1; }
      `}</style>

      {/* Modal overlay */}
      <div className="fixed inset-0 z-[200] bg-black/70 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="no-print bg-gradient-to-r from-cyan-600 to-teal-600 text-white px-5 py-3 flex items-center justify-between">
            <div className="font-bold flex items-center gap-2">
              <Printer className="w-5 h-5" />
              Xem trước hóa đơn - {order.maDH}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadImage}
                disabled={downloadingImg}
                className="px-3 py-1.5 rounded-lg bg-white text-teal-800 hover:bg-teal-50 text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {downloadingImg ? "Đang xuất ảnh..." : "Tải ảnh phiếu"}
              </button>
              <button
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {printing ? "Đang in..." : "In ngay"}
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-white/20 cursor-pointer"
                title="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Preview content */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-100">
            <div ref={printRef} id="invoice-print" className="bg-white mx-auto shadow-lg rounded-xl" style={{ maxWidth: "185mm", padding: "14px 18px" }}>
              {/* HEADER */}
              <div className="flex items-start justify-between border-b-2 border-cyan-600 pb-2.5 mb-2.5 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center overflow-hidden shrink-0 border border-slate-200">
                    <img src="/logo.png" alt="POLOMIMIN Logo" className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <div className="iv-title">POLOMIMIN · MAN PJ</div>
                    <div className="text-[10px] text-slate-600 leading-snug mt-0.5">
                      CÔNG TY TNHH DỆT MAY GIÀU SANG · MST: <b>0318507560</b> · Hotline: <b>0774480916</b><br />
                      13/4E2, ấp 3, Đ. Xuân Thới Sơn 19, Xã Xuân Thới Sơn, TP.HCM<br />
                      STK: <b>7777369369369</b> - MB Bank - CÔNG TY TNHH DỆT MAY GIÀU SANG
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-extrabold text-cyan-700 leading-tight">PHIẾU ĐƠN HÀNG</div>
                  <div className="text-xs text-slate-500 mt-0.5">Số: <b className="text-slate-800">{order.maDH}</b> · {fmtDate(ngayDat)}</div>
                  <div className="text-xs">
                    <span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${order.loaiDonHang === "ban-si" ? "bg-violet-100 text-violet-700" : order.loaiDonHang === "ban-san" ? "bg-amber-100 text-amber-700" : "bg-cyan-100 text-cyan-700"}`}>
                      {LOAI_DON_HANG_LABELS[order.loaiDonHang || order.loaiDon || "ban-le"]}{order.kenhBan ? ` · ${order.kenhBan}` : ""}
                    </span>
                  </div>
                </div>
              </div>

              {/* KHACH HANG + NGAY GIAO */}
              <div className="iv-section iv-info-row">
                <div className="iv-info-block p-2.5 bg-cyan-50 rounded-lg border border-cyan-200">
                  <div className="text-[10px] uppercase font-bold text-cyan-700 mb-0.5">Khách hàng</div>
                  <div className="font-bold text-sm leading-tight">{order.khachHang || "—"} {order.sdt ? `· ${order.sdt}` : ""}</div>
                  {order.diaChi && <div className="text-[11px] text-slate-600 mt-0.5">ĐC: {order.diaChi}</div>}
                  {order.shipping?.diaChiGiao && <div className="text-[11px] text-slate-600 mt-0.5">📍 Giao: {order.shipping.diaChiGiao}</div>}
                </div>
                <div className="iv-info-block p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-600 mb-0.5">Thông tin đơn</div>
                  <div className="text-[11px]">Ngày đặt: <b>{fmtDate(ngayDat)}</b> · Giao DK: <b>{fmtDate(ngayGiao)}</b></div>
                  <div className="text-[11px]">Vận chuyển: <b>{PHUONG_THUC_VAN_CHUYEN_LABELS[order.shipping?.phuongThuc || "tu-giao"]}</b>{order.shipping?.maVanDon ? ` · Mã: ${order.shipping.maVanDon}` : ""}</div>
                </div>
              </div>

              {/* BANG SAN PHAM */}
              <div className="iv-section">
                <div className="text-[10px] uppercase font-bold text-slate-600 mb-1.5">Chi tiết sản phẩm</div>
                <table className="iv-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32, textAlign: "center" }}>STT</th>
                      <th style={{ width: "36%" }}>Sản phẩm</th>
                      <th style={{ width: "28%" }}>Phân loại</th>
                      <th style={{ width: 52, textAlign: "right" }}>SL</th>
                      <th style={{ width: 88, textAlign: "right" }}>Đơn giá</th>
                      <th style={{ width: 106, textAlign: "right" }}>Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceRows.length === 0 ? (
                      <tr><td colSpan={6} className="text-center text-slate-400 py-4">Chưa có sản phẩm</td></tr>
                    ) : (
                      invoiceRows.map((row, i) => {
                        const visibleColors = row.lotColors.slice(0, 4);
                        const extraColorCount = Math.max(0, row.lotColors.length - visibleColors.length);
                        return (
                          <tr key={row.key}>
                            <td style={{ textAlign: "center" }} className="text-slate-500 font-semibold">{i + 1}</td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <InvoiceProductThumb src={row.thumbImg} alt={row.spTen} />
                                <div className="min-w-0 leading-tight">
                                  <div className="font-bold text-slate-900 text-[11.5px] break-words">
                                    {row.spTen}
                                  </div>
                                  {(row.displayCode || row.sku) && (
                                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                      {row.displayCode && (
                                        <span className="inline-block px-1.5 py-[1px] rounded bg-slate-100 border border-slate-200 text-[9.5px] font-mono font-semibold text-slate-600">
                                          {row.displayCode}
                                        </span>
                                      )}
                                      {row.sku && (
                                        <span className="text-[9.5px] text-slate-400 font-mono">
                                          {row.sku}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="space-y-1">
                                {(row.loaiSpLabel || row.thuongHieu) && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    {row.loaiSpLabel && (
                                      <span className="inline-block px-1.5 py-[1px] rounded bg-teal-50 text-teal-800 border border-teal-200/80 text-[9.5px] font-bold">
                                        {row.loaiSpLabel}
                                      </span>
                                    )}
                                    {row.thuongHieu && (
                                      <span
                                        className={`inline-block px-1.5 py-[1px] rounded text-[9.5px] font-bold border ${
                                          row.thuongHieu === "ManPJ"
                                            ? "bg-indigo-50 text-indigo-700 border-indigo-200/80"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                        }`}
                                      >
                                        {row.thuongHieu === "ManPJ" ? "Man PJ" : "Polomimin"}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {row.hasExplicitVariants ? (
                                  <div className="flex flex-wrap gap-1">
                                    {row.variants.map((v, idx) => (
                                      <span key={idx} className="text-[10px] px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200/80 text-slate-700 font-medium">
                                        {v.mauTen || "Mặc định"}
                                        {v.size ? ` · ${v.size}` : ""}
                                        {row.variants.length > 1 ? ` (${v.soLuong})` : ""}
                                      </span>
                                    ))}
                                  </div>
                                ) : visibleColors.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-1">
                                    {visibleColors.map((mau) => (
                                      <span
                                        key={mau}
                                        className="text-[9.5px] px-1.5 py-[1px] bg-slate-100 rounded border border-slate-200/80 text-slate-700 font-medium"
                                      >
                                        {mau}
                                      </span>
                                    ))}
                                    {extraColorCount > 0 && (
                                      <span className="text-[9.5px] font-semibold text-slate-500">
                                        +{extraColorCount} màu
                                      </span>
                                    )}
                                    <span className="text-[9.5px] text-slate-500 font-medium">
                                      {row.tiLeSize ? `· TL ${row.tiLeSize}` : "· Đủ size"}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="inline-block text-[10px] px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200/80 text-slate-700 font-medium">
                                    {row.fallbackClassification}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td style={{ textAlign: "right" }} className="font-semibold tabular-nums">{row.soLuong.toLocaleString("vi-VN")}</td>
                            <td style={{ textAlign: "right" }} className="font-mono tabular-nums">{formatVND(row.donGia)}</td>
                            <td style={{ textAlign: "right" }} className="font-bold font-mono tabular-nums">{formatVND(row.thanhTien)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* TONG TIEN + THANH TOAN */}
              <div className="iv-section flex gap-4">
                <div className="flex-1">
                  <div className="text-[10px] uppercase font-bold text-slate-600 mb-1.5">Thanh toán ({order.payments.length} lần)</div>
                  {order.payments.length === 0 ? (
                    <div className="text-xs text-slate-400 italic">Chưa thanh toán</div>
                  ) : (
                    <table className="iv-table">
                      <thead>
                        <tr>
                          <th>Phương thức</th>
                          <th>Ngày</th>
                          <th>Chi tiết</th>
                          <th style={{ textAlign: "right" }}>Số tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.payments.map((p) => {
                          const nh = NGAN_HANG_OPTIONS.find((n) => n.code === p.nganHang);
                          return (
                            <tr key={p.id}>
                              <td className="text-[11px]">{PHUONG_THUC_THANH_TOAN_LABELS[p.phuongThuc]}</td>
                              <td className="text-[11px]">{p.ngayThanhToan}</td>
                              <td className="text-[10px]">
                                {p.nganHang && <span>🏦 {nh?.ten || p.nganHang} </span>}
                                {p.maGiaoDich && <code className="ml-1 bg-slate-100 px-1">{p.maGiaoDich}</code>}
                                {p.ghiChu && <div className="italic mt-0.5">{p.ghiChu}</div>}
                              </td>
                              <td style={{ textAlign: "right" }} className="font-bold font-mono">{formatVND(p.soTien)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
                <div style={{ width: 220 }} className="text-sm">
                  <div className="text-[10px] uppercase font-bold text-slate-600 mb-1.5">Tổng cộng</div>
                  <div className="flex justify-between py-1 text-xs">
                    <span>Tổng SP:</span>
                    <span className="font-mono">{formatVND(tongTien)}</span>
                  </div>
                  {order.thueVAT ? (
                    <div className="flex justify-between py-1 text-xs">
                      <span>
                        Thuế VAT ({order.thueVAT}%
                        {(order.vatCongTyChiu || 0) > 0 ? ` · Cty hoàn ${order.vatCongTyChiu}% đơn sau` : ""}):
                      </span>
                      <span className="font-mono">{formatVND(tienVAT)}</span>
                    </div>
                  ) : null}
                  {tienVatCongTy > 0 && (
                    <div className="flex justify-between py-0.5 text-[11px] text-violet-700">
                      <span>Quỹ VAT Cty hỗ trợ ({order.vatCongTyChiu}%):</span>
                      <span className="font-mono">{formatVND(tienVatCongTy)}</span>
                    </div>
                  )}
                  {giamGia > 0 && (
                    <div className="flex justify-between py-1 text-xs text-rose-600">
                      <span>Giảm giá:</span>
                      <span className="font-mono">-{formatVND(giamGia)}</span>
                    </div>
                  )}
                  {vatCreditGiamTru > 0 && (
                    <div className="flex justify-between py-1 text-xs text-emerald-700 font-semibold">
                      <span>
                        Trừ quỹ VAT đơn trước
                        {order.vatCreditQuyDoi?.soLuongAo ? ` (~${order.vatCreditQuyDoi.soLuongAo} áo)` : ""}:
                      </span>
                      <span className="font-mono">-{formatVND(vatCreditGiamTru)}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1 text-xs">
                    <span>Phí VC:</span>
                    <span className="font-mono">{formatVND(phiVC)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-t border-slate-300 font-bold text-base">
                    <span>TỔNG:</span>
                    <span className="font-mono text-cyan-700">{formatVND(tongThanhToan)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-xs text-emerald-600">
                    <span>Đã trả:</span>
                    <span className="font-mono">{formatVND(daThanhToan)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-xs font-bold text-amber-600">
                    <span>Còn lại:</span>
                    <span className="font-mono">{formatVND(conLai)}</span>
                  </div>
                </div>
              </div>

              {/* GHI CHU */}
              {order.ghiChu && (
                <div className="iv-section text-xs">
                  <div className="text-[10px] uppercase font-bold text-slate-600 mb-1">Ghi chú:</div>
                  <div className="italic text-slate-700">{order.ghiChu}</div>
                </div>
              )}

              {/* CHU KY */}
              <div className="iv-section mt-5 grid grid-cols-3 gap-4 text-center text-[11px]">
                <div>
                  <div className="font-bold">Người mua hàng</div>
                  <div className="text-slate-500 italic text-[10px]">(Ký, ghi rõ họ tên)</div>
                  <div className="mt-8 font-semibold">{order.khachHang}</div>
                </div>
                <div>
                  <div className="font-bold">Người giao hàng</div>
                  <div className="text-slate-500 italic text-[10px]">(Ký, ghi rõ họ tên)</div>
                  <div className="mt-8">................................</div>
                </div>
                <div>
                  <div className="font-bold">Đại diện POLOMIMIN</div>
                  <div className="text-slate-500 italic text-[10px]">(Ký, đóng dấu)</div>
                  <div className="mt-8 font-semibold">HỒ MINH SANG</div>
                </div>
              </div>

              {/* FOOTER */}
              <div className="mt-4 pt-2.5 border-t border-slate-200 text-center text-[10px] text-slate-500 italic">
                Cảm ơn quý khách đã mua hàng tại POLOMIMIN · Hotline: 0774480916 · In lúc: {fmtDateTime(new Date())}
              </div>
            </div>
          </div>

          <div className="no-print bg-slate-100 px-5 py-3 text-xs text-slate-600 border-t flex items-center justify-between">
            <div>📄 Hóa đơn A4 · Dùng Print/ESC để in hoặc đóng</div>
            <button onClick={onClose} className="px-3 py-1 rounded bg-slate-200 hover:bg-slate-300 font-semibold">Đóng</button>
          </div>
        </div>
      </div>
    </>
  );
}
