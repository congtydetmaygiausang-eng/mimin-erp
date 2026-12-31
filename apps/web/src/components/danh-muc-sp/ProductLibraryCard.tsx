// ProductLibraryCard - Card compact cho thu vien (grid 3-4 cols)
// 2026-08-07 - redesign theo sep Sang: layout "thu vien the card"
// 2026-08-07 - them thong tin: trang thai, da ban, NCC, chat lieu, rating
import { useState, useMemo } from "react";
import { Shirt, ShoppingCart, FileText, Truck, Star, Heart, Package, TrendingUp, Tag, Building2, Sparkles, Flame, Eye, ChevronDown, Trash2 } from "lucide-react";
import type { SanPham } from "@/lib/data/danh-muc-sp-store";
import { formatVNDShort } from "@/lib/data/real-data";
import type { TonKhoTheoSize } from "@/lib/data/ton-kho-theo-mau";
import { resolveProductDisplayMedia } from "./product-media-utils";

interface ProductLibraryCardProps {
  sp: SanPham;
  /** Tồn kho thật theo màu (từ kho_thanh_pham) - key = tên màu. Không có
   * nghĩa là chưa nhập kho màu đó, hiện 0 chứ không phải số giả. */
  tonKhoTheoMau?: Record<string, TonKhoTheoSize>;
  onAddToCart?: (sp: SanPham) => void;
  onCreateOrder?: (sp: SanPham) => void;
  onProduceOrder?: (sp: SanPham) => void;
  onFavorite?: (sp: SanPham) => void;
  onDelete?: (sp: SanPham) => void;
  isFavorite?: boolean;
  onClick?: (sp: SanPham) => void;
  activeFilter?: string;
  compactGallery?: boolean;
}

// Helper: render label trang thai
const TRANG_THAI_LABELS: Record<NonNullable<SanPham["trangThai"]>, { label: string; className: string }> = {
  "con-hang": { label: "Còn hàng", className: "bg-emerald-500 text-white" },
  "het-hang": { label: "Hết hàng", className: "bg-rose-500 text-white" },
  "sap-ve": { label: "Sắp về", className: "bg-amber-500 text-white" },
  "ngung-kinh-doanh": { label: "Ngừng KD", className: "bg-slate-500 text-white" },
};

// Helper: loai SP label
const LOAI_SP_LABELS: Record<string, { label: string; icon: string; color: string }> = {
  AoTru: { label: "Áo Trụ", icon: "👕", color: "bg-cyan-500/15 text-cyan-700" },
  AoCoTron: { label: "Áo Cổ Tròn", icon: "👕", color: "bg-cyan-500/15 text-cyan-700" },
  AoPolo: { label: "Polo", icon: "👔", color: "bg-teal-500/15 text-teal-700" },
  BoTru: { label: "Bộ Trụ", icon: "👔", color: "bg-blue-500/15 text-blue-700" },
  BoCoTron: { label: "Bộ Cổ Tròn", icon: "👕", color: "bg-blue-500/15 text-blue-700" },
  Quan: { label: "Quần", icon: "🩳", color: "bg-emerald-500/15 text-emerald-700" },
  PhuKien: { label: "Phụ kiện", icon: "🧢", color: "bg-violet-500/15 text-violet-700" },
};

