"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Send,
  X,
} from "lucide-react";
import type { SanPham } from "@/lib/data/san-pham";
import type { TonKhoTheoSanPham } from "@/lib/data/ton-kho-theo-mau";
import { resolveProductDisplayMedia } from "@/components/danh-muc-sp/product-media-utils";

type BrandChoice = "ALL" | "POLOMIMIN" | "MAN PJ";
type SourceChoice = "con-hang" | "tat-ca" | "dang-san-xuat";

interface SkuColorInfo {
  name: string;
  sku: string;
  qty: number;
  img?: string;
}

interface EnrichedCatalogRow {
  sp: SanPham;
  code: string;
  lcId: string;
  brand: "POLOMIMIN" | "MAN PJ";
  total: number;
  perColor: SkuColorInfo[];
  img: string;
  absImg: string;
  priceVal: number;
}

function detectBrand(sp: SanPham): "POLOMIMIN" | "MAN PJ" {
  const th = String(sp.thuongHieu || "").toLowerCase();
  const code = String(sp.maSP || sp.id || "").toUpperCase();
  const name = String(sp.tenSP || "").toUpperCase();
  if (
    th.includes("man") ||
    code.startsWith("PJ") ||
    code.startsWith("BPJ") ||
    code.startsWith("TPJ") ||
    name.includes("MANPJ") ||
    name.includes("MAN PJ")
  ) {
    return "MAN PJ";
  }
  return "POLOMIMIN";
}

function getAbsoluteImgUrl(raw?: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("data:")) {
    return s;
  }
  return `https://mimin.vn${s.startsWith("/") ? s : `/${s}`}`;
}

function getPrimaryImage(sp: SanPham): string {
  const media = resolveProductDisplayMedia(sp);
  return (
    sp.dsMau?.find((m) => Boolean(m.img))?.img ||
    media?.coverImage ||
    sp.hinhAnh ||
    ""
  );
}

function getStockBreakdown(
  sp: SanPham,
  tonKho: TonKhoTheoSanPham
): { total: number; perColor: SkuColorInfo[] } {
  const tonMap =
    tonKho[sp.id] ||
    (sp.maSP ? tonKho[sp.maSP] : undefined) ||
    (sp.id ? tonKho[sp.id.toUpperCase()] : undefined);

  const perColor: SkuColorInfo[] = [];
  let total = 0;

  for (const m of sp.dsMau || []) {
    let qty = 0;
    if (tonMap) {
      const mNorm = String(m.ten || "").trim().toLowerCase();
      const matchedKey = Object.keys(tonMap).find(
        (k) => k.trim().toLowerCase() === mNorm
      );
      if (matchedKey && Array.isArray(tonMap[matchedKey])) {
        qty = tonMap[matchedKey].reduce((s, r) => s + (Number(r.sl) || 0), 0);
      }
    }
    if (qty === 0 && Number(m.soLuongKho) > 0) {
      qty = Number(m.soLuongKho);
    }
    total += qty;
    perColor.push({
      name: m.ten || "Mặc định",
      sku: m.maSKU || m.ten || "",
      qty,
      img: m.img || m.hinhAnhChiTiet?.[0] || "",
    });
  }

  if (total === 0 && tonMap) {
    for (const [colorName, rows] of Object.entries(tonMap)) {
      const q = (rows || []).reduce((s, r) => s + (Number(r.sl) || 0), 0);
      if (q > 0) {
        total += q;
        perColor.push({ name: colorName, sku: colorName, qty: q });
      }
    }
  }

  return { total, perColor };
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 6500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = "#E2E8F0";
  ctx.fillRect(x, y, w, h);
  if (img) {
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#94A3B8";
    ctx.font = "bold 12px Inter, sans-serif";
    ctx.fillText("Ảnh SP", x + w / 2 - 20, y + h / 2 + 4);
  }
  ctx.restore();
}

