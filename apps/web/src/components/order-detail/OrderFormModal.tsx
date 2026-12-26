"use client";

// ============================================
// OrderFormModal - form tao/sua don hang
// Phase 2: multi-item + 2 loai ban (le/san vs si) + multi-payment + shipping
// 2026-08-06
// ============================================

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  X, Plus, Trash2, Save, ShoppingCart, User, Phone, Calendar,
  Package, Wallet, Truck, CreditCard, AlertCircle, Box, Grid3x3, ImagePlus, MapPin,
  ClipboardList, ShoppingBag, Factory, Check, ArrowRight, Sparkles, CheckCircle2, FileText
} from "lucide-react";
import { toast } from "sonner";
import { useDanhMucSP, type SanPham } from "@/lib/data/danh-muc-sp-store";
import {
  useBangGia,
  enrichSanPhamListWithBangGia,
  resolveUnitPriceByOrderChannel,
} from "@/lib/data/bang-gia-store";
import {
  layTonKhoTheoSanPham,
  layTonKhoTheoSanPhamSync,
  type TonKhoTheoSanPham,
} from "@/lib/data/ton-kho-theo-mau";
import { useKhachHang } from "@/lib/data/khach-hang-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { SearchableCustomerSelect } from "@/components/ui/SearchableCustomerSelect";
import {
  type Order, type OrderItem, type OrderPayment, type OrderShipping,
  type LoaiDonHang, type TepKhachHang, type ThuongHieuOrder, type PhuongThucThanhToan, type PhuongThucVanChuyen, type TrangThaiVanChuyen,
  LOAI_DON_HANG_LABELS, TEP_KHACH_HANG_LABELS, PHUONG_THUC_THANH_TOAN_LABELS, PHUONG_THUC_VAN_CHUYEN_LABELS, TRANG_THAI_VAN_CHUYEN_LABELS,
  KENH_BAN_SAN_OPTIONS, NGAN_HANG_OPTIONS,
} from "./types";
import { BrandLogoBadge, BrandLogoIcon } from "@/components/ui/BrandLogoBadge";
import { useDonHang } from "@/lib/data/don-hang-store";
import {
  createEmptyOrder, createOrderItemFromVariant, createEmptyPayment, generateMaDH,
  calcOrderTotal, calcPaidTotal, calcOrderRemain, calcOrderQty, recalcItem, detectTepKhachHang, detectThuongHieuOrder,
  detectOrderItemBrand, normalizeThuongHieuOrder, splitOrderRevenueByBrand,
  extractOrderSeq, commitOrderSeq,
} from "./helpers";
import { generateVariants, mauToCode, type ProductVariant } from "@/lib/data/product-variants";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import { VatSplitAndCreditBox } from "./VatSplitAndCreditBox";
import {
  calcOrderCompanyVatSupportAmount,
  calcVatCreditShirtEquivalent,
  getCustomerVatCreditSummary,
  getOrderVatCreditDiscount,
  isSameOrderCustomer,
  resolveOrderAverageUnitPrice,
  upsertOrderVatAutoNote,
  type CustomerVatCreditSummary,
} from "./vat-credit-utils";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Order để edit, undefined = tạo mới */
  initial?: Order | null;
  /**
   * true khi `initial` được truyền vào chỉ để seed sẵn items (VD: từ giỏ hàng/mua
   * nhanh 1 SP) chứ không phải sửa 1 đơn đã lưu - giữ tiêu đề "Tạo đơn hàng mới".
   */
  isNewOrder?: boolean;
  /** Callback khi save */
  onSave: (order: Order) => void;
}

