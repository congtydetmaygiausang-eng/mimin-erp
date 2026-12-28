"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Search,
  LayoutGrid,
  Table2,
  ShoppingBag,
  X,
  Plus,
  Minus,
  Trash2,
  Copy,
  MessageCircle,
  CheckCircle2,
  RotateCcw,
  Factory,
  Sparkles,
  Phone,
  MapPin,
  CreditCard,
  ChevronRight,
} from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import type { SanPham } from "@/lib/data/san-pham";
import type { TonKhoTheoSanPham } from "@/lib/data/ton-kho-theo-mau";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";
import { resolveUnitPriceByOrderChannel } from "@/lib/data/bang-gia-store";

export const RI_RATIO = { S: 1, M: 2, L: 2, XL: 2, XXL: 1 }; // 1 ri = 8 cái
export const RI_TOTAL_PCS = Object.values(RI_RATIO).reduce((a, b) => a + b, 0);
const CHON_MAU_SURCHARGE = 5000;
const FALLBACK_COLORS = [
  "Trắng",
  "Đen",
  "Xanh đen",
  "Xám chì",
  "Cỏ úa",
  "Nâu bò",
  "Đỏ đô",
  "Navy",
];
const CART_STORAGE_KEY = "mimin_kho_si_cart_v2";
const CUSTOMER_STORAGE_KEY = "mimin_kho_si_customer_v2";
const HOTLINE_PHONE = "0774480916";
const HOTLINE_DISPLAY = "0774.480.916";

export interface WsColorOption {
  name: string;
  img?: string;
  stock: number;
}

export interface WsProductItem {
  code: string;
  name: string;
  img: string;
  gallery: string[];
  gia: number;
  colors: WsColorOption[];
  soLuong: number;
  brand: "POLOMIMIN" | "MAN PJ";
  category: string;
  chatLieu: string;
  tiLeSize: string;
}

export interface WsColorLine {
  color: string;
  ri: number;
}

export interface WsCartItem {
  code: string;
  name: string;
  img: string;
  gia: number;
  colors: string[];
  lines: WsColorLine[];
  reproduceMode?: boolean;
}

interface WsCustomerDraft {
  name: string;
  phone: string;
  congTy: string;
  diaChi: string;
  thanhToan: "coc-30" | "cod" | "cong-no";
  ghiChu: string;
}

function fmtVnd(n: number) {
  return n.toLocaleString("vi-VN") + "đ";
}