/**
 * Vẽ ảnh PNG Catalogue độ nét cao: mỗi dòng 1 sản phẩm gồm
 * [Ảnh đại diện lớn] + [Mã SP, Tên, Tồn kho, Giá sỉ] + [Dải ảnh tất cả các màu SKU kèm số lượng từng màu].
 */
async function renderFullSkuCatalogPagePng(params: {
  title: string;
  subtitle: string;
  pageLabel: string;
  items: EnrichedCatalogRow[];
  qtyLabel: string;
  includePrice: boolean;
}): Promise<Blob> {
  const width = 1120;
  const pad = 24;
  const headerH = 104;
  const footerH = 44;
  const rowH = 224;
  const rowGap = 14;
  const height =
    headerH + pad + params.items.length * rowH + Math.max(0, params.items.length - 1) * rowGap + pad + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Background
  ctx.fillStyle = "#F1F5F9";
  ctx.fillRect(0, 0, width, height);

  // Header
  const grad = ctx.createLinearGradient(0, 0, width, headerH);
  grad.addColorStop(0, "#062E22");
  grad.addColorStop(1, "#0A4F3C");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = "#FBBF24";
  ctx.font = "bold 13px Inter, Segoe UI, sans-serif";
  ctx.fillText("CÔNG TY TNHH DỆT MAY GIÀU SANG · HOTLINE / ZALO: 0774.480.916", pad, 30);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 26px Inter, Segoe UI, sans-serif";
  ctx.fillText(params.title, pad, 64);

  ctx.fillStyle = "#A7F3D0";
  ctx.font = "600 14px Inter, Segoe UI, sans-serif";
  ctx.fillText(params.subtitle, pad, 88);

  if (params.pageLabel) {
    ctx.fillStyle = "#FDE047";
    ctx.font = "900 15px Inter, Segoe UI, sans-serif";
    const pw = ctx.measureText(params.pageLabel).width;
    ctx.fillText(params.pageLabel, width - pad - pw, 64);
  }

  // Preload ALL unique image URLs (both main images & SKU color images) in parallel
  const urlSet = new Set<string>();
  for (const item of params.items) {
    if (item.img) urlSet.add(item.img);
    for (const c of item.perColor) {
      if (c.img) urlSet.add(c.img);
    }
  }
  const urlList = Array.from(urlSet);
  const loadedEntries = await Promise.all(
    urlList.map(async (u) => [u, await loadCorsImage(u)] as const)
  );
  const imgCache = new Map<string, HTMLImageElement | null>(loadedEntries);

  params.items.forEach((item, idx) => {
    const x = pad;
    const y = headerH + pad + idx * (rowH + rowGap);
    const cardW = width - pad * 2;

    // Card background
    ctx.save();
    drawRoundedRect(ctx, x, y, cardW, rowH, 16);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Left: Main Product Photo (168 x 200)
    const mainW = 168;
    const mainH = rowH - 24;
    const mainImg = item.img ? imgCache.get(item.img) || null : null;
    drawCoverImage(ctx, mainImg, x + 12, y + 12, mainW, mainH, 12);

    // Brand Pill on Main Photo
    ctx.save();
    const bW = item.brand === "MAN PJ" ? 68 : 88;
    drawRoundedRect(ctx, x + 18, y + 18, bW, 22, 11);
    ctx.fillStyle = item.brand === "MAN PJ" ? "#4F46E5" : "#0A4F3C";
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 11px Inter, sans-serif";
    ctx.fillText(item.brand, x + 26, y + 33);
    ctx.restore();

    // Right content area
    const rx = x + 12 + mainW + 18;
    const rw = cardW - (12 + mainW + 18 + 14);

    // Top row: Code + Name + Total Stock Badge
    ctx.fillStyle = "#0A4F3C";
    ctx.font = "900 18px monospace";
    const codeDisplay = item.lcId ? `${item.code} (${item.lcId})` : item.code;
    ctx.fillText(codeDisplay, rx, y + 34);

    // Stock pill on top-right
    const riCount = Math.round(item.total / 8);
    const stockBadge = `${params.qtyLabel}: ${item.total.toLocaleString("vi-VN")} cái (~${riCount} ri)`;
    ctx.font = "800 13px Inter, sans-serif";
    const sbW = ctx.measureText(stockBadge).width + 20;
    ctx.save();
    drawRoundedRect(ctx, rx + rw - sbW, y + 14, sbW, 28, 14);
    ctx.fillStyle = "#DCFCE7";
    ctx.fill();
    ctx.strokeStyle = "#86EFAC";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#065F46";
    ctx.fillText(stockBadge, rx + rw - sbW + 10, y + 33);
    ctx.restore();

    // Product Name + Price
    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 15px Inter, sans-serif";
    const nameStr =
      item.sp.tenSP.length > 56 ? `${item.sp.tenSP.slice(0, 55)}…` : item.sp.tenSP;
    ctx.fillText(nameStr, rx, y + 58);

    if (params.includePrice && item.priceVal > 0) {
      ctx.fillStyle = "#B45309";
      ctx.font = "800 13px Inter, sans-serif";
      const pTxt = `Giá sỉ: ${item.priceVal.toLocaleString("vi-VN")}đ/cái`;
      const pW = ctx.measureText(pTxt).width;
      ctx.fillText(pTxt, rx + rw - pW, y + 58);
    }

    // SKU Color Image Strip
    const skus = item.perColor.slice(0, 8);
    const skuY = y + 72;
    const skuW = 96;
    const skuImgH = 98;
    const skuGap = 10;

    skus.forEach((c, cIdx) => {
      const cx = rx + cIdx * (skuW + skuGap);
      if (cx + skuW > rx + rw + 4) return;

      // SKU frame
      ctx.save();
      drawRoundedRect(ctx, cx, skuY, skuW, skuImgH + 38, 10);
      ctx.fillStyle = "#F8FAFC";
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      const cImg = c.img ? imgCache.get(c.img) || null : null;
      drawCoverImage(ctx, cImg, cx + 4, skuY + 4, skuW - 8, skuImgH - 4, 7);

      // Color name
      ctx.fillStyle = "#1E293B";
      ctx.font = "bold 11px Inter, sans-serif";
      const cname = c.name.length > 12 ? `${c.name.slice(0, 11)}…` : c.name;
      ctx.fillText(cname, cx + 6, skuY + skuImgH + 14);

      // Color qty
      ctx.fillStyle = c.qty > 0 ? "#047857" : "#94A3B8";
      ctx.font = "800 11px Inter, sans-serif";
      ctx.fillText(
        c.qty > 0 ? `${c.qty.toLocaleString("vi-VN")} cái` : "Đặt SX",
        cx + 6,
        skuY + skuImgH + 30
      );
    });
  });

  // Footer
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, height - footerH, width, footerH);
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "600 13px Inter, sans-serif";
  ctx.fillText(
    "🛒 Xem & đặt sỉ trực tiếp: https://mimin.vn/brand/  ·  📞 Hotline / Zalo: 0774.480.916",
    pad,
    height - 16
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Không xuất được ảnh PNG"));
    }, "image/png");
  });
}

