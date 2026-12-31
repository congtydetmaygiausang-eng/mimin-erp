"use client";

// ============================================
// Danh muc san pham - POLOMIMIN
// Redesign 2026-08-07: thu vien the card (grid 4 cols)
// ============================================

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Shirt, Sparkles, TrendingUp, X, Plus, Package, Tag, ShoppingCart, Store, RotateCcw, Send, Eye, Trash2, FileText, Factory, MessageCircle } from "lucide-react";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";
import { useDanhMucSP, type SanPham, getDeletedDanhMucSPIds, addDeletedDanhMucSPId } from "@/lib/data/danh-muc-sp-store";
import { useBangGia, enrichSanPhamListWithBangGia } from "@/lib/data/bang-gia-store";
import { LOAI_SP_LABELS, useLenhCat, type LoaiSP } from "@/lib/data/lenh-cat-store";
import { useGioHang } from "@/lib/data/gio-hang-store";
import { useDonHang } from "@/lib/data/don-hang-store";
import { toast } from "sonner";
import ProductLibraryCard from "@/components/danh-muc-sp/ProductLibraryCard";
import ProductDetailModal from "@/components/danh-muc-sp/ProductDetailModal";
import ProductFormModal from "@/components/danh-muc-sp/ProductFormModal";
import AddToCartModal from "@/components/danh-muc-sp/AddToCartModal";
import { GioHangDrawer } from "@/components/danh-muc-sp/GioHangDrawer";
import { LenhCatModal } from "@/components/LenhCatModal";
import OrderFormModal from "@/components/order-detail/OrderFormModal";
import { WholesaleRiOrderModal } from "./components/WholesaleRiOrderModal";
import { SendCatalogZaloModal } from "./components/SendCatalogZaloModal";
import { createEmptyOrder, createOrderItemFromVariant, createEmptyPayment, generateMaDH, calcOrderTotal, calcOrderQty } from "@/components/order-detail/helpers";
import { generateVariants } from "@/lib/data/product-variants";
import type { Order, OrderItem } from "@/components/order-detail/types";
import type { GioHangItem } from "@/lib/data/gio-hang-store";
import { useCustomerCart } from "@/lib/data/customer-cart-store";
import CustomerCheckoutModal from "@/components/danh-muc-sp/CustomerCheckoutModal";
import CustomerAddToCartModal from "@/components/danh-muc-sp/CustomerAddToCartModal";
import ZaloSyncModal from "@/components/danh-muc-sp/ZaloSyncModal";
import { layDanhMucKhoThanhPham, layTonKhoTheoSanPham, layTonKhoTheoSanPhamSync, layDanhMucKhoThanhPhamSync, type DanhMucKhoThanhPham, type KenhBanKho, type TonKhoTheoSanPham } from "@/lib/data/ton-kho-theo-mau";
import { useKHSX } from "@/lib/data/khsx-store";
import { useSession } from "@/components/session-provider";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { checkSupabase } from "@/lib/supabase/sync-helper";

const FILTER_TABS = [
  { id: "all", label: "Tất cả", icon: Sparkles },
  { id: "ban-le", label: "Bán lẻ", icon: Store },
  { id: "ban-si", label: "Bán sỉ", icon: Package },
  { id: "ban-lo", label: "Bán lô", icon: Package },
  { id: "tiktok", label: "TikTok", icon: Tag },
  { id: "shopee", label: "Shopee", icon: ShoppingCart },
];

const getStrictPhanLoaiKey = (phanLoai: string): SanPham["loaiSP"] => {
  if (!phanLoai) return "BoTru";
  if (Object.keys(LOAI_SP_LABELS).includes(phanLoai)) return phanLoai as SanPham["loaiSP"];

  const plLower = phanLoai.toLowerCase();
  if (plLower.includes("bộ polo") || plLower.includes("bo polo") || plLower.includes("bộ trụ") || plLower.includes("bo tru")) return "BoTru";
  if (plLower.includes("áo polo") || plLower.includes("ao polo") || plLower.includes("áo trụ") || plLower.includes("ao tru") || plLower.includes("cổ trụ") || plLower.includes("co tru")) return "AoTru";
  if (plLower.includes("bộ tròn") || plLower.includes("bộ cổ tròn") || plLower.includes("bo tron") || plLower.includes("bo co tron")) return "BoCoTron";
  if (plLower.includes("áo tròn") || plLower.includes("áo cổ tròn") || plLower.includes("cổ tròn") || plLower.includes("co tron") || plLower.includes("áo thun") || plLower.includes("áo") || plLower.includes("ao")) return "AoCoTron";
  if (plLower.includes("quần") || plLower.includes("quan")) return "Quan";
  if (plLower.includes("phụ kiện") || plLower.includes("phu kien")) return "PhuKien";

  return "BoTru";
};