function normKey(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isValidVnPhone(raw: string): boolean {
  const digits = raw.replace(/[\s.\-()]/g, "");
  return /^(0|\+?84)[35789]\d{8}$/.test(digits);
}

function inferBrand(code: string, thuongHieu?: string): "POLOMIMIN" | "MAN PJ" {
  const th = String(thuongHieu || "").toLowerCase();
  const c = code.toUpperCase();
  if (
    th.includes("man") ||
    c.startsWith("PJ") ||
    c.startsWith("BPJ") ||
    c.startsWith("TPJ")
  ) {
    return "MAN PJ";
  }
  return "POLOMIMIN";
}

function inferCategory(name: string, loaiSP?: string): string {
  const txt = normKey(`${loaiSP || ""} ${name}`);
  if (txt.includes("bo ") || txt.startsWith("bo") || txt.includes("set")) return "Bộ";
  if (txt.includes("quan") || txt.includes("short")) return "Quần";
  if (txt.includes("co tron") || txt.includes("ao tron") || txt.includes("thun tron")) return "Áo tròn";
  if (txt.includes("polo") || txt.includes("ao tru") || txt.includes("co tru")) return "Áo trụ";
  return "Khác";
}

function getEffectiveUnitPrice(item: WsCartItem): {
  unitPrice: number;
  isCustomColorSelection: boolean;
  isSurcharged: boolean;
} {
  const modelColors = item.colors.length > 0 ? item.colors : FALLBACK_COLORS;
  const selectedColors = item.lines.map((l) => l.color);
  const hasAllModelColors =
    modelColors.length > 0 && modelColors.every((c) => selectedColors.includes(c));
  const hasExtraCustomColor = selectedColors.some((c) => !modelColors.includes(c));
  const isCustomColorSelection =
    item.lines.length > 0 && (!hasAllModelColors || hasExtraCustomColor);
  const isSurcharged = isCustomColorSelection && !item.reproduceMode;
  return {
    unitPrice: item.gia + (isSurcharged ? CHON_MAU_SURCHARGE : 0),
    isCustomColorSelection,
    isSurcharged,
  };
}

export function KhoSiStorefront({
  catalogEnriched,
  tonKho,
  onSyncTonKho,
}: {
  catalogEnriched: SanPham[];
  tonKho: TonKhoTheoSanPham;
  onSyncTonKho?: (next: TonKhoTheoSanPham) => void;
}) {
  const [products, setProducts] = useState<WsProductItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & view mode (A = grid, B = matrix)
  const [viewMode, setViewMode] = useState<"grid" | "matrix">("grid");
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState<"all" | "POLOMIMIN" | "MAN PJ">("all");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [inStockOnly, setInStockOnly] = useState(false);

  // Cart (persisted in localStorage)
  const [cart, setCart] = useState<WsCartItem[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Customer draft (persisted in localStorage)
  const [customer, setCustomer] = useState<WsCustomerDraft>(() => {
    if (typeof window === "undefined") {
      return { name: "", phone: "", congTy: "", diaChi: "", thanhToan: "coc-30", ghiChu: "" };
    }
    try {
      const raw = localStorage.getItem(CUSTOMER_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          name: p.name || "",
          phone: p.phone || "",
          congTy: p.congTy || "",
          diaChi: p.diaChi || "",
          thanhToan: p.thanhToan || "coc-30",
          ghiChu: p.ghiChu || "",
        };
      }
    } catch {
      /* ignore */
    }
    return { name: "", phone: "", congTy: "", diaChi: "", thanhToan: "coc-30", ghiChu: "" };
  });

  // Product detail bottom-sheet (Mode A)
  const [sheetProd, setSheetProd] = useState<WsProductItem | null>(null);
  const [sheetImg, setSheetImg] = useState<string>("");
  const [sheetLines, setSheetLines] = useState<WsColorLine[]>([]);
  const [sheetReproduce, setSheetReproduce] = useState(false);

  // Checkout drawer
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reorder modal (for repeat wholesale buyers)
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderPhone, setReorderPhone] = useState("");
  const [reorderLoading, setReorderLoading] = useState(false);

  // Submitted success state
  const [submittedOrder, setSubmittedOrder] = useState<{
    orderId: string;
    total: number;
    totalRi: number;
    totalPcs: number;
    phone: string;
    summaryText: string;
  } | null>(null);

  // Persist cart & customer draft
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      /* ignore */
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customer));
    } catch {
      /* ignore */
    }
  }, [customer]);

  // Load real products from Danh mục SP + Bảng giá + Kho thành phẩm + Lệnh cắt
  useEffect(() => {
    let mounted = true;
    setLoading(true);

    const buildProducts = (
      khoTpRows: Array<Record<string, unknown>>,
      lcRows: Array<Record<string, unknown>>,
      khoVaiRows: Array<Record<string, unknown>>,
      liveTonKho: TonKhoTheoSanPham
    ): WsProductItem[] => {
      const khoVaiBySku = new Map<string, string>();
      const khoVaiCanonical = new Map<string, string>();
      for (const kv of khoVaiRows) {
        const sku = String(kv.sku || "").trim().toUpperCase();
        const mauSac = String(kv.mau_sac || "").trim();
        if (mauSac) {
          if (sku) khoVaiBySku.set(sku, mauSac);
          const nk = normKey(mauSac);
          if (!khoVaiCanonical.has(nk)) khoVaiCanonical.set(nk, mauSac);
        }
      }

      const resolveCanonicalColor = (rawName: string, maVai?: string): string => {
        const sku = String(maVai || "").trim().toUpperCase();
        if (sku && khoVaiBySku.has(sku)) return khoVaiBySku.get(sku)!;
        const trimmed = rawName.trim();
        if (!trimmed) return "";
        return khoVaiCanonical.get(normKey(trimmed)) || trimmed;
      };

      const lcColorsMap = new Map<string, string[]>();
      for (const lc of lcRows) {
        const codeKey = String(lc.ma_sp || "").trim().toUpperCase();
        if (!codeKey) continue;
        const rawDsMau = Array.isArray(lc.ds_mau) ? lc.ds_mau : [];
        const existingList = lcColorsMap.get(codeKey) || [];
        for (const m of rawDsMau) {
          const rec = (typeof m === "object" && m !== null ? m : {}) as Record<string, unknown>;
          const rawTen = typeof m === "string" ? m : String(rec.ten || rec.mau || rec.tenMau || "");
          const maVai = String(rec.maVai || rec.skuVai || rec.maVT || "");
          const resolved = resolveCanonicalColor(rawTen, maVai);
          if (resolved && !existingList.some((c) => normKey(c) === normKey(resolved))) {
            existingList.push(resolved);
          }
        }
        if (existingList.length > 0) lcColorsMap.set(codeKey, existingList);
      }

      const map = new Map<string, WsProductItem>();

      for (const sp of catalogEnriched) {
        const code = String(sp.maSP || sp.id || "").trim();
        if (!code) continue;
        const codeKey = code.toUpperCase();
        const media = resolveProductDisplayMedia(sp);
        const coverImg = sp.dsMau?.[0]?.img || media?.coverImage || sp.hinhAnh || "";
        const gia = resolveUnitPriceByOrderChannel(sp, "ban-si");

        const tonMap =
          liveTonKho[sp.id] ||
          (sp.maSP ? liveTonKho[sp.maSP] : undefined) ||
          liveTonKho[codeKey];

        const colorMap = new Map<string, WsColorOption>();
        const gallerySet = new Set<string>();
        if (coverImg) gallerySet.add(coverImg);

        for (const m of sp.dsMau || []) {
          const cname = resolveCanonicalColor(String(m.ten || ""));
          if (!cname) continue;
          const ck = normKey(cname);
          if (m.img) gallerySet.add(m.img);
          for (const extra of m.hinhAnhChiTiet || []) {
            if (extra) gallerySet.add(extra);
          }

          let cStock = Number(m.soLuongKho) || 0;
          if (tonMap) {
            const matchedTonKey = Object.keys(tonMap).find((k) => normKey(k) === ck);
            if (matchedTonKey) {
              cStock = (tonMap[matchedTonKey] || []).reduce((s, x) => s + (x?.sl || 0), 0);
            }
          }
          if (!colorMap.has(ck)) {
            colorMap.set(ck, { name: cname, img: m.img || undefined, stock: cStock });
          } else {
            const cur = colorMap.get(ck)!;
            cur.stock += cStock;
            if (!cur.img && m.img) cur.img = m.img;
          }
        }

        for (const lcColor of lcColorsMap.get(codeKey) || []) {
          const ck = normKey(lcColor);
          if (!colorMap.has(ck)) {
            colorMap.set(ck, { name: lcColor, stock: 0 });
          }
        }

        let tongTon = 0;
        if (tonMap) {
          tongTon = Object.values(tonMap)
            .flat()
            .reduce((s, x) => s + (x?.sl || 0), 0);
        }
        if (tongTon === 0) {
          tongTon = Array.from(colorMap.values()).reduce((s, c) => s + c.stock, 0);
        }

        map.set(codeKey, {
          code,
          name: sp.tenSP || code,
          img: coverImg,
          gallery: Array.from(gallerySet),
          gia,
          colors: Array.from(colorMap.values()),
          soLuong: tongTon,
          brand: inferBrand(code, sp.thuongHieu),
          category: inferCategory(sp.tenSP || "", sp.loaiSP),
          chatLieu: sp.chatLieu || "Cá sấu 4 chiều (96% Poly · 4% Spandex · 260–275 GSM)",
          tiLeSize: sp.tiLeSize || "S×1 · M×2 · L×2 · XL×2 · XXL×1 (8 cái/ri)",
        });
      }

      // Supplement from kho_thanh_pham
      for (const r of khoTpRows) {
        const code = String(r.ma_sp ?? "").trim();
        if (!code) continue;
        const codeKey = code.toUpperCase();
        const gia = Number(r.gia_ban_si ?? r.don_gia ?? 0);
        const imgs: string[] = Array.isArray(r.hinh_anh)
          ? r.hinh_anh.map(String)
          : r.hinh_anh
            ? [String(r.hinh_anh)]
            : [];
        const colorName = resolveCanonicalColor(String(r.mau ?? ""));
        const rowQty = Number(r.so_luong ?? 0);
        const existing = map.get(codeKey);

        if (!existing) {
          const colors: WsColorOption[] = [];
          if (colorName) colors.push({ name: colorName, img: imgs[0], stock: rowQty });
          for (const lcColor of lcColorsMap.get(codeKey) || []) {
            if (!colors.some((c) => normKey(c.name) === normKey(lcColor))) {
              colors.push({ name: lcColor, stock: 0 });
            }
          }
          map.set(codeKey, {
            code,
            name: String(r.ten_sp ?? code),
            img: imgs[0] ?? "",
            gallery: imgs,
            gia,
            colors,
            soLuong: rowQty,
            brand: inferBrand(code),
            category: inferCategory(String(r.ten_sp ?? "")),
            chatLieu: "Cá sấu 4 chiều (96% Poly · 4% Spandex · 260–275 GSM)",
            tiLeSize: "S×1 · M×2 · L×2 · XL×2 · XXL×1 (8 cái/ri)",
          });
        } else {
          if (gia > 0 && existing.gia === 0) existing.gia = gia;
          if (!existing.img && imgs[0]) existing.img = imgs[0];
          if (existing.soLuong === 0) existing.soLuong += rowQty;
          if (colorName) {
            const found = existing.colors.find((c) => normKey(c.name) === normKey(colorName));
            if (!found) {
              existing.colors.push({ name: colorName, img: imgs[0], stock: rowQty });
            } else if (found.stock === 0 && rowQty > 0) {
              found.stock = rowQty;
            }
          }
        }
      }

      return [...map.values()];
    };

    Promise.all([
      import("@/lib/data/ton-kho-theo-mau")
        .then((m) => m.layTonKhoTheoSanPham())
        .catch(() => tonKho),
      supabase
        ? supabase
            .from("kho_thanh_pham")
            .select("ma_sp, ten_sp, mau, so_luong, gia_ban_si, don_gia, hinh_anh, trang_thai")
            .eq("trang_thai", "con")
            .gt("so_luong", 0)
        : Promise.resolve({ data: [], error: null }),
      supabase
        ? supabase
            .from("lenh_cat")
            .select("ma_sp, ds_mau, updated_at")
            .order("updated_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        ? supabase.from("kho").select("sku, mau_sac, loai").ilike("loai", "%vải%")
        : Promise.resolve({ data: [], error: null }),
    ]).then(([liveTon, khoTpRes, lcRes, khoVaiRes]) => {
      if (!mounted) return;
      if (liveTon && onSyncTonKho) onSyncTonKho(liveTon);
      const khoRows =
        !khoTpRes.error && Array.isArray(khoTpRes.data)
          ? (khoTpRes.data as Array<Record<string, unknown>>)
          : [];
      const lcRows =
        !lcRes.error && Array.isArray(lcRes.data)
          ? (lcRes.data as Array<Record<string, unknown>>)
          : [];
      const vaiRows =
        !khoVaiRes.error && Array.isArray(khoVaiRes.data)
          ? (khoVaiRes.data as Array<Record<string, unknown>>)
          : [];
      setProducts(buildProducts(khoRows, lcRows, vaiRows, liveTon || tonKho));
      setLoading(false);
    });

    return () => {
      mounted = false;
    };
  }, [catalogEnriched]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    const q = normKey(search);
    return products.filter((p) => {
      if (brandFilter !== "all" && p.brand !== brandFilter) return false;
      if (catFilter !== "all" && p.category !== catFilter) return false;
      if (inStockOnly && p.soLuong <= 0) return false;
      if (q && !normKey(p.code).includes(q) && !normKey(p.name).includes(q)) return false;
      return true;
    });
  }, [products, search, brandFilter, catFilter, inStockOnly]);

  // Cart totals
  const cartSummary = useMemo(() => {
    let totalRi = 0;
    let totalPcs = 0;
    let totalMoney = 0;
    for (const item of cart) {
      const { unitPrice } = getEffectiveUnitPrice(item);
      for (const l of item.lines) {
        totalRi += l.ri;
        totalPcs += l.ri * RI_TOTAL_PCS;
        totalMoney += l.ri * RI_TOTAL_PCS * unitPrice;
      }
    }
    return { totalModels: cart.length, totalRi, totalPcs, totalMoney };
  }, [cart]);

  // Open product detail sheet (Mode A)
  const openProductSheet = (prod: WsProductItem) => {
    if (prod.gia <= 0) {
      window.open(
        `https://zalo.me/${HOTLINE_PHONE}`,
        "_blank",
        "noopener,noreferrer"
      );
      toast.info(`Đã mở Zalo ${HOTLINE_DISPLAY} để hỏi giá mẫu ${prod.code}`);
      return;
    }
    const existing = cart.find((x) => x.code === prod.code);
    setSheetProd(prod);
    setSheetImg(prod.img || prod.gallery[0] || "");
    // Không tự thêm đủ màu bất ngờ: nếu đã có trong giỏ thì load lại đúng màu đã chọn, chưa có thì rỗng để khách chủ động bấm
    setSheetLines(existing ? existing.lines.map((l) => ({ ...l })) : []);
    setSheetReproduce(Boolean(existing?.reproduceMode));
  };

  const setSheetColorRi = (colorName: string, nextRi: number) => {
    setSheetLines((prev) => {
      if (nextRi <= 0) return prev.filter((l) => l.color !== colorName);
      if (prev.some((l) => l.color === colorName)) {
        return prev.map((l) => (l.color === colorName ? { ...l, ri: nextRi } : l));
      }
      return [...prev, { color: colorName, ri: nextRi }];
    });
  };

  const sheetSelectAllColors = () => {
    if (!sheetProd) return;
    const allColors =
      sheetProd.colors.length > 0
        ? sheetProd.colors.map((c) => c.name)
        : FALLBACK_COLORS;
    const existingMap = new Map(sheetLines.map((l) => [l.color, l.ri]));
    setSheetReproduce(false);
    setSheetLines(allColors.map((c) => ({ color: c, ri: existingMap.get(c) ?? 1 })));
  };

  const confirmSheetToCart = () => {
    if (!sheetProd) return;
    if (sheetLines.length === 0) {
      setCart((prev) => prev.filter((x) => x.code !== sheetProd.code));
      toast.info(`Đã bỏ ${sheetProd.code} khỏi giỏ hàng`);
      setSheetProd(null);
      return;
    }
    const modelColorNames =
      sheetProd.colors.length > 0 ? sheetProd.colors.map((c) => c.name) : FALLBACK_COLORS;
    const nextItem: WsCartItem = {
      code: sheetProd.code,
      name: sheetProd.name,
      img: sheetProd.img,
      gia: sheetProd.gia,
      colors: modelColorNames,
      lines: sheetLines,
      reproduceMode: sheetReproduce,
    };
    setCart((prev) => {
      const exists = prev.some((x) => x.code === sheetProd.code);
      return exists
        ? prev.map((x) => (x.code === sheetProd.code ? nextItem : x))
        : [...prev, nextItem];
    });
    const riCount = sheetLines.reduce((s, l) => s + l.ri, 0);
    toast.success(`Đã cập nhật ${sheetProd.code}: ${riCount} ri (${riCount * RI_TOTAL_PCS} cái)`);
    setSheetProd(null);
  };

  // Matrix Mode (B) direct cart helpers
  const matrixSetColorRi = (prod: WsProductItem, colorName: string, nextRi: number) => {
    if (prod.gia <= 0) {
      toast.info(`Mẫu ${prod.code} chưa niêm yết giá sỉ, vui lòng hỏi qua Zalo ${HOTLINE_DISPLAY}`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((x) => x.code === prod.code);
      const modelColorNames =
        prod.colors.length > 0 ? prod.colors.map((c) => c.name) : FALLBACK_COLORS;
      if (!existing) {
        if (nextRi <= 0) return prev;
        return [
          ...prev,
          {
            code: prod.code,
            name: prod.name,
            img: prod.img,
            gia: prod.gia,
            colors: modelColorNames,
            lines: [{ color: colorName, ri: nextRi }],
            reproduceMode: false,
          },
        ];
      }
      const nextLines =
        nextRi <= 0
          ? existing.lines.filter((l) => l.color !== colorName)
          : existing.lines.some((l) => l.color === colorName)
            ? existing.lines.map((l) => (l.color === colorName ? { ...l, ri: nextRi } : l))
            : [...existing.lines, { color: colorName, ri: nextRi }];
      if (nextLines.length === 0) {
        return prev.filter((x) => x.code !== prod.code);
      }
      return prev.map((x) => (x.code === prod.code ? { ...x, lines: nextLines } : x));
    });
  };

  const matrixSelectAllRow = (prod: WsProductItem) => {
    if (prod.gia <= 0) return;
    const modelColorNames =
      prod.colors.length > 0 ? prod.colors.map((c) => c.name) : FALLBACK_COLORS;
    setCart((prev) => {
      const existing = prev.find((x) => x.code === prod.code);
      const existingMap = new Map((existing?.lines || []).map((l) => [l.color, l.ri]));
      const nextItem: WsCartItem = {
        code: prod.code,
        name: prod.name,
        img: prod.img,
        gia: prod.gia,
        colors: modelColorNames,
        lines: modelColorNames.map((c) => ({ color: c, ri: existingMap.get(c) ?? 1 })),
        reproduceMode: false,
      };
      return existing
        ? prev.map((x) => (x.code === prod.code ? nextItem : x))
        : [...prev, nextItem];
    });
    toast.success(`Đã chọn đủ ${modelColorNames.length} màu × 1 ri cho ${prod.code} (Giá gốc)`);
  };

  const removeCartItem = (code: string) => {
    setCart((prev) => prev.filter((x) => x.code !== code));
  };

  const toggleCartItemReproduce = (code: string) => {
    setCart((prev) =>
      prev.map((x) => (x.code === code ? { ...x, reproduceMode: !x.reproduceMode } : x))
    );
  };

  // Reorder last order by SĐT
  const handleLookupReorder = async () => {
    const cleanPhone = reorderPhone.replace(/[\s.\-()]/g, "");
    if (!cleanPhone || cleanPhone.length < 9) {
      toast.error("Vui lòng nhập số điện thoại đã từng đặt hàng");
      return;
    }
    setReorderLoading(true);
    try {
      let foundOrder: Record<string, unknown> | null = null;

      // 1. Check localStorage first
      try {
        const localOrders = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]");
        if (Array.isArray(localOrders)) {
          foundOrder =
            localOrders.find(
              (o: Record<string, unknown>) =>
                String(o.sdt || "").replace(/[\s.\-()]/g, "") === cleanPhone
            ) || null;
        }
      } catch {
        /* ignore */
      }

      // 2. Fallback to Supabase don_hang
      if (!foundOrder && supabase) {
        const { data } = await supabase
          .from("don_hang")
          .select("id, ma_dh, khach_hang, sdt, ghi_chu, items")
          .eq("kenh_ban", "kho-si-qr")
          .order("ngay_dat", { ascending: false })
          .limit(30);
        if (Array.isArray(data)) {
          foundOrder =
            (data.find(
              (o: Record<string, unknown>) =>
                String(o.sdt || "").replace(/[\s.\-()]/g, "") === cleanPhone
            ) as Record<string, unknown>) || null;
        }
      }

      if (!foundOrder || !Array.isArray(foundOrder.items) || foundOrder.items.length === 0) {
        toast.info("Chưa tìm thấy đơn sỉ cũ của số điện thoại này.");
        return;
      }

      const byCode = new Map<string, WsCartItem>();
      for (const rawIt of foundOrder.items as Array<Record<string, unknown>>) {
        const code = String(rawIt.ma_sp || rawIt.sp_id || "").trim();
        if (!code) continue;
        const prod = products.find((p) => p.code.toUpperCase() === code.toUpperCase());
        const color = String(rawIt.mau_ten || rawIt.mau_code || "Trắng");
        const ri = Math.max(1, Number(rawIt.ri) || 1);
        const cur = byCode.get(code.toUpperCase());
        if (!cur) {
          byCode.set(code.toUpperCase(), {
            code: prod?.code || code,
            name: prod?.name || String(rawIt.sp_ten || code),
            img: prod?.img || "",
            gia: prod?.gia || Number(rawIt.don_gia) || 0,
            colors:
              prod && prod.colors.length > 0
                ? prod.colors.map((c) => c.name)
                : FALLBACK_COLORS,
            lines: [{ color, ri }],
            reproduceMode: rawIt.che_do_don === "dat_san_xuat_lai",
          });
        } else {
          cur.lines.push({ color, ri });
        }
      }

      const restored = Array.from(byCode.values()).filter((x) => x.gia > 0);
      if (restored.length === 0) {
        toast.info("Các mẫu trong đơn cũ hiện chưa có giá sỉ.");
        return;
      }

      setCart(restored);
      setCustomer((prev) => ({
        ...prev,
        name: String(foundOrder?.khach_hang || prev.name),
        phone: String(foundOrder?.sdt || reorderPhone),
      }));
      setReorderOpen(false);
      toast.success(`Đã khôi phục ${restored.length} mã từ đơn gần nhất (${foundOrder.ma_dh || foundOrder.id})!`);
    } finally {
      setReorderLoading(false);
    }
  };

  // Submit wholesale order
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.name.trim()) {
      toast.error("Vui lòng nhập Họ tên người nhận");
      return;
    }
    if (!isValidVnPhone(customer.phone)) {
      toast.error("Số điện thoại chưa đúng định dạng VN (VD: 0912 345 678)");
      return;
    }
    if (!customer.diaChi.trim()) {
      toast.error("Vui lòng nhập Địa chỉ giao hàng (Tỉnh/TP)");
      return;
    }
    if (cart.length === 0) {
      toast.error("Giỏ hàng đang trống");
      return;
    }

    setSubmitting(true);
    try {
      const orderId = `SI-${Date.now().toString(36).toUpperCase()}`;
      const orderItems = cart.flatMap((item, itemIdx) => {
        const { unitPrice, isSurcharged } = getEffectiveUnitPrice(item);
        return item.lines.map((line, lineIdx) => ({
          id: `${orderId}-${itemIdx}-${lineIdx}`,
          sp_id: item.code,
          ma_sp: item.code,
          sp_ten: item.name,
          mau_ten: line.color,
          mau_code: line.color,
          size: `RI×${line.ri} (S-XXL)`,
          sku: `${item.code}-${line.color}`,
          ri: line.ri,
          so_luong: line.ri * RI_TOTAL_PCS,
          don_gia: unitPrice,
          thanh_tien: line.ri * RI_TOTAL_PCS * unitPrice,
          che_do_don: item.reproduceMode
            ? "dat_san_xuat_lai"
            : isSurcharged
              ? "hang_kho_chon_mau_rieng"
              : "hang_kho_du_mau",
          size_s: RI_RATIO.S * line.ri,
          size_m: RI_RATIO.M * line.ri,
          size_l: RI_RATIO.L * line.ri,
          size_xl: RI_RATIO.XL * line.ri,
          size_xxl: RI_RATIO.XXL * line.ri,
        }));
      });

      const totalQty = orderItems.reduce((s, x) => s + x.so_luong, 0);
      const paymentLabel =
        customer.thanhToan === "coc-30"
          ? "Chuyển khoản cọc 30%"
          : customer.thanhToan === "cod"
            ? "Thanh toán khi nhận hàng (COD)"
            : "Công nợ đại lý";

      const ghiChuParts = [
        "[Kho Sỉ QR]",
        customer.congTy.trim() ? `Shop: ${customer.congTy.trim()}` : "",
        `Đ/c: ${customer.diaChi.trim()}`,
        `TT: ${paymentLabel}`,
        customer.ghiChu.trim() ? `Ghi chú: ${customer.ghiChu.trim()}` : "",
      ].filter(Boolean);

      const payload = {
        id: orderId,
        ma_dh: orderId,
        ngay_dat: new Date().toISOString().slice(0, 10),
        khach_hang: customer.name.trim(),
        sdt: customer.phone.trim(),
        san_pham: cart.map((c) => c.code).join("+"),
        so_luong: totalQty,
        loai_don: "ban-si",
        loai_don_hang: "si",
        kenh_ban: "kho-si-qr",
        ghi_chu: ghiChuParts.join(" · "),
        tong_tien: cartSummary.totalMoney,
        thanh_tien: cartSummary.totalMoney,
        trang_thai: "Mới",
        tien_coc: 0,
        giam_gia: 0,
        da_tru_kho: false,
        items: orderItems,
      };

      const { error } = await (supabase?.from("don_hang").insert(payload) ??
        Promise.resolve({ error: null }));
      if (error) {
        console.error("[KhoSiStorefront] Supabase insert error:", error);
      }

      try {
        const prev = JSON.parse(localStorage.getItem("mimin_don_hang_si_v1") || "[]");
        localStorage.setItem("mimin_don_hang_si_v1", JSON.stringify([payload, ...prev].slice(0, 50)));
        window.dispatchEvent(new CustomEvent("mimin-kho-si-order-created", { detail: payload }));
      } catch {
        /* ignore */
      }

      try {
        await supabase?.from("user_notifications").insert({
          title: `🛒 Đơn mới từ Kho Sỉ POLOMIMIN & MAN PJ (${orderId})`,
          body: `${customer.name.trim()} (${customer.phone.trim()}) · ${totalQty} cái · ${fmtVnd(cartSummary.totalMoney)}`,
          link: "/don-hang",
        });
      } catch {
        /* ignore */
      }

      const linesText = cart
        .map((it) => {
          const { unitPrice } = getEffectiveUnitPrice(it);
          const colorStr = it.lines.map((l) => `${l.color}×${l.ri}ri`).join(", ");
          const sub = it.lines.reduce((s, l) => s + l.ri * RI_TOTAL_PCS * unitPrice, 0);
          return `- ${it.code} (${it.name}): ${colorStr} = ${fmtVnd(sub)}`;
        })
        .join("\n");

      const summaryText = [
        `🛒 ĐƠN ĐẶT HÀNG SỈ POLOMIMIN & MAN PJ`,
        `Mã đơn: ${orderId}`,
        `Khách hàng: ${customer.name.trim()} - ${customer.phone.trim()}`,
        customer.congTy.trim() ? `Cửa hàng: ${customer.congTy.trim()}` : "",
        `Địa chỉ: ${customer.diaChi.trim()}`,
        `Thanh toán: ${paymentLabel}`,
        `---`,
        linesText,
        `---`,
        `Tổng cộng: ${cartSummary.totalRi} ri (${cartSummary.totalPcs} cái) = ${fmtVnd(cartSummary.totalMoney)}`,
      ]
        .filter(Boolean)
        .join("\n");

      setSubmittedOrder({
        orderId,
        total: cartSummary.totalMoney,
        totalRi: cartSummary.totalRi,
        totalPcs: cartSummary.totalPcs,
        phone: customer.phone.trim(),
        summaryText,
      });
      setCart([]);
      setCheckoutOpen(false);
      toast.success("Đã gửi đơn hàng sỉ thành công!");
    } finally {
      setSubmitting(false);
    }
  };

  // Compute live sheet preview pricing
  const sheetCalc = useMemo(() => {
    if (!sheetProd) return null;
    const modelColorNames =
      sheetProd.colors.length > 0 ? sheetProd.colors.map((c) => c.name) : FALLBACK_COLORS;
    const dummy: WsCartItem = {
      code: sheetProd.code,
      name: sheetProd.name,
      img: sheetProd.img,
      gia: sheetProd.gia,
      colors: modelColorNames,
      lines: sheetLines,
      reproduceMode: sheetReproduce,
    };
    const pricing = getEffectiveUnitPrice(dummy);
    const totalRi = sheetLines.reduce((s, l) => s + l.ri, 0);
    const totalPcs = totalRi * RI_TOTAL_PCS;
    const totalMoney = totalPcs * pricing.unitPrice;
    return { ...pricing, totalRi, totalPcs, totalMoney };
  }, [sheetProd, sheetLines, sheetReproduce]);

  if (submittedOrder) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl border border-emerald-200 shadow-lg p-6 sm:p-8 my-6 space-y-5 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-[#0A4F3C] flex items-center justify-center">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div>
          <h2 className="text-2xl font-black text-[#0A4F3C]">Đặt hàng sỉ thành công!</h2>
          <p className="text-sm text-slate-500 mt-1">
            Mã theo dõi đơn:{" "}
            <span className="font-mono font-black text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-lg">
              {submittedOrder.orderId}
            </span>
          </p>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left text-xs text-slate-700 whitespace-pre-line font-medium max-h-56 overflow-y-auto">
          {submittedOrder.summaryText}
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 leading-relaxed">
          Bộ phận kinh doanh POLOMIMIN sẽ gọi xác nhận qua số <strong>{submittedOrder.phone}</strong> trong ít phút. Anh/chị có thể bấm gửi nhanh sang Zalo để ưu tiên giữ hàng kho.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(submittedOrder.summaryText);
                toast.success("Đã sao chép đơn! Dán vào Zalo để gửi ngay.");
              } catch {
                /* ignore */
              }
              window.open(`https://zalo.me/${HOTLINE_PHONE}`, "_blank", "noopener,noreferrer");
            }}
            className="rounded-xl bg-[#0068FF] hover:bg-[#0055D4] text-white font-bold py-3 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <MessageCircle className="w-4 h-4" /> Gửi đơn qua Zalo
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(submittedOrder.summaryText);
                toast.success("Đã sao chép nội dung đơn hàng!");
              } catch {
                toast.error("Không sao chép được");
              }
            }}
            className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-3 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <Copy className="w-4 h-4" /> Sao chép đơn
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSubmittedOrder(null)}
          className="text-xs font-bold text-[#0A4F3C] hover:underline cursor-pointer pt-1"
        >
          ← Quay lại Kho Sỉ để tạo đơn mới
        </button>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${cart.length > 0 ? "pb-28" : "pb-10"}`}>
      {/* COMPACT BANNER */}
      <div className="rounded-2xl bg-gradient-to-r from-[#051B14] via-[#0A3A2B] to-[#062219] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3.5">
          <img
            src="/logos/polomimin.png"
            alt="POLOMIMIN"
            className="w-12 h-12 shrink-0 rounded-xl bg-white/10 p-1"
          />
          <div>
            <div className="text-[11px] font-bold tracking-widest text-amber-400 uppercase">
              Kho Sỉ Trực Tiếp Nhà Máy · Kiểm định VTRI
            </div>
            <div className="text-lg sm:text-xl font-black tracking-wide">
              POLOMIMIN® &amp; MAN PJ®
            </div>
            <div className="text-[11px] text-emerald-100/80 mt-0.5">
              1 ri = S×1 · M×2 · L×2 · XL×2 · XXL×1 ({RI_TOTAL_PCS} cái) · Lấy đủ màu = Giá gốc · Chọn lẻ màu +5.000đ/sp
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReorderOpen(true)}
            className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3 py-2 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300" /> Đặt lại đơn cũ
          </button>
          <a
            href={`https://zalo.me/${HOTLINE_PHONE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-2 text-xs font-black flex items-center gap-1.5 transition"
          >
            <Phone className="w-3.5 h-3.5" /> Zalo sỉ: {HOTLINE_DISPLAY}
          </a>
        </div>
      </div>

      {/* SEARCH + FILTER + VIEW MODE SWITCHER (A ↔ B) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã hàng hoặc tên sản phẩm (VD: M286, Polo, Bộ...)..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:border-[#0A4F3C] outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Toggle Mode A (Grid) / Mode B (Matrix) */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === "grid"
                  ? "bg-[#0A4F3C] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Dạng Lưới
            </button>
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === "matrix"
                  ? "bg-[#0A4F3C] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Bảng Đặt Sỉ
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "POLOMIMIN", "MAN PJ"] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBrandFilter(b)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                brandFilter === b
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
              }`}
            >
              {b === "all" ? "Tất cả thương hiệu" : b}
            </button>
          ))}
          <span className="text-slate-300 mx-0.5">|</span>
          {["all", "Áo trụ", "Áo tròn", "Bộ", "Quần"].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                catFilter === cat
                  ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                  : "bg-white text-slate-600 border-slate-200 hover:border-[#0A4F3C]"
              }`}
            >
              {cat === "all" ? "Mọi dòng hàng" : cat}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setInStockOnly((v) => !v)}
            className={`ml-auto px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
              inStockOnly
                ? "bg-emerald-100 text-[#0A4F3C] border-emerald-400"
                : "bg-white text-slate-600 border-slate-200 hover:border-emerald-400"
            }`}
          >
            {inStockOnly ? "✓ Chỉ hiện sẵn kho" : "Lọc sẵn kho"}
          </button>
        </div>
      </div>

      {/* CATALOG AREA */}
      {loading ? (
        <div className="flex flex-col items-center gap-3 py-14 text-slate-400 bg-white rounded-2xl border border-slate-200">
          <div className="w-8 h-8 border-2 border-[#0A4F3C] border-t-transparent rounded-full animate-spin" />
          <div className="text-sm font-medium">Đang tải danh mục Kho Sỉ…</div>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="text-center py-14 bg-white rounded-2xl border border-dashed border-slate-300 space-y-2">
          <div className="text-sm font-bold text-slate-600">Không tìm thấy mẫu phù hợp bộ lọc.</div>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setBrandFilter("all");
              setCatFilter("all");
              setInStockOnly(false);
            }}
            className="text-xs font-bold text-[#0A4F3C] hover:underline cursor-pointer"
          >
            Xoá bộ lọc xem tất cả ({products.length} mẫu)
          </button>
        </div>
      ) : viewMode === "grid" ? (
        /* ================= MODE A: SHOPEE SỈ (CATALOG GRID) ================= */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {filteredProducts.map((prod) => {
            const inCartItem = cart.find((x) => x.code === prod.code);
            const inCartRi = inCartItem
              ? inCartItem.lines.reduce((s, l) => s + l.ri, 0)
              : 0;
            const colorThumbs = prod.colors.filter((c) => Boolean(c.img)).slice(0, 5);

            return (
              <div
                key={prod.code}
                className={`bg-white rounded-2xl border-2 overflow-hidden transition flex flex-col justify-between group ${
                  inCartItem
                    ? "border-[#0A4F3C] shadow-md ring-2 ring-emerald-500/15"
                    : "border-slate-200 hover:border-slate-300 hover:shadow-md"
                }`}
              >
                <div>
                  {/* Image */}
                  <button
                    type="button"
                    onClick={() => openProductSheet(prod)}
                    className="relative aspect-square w-full bg-slate-100 overflow-hidden block cursor-pointer"
                  >
                    {prod.img ? (
                      <img
                        src={prod.img}
                        alt={prod.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl text-slate-300">
                        👕
                      </div>
                    )}
                    <span
                      className={`absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-xs ${
                        prod.brand === "MAN PJ"
                          ? "bg-indigo-600 text-white"
                          : "bg-[#0A4F3C] text-white"
                      }`}
                    >
                      {prod.brand}
                    </span>
                    <span
                      className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs ${
                        prod.soLuong > 0
                          ? "bg-emerald-950/80 text-emerald-200"
                          : "bg-amber-500/90 text-slate-950"
                      }`}
                    >
                      {prod.soLuong > 0 ? `Sẵn ${prod.soLuong} cái` : "Đặt SX"}
                    </span>
                    {inCartRi > 0 && (
                      <span className="absolute bottom-2 right-2 rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[10px] font-black shadow-md">
                        ✓ {inCartRi} ri ({inCartRi * RI_TOTAL_PCS} cái)
                      </span>
                    )}
                  </button>

                  {/* Body */}
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400 font-mono">
                      <span>{prod.code}</span>
                      <span>{prod.colors.length || FALLBACK_COLORS.length} màu</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openProductSheet(prod)}
                      className="text-left text-xs font-extrabold text-slate-800 hover:text-[#0A4F3C] line-clamp-2 leading-snug cursor-pointer"
                    >
                      {prod.name}
                    </button>

                    {prod.gia > 0 ? (
                      <div className="pt-0.5">
                        <div className="text-sm font-black text-[#0A4F3C]">
                          {fmtVnd(prod.gia)}
                          <span className="text-[10px] font-semibold text-slate-500">/cái</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {fmtVnd(prod.gia * RI_TOTAL_PCS)}/ri ({RI_TOTAL_PCS} cái)
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-amber-700 pt-0.5">
                        Liên hệ nhận báo giá sỉ
                      </div>
                    )}

                    {/* Mini color swatches */}
                    {colorThumbs.length > 0 && (
                      <div className="flex items-center gap-1 pt-1">
                        {colorThumbs.map((c) => (
                          <img
                            key={c.name}
                            src={c.img}
                            alt={c.name}
                            title={`${c.name}${c.stock > 0 ? ` (${c.stock} cái)` : ""}`}
                            className="w-6 h-6 rounded-md object-cover border border-slate-200"
                            loading="lazy"
                          />
                        ))}
                        {prod.colors.length > 5 && (
                          <span className="text-[10px] text-slate-400 font-bold pl-0.5">
                            +{prod.colors.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* CTA */}
                <div className="p-3 pt-0">
                  {prod.gia > 0 ? (
                    <button
                      type="button"
                      onClick={() => openProductSheet(prod)}
                      className={`w-full rounded-xl py-2 text-xs font-extrabold cursor-pointer transition ${
                        inCartItem
                          ? "bg-emerald-50 hover:bg-emerald-100 text-[#0A4F3C] border border-emerald-300"
                          : "bg-[#0A4F3C] hover:bg-[#083F30] text-white"
                      }`}
                    >
                      {inCartItem ? `✏️ Chỉnh màu & ri (${inCartRi} ri)` : "🛍️ Chọn màu & ri"}
                    </button>
                  ) : (
                    <a
                      href={`https://zalo.me/${HOTLINE_PHONE}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full rounded-xl py-2 text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center justify-center gap-1.5 transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Hỏi giá qua Zalo
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ================= MODE B: BẢNG ĐẶT SỈ MA TRẬN (B2B ORDER GRID) ================= */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700">
              📊 Bảng nhập nhanh theo Ri ({filteredProducts.length} mã) — bấm + / - từng màu hoặc bấm &ldquo;Đủ màu ×1&rdquo;
            </span>
            <span className="text-[11px] text-slate-500">
              Giá gốc khi lấy đủ màu · Chọn lẻ màu +5.000đ/sp
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-600 text-left">
                  <th className="py-2.5 px-3 w-56">Mã &amp; Sản phẩm</th>
                  <th className="py-2.5 px-3 w-28 text-right">Giá sỉ</th>
                  <th className="py-2.5 px-3">Chọn số Ri theo từng màu</th>
                  <th className="py-2.5 px-3 w-36 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((prod) => {
                  const cartItem = cart.find((x) => x.code === prod.code);
                  const rowColors: WsColorOption[] =
                    prod.colors.length > 0
                      ? prod.colors
                      : FALLBACK_COLORS.map((name) => ({ name, img: undefined, stock: 0 }));
                  const pricing = cartItem ? getEffectiveUnitPrice(cartItem) : null;
                  const rowRi = cartItem ? cartItem.lines.reduce((s, l) => s + l.ri, 0) : 0;
                  const rowTotal =
                    cartItem && pricing
                      ? rowRi * RI_TOTAL_PCS * pricing.unitPrice
                      : 0;

                  return (
                    <tr
                      key={prod.code}
                      className={cartItem ? "bg-emerald-50/35" : "hover:bg-slate-50/70"}
                    >
                      <td className="py-3 px-3 align-top">
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => openProductSheet(prod)}
                            className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-slate-100 cursor-pointer"
                          >
                            {prod.img ? (
                              <img src={prod.img} alt={prod.name} className="w-full h-full object-cover" />
                            ) : (
                              <span className="flex items-center justify-center h-full text-lg">👕</span>
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="font-mono text-[10px] text-slate-500 font-bold">
                              {prod.code} · {prod.brand}
                            </div>
                            <div className="font-bold text-slate-800 line-clamp-2 leading-snug">
                              {prod.name}
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {prod.gia > 0 && (
                                <button
                                  type="button"
                                  onClick={() => matrixSelectAllRow(prod)}
                                  className="rounded-md bg-emerald-100 hover:bg-emerald-200 text-[#0A4F3C] px-2 py-0.5 text-[10px] font-extrabold cursor-pointer"
                                >
                                  ✓ Đủ màu ×1
                                </button>
                              )}
                              {cartItem && (
                                <button
                                  type="button"
                                  onClick={() => removeCartItem(prod.code)}
                                  className="rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                                >
                                  Xoá
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        {prod.gia > 0 ? (
                          <>
                            <div className="font-black text-[#0A4F3C]">
                              {fmtVnd(pricing ? pricing.unitPrice : prod.gia)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {fmtVnd((pricing ? pricing.unitPrice : prod.gia) * RI_TOTAL_PCS)}/ri
                            </div>
                            {pricing?.isSurcharged && (
                              <span className="inline-block mt-1 rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[9px] font-bold">
                                +5k lẻ màu
                              </span>
                            )}
                          </>
                        ) : (
                          <a
                            href={`https://zalo.me/${HOTLINE_PHONE}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block rounded-lg bg-blue-50 text-blue-700 border border-blue-200 px-2 py-1 text-[10px] font-bold"
                          >
                            Hỏi Zalo
                          </a>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        {prod.gia <= 0 ? (
                          <span className="text-[11px] text-slate-400 italic">
                            Mẫu chưa niêm yết giá sỉ
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {rowColors.map((c) => {
                              const currentRi =
                                cartItem?.lines.find((l) => l.color === c.name)?.ri || 0;
                              return (
                                <div
                                  key={c.name}
                                  className={`rounded-xl border px-2 py-1.5 flex items-center gap-2 transition ${
                                    currentRi > 0
                                      ? "bg-emerald-50 border-[#0A4F3C]"
                                      : "bg-white border-slate-200"
                                  }`}
                                >
                                  {c.img && (
                                    <img
                                      src={c.img}
                                      alt={c.name}
                                      className="w-6 h-6 rounded-md object-cover border border-slate-200 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-[52px]">
                                    <div className="text-[11px] font-bold text-slate-800 leading-tight">
                                      {c.name}
                                    </div>
                                    <div className="text-[9px] text-slate-400">
                                      {c.stock > 0 ? `Kho ${c.stock}` : "Đặt SX"}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => matrixSetColorRi(prod, c.name, currentRi - 1)}
                                      disabled={currentRi <= 0}
                                      className="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <input
                                      type="number"
                                      min={0}
                                      value={currentRi}
                                      onChange={(e) =>
                                        matrixSetColorRi(
                                          prod,
                                          c.name,
                                          Math.max(0, parseInt(e.target.value, 10) || 0)
                                        )
                                      }
                                      className="w-9 text-center text-xs font-black bg-transparent outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => matrixSetColorRi(prod, c.name, currentRi + 1)}
                                      className="w-6 h-6 rounded-md bg-[#0A4F3C] hover:bg-[#083F30] text-white flex items-center justify-center cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        {rowRi > 0 ? (
                          <div>
                            <div className="font-black text-sm text-[#0A4F3C]">
                              {fmtVnd(rowTotal)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {rowRi} ri · {rowRi * RI_TOTAL_PCS} cái
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= STICKY FLOATING CART BAR ================= */}
      {cart.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl pr-14 sm:pr-0">
          <div className="rounded-2xl bg-slate-950/95 backdrop-blur-md text-white border border-emerald-400/40 shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5" />
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                  {cartSummary.totalModels}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-300 truncate">
                  {cartSummary.totalModels} mã · <strong>{cartSummary.totalRi} ri</strong> (
                  {cartSummary.totalPcs} cái)
                </div>
                <div className="text-base sm:text-lg font-black text-amber-400 leading-tight">
                  {fmtVnd(cartSummary.totalMoney)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-4 sm:px-5 py-2.5 text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer shrink-0 transition shadow-md"
            >
              Đặt hàng ngay <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ================= PRODUCT DETAIL BOTTOM-SHEET / MODAL (MODE A) ================= */}
      {sheetProd && sheetCalc && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSheetProd(null)}
        >
          <div
            className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black text-[#0A4F3C] bg-emerald-100 px-2 py-0.5 rounded-md">
                    {sheetProd.code}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">{sheetProd.brand}</span>
                </div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate mt-0.5">
                  {sheetProd.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSheetProd(null)}
                className="p-2 rounded-xl bg-slate-200/70 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Top media + product info */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5 space-y-2">
                  <div className="aspect-square rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                    {sheetImg ? (
                      <img src={sheetImg} alt={sheetProd.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-5xl text-slate-300">
                        👕
                      </div>
                    )}
                  </div>
                  {sheetProd.gallery.length > 1 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {sheetProd.gallery.slice(0, 8).map((gUrl) => (
                        <button
                          key={gUrl}
                          type="button"
                          onClick={() => setSheetImg(gUrl)}
                          className={`w-11 h-11 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                            sheetImg === gUrl ? "border-[#0A4F3C]" : "border-slate-200"
                          }`}
                        >
                          <img src={gUrl} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-7 space-y-2.5 text-xs">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-xl font-black text-[#0A4F3C]">
                          {fmtVnd(sheetCalc.unitPrice)}
                        </span>
                        <span className="text-slate-500 font-semibold">/cái</span>
                      </div>
                      <span className="text-xs font-bold text-emerald-800">
                        {fmtVnd(sheetCalc.unitPrice * RI_TOTAL_PCS)}/ri
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-900/80 mt-1">
                      {sheetCalc.isSurcharged
                        ? "Đang áp dụng +5.000đ/sp do chọn lẻ màu sẵn kho"
                        : sheetReproduce
                          ? "Chế độ Đặt sản xuất lại: giữ nguyên giá gốc"
                          : "Giá sỉ gốc nhà máy (khi lấy đủ màu của mẫu)"}
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <div>
                      <strong>Chất liệu:</strong> {sheetProd.chatLieu}
                    </div>
                    <div>
                      <strong>Quy cách 1 Ri:</strong> {sheetProd.tiLeSize}
                    </div>
                    <div>
                      <strong>Tồn sẵn kho:</strong>{" "}
                      <span className="font-bold text-[#0A4F3C]">
                        {sheetProd.soLuong > 0 ? `${sheetProd.soLuong} cái` : "Nhận đặt sản xuất"}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 leading-snug">
                    💡 <strong>Chính sách màu:</strong> Lấy <strong>đủ màu</strong> giữ <strong>giá gốc {fmtVnd(sheetProd.gia)}</strong>. Chọn <strong>lẻ màu</strong> sẵn kho phụ thu <strong>+5.000đ/sp</strong> (hoặc bật <em>Đặt SX lại</em> để giữ giá gốc).
                  </div>
                </div>
              </div>

              {/* Color Selection Header + Quick Actions */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black text-slate-800">
                    Chọn màu &amp; số Ri (bấm + ở màu muốn lấy):
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={sheetSelectAllColors}
                      className="rounded-lg bg-emerald-100 hover:bg-emerald-200 text-[#0A4F3C] px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition"
                    >
                      ✓ Đủ tất cả màu × 1 ri (Giá gốc)
                    </button>
                    {sheetLines.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSheetLines([])}
                        className="rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        Xoá hết
                      </button>
                    )}
                  </div>
                </div>

                {/* Color Grid with Real Thumbnails */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(sheetProd.colors.length > 0
                    ? sheetProd.colors
                    : FALLBACK_COLORS.map((name): WsColorOption => ({ name, img: undefined, stock: 0 }))
                  ).map((c) => {
                    const currentRi = sheetLines.find((l) => l.color === c.name)?.ri || 0;
                    return (
                      <div
                        key={c.name}
                        className={`rounded-xl border-2 p-2.5 flex items-center gap-2.5 transition ${
                          currentRi > 0
                            ? "border-[#0A4F3C] bg-emerald-50/50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => c.img && setSheetImg(c.img)}
                          className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 cursor-pointer"
                        >
                          {c.img ? (
                            <img src={c.img} alt={c.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="flex items-center justify-center h-full text-sm">🎨</span>
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-extrabold text-slate-800 truncate">
                            {c.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {c.stock > 0 ? `Sẵn kho: ${c.stock} cái` : "Đặt sản xuất"}
                          </div>
                          {currentRi > 0 && (
                            <div className="text-[10px] font-bold text-[#0A4F3C]">
                              {currentRi * RI_TOTAL_PCS} cái ·{" "}
                              {fmtVnd(currentRi * RI_TOTAL_PCS * sheetCalc.unitPrice)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSheetColorRi(c.name, currentRi - 1)}
                            disabled={currentRi <= 0}
                            className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={currentRi}
                            onChange={(e) =>
                              setSheetColorRi(
                                c.name,
                                Math.max(0, parseInt(e.target.value, 10) || 0)
                              )
                            }
                            className="w-10 text-center text-sm font-black bg-transparent outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setSheetColorRi(c.name, currentRi + 1)}
                            className="w-7 h-7 rounded-lg bg-[#0A4F3C] hover:bg-[#083F30] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Custom Color Surcharge Toggle */}
                {sheetCalc.isCustomColorSelection && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-amber-900">
                      {sheetReproduce ? (
                        <>
                          <strong>🏭 Đang bật Đặt sản xuất lại:</strong> giữ giá gốc{" "}
                          <strong>{fmtVnd(sheetProd.gia)}/sp</strong>.
                        </>
                      ) : (
                        <>
                          <strong>⚠️ Đang chọn lẻ màu hàng kho:</strong> +{fmtVnd(CHON_MAU_SURCHARGE)}
                          /sp ({fmtVnd(sheetProd.gia)} → <strong>{fmtVnd(sheetCalc.unitPrice)}</strong>).
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSheetReproduce((v) => !v)}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold border cursor-pointer transition ${
                        sheetReproduce
                          ? "bg-white border-slate-300 text-slate-700"
                          : "bg-[#0A4F3C] border-[#0A4F3C] text-white"
                      }`}
                    >
                      {sheetReproduce
                        ? "↩ Lấy hàng sẵn kho (+5k)"
                        : "🏭 Đặt SX lại (Giữ giá gốc)"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Sheet Footer */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-slate-500">
                  {sheetCalc.totalRi > 0
                    ? `${sheetCalc.totalRi} ri (${sheetCalc.totalPcs} cái)`
                    : "Chưa chọn màu nào"}
                </div>
                <div className="text-lg font-black text-[#0A4F3C]">
                  {fmtVnd(sheetCalc.totalMoney)}
                </div>
              </div>
              <button
                type="button"
                onClick={confirmSheetToCart}
                className="rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] text-white font-black px-5 py-3 text-sm cursor-pointer transition shadow-md"
              >
                {sheetCalc.totalRi > 0 ? "✓ Lưu vào giỏ hàng" : "Bỏ khỏi giỏ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= CHECKOUT DRAWER (BƯỚC CUỐI: XÁC NHẬN & THÔNG TIN) ================= */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex justify-end"
          onClick={() => setCheckoutOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-950 text-white">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="font-black text-base">Giỏ hàng &amp; Đặt sỉ</h3>
                  <p className="text-[11px] text-slate-300">
                    {cartSummary.totalModels} mã · {cartSummary.totalRi} ri ({cartSummary.totalPcs} cái)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              className="flex-1 overflow-y-auto p-5 space-y-5"
            >
              {/* Cart Items List */}
              <div className="space-y-2.5">
                <div className="text-xs font-black text-slate-700 uppercase tracking-wide">
                  1. Sản phẩm đã chọn ({cart.length} mã)
                </div>
                {cart.map((item) => {
                  const { unitPrice, isCustomColorSelection, isSurcharged } =
                    getEffectiveUnitPrice(item);
                  const itemRi = item.lines.reduce((s, l) => s + l.ri, 0);
                  const itemTotal = itemRi * RI_TOTAL_PCS * unitPrice;
                  const fullProd = products.find((p) => p.code === item.code);

                  return (
                    <div
                      key={item.code}
                      className="rounded-2xl border border-slate-200 p-3 space-y-2 bg-slate-50/60"
                    >
                      <div className="flex items-start gap-2.5">
                        <img
                          src={item.img}
                          alt={item.name}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 leading-snug">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.code} ·{" "}
                            <strong className="text-[#0A4F3C]">{fmtVnd(unitPrice)}/cái</strong>
                            {isSurcharged && (
                              <span className="ml-1.5 rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-bold">
                                +5k lẻ màu
                              </span>
                            )}
                            {item.reproduceMode && (
                              <span className="ml-1.5 rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-bold">
                                Đặt SX lại
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-700 mt-1 font-medium">
                            {item.lines.map((l) => `${l.color} × ${l.ri} ri`).join(" · ")}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCartItem(item.code)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Xoá khỏi giỏ"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/80 text-xs">
                        <div className="flex items-center gap-2">
                          {fullProd && (
                            <button
                              type="button"
                              onClick={() => {
                                setCheckoutOpen(false);
                                openProductSheet(fullProd);
                              }}
                              className="text-[11px] font-bold text-[#0A4F3C] hover:underline cursor-pointer"
                            >
                              Sửa màu/ri
                            </button>
                          )}
                          {isCustomColorSelection && (
                            <button
                              type="button"
                              onClick={() => toggleCartItemReproduce(item.code)}
                              className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer flex items-center gap-0.5"
                            >
                              <Factory className="w-3 h-3" />
                              {item.reproduceMode ? "Về sẵn kho (+5k)" : "Đặt SX lại (Giá gốc)"}
                            </button>
                          )}
                        </div>
                        <div className="font-black text-[#0A4F3C]">
                          {itemRi * RI_TOTAL_PCS} cái = {fmtVnd(itemTotal)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Customer Info Form (FINAL STEP) */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="text-xs font-black text-slate-700 uppercase tracking-wide">
                  2. Thông tin nhận hàng
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 mb-1 block">
                      Họ tên *
                    </label>
                    <input
                      required
                      value={customer.name}
                      onChange={(e) => setCustomer((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Nguyễn Văn A"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 mb-1 block">
                      Số điện thoại / Zalo *
                    </label>
                    <input
                      required
                      type="tel"
                      value={customer.phone}
                      onChange={(e) => setCustomer((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="0912 345 678"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 mb-1 block">
                    Cửa hàng / Doanh nghiệp
                  </label>
                  <input
                    value={customer.congTy}
                    onChange={(e) => setCustomer((p) => ({ ...p, congTy: e.target.value }))}
                    placeholder="Shop Thời Trang ABC (tuỳ chọn)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#0A4F3C]" /> Địa chỉ giao hàng *
                  </label>
                  <input
                    required
                    value={customer.diaChi}
                    onChange={(e) => setCustomer((p) => ({ ...p, diaChi: e.target.value }))}
                    placeholder="Số nhà, đường, Quận/Huyện, Tỉnh/TP..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 mb-1.5 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-[#0A4F3C]" /> Hình thức thanh toán / cọc
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "coc-30" as const, label: "Cọc 30% CK" },
                      { id: "cod" as const, label: "COD nhận hàng" },
                      { id: "cong-no" as const, label: "Công nợ đại lý" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCustomer((p) => ({ ...p, thanhToan: opt.id }))}
                        className={`rounded-xl py-2 px-2 text-[11px] font-bold border cursor-pointer transition ${
                          customer.thanhToan === opt.id
                            ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                            : "bg-white text-slate-600 border-slate-200 hover:border-[#0A4F3C]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 mb-1 block">
                    Ghi chú (nhà xe, chành xe, thời gian nhận...)
                  </label>
                  <textarea
                    rows={2}
                    value={customer.ghiChu}
                    onChange={(e) => setCustomer((p) => ({ ...p, ghiChu: e.target.value }))}
                    placeholder="VD: Gửi chành xe Phương Trang về Cần Thơ..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#0A4F3C] outline-none resize-none"
                  />
                </div>
              </div>

              {/* Sticky Submit inside Drawer */}
              <div className="rounded-2xl bg-slate-950 text-white p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>
                    Tổng cộng ({cartSummary.totalRi} ri · {cartSummary.totalPcs} cái)
                  </span>
                  <span className="text-xl font-black text-amber-400">
                    {fmtVnd(cartSummary.totalMoney)}
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-black py-3 text-sm cursor-pointer transition flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  {submitting ? "Đang gửi đơn hàng..." : "Xác nhận gửi đơn về POLOMIMIN"}
                </button>
                <div className="text-[10px] text-slate-400 text-center">
                  Hotline xác nhận &amp; giữ hàng kho: {HOTLINE_DISPLAY}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= REORDER MODAL (ĐẶT LẠI ĐƠN GẦN NHẤT) ================= */}
      {reorderOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReorderOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-base text-slate-900">↺ Đặt lại đơn sỉ gần nhất</h3>
              <button
                type="button"
                onClick={() => setReorderOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Nhập số điện thoại anh/chị đã dùng đặt sỉ lần trước để đổ nhanh toàn bộ mã hàng &amp; số Ri vào giỏ.
            </p>
            <input
              type="tel"
              value={reorderPhone}
              onChange={(e) => setReorderPhone(e.target.value)}
              placeholder="0912 345 678"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-[#0A4F3C] outline-none"
            />
            <button
              type="button"
              disabled={reorderLoading}
              onClick={() => void handleLookupReorder()}
              className="w-full rounded-xl bg-[#0A4F3C] hover:bg-[#083F30] disabled:opacity-60 text-white font-bold py-2.5 text-sm cursor-pointer transition"
            >
              {reorderLoading ? "Đang tìm đơn cũ..." : "Tìm & đổ vào giỏ hàng"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