export function SendCatalogZaloModal({
  open,
  onClose,
  dsSanPham,
  dsMauDangSanXuat,
  tonKho,
  defaultBrand = "ALL",
}: {
  open: boolean;
  onClose: () => void;
  dsSanPham: SanPham[];
  dsMauDangSanXuat: SanPham[];
  tonKho: TonKhoTheoSanPham;
  defaultBrand?: BrandChoice;
}) {
  const [brand, setBrand] = useState<BrandChoice>(defaultBrand);
  const [source, setSource] = useState<SourceChoice>("con-hang");
  const [includeColorDetail, setIncludeColorDetail] = useState(true);
  const [includeImageLinks, setIncludeImageLinks] = useState(false);
  const [includePrice, setIncludePrice] = useState(true);
  const [includeStoreLink, setIncludeStoreLink] = useState(true);
  const [customerPhone, setCustomerPhone] = useState("");
  const [customText, setCustomText] = useState("");
  const [isEditedManually, setIsEditedManually] = useState(false);
  const [renderingImg, setRenderingImg] = useState(false);
  const [copyingCode, setCopyingCode] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBrand(defaultBrand);
      setIsEditedManually(false);
    }
  }, [open, defaultBrand]);

  const baseList = useMemo(() => {
    if (source === "dang-san-xuat") return dsMauDangSanXuat;
    if (source === "con-hang") {
      return dsSanPham.filter((sp) => {
        const { total } = getStockBreakdown(sp, tonKho);
        return (
          total > 0 &&
          sp.trangThai !== "het-hang" &&
          sp.trangThai !== "ngung-kinh-doanh"
        );
      });
    }
    return dsSanPham;
  }, [dsSanPham, dsMauDangSanXuat, source, tonKho]);

  const brandCounts = useMemo(() => {
    let polomimin = 0;
    let manpj = 0;
    for (const sp of baseList) {
      if (detectBrand(sp) === "MAN PJ") manpj += 1;
      else polomimin += 1;
    }
    return { all: baseList.length, polomimin, manpj };
  }, [baseList]);

  const filteredItems = useMemo(() => {
    if (brand === "ALL") return baseList;
    return baseList.filter((sp) => detectBrand(sp) === brand);
  }, [baseList, brand]);

  const enrichedPreview = useMemo<EnrichedCatalogRow[]>(() => {
    return filteredItems.map((sp) => {
      const { total, perColor } = getStockBreakdown(sp, tonKho);
      const code = sp.maSP || sp.id;
      const img = getPrimaryImage(sp);
      const absImg = getAbsoluteImgUrl(img);
      const priceVal = sp.giaBanSi || sp.giaBanDuKien || sp.giaBanLe || 0;
      return {
        sp,
        code,
        lcId: source === "dang-san-xuat" && sp.id !== code ? sp.id : "",
        brand: detectBrand(sp),
        total,
        perColor,
        img,
        absImg,
        priceVal,
      };
    });
  }, [filteredItems, tonKho, source]);

  const generatedMessage = useMemo(() => {
    const todayStr = new Date().toLocaleDateString("vi-VN");
    const brandTitle =
      brand === "ALL"
        ? "POLOMIMIN® & MAN PJ®"
        : brand === "POLOMIMIN"
          ? "POLOMIMIN®"
          : "MAN PJ®";
    const modeLabel =
      source === "dang-san-xuat"
        ? "MẪU ĐANG SẢN XUẤT"
        : source === "con-hang"
          ? "MẪU SẴN KHO HIỆN TẠI"
          : "TOÀN BỘ DANH MỤC SẢN PHẨM";

    const grandTotalQty = enrichedPreview.reduce((s, x) => s + x.total, 0);
    const qtyLabel = source === "dang-san-xuat" ? "SL cắt" : "Tồn";

    const lines = enrichedPreview.map((item, idx) => {
      const lcBadge = item.lcId ? ` [${item.lcId}]` : "";
      const pricePart =
        includePrice && item.priceVal > 0
          ? ` · Giá sỉ: ${item.priceVal.toLocaleString("vi-VN")}đ`
          : "";

      let colorLine = "";
      if (includeColorDetail && item.perColor.length > 0) {
        const nonZero = item.perColor.filter((c) => c.qty > 0);
        const listToShow = nonZero.length > 0 ? nonZero : item.perColor;
        colorLine = `\n   • Màu (${listToShow.length}): ${listToShow
          .map((c) => (c.qty > 0 ? `${c.name} (${c.qty})` : c.name))
          .join(" · ")}`;
      }

      const imgLine =
        includeImageLinks && item.absImg ? `\n   • 🖼️ Ảnh: ${item.absImg}` : "";

      return `${idx + 1}. ${item.code}${lcBadge} — ${item.sp.tenSP}\n   • ${qtyLabel}: ${item.total.toLocaleString("vi-VN")} cái${pricePart}${colorLine}${imgLine}`;
    });

    const header = [
      `📦 BẢNG ${modeLabel} — ${brandTitle}`,
      `📅 Cập nhật ngày ${todayStr} · ${enrichedPreview.length} mẫu · Tổng: ${grandTotalQty.toLocaleString("vi-VN")} cái (~${Math.round(grandTotalQty / 8).toLocaleString("vi-VN")} ri)`,
      "────────────────────",
    ].join("\n");

    const footerParts = [
      "────────────────────",
      includeStoreLink ? "🛒 Xem đủ ảnh & đặt sỉ trực tiếp: https://mimin.vn/brand/" : "",
      "📞 Hotline / Zalo sỉ: 0774.480.916",
    ].filter(Boolean);

    if (lines.length === 0) {
      return `${header}\n(Chưa có mẫu nào phù hợp bộ lọc đã chọn)\n${footerParts.join("\n")}`;
    }

    return `${header}\n${lines.join("\n")}\n${footerParts.join("\n")}`;
  }, [
    enrichedPreview,
    brand,
    source,
    includeColorDetail,
    includeImageLinks,
    includePrice,
    includeStoreLink,
  ]);

  useEffect(() => {
    if (!isEditedManually) {
      setCustomText(generatedMessage);
    }
  }, [generatedMessage, isEditedManually]);

  if (!open) return null;

  const finalText = isEditedManually ? customText : generatedMessage;
  const qtyLabel = source === "dang-san-xuat" ? "SL cắt" : "Tồn";
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(enrichedPreview.length / pageSize));

  const openZaloTarget = () => {
    const cleanPhone = customerPhone.replace(/[\s.\-()]/g, "");
    const zaloUrl =
      cleanPhone.length >= 9
        ? `https://zalo.me/${cleanPhone}`
        : "https://chat.zalo.me/";
    window.open(zaloUrl, "_blank", "noopener,noreferrer");
  };

  const handleCopyOnly = async () => {
    try {
      await navigator.clipboard.writeText(finalText);
      toast.success(`Đã sao chép danh sách chữ ${enrichedPreview.length} mẫu!`);
    } catch {
      toast.error("Không thể sao chép vào clipboard");
    }
  };

  const handleCopyAndOpenZalo = async () => {
    try {
      await navigator.clipboard.writeText(finalText);
    } catch {
      /* ignore */
    }
    openZaloTarget();
    toast.success("Đã sao chép danh sách chữ & mở Zalo — bấm Ctrl+V để gửi!");
  };

  // Render & Copy or Download FULL SKU Catalog PNG(s)
  const handleBuildCatalogImages = async (mode: "copy-page" | "download-all", pageIndex = 0) => {
    if (enrichedPreview.length === 0 || renderingImg) return;
    setRenderingImg(true);
    try {
      const todayStr = new Date().toLocaleDateString("vi-VN");
      const brandTitle =
        brand === "ALL"
          ? "POLOMIMIN® & MAN PJ®"
          : brand === "POLOMIMIN"
            ? "POLOMIMIN®"
            : "MAN PJ®";
      const totalQty = enrichedPreview.reduce((s, x) => s + x.total, 0);
      const dateSlug = new Date().toISOString().slice(0, 10);

      if (mode === "download-all") {
        for (let p = 0; p < totalPages; p++) {
          const slice = enrichedPreview.slice(p * pageSize, (p + 1) * pageSize);
          const blob = await renderFullSkuCatalogPagePng({
            title: `BẢNG MẪU & ẢNH SKU — ${brandTitle}`,
            subtitle: `Ngày ${todayStr} · ${enrichedPreview.length} mẫu · Tổng ${totalQty.toLocaleString("vi-VN")} cái (~${Math.round(totalQty / 8).toLocaleString("vi-VN")} ri)`,
            pageLabel: totalPages > 1 ? `Trang ${p + 1} / ${totalPages}` : "",
            items: slice,
            qtyLabel,
            includePrice,
          });
          const dlUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = dlUrl;
          a.download = `Catalogue-SKU-${brand.replace(/\s+/g, "-")}-${dateSlug}-trang-${p + 1}.png`;
          a.click();
          URL.revokeObjectURL(dlUrl);
        }
        toast.success(
          `Đã tải ${totalPages} ảnh Catalogue (đủ ảnh chính + ảnh SKU từng màu) — anh kéo thả vào Zalo gửi ngay!`
        );
      } else {
        const slice = enrichedPreview.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
        const blob = await renderFullSkuCatalogPagePng({
          title: `BẢNG MẪU & ẢNH SKU — ${brandTitle}`,
          subtitle: `Ngày ${todayStr} · ${enrichedPreview.length} mẫu · Tổng ${totalQty.toLocaleString("vi-VN")} cái (~${Math.round(totalQty / 8).toLocaleString("vi-VN")} ri)`,
          pageLabel: totalPages > 1 ? `Trang ${pageIndex + 1} / ${totalPages}` : "",
          items: slice,
          qtyLabel,
          includePrice,
        });

        if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          openZaloTarget();
          toast.success(
            totalPages > 1
              ? `Đã copy ẢNH Trang ${pageIndex + 1}/${totalPages} (đủ ảnh chính + ảnh SKU) & mở Zalo — bấm Ctrl+V để gửi!`
              : "Đã copy ẢNH BẢNG MẪU (đủ ảnh chính + ảnh SKU từng màu) & mở Zalo — bấm Ctrl+V để gửi!"
          );
        } else {
          const dlUrl = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = dlUrl;
          a.download = `Catalogue-SKU-${brand.replace(/\s+/g, "-")}-trang-${pageIndex + 1}.png`;
          a.click();
          URL.revokeObjectURL(dlUrl);
          toast.info("Trình duyệt không hỗ trợ copy ảnh — em đã tải ảnh PNG về để anh thả vào Zalo!");
        }
      }
    } catch {
      toast.error("Chưa xuất được ảnh bảng mẫu. Anh thử lại giúp em nhé.");
    } finally {
      setRenderingImg(false);
    }
  };

  // Copy 1 single product PNG card (Main photo + ALL SKU color photos!)
  const handleCopySingleProductImage = async (item: EnrichedCatalogRow) => {
    setCopyingCode(item.code);
    try {
      const todayStr = new Date().toLocaleDateString("vi-VN");
      const blob = await renderFullSkuCatalogPagePng({
        title: `${item.code} — ${item.brand}®`,
        subtitle: `Ngày ${todayStr} · ${item.sp.tenSP}`,
        pageLabel: `${item.perColor.length} màu SKU`,
        items: [item],
        qtyLabel,
        includePrice,
      });
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(`Đã copy ẢNH ${item.code} (ảnh chính + ${item.perColor.length} ảnh SKU) — dán Ctrl+V vào Zalo ngay!`);
      } else {
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = dlUrl;
        a.download = `${item.code}-SKU.png`;
        a.click();
        URL.revokeObjectURL(dlUrl);
        toast.info(`Đã tải ảnh ${item.code}-SKU.png về máy!`);
      }
    } catch {
      toast.error(`Chưa copy được ảnh ${item.code}`);
    } finally {
      setCopyingCode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl border border-blue-200 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0058D6] via-[#0068FF] to-[#0A7CFF] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black leading-tight">
                Gửi Bảng Mẫu (Đủ Ảnh Chính + Ảnh Màu SKU) qua Zalo
              </h3>
              <p className="text-[11px] text-blue-100 mt-0.5">
                Xuất ảnh Catalogue hiển thị trực tiếp ảnh sản phẩm &amp; tất cả ảnh màu SKU kèm số lượng — dán Ctrl+V thẳng vào Zalo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* 1. Chọn Thương hiệu */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
              1. Chọn thương hiệu muốn gửi
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "POLOMIMIN" as const, label: "POLOMIMIN", count: brandCounts.polomimin, activeCls: "bg-[#0A4F3C] text-white border-[#0A4F3C]" },
                { id: "MAN PJ" as const, label: "MAN PJ", count: brandCounts.manpj, activeCls: "bg-indigo-600 text-white border-indigo-600" },
                { id: "ALL" as const, label: "Cả 2 thương hiệu", count: brandCounts.all, activeCls: "bg-slate-900 text-white border-slate-900" },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setBrand(b.id);
                    setIsEditedManually(false);
                  }}
                  className={`rounded-2xl py-2.5 px-3 border-2 text-xs font-extrabold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                    brand === b.id
                      ? `${b.activeCls} shadow-md`
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400"
                  }`}
                >
                  <span>{b.label}</span>
                  <span className={`text-[10px] font-bold ${brand === b.id ? "text-white/85" : "text-slate-400"}`}>
                    {b.count} mẫu
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Nguồn + Nút copy từng trang ảnh Catalogue */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "con-hang" as const, label: "Còn hàng" },
                { id: "tat-ca" as const, label: "Tất cả SP" },
                { id: "dang-san-xuat" as const, label: "Đang SX" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSource(s.id);
                    setIsEditedManually(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    source === s.id
                      ? "bg-[#0A4F3C] text-white border-[#0A4F3C]"
                      : "bg-white text-slate-600 border-slate-200 hover:border-[#0A4F3C]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {totalPages > 1 &&
                Array.from({ length: totalPages }).map((_, pIdx) => (
                  <button
                    key={pIdx}
                    type="button"
                    disabled={renderingImg}
                    onClick={() => void handleBuildCatalogImages("copy-page", pIdx)}
                    className="rounded-lg bg-white hover:bg-emerald-100 text-[#0A4F3C] border border-emerald-300 px-2.5 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    🖼️ Copy Trang {pIdx + 1}
                  </button>
                ))}
              <button
                type="button"
                disabled={renderingImg || enrichedPreview.length === 0}
                onClick={() => void handleBuildCatalogImages("download-all")}
                className="rounded-lg bg-[#0A4F3C] hover:bg-[#083F30] text-white px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {renderingImg ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Tải đủ {totalPages} ảnh PNG
              </button>
            </div>
          </div>

          {/* 2. Danh sách trực quan: Ảnh Chính + TẤT CẢ Ảnh Màu SKU từng mã */}
          <div className="space-y-2">
            <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
              2. Xem trước Ảnh Chính &amp; Ảnh Màu SKU ({enrichedPreview.length} mẫu — bấm Copy ảnh từng mẫu để dán Zalo)
            </div>

            {enrichedPreview.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400">
                Không có mẫu nào phù hợp bộ lọc.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {enrichedPreview.map((item) => (
                  <div
                    key={`${item.sp.id}-${item.code}`}
                    className="rounded-2xl border border-slate-200 bg-white p-2.5 flex flex-col sm:flex-row gap-3 items-start shadow-2xs"
                  >
                    {/* Main Photo */}
                    <div className="relative w-20 h-24 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      {item.img ? (
                        <img
                          src={item.img}
                          alt={item.sp.tenSP}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-2xl text-slate-300">
                          👕
                        </div>
                      )}
                      <span
                        className={`absolute top-1 left-1 rounded-full px-1.5 py-0.5 text-[8px] font-black text-white ${
                          item.brand === "MAN PJ" ? "bg-indigo-600" : "bg-[#0A4F3C]"
                        }`}
                      >
                        {item.brand}
                      </span>
                    </div>

                    {/* Details + ALL SKU Color Photos */}
                    <div className="flex-1 min-w-0 space-y-2 w-full">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-black text-[#0A4F3C] mr-2">
                            {item.code}
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            {item.sp.tenSP}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 text-[10px] font-black">
                            {qtyLabel}: {item.total.toLocaleString("vi-VN")} cái
                          </span>
                          <button
                            type="button"
                            disabled={copyingCode === item.code}
                            onClick={() => void handleCopySingleProductImage(item)}
                            className="rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 px-2 py-1 text-[10px] font-extrabold cursor-pointer transition inline-flex items-center gap-1"
                          >
                            {copyingCode === item.code ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            Copy ảnh + SKU
                          </button>
                        </div>
                      </div>

                      {/* SKU Color Thumbnails */}
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {item.perColor.map((c, cIdx) => (
                          <div
                            key={`${c.name}-${cIdx}`}
                            className="w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-1 text-center"
                          >
                            <div className="w-12 h-12 rounded-md overflow-hidden bg-slate-200 mx-auto">
                              {c.img ? (
                                <img
                                  src={c.img}
                                  alt={c.name}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                                  🎨
                                </div>
                              )}
                            </div>
                            <div className="text-[9px] font-bold text-slate-700 truncate mt-0.5">
                              {c.name}
                            </div>
                            <div className="text-[9px] font-black text-emerald-700">
                              {c.qty > 0 ? `${c.qty}` : "SX"}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tùy chọn & SĐT Zalo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-2xl p-3 border border-slate-200">
            <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={includeColorDetail}
                  onChange={(e) => {
                    setIncludeColorDetail(e.target.checked);
                    setIsEditedManually(false);
                  }}
                  className="accent-blue-600 w-4 h-4"
                />
                Kèm chi tiết số lượng từng màu (trong tin chữ)
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={includeImageLinks}
                  onChange={(e) => {
                    setIncludeImageLinks(e.target.checked);
                    setIsEditedManually(false);
                  }}
                  className="accent-blue-600 w-4 h-4"
                />
                Kèm link URL ảnh trong tin chữ (mặc định tắt cho gọn)
              </label>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 block">
                SĐT Zalo khách muốn mở thẳng (tuỳ chọn)
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="VD: 0912345678 (để trống = mở Zalo chung)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          {/* 3. Nội dung chữ gọn gàng đi kèm */}
          <div className="space-y-1">
            <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
              3. Tin nhắn chữ gọn gàng (tùy chọn gửi kèm sau khi dán ảnh)
            </div>
            <textarea
              rows={5}
              value={finalText}
              onChange={(e) => {
                setCustomText(e.target.value);
                setIsEditedManually(true);
              }}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white p-3 text-xs font-mono leading-relaxed text-slate-800 focus:border-blue-500 outline-none resize-y"
            />
          </div>
        </div>

        {/* Footer — Ưu tiên nút Copy Ảnh Catalogue (có đủ ảnh chính + ảnh SKU) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopyOnly()}
            className="rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            <Copy className="w-4 h-4" /> Copy chữ
          </button>
          <button
            type="button"
            onClick={() => void handleCopyAndOpenZalo()}
            className="rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold px-3.5 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            <Send className="w-3.5 h-3.5" /> Copy chữ &amp; Mở Zalo
          </button>
          <button
            type="button"
            disabled={renderingImg || enrichedPreview.length === 0}
            onClick={() => void handleBuildCatalogImages("copy-page", 0)}
            className="rounded-xl bg-[#0068FF] hover:bg-[#0055D4] disabled:opacity-50 text-white font-black px-5 py-2.5 text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition shadow-md"
          >
            {renderingImg ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ImageIcon className="w-4 h-4" />
            )}
            <span>Copy Ảnh (Chính + SKU) &amp; Mở Zalo</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