export default function OrderFormModal({ open, onClose, initial, isNewOrder, onSave }: Props) {
  const { dsSanPham: rawDsSanPham } = useDanhMucSP();
  const { layGia } = useBangGia();
  const dsSanPham = useMemo(
    () => enrichSanPhamListWithBangGia(rawDsSanPham, layGia),
    [rawDsSanPham, layGia]
  );
  const { list: dsKhachHang } = useKhachHang();
  const { list: dsNhanSu } = useNhanSu();
  const { dsOrder } = useDonHang();
  // Mã đơn đang có - để sinh mã mới chạy tuần tự, không đụng mã cũ
  const dsMaDaCo = useMemo(() => dsOrder.map((o) => o.maDH).filter(Boolean), [dsOrder]);
  const [order, setOrder] = useState<Order>(() => createEmptyOrder(dsMaDaCo));
  const [activeTab, setActiveTab] = useState<"info" | "items" | "payment" | "shipping">("info");
  const [showConfirm, setShowConfirm] = useState(false);

  // Track session init để khi mở modal tạo mới luôn sinh mã tự tăng mới nhất
  const isOpenRef = useRef(false);

  // Init khi mo modal
  useEffect(() => {
    if (!open) {
      isOpenRef.current = false;
      setShowConfirm(false);
      return;
    }

    if (!isOpenRef.current) {
      isOpenRef.current = true;
      const isEdit = Boolean(initial && !isNewOrder);
      const base = isEdit
        ? { ...initial! }
        : initial && isNewOrder
        ? { ...initial, maDH: generateMaDH(dsMaDaCo) }
        : createEmptyOrder(dsMaDaCo);
      setOrder(base);
      setActiveTab("info");
      setShowConfirm(false);
    }
  }, [open, initial, isNewOrder, dsMaDaCo]);

  const tongTien = calcOrderTotal(order.items);
  const tongSL = calcOrderQty(order.items);
  const daThanhToan = calcPaidTotal(order.payments);
  const phiVC = order.shipping?.phiVanChuyen || 0;
  const thueVAT = order.thueVAT || 0;
  const tienVAT = thueVAT > 0 ? Math.round((tongTien * thueVAT) / 100) : 0;
  const giamGia = Math.max(0, Number(order.giamGia) || 0);
  const vatCreditGiamTru = getOrderVatCreditDiscount(order);
  const tongThanhToan = Math.max(0, tongTien + tienVAT + phiVC - giamGia - vatCreditGiamTru);
  const conLai = tongThanhToan - daThanhToan;

  const vatSummary = useMemo(
    () =>
      getCustomerVatCreditSummary(
        dsOrder,
        { khachHang: order.khachHang, sdt: order.sdt },
        initial && !isNewOrder ? order.id : undefined
      ),
    [dsOrder, order.khachHang, order.sdt, order.id, initial, isNewOrder]
  );

  const vatCongTyChiu = Math.max(0, Number(order.vatCongTyChiu) || 0);
  const vatKhachChiu =
    order.vatKhachChiu !== undefined
      ? Math.max(0, Number(order.vatKhachChiu) || 0)
      : Math.max(0, thueVAT - vatCongTyChiu);
  const tienVatCongTy = calcOrderCompanyVatSupportAmount(order);

  // ============================================
  // HANDLERS
  // ============================================

  const updateOrder = (patch: Partial<Order>) => setOrder((o) => ({ ...o, ...patch }));
  const updateShipping = (patch: Partial<OrderShipping>) =>
    setOrder((o) => ({ ...o, shipping: { ...(o.shipping || { phuongThuc: "ghtk", phiVanChuyen: 0, trangThai: "cho-xu-ly" as TrangThaiVanChuyen }), ...patch } as OrderShipping }));

  const updateItem = (id: string, patch: Partial<OrderItem>) => {
    setOrder((o) => ({
      ...o,
      items: o.items.map((it) => (it.id === id ? recalcItem({ ...it, ...patch }) : it)),
    }));
  };

  const removeItem = (id: string) => {
    setOrder((o) => ({ ...o, items: o.items.filter((it) => it.id !== id) }));
  };

  const clearProductItems = (sp: SanPham) => {
    setOrder((o) => ({ ...o, items: o.items.filter((it) => it.spId !== sp.id) }));
  };

  /** Mở picker chọn SP + variant - flow bán lẻ */
  const addItemFromCatalog = (sp: SanPham) => {
    // Bán lẻ: thêm 1 dòng với variant mặc định (màu đầu, size đầu)
    const variants = generateVariants(sp.id, sp.dsMau, sp.bangSize);
    const firstVariant = variants[0];
    if (!firstVariant) {
      // SP chưa có variants - fallback dùng dsMau đầu
      const firstMau = sp.dsMau[0];
      const newItem: OrderItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        spId: sp.id,
        spTen: sp.tenSP,
        mauCode: firstMau ? (firstMau.ten || "").toUpperCase() : undefined,
        mauTen: firstMau?.ten,
        size: sp.bangSize?.sizes[0],
        sku: firstMau?.maSKU,
        soLuong: 1,
        donGia: resolveUnitPriceByOrderChannel(sp, order.loaiDonHang),
        thanhTien: resolveUnitPriceByOrderChannel(sp, order.loaiDonHang),
        thuongHieuSP: normalizeThuongHieuOrder(sp.thuongHieu),
      };
      setOrder((o) => ({ ...o, items: [...o.items, newItem] }));
      return;
    }
    setOrder((o) => ({ ...o, items: [...o.items, createOrderItemFromVariant({
      spId: sp.id,
      spTen: sp.tenSP,
      mauCode: firstVariant.mauCode,
      mauTen: firstVariant.mauTen,
      size: firstVariant.size,
      sku: firstVariant.maSKU,
      donGia: resolveUnitPriceByOrderChannel(sp, o.loaiDonHang),
      thuongHieuSP: normalizeThuongHieuOrder(sp.thuongHieu),
    })] }));
  };

  /** Cập nhật matrix bán sỉ (size × màu) → đồng bộ items[] */
  const updateSiMatrixCell = (sp: SanPham, rawMauCode: string, size: string, soLuong: number) => {
    const targetMauCode = mauToCode(rawMauCode);
    const targetSize = (size || "").trim().toUpperCase();
    const variantId = `${sp.id}-${targetMauCode}-${targetSize}`;

    setOrder((o) => {
      const variants = generateVariants(sp.id, sp.dsMau, sp.bangSize);
      const sp2 = variants.find(
        (v) => (v.mauCode === targetMauCode || mauToCode(v.mauTen) === targetMauCode) &&
               v.size.trim().toUpperCase() === targetSize
      );

      // Match item thuộc về đúng sản phẩm + màu + size này
      const isMatch = (it: OrderItem) => {
        if (it.spId !== sp.id) return false;
        const itSize = (it.size || "").trim().toUpperCase();
        if (itSize !== targetSize) return false;
        const itMau = mauToCode(it.mauCode || it.mauTen || "");
        return itMau === targetMauCode || it.sku === variantId || (sp2 && it.sku === sp2.maSKU);
      };

      if (soLuong <= 0) {
        // Xoá tất cả item trùng cell này
        return { ...o, items: o.items.filter((it) => !isMatch(it)) };
      }

      const existingIndex = o.items.findIndex(isMatch);
      if (existingIndex >= 0) {
        // Cập nhật số lượng của item đầu tiên, dọn sạch các item trùng lặp khác nếu có
        const updatedItems = o.items.filter((it, idx) => idx === existingIndex || !isMatch(it));
        updatedItems[existingIndex] = recalcItem({
          ...updatedItems[existingIndex],
          sku: variantId,
          mauCode: targetMauCode,
          mauTen: sp2?.mauTen || updatedItems[existingIndex].mauTen || rawMauCode,
          size: targetSize,
          soLuong,
        });
        return { ...o, items: updatedItems };
      }

      // Thêm mới
      const donGia = resolveUnitPriceByOrderChannel(sp, o.loaiDonHang);
      const newItem = createOrderItemFromVariant({
        spId: sp.id,
        spTen: sp.tenSP,
        mauCode: targetMauCode,
        mauTen: sp2?.mauTen || rawMauCode,
        size: targetSize,
        sku: variantId,
        donGia,
        thuongHieuSP: normalizeThuongHieuOrder(sp.thuongHieu),
      });
      newItem.soLuong = soLuong;
      newItem.thanhTien = soLuong * donGia;
      return { ...o, items: [...o.items, newItem] };
    });
  };

  /** Cập nhật trọn bộ các size của 1 màu theo số Ri (atomic single state update) */
  const setSiGroupRi = (
    sp: SanPham,
    rawMauCode: string,
    riCount: number,
    sizeConfigs: { size: string; ratio: number }[],
    donGiaOverride?: number
  ) => {
    const safeRi = Math.max(0, Math.floor(riCount));
    const targetMauCode = mauToCode(rawMauCode);
    const effectiveConfigs =
      sizeConfigs.length > 0
        ? sizeConfigs
        : [
            { size: "S", ratio: 1 },
            { size: "M", ratio: 2 },
            { size: "L", ratio: 2 },
            { size: "XL", ratio: 2 },
            { size: "XXL", ratio: 1 },
          ];

    setOrder((o) => {
      const variants = generateVariants(sp.id, sp.dsMau, sp.bangSize);
      const isColorMatch = (it: OrderItem) => {
        if (it.spId !== sp.id) return false;
        const itMau = mauToCode(it.mauCode || it.mauTen || "");
        return itMau === targetMauCode;
      };

      const existingColorItems = o.items.filter(isColorMatch);
      const existingPrice =
        donGiaOverride ??
        existingColorItems.find((it) => (it.donGia || 0) > 0)?.donGia ??
        resolveUnitPriceByOrderChannel(sp, o.loaiDonHang);

      // Giữ nguyên các item không thuộc (sp, mau) này
      const remaining = o.items.filter((it) => !isColorMatch(it));
      if (safeRi <= 0) {
        return { ...o, items: remaining };
      }

      const newItemsForColor: OrderItem[] = effectiveConfigs
        .map((sc) => {
          const targetSize = sc.size.trim().toUpperCase();
          const qty = safeRi * Math.max(1, sc.ratio || 1);
          const existing = existingColorItems.find(
            (it) => (it.size || "").trim().toUpperCase() === targetSize
          );
          if (existing) {
            return recalcItem({
              ...existing,
              soLuong: qty,
              donGia: existingPrice,
            });
          }
          const sp2 = variants.find(
            (v) =>
              (v.mauCode === targetMauCode || mauToCode(v.mauTen) === targetMauCode) &&
              v.size.trim().toUpperCase() === targetSize
          );
          const variantId = `${sp.id}-${targetMauCode}-${targetSize}`;
          const created = createOrderItemFromVariant({
            spId: sp.id,
            spTen: sp.tenSP,
            mauCode: targetMauCode,
            mauTen: sp2?.mauTen || rawMauCode,
            size: targetSize,
            sku: variantId,
            donGia: existingPrice,
            thuongHieuSP: normalizeThuongHieuOrder(sp.thuongHieu),
          });
          created.soLuong = qty;
          created.thanhTien = qty * existingPrice;
          return created;
        });

      return { ...o, items: [...remaining, ...newItemsForColor] };
    });
  };

  /** Chọn nhanh đủ tất cả màu của 1 SP theo số Ri mặc định (1 ri/màu) */
  const addProductAllColorsByRi = (sp: SanPham, riPerColor = 1) => {
    const tiLeParts = (sp.tiLeSize || "")
      .split(":")
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0);

    const sizeConfigs: { size: string; ratio: number }[] =
      sp.bangSize?.sizes && sp.bangSize.sizes.length > 0
        ? sp.bangSize.sizes.map((sz, idx) => ({
            size: sz,
            ratio:
              sp.bangSize?.ratios?.[idx] && sp.bangSize.ratios[idx] > 0
                ? sp.bangSize.ratios[idx]
                : tiLeParts[idx] && tiLeParts[idx] > 0
                  ? tiLeParts[idx]
                  : 1,
          }))
        : [
            { size: "S", ratio: 1 },
            { size: "M", ratio: 2 },
            { size: "L", ratio: 2 },
            { size: "XL", ratio: 2 },
            { size: "XXL", ratio: 1 },
          ];

    const colors =
      sp.dsMau && sp.dsMau.length > 0
        ? sp.dsMau
        : [{ ten: "Mặc định", hex: "#1e293b", img: "" }];

    colors.forEach((m) => {
      const mCode = mauToCode(m.ten);
      setSiGroupRi(sp, m.ten || mCode, riPerColor, sizeConfigs);
    });
  };

  // ============================================
  // PAYMENT HANDLERS
  // ============================================

  const addPayment = (phuongThuc: PhuongThucThanhToan = "tien-mat") => {
    const defaultWallet = order.thuongHieu || detectThuongHieuOrder(order, dsKhachHang, dsSanPham);
    setOrder((o) => ({
      ...o,
      payments: [...o.payments, { ...createEmptyPayment(phuongThuc), viNhanTien: defaultWallet }],
    }));
  };

  const updatePayment = (id: string, patch: Partial<OrderPayment>) => {
    setOrder((o) => ({
      ...o,
      payments: o.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removePayment = (id: string) => {
    setOrder((o) => ({ ...o, payments: o.payments.filter((p) => p.id !== id) }));
  };

  // ============================================
  // VALIDATE + SAVE
  // ============================================

  const handleSave = () => {
    if (!order.khachHang.trim()) {
      toast.error("Vui lòng nhập tên khách hàng");
      setActiveTab("info");
      return;
    }
    if (order.items.length === 0) {
      toast.error("Vui lòng thêm ít nhất 1 sản phẩm");
      setActiveTab("items");
      return;
    }
    // Show confirm dialog instead of saving immediately
    setShowConfirm(true);
  };

  const confirmSave = () => {
    // Đảm bảo nếu tạo mới và mã đơn bị trùng hoặc trống thì tự sinh mã mới tăng dần
    let maDH = order.maDH;
    if (!initial || isNewOrder) {
      if (!maDH || dsMaDaCo.includes(maDH)) {
        maDH = generateMaDH(dsMaDaCo);
      }
    }

    const seq = extractOrderSeq(maDH);
    if (seq > 0) {
      commitOrderSeq(seq);
    }

    const cleanVatCongTy = Math.max(0, Number(order.vatCongTyChiu) || 0);
    const cleanVatKhach =
      order.vatKhachChiu !== undefined
        ? Math.max(0, Number(order.vatKhachChiu) || 0)
        : Math.max(0, thueVAT - cleanVatCongTy);
    const cleanTienVatCongTy = calcOrderCompanyVatSupportAmount(order);
    const finalGhiChu = upsertOrderVatAutoNote(order.ghiChu, {
      ...order,
      thueVAT,
      vatKhachChiu: cleanVatKhach,
      vatCongTyChiu: cleanVatCongTy,
      tienVatCongTyChiu: cleanTienVatCongTy,
    });

    const finalOrder: Order = {
      ...order,
      maDH,
      tepKhachHang: order.tepKhachHang || detectTepKhachHang(order, dsKhachHang),
      thuongHieu: order.thuongHieu || detectThuongHieuOrder(order, dsKhachHang, dsSanPham),
      thanhTien: tongTien,
      tongTien: tongThanhToan,
      thueVAT,
      vatKhachChiu: cleanVatCongTy > 0 ? cleanVatKhach : order.vatKhachChiu,
      vatCongTyChiu: cleanVatCongTy > 0 ? cleanVatCongTy : 0,
      tienVatCongTyChiu: cleanVatCongTy > 0 ? cleanTienVatCongTy : 0,
      vatCreditGiamTru: vatCreditGiamTru > 0 ? vatCreditGiamTru : 0,
      vatCreditQuyDoi: vatCreditGiamTru > 0 ? order.vatCreditQuyDoi : undefined,
      ghiChu: finalGhiChu,
      soLuong: tongSL,
      trangThaiThanhToan: conLai <= 0 ? "thanh-toan-du" : daThanhToan > 0 ? "thanh-toan-mot-phan" : "chua-thanh-toan",
      tienCoc: daThanhToan, // backward compat
      tienCuoiKy: Math.max(0, conLai),
    };
    onSave(finalOrder);
    setShowConfirm(false);
    onClose();
  };

  if (!open) return null;

  const activeBrand = order.thuongHieu || detectThuongHieuOrder(order, dsKhachHang, dsSanPham);
  const brandSplit = splitOrderRevenueByBrand(order, dsKhachHang, dsSanPham);
  const activeTep = order.tepKhachHang || detectTepKhachHang(order, dsKhachHang);
  const paidPercent = tongThanhToan > 0 ? Math.min(100, Math.round((daThanhToan / tongThanhToan) * 100)) : 0;

  const modalContent = (
    <div className="fixed inset-0 z-[100] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 font-sans tabular-nums">
      <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200/80 dark:border-slate-700">

        {/* CONFIRM OVERLAY */}
        {showConfirm && (
          <div className="absolute inset-0 z-[120] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-slide-up border border-slate-200 dark:border-slate-700">
              <div className="bg-gradient-to-r from-teal-700 to-cyan-600 px-5 py-4">
                <h3 className="text-lg font-bold text-white text-center">Xác nhận Lưu Đơn Hàng</h3>
              </div>
              <div className="p-6 space-y-3.5 text-sm">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Mã đơn / Khách hàng</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-right">
                    {order.maDH} · {order.khachHang}
                  </span>
                </div>
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Số lượng SP</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100">{tongSL.toLocaleString("vi-VN")} (Cái/Bộ)</span>
                </div>
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Tiền hàng{thueVAT > 0 ? ` + VAT (${thueVAT}%)` : ""}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{formatVND(tongTien + tienVAT)}</span>
                </div>
                {vatCongTyChiu > 0 && (
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5 text-xs">
                    <span className="font-semibold text-violet-600 dark:text-violet-300">
                      VAT Cty hỗ trợ ({vatCongTyChiu}% → trừ đơn sau)
                    </span>
                    <span className="font-bold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                      {formatVND(tienVatCongTy)}
                    </span>
                  </div>
                )}
                {vatCreditGiamTru > 0 && (
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5 text-xs">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                      Trừ quỹ VAT đơn trước
                      {order.vatCreditQuyDoi?.soLuongAo ? ` (~${order.vatCreditQuyDoi.soLuongAo} áo)` : ""}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      -{formatVND(vatCreditGiamTru)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Phí vận chuyển</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{formatVND(phiVC)}</span>
                </div>
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Đã thanh toán</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{formatVND(daThanhToan)}</span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-base font-bold text-slate-700 dark:text-slate-200">CÔNG NỢ CÒN THU</span>
                  <span className="text-xl font-black text-rose-600 dark:text-rose-400 whitespace-nowrap">{formatVND(conLai)}</span>
                </div>
              </div>
              <div className="p-4 bg-slate-50 dark:bg-slate-800 flex items-center gap-3">
                <button onClick={() => setShowConfirm(false)} className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition">
                  Quay lại sửa
                </button>
                <button onClick={confirmSave} className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold hover:from-teal-700 hover:to-cyan-700 shadow-md shadow-teal-500/30 transition">
                  LƯU ĐƠN HÀNG
                </button>
              </div>
            </div>
          </div>
        )}

        {/* HEADER */}
        <div className="shrink-0 bg-gradient-to-r from-teal-700 via-teal-600 to-cyan-600 text-white px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShoppingCart className="w-5 h-5 shrink-0" />
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
                {initial && !isNewOrder ? `Sửa đơn hàng: ${initial.maDH}` : `Tạo đơn hàng mới · ${order.maDH}`}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[11px] font-bold whitespace-nowrap">
                {brandSplit.isMixedBrand ? "Polo + Man PJ" : activeBrand === "ManPJ" ? "Man PJ" : "Polomimin"}
              </span>
            </div>
            <p className="text-xs text-cyan-50/90 mt-0.5">
              {tongSL.toLocaleString("vi-VN")} sản phẩm · Tổng đơn {formatVND(tongThanhToan)} · Đã thu {formatVND(daThanhToan)} · Còn nợ {formatVND(Math.max(0, conLai))}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/20 transition shrink-0" aria-label="Đóng modal">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* TABS */}
        <div className="shrink-0 grid grid-cols-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70">
          {([
            { id: "info", step: "1", label: "Thông tin KH", icon: User },
            { id: "items", step: "2", label: `Sản phẩm (${order.items.length})`, icon: Package },
            { id: "payment", step: "3", label: `Thanh toán (${order.payments.length})`, icon: Wallet },
            { id: "shipping", step: "4", label: "Vận chuyển", icon: Truck },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 sm:px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition border-b-2 whitespace-nowrap ${
                  active
                    ? "border-teal-600 text-teal-700 dark:text-teal-300 bg-white dark:bg-slate-900"
                    : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/50"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-extrabold hidden sm:inline-flex items-center justify-center ${
                    active ? "bg-teal-600 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {tab.step}
                </span>
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 2-COLUMN WORKSPACE BODY + LIVE SUMMARY SIDEBAR */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50 dark:bg-slate-950/40">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-6 items-start">
            {/* LEFT MAIN TAB CONTENT (8 cols) */}
            <div className="lg:col-span-8 min-w-0">
              {activeTab === "info" && (
                <InfoTab
                  order={order}
                  onChange={updateOrder}
                  dsKhachHang={dsKhachHang}
                  dsSanPham={dsSanPham}
                  dsNhanSu={dsNhanSu}
                  vatSummary={vatSummary}
                  onJumpToItems={() => setActiveTab("items")}
                />
              )}

              {activeTab === "items" && (
                <ItemsTab
                  order={order}
                  dsSanPham={dsSanPham}
                  vatSummary={vatSummary}
                  onUpdateItem={updateItem}
                  onRemoveItem={removeItem}
                  onAddFromCatalog={addItemFromCatalog}
                  onUpdateSiCell={updateSiMatrixCell}
                  onSetGroupRi={setSiGroupRi}
                  onAddAllColorsRi={addProductAllColorsByRi}
                  onClearProduct={clearProductItems}
                  onAddCustomItem={() => {
                    const newItem: OrderItem = {
                      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      spId: "CUSTOM",
                      spTen: "",
                      sku: "",
                      soLuong: 1,
                      donGia: 0,
                      thanhTien: 0,
                      thuongHieuSP: order.thuongHieu || detectThuongHieuOrder(order, dsKhachHang, dsSanPham),
                    };
                    setOrder((o) => ({ ...o, items: [...o.items, newItem] }));
                  }}
                  onChange={updateOrder}
                />
              )}

              {activeTab === "payment" && (
                <PaymentTab
                  order={order}
                  tongThanhToan={tongThanhToan}
                  daThanhToan={daThanhToan}
                  conLai={conLai}
                  onAddPayment={addPayment}
                  onUpdatePayment={updatePayment}
                  onRemovePayment={removePayment}
                />
              )}

              {activeTab === "shipping" && (
                <ShippingTab
                  shipping={order.shipping || { phuongThuc: "ghtk", phiVanChuyen: 0, trangThai: "cho-xu-ly" as TrangThaiVanChuyen } as OrderShipping}
                  customerAddress={order.diaChi}
                  tongTien={tongTien}
                  onChange={updateShipping}
                />
              )}
            </div>

            {/* RIGHT LIVE ORDER SUMMARY SIDEBAR (4 cols) */}
            <aside className="lg:col-span-4 lg:sticky lg:top-0 space-y-3.5">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 p-4 shadow-xs space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-teal-600" />
                    Tổng quan đơn hàng
                  </span>
                  <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 rounded-md border border-teal-200 dark:border-teal-800 whitespace-nowrap">
                    {order.maDH}
                  </span>
                </div>

                {/* Customer & Meta preview */}
                <div className="space-y-1.5 text-xs bg-slate-50/80 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Khách hàng</span>
                    <span className="font-bold text-slate-900 dark:text-white truncate max-w-[180px]" title={order.khachHang}>
                      {order.khachHang || "Chưa chọn khách"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Thương hiệu / Kênh</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {brandSplit.isMixedBrand ? "Polo + Man PJ" : activeBrand === "ManPJ" ? "Man PJ" : "Polomimin"} · {LOAI_DON_HANG_LABELS[order.loaiDonHang || "ban-le"]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Tệp khách</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{TEP_KHACH_HANG_LABELS[activeTep]}</span>
                  </div>
                  {order.nguoiBan && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Sale phụ trách</span>
                      <span className="font-semibold text-violet-700 dark:text-violet-300">{order.nguoiBan}</span>
                    </div>
                  )}
                </div>

                {brandSplit.isMixedBrand && (
                  <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 text-[11px] space-y-1">
                    <div className="font-bold text-amber-800 dark:text-amber-300">Tách doanh thu 2 thương hiệu:</div>
                    <div className="flex justify-between">
                      <span className="text-emerald-700 font-semibold">Polomimin ({brandSplit.polomiminQty} SP)</span>
                      <b className="text-emerald-700 whitespace-nowrap">{formatVND(brandSplit.polomiminRevenue)}</b>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-indigo-700 font-semibold">Man PJ ({brandSplit.manpjQty} SP)</span>
                      <b className="text-indigo-700 whitespace-nowrap">{formatVND(brandSplit.manpjRevenue)}</b>
                    </div>
                  </div>
                )}

                {/* Financial breakdown */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Tiền hàng ({tongSL.toLocaleString("vi-VN")} SP)</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{formatVND(tongTien)}</span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">VAT (%)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={order.thueVAT || ""}
                          placeholder="0"
                          onChange={(e) => {
                            const nextTotal = Math.max(0, +e.target.value || 0);
                            const nextCty = vatCongTyChiu > 0 ? Math.min(vatCongTyChiu, nextTotal) : 0;
                            const nextKhach = Math.round((nextTotal - nextCty) * 100) / 100;
                            updateOrder({
                              thueVAT: nextTotal,
                              vatKhachChiu: nextKhach,
                              vatCongTyChiu: nextCty,
                              tienVatCongTyChiu: nextCty > 0 ? Math.round((tongTien * nextCty) / 100) : 0,
                            });
                          }}
                          className="w-14 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-center outline-none focus:border-teal-500"
                        />
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{formatVND(tienVAT)}</span>
                    </div>
                    {vatCongTyChiu > 0 && (
                      <div className="text-[10px] font-semibold text-violet-600 dark:text-violet-300 flex items-center justify-between gap-1">
                        <span>Khách {vatKhachChiu}% · Cty {vatCongTyChiu}% (trừ đơn sau)</span>
                        <span>{formatVND(tienVatCongTy)}</span>
                      </div>
                    )}
                  </div>
                  {(vatSummary.availableBalance > 0 || vatCreditGiamTru > 0) && (
                    <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>Trừ VAT đơn trước</span>
                        {vatCreditGiamTru > 0 ? (
                          <button
                            type="button"
                            onClick={() => updateOrder({ vatCreditGiamTru: 0, vatCreditQuyDoi: undefined })}
                            className="text-[10px] underline text-rose-500 hover:text-rose-600"
                          >
                            Bỏ
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const maxApply = Math.min(vatSummary.availableBalance, tongTien + tienVAT + phiVC - giamGia);
                              const avg = resolveOrderAverageUnitPrice(order);
                              const eq = calcVatCreditShirtEquivalent(maxApply, avg);
                              updateOrder({
                                vatCreditGiamTru: maxApply,
                                vatCreditQuyDoi: {
                                  soLuongAo: eq.exactShirts,
                                  donGiaQuyDoi: avg,
                                  nguonMaDH: vatSummary.sourceOrders.map((s) => s.maDH),
                                },
                              });
                            }}
                            className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-200 text-[10px] font-bold hover:bg-emerald-200 transition"
                          >
                            Trừ {formatVND(Math.min(vatSummary.availableBalance, tongTien + tienVAT + phiVC - giamGia))}
                          </button>
                        )}
                      </div>
                      <span className="font-bold whitespace-nowrap">
                        {vatCreditGiamTru > 0 ? `-${formatVND(vatCreditGiamTru)}` : formatVND(0)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Phí vận chuyển</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">{formatVND(phiVC)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">Tổng thanh toán</span>
                    <span className="text-lg font-black text-teal-700 dark:text-teal-300 whitespace-nowrap">{formatVND(tongThanhToan)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Đã thu ({order.payments.length} lần)</span>
                    <span className="font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">{formatVND(daThanhToan)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Còn nợ</span>
                    {conLai > 0 ? (
                      <span className="font-extrabold text-amber-600 dark:text-amber-400 whitespace-nowrap">{formatVND(conLai)}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Đủ 100%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div className={`h-full rounded-full ${paidPercent >= 100 ? "bg-emerald-500" : "bg-sky-500"}`} style={{ width: `${paidPercent}%` }} />
                    </div>
                    <span className="text-[10px] font-bold text-slate-500">{paidPercent}%</span>
                  </div>
                </div>

                {/* Quick step navigation */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5">
                  {activeTab !== "items" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("items")}
                      className="px-2.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-xs font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Package className="w-3.5 h-3.5" /> Chọn SP <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  {activeTab !== "payment" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("payment")}
                      className="px-2.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Wallet className="w-3.5 h-3.5" /> Thanh toán <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  {activeTab !== "shipping" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("shipping")}
                      className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Truck className="w-3.5 h-3.5" /> Vận chuyển <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  {activeTab !== "info" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("info")}
                      className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition"
                    >
                      <User className="w-3.5 h-3.5" /> Thông tin KH
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>

        {/* FOOTER */}
        <div className="shrink-0 border-t border-slate-200 dark:border-slate-700 px-5 sm:px-6 py-3.5 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {tongSL.toLocaleString("vi-VN")} SP · Tiền hàng <b className="text-slate-700 dark:text-slate-200">{formatVND(tongTien)}</b> + VC <b className="text-slate-700 dark:text-slate-200">{formatVND(phiVC)}</b> ={" "}
            <span className="font-extrabold text-teal-700 dark:text-teal-300 text-base whitespace-nowrap">
              {formatVND(tongThanhToan)}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm transition"
            >
              Huỷ
            </button>
            <button
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 text-white font-bold text-sm flex items-center gap-2 shadow-lg shadow-teal-500/25 transition"
            >
              <Save className="w-4 h-4" />
              Lưu đơn hàng
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

// ============================================
// TAB 1: THONG TIN KHACH HANG + LOAI DON
// ============================================

function InfoTab({
  order,
  onChange,
  dsKhachHang,
  dsSanPham,
  dsNhanSu,
  vatSummary,
  onJumpToItems,
}: {
  order: Order;
  onChange: (p: Partial<Order>) => void;
  dsKhachHang: any[];
  dsSanPham: SanPham[];
  dsNhanSu: any[];
  vatSummary: CustomerVatCreditSummary;
  onJumpToItems: () => void;
}) {
  const orderTypes: LoaiDonHang[] = ["ban-le", "ban-si", "ban-lo", "tiktok", "shopee", "dat-may"];
  const currentBrand = order.thuongHieu || detectThuongHieuOrder(order, dsKhachHang, dsSanPham);
  const currentTep = order.tepKhachHang || detectTepKhachHang(order, dsKhachHang);

  return (
    <div className="space-y-4">
      {/* Card 1: Mã đơn & Thời gian */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
              <FileText className="w-3.5 h-3.5" />
            </span>
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Mã đơn &amp; Thời gian thực hiện
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
            <Sparkles className="w-3 h-3" />
            Tự động tăng (Đơn #{extractOrderSeq(order.maDH) || 1})
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-500 dark:text-slate-400">
              Mã đơn hàng
            </label>
            <div className="h-10 px-3 rounded-xl border border-cyan-200 dark:border-cyan-800 bg-cyan-50/70 dark:bg-cyan-950/40 flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-sm text-cyan-700 dark:text-cyan-300 whitespace-nowrap">
                {order.maDH || "Đang tạo mã..."}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-600 dark:text-slate-300">
              <Calendar className="inline w-3.5 h-3.5 mr-1 text-slate-400" />
              Ngày đặt hàng
            </label>
            <input
              type="date"
              value={order.ngayDat || new Date().toISOString().slice(0, 10)}
              onChange={(e) => onChange({ ngayDat: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-600 dark:text-slate-300">
              <Calendar className="inline w-3.5 h-3.5 mr-1 text-slate-400" />
              Ngày giao dự kiến
            </label>
            <input
              type="date"
              value={order.ngayGiao || ""}
              onChange={(e) => onChange({ ngayGiao: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
            />
          </div>
        </div>
      </section>

      {/* Card 2: Thương hiệu, Tệp KH & Loại đơn */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
        {/* Thương hiệu tính doanh thu */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Thương hiệu tính doanh thu <span className="text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Tách riêng doanh số Tự SX và ERP Man PJ
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              {
                id: "Polomimin" as ThuongHieuOrder,
                title: "Polomimin (Tự SX & Bán)",
                desc: "Đơn tự sản xuất từ gốc đến bán ra",
                activeClass: "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-500/30",
                checkBg: "bg-emerald-500 text-white",
              },
              {
                id: "ManPJ" as ThuongHieuOrder,
                title: "Man PJ (Vận hành ERP)",
                desc: "Đơn làm dịch vụ ERP / tách riêng khỏi doanh thu nhà",
                activeClass: "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-200 ring-1 ring-indigo-500/30",
                checkBg: "bg-indigo-500 text-white",
              },
            ]).map((b) => {
              const active = currentBrand === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onChange({ thuongHieu: b.id })}
                  className={`relative p-3.5 rounded-xl border-2 text-left transition flex items-start gap-3 ${
                    active
                      ? b.activeClass
                      : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                  }`}
                >
                  <BrandLogoIcon thuongHieu={b.id} size="md" className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1 pr-5">
                    <div className="font-bold text-xs sm:text-sm">{b.title}</div>
                    <div className="text-[11px] opacity-80 mt-0.5 leading-snug">{b.desc}</div>
                  </div>
                  {active && (
                    <span className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center ${b.checkBg}`}>
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Phân loại tệp khách hàng */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Phân loại tệp khách hàng <span className="text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-400">Dùng lọc nhanh 3 tệp ở danh sách đơn hàng</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {([
              {
                id: "don-hang-dat" as const,
                label: "Đơn hàng đặt",
                sub: "Khách đặt may, cty, hợp đồng",
                Icon: ClipboardList,
                activeClass: "border-purple-500 bg-purple-50/70 dark:bg-purple-950/35 text-purple-800 dark:text-purple-200 ring-1 ring-purple-500/30",
                iconClass: "text-purple-600 dark:text-purple-400 bg-purple-100 dark:bg-purple-900/50",
              },
              {
                id: "don-ban-khach" as const,
                label: "Đơn bán khách",
                sub: "Bán sỉ, bán lẻ, sàn TMĐT",
                Icon: ShoppingBag,
                activeClass: "border-sky-500 bg-sky-50/70 dark:bg-sky-950/35 text-sky-800 dark:text-sky-200 ring-1 ring-sky-500/30",
                iconClass: "text-sky-600 dark:text-sky-400 bg-sky-100 dark:bg-sky-900/50",
              },
              {
                id: "don-san-xuat" as const,
                label: "Đơn SX cho khách",
                sub: "Xưởng may, gia công theo đơn",
                Icon: Factory,
                activeClass: "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/30",
                iconClass: "text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50",
              },
            ]).map((t) => {
              const active = currentTep === t.id;
              const Icon = t.Icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChange({ tepKhachHang: t.id })}
                  className={`p-3 rounded-xl border-2 text-left transition flex items-start gap-2.5 ${
                    active
                      ? t.activeClass
                      : "border-slate-200 dark:border-slate-700 hover:border-slate-300 text-slate-600 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-800/40"
                  }`}
                >
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${active ? t.iconClass : "bg-slate-200/70 dark:bg-slate-700 text-slate-500"}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-xs leading-tight">{t.label}</div>
                    <div className="text-[11px] opacity-75 mt-0.5 leading-snug">{t.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Loại đơn hàng */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="block text-sm font-bold mb-2 text-slate-800 dark:text-slate-100">
            Loại đơn hàng <span className="text-rose-500">*</span>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {orderTypes.map((k) => {
              const active = order.loaiDonHang === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    const patch: Partial<Order> = {
                      loaiDonHang: k,
                      kenhBan: k === "tiktok" ? "TikTok Shop" : k === "shopee" ? "Shopee" : undefined,
                    };
                    if (!order.tepKhachHang) {
                      if (k === "dat-may") patch.tepKhachHang = "don-hang-dat";
                      else patch.tepKhachHang = "don-ban-khach";
                    }
                    onChange(patch);
                  }}
                  className={`px-2.5 py-2.5 rounded-xl border-2 font-semibold text-xs text-center transition leading-tight flex items-center justify-center min-h-[42px] ${
                    active
                      ? "border-cyan-500 bg-cyan-50 dark:bg-cyan-900/30 text-cyan-800 dark:text-cyan-200 shadow-sm"
                      : "border-slate-200 dark:border-slate-700 hover:border-cyan-300 text-slate-600 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-800/40"
                  }`}
                >
                  {LOAI_DON_HANG_LABELS[k]}
                </button>
              );
            })}
          </div>
          {(order.loaiDonHang === "tiktok" || order.loaiDonHang === "shopee" || order.loaiDonHang === "ban-san") && (
            <div className="mt-3 max-w-xs">
              <label className="block text-xs font-semibold mb-1.5 text-slate-600 dark:text-slate-300">
                Kênh bán sàn
              </label>
              <select
                value={order.kenhBan || (order.loaiDonHang === "tiktok" ? "TikTok Shop" : order.loaiDonHang === "shopee" ? "Shopee" : "")}
                onChange={(e) => onChange({ kenhBan: e.target.value || undefined })}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">-- Chọn kênh --</option>
                {KENH_BAN_SAN_OPTIONS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {/* Card 3: Thông tin Khách hàng & Liên hệ */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <span className="w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <User className="w-3.5 h-3.5" />
          </span>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Thông tin khách hàng &amp; Liên hệ
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          <div className="sm:col-span-7">
            <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-200">
              Khách hàng <span className="text-rose-500">*</span>
            </label>
            <SearchableCustomerSelect
              value={order.khachHang || ""}
              valueType="ten"
              onChange={(val, kh) => {
                const prevDiaChi = order.diaChi || "";
                const prevShipAddr = order.shipping?.diaChiGiao || "";
                const nextDiaChi = kh ? (kh.diaChi || "") : (val ? prevDiaChi : "");
                const nextSdt = kh ? (kh.sdt || "") : (val ? order.sdt : "");
                const patch: Partial<Order> = {
                  khachHang: val,
                  sdt: nextSdt,
                  diaChi: nextDiaChi,
                };
                if (!val) {
                  if (prevShipAddr && prevShipAddr === prevDiaChi) {
                    patch.shipping = {
                      ...(order.shipping || { phuongThuc: "tu-giao", phiVanChuyen: 0, trangThai: "cho-xu-ly" }),
                      diaChiGiao: "",
                    };
                  }
                } else if (kh && (!prevShipAddr || prevShipAddr === prevDiaChi)) {
                  patch.shipping = {
                    ...(order.shipping || { phuongThuc: "tu-giao", phiVanChuyen: 0, trangThai: "cho-xu-ly" }),
                    diaChiGiao: nextDiaChi,
                  };
                }
                if (!order.tepKhachHang && kh) {
                  const loai = (kh.loai || "").toLowerCase();
                  if (loai.includes("xưởng")) patch.tepKhachHang = "don-san-xuat";
                  else if (loai.includes("công ty")) patch.tepKhachHang = "don-hang-dat";
                }
                if (!isSameOrderCustomer({ khachHang: order.khachHang, sdt: order.sdt }, { khachHang: val, sdt: nextSdt })) {
                  patch.vatCreditGiamTru = 0;
                  patch.vatCreditQuyDoi = undefined;
                }
                onChange(patch);
              }}
              customers={dsKhachHang}
              placeholder="-- Tìm tên khách hàng, số điện thoại hoặc mã KH --"
              allowCustom={true}
            />
          </div>

          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-200">
              <Phone className="inline w-3.5 h-3.5 mr-1 text-slate-400" />
              Số điện thoại
            </label>
            <input
              type="tel"
              value={order.sdt}
              onChange={(e) => onChange({ sdt: e.target.value })}
              placeholder="VD: 0901234567"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
            />
          </div>

          <div className="sm:col-span-12">
            <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-200">
              <MapPin className="inline w-3.5 h-3.5 mr-1 text-slate-400" />
              Địa chỉ khách hàng
            </label>
            <input
              type="text"
              value={order.diaChi || ""}
              onChange={(e) => onChange({ diaChi: e.target.value })}
              placeholder="VD: 123 Nguyễn Trãi, Q1, TP.HCM"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
            />
          </div>

          {vatSummary.availableBalance > 0 && (
            <div className="sm:col-span-12 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/75 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-emerald-900 dark:text-emerald-200">
                <b>Quỹ VAT công ty cần trừ cho khách:</b>{" "}
                <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatVND(vatSummary.availableBalance)}
                </span>{" "}
                <span className="text-emerald-800/85 dark:text-emerald-300/80">
                  (từ {vatSummary.sourceOrders.map((s) => `${s.maDH} · ${s.vatCongTyChiu}%`).join(", ")})
                </span>
              </div>
              <button
                type="button"
                onClick={onJumpToItems}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition cursor-pointer"
              >
                Quy đổi &amp; trừ ở bước Sản phẩm →
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Card 4: Nhân sự bán hàng & Ghi chú */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Nhân sự bán hàng &amp; Bán chéo thương hiệu
          </h3>
          <span className="text-[11px] text-slate-500">Tách hoa hồng / thu hộ khi sale bán chéo</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Sale phụ trách đơn
            </label>
            <select
              value={order.nguoiBan || ""}
              onChange={(e) => {
                const name = e.target.value;
                const matched = dsNhanSu.find((nv) => (nv.hoTen || nv.ten) === name);
                onChange({
                  nguoiBan: name || undefined,
                  nguoiBanMa: matched?.maNV || matched?.ma || undefined,
                });
              }}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
            >
              <option value="">-- Chọn nhân sự / Mặc định --</option>
              {dsNhanSu.map((nv) => {
                const label = nv.hoTen || nv.ten || nv.maNV;
                return (
                  <option key={nv.maNV || nv.id || label} value={label}>
                    {label} {nv.boPhan ? `(${nv.boPhan})` : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Nhân sự thuộc team
            </label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: "Polomimin" as const, label: "Polomimin" },
                { id: "ManPJ" as const, label: "Man PJ" },
              ]).map((t) => {
                const teamActive = (order.thuongHieuNhanSu || currentBrand) === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange({ thuongHieuNhanSu: t.id })}
                    className={`h-10 px-2 rounded-xl border text-xs font-bold transition ${
                      teamActive
                        ? t.id === "Polomimin"
                          ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                          : "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              % Hoa hồng bán chéo (nếu có)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={order.tyLeHoaHongBanCheo ?? ""}
              onChange={(e) =>
                onChange({
                  tyLeHoaHongBanCheo: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0),
                })
              }
              placeholder="VD: 5 (%)"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold tabular-nums"
            />
          </div>
        </div>

        {(() => {
          const salesTeam = normalizeThuongHieuOrder(order.thuongHieuNhanSu) || currentBrand;
          const brandSplit = splitOrderRevenueByBrand(order, dsKhachHang, dsSanPham);
          const hasPoloProducts =
            brandSplit.polomiminRevenue > 0 ||
            (order.items.length === 0 && currentBrand === "Polomimin");
          const hasManpjProducts =
            brandSplit.manpjRevenue > 0 ||
            (order.items.length === 0 && currentBrand === "ManPJ");
          const manpjSoldPolo = salesTeam === "ManPJ" && hasPoloProducts;
          const poloSoldManpj = salesTeam === "Polomimin" && hasManpjProducts;

          if (manpjSoldPolo || poloSoldManpj) {
            return (
              <div className="rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 px-3 py-2 text-[11px] text-violet-900 dark:text-violet-200 flex items-start gap-2">
                <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0 text-violet-600" />
                <div>
                  <b>Đang ghi nhận Bán chéo thương hiệu:</b>{" "}
                  {manpjSoldPolo && poloSoldManpj
                    ? "Đơn hỗn hợp có cả hàng Polomimin & Man PJ."
                    : manpjSoldPolo
                      ? "Nhân sự Man PJ đang bán sản phẩm của Polomimin."
                      : "Nhân sự Polomimin đang bán sản phẩm của Man PJ."}{" "}
                  Số liệu sẽ tự động thống kê vào mục <b>Theo dõi Bán chéo 2 chiều</b> &amp; cấn trừ cuối kỳ ở trang Đơn hàng.
                </div>
              </div>
            );
          }
          return (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Lưu ý: Nếu nhân sự <b>Man PJ</b> bán hàng <b>Polomimin</b> (hoặc ngược lại), hãy chọn đúng team của Sale ở mục{" "}
              <b>Nhân sự thuộc team</b> để hệ thống tách bảng đối soát bán chéo cuối tháng.
            </div>
          );
        })()}

        <div className="pt-1">
          <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-200">
            Ghi chú đơn hàng
          </label>
          <textarea
            value={order.ghiChu || ""}
            onChange={(e) => onChange({ ghiChu: e.target.value })}
            rows={2}
            placeholder="Ghi chú thêm cho đơn hàng..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none resize-y"
          />
        </div>
      </section>
    </div>
  );
}

// ============================================
// TAB 2: ITEMS - ban le hoac ban si
// ============================================

interface ItemsTabProps {
  order: Order;
  dsSanPham: SanPham[];
  vatSummary: CustomerVatCreditSummary;
  onUpdateItem: (id: string, p: Partial<OrderItem>) => void;
  onRemoveItem: (id: string) => void;
  onAddFromCatalog: (sp: SanPham) => void;
  onUpdateSiCell: (sp: SanPham, mauCode: string, size: string, soLuong: number) => void;
  onSetGroupRi: (
    sp: SanPham,
    rawMauCode: string,
    riCount: number,
    sizeConfigs: { size: string; ratio: number }[],
    donGiaOverride?: number
  ) => void;
  onAddAllColorsRi: (sp: SanPham, riPerColor?: number) => void;
  onClearProduct?: (sp: SanPham) => void;
  onAddCustomItem: () => void;
  onChange: (p: Partial<Order>) => void;
}

function ItemsTab({ order, dsSanPham, vatSummary, onUpdateItem, onRemoveItem, onAddFromCatalog, onUpdateSiCell, onSetGroupRi, onAddAllColorsRi, onClearProduct, onAddCustomItem, onChange }: ItemsTabProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSP, setPickerSP] = useState<SanPham | null>(null); // bán sỉ mode

  const isSi = order.loaiDonHang === "ban-si" || order.loaiDonHang === "ban-lo";
  const isLo = order.loaiDonHang === "ban-lo";
  const [useRiMode, setUseRiMode] = useState<boolean>(() => isSi);

  useEffect(() => {
    if (isSi) setUseRiMode(true);
  }, [isSi]);

  // Nhóm các items theo: Sản phẩm + Màu sắc (1 màu hiển thị trên 1 hàng duy nhất)
  const groupedItems = useMemo(() => {
    const groups: {
      key: string;
      isCustom: boolean;
      customItem?: OrderItem;
      spId: string;
      spTen: string;
      mauTen?: string;
      mauCode?: string;
      mauImg?: string;
      sp?: SanPham;
      items: OrderItem[];
      sizeConfigs: { size: string; ratio: number }[];
    }[] = [];

    const groupMap = new Map<string, typeof groups[0]>();

    order.items.forEach((it) => {
      if (it.spId === "CUSTOM") {
        groups.push({
          key: it.id,
          isCustom: true,
          customItem: it,
          spId: "CUSTOM",
          spTen: it.spTen || "Sản phẩm ngoài",
          items: [it],
          sizeConfigs: [],
        });
        return;
      }

      const sp = dsSanPham.find((s) => s.id === it.spId);
      const mauCode = mauToCode(it.mauCode || it.mauTen || "");
      const groupKey = `${it.spId}_${mauCode || "NO_COLOR"}`;

      let grp = groupMap.get(groupKey);
      if (!grp) {
        // Tìm ảnh màu từ sp.dsMau nếu có
        const matchedMau = sp?.dsMau?.find((m) => mauToCode(m.ten) === mauCode);
        const mauImg = matchedMau?.img || it.mauImg;

        // Tách tỉ lệ size từ sp
        const tiLeParts = (sp?.tiLeSize || "")
          .split(":")
          .map(Number)
          .filter((n) => Number.isFinite(n) && n >= 0);

        const configs: { size: string; ratio: number }[] = [];
        if (sp?.bangSize?.sizes && sp.bangSize.sizes.length > 0) {
          sp.bangSize.sizes.forEach((sz, idx) => {
            let ratio = 1;
            if (sp.bangSize?.ratios && sp.bangSize.ratios[idx] !== undefined && sp.bangSize.ratios[idx] > 0) {
              ratio = sp.bangSize.ratios[idx];
            } else if (tiLeParts[idx] !== undefined && tiLeParts[idx] > 0) {
              ratio = tiLeParts[idx];
            }
            configs.push({ size: sz, ratio });
          });
        }

        grp = {
          key: groupKey,
          isCustom: false,
          spId: it.spId,
          spTen: it.spTen || sp?.tenSP || "Sản phẩm",
          mauTen: it.mauTen || matchedMau?.ten,
          mauCode,
          mauImg,
          sp,
          items: [],
          sizeConfigs: configs,
        };
        groupMap.set(groupKey, grp);
        groups.push(grp);
      }

      grp.items.push(it);

      // Bổ sung size nếu item có size ngoài sp.bangSize
      const itSize = (it.size || "").trim().toUpperCase();
      if (itSize && !grp.sizeConfigs.some((c) => c.size.toUpperCase() === itSize)) {
        grp.sizeConfigs.push({ size: it.size || itSize, ratio: 1 });
      }
    });

    return groups;
  }, [order.items, dsSanPham]);

  const tongSLDon = calcOrderQty(order.items);

  return (
    <div className="space-y-4">
      <>
        {/* DANH SÁCH ITEMS CHUNG CHO MỌI LOẠI ĐƠN */}
          {order.items.length === 0 ? (
            <div className="text-center py-12 px-4 bg-white dark:bg-slate-900 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm">
              <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                <Box className="w-6 h-6" />
              </div>
              <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm mb-1">Chưa có sản phẩm nào trong đơn</h4>
              <p className="text-slate-500 mb-4 text-xs">Chọn sản phẩm có sẵn từ kho hoặc thêm nhanh sản phẩm may / gia công ngoài</p>
              <div className="flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowPicker(true)}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-semibold text-sm flex items-center gap-2 shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  Chọn từ danh mục SP
                </button>
                <button
                  type="button"
                  onClick={onAddCustomItem}
                  className="px-4 py-2 rounded-xl border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 font-semibold text-sm flex items-center gap-2 transition"
                >
                  <Plus className="w-4 h-4" />
                  Thêm SP ngoài
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Action header card */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    Sản phẩm trong đơn ({groupedItems.length} dòng · {tongSLDon} SP)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {useRiMode
                      ? "Đang bật Tính theo Ri: chọn +/- ri tự chia đủ size theo tỉ lệ chuẩn · Vẫn có thể chỉnh tay từng size"
                      : "SP danh mục: 1 màu = 1 hàng, nhập số lượng trực tiếp từng size · SP ngoài: nhập SL & đơn giá riêng"}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setUseRiMode((v) => !v)}
                    className={`px-3 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 border transition whitespace-nowrap ${
                      useRiMode
                        ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-teal-500"
                    }`}
                    title="Bật/tắt nhập nhanh số lượng theo Ri"
                  >
                    <Package className="w-3.5 h-3.5" />
                    {useRiMode ? "✓ Đang tính Ri" : "Tính theo Ri"}
                  </button>
                  <button
                    type="button"
                    onClick={onAddCustomItem}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    SP ngoài
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPicker(true)}
                    className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm SP
                  </button>
                </div>
              </div>

              {(() => {
                const split = splitOrderRevenueByBrand(order, undefined, dsSanPham);
                if (!split.isMixedBrand) return null;
                return (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      Đơn hỗn hợp 2 thương hiệu — Hệ thống tự tách doanh thu chuẩn:
                    </span>
                    <div className="flex flex-wrap items-center gap-3 tabular-nums whitespace-nowrap">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        Polomimin: {formatVND(split.polomiminRevenue)} ({split.polomiminQty} SP)
                      </span>
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">
                        Man PJ: {formatVND(split.manpjRevenue)} ({split.manpjQty} SP)
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-3">
                {groupedItems.map((grp) => {
                  if (grp.isCustom && grp.customItem) {
                    const item = grp.customItem;
                    return (
                      <div key={grp.key} className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:border-cyan-300 dark:hover:border-cyan-700 transition">
                        <div className="flex flex-col md:flex-row md:items-center gap-3.5">
                          {/* Left: image + name/sku/brand */}
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center text-slate-400 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 transition overflow-hidden relative cursor-pointer group">
                              {item.mauImg ? (
                                <>
                                  <img src={item.mauImg} alt="SP Ngoài" className="w-full h-full object-cover" />
                                  <div
                                    className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      onUpdateItem(item.id, { mauImg: "" });
                                    }}
                                  >
                                    <Trash2 className="w-4 h-4 text-white" />
                                  </div>
                                </>
                              ) : (
                                <label
                                  className="flex flex-col items-center justify-center w-full h-full cursor-pointer p-1.5 text-center"
                                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const file = e.dataTransfer?.files?.[0];
                                    if (file && file.type.startsWith("image/")) {
                                      const reader = new FileReader();
                                      reader.onload = (ev) => onUpdateItem(item.id, { mauImg: ev.target?.result as string });
                                      reader.readAsDataURL(file);
                                    }
                                  }}
                                >
                                  <ImagePlus className="w-5 h-5 mb-0.5 text-cyan-500/80" />
                                  <span className="text-[10px] font-semibold text-slate-500 leading-tight">Tải ảnh</span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept="image/*"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        const reader = new FileReader();
                                        reader.onload = (ev) => onUpdateItem(item.id, { mauImg: ev.target?.result as string });
                                        reader.readAsDataURL(file);
                                      }
                                    }}
                                  />
                                </label>
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-2">
                              <input
                                type="text"
                                value={item.spTen || ""}
                                onChange={(e) => onUpdateItem(item.id, { spTen: e.target.value })}
                                placeholder="Nhập tên sản phẩm ngoài"
                                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-sm font-bold focus:ring-2 focus:ring-cyan-500 outline-none transition"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={item.sku || ""}
                                  onChange={(e) => onUpdateItem(item.id, { sku: e.target.value })}
                                  placeholder="Mã SP (không bắt buộc)"
                                  className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:ring-2 focus:ring-cyan-500 outline-none transition"
                                />
                                {(() => {
                                  const itemBrand = detectOrderItemBrand(item, dsSanPham, order.thuongHieu || "Polomimin");
                                  const nextBrand: ThuongHieuOrder = itemBrand === "Polomimin" ? "ManPJ" : "Polomimin";
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => onUpdateItem(item.id, { thuongHieuSP: nextBrand })}
                                      title="Click để chuyển thương hiệu dòng SP (Polomimin ↔ Man PJ)"
                                      className="shrink-0 hover:opacity-80 transition"
                                    >
                                      <BrandLogoBadge thuongHieu={itemBrand} size="xs" />
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>

                          {/* Right: qty, price, line total (never wraps 'đ'), remove */}
                          <div className="flex flex-wrap md:flex-nowrap items-end gap-2.5 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
                            <div className="flex flex-col gap-1">
                              <span className="text-[10px] uppercase font-bold text-slate-400">Số lượng</span>
                              <input
                                type="number"
                                min={1}
                                value={item.soLuong}
                                onChange={(e) => onUpdateItem(item.id, { soLuong: Math.max(1, +e.target.value || 1) })}
                                className="w-16 h-9 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold text-center tabular-nums focus:ring-2 focus:ring-cyan-500 outline-none"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="text-[10px] uppercase font-bold text-slate-400">Đơn giá (đ)</span>
                              <input
                                type="number"
                                min={0}
                                value={item.donGia}
                                onChange={(e) => onUpdateItem(item.id, { donGia: Math.max(0, +e.target.value || 0) })}
                                className="w-24 sm:w-28 h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-right tabular-nums focus:ring-2 focus:ring-cyan-500 outline-none"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="text-[10px] uppercase font-bold text-slate-400 text-right">Thành tiền</span>
                              <div className="h-9 min-w-[125px] px-3 rounded-xl font-bold text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-end whitespace-nowrap tabular-nums">
                                {formatVND(item.thanhTien)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.id)}
                              className="h-9 w-9 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0"
                              title="Xóa sản phẩm"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // 1 MÀU = 1 HÀNG (CÁC Ô NHẬP SIZE & TỈ LỆ NẰM NGANG)
                  const grpQty = grp.items.reduce((s, it) => s + (it.soLuong || 0), 0);
                  const grpTotal = grp.items.reduce((s, it) => s + (it.thanhTien || 0), 0);
                  const grpDonGia = grp.items.find((i) => (i.donGia || 0) > 0)?.donGia ?? grp.items[0]?.donGia ?? (grp.sp?.giaBanSi || grp.sp?.giaBanDuKien || 0);
                  const effectiveSizeConfigs =
                    grp.sizeConfigs.length > 0
                      ? grp.sizeConfigs
                      : [
                          { size: "S", ratio: 1 },
                          { size: "M", ratio: 2 },
                          { size: "L", ratio: 2 },
                          { size: "XL", ratio: 2 },
                          { size: "XXL", ratio: 1 },
                        ];
                  const pcsPerRi = effectiveSizeConfigs.reduce((s, sc) => s + Math.max(1, sc.ratio || 1), 0);
                  const exactRi = pcsPerRi > 0 && grpQty > 0 && grpQty % pcsPerRi === 0 ? grpQty / pcsPerRi : 0;
                  const approxRi = pcsPerRi > 0 ? Math.round((grpQty / pcsPerRi) * 10) / 10 : 0;

                  return (
                    <div
                      key={grp.key}
                      className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-3 p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-cyan-400 dark:hover:border-cyan-600 shadow-sm transition min-w-0 overflow-x-auto"
                    >
                      {/* CỘT 1: TÊN SẢN PHẨM & MÀU SẮC */}
                      <div className="flex items-center gap-2.5 min-w-[155px] max-w-[205px] shrink-0">
                        {grp.mauImg ? (
                          <img src={grp.mauImg} alt={grp.mauTen || ""} className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs shrink-0">🎨</div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-800 dark:text-slate-100 truncate" title={grp.spTen}>
                            {grp.spTen}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                              {grp.mauTen || "Màu mặc định"}
                            </span>
                            {(() => {
                              const firstItem = grp.items[0];
                              const grpBrand = firstItem
                                ? detectOrderItemBrand(firstItem, dsSanPham, order.thuongHieu || "Polomimin")
                                : normalizeThuongHieuOrder(grp.sp?.thuongHieu) || order.thuongHieu || "Polomimin";
                              const nextBrand: ThuongHieuOrder = grpBrand === "Polomimin" ? "ManPJ" : "Polomimin";
                              return (
                                <button
                                  type="button"
                                  onClick={() => grp.items.forEach((it) => onUpdateItem(it.id, { thuongHieuSP: nextBrand }))}
                                  title="Click để chuyển thương hiệu nhóm SP (Polomimin ↔ Man PJ)"
                                  className="shrink-0 hover:opacity-80 transition"
                                >
                                  <BrandLogoBadge thuongHieu={grpBrand} size="xs" />
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* CỘT 2: BỘ CHỌN RI + CÁC Ô NHẬP SIZE & TỈ LỆ NẰM NGANG */}
                      <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                        {useRiMode && grp.sp && (
                          <div
                            className="flex items-center rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/30 overflow-hidden shrink-0 mr-1"
                            title={`1 ri = ${pcsPerRi} cái (${effectiveSizeConfigs.map((c) => `${c.size}×${c.ratio || 1}`).join(" ")})`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const cur = exactRi > 0 ? exactRi : Math.max(0, Math.floor(grpQty / Math.max(1, pcsPerRi)));
                                onSetGroupRi(grp.sp!, grp.mauCode || grp.mauTen || "", Math.max(0, cur - 1), effectiveSizeConfigs, grpDonGia);
                              }}
                              className="w-6 h-7 flex items-center justify-center text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50 font-bold text-sm select-none"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={exactRi || (approxRi > 0 ? approxRi : "")}
                              placeholder="0"
                              onChange={(e) => {
                                const nextRi = Math.max(0, Math.floor(+e.target.value || 0));
                                onSetGroupRi(grp.sp!, grp.mauCode || grp.mauTen || "", nextRi, effectiveSizeConfigs, grpDonGia);
                              }}
                              className="w-10 h-7 text-center font-extrabold text-xs text-teal-900 dark:text-teal-100 bg-white dark:bg-slate-900 border-x border-teal-200 dark:border-teal-800 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const cur = exactRi > 0 ? exactRi : Math.floor(grpQty / Math.max(1, pcsPerRi));
                                onSetGroupRi(grp.sp!, grp.mauCode || grp.mauTen || "", cur + 1, effectiveSizeConfigs, grpDonGia);
                              }}
                              className="w-6 h-7 flex items-center justify-center text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50 font-bold text-sm select-none"
                            >
                              +
                            </button>
                            <span className="px-1.5 text-[10px] font-bold text-teal-700 dark:text-teal-300 select-none whitespace-nowrap">
                              ri ({pcsPerRi})
                            </span>
                          </div>
                        )}
                        {grp.sizeConfigs.map((sc) => {
                          const itOfSize = grp.items.find(
                            (it) => (it.size || "").trim().toUpperCase() === sc.size.toUpperCase()
                          );
                          const val = itOfSize?.soLuong || 0;

                          return (
                            <div
                              key={sc.size}
                              className={`flex items-center rounded-lg border overflow-hidden transition shrink-0 ${
                                val > 0
                                  ? "border-cyan-400 bg-white dark:border-cyan-600 dark:bg-slate-900 ring-1 ring-cyan-400/40"
                                  : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
                              }`}
                            >
                              <span
                                className={`px-1.5 py-1 text-[11px] font-bold border-r select-none whitespace-nowrap ${
                                  val > 0
                                    ? "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                                }`}
                              >
                                {sc.size}
                                {sc.ratio > 0 && <span className="text-[9px] font-normal opacity-70">:{sc.ratio}</span>}
                              </span>

                              <input
                                type="number"
                                min={0}
                                value={val || ""}
                                placeholder="0"
                                onChange={(e) => {
                                  const newQty = Math.max(0, +e.target.value || 0);
                                  if (grp.sp) {
                                    onUpdateSiCell(grp.sp, grp.mauCode || grp.mauTen || "", sc.size, newQty);
                                  } else if (itOfSize) {
                                    if (newQty <= 0) {
                                      onRemoveItem(itOfSize.id);
                                    } else {
                                      onUpdateItem(itOfSize.id, { soLuong: newQty });
                                    }
                                  }
                                }}
                                className="w-11 h-7 text-center font-bold text-xs text-slate-800 dark:text-white outline-none focus:bg-cyan-50 dark:focus:bg-cyan-950/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                title={`Size ${sc.size}`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* CỘT 3: TỔNG SL - ĐƠN GIÁ - THÀNH TIỀN - XÓA */}
                      <div className="flex items-center gap-2 shrink-0 ml-auto">
                        <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
                          <span className="text-[10px] uppercase font-bold text-slate-400 hidden sm:inline">SL:</span>
                          <span className="h-8 px-2.5 rounded-lg bg-cyan-50 dark:bg-cyan-900/30 border border-cyan-200 dark:border-cyan-800 flex items-center justify-center font-extrabold text-xs text-cyan-800 dark:text-cyan-300 tabular-nums whitespace-nowrap">
                            {grpQty}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <span className="text-[10px] uppercase font-bold text-slate-400 hidden sm:inline">Giá:</span>
                          <input
                            type="number"
                            min={0}
                            value={grpDonGia || ""}
                            placeholder="0"
                            onChange={(e) => {
                              const newPrice = Math.max(0, +e.target.value || 0);
                              grp.items.forEach((it) => onUpdateItem(it.id, { donGia: newPrice }));
                            }}
                            className="w-20 sm:w-24 h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-right tabular-nums focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </div>

                        <div className="h-8 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-end font-bold text-xs text-emerald-700 dark:text-emerald-300 min-w-[115px] whitespace-nowrap tabular-nums">
                          {formatVND(grpTotal)}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            grp.items.forEach((it) => onRemoveItem(it.id));
                          }}
                          className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 border border-rose-200 dark:border-rose-800/60 transition flex items-center justify-center"
                          title="Xóa tất cả size của màu này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Card tổng kết & Thuế VAT (Chia Khách/Cty + Cấn trừ quỹ VAT) & Ghi chú */}
                <VatSplitAndCreditBox
                  order={order}
                  vatSummary={vatSummary}
                  onChange={onChange}
                />
                <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-1.5">
                  <span className="font-semibold text-xs text-slate-600 dark:text-slate-400">Ghi chú đơn hàng:</span>
                  <textarea
                    value={order.ghiChu || ""}
                    onChange={(e) => onChange({ ghiChu: e.target.value })}
                    rows={2}
                    placeholder="Nhập ghi chú dành cho đơn hàng này..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none resize-y transition"
                  />
                </div>
              </div>
            </div>
          )}

          {showPicker && (
            <CatalogPicker
              dsSanPham={dsSanPham}
              search={pickerSearch}
              onSearch={setPickerSearch}
              onClose={() => setShowPicker(false)}
              orderItems={order.items}
              onUpdateCell={onUpdateSiCell}
              onAddAllColorsRi={onAddAllColorsRi}
              onClearProduct={onClearProduct}
              isSi={isSi}
              isLo={isLo}
              useRiMode={useRiMode}
              orderType={order.loaiDonHang}
            />
          )}
        </>
    </div>
  );
}

// Picker chọn SP đa năng (Hiển thị list, click mở rộng bảng Size x Màu)
function CatalogPicker({
  dsSanPham, search, onSearch, onClose, orderItems, onUpdateCell, onAddAllColorsRi, onClearProduct, isSi, isLo, useRiMode, orderType
}: {
  dsSanPham: SanPham[];
  search: string;
  onSearch: (s: string) => void;
  onClose: () => void;
  orderItems: OrderItem[];
  onUpdateCell: (sp: SanPham, mauCode: string, size: string, soLuong: number) => void;
  onAddAllColorsRi?: (sp: SanPham, riPerColor?: number) => void;
  onClearProduct?: (sp: SanPham) => void;
  isSi: boolean;
  isLo: boolean;
  useRiMode?: boolean;
  orderType?: Order["loaiDonHang"];
}) {
  const [expandedSP, setExpandedSP] = useState<string | null>(null);
  const [tonKho, setTonKho] = useState<TonKhoTheoSanPham>(() =>
    typeof window !== "undefined" ? layTonKhoTheoSanPhamSync() : {}
  );

  useEffect(() => {
    let mounted = true;
    layTonKhoTheoSanPham()
      .then((stock) => {
        if (mounted && stock) setTonKho(stock);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const getProductStock = useCallback(
    (sp: SanPham) => {
      const tonMap =
        tonKho[sp.id] ||
        (sp.maSP ? tonKho[sp.maSP] : undefined) ||
        (sp.id ? tonKho[sp.id.toUpperCase()] : undefined) ||
        (sp.maSP ? tonKho[sp.maSP.toUpperCase()] : undefined);

      let tongTon = 0;
      for (const mau of sp.dsMau || []) {
        const mauNorm = (mau.ten || "").trim().toLowerCase();
        let tonMau = tonMap?.[mau.ten];
        if (!tonMau && tonMap) {
          const entry = Object.entries(tonMap).find(
            ([k]) => k.trim().toLowerCase() === mauNorm
          );
          if (entry) tonMau = entry[1];
        }
        let slMau = (Array.isArray(tonMau) ? tonMau : []).reduce(
          (s, x) => s + (x.sl || 0),
          0
        );
        if (
          slMau === 0 &&
          mau.soLuongKho !== undefined &&
          Number(mau.soLuongKho) > 0
        ) {
          slMau = Number(mau.soLuongKho);
        }
        tongTon += slMau;
      }

      if (tongTon === 0 && tonMap) {
        tongTon = Object.values(tonMap)
          .flat()
          .reduce((s, x) => s + (x?.sl || 0), 0);
      }

      return tongTon;
    },
    [tonKho]
  );

  const filtered = dsSanPham.filter((sp) => {
    const matchesSearch = sp.id.toLowerCase().includes(search.toLowerCase()) || sp.tenSP.toLowerCase().includes(search.toLowerCase());
    const channel = orderType === "ban-san" ? undefined : orderType;
    const matchesChannel = !sp.kenhBan?.length || !channel || sp.kenhBan.includes(channel as NonNullable<SanPham["kenhBan"]>[number]);
    return matchesSearch && matchesChannel;
  });
  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl h-[90vh] flex flex-col animate-slide-up">
        <div className="px-5 py-4 border-b dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800 rounded-t-2xl">
          <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Package className="w-5 h-5 text-cyan-600" /> Chọn sản phẩm
          </h3>
          <button onClick={onClose} className="px-5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-bold transition-colors shadow-md shadow-cyan-600/20">
            Xong
          </button>
        </div>
        <div className="px-5 py-4 border-b dark:border-slate-700">
          <input
            type="text"
            placeholder="Tìm theo mã hoặc tên SP..."
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-sm focus:bg-white focus:ring-2 focus:ring-cyan-500 outline-none transition-all"
            autoFocus
          />
        </div>
        <div className="flex-1 overflow-y-auto p-5 bg-slate-100 dark:bg-slate-900/50">
          <div className="flex flex-col gap-3">
            {filtered.map((sp) => {
              const isExpanded = expandedSP === sp.id;
              const tongSL = orderItems.filter(it => it.spId === sp.id).reduce((s, it) => s + it.soLuong, 0);
              const tongTon = getProductStock(sp);

              return (
                <div key={sp.id} className={`flex flex-col border rounded-xl overflow-hidden bg-white dark:bg-slate-800 transition-all ${isExpanded ? 'border-cyan-500 shadow-lg ring-1 ring-cyan-500' : 'border-slate-200 dark:border-slate-700 hover:border-cyan-300'}`}>
                  <div 
                    className="p-3 cursor-pointer flex items-center gap-4 select-none"
                    onClick={() => setExpandedSP(isExpanded ? null : sp.id)}
                  >
                    <div className="w-16 h-16 shrink-0 bg-slate-100 dark:bg-slate-700 rounded-lg overflow-hidden relative">
                      {sp.dsMau[0]?.img ? (
                        <img src={sp.dsMau[0].img} alt={sp.tenSP} className="w-full h-full object-cover" />
                      ) : (
                        <Box className="w-8 h-8 text-slate-300 m-auto mt-4" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{sp.tenSP}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{sp.id}</div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          {formatVND(resolveUnitPriceByOrderChannel(sp, orderType))}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            tongTon > 0
                              ? "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800"
                              : "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                          }`}
                        >
                          {tongTon > 0 ? `Tồn kho: ${tongTon.toLocaleString("vi-VN")} SP` : "Hết hàng (0 SP)"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                       {useRiMode && onAddAllColorsRi && (
                         <button
                           type="button"
                           onClick={(e) => {
                             e.stopPropagation();
                             onAddAllColorsRi(sp, 1);
                           }}
                           className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-sm transition whitespace-nowrap"
                           title="Thêm nhanh đủ các màu của mẫu này, mỗi màu 1 ri"
                         >
                           + Đủ màu (1 ri/màu)
                         </button>
                       )}
                       {tongSL > 0 ? (
                         <span className="inline-flex items-center justify-center px-3 py-1 bg-cyan-100 dark:bg-cyan-900/50 text-cyan-800 dark:text-cyan-300 font-bold rounded-full text-xs shadow-sm border border-cyan-200 dark:border-cyan-800">
                           Đã chọn: {tongSL}
                         </span>
                       ) : (
                         <span className="text-slate-400 dark:text-slate-500 text-xs font-medium px-3 py-1">Chưa chọn</span>
                       )}
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-100 dark:border-slate-700 overflow-x-auto">
                      <ProductMatrixTable sp={sp} orderItems={orderItems} onUpdateCell={onUpdateCell} onClearProduct={onClearProduct} isSi={isSi} isLo={isLo} />
                    </div>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="text-center py-10 text-slate-400">Không tìm thấy SP phù hợp</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductMatrixTable({ sp, orderItems, onUpdateCell, onClearProduct, isSi, isLo }: { sp: SanPham, orderItems: OrderItem[], onUpdateCell: any, onClearProduct?: (sp: SanPham) => void, isSi?: boolean, isLo?: boolean }) {
  const mauList = sp.dsMau || [];

  // 1. Phân tích tỉ lệ size chuẩn
  // Tách tiLeSize dạng "1:2:2:2:1" hoặc "1:1:1:1"
  const tiLeParts = useMemo(() => {
    return (sp.tiLeSize || "")
      .split(":")
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0);
  }, [sp.tiLeSize]);

  // Ghép size với tỉ lệ tương ứng
  const sizeConfigs = useMemo(() => {
    const rawSizes = (sp.bangSize?.sizes && sp.bangSize.sizes.length > 0)
      ? sp.bangSize.sizes
      : ["M", "L", "XL", "2XL"];

    const configs = rawSizes.map((size, idx) => {
      let ratio = 1;
      if (sp.bangSize?.ratios && sp.bangSize.ratios[idx] !== undefined && sp.bangSize.ratios[idx] > 0) {
        ratio = sp.bangSize.ratios[idx];
      } else if (tiLeParts[idx] !== undefined && tiLeParts[idx] > 0) {
        ratio = tiLeParts[idx];
      }
      return { size, ratio };
    });

    const activeConfigs = configs.filter((c) => c.ratio > 0);
    return activeConfigs.length > 0 ? activeConfigs : configs;
  }, [sp.bangSize, tiLeParts]);

  // 2. Map itemsByKey: key dạng `${mauCode}-${size}`
  const itemsByKey = useMemo(() => {
    const map = new Map<string, number>();
    orderItems.forEach((it) => {
      if (it.spId === sp.id) {
        let itemMau = mauToCode(it.mauCode || it.mauTen || "");
        let itemSize = (it.size || "").trim().toUpperCase();

        // Fallback tách từ sku nếu thiếu
        if (!itemMau || !itemSize) {
          const parts = (it.sku || "").split("-");
          if (parts.length >= 2) {
            itemSize = itemSize || parts[parts.length - 1].toUpperCase();
            itemMau = itemMau || mauToCode(parts[parts.length - 2]);
          }
        }

        // Nếu vẫn không có màu, gán vào màu đầu tiên của SP
        if (!itemMau && mauList[0]) {
          itemMau = mauToCode(mauList[0].ten);
        }
        // Nếu vẫn không có size, gán vào size đầu tiên
        if (!itemSize && sizeConfigs[0]) {
          itemSize = sizeConfigs[0].size.toUpperCase();
        }

        if (itemMau && itemSize) {
          const key = `${itemMau}-${itemSize}`;
          map.set(key, (map.get(key) || 0) + (it.soLuong || 0));
        }
      }
    });
    return map;
  }, [orderItems, sp.id, mauList, sizeConfigs]);

  // 3. Tổng SL toàn bộ matrix của sản phẩm này
  const tongSL = useMemo(() => {
    return Array.from(itemsByKey.values()).reduce((s, n) => s + n, 0);
  }, [itemsByKey]);

  // Tổng tỉ lệ 1 Ri cho 1 màu
  const sumRatioPerColor = useMemo(() => {
    return sizeConfigs.reduce((s, c) => s + c.ratio, 0);
  }, [sizeConfigs]);

  // Tổng số SP của 1 Ri trên tất cả các màu
  const totalRatioAllColors = useMemo(() => {
    return sumRatioPerColor * (mauList.length || 1);
  }, [sumRatioPerColor, mauList]);

  // Tính số Ri hiện tại dựa trên tổng SL
  const currentRi = useMemo(() => {
    if (totalRatioAllColors > 0 && tongSL > 0 && tongSL % totalRatioAllColors === 0) {
      return Math.round(tongSL / totalRatioAllColors);
    }
    return 0;
  }, [totalRatioAllColors, tongSL]);

  const [slRiInput, setSlRiInput] = useState<string>("");

  // Tự động đồng bộ ô Số Ri khi tổng SL thay đổi
  useEffect(() => {
    if (currentRi > 0) {
      setSlRiInput(String(currentRi));
    } else if (tongSL === 0) {
      setSlRiInput("");
    }
  }, [currentRi, tongSL]);

  // Chia theo Ri cho TẤT CẢ các màu
  const handleRiChange = (slRi: number) => {
    setSlRiInput(slRi > 0 ? String(slRi) : "");
    mauList.forEach((mau) => {
      const mauCode = mauToCode(mau.ten);
      sizeConfigs.forEach((sc) => {
        const val = slRi * sc.ratio;
        onUpdateCell(sp, mauCode, sc.size, val);
      });
    });
  };

  // Nút bấm nhanh tăng số Ri tổng
  const handleQuickAddRi = (delta: number) => {
    const cur = Number(slRiInput) || currentRi || 0;
    const next = Math.max(0, cur + delta);
    handleRiChange(next);
  };

  // Chia theo Ri cho 1 màu cụ thể
  const chiaTheoRiMotMau = (mauCode: string, slRi: number) => {
    sizeConfigs.forEach((sc) => {
      onUpdateCell(sp, mauCode, sc.size, slRi * sc.ratio);
    });
  };

  // Chia theo Tổng SL của 1 màu (Tự chia theo tỉ lệ size)
  const handleTotalChange = (mauCode: string, newTotal: number) => {
    if (sumRatioPerColor === 0 || newTotal <= 0) {
      sizeConfigs.forEach((sc) => onUpdateCell(sp, mauCode, sc.size, 0));
      return;
    }

    const result = sizeConfigs.map((sc) =>
      Math.floor((newTotal * sc.ratio) / sumRatioPerColor)
    );
    let currentTotal = result.reduce((a, b) => a + b, 0);
    let remainder = newTotal - currentTotal;

    // Phân bổ phần dư vào các size có tỉ lệ lớn nhất
    const indices = sizeConfigs
      .map((_, i) => i)
      .sort((a, b) => sizeConfigs[b].ratio - sizeConfigs[a].ratio);

    let i = 0;
    while (remainder > 0 && i < indices.length) {
      result[indices[i]]++;
      remainder--;
      i++;
    }

    sizeConfigs.forEach((sc, idx) => {
      onUpdateCell(sp, mauCode, sc.size, result[idx]);
    });
  };

  // Xóa toàn bộ sản phẩm này về 0
  const handleClearAll = () => {
    setSlRiInput("");
    if (onClearProduct) {
      onClearProduct(sp);
    } else {
      mauList.forEach((mau) => {
        const mauCode = mauToCode(mau.ten);
        sizeConfigs.forEach((sc) => {
          onUpdateCell(sp, mauCode, sc.size, 0);
        });
      });
    }
  };

  // Đơn giá bán sỉ/lô dự kiến
  const donGiaSi = isLo
    ? (sp.giaBanLo || sp.giaBanSi || sp.giaBanDuKien || 0)
    : (sp.giaBanSi || sp.giaBanDuKien || 0);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm bg-white dark:bg-slate-900">
      {/* TOOLBAR NHẬP THEO RI TỔNG - TINH GỌN */}
      {(isSi || isLo) && (
        <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              ⚡ Đặt theo Ri:
            </span>
            <input
              type="number"
              min={0}
              placeholder="0"
              value={slRiInput}
              onChange={(e) => handleRiChange(Math.max(0, +e.target.value || 0))}
              className="w-16 h-8 px-2 rounded-lg border border-cyan-400 dark:border-cyan-600 bg-white dark:bg-slate-900 text-center font-bold text-cyan-800 dark:text-cyan-300 text-sm outline-none focus:ring-1 focus:ring-cyan-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <div className="flex items-center gap-0.5 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {[1, 5, 10, 20].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleQuickAddRi(num)}
                  className="px-1.5 py-0.5 text-xs font-semibold rounded hover:bg-cyan-50 dark:hover:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 transition"
                  title={`Cộng thêm ${num} Ri`}
                >
                  +{num}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              (1 Ri = {totalRatioAllColors} SP)
            </span>
          </div>

          {tongSL > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-medium transition"
            >
              Xóa về 0
            </button>
          )}
        </div>
      )}

      {/* MATRIX TABLE: GỌN GÀNG, SẠCH SẼ */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <th className="p-2 border-b border-r border-slate-200 dark:border-slate-700 text-left font-bold whitespace-nowrap min-w-[110px]">
                Màu
                {sizeConfigs.length > 0 && (
                  <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                    ({sizeConfigs.map((c) => c.ratio).join(":")})
                  </span>
                )}
              </th>

              {/* CỘT SỐ RI / MÀU */}
              {(isSi || isLo) && (
                <th className="p-2 border-b border-r border-slate-200 dark:border-slate-700 bg-amber-50/50 dark:bg-amber-950/20 text-center font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap w-20">
                  Số Ri
                </th>
              )}

              {/* CÁC CỘT SIZE */}
              {sizeConfigs.map((sc) => (
                <th key={sc.size} className="p-2 border-b border-slate-200 dark:border-slate-700 text-center font-bold">
                  {sc.size}
                  {sc.ratio > 0 && (
                    <span className="text-[10px] font-normal text-slate-400 ml-0.5">({sc.ratio})</span>
                  )}
                </th>
              ))}

              {/* CỘT TỔNG SL */}
              <th className="p-2 border-b border-l border-slate-200 dark:border-slate-700 bg-cyan-50/50 dark:bg-cyan-900/20 text-center font-bold text-cyan-800 dark:text-cyan-300 whitespace-nowrap w-24">
                Tổng SL
              </th>
            </tr>
          </thead>
          <tbody>
            {mauList.map((mau) => {
              const mauCode = mauToCode(mau.ten);
              const rowTotal = sizeConfigs.reduce(
                (sum, sc) => sum + (itemsByKey.get(`${mauCode}-${sc.size.toUpperCase()}`) || 0),
                0
              );
              const rowRi = sumRatioPerColor > 0 && rowTotal > 0 ? Math.round(rowTotal / sumRatioPerColor) : 0;

              return (
                <tr key={mau.ten} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  {/* Màu */}
                  <td className="p-2 border-b border-r border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      {mau.img ? (
                        <img src={mau.img} alt={mau.ten} className="w-5 h-5 rounded object-cover border border-slate-200 dark:border-slate-700" />
                      ) : (
                        <div className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[10px]">🎨</div>
                      )}
                      <span>{mau.ten}</span>
                    </div>
                  </td>

                  {/* Số Ri riêng cho màu này */}
                  {(isSi || isLo) && (
                    <td className="p-1.5 border-b border-r border-slate-200 dark:border-slate-700 bg-amber-50/30 dark:bg-amber-950/10 text-center">
                      <input
                        type="number"
                        min={0}
                        value={rowRi || ""}
                        placeholder="0"
                        onChange={(e) => chiaTheoRiMotMau(mauCode, Math.max(0, +e.target.value || 0))}
                        className="h-8 w-14 rounded-lg border border-amber-300 bg-white dark:border-amber-700 dark:bg-slate-900 text-center font-bold text-amber-800 dark:text-amber-300 text-sm outline-none focus:ring-1 focus:ring-amber-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </td>
                  )}

                  {/* Input từng size */}
                  {sizeConfigs.map((sc) => {
                    const val = itemsByKey.get(`${mauCode}-${sc.size.toUpperCase()}`) || 0;
                    return (
                      <td
                        key={sc.size}
                        className={`p-1.5 border-b border-slate-200 dark:border-slate-700 text-center ${val > 0 ? "bg-cyan-50/40 dark:bg-cyan-950/20" : ""}`}
                      >
                        <input
                          type="number"
                          min={0}
                          value={val || ""}
                          placeholder="0"
                          onChange={(e) => onUpdateCell(sp, mauCode, sc.size, Math.max(0, +e.target.value || 0))}
                          className={`h-8 w-14 rounded-lg border text-center font-bold text-sm outline-none transition focus:ring-1 focus:ring-cyan-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                            val > 0
                              ? "border-cyan-400 bg-white dark:border-cyan-600 dark:bg-slate-900 text-cyan-800 dark:text-cyan-200"
                              : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                          }`}
                        />
                      </td>
                    );
                  })}

                  {/* Tổng SL tự rải đều theo size */}
                  <td className="p-1.5 border-b border-l border-slate-200 dark:border-slate-700 bg-cyan-50/30 dark:bg-cyan-900/10 text-center">
                    <input
                      type="number"
                      min={0}
                      value={rowTotal || ""}
                      placeholder="0"
                      onChange={(e) => handleTotalChange(mauCode, Math.max(0, +e.target.value || 0))}
                      className="h-8 w-16 rounded-lg border border-cyan-400 bg-white dark:border-cyan-700 dark:bg-slate-900 text-center font-bold text-cyan-800 dark:text-cyan-300 text-sm outline-none focus:ring-1 focus:ring-cyan-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </td>
                </tr>
              );
            })}

            {/* Hàng Tổng cộng */}
            <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold text-slate-600 dark:text-slate-300">
              <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-right">
                Tổng cộng
              </td>
              {(isSi || isLo) && (
                <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center text-amber-700 dark:text-amber-400 font-bold bg-amber-50/50 dark:bg-amber-950/20">
                  {sumRatioPerColor > 0 ? (
                    <span>
                      {Math.floor(tongSL / sumRatioPerColor)} Ri{tongSL % sumRatioPerColor > 0 ? ` +${tongSL % sumRatioPerColor}` : ""}
                    </span>
                  ) : "-"}
                </td>
              )}
              {sizeConfigs.map((sc) => {
                const colTotal = mauList.reduce((sum, m) => {
                  const mauCode = mauToCode(m.ten);
                  return sum + (itemsByKey.get(`${mauCode}-${sc.size.toUpperCase()}`) || 0);
                }, 0);
                return (
                  <td key={sc.size} className="p-2 text-center">
                    {colTotal}
                  </td>
                );
              })}
              <td className="p-2 border-l border-slate-200 dark:border-slate-700 bg-cyan-100/60 dark:bg-cyan-900/30 text-center font-bold text-cyan-800 dark:text-cyan-300">
                {tongSL}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* FOOTER SUMMARY GỌN GÀNG, KHÔNG RỐI MẮT */}
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-700 dark:text-slate-300">
            Tổng: <span className="text-cyan-700 dark:text-cyan-400 font-black">{tongSL} cái</span>
          </span>
          {totalRatioAllColors > 0 && (
            <span className="text-slate-400">·</span>
          )}
          {totalRatioAllColors > 0 && (
            <span className="text-amber-700 dark:text-amber-300 font-semibold">
              Quy đổi: {Math.floor(tongSL / totalRatioAllColors)} Ri{tongSL % totalRatioAllColors > 0 ? ` (+${tongSL % totalRatioAllColors} lẻ)` : ""}
            </span>
          )}
          {donGiaSi > 0 && (
            <span className="text-slate-400">·</span>
          )}
          {donGiaSi > 0 && (
            <span className="text-slate-600 dark:text-slate-400">
              Giá: {formatVND(donGiaSi)}
            </span>
          )}
        </div>

        <div className="font-bold text-slate-700 dark:text-slate-300">
          Tạm tính: <span className="text-emerald-600 dark:text-emerald-400 font-black">{formatVND(tongSL * donGiaSi)}</span>
        </div>
      </div>
    </div>
  );
}


// ============================================
// TAB 3: THANH TOAN - multi-method
// ============================================

interface PaymentTabProps {
  order: Order;
  tongThanhToan: number;
  daThanhToan: number;
  conLai: number;
  onAddPayment: (pt: PhuongThucThanhToan) => void;
  onUpdatePayment: (id: string, p: Partial<OrderPayment>) => void;
  onRemovePayment: (id: string) => void;
}

function PaymentTab({ order, tongThanhToan, daThanhToan, conLai, onAddPayment, onUpdatePayment, onRemovePayment }: PaymentTabProps) {
  const paidPct = tongThanhToan > 0 ? Math.min(100, Math.round((daThanhToan / tongThanhToan) * 100)) : 0;

  return (
    <div className="space-y-4">
      {/* Summary KPIs + progress */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 bg-cyan-50/70 dark:bg-cyan-950/30 rounded-xl border border-cyan-200 dark:border-cyan-800">
            <div className="text-xs text-cyan-700 dark:text-cyan-300 font-semibold">Tổng thanh toán</div>
            <div className="font-extrabold text-lg text-cyan-900 dark:text-cyan-100 whitespace-nowrap tabular-nums mt-0.5">
              {formatVND(tongThanhToan)}
            </div>
          </div>
          <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <div className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">Đã thu</div>
            <div className="font-extrabold text-lg text-emerald-800 dark:text-emerald-200 whitespace-nowrap tabular-nums mt-0.5">
              {formatVND(daThanhToan)}
            </div>
          </div>
          <div className={`p-3.5 rounded-xl border ${conLai > 0 ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800" : "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800"}`}>
            <div className={`text-xs font-semibold ${conLai > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>
              {conLai > 0 ? "Còn thiếu" : "Trạng thái thu tiền"}
            </div>
            <div className={`font-extrabold text-lg whitespace-nowrap tabular-nums mt-0.5 ${conLai > 0 ? "text-amber-900 dark:text-amber-200" : "text-emerald-700 dark:text-emerald-300"}`}>
              {conLai > 0 ? formatVND(conLai) : "Đã thu đủ 100%"}
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Tiến độ thu tiền</span>
            <span className="tabular-nums">{paidPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${paidPct >= 100 ? "bg-emerald-500" : paidPct > 0 ? "bg-cyan-500" : "bg-slate-300"}`}
              style={{ width: `${paidPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* List payments */}
      {order.payments.length === 0 ? (
        <div className="text-center py-10 px-4 bg-white dark:bg-slate-900 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm">
          <div className="w-11 h-11 mx-auto mb-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
          <h4 className="font-bold text-slate-700 dark:text-slate-200 text-sm mb-1">Chưa có giao dịch thanh toán</h4>
          <p className="text-slate-500 mb-4 text-xs">Thêm phiếu thu theo từng phương thức thanh toán (tiền mặt, chuyển khoản, công nợ)</p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {(Object.keys(PHUONG_THUC_THANH_TOAN_LABELS) as PhuongThucThanhToan[]).map((pt) => (
              <button
                key={pt}
                type="button"
                onClick={() => onAddPayment(pt)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 hover:border-cyan-500 hover:bg-cyan-50 dark:hover:bg-cyan-950/30 text-xs font-bold transition whitespace-nowrap"
              >
                + {PHUONG_THUC_THANH_TOAN_LABELS[pt]}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
              Lịch sử thanh toán ({order.payments.length} đợt)
            </h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(Object.keys(PHUONG_THUC_THANH_TOAN_LABELS) as PhuongThucThanhToan[]).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => onAddPayment(pt)}
                  className="px-3 py-1.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold flex items-center gap-1 whitespace-nowrap transition"
                >
                  <Plus className="w-3.5 h-3.5" /> {PHUONG_THUC_THANH_TOAN_LABELS[pt]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {order.payments.map((p, idx) => (
              <div key={p.id} className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3.5">
                {/* Cột ảnh chứng từ */}
                <div className="w-20 h-20 shrink-0 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center text-slate-400 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 transition overflow-hidden relative cursor-pointer group">
                  {p.hinhAnh ? (
                    <>
                      <img src={p.hinhAnh} alt="Chứng từ" className="w-full h-full object-cover" />
                      <div
                        className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onUpdatePayment(p.id, { hinhAnh: "" });
                        }}
                      >
                        <Trash2 className="w-5 h-5 text-white" />
                      </div>
                    </>
                  ) : (
                    <label
                      className="flex flex-col items-center justify-center w-full h-full cursor-pointer p-1 text-center"
                      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const file = e.dataTransfer?.files?.[0];
                        if (file && file.type.startsWith("image/")) {
                          const reader = new FileReader();
                          reader.onload = (ev) => onUpdatePayment(p.id, { hinhAnh: ev.target?.result as string });
                          reader.readAsDataURL(file);
                        }
                      }}
                    >
                      <ImagePlus className="w-5 h-5 mb-0.5 text-cyan-500/80" />
                      <span className="text-[9px] font-semibold text-slate-500 leading-tight">Biên lai /<br/>Chứng từ</span>
                      <input
                        type="file"
                        className="hidden"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = (ev) => onUpdatePayment(p.id, { hinhAnh: ev.target?.result as string });
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                {/* Cột thông tin */}
                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Đợt #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemovePayment(p.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition"
                      title="Xóa giao dịch này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Phương thức</label>
                      <select
                        value={p.phuongThuc}
                        onChange={(e) => onUpdatePayment(p.id, { phuongThuc: e.target.value as PhuongThucThanhToan })}
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                      >
                        {(Object.keys(PHUONG_THUC_THANH_TOAN_LABELS) as PhuongThucThanhToan[]).map((pt) => (
                          <option key={pt} value={pt}>{PHUONG_THUC_THANH_TOAN_LABELS[pt]}</option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="text-[10px] font-bold uppercase text-slate-400">Số tiền (đ)</label>
                        {conLai > 0 && (
                          <button
                            type="button"
                            onClick={() => onUpdatePayment(p.id, { soTien: (p.soTien || 0) + conLai })}
                            className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
                          >
                            + Điền đủ {formatVNDShort(conLai)}
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={p.soTien || ""}
                        placeholder="0"
                        onChange={(e) => onUpdatePayment(p.id, { soTien: Math.max(0, +e.target.value || 0) })}
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-right font-bold tabular-nums focus:ring-2 focus:ring-cyan-500 outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ngày thanh toán</label>
                      <input
                        type="date"
                        value={p.ngayThanhToan}
                        onChange={(e) => onUpdatePayment(p.id, { ngayThanhToan: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ví nhận tiền</label>
                      <select
                        value={p.viNhanTien || order.thuongHieu || "Polomimin"}
                        onChange={(e) => onUpdatePayment(p.id, { viNhanTien: e.target.value as ThuongHieuOrder })}
                        title="Ví / tài khoản thực nhận tiền từ khách"
                        className="w-full h-9 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="Polomimin">Polomimin</option>
                        <option value="ManPJ">Man PJ</option>
                      </select>
                    </div>
                  </div>

                  {/* Fields riêng cho NH */}
                  {p.phuongThuc === "ngan-hang" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                      <select
                        value={p.nganHang || ""}
                        onChange={(e) => onUpdatePayment(p.id, { nganHang: e.target.value || undefined })}
                        className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
                      >
                        <option value="">-- Ngân hàng nhận --</option>
                        {NGAN_HANG_OPTIONS.map((nh) => (
                          <option key={nh.code} value={nh.code}>{nh.ten}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={p.maGiaoDich || ""}
                        placeholder="Mã giao dịch (VD: FT24081...)"
                        onChange={(e) => onUpdatePayment(p.id, { maGiaoDich: e.target.value || undefined })}
                        className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      />
                    </div>
                  )}

                  {/* Ghi chu cho cong no */}
                  {p.phuongThuc === "cong-no" && (
                    <input
                      type="text"
                      value={p.ghiChu || ""}
                      placeholder="VD: Công nợ 30 ngày, thanh toán cuối tháng..."
                      onChange={(e) => onUpdatePayment(p.id, { ghiChu: e.target.value || undefined })}
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {conLai > 0 && order.payments.length > 0 && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div className="text-xs text-amber-800 dark:text-amber-200">
            Còn thiếu <b className="whitespace-nowrap tabular-nums">{formatVND(conLai)}</b>. Có thể thêm tiếp giao dịch (multi-method).
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================
// TAB 4: VAN CHUYEN
// ============================================

function ShippingTab({ shipping, tongTien, customerAddress, onChange }: { shipping: OrderShipping; tongTien: number; customerAddress?: string; onChange: (p: Partial<OrderShipping>) => void }) {
  const shippingStatuses: TrangThaiVanChuyen[] = ["cho-xu-ly", "cho-lay-hang", "dang-giao", "da-giao", "huy"];

  return (
    <div className="space-y-4">
      {/* Card 1: Phương thức & Trạng thái */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
        <div>
          <label className="block text-sm font-bold mb-2.5 text-slate-800 dark:text-slate-100">
            <Truck className="inline w-4 h-4 mr-1.5 text-cyan-600 dark:text-cyan-400" />
            Phương thức vận chuyển
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(Object.keys(PHUONG_THUC_VAN_CHUYEN_LABELS) as PhuongThucVanChuyen[]).map((k) => {
              const active = shipping.phuongThuc === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => onChange({ phuongThuc: k })}
                  className={`px-3.5 py-3 rounded-xl border-2 font-semibold text-xs sm:text-sm text-left transition flex items-center justify-between gap-2 ${
                    active
                      ? "border-cyan-500 bg-cyan-50/70 dark:bg-cyan-950/35 text-cyan-800 dark:text-cyan-200 shadow-sm"
                      : "border-slate-200 dark:border-slate-700 hover:border-cyan-300 text-slate-600 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-800/40"
                  }`}
                >
                  <span>{PHUONG_THUC_VAN_CHUYEN_LABELS[k]}</span>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-cyan-500 text-white flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-slate-500 dark:text-slate-400">
            Trạng thái vận chuyển
          </label>
          <div className="flex flex-wrap gap-2">
            {shippingStatuses.map((st) => {
              const active = (shipping.trangThai || "cho-xu-ly") === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChange({ trangThai: st })}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition whitespace-nowrap ${
                    active
                      ? st === "da-giao"
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : st === "huy"
                          ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                          : "border-cyan-500 bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                  }`}
                >
                  {TRANG_THAI_VAN_CHUYEN_LABELS[st]}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Card 2: Phí ship & Mã vận đơn */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">Phí vận chuyển (VND)</label>
              {(shipping.phiVanChuyen || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ phiVanChuyen: 0 })}
                  className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Đặt Freeship (0đ)
                </button>
              )}
            </div>
            <input
              type="number"
              min={0}
              value={shipping.phiVanChuyen || ""}
              onChange={(e) => onChange({ phiVanChuyen: Math.max(0, +e.target.value || 0) })}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold tabular-nums focus:ring-2 focus:ring-cyan-500 outline-none"
              placeholder="0"
            />
            {tongTien >= 500000 && shipping.phuongThuc !== "khach-den-lay" && (
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5">
                Đơn từ 500k có thể áp dụng miễn phí vận chuyển tùy chính sách
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-200">Mã vận đơn (tracking)</label>
            <input
              type="text"
              value={shipping.maVanDon || ""}
              onChange={(e) => onChange({ maVanDon: e.target.value || undefined })}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:ring-2 focus:ring-cyan-500 outline-none"
              placeholder="VD: GHTK123456789"
            />
          </div>
        </div>
      </section>

      {/* Card 3: Địa chỉ giao & Ghi chú */}
      <section className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3.5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              <MapPin className="inline w-3.5 h-3.5 mr-1 text-slate-400" />
              Địa chỉ giao hàng
            </label>
            {customerAddress && customerAddress.trim() !== (shipping.diaChiGiao || "").trim() && (
              <button
                type="button"
                onClick={() => onChange({ diaChiGiao: customerAddress })}
                className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                + Lấy từ địa chỉ khách hàng
              </button>
            )}
          </div>
          <textarea
            value={shipping.diaChiGiao || ""}
            onChange={(e) => onChange({ diaChiGiao: e.target.value || undefined })}
            rows={2}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none resize-y"
            placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố..."
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1.5 text-slate-700 dark:text-slate-200">Ghi chú vận chuyển</label>
          <textarea
            value={shipping.ghiChu || ""}
            onChange={(e) => onChange({ ghiChu: e.target.value || undefined })}
            rows={2}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-cyan-500 outline-none resize-y"
            placeholder="VD: Giao giờ hành chính, gọi trước 30 phút..."
          />
        </div>
      </section>
    </div>
  );
}