export default function DanhMucSanPhamPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useSession();

  useEffect(() => {
    const zaloStatus = searchParams?.get("zalo");
    if (zaloStatus === "success") {
      toast.success("Đã kết nối Zalo OA thành công!");
      setZaloConnected(true);
      router.replace("/danh-muc-sp");
    } else if (zaloStatus === "error") {
      toast.error(`Kết nối Zalo OA thất bại: ${searchParams?.get("msg") || "Lỗi không xác định"}`);
      router.replace("/danh-muc-sp");
    }
  }, [searchParams, router]);
  const { themKHSX } = useKHSX();
  const { dsLenhCat } = useLenhCat();
  const { dsSanPham, loading, themSP, suaSP, xoaSP, refresh } = useDanhMucSP();
  const { layGia } = useBangGia();
  const { items: gioHangItems, themVaoGio, themNhieuVaoGio, capNhatSoLuong, xoaKhoiGio, xoaGio, tongSoLuong: soLuongTrongGio } = useGioHang();
  const { dsOrder, themOrder } = useDonHang();
  const dsMaDaCo = useMemo(() => dsOrder.map((o) => o.maDH), [dsOrder]);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [filterThuongHieu, setFilterThuongHieu] = useState<"all" | "Man PJ" | "Polomimin">("all");
  const [filterTonKho, setFilterTonKho] = useState<"all" | "con-hang" | "het-hang" | "dang-san-xuat">("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [wholesaleSelectMode, setWholesaleSelectMode] = useState(false);
  const [wholesaleRiProducts, setWholesaleRiProducts] = useState<SanPham[] | null>(null);
  const [showSendZaloCatalog, setShowSendZaloCatalog] = useState(false);
  const [selectedSpIds, setSelectedSpIds] = useState<string[]>([]);
  const toggleSelectSp = (id: string) => {
    setSelectedSpIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const toggleWholesaleSelectMode = () => {
    setWholesaleSelectMode((prev) => {
      if (prev) setSelectedSpIds([]);
      return !prev;
    });
  };
  const [cardLayout, setCardLayout] = useState<"large" | "medium" | "compact" | "gallery" | "table">(() => {
    if (typeof window === "undefined") return "compact";
    const saved = localStorage.getItem("mimin_danh_muc_sp_card_layout");
    if (saved === "large" || saved === "medium" || saved === "compact" || saved === "gallery" || saved === "table") return saved;
    return "compact";
  });
  const handleChangeCardLayout = (next: "large" | "medium" | "compact" | "gallery" | "table") => {
    setCardLayout(next);
    try {
      localStorage.setItem("mimin_danh_muc_sp_card_layout", next);
    } catch { /* ignore */ }
  };
  const [selectedProduct, setSelectedProduct] = useState<SanPham | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [productToEdit, setProductToEdit] = useState<SanPham | null>(null);
  const [productForCart, setProductForCart] = useState<SanPham | null>(null);
  const [productForLenhCat, setProductForLenhCat] = useState<SanPham | null>(null);
  const [productForZalo, setProductForZalo] = useState<SanPham | null>(null);
  const [zaloConnected, setZaloConnected] = useState<boolean>(false);
  const [showGioHang, setShowGioHang] = useState(false);
  const [orderFormInitial, setOrderFormInitial] = useState<Order | null>(null);
  const [orderFromCart, setOrderFromCart] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [tonKho, setTonKho] = useState<TonKhoTheoSanPham>(() => typeof window !== "undefined" ? layTonKhoTheoSanPhamSync() : {});
  const [danhMucKho, setDanhMucKho] = useState<DanhMucKhoThanhPham>(() => typeof window !== "undefined" ? layDanhMucKhoThanhPhamSync() : {});
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  // B2C Customer Cart States
  const { getTotalItems: getCustomerCartItems } = useCustomerCart();
  const [showCustomerAddToCart, setShowCustomerAddToCart] = useState<SanPham | null>(null);
  const [showCustomerCheckout, setShowCustomerCheckout] = useState(false);

  useEffect(() => {
    setMounted(true);
    fetch("/api/zalo/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { connected?: boolean }) => setZaloConnected(Boolean(d?.connected)))
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (!user?.id || !supabase) return;
    supabase.from("mau_da_thich").select("ma_sp").eq("user_id", user.id).then(({ data }) => {
      setFavoriteIds((data || []).map((row: { ma_sp: string }) => row.ma_sp));
    });
  }, [user?.id]);

  // Đồng bộ dữ liệu realtime đa thiết bị từ Supabase (san_pham + kho_thanh_pham)
  useEffect(() => {
    let cancelled = false;
    let lastSyncAt = 0;

    const fetchKhoData = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncAt < 800) return;
      lastSyncAt = now;

      void refresh();
      Promise.all([layTonKhoTheoSanPham(), layDanhMucKhoThanhPham()])
        .then(([stock, catalog]) => {
          if (cancelled) return;
          setTonKho(stock);
          setDanhMucKho(catalog);
        })
        .catch(() => {
          if (cancelled) return;
          setTonKho({});
          setDanhMucKho({});
        });
    };

    fetchKhoData(true);

    // Lắng nghe thay đổi realtime từ Supabase giữa các thiết bị (kho_thanh_pham & san_pham)
    let channel: any = null;
    let hasSubscribedOnce = false;
    if (supabase) {
      const channelName = `danh-muc-sp-cross-device-${Math.random().toString(36).slice(2, 7)}`;
      channel = supabase
        .channel(channelName)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "kho_thanh_pham" },
          () => {
            fetchKhoData(true);
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "san_pham" },
          () => {
            fetchKhoData(true);
          }
        )
        .subscribe((status: string) => {
          if (status === "SUBSCRIBED") {
            if (hasSubscribedOnce) fetchKhoData(true);
            hasSubscribedOnce = true;
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            fetchKhoData(true);
          }
        });
    }

    const handleLocalRefresh = () => fetchKhoData(true);
    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchKhoData(true);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "mimin_kho_thanh_pham_v2" || e.key === "mimin_danh_muc_v2") {
        fetchKhoData(true);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("mimin:kho-thanh-pham-changed", handleLocalRefresh);
      window.addEventListener("mimin:danh-muc-sp-changed", handleLocalRefresh);
      window.addEventListener("focus", handleVisibilityOrFocus);
      window.addEventListener("online", handleLocalRefresh);
      window.addEventListener("storage", handleStorage);
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }

    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && !cancelled) {
        fetchKhoData(false);
      }
    }, 45_000);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin:kho-thanh-pham-changed", handleLocalRefresh);
        window.removeEventListener("mimin:danh-muc-sp-changed", handleLocalRefresh);
        window.removeEventListener("focus", handleVisibilityOrFocus);
        window.removeEventListener("online", handleLocalRefresh);
        window.removeEventListener("storage", handleStorage);
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      }
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [refresh]);

  const dsDongBo = useMemo<SanPham[]>(() => {
    const deletedIds = isSupabaseEnabled && checkSupabase() ? new Set<string>() : getDeletedDanhMucSPIds();
    const map = new Map(
      (dsSanPham || [])
        .filter(sp => {
          const spId = (sp.id || "").trim().toUpperCase();
          const spMa = ((sp as any).maSP || "").trim().toUpperCase();
          return !deletedIds.has(spId) && !deletedIds.has(spMa);
        })
        .map((sp) => [sp.id, sp])
    );
    for (const item of Object.values(danhMucKho)) {
      const itemMa = (item.maSP || "").trim().toUpperCase();
      if (deletedIds.has(itemMa)) continue;
      const sizes = Array.from(new Set(item.mau.flatMap((mau) => mau.sizes.map((size) => size.size))));
      const colors = item.mau.map((mau, index) => ({
        ten: mau.ten,
        maSKU: `${item.maSP}-${String(index + 1).padStart(2, "0")}`,
        dinhMuc: 0,
        img: mau.img,
        soLuongKho: mau.sizes.reduce((sum, size) => sum + size.sl, 0),
      }));
      const current = map.get(item.maSP);
      const loaiSP = getStrictPhanLoaiKey(item.phanLoai || "");
      map.set(item.maSP, {
        ...(current || {
          id: item.maSP,
          tenSP: item.tenSP,
          loaiSP,
          giaBanDuKien: item.giaBanLe || item.giaBanSi || item.giaBanLo,
          giaVonDuKien: item.giaVon,
          tiLeSize: item.tiLeSize,
          bangSize: { sizes, ratios: sizes.map(() => 1), riSo: sizes.length || 1 },
          dsMau: colors,
          ghiChu: "Đồng bộ từ Kho thành phẩm",
          ngayTao: new Date().toISOString().slice(0, 10),
        }),
        tenSP: current?.tenSP || item.tenSP || item.maSP,
        tiLeSize: current?.tiLeSize || item.tiLeSize || "1:1:1:1",
        dsMau: (() => {
          if (current?.dsMau?.length) {
            let base = [...current.dsMau];

            // Lọc trùng trong base (đề phòng dữ liệu cũ bị lỗi duplicate)
            const uniqueBase = new Map<string, any>();
            for (const m of base) {
              const k = (m.ten || "").trim().toLowerCase();
              if (!uniqueBase.has(k)) uniqueBase.set(k, m);
            }
            base = Array.from(uniqueBase.values());

            // Đồng bộ số lượng tồn kho và ảnh từ kho thành phẩm vào từng màu (so khớp case-insensitive)
            // TUYỆT ĐỐI KHÔNG tự ý push màu lạ từ kho vào sản phẩm đã có dsMau chuẩn để tránh nhảy màu.
            colors.forEach(c => {
              const cNorm = (c.ten || "").trim().toLowerCase();
              const idx = base.findIndex(x => (x.ten || "").trim().toLowerCase() === cNorm);
              if (idx !== -1) {
                if (c.img && !base[idx].img) base[idx].img = c.img;
                base[idx].soLuongKho = c.soLuongKho;
                if (!base[idx].maSKU && c.maSKU) base[idx].maSKU = c.maSKU;
              }
            });
            return base;
          }
          return colors;
        })(),

        bangSize: (current?.bangSize && Array.isArray(current.bangSize.sizes) && current.bangSize.sizes.length)
          ? current.bangSize
          : (sizes.length ? { sizes, ratios: sizes.map(() => 1), riSo: sizes.length } : { sizes: ["L", "XL", "2XL", "3XL"], ratios: [1, 1, 1, 1], riSo: 4 }),
        giaVonDuKien: item.giaVon || current?.giaVonDuKien || 0,
        giaBanDuKien: current?.giaBanDuKien || item.giaBanLe || item.giaBanSi || item.giaBanLo || 0,
        giaBanLe: item.giaBanLe || current?.giaBanLe || 0,
        giaBanSi: item.giaBanSi || current?.giaBanSi || 0,
        giaBanLo: item.giaBanLo || current?.giaBanLo || 0,
        giaTikTok: item.giaTikTok || current?.giaTikTok || 0,
        giaShopee: item.giaShopee || current?.giaShopee || 0,
        kenhBan: item.kenhBan?.length ? item.kenhBan : (current?.kenhBan || []),
        hinhAnh: (() => {
          const inStockRealImg = colors.find(c => c.img && c.soLuongKho > 0 && !c.img.startsWith("/product-models/"))?.img;
          const anyRealImg = colors.find(c => c.img && !c.img.startsWith("/product-models/"))?.img;
          const currentRealImg = current?.hinhAnh && !current.hinhAnh.startsWith("/product-models/") ? current.hinhAnh : "";
          const itemHinhAnh = item.hinhAnh && !item.hinhAnh.startsWith("/product-models/") ? item.hinhAnh : "";
          const anyKhoImg = colors.find(c => c.img)?.img;
          const fallbackImg = current?.hinhAnh || (item.maSP ? `/product-models/${item.maSP}.png` : "");
          return inStockRealImg || anyRealImg || currentRealImg || itemHinhAnh || anyKhoImg || fallbackImg;
        })(),
      });
    }

    const result = Array.from(map.values());

    return enrichSanPhamListWithBangGia(result, layGia);
  }, [dsSanPham, danhMucKho, layGia]);

  // === MẪU ĐANG SẢN XUẤT: Hiển thị ĐỦ 1 dòng / 1 lệnh cắt (từ ngày 01 tháng hiện tại), mã SP có thể trùng nhưng mỗi lệnh cắt hiện riêng kèm nguyên bộ ảnh ===
  const dsMauDangSanXuat = useMemo<SanPham[]>(() => {
    const now = new Date();
    const monthStartIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    const existingByCode = new Map<string, SanPham>();
    for (const sp of dsDongBo) {
      const k = String(sp.maSP || sp.id || "").trim().toUpperCase();
      if (k) existingByCode.set(k, sp);
    }

    const fromDay1 = (dsLenhCat || [])
      .filter((lc) => {
        if (lc.daAn) return false;
        const d = String(lc.ngayTao || "").slice(0, 10);
        return d >= monthStartIso;
      })
      .sort((a, b) => {
        const cmpDate = String(b.ngayTao || "").localeCompare(String(a.ngayTao || ""));
        if (cmpDate !== 0) return cmpDate;
        return String(b.id || "").localeCompare(String(a.id || ""));
      });

    const list: SanPham[] = [];

    for (const lc of fromDay1) {
      const rawCode = String(lc.maSP || lc.id || "").trim();
      if (!rawCode) continue;
      const codeKey = rawCode.toUpperCase();
      const existingSP = existingByCode.get(codeKey);

      const dsMau: SanPham["dsMau"] = (lc.dsMau || []).map((m) => {
        const rec = m as unknown as Record<string, unknown>;
        const ten = String(m.ten || rec.mau || "Mặc định").trim();
        const imgAo = String(m.img || "").trim();
        const imgQuan = String(rec.imgQuan || "").trim();
        const extraImgs = [imgAo, imgQuan].filter(Boolean);
        const primaryImg = imgAo || imgQuan || "";
        return {
          ten,
          maSKU: String(m.maSKU || m.maVai || ten),
          dinhMuc: Number(m.dinhMuc || 0),
          img: primaryImg,
          hinhAnhChiTiet: extraImgs.length > 0 ? extraImgs : undefined,
          soLuongKho: Number(m.slDuKien || 0),
        };
      });

      const coverImg =
        dsMau.find((x) => Boolean(x.img))?.img ||
        existingSP?.hinhAnh ||
        "";

      const isManPj =
        codeKey.startsWith("PJ") ||
        codeKey.startsWith("BPJ") ||
        codeKey.startsWith("TPJ") ||
        String(lc.tenSP || "").toUpperCase().includes("MANPJ");

      const sizeParts = String(lc.tiLeSize || "1:2:2:2:1")
        .split(":")
        .map((n) => Math.max(1, Number(n) || 1));
      const defaultSizes = sizeParts.length === 4 ? ["L", "XL", "2XL", "3XL"] : ["S", "M", "L", "XL", "XXL"];

      const lcNote = `Lệnh ${lc.id} (${lc.ngayTao || ""}) · SL: ${(Number(lc.tongSL) || 0).toLocaleString("vi-VN")} SP`;

      list.push({
        ...(existingSP || {}),
        // Dùng lc.id làm khóa duy nhất để 2 lệnh cắt cùng mã SP (VD: TINA 09) vẫn hiển thị đủ cả 2
        id: lc.id,
        maSP: rawCode,
        tenSP: lc.tenSP || existingSP?.tenSP || rawCode,
        loaiSP: getStrictPhanLoaiKey(lc.loaiSP || existingSP?.loaiSP || ""),
        giaBanDuKien: existingSP?.giaBanDuKien || 0,
        giaVonDuKien: existingSP?.giaVonDuKien || 0,
        giaBanLe: existingSP?.giaBanLe || 0,
        giaBanSi: existingSP?.giaBanSi || 0,
        giaBanLo: existingSP?.giaBanLo || 0,
        giaTikTok: existingSP?.giaTikTok || 0,
        giaShopee: existingSP?.giaShopee || 0,
        kenhBan: existingSP?.kenhBan || [],
        tiLeSize: lc.tiLeSize || existingSP?.tiLeSize || "1:2:2:2:1",
        bangSize: existingSP?.bangSize || {
          sizes: defaultSizes.slice(0, sizeParts.length),
          ratios: sizeParts,
          riSo: sizeParts.reduce((a, b) => a + b, 0),
        },
        dsMau,
        hinhAnh: coverImg,
        thuongHieu: existingSP?.thuongHieu || (isManPj ? "Man PJ" : "Polomimin"),
        trangThai: "sap-ve",
        ghiChu: lcNote,
        ngayTao: lc.ngayTao || monthStartIso,
      });
    }

    return enrichSanPhamListWithBangGia(list, layGia);
  }, [dsLenhCat, dsDongBo, layGia]);

  const filtered = useMemo(() => {
    let result = filterTonKho === "dang-san-xuat" ? dsMauDangSanXuat : dsDongBo;
    if (search) {
      const searchLower = search.toLowerCase().trim();
      const predefinedMap: Record<string, string> = {
        "áo trụ": "AoTru",
        "áo cổ tròn": "AoCoTron",
        "bộ trụ": "BoTru",
        "bộ cổ tròn": "BoCoTron",
        "quần": "Quan",
        "phụ kiện": "PhuKien",
      };

      if (predefinedMap[searchLower]) {
        const exactLoai = predefinedMap[searchLower];
        result = result.filter(sp => sp.loaiSP === exactLoai);
      } else {
        const rawSearchNoAccent = search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const qTokensNoAccent = rawSearchNoAccent.split(/\s+/);

        result = result.filter((sp) => {
          const id = (sp.id || "").toLowerCase();
          const maSp = (sp.maSP || "").toLowerCase();
          const tenNoAccent = (sp.tenSP || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
          const loai = LOAI_SP_LABELS[sp.loaiSP as LoaiSP] || "";
          const loaiNoAccent = loai.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

          if (id.startsWith(rawSearchNoAccent) || maSp.startsWith(rawSearchNoAccent)) return true;
          if (id.includes(rawSearchNoAccent) || maSp.includes(rawSearchNoAccent) || tenNoAccent.includes(rawSearchNoAccent) || loaiNoAccent.includes(rawSearchNoAccent)) return true;

          return qTokensNoAccent.every(token => id.includes(token) || maSp.includes(token) || tenNoAccent.includes(token) || loaiNoAccent.includes(token));
        });
      }
    }
    if (activeFilter !== "all") {
      result = result.filter((sp) => {
        // Return true if explicitly in kenhBan array
        if (sp.kenhBan?.includes(activeFilter as KenhBanKho)) return true;

        // OR return true if it has a price configured for this channel
        switch (activeFilter) {
          case "ban-le": return (sp.giaBanLe && sp.giaBanLe > 0) || (sp.giaBanDuKien && sp.giaBanDuKien > 0);
          case "ban-si": return (sp.giaBanSi && sp.giaBanSi > 0) || (sp.giaBanDuKien && sp.giaBanDuKien > 0);
          case "ban-lo": return (sp.giaBanLo && sp.giaBanLo > 0) || (sp.giaBanDuKien && sp.giaBanDuKien > 0);
          case "tiktok": return (sp.giaTikTok && sp.giaTikTok > 0) || (sp.giaBanDuKien && sp.giaBanDuKien > 0);
          case "shopee": return (sp.giaShopee && sp.giaShopee > 0) || (sp.giaBanDuKien && sp.giaBanDuKien > 0);
          default: return true;
        }
      });
    }

    // Lọc theo thương hiệu: Man PJ | Polomimin
    if (filterThuongHieu !== "all") {
      result = result.filter((sp) => {
        const th = sp.thuongHieu || (sp.ncc === "Man PJ" || sp.ncc === "Polomimin" ? sp.ncc : ((sp.id || "").toUpperCase().includes("BPJ") || (sp.tenSP || "").toUpperCase().includes("MANPJ") ? "Man PJ" : "Polomimin"));
        return th === filterThuongHieu;
      });
    }

    // Lọc theo trạng thái tồn kho: Còn hàng | Hết hàng (riêng tab Mẫu Đang Sản Xuất đã dùng nguồn dsMauDangSanXuat)
    if (filterTonKho !== "all" && filterTonKho !== "dang-san-xuat") {
      result = result.filter((sp) => {
        const tonMau = tonKho[sp.id] || (sp.maSP ? tonKho[sp.maSP] : undefined) || (sp.id ? tonKho[sp.id.toUpperCase()] : undefined);
        let totalStock = 0;
        if (tonMau) {
          totalStock = Object.values(tonMau).reduce((sum, list) => sum + (list || []).reduce((s, row) => s + (row.sl || 0), 0), 0);
        } else if (sp.dsMau && sp.dsMau.length > 0) {
          totalStock = sp.dsMau.reduce((s, m) => s + (Number(m.soLuongKho) || 0), 0);
        }
        const isConHang = totalStock > 0 && sp.trangThai !== "het-hang" && sp.trangThai !== "ngung-kinh-doanh";
        return filterTonKho === "con-hang" ? isConHang : !isConHang;
      });
    }
    // Sort by created date first (stably, ignoring edits so items don't jump around)
    result.sort((a, b) => {
      // Priority: prefix match on ID when searching
      if (search) {
        const rawSearchNoAccent = search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const idA = (a.id || "").toLowerCase();
        const idB = (b.id || "").toLowerCase();
        const startsA = idA.startsWith(rawSearchNoAccent) ? 1 : 0;
        const startsB = idB.startsWith(rawSearchNoAccent) ? 1 : 0;
        if (startsA !== startsB) {
          return startsB - startsA; // 1 comes before 0
        }
      }

      const dateA = a.ngayTao || "";
      const dateB = b.ngayTao || "";
      if (dateA === dateB) {
        return (b.id || "").localeCompare(a.id || "");
      }
      return dateB.localeCompare(dateA);
    });
    return result;
  }, [dsDongBo, dsMauDangSanXuat, search, activeFilter, filterThuongHieu, filterTonKho, tonKho]);

  // === HANDLERS (3 CTA buttons) ===
  const handleAddToCart = (sp: SanPham) => {
    // For Internal Admin, it was: themVaoGio(sp); toast...
    // Now we open Customer AddToCart Modal
    setShowCustomerAddToCart(sp);
  };

  const handleConfirmAddToCart = (data: {
    mode: "si" | "le",
    mau: string,
    ri?: number,
    sizes?: Record<string, number>,
    khachHang: string,
    thue: number,
    thanhToan: "tien-mat" | "cong-no",
    inPhieu: boolean,
    xuatHD: boolean,
    donGia?: number
  }) => {
    if (!productForCart) return;
    const sp = productForCart;
    const variants = generateVariants(sp.id, sp.dsMau || [], sp.bangSize);
    const colorVariants = variants.filter(v => (v.mauTen === data.mau || (v.mauTen === undefined && sp.dsMau?.[0]?.ten === data.mau)));

    const newItems: OrderItem[] = [];
    const unitPrice = data.donGia ?? (data.mode === "si" ? (sp.giaBanSi || sp.giaBanDuKien) : (sp.giaBanLe || sp.giaBanDuKien));

    if (data.mode === "si" && data.ri) {
      const ratios = sp.bangSize?.ratios || [];
      sp.bangSize?.sizes.forEach((s, idx) => {
        const variant = colorVariants.find(v => v.size === s);
        const qty = (ratios[idx] || 0) * data.ri!;
        if (qty > 0 && variant) {
          const oi = createOrderItemFromVariant({
            spId: sp.id,
            spTen: sp.tenSP,
            mauCode: variant.mauCode,
            mauTen: variant.mauTen || data.mau,
            mauImg: variant.img,
            size: variant.size,
            sku: variant.maSKU,
            donGia: unitPrice,
          });
          oi.soLuong = qty;
          oi.thanhTien = oi.soLuong * oi.donGia;
          newItems.push(oi);
        }
      });
    } else if (data.mode === "le" && data.sizes) {
      Object.entries(data.sizes).forEach(([s, qty]) => {
        if (qty > 0) {
          const variant = colorVariants.find(v => v.size === s);
          if (variant) {
            const oi = createOrderItemFromVariant({
              spId: sp.id,
              spTen: sp.tenSP,
              mauCode: variant.mauCode,
              mauTen: variant.mauTen || data.mau,
              mauImg: variant.img,
              size: variant.size,
              sku: variant.maSKU,
              donGia: unitPrice,
            });
            oi.soLuong = qty;
            oi.thanhTien = oi.soLuong * oi.donGia;
            newItems.push(oi);
          }
        }
      });
    }

    if (newItems.length > 0) {
      const newOrder = createEmptyOrder(dsMaDaCo);
      newOrder.khachHang = data.khachHang;
      newOrder.loaiDonHang = data.mode === "si" ? "ban-si" : "ban-le";
      newOrder.items = newItems;

      const subtotal = calcOrderTotal(newItems);
      const total = subtotal + (subtotal * data.thue / 100);

      newOrder.soLuong = calcOrderQty(newItems);
      newOrder.thanhTien = total;
      newOrder.trangThaiThanhToan = data.thanhToan === "tien-mat" ? "thanh-toan-du" : "chua-thanh-toan";

      if (data.thanhToan === "tien-mat") {
        const pm = createEmptyPayment("tien-mat");
        pm.soTien = total;
        newOrder.payments = [pm];
      }

      themOrder(newOrder);

      let msg = `Đã tạo thành công đơn hàng ${newOrder.maDH}.`;
      if (data.inPhieu) msg += " Đang kết nối máy in...";
      if (data.xuatHD) msg += " Đã gọi API xuất hoá đơn điện tử thành công!";

      toast.success(msg, { duration: 5000 });
    }

    setProductForCart(null);
  };

  // Tạo 1 đơn hàng chỉ với đúng SP này (biến thể đầu tiên) - mở OrderFormModal
  // ở chế độ Bán sỉ (nhập số lượng theo bảng size × màu) - bán lẻ thì đi qua
  // Giỏ hàng, bán sỉ thì tạo đơn hàng thẳng.
  const openQuickOrder = (sp: SanPham) => {
    const variants = generateVariants(sp.id, sp.dsMau || [], sp.bangSize);
    const first = variants[0];
    const order = createEmptyOrder();
    order.loaiDonHang = "ban-si";
    order.items = [
      createOrderItemFromVariant({
        spId: sp.id,
        spTen: sp.tenSP,
        mauCode: first?.mauCode,
        mauTen: first?.mauTen || sp.dsMau?.[0]?.ten,
        mauImg: first?.img || sp.dsMau?.[0]?.img,
        size: first?.size,
        sku: first?.maSKU,
        donGia: sp.giaBanSi || sp.giaBanLe || sp.giaBanDuKien || 0,
      }),
    ];
    setOrderFromCart(false);
    setOrderFormInitial(order);
  };
  const handleCreateOrder = (sp: SanPham) => {
    // Gọi Quick Checkout modal -> đổi lại dùng setProductForCart
    setProductForCart(sp);
  };
  const handleProduceOrder = (sp: SanPham) => {
    const today = new Date();
    const deadline = new Date(today);
    deadline.setDate(deadline.getDate() + 14);
    const created = themKHSX({
      maKHSX: `KHSX-${today.getFullYear()}-${String(Date.now()).slice(-6)}`,
      maSP: sp.id,
      tenSP: sp.tenSP,
      loaiSP: sp.loaiSP,
      tiLeSize: sp.tiLeSize,
      dsMau: (sp.dsMau || []).map((mau) => ({
        ten: mau.ten,
        maSKU: mau.maSKU,
        maVai: "",
        dinhMuc: mau.dinhMuc || 0,
        slDuKien: 0,
        ghiChu: "",
        img: mau.img || "",
        imgQuan: (mau as any).imgQuan || "",
        phanBoSize: (sp.bangSize?.sizes || []).map((size: string) => ({ size, sl: 0 })),
      })),
      tuan: "",
      tuNgay: today.toISOString().slice(0, 10),
      denNgay: deadline.toISOString().slice(0, 10),
      sanPham: sp.tenSP,
      loai: sp.loaiSP.startsWith("Ao") ? "Áo" : sp.loaiSP === "PhuKien" ? "Phụ kiện" : "Bộ",
      soLuong: sp.dsMau?.length || 1,
      daHoanThanh: 0,
      xuongPhuTrach: "Tổ cắt",
      trangThai: "Lên kế hoạch",
      ghiChu: `Tạo từ Danh mục sản phẩm bởi ${user?.name || "Người dùng"} lúc ${today.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ngày ${today.toLocaleDateString("vi-VN")} – vui lòng cập nhật số lượng kế hoạch`,
    }, user as any);
    toast.success(`Đã chuyển ${sp.id} vào kế hoạch`);
    localStorage.setItem("mimin_auto_tao_lenh_cat_khsx_id", created.id);
    router.push("/ke-hoach-san-xuat");
  };

  const handleFavorite = async (sp: SanPham) => {
    if (!user?.id || !supabase) {
      toast.error("Vui lòng đăng nhập để lưu mẫu yêu thích");
      return;
    }
    const { data: existing, error: lookupError } = await supabase
      .from("mau_da_thich")
      .select("id")
      .eq("user_id", user.id)
      .eq("ma_sp", sp.id)
      .maybeSingle();
    if (lookupError) {
      toast.error(`Không lưu được mẫu yêu thích: ${lookupError.message}`);
      return;
    }
    if (existing) {
      const { error } = await supabase.from("mau_da_thich").delete().eq("user_id", user.id).eq("ma_sp", sp.id);
      if (error) {
        toast.error(`Không bỏ thích được: ${error.message}`);
        return;
      }
      setFavoriteIds((ids) => ids.filter((id) => id !== sp.id));
      toast.success(`Đã bỏ thích "${sp.tenSP}"`);
      return;
    }
    const { error } = await supabase.from("mau_da_thich").insert({ id: crypto.randomUUID(), user_id: user.id, ma_sp: sp.id });
    if (error) {
      toast.error(`Không lưu được mẫu yêu thích: ${error.message}`);
      return;
    }
    setFavoriteIds((ids) => ids.includes(sp.id) ? ids : [...ids, sp.id]);
    toast.success(`Đã thêm "${sp.tenSP}" vào Mẫu đã thích`);
  };

  // Chốt giỏ hàng -> đơn hàng nháp, mở OrderFormModal để hoàn tất khách hàng/thanh toán
  const handleCheckoutGioHang = () => {
    if (gioHangItems.length === 0) return;
    const order = createEmptyOrder();
    order.items = gioHangItems.map((it) =>
      createOrderItemFromVariant({
        spId: it.spId,
        spTen: it.spTen,
        mauCode: it.mauCode,
        mauTen: it.mauTen,
        mauImg: (it as any).mauImg || (it as any).hinhAnh,
        size: it.size,
        sku: it.sku,
        donGia: it.donGia,
      })
    ).map((item, idx) => ({ ...item, soLuong: gioHangItems[idx].soLuong, thanhTien: gioHangItems[idx].soLuong * gioHangItems[idx].donGia }));
    setOrderFromCart(true);
    setOrderFormInitial(order);
    setShowGioHang(false);
  };

  const handleCreateOrderFromSelected = () => {
    const picked = dsSanPham.filter((sp) => selectedSpIds.includes(sp.id));
    if (picked.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 sản phẩm để tạo đơn hàng");
      return;
    }
    if (wholesaleSelectMode) {
      setWholesaleRiProducts(picked);
      return;
    }
    const order = createEmptyOrder();
    order.maDH = generateMaDH(dsMaDaCo);
    order.items = picked.map((sp) => {
      const firstMau = (sp.dsMau && sp.dsMau[0]) || { ten: "Mặc định", maSKU: sp.id, img: "" };
      const firstSize = (sp.bangSize?.sizes && sp.bangSize.sizes[0]) || "L";
      const media = resolveProductDisplayMedia(sp);
      const price =
        wholesaleSelectMode
          ? (sp.giaBanSi || sp.giaBanLe || sp.giaBanDuKien || 0)
          : activeFilter === "ban-le" ? (sp.giaBanLe || sp.giaBanDuKien || 0)
            : activeFilter === "ban-si" ? (sp.giaBanSi || sp.giaBanDuKien || 0)
              : activeFilter === "ban-lo" ? (sp.giaBanLo || sp.giaBanDuKien || 0)
                : activeFilter === "tiktok" ? (sp.giaTikTok || sp.giaBanDuKien || 0)
                  : activeFilter === "shopee" ? (sp.giaShopee || sp.giaBanDuKien || 0)
                    : (sp.giaBanLe || sp.giaBanSi || sp.giaBanLo || sp.giaTikTok || sp.giaShopee || sp.giaBanDuKien || 0);
      const item = createOrderItemFromVariant({
        spId: sp.id,
        spTen: sp.tenSP,
        mauCode: firstMau.maSKU || firstMau.ten || "DEFAULT",
        mauTen: firstMau.ten || "Mặc định",
        mauImg: firstMau.img || media?.coverImage || "",
        size: firstSize,
        sku: `${sp.id}-${firstMau.maSKU || firstMau.ten || "MD"}-${firstSize}`,
        donGia: price,
      });
      return { ...item, soLuong: 1, thanhTien: price };
    });
    setOrderFromCart(false);
    setOrderFormInitial(order);
  };

  const handleSaveOrderForm = (order: Order) => {
    themOrder(order);
    toast.success(`Đã tạo đơn hàng: ${order.maDH}`);
    if (orderFromCart) xoaGio();
    setSelectedSpIds([]);
    setWholesaleSelectMode(false);
    setOrderFormInitial(null);
    setOrderFromCart(false);
  };

  const handleEditProduct = (sp: SanPham) => {
    setSelectedProduct(null);
    setProductToEdit(sp);
    setShowProductForm(true);
  };

  const handleDeleteProduct = (sp: SanPham) => {
    if (confirm(`Bạn có chắc muốn xóa sản phẩm ${sp.tenSP}? Sản phẩm sẽ được xóa khỏi Danh mục và Kho thành phẩm.`)) {
      if (xoaSP) {
        addDeletedDanhMucSPId(sp.id, (sp as any).maSP || "", sp.tenSP || "");
        xoaSP(sp.id, user);
        if (sp.maSP && sp.maSP !== sp.id) xoaSP(sp.maSP, user);
        if (sp.tenSP) xoaSP(sp.tenSP, user);
        setDanhMucKho(prev => {
          const newDMK = { ...prev };
          delete newDMK[sp.id];
          if (sp.maSP) delete newDMK[sp.maSP];
          return newDMK;
        });
        setSelectedProduct(null);
        toast.success("Đã xóa sản phẩm thành công!");
      }
    }
  };

  const isSavingRef = useRef(false);

  const handleSaveProduct = async (sp: Partial<SanPham> & { oldId?: string }) => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    try {
      const oldId = (productToEdit?.id || (sp as any).oldId || "").trim().toUpperCase();
      const newId = (sp.id || "").trim().toUpperCase();
      const isExisting = Boolean(productToEdit || (oldId && dsSanPham && dsSanPham.some(p => (p.id || "").trim().toUpperCase() === oldId)));

      if (isExisting && oldId) {
        if (suaSP) {
          await suaSP(oldId, sp);
          toast.success(`Đã cập nhật sản phẩm: ${sp.tenSP || newId}`);
          if (selectedProduct && ((selectedProduct.id || "").trim().toUpperCase() === oldId || (selectedProduct.id || "").trim().toUpperCase() === newId)) {
            setSelectedProduct({ ...selectedProduct, ...sp, id: newId } as SanPham);
          }
        }
      } else if (themSP) {
        await themSP(sp as SanPham);
        toast.success(`Đã tạo sản phẩm mới: ${sp.tenSP || newId}`);
      }

      // Cập nhật ngay dữ liệu kho vào state để hiển thị chính xác số tồn vừa chỉnh sửa
      try {
        const [stock, catalog] = await Promise.all([layTonKhoTheoSanPham(), layDanhMucKhoThanhPham()]);
        setTonKho(stock);
        setDanhMucKho(catalog);
      } catch { }

      setShowProductForm(false);
      setProductToEdit(null);
    } catch (err: any) {
      console.error("Lỗi khi lưu sản phẩm:", err);
      toast.error(`Lỗi khi lưu: ${err?.message || "Vui lòng thử lại"}`);
    } finally {
      isSavingRef.current = false;
    }
  };

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#B8CFD6] via-[#C9DCE2] to-[#DCE8EC] -m-4 md:-m-6 p-4 md:p-6 w-[calc(100%+2rem)] md:w-[calc(100%+3rem)] max-w-[calc(100%+2rem)] md:max-w-[calc(100%+3rem)] overflow-x-hidden">
      {/* === HEADER (BỐ CỤC GỌN & PHỐI MÀU ICE-SLATE / DEEP TEAL) === */}
      <div className="w-full px-2 md:px-6 mb-4">
        <div className="bg-[#F8FBFC]/95 backdrop-blur-md rounded-2xl border border-[#BBD0D7] shadow-[0_14px_38px_-14px_rgba(27,64,70,0.22)] p-3.5 md:p-4 text-[#111827]">
        {/* Hàng 1: Tiêu đề + Tìm kiếm + Nút thao tác */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E3EDF0]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#234E54] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Shirt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg md:text-xl font-extrabold text-[#111827] tracking-tight">
                  Danh mục Sản phẩm
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-[#E6F0F3] text-[#1B4046] border border-[#C8DCE2] text-xs font-bold">
                  {filtered.length} sản phẩm
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#234E54]/10 text-[#1B4046] border border-[#234E54]/20 text-[10px] font-bold rounded-full uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 bg-[#234E54] rounded-full animate-pulse" />
                  Live Supabase
                </span>
              </div>
              <p className="text-[#4A656B] text-xs font-medium flex items-center gap-1.5 mt-0.5 truncate">
                <Sparkles className="w-3.5 h-3.5 text-[#234E54] shrink-0" />
                POLOMIMIN · Hơn 10.000+ khách hàng đã tin dùng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-64 lg:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#4A656B]" />
              <input
                type="text"
                placeholder="Tìm theo mã hoặc tên sản phẩm..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#C8DCE2] bg-white text-[#111827] placeholder:text-[#6B848A] text-xs md:text-sm focus:ring-2 focus:ring-[#234E54]/20 focus:border-[#234E54] outline-none transition"
              />
            </div>

            <button
              onClick={() => setShowCustomerCheckout(true)}
              className="relative flex items-center justify-center gap-1.5 px-3 py-2 bg-[#E8F1F4] hover:bg-[#DCE8EC] text-[#111827] border border-[#C8DCE2] font-bold rounded-xl transition-colors whitespace-nowrap text-xs cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 text-[#234E54]" /> Giỏ hàng
              {getCustomerCartItems() > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow">
                  {getCustomerCartItems()}
                </span>
              )}
            </button>

            <button
              onClick={() => setShowProductForm(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#111827] hover:bg-[#1F2937] text-white font-bold rounded-xl shadow-xs transition-colors whitespace-nowrap text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tạo Mới
            </button>

            <a
              href="/api/zalo/connect"
              className={`flex items-center justify-center gap-1.5 px-3 py-2 font-bold rounded-xl border transition-colors whitespace-nowrap text-xs ${
                zaloConnected
                  ? "bg-[#234E54]/10 hover:bg-[#234E54]/15 text-[#1B4046] border-[#234E54]/25"
                  : "bg-[#E8F1F4] hover:bg-[#DCE8EC] text-[#1B4046] border-[#C8DCE2]"
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              {zaloConnected ? "Zalo OA: Đã kết nối" : "Kết Nối Zalo OA"}
            </a>
          </div>
        </div>

        {/* Hàng 2: Kênh bán + Gợi ý nhanh */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 py-2.5 border-b border-[#E3EDF0]">
          <div className="flex items-center gap-1 bg-[#E8F1F4] p-1 rounded-xl border border-[#D4E3E7] overflow-x-auto no-scrollbar tab-scroll-mobile">
            {FILTER_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#234E54] text-white shadow-xs"
                      : "text-[#355359] hover:text-[#111827] hover:bg-white/70"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile">
            {["Áo Trụ", "Áo Cổ Tròn", "Bộ Trụ", "Bộ Cổ Tròn", "Phụ Kiện"].map((tag) => (
              <button
                key={tag}
                onClick={() => setSearch(tag)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-[#234E54] text-[#355359] hover:text-white rounded-full transition-colors border border-[#C8DCE2] shrink-0 whitespace-nowrap cursor-pointer"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Hàng 3: Thương hiệu + Trạng thái + Tạo đơn sỉ + Chế độ xem */}
        <div className="flex items-center justify-between gap-2.5 flex-wrap pt-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar tab-scroll-mobile w-full lg:w-auto max-w-full">
            {/* Thương hiệu */}
            <div className="flex items-center gap-1 bg-[#E8F1F4] p-1 rounded-xl border border-[#D4E3E7] shrink-0">
              <span className="text-[11px] font-bold text-[#4A656B] px-2 uppercase tracking-wider flex items-center gap-1">
                <Tag className="w-3 h-3" /> Thương hiệu:
              </span>
              {(["all", "Man PJ", "Polomimin"] as const).map((th) => {
                const active = filterThuongHieu === th;
                return (
                  <button
                    key={th}
                    onClick={() => setFilterThuongHieu(th)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? "bg-[#111827] text-white shadow-xs"
                        : "text-[#355359] hover:text-[#111827] hover:bg-white/70"
                    }`}
                  >
                    {th === "all" ? "Tất cả" : th}
                  </button>
                );
              })}
            </div>

            {/* Trạng thái tồn kho */}
            <div className="flex items-center gap-1 bg-[#E8F1F4] p-1 rounded-xl border border-[#D4E3E7] shrink-0">
              <span className="text-[11px] font-bold text-[#4A656B] px-2 uppercase tracking-wider flex items-center gap-1">
                <Package className="w-3 h-3" /> Trạng thái:
              </span>
              {(["all", "con-hang", "het-hang"] as const).map((tt) => {
                const active = filterTonKho === tt;
                return (
                  <button
                    key={tt}
                    onClick={() => setFilterTonKho(tt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-[#111827] text-white shadow-xs"
                        : "text-[#355359] hover:text-[#111827] hover:bg-white/70"
                    }`}
                  >
                    {tt === "con-hang" && <span className="w-2 h-2 rounded-full bg-emerald-500"></span>}
                    {tt === "het-hang" && <span className="w-2 h-2 rounded-full bg-rose-500"></span>}
                    {tt === "all" ? "Tất cả" : tt === "con-hang" ? "Còn Hàng" : "Hết Hàng"}
                  </button>
                );
              })}
            </div>

            {/* Tab nổi bật: MẪU ĐANG SẢN XUẤT (Tất cả lệnh cắt từ ngày 01 + nguyên bộ hình ảnh) */}
            <button
              type="button"
              onClick={() => setFilterTonKho(filterTonKho === "dang-san-xuat" ? "all" : "dang-san-xuat")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer border shrink-0 shadow-xs ${
                filterTonKho === "dang-san-xuat"
                  ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-600 shadow-amber-500/30"
                  : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
              }`}
              title="Đồng bộ tự động nguyên bộ hình ảnh sản phẩm từ tất cả lệnh cắt từ ngày 01 tháng này"
            >
              <Factory className="w-3.5 h-3.5" />
              <span>Mẫu Đang Sản Xuất</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  filterTonKho === "dang-san-xuat"
                    ? "bg-white/25 text-white"
                    : "bg-amber-200/80 text-amber-950"
                }`}
              >
                {dsMauDangSanXuat.length}
              </span>
            </button>

            {/* Nút gửi toàn bộ bảng mẫu & số lượng qua Zalo (chọn MAN PJ / POLOMIMIN) */}
            <button
              type="button"
              onClick={() => setShowSendZaloCatalog(true)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer border border-[#0055D4] bg-gradient-to-r from-[#0068FF] to-[#0A84FF] hover:from-[#0055D4] hover:to-[#0068FF] text-white shrink-0 shadow-sm shadow-blue-500/25"
              title="Tổng hợp tất cả mẫu hiện có + số lượng tồn và gửi nhanh qua Zalo theo thương hiệu POLOMIMIN hoặc MAN PJ"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Gửi bảng mẫu Zalo</span>
            </button>

            {(filterThuongHieu !== "all" || filterTonKho !== "all" || activeFilter !== "all" || search) && (
              <button
                onClick={() => {
                  setFilterThuongHieu("all");
                  setFilterTonKho("all");
                  setActiveFilter("all");
                  setSearch("");
                }}
                className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Đặt lại lọc
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto flex-wrap">
            {/* Nút Tạo đơn hàng sỉ */}
            <button
              type="button"
              onClick={toggleWholesaleSelectMode}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                wholesaleSelectMode
                  ? "bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-400"
                  : "bg-[#234E54] hover:bg-[#1B4046] text-white border-[#1B4046]"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{wholesaleSelectMode ? "Đang chọn đơn sỉ (Huỷ)" : "Tạo đơn hàng sỉ"}</span>
            </button>

            {/* Thanh chọn chế độ xem */}
            <div
              className="flex items-center gap-0.5 bg-[#E8F1F4] p-1 rounded-xl border border-[#D4E3E7]"
              role="group"
              aria-label="Chế độ hiển thị danh mục sản phẩm"
            >
              {(
                [
                  {
                    id: "large" as const,
                    label: "Lớn",
                    title: "Xem thẻ lớn (2–3 cột)",
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="4" y="3.5" width="16" height="13.5" rx="2.5" />
                        <line x1="6.5" y1="20.5" x2="17.5" y2="20.5" />
                      </svg>
                    ),
                  },
                  {
                    id: "medium" as const,
                    label: "Vừa",
                    title: "Xem thẻ vừa (4 cột)",
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="5" y="4.5" width="14" height="11.5" rx="2.2" />
                        <line x1="5.5" y1="19.5" x2="18.5" y2="19.5" />
                      </svg>
                    ),
                  },
                  {
                    id: "compact" as const,
                    label: "Chuẩn",
                    title: "Xem tiêu chuẩn (5 cột)",
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="6" y="4" width="12" height="9.5" rx="2" />
                        <line x1="6.5" y1="17" x2="17.5" y2="17" />
                        <line x1="6.5" y1="20" x2="17.5" y2="20" />
                      </svg>
                    ),
                  },
                  {
                    id: "gallery" as const,
                    label: "Lưới",
                    title: "Xem lưới nhỏ gọn (7–8 cột)",
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
                        <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
                        <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
                        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
                      </svg>
                    ),
                  },
                  {
                    id: "table" as const,
                    label: "Bảng",
                    title: "Xem dạng danh sách bảng",
                    icon: (
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="8" y1="6" x2="20" y2="6" />
                        <line x1="8" y1="12" x2="20" y2="12" />
                        <line x1="8" y1="18" x2="20" y2="18" />
                        <circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none" />
                        <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
                        <circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none" />
                      </svg>
                    ),
                  },
                ]
              ).map((mode) => {
                const active = cardLayout === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleChangeCardLayout(mode.id)}
                    title={mode.title}
                    aria-label={mode.title}
                    aria-pressed={active}
                    className={`relative px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 text-[11px] font-bold whitespace-nowrap ${
                      active
                        ? "bg-[#234E54] text-white shadow-xs"
                        : "text-[#355359] hover:text-[#111827] hover:bg-white/70"
                    }`}
                  >
                    {mode.icon}
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* === LOADING / EMPTY === */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white/10 backdrop-blur rounded-3xl max-w-[1600px] mx-auto">
          <div className="w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin mb-4"></div>
          <div className="text-white font-semibold">Đang đồng bộ dữ liệu từ Supabase...</div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 bg-white/10 backdrop-blur rounded-3xl max-w-[1600px] mx-auto">
          <Shirt className="w-16 h-16 mx-auto text-white/40 mb-4" />
          <p className="text-white font-semibold text-lg">Không tìm thấy sản phẩm nào</p>
        </div>
      ) : cardLayout === "table" ? (
        <div className="w-full px-2 md:px-6 space-y-3">
          {/* Thanh hành động khi đang ở chế độ chọn đơn hàng sỉ & đã chọn sản phẩm */}
          {wholesaleSelectMode && selectedSpIds.length > 0 && (
            <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 px-4 py-3 text-white shadow-xl">
              <div className="flex items-center gap-2.5 text-sm font-extrabold">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 font-black">
                  {selectedSpIds.length}
                </span>
                <span>Đã chọn {selectedSpIds.length} sản phẩm cho đơn hàng sỉ</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateOrderFromSelected}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-black text-slate-950 shadow-md transition cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  Tạo đơn hàng ({selectedSpIds.length} SP)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSpIds([])}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#BBD0D7] bg-[#F8FBFC] shadow-[0_16px_40px_-16px_rgba(27,64,70,0.2)]">
            <table className="w-full min-w-[1160px] text-xs border-collapse">
              <thead>
                <tr className="bg-[#234E54] border-b border-[#1B4046] text-left text-[11px] font-extrabold uppercase tracking-wider text-[#F1F7F9]">
                  {wholesaleSelectMode && (
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả sản phẩm"
                        checked={filtered.length > 0 && filtered.every((sp) => selectedSpIds.includes(sp.id))}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedSpIds(filtered.map((sp) => sp.id));
                          else setSelectedSpIds([]);
                        }}
                        className="h-4 w-4 rounded border-slate-300 accent-teal-600 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="py-3 px-3 w-16">Ảnh</th>
                  <th className="py-3 px-3">Mã SP</th>
                  <th className="py-3 px-3">Tên sản phẩm</th>
                  <th className="py-3 px-3 text-center">Thương hiệu</th>
                  <th className="py-3 px-3">Màu sắc</th>
                  <th className="py-3 px-3 text-right">Tồn kho</th>
                  <th className="py-3 px-3 text-right">Giá bán</th>
                  <th className="py-3 px-3 text-center">Trạng thái</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE8EC]">
                {filtered.map((sp) => {
                  const isChecked = selectedSpIds.includes(sp.id);
                  const tonMap = tonKho[sp.id] || (sp.maSP ? tonKho[sp.maSP] : undefined) || (sp.id ? tonKho[sp.id.toUpperCase()] : undefined);
                  let tongTon = 0;
                  for (const mau of sp.dsMau || []) {
                    const mauNorm = (mau.ten || "").trim().toLowerCase();
                    let tonMau = tonMap?.[mau.ten];
                    if (!tonMau && tonMap) {
                      const entry = Object.entries(tonMap).find(([k]) => k.trim().toLowerCase() === mauNorm);
                      if (entry) tonMau = entry[1];
                    }
                    let slMau = (Array.isArray(tonMau) ? tonMau : []).reduce((s, x) => s + (x.sl || 0), 0);
                    if (slMau === 0 && mau.soLuongKho !== undefined && Number(mau.soLuongKho) > 0) {
                      slMau = Number(mau.soLuongKho);
                    }
                    tongTon += slMau;
                  }
                  const media = resolveProductDisplayMedia(sp);
                  const imgSrc = media?.coverImage || "";
                  const isManPJ = String(sp.thuongHieu || "").toLowerCase().includes("man") || String(sp.id || "").toUpperCase().startsWith("PJ");
                  const brandLabel = isManPJ ? "Man PJ" : "Polomimin";
                  const price =
                    activeFilter === "ban-le" ? (sp.giaBanLe || sp.giaBanDuKien || 0)
                      : activeFilter === "ban-si" ? (sp.giaBanSi || sp.giaBanDuKien || 0)
                        : activeFilter === "ban-lo" ? (sp.giaBanLo || sp.giaBanDuKien || 0)
                          : activeFilter === "tiktok" ? (sp.giaTikTok || sp.giaBanDuKien || 0)
                            : activeFilter === "shopee" ? (sp.giaShopee || sp.giaBanDuKien || 0)
                              : (sp.giaBanLe || sp.giaBanSi || sp.giaBanLo || sp.giaTikTok || sp.giaShopee || sp.giaBanDuKien || 0);
                  const isHetHang = sp.trangThai === "het-hang" || (tongTon <= 0 && sp.trangThai !== "sap-ve");
                  const soSize = (sp.bangSize?.sizes || []).length;
                  return (
                    <tr
                      key={sp.id}
                      onClick={() => (wholesaleSelectMode ? toggleSelectSp(sp.id) : setSelectedProduct(sp))}
                      className={`cursor-pointer transition-colors ${wholesaleSelectMode && isChecked ? "bg-[#D5E9ED] hover:bg-[#C6E1E7]" : "odd:bg-white even:bg-[#F2F7F9] hover:bg-[#E4EFF2]"}`}
                    >
                      {wholesaleSelectMode && (
                        <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${sp.tenSP}`}
                            checked={isChecked}
                            onChange={() => toggleSelectSp(sp.id)}
                            className="h-4 w-4 rounded border-slate-300 accent-teal-600 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <div className="h-14 w-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                          {imgSrc ? (
                            <img src={imgSrc} alt={sp.tenSP} className="h-full w-full object-cover" loading="lazy" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-slate-300">
                              <Shirt className="w-5 h-5" />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-extrabold text-[#1B4046] whitespace-nowrap">
                        {filterTonKho === "dang-san-xuat" ? (
                          <div className="flex flex-col gap-0.5">
                            <span>{sp.maSP || sp.id}</span>
                            <span className="inline-block w-fit rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold">
                              {sp.id}
                            </span>
                          </div>
                        ) : (
                          sp.id
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-extrabold text-slate-900 text-sm">{sp.tenSP}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {sp.loaiSP || "Sản phẩm"} · {soSize} size · {(sp.dsMau || []).length} màu
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${isManPJ ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
                          {brandLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-start gap-2">
                          {(sp.dsMau || []).map((m, i) => (
                            <div
                              key={`${m.ten}-${i}`}
                              className="group/clr relative flex flex-col items-center gap-1 w-12"
                              title={m.ten}
                            >
                              {m.img ? (
                                <>
                                  <div className="h-14 w-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shadow-xs group-hover/clr:border-teal-400 transition">
                                    <img src={m.img} alt={m.ten} loading="lazy" className="h-full w-full object-cover" />
                                  </div>
                                  <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 hidden -translate-x-1/2 rounded-xl border-4 border-white bg-white p-1 shadow-2xl group-hover/clr:block">
                                    <img src={m.img} alt={m.ten} className="h-44 w-36 max-w-none rounded-lg object-cover" />
                                  </div>
                                </>
                              ) : (
                                <div
                                  className="h-14 w-11 rounded-lg border border-slate-200 shadow-xs flex items-center justify-center"
                                  style={{ backgroundColor: m.ten === "Đen" ? "#1f2937" : m.ten === "Trắng" ? "#f9fafb" : m.ten?.toLowerCase().includes("xanh") ? "#0891b2" : m.ten?.toLowerCase().includes("đỏ") || m.ten?.toLowerCase().includes("hồng") ? "#dc2626" : m.ten?.toLowerCase().includes("vàng") || m.ten?.toLowerCase().includes("be") ? "#d97706" : "#cbd5e1" }}
                                />
                              )}
                              <span className="text-[10px] font-bold text-slate-700 leading-tight text-center truncate w-full">
                                {m.ten}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold whitespace-nowrap">
                        <span className={tongTon > 0 ? "text-emerald-700 text-sm" : "text-rose-500"}>
                          {tongTon.toLocaleString("vi-VN")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-slate-900 whitespace-nowrap">
                        {price > 0 ? `${price.toLocaleString("vi-VN")}đ` : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {filterTonKho === "dang-san-xuat" ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                            🏭 Đang SX
                          </span>
                        ) : (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isHetHang ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                            {isHetHang ? "Hết hàng" : "Còn hàng"}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProduct(sp)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-cyan-100 text-slate-700 hover:text-cyan-800 text-[11px] font-bold transition cursor-pointer"
                            title="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Xem</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(sp)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 text-[11px] font-bold transition cursor-pointer"
                            title="Thêm vào giỏ"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            <span>Giỏ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCreateOrder(sp)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition cursor-pointer"
                            title="Lên đơn hàng"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Lên đơn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProduceOrder(sp)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition cursor-pointer"
                            title="Đặt sản xuất"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>SX</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(sp)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                            title="Xoá sản phẩm"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xoá</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="w-full px-2 md:px-6 space-y-3">
          {/* Thanh hành động khi đang chọn đơn hàng sỉ trên chế độ Thẻ */}
          {wholesaleSelectMode && selectedSpIds.length > 0 && (
            <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 px-4 py-3 text-white shadow-xl">
              <div className="flex items-center gap-2.5 text-sm font-extrabold">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 font-black">
                  {selectedSpIds.length}
                </span>
                <span>Đã chọn {selectedSpIds.length} sản phẩm cho đơn hàng sỉ</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateOrderFromSelected}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-black text-slate-950 shadow-md transition cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  Tạo đơn hàng ({selectedSpIds.length} SP)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSpIds([])}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}

          <div
            className={
              cardLayout === "large"
                ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6 lg:gap-8"
                : cardLayout === "medium"
                  ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 lg:gap-6"
                  : cardLayout === "gallery"
                    ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-2.5 md:gap-3.5"
                    : "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-6 lg:gap-8"
            }
          >
            {filtered.map((sp) => {
              const isChecked = selectedSpIds.includes(sp.id);
              return (
                <div
                  key={sp.id}
                  className={`relative rounded-2xl transition-all ${wholesaleSelectMode && isChecked ? "ring-4 ring-amber-400 shadow-2xl" : ""}`}
                >
                  {wholesaleSelectMode && (
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-2.5 left-2.5 z-30 flex items-center gap-1.5 rounded-lg bg-white/95 px-2 py-1 shadow-md border border-teal-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectSp(sp.id)}
                        className="h-4 w-4 rounded border-slate-300 accent-teal-600 cursor-pointer"
                      />
                      <span className="text-[10px] font-extrabold text-teal-900">Chọn</span>
                    </label>
                  )}
                  <ProductLibraryCard
                    sp={sp}
                    tonKhoTheoMau={tonKho[sp.id] || (sp.maSP ? tonKho[sp.maSP] : undefined) || (sp.id ? tonKho[sp.id.toUpperCase()] : undefined)}
                    activeFilter={activeFilter}
                    compactGallery={cardLayout === "gallery"}
                    onAddToCart={handleAddToCart}
                    onCreateOrder={handleCreateOrder}
                    onProduceOrder={handleProduceOrder}
                    onFavorite={handleFavorite}
                    onDelete={handleDeleteProduct}
                    isFavorite={favoriteIds.includes(sp.id)}
                    onClick={(product) => (wholesaleSelectMode ? toggleSelectSp(product.id) : setSelectedProduct(product))}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {selectedProduct && (
        <ProductDetailModal
          sp={selectedProduct}
          tonKhoTheoMau={tonKho[selectedProduct.id] || (selectedProduct.maSP ? tonKho[selectedProduct.maSP] : undefined) || (selectedProduct.id ? tonKho[selectedProduct.id.toUpperCase()] : undefined)}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={handleAddToCart}
          onCreateOrder={handleCreateOrder}
          onProduceOrder={handleProduceOrder}
          onEdit={handleEditProduct}
          onDelete={handleDeleteProduct}
          onShareZalo={(sp) => setProductForZalo(sp)}
        />
      )}

      <ZaloSyncModal
        sp={productForZalo}
        tonKhoTong={(() => {
          if (!productForZalo) return undefined;
          const map =
            tonKho[productForZalo.id] ||
            (productForZalo.maSP ? tonKho[productForZalo.maSP] : undefined) ||
            (productForZalo.id ? tonKho[productForZalo.id.toUpperCase()] : undefined);
          if (!map) return undefined;
          return Object.values(map).reduce(
            (sum, rows) => sum + (Array.isArray(rows) ? rows : []).reduce((s, r) => s + (r.sl || 0), 0),
            0
          );
        })()}
        onClose={() => setProductForZalo(null)}
      />

      {showProductForm && (
        <ProductFormModal
          initialData={productToEdit || undefined}
          onClose={() => {
            setShowProductForm(false);
            setProductToEdit(null);
          }}
          onSave={handleSaveProduct}
        />
      )}

      {productForCart && (
        <AddToCartModal
          sp={productForCart}
          onClose={() => setProductForCart(null)}
          onConfirm={handleConfirmAddToCart}
        />
      )}

      {showGioHang && (
        <GioHangDrawer
          items={gioHangItems}
          onClose={() => setShowGioHang(false)}
          onUpdateQty={capNhatSoLuong}
          onRemove={xoaKhoiGio}
          onClearAll={xoaGio}
          onCheckout={handleCheckoutGioHang}
        />
      )}

      <OrderFormModal
        open={!!orderFormInitial}
        initial={orderFormInitial}
        isNewOrder
        onClose={() => {
          setOrderFormInitial(null);
          setOrderFromCart(false);
        }}
        onSave={handleSaveOrderForm}
      />

      {wholesaleRiProducts && wholesaleRiProducts.length > 0 && (
        <WholesaleRiOrderModal
          products={wholesaleRiProducts}
          existingMaDHs={dsMaDaCo}
          onClose={() => setWholesaleRiProducts(null)}
          onSubmitOrder={(order) => {
            themOrder(order);
            toast.success(`Đã tạo đơn hàng sỉ theo Ri: ${order.maDH}`);
            setWholesaleRiProducts(null);
            setSelectedSpIds([]);
            setWholesaleSelectMode(false);
          }}
        />
      )}

      {productForLenhCat && (
        <LenhCatModal
          isOpen={true}
          onClose={() => setProductForLenhCat(null)}
          initialSP={productForLenhCat}
        />
      )}

      <SendCatalogZaloModal
        open={showSendZaloCatalog}
        onClose={() => setShowSendZaloCatalog(false)}
        dsSanPham={dsDongBo}
        dsMauDangSanXuat={dsMauDangSanXuat}
        tonKho={tonKho}
        defaultBrand={
          filterThuongHieu === "Man PJ"
            ? "MAN PJ"
            : filterThuongHieu === "Polomimin"
              ? "POLOMIMIN"
              : "ALL"
        }
      />

      {/* CUSTOMER (B2C) MODALS */}
      {showCustomerAddToCart && (
        <CustomerAddToCartModal
          sp={showCustomerAddToCart}
          onClose={() => setShowCustomerAddToCart(null)}
        />
      )}

      {showCustomerCheckout && (
        <CustomerCheckoutModal
          onClose={() => setShowCustomerCheckout(false)}
        />
      )}

      {/* Floating Customer Cart Button */}
      {getCustomerCartItems() > 0 && !showCustomerCheckout && (
        <button
          onClick={() => setShowCustomerCheckout(true)}
          className="fixed bottom-10 right-10 z-[90] flex items-center justify-center gap-3 bg-rose-600 hover:bg-rose-700 text-white p-5 rounded-full shadow-[0_0_40px_rgba(225,29,72,0.6)] hover:shadow-[0_0_50px_rgba(225,29,72,0.8)] transition-all hover:scale-110 active:scale-95 animate-bounce"
        >
          <div className="relative">
            <ShoppingCart className="w-8 h-8" />
            <span className="absolute -top-3 -right-3 bg-white text-rose-600 text-[12px] font-extrabold w-6 h-6 flex items-center justify-center rounded-full border-2 border-rose-600 shadow-md">
              {getCustomerCartItems()}
            </span>
          </div>
          <span className="font-extrabold pr-2 text-lg hidden sm:inline">Tiến hành thanh toán</span>
        </button>
      )}
    </div>
  );
}