export default function ProductLibraryCard({
  sp,
  tonKhoTheoMau,
  onAddToCart,
  onCreateOrder,
  onProduceOrder,
  onFavorite,
  onDelete,
  isFavorite = false,
  onClick,
  activeFilter = "all",
  compactGallery = false,
}: ProductLibraryCardProps) {
  const [mauMoRong, setMauMoRong] = useState<string | null>(null);
  const topColors = (sp.dsMau || []).slice(0, 3);
  const soSize = (sp.bangSize?.sizes || []).length;
  const soMau = (sp.dsMau || []).length;
  // Tổng số lượng thật toàn sản phẩm (tổng cộng của tất cả màu)
  const tongTonKho = useMemo(() => {
    let total = 0;
    for (const mau of sp.dsMau || []) {
      const mauNorm = (mau.ten || "").trim().toLowerCase();
      let tonMau = tonKhoTheoMau?.[mau.ten];
      if (!tonMau && tonKhoTheoMau) {
        const entry = Object.entries(tonKhoTheoMau).find(([k]) => k.trim().toLowerCase() === mauNorm);
        if (entry) tonMau = entry[1];
      }
      let tongMau = (Array.isArray(tonMau) ? tonMau : []).reduce((s, x) => s + (x.sl || 0), 0);
      if (tongMau === 0 && mau.soLuongKho !== undefined && Number(mau.soLuongKho) > 0) {
        tongMau = Number(mau.soLuongKho);
      }
      total += tongMau;
    }
    return total;
  }, [tonKhoTheoMau, sp.dsMau]);

  const displayPrice = useMemo(() => {
    switch (activeFilter) {
      case "ban-le": return sp.giaBanLe || sp.giaBanDuKien || 0;
      case "ban-si": return sp.giaBanSi || sp.giaBanDuKien || 0;
      case "ban-lo": return sp.giaBanLo || sp.giaBanDuKien || 0;
      case "tiktok": return sp.giaTikTok || sp.giaBanDuKien || 0;
      case "shopee": return sp.giaShopee || sp.giaBanDuKien || 0;
      default: return sp.giaBanLe || sp.giaBanSi || sp.giaBanLo || sp.giaTikTok || sp.giaShopee || sp.giaBanDuKien || 0;
    }
  }, [activeFilter, sp]);

  const priceLabel = useMemo(() => {
    switch (activeFilter) {
      case "ban-le": return "Giá bán lẻ";
      case "ban-si": return "Giá bán sỉ";
      case "ban-lo": return "Giá bán lô";
      case "tiktok": return "Giá TikTok";
      case "shopee": return "Giá Shopee";
      default: return "Giá bán";
    }
  }, [activeFilter]);

  const hasPrice = displayPrice > 0;

  const trangThai = useMemo(() => {
    if (tongTonKho <= 0 && ((tonKhoTheoMau && Object.keys(tonKhoTheoMau).length > 0) || (sp.dsMau && sp.dsMau.length > 0))) {
      return "het-hang";
    }
    return sp.trangThai || "con-hang";
  }, [tonKhoTheoMau, tongTonKho, sp.trangThai, sp.dsMau]);
  
  const trangThaiInfo = TRANG_THAI_LABELS[trangThai];
  const loaiInfo = LOAI_SP_LABELS[sp.loaiSP] || { label: sp.loaiSP, icon: "📦", color: "bg-slate-500/15 text-slate-700" };
  const brand = useMemo(() => {
    if (sp.thuongHieu === "Man PJ" || sp.thuongHieu === "Polomimin") return sp.thuongHieu;
    if (sp.ncc === "Man PJ" || sp.ncc === "Polomimin") return sp.ncc;
    const text = `${sp.id || ""} ${sp.tenSP || ""} ${sp.ncc || ""}`.toUpperCase();
    if (text.includes("MANPJ") || text.includes("MAN PJ") || text.includes("BPJ")) return "Man PJ";
    return "Polomimin";
  }, [sp.thuongHieu, sp.ncc, sp.id, sp.tenSP]);
  const rating = sp.rating || 0;
  const daBan = sp.daBan || 0;
  const luotXem = sp.luotXem || 0;
  const laHot = sp.id.endsWith("3") || sp.id.endsWith("7") || daBan > 1000;
  const laMoi = sp.ngayTao >= "2026-08-01";

  // Format so luot xem (1240 -> 1.2k)
  const formatNumber = (n: number) => {
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(n);
  };

  const { coverImage: displayImage } = useMemo(
    () => resolveProductDisplayMedia(sp),
    [sp]
  );

  return (
    <div 
      onClick={() => onClick && onClick(sp)}
      className={`group relative bg-white rounded-2xl shadow-md hover:shadow-2xl hover:z-50 transition-all duration-300 hover:-translate-y-1 flex flex-col w-full max-w-full overflow-hidden ${onClick ? "cursor-pointer" : ""}`}
    >
      {/* === ANH SAN PHAM === */}
      <div className="relative aspect-[3/4] bg-gradient-to-br from-cyan-50 via-cyan-100 to-teal-50 overflow-hidden rounded-t-2xl">
        {/* Placeholder icon */}
        <div className="absolute inset-0 flex items-center justify-center">
          <Shirt className="w-20 h-20 md:w-24 md:h-24 text-cyan-300 group-hover:scale-110 group-hover:text-cyan-500 transition-all duration-500" />
        </div>
        {/* Hình ảnh thật */}
        {displayImage ? (
          <img
            src={displayImage}
            alt={sp.tenSP}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            onError={(e) => {
              const target = e.currentTarget;
              const spCode = (sp.id || (sp as any).maSP || "").trim();
              if (spCode && !target.dataset.triedPng) {
                target.dataset.triedPng = "1";
                target.src = `/product-models/${spCode}.png`;
              } else if (spCode && !target.dataset.triedJpg) {
                target.dataset.triedJpg = "1";
                target.src = `/product-models/${spCode}.jpg`;
              } else {
                target.style.display = "none";
              }
            }}
          />
        ) : null}

        {/* OVERLAY HẾT HÀNG */}
        {trangThai === "het-hang" && (
          <div className="absolute inset-0 bg-white/40 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center">
             <div className="bg-rose-500 text-white font-black text-lg md:text-xl tracking-widest px-6 py-1.5 border-y-2 border-rose-600 -rotate-12 uppercase drop-shadow-lg shadow-xl">
               Hết Hàng
             </div>
          </div>
        )}

        {/* === BADGES GOC TREN TRAI === */}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {laHot && (
            <span className="px-2 py-0.5 bg-rose-500 text-white text-[10px] font-extrabold rounded-md shadow-md uppercase tracking-wide flex items-center gap-1">
              <Flame className="w-3 h-3" /> HOT
            </span>
          )}
          {laMoi && !laHot && (
            <span className="px-2 py-0.5 bg-emerald-500 text-white text-[10px] font-extrabold rounded-md shadow-md uppercase tracking-wide">
              MỚI
            </span>
          )}
        </div>

        {/* === TRANG THAI GOC TREN PHAI === */}
        <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
          <span className={`px-2 py-0.5 text-[10px] font-extrabold rounded-md shadow-md ${trangThaiInfo.className}`}>
            {trangThaiInfo.label}
          </span>
        </div>

        {/* Removed VARIANTS THUMBNAILS GOC DUOI TRAI */}

        {/* === SIZE COUNT GOC DUOI PHAI === */}
        {soSize > 0 && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-white/90 backdrop-blur-sm text-[10px] font-bold text-cyan-700 rounded-md shadow-md">
            {soSize} size
          </span>
        )}
      </div>

      {/* === INFO === */}
      {compactGallery ? (
        <div className="p-2.5 flex flex-col gap-0.5 bg-white">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono font-bold text-cyan-700 uppercase truncate">{sp.id}</span>
            <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded shrink-0 ${brand === "Man PJ" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>
              {brand}
            </span>
          </div>
          <h3 className="text-xs font-extrabold text-slate-900 truncate" title={sp.tenSP}>
            {sp.tenSP}
          </h3>
          <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
            <span>Tồn: <b className="text-emerald-700 font-mono">{tongTonKho.toLocaleString("vi-VN")}</b></span>
            {displayPrice > 0 && (
              <span className="font-bold text-cyan-800">{formatVNDShort(displayPrice)}</span>
            )}
          </div>
        </div>
      ) : (
      <div className="p-3 md:p-4 flex flex-col flex-1">
        {/* Row 1: Ma SP + Brand + Loai SP chip */}
        <div className="relative flex items-center justify-between gap-1.5 mb-1.5 pr-20 flex-wrap">
          <span className="text-[10px] font-mono font-bold text-cyan-600 uppercase tracking-wider">
            {sp.id}
          </span>
          <div className="flex items-center gap-1">
            <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${brand === "Man PJ" ? "bg-blue-100 text-blue-700 border border-blue-200" : "bg-emerald-100 text-emerald-700 border border-emerald-200"}`}>
              {brand}
            </span>
            <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${loaiInfo.color}`}>
              {loaiInfo.icon} {loaiInfo.label}
            </span>
          </div>
          <div className="absolute right-0 top-1/2 flex items-center gap-1 -translate-y-1/2">
            {onDelete && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDelete(sp); }}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm transition-all hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                aria-label="Xóa sản phẩm"
                title="Xóa sản phẩm khỏi Danh mục & Kho"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onFavorite?.(sp); }}
              className={`flex h-8 w-8 items-center justify-center rounded-full border-2 bg-white shadow-md transition-all ${isFavorite ? "border-rose-400 text-rose-500" : "border-rose-200 text-rose-400 hover:border-rose-400 hover:text-rose-500"}`}
              aria-label={isFavorite ? "Bỏ thích" : "Thêm vào mẫu đã thích"}
              title={isFavorite ? "Bỏ thích" : "Thêm vào mẫu đã thích"}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
            </button>
          </div>
        </div>

        {/* Ten SP - 2 dong max */}
        <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug mb-1.5 min-h-[3rem] md:min-h-[3.5rem]">
          {sp.tenSP}
        </h3>

        {/* Mo ta ngan (ghi chu) */}
        {sp.ghiChu && (
          <p className="text-[11px] text-slate-500 line-clamp-1 mb-2 italic" title={sp.ghiChu}>
            {sp.ghiChu}
          </p>
        )}

        {/* === TÓM TẮT: Tổng tồn kho + danh sách màu/SKU (bấm để xem chi tiết) === */}
        {sp.dsMau && sp.dsMau.length > 0 ? (
          <div className="mb-3">
            <div className="flex items-center gap-1.5 mb-2 text-xs">
              <Package className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-500">Tổng tồn kho:</span>
              <span className={`font-extrabold ${tongTonKho > 0 ? "text-emerald-600" : "text-slate-400"}`}>{tongTonKho}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sp.dsMau.map((mau, idx) => {
                const dangMo = mauMoRong === mau.ten;
                const mauNorm = (mau.ten || "").trim().toLowerCase();
                let tonMau = tonKhoTheoMau?.[mau.ten];
                if (!tonMau && tonKhoTheoMau) {
                  const entry = Object.entries(tonKhoTheoMau).find(([k]) => k.trim().toLowerCase() === mauNorm);
                  if (entry) tonMau = entry[1];
                }
                let tongMau = (Array.isArray(tonMau) ? tonMau : []).reduce((s, x) => s + (x.sl || 0), 0);
                if (tongMau === 0 && mau.soLuongKho !== undefined && Number(mau.soLuongKho) > 0) {
                  tongMau = Number(mau.soLuongKho);
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setMauMoRong(dangMo ? null : mau.ten); }}
                    className={`group/skuimg relative flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full border text-xs font-bold transition-colors ${dangMo ? "border-cyan-500 bg-cyan-50 text-cyan-700" : "border-slate-200 bg-white text-slate-600 hover:border-cyan-300"}`}
                    title={mau.maSKU || mau.ten}
                  >
                    {mau.img ? (
                      <>
                        <img src={mau.img} alt={mau.ten} loading="lazy" decoding="async" className="w-5 h-5 rounded-full object-cover border border-slate-200" />
                        <div className="pointer-events-none absolute bottom-full left-1/2 z-[9999] mb-2 hidden -translate-x-1/2 rounded-2xl border-[6px] border-white bg-white p-2 shadow-[0_20px_50px_rgba(0,0,0,0.3)] group-hover/skuimg:block">
                          <img src={mau.img} alt={`Xem trước màu ${mau.ten}`} loading="lazy" decoding="async" className="h-48 w-48 max-w-none rounded-xl object-contain bg-slate-50" />
                        </div>
                      </>
                    ) : (
                      <span
                        className="w-5 h-5 rounded-full border border-slate-200 shrink-0"
                        style={{ background: mau.ten === "Đen" ? "#1f2937" : mau.ten === "Trắng" ? "#f9fafb" : mau.ten?.toLowerCase().includes("xanh") ? "#0891b2" : mau.ten?.toLowerCase().includes("đỏ") || mau.ten?.toLowerCase().includes("hồng") ? "#ec4899" : mau.ten?.toLowerCase().includes("vàng") || mau.ten?.toLowerCase().includes("be") ? "#f59e0b" : "#9ca3af" }}
                      />
                    )}
                    <span className="truncate max-w-[100px]">{mau.ten} {mau.maSKU ? `(${mau.maSKU})` : ""}</span>
                    <span className={`font-normal ${tongMau === 0 ? "text-rose-500" : "text-slate-400"}`}>
                      · {tongMau === 0 ? "Hết hàng" : tongMau}
                    </span>
                    <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${dangMo ? "rotate-180" : ""}`} />
                  </button>
                );
              })}
            </div>

            {/* Chi tiết size + tỉ lệ + SL thật của màu vừa bấm */}
            {mauMoRong && (() => {
              const mau = sp.dsMau!.find((m) => m.ten === mauMoRong);
              if (!mau) return null;
              const mauNorm = (mau.ten || "").trim().toLowerCase();
              let tonMau = tonKhoTheoMau?.[mau.ten];
              if (!tonMau && tonKhoTheoMau) {
                const entry = Object.entries(tonKhoTheoMau).find(([k]) => k.trim().toLowerCase() === mauNorm);
                if (entry) tonMau = entry[1];
              }
              const sizes = sp.bangSize?.sizes || [];
              const tonList = tonMau || [];
              return (
                <div className="mt-2 p-2 rounded-lg border border-cyan-200 bg-cyan-50/50">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-bold text-cyan-800 uppercase">{mau.ten}{mau.maSKU ? ` · ${mau.maSKU}` : ""}</span>
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {sizes.map((s, i) => {
                      const ratio = sp.bangSize?.ratios[i] || parseInt(sp.tiLeSize?.split(":")?.[i] || "0") || 0;
                      const sl = tonList.find((x) => x.size === s)?.sl ?? 0;
                      return (
                        <div key={s} className="flex flex-col items-center shrink-0 min-w-[36px]" onClick={(e) => e.stopPropagation()}>
                          <span className="w-full px-1 py-1 text-xs font-bold rounded-t bg-slate-100 text-slate-600 border border-b-0 border-slate-200 text-center">{s}</span>
                          <span className="w-full px-1 py-1 text-xs font-extrabold bg-white text-cyan-600 border border-slate-200 text-center" title="Tỉ lệ">{ratio}</span>
                          <span className={`w-full px-1 py-1 text-xs font-bold border border-t-0 border-slate-200 rounded-b text-center ${sl > 0 ? "bg-emerald-50 text-emerald-600" : "bg-slate-50 text-slate-400"}`} title="Tồn kho thật">{sl}</span>
                        </div>
                      );
                    })}
                  </div>
                  
                  {/* BỘ ẢNH CHI TIẾT (GALLERY) */}
                  {mau.hinhAnhChiTiet && mau.hinhAnhChiTiet.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-cyan-200/50">
                      <div className="flex items-center gap-1 mb-1.5">
                        <Sparkles className="w-3 h-3 text-cyan-500" />
                        <span className="text-[10px] font-bold text-cyan-700 uppercase">Ảnh chi tiết ({mau.hinhAnhChiTiet.length})</span>
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {mau.hinhAnhChiTiet.map((imgUrl, idx) => (
                          <div key={idx} className="group/gal relative shrink-0" onClick={(e) => e.stopPropagation()}>
                            <img 
                              src={imgUrl} 
                              alt={`${mau.ten} - Ảnh ${idx + 1}`} 
                              loading="lazy" 
                              decoding="async" 
                              className="w-11 h-14 object-cover rounded border border-cyan-100 hover:border-cyan-400 transition-colors shadow-sm cursor-pointer" 
                            />
                            {/* Hover preview */}
                            <div className="pointer-events-none absolute bottom-full left-1/2 z-[9999] mb-2 hidden -translate-x-1/2 rounded-xl border-[4px] border-white bg-white p-1.5 shadow-[0_15px_40px_rgba(0,0,0,0.4)] group-hover/gal:block">
                              <img 
                                src={imgUrl} 
                                alt={`Xem lớn - Ảnh ${idx + 1}`} 
                                loading="lazy" 
                                decoding="async" 
                                className="h-64 w-64 max-w-none rounded-lg object-contain bg-slate-50" 
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        ) : (
          <div className="mb-3">
            <div className="flex flex-wrap gap-1.5">
              {(sp.bangSize?.sizes || []).slice(0, 5).map((s, i) => (
                <div key={i} className="flex flex-col items-center">
                  <span className="min-w-[32px] px-1 py-1 text-[11px] font-bold rounded-t bg-slate-100 text-slate-600 border border-b-0 border-slate-200 text-center">
                    {s}
                  </span>
                  <span className="min-w-[32px] px-1 py-0.5 text-[11px] font-extrabold bg-cyan-50 text-cyan-600 border border-slate-200 text-center" title="Tỉ lệ">
                    {sp.bangSize?.ratios[i] || sp.tiLeSize?.split(":")?.[i] || 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === Row: Chat lieu + NCC (2 dong nho) === */}
        <div className="space-y-0.5 mb-2 text-[10px] text-slate-500">
          {sp.chatLieu && (
            <div className="flex items-center gap-1 line-clamp-1" title={sp.chatLieu}>
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">{sp.chatLieu}</span>
            </div>
          )}
          {sp.ncc && (
            <div className="flex items-center gap-1 line-clamp-1" title={sp.ncc}>
              <Building2 className="w-3 h-3 shrink-0" />
              <span className="truncate">NCC: {sp.ncc}</span>
            </div>
          )}
        </div>

        {/* === Row: Da ban + Luot xem (social proof) === */}
        {(daBan > 0 || luotXem > 0) && (
          <div className="flex items-center gap-2 mb-2 text-[10px] text-slate-500">
            {daBan > 0 && (
              <div className="flex items-center gap-0.5" title={`Đã bán ${daBan} sản phẩm`}>
                <Package className="w-3 h-3" />
                <span className="font-semibold text-slate-700">{formatNumber(daBan)}</span>
                <span>đã bán</span>
              </div>
            )}
            {luotXem > 0 && (
              <>
                <span>•</span>
                <div className="flex items-center gap-0.5" title={`${luotXem} lượt xem`}>
                  <Eye className="w-3 h-3" />
                  <span className="font-semibold text-slate-700">{formatNumber(luotXem)}</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* === Rating (neu co) === */}
        {rating > 0 && (
          <div className="flex items-center gap-1 mb-2">
            <div className="flex items-center">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`w-3.5 h-3.5 ${star <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                />
              ))}
            </div>
            <span className="text-xs font-bold text-slate-700">{rating.toFixed(1)}</span>
          </div>
        )}

        {/* === Interactive Price Chips === */}
        <div className="flex flex-wrap gap-1 mb-2">
          <PriceChip label="Bán lẻ" price={sp.giaBanLe} />
          <PriceChip label="Bán sỉ" price={sp.giaBanSi} />
          <PriceChip label="Bán lô" price={sp.giaBanLo} />
          <PriceChip label="TikTok" price={sp.giaTikTok} />
          <PriceChip label="Shopee" price={sp.giaShopee} />
        </div>

        {/* === Gia ban + Gia von === */}
        <div className="mt-auto mb-3 pt-2 border-t border-slate-100">
          {hasPrice ? (
            <>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">{priceLabel}</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-base md:text-lg font-extrabold text-cyan-700 dark:text-cyan-300">
                    {formatVNDShort(displayPrice)}
                  </span>
                  <span className="text-[10px] md:text-xs text-slate-400">VNĐ</span>
                </div>
              </div>
              {sp.giaVonDuKien > 0 && (
                <div className="text-[10px] md:text-xs text-slate-400 line-through opacity-70 mt-0.5">
                  Vốn: {formatVNDShort(sp.giaVonDuKien)}
                  {displayPrice > 0 && sp.giaVonDuKien > 0 && (
                    <span className="ml-1.5 text-emerald-600 font-bold">
                      +{Math.round(((displayPrice - sp.giaVonDuKien) / sp.giaVonDuKien) * 100)}%
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            // Chua co gia - hien thi "Lien he"
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-1 rounded">
                📞 Liên hệ báo giá
              </span>
            </div>
          )}
        </div>

        {/* === 3 NUT CTA === */}
        <div className="flex gap-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAddToCart?.(sp);
            }}
            disabled={trangThai === "het-hang" || trangThai === "ngung-kinh-doanh"}
            className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed"
            title={trangThai === "het-hang" ? "Hết hàng" : "Thêm vào giỏ"}
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="hidden sm:inline">Giỏ Hàng</span>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onCreateOrder?.(sp);
            }}
            disabled={trangThai === "het-hang" || trangThai === "ngung-kinh-doanh"}
            className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed"
            title="Tạo đơn hàng mới"
          >
            <FileText className="w-4 h-4" />
            <span className="hidden sm:inline">Tạo Đơn</span>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onProduceOrder?.(sp);
            }}
            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed"
            title="Đặt hàng sản xuất"
          >
            <Package className="w-4 h-4" />
            <span className="hidden sm:inline">Sản Xuất</span>
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

function PriceChip({ label, price }: { label: string; price?: number }) {
  const [show, setShow] = useState(false);
  
  if (price == null || price === 0) return null; // Only show channels that have a price configured
  
  return (
    <button 
      onClick={(e) => {
        e.stopPropagation();
        setShow(!show);
      }} 
      className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-all duration-200 shadow-sm ${
        show 
          ? 'bg-amber-100 border-amber-300 text-amber-800' 
          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:border-slate-300 hover:text-slate-700'
      }`}
    >
      {label}{show ? `: ${price.toLocaleString()}đ` : ''}
    </button>
  );
}
