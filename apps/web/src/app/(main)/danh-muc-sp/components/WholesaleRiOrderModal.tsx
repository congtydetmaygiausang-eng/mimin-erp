"use client";

import { useState } from "react";
import { X, Package, CheckCircle2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import type { SanPham } from "@/lib/data/danh-muc-sp-store";
import {
  createEmptyOrder,
  createOrderItemFromVariant,
  generateMaDH,
} from "@/components/order-detail/helpers";
import type { Order } from "@/components/order-detail/types";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";

const RI_RATIO = { S: 1, M: 2, L: 2, XL: 2, XXL: 1 } as const;
const RI_TOTAL_PCS = 8;
const CHON_MAU_SURCHARGE = 5000;
const FALLBACK_COLORS = ["Trắng", "Đen", "Xanh đen", "Xám"];

type ColorLine = { color: string; ri: number };

type CartItem = {
  id: string;
  code: string;
  name: string;
  img: string;
  gia: number;
  colors: string[];
  lines: ColorLine[];
  reproduceMode: boolean;
};

function fmtVnd(n: number) {
  return `${Math.round(n).toLocaleString("vi-VN")}đ`;
}

function getEffectiveUnitPrice(item: CartItem) {
  const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;
  const selectedSet = new Set(item.lines.map((l) => l.color));
  const hasAllModelColors =
    modelColors.length > 0 && modelColors.every((c) => selectedSet.has(c));
  const hasOtherColor = selectedSet.has("Màu khác");
  const isCustomColorSelection =
    item.lines.length > 0 && (!hasAllModelColors || hasOtherColor);
  const isSurcharged = isCustomColorSelection && !item.reproduceMode;
  return {
    unitPrice: isSurcharged ? item.gia + CHON_MAU_SURCHARGE : item.gia,
    isCustomColorSelection,
    isSurcharged,
  };
}

export function WholesaleRiOrderModal({
  products,
  existingMaDHs,
  onClose,
  onSubmitOrder,
}: {
  products: SanPham[];
  existingMaDHs: string[];
  onClose: () => void;
  onSubmitOrder: (order: Order) => void;
}) {
  const [cart, setCart] = useState<CartItem[]>(() =>
    products.map((sp) => {
      const media = resolveProductDisplayMedia(sp);
      const rawColors = (sp.dsMau || [])
        .map((m) => String(m.ten || "").trim())
        .filter(Boolean);
      const colors = rawColors.length > 0 ? Array.from(new Set(rawColors)) : FALLBACK_COLORS;
      const basePrice = Number(sp.giaBanSi || sp.giaBanLe || sp.giaBanDuKien || 0);
      return {
        id: sp.id,
        code: sp.maSP || sp.id,
        name: sp.tenSP,
        img: sp.dsMau?.[0]?.img || media?.coverImage || "",
        gia: basePrice,
        colors,
        lines: colors.map((color) => ({ color, ri: 1 })),
        reproduceMode: false,
      };
    })
  );
  const [expandedCode, setExpandedCode] = useState<string | null>(
    () => products[0]?.maSP || products[0]?.id || null
  );
  const [khachTen, setKhachTen] = useState("");
  const [khachSdt, setKhachSdt] = useState("");
  const [khachDiaChi, setKhachDiaChi] = useState("");
  const [ghiChu, setGhiChu] = useState("");

  const selectAllColors = (code: string) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.code !== code) return item;
        const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;
        const existingMap = new Map(item.lines.map((l) => [l.color, l.ri]));
        return {
          ...item,
          reproduceMode: false,
          lines: modelColors.map((color) => ({ color, ri: existingMap.get(color) ?? 1 })),
        };
      })
    );
  };

  const toggleColor = (code: string, color: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.code !== code
          ? item
          : item.lines.some((l) => l.color === color)
            ? { ...item, lines: item.lines.filter((l) => l.color !== color) }
            : { ...item, lines: [...item.lines, { color, ri: 1 }] }
      )
    );
  };

  const toggleReproduceMode = (code: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.code !== code ? item : { ...item, reproduceMode: !item.reproduceMode }
      )
    );
  };

  const setRi = (code: string, color: string, ri: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.code !== code
          ? item
          : {
              ...item,
              lines: item.lines.map((l) =>
                l.color === color ? { ...l, ri: Math.max(1, ri) } : l
              ),
            }
      )
    );
  };

  const updateBasePrice = (code: string, gia: number) => {
    const safePrice = Math.max(0, Number.isFinite(gia) ? gia : 0);
    setCart((prev) =>
      prev.map((item) => (item.code !== code ? item : { ...item, gia: safePrice }))
    );
  };

  const grandTotal = cart.reduce((sum, item) => {
    const { unitPrice } = getEffectiveUnitPrice(item);
    return sum + item.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice, 0);
  }, 0);

  const grandPcs = cart.reduce(
    (sum, item) => sum + item.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS, 0),
    0
  );

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      toast.error("Chưa có sản phẩm nào trong đơn sỉ.");
      return;
    }
    if (cart.some((item) => item.lines.length === 0)) {
      toast.error("Mỗi sản phẩm cần chọn ít nhất 1 màu.");
      return;
    }

    const order = createEmptyOrder();
    order.maDH = generateMaDH(existingMaDHs);
    order.loaiDonHang = "ban-si";
    order.khachHang = khachTen.trim() || "Khách sỉ";
    order.sdt = khachSdt.trim();
    order.diaChi = khachDiaChi.trim();

    const orderItems = cart.flatMap((item) => {
      const { unitPrice, isSurcharged } = getEffectiveUnitPrice(item);
      const sp = products.find((p) => p.id === item.id);
      return item.lines.map((line) => {
        const qty = line.ri * RI_TOTAL_PCS;
        const matchedColor = sp?.dsMau?.find(
          (m) => String(m.ten || "").trim().toLowerCase() === line.color.toLowerCase()
        );
        const created = createOrderItemFromVariant({
          spId: item.id,
          spTen: item.name,
          mauCode: matchedColor?.maSKU || line.color,
          mauTen: `${line.color} (RI×${line.ri})`,
          mauImg: matchedColor?.img || item.img,
          size: `RI(${RI_RATIO.S * line.ri}S-${RI_RATIO.M * line.ri}M-${RI_RATIO.L * line.ri}L-${RI_RATIO.XL * line.ri}XL-${RI_RATIO.XXL * line.ri}XXL)`,
          sku: `${item.code}-${line.color}-RI${line.ri}`,
          donGia: unitPrice,
        });
        return {
          ...created,
          soLuong: qty,
          thanhTien: qty * unitPrice,
          ghiChu: item.reproduceMode
            ? "Đặt sản xuất lại theo màu (Giá gốc)"
            : isSurcharged
              ? "Chọn màu riêng hàng kho (+5.000đ/sp)"
              : "Đủ bộ màu mẫu",
        };
      });
    });

    order.items = orderItems;
    order.tongTien = grandTotal;
    order.soLuong = grandPcs;
    order.ghiChu = [
      `Đơn sỉ theo RI (1 ri = 8 cái: S×1 M×2 L×2 XL×2 XXL×1)`,
      ghiChu.trim(),
    ]
      .filter(Boolean)
      .join(" · ");

    onSubmitOrder(order);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-white shadow-2xl border border-emerald-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#06382B] to-[#0A4F3C] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black">
                Tạo Đơn Hàng Sỉ Theo Ri ({cart.length} mã hàng)
              </h2>
              <p className="text-xs text-emerald-100/85">
                Hệ thống Ri: 1 ri = S×1 + M×2 + L×2 + XL×2 + XXL×1 = 8 cái · Mặc định chọn đủ màu (Giá gốc)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleConfirm} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50">
          {/* Thông tin khách sỉ */}
          <div className="rounded-2xl bg-white border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Khách hàng / Cửa hàng
              </label>
              <input
                type="text"
                value={khachTen}
                onChange={(e) => setKhachTen(e.target.value)}
                placeholder="VD: Shop Anh Long"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold focus:border-[#0A4F3C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Số điện thoại / Zalo
              </label>
              <input
                type="text"
                value={khachSdt}
                onChange={(e) => setKhachSdt(e.target.value)}
                placeholder="0912 345 678"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold focus:border-[#0A4F3C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Địa chỉ / Ghi chú giao hàng
              </label>
              <input
                type="text"
                value={khachDiaChi}
                onChange={(e) => setKhachDiaChi(e.target.value)}
                placeholder="TP.HCM / Chành xe..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold focus:border-[#0A4F3C] focus:outline-none"
              />
            </div>
          </div>

          {/* Danh sách sản phẩm chọn màu & ri */}
          <div className="space-y-3">
            {cart.map((item) => {
              const isOpen = expandedCode === item.code;
              const { unitPrice, isCustomColorSelection, isSurcharged } = getEffectiveUnitPrice(item);
              const itemTotal = item.lines.reduce(
                (s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice,
                0
              );
              const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;

              return (
                <div
                  key={item.code}
                  className="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden"
                >
                  <div
                    className="flex items-center gap-3 p-3 cursor-pointer hover:bg-slate-50"
                    onClick={() => setExpandedCode(isOpen ? null : item.code)}
                  >
                    {item.img ? (
                      <img
                        src={item.img}
                        alt={item.name}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-slate-800 truncate">{item.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>
                          {item.code} ·{" "}
                          <strong className={isSurcharged ? "text-amber-700" : "text-slate-700"}>
                            {fmtVnd(unitPrice)}/cái
                          </strong>
                        </span>
                        {isSurcharged && (
                          <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">
                            +5.000đ/sp (Chọn màu riêng hàng kho)
                          </span>
                        )}
                        {item.reproduceMode && (
                          <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                            Đặt sản xuất lại (Giá gốc)
                          </span>
                        )}
                      </div>
                      {item.lines.length > 0 && (
                        <div className="text-xs text-[#0A4F3C] font-bold">
                          {item.lines.map((l) => `${l.color}×${l.ri}ri`).join(" · ")} ={" "}
                          {fmtVnd(itemTotal)}
                        </div>
                      )}
                    </div>
                    <div className="text-slate-400 text-sm">{isOpen ? "▲" : "▼"}</div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-100 p-4 space-y-4 bg-slate-50">
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 px-3 py-2">
                        <label className="text-xs font-bold text-slate-600">
                          Đơn giá sỉ gốc (đ/cái):
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={item.gia || ""}
                            placeholder="Nhập đơn giá..."
                            onChange={(e) => updateBasePrice(item.code, +e.target.value || 0)}
                            className="w-32 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-right text-slate-800 outline-none focus:border-emerald-600"
                          />
                          <span className="text-xs text-slate-500 font-semibold">đ/cái</span>
                        </div>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <div className="text-xs font-bold text-slate-600">
                            Chọn màu (mặc định đủ {modelColors.length} màu của mẫu):
                          </div>
                          <button
                            type="button"
                            onClick={() => selectAllColors(item.code)}
                            className="rounded-full border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-[#0A4F3C] cursor-pointer"
                          >
                            ✓ Chọn đủ tất cả màu (Giá gốc)
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {modelColors.map((color) => {
                            const sel = item.lines.some((l) => l.color === color);
                            return (
                              <button
                                key={color}
                                type="button"
                                onClick={() => toggleColor(item.code, color)}
                                className={`rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer transition ${
                                  sel
                                    ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                                    : "bg-white text-slate-600 border-slate-300 hover:border-[#0A4F3C]"
                                }`}
                              >
                                {color}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => toggleColor(item.code, "Màu khác")}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer transition ${
                              item.lines.some((l) => l.color === "Màu khác")
                                ? "bg-amber-500 text-white border-amber-500"
                                : "bg-white text-slate-400 border-dashed border-slate-300"
                            }`}
                          >
                            + Màu khác
                          </button>
                        </div>

                        {isCustomColorSelection && (
                          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/90 p-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] text-amber-900 leading-snug">
                              {item.reproduceMode ? (
                                <>
                                  <b>🏭 Đang chọn chế độ Đặt sản xuất lại mẫu này:</b> được chọn màu riêng với giá gốc ban đầu <b>{fmtVnd(item.gia)}/sp</b>.
                                </>
                              ) : (
                                <>
                                  <b>⚠️ Sản phẩm sẵn kho đang chọn màu riêng:</b> giá tăng thêm <b>+5.000đ/sp</b> ({fmtVnd(item.gia)} → <b>{fmtVnd(unitPrice)}/sp</b>). Hoặc bấm đặt sản xuất lại để giữ giá gốc.
                                </>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleReproduceMode(item.code)}
                              className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition shrink-0 border ${
                                item.reproduceMode
                                  ? "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                                  : "bg-[#0A4F3C] border-[#0A4F3C] text-white hover:bg-[#083F30]"
                              }`}
                            >
                              {item.reproduceMode
                                ? "↩ Quay lại lấy hàng sẵn kho (+5.000đ/sp)"
                                : "🏭 Đặt sản xuất lại mẫu này (Giá gốc)"}
                            </button>
                          </div>
                        )}
                      </div>

                      {item.lines.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-bold text-slate-600">
                            Số lượng ri theo màu:
                          </div>
                          {item.lines.map((line) => {
                            const linePcs = line.ri * RI_TOTAL_PCS;
                            const lineTotal = linePcs * unitPrice;
                            return (
                              <div
                                key={line.color}
                                className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 p-2.5"
                              >
                                <div className="w-24 text-xs font-bold text-slate-700 shrink-0 truncate">
                                  {line.color}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setRi(item.code, line.color, line.ri - 1)}
                                    className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    value={line.ri}
                                    onChange={(e) =>
                                      setRi(item.code, line.color, parseInt(e.target.value, 10) || 1)
                                    }
                                    className="w-12 text-center border border-slate-200 rounded-lg py-1 text-sm font-bold focus:outline-none focus:border-[#0A4F3C]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setRi(item.code, line.color, line.ri + 1)}
                                    className="w-7 h-7 rounded-lg border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                                  >
                                    +
                                  </button>
                                  <span className="text-[11px] text-slate-400 ml-1">ri</span>
                                </div>
                                <div className="ml-auto text-right">
                                  <div className="text-[10px] text-slate-400">
                                    S×{RI_RATIO.S * line.ri} M×{RI_RATIO.M * line.ri} L×
                                    {RI_RATIO.L * line.ri} XL×{RI_RATIO.XL * line.ri} XXL×
                                    {RI_RATIO.XXL * line.ri}
                                  </div>
                                  <div className="text-xs font-bold text-[#0A4F3C]">
                                    {linePcs} cái = {fmtVnd(lineTotal)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                          <div className="text-right text-sm font-black text-slate-800 pt-1">
                            Tổng mã này: {fmtVnd(itemTotal)}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <input
            type="text"
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            placeholder="Ghi chú thêm cho đơn hàng sỉ (tuỳ chọn)..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs focus:border-[#0A4F3C] focus:outline-none"
          />

          {/* Footer Summary */}
          <div className="rounded-2xl bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-300">
                Tổng {cart.length} mã · {grandPcs.toLocaleString("vi-VN")} sản phẩm
              </div>
              <div className="text-xl font-black text-emerald-400 font-mono">
                {fmtVnd(grandTotal)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Xác nhận tạo đơn sỉ</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
