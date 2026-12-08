import type { LenhCat } from "./data/lenh-cat-store";
import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import {
  extractPoLenhCatIds,
  normalizeMaterialText,
  phanTichVatTuLenhCat,
  type KhoVatTuInput,
  type VatTuKhoLine,
} from "./dieu-phoi-vat-tu";
import { supabase, isSupabaseEnabled } from "./supabase/client";
import { LOCAL_ACCOUNT_MODE } from "./local-account-mode";

export const ZALO_NCC_GROUPS_DOC_ID = "__zalo_ncc_groups_v1__";
export const ZALO_NCC_GROUPS_STORAGE_KEY = "mimin_zalo_ncc_groups_v1";

export interface ZaloNccGroupConfig {
  defaultGroupLink: string;
  groupLinksByNcc: Record<string, string>;
  updatedAt?: string;
  updatedBy?: string;
}

export const EMPTY_ZALO_GROUP_CONFIG: ZaloNccGroupConfig = {
  defaultGroupLink: "",
  groupLinksByNcc: {},
};

export function normalizeZaloGroupLink(raw: string | null | undefined): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^(zalo\.me|chat\.zalo\.me)\//i.test(clean)) return `https://${clean}`;
  return clean;
}

export function isValidZaloUrl(raw: string | null | undefined): boolean {
  const url = normalizeZaloGroupLink(raw);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function resolveZaloGroupLink(
  config: ZaloNccGroupConfig,
  maNcc?: string | null
): string {
  const cleanMa = String(maNcc || "").trim();
  if (cleanMa && config.groupLinksByNcc[cleanMa]) {
    return normalizeZaloGroupLink(config.groupLinksByNcc[cleanMa]);
  }
  return normalizeZaloGroupLink(config.defaultGroupLink);
}

export function readLocalZaloGroupConfig(): ZaloNccGroupConfig {
  if (typeof window === "undefined") return EMPTY_ZALO_GROUP_CONFIG;
  try {
    const raw = localStorage.getItem(ZALO_NCC_GROUPS_STORAGE_KEY);
    if (!raw) return EMPTY_ZALO_GROUP_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ZaloNccGroupConfig>;
    return {
      defaultGroupLink: normalizeZaloGroupLink(parsed.defaultGroupLink),
      groupLinksByNcc:
        parsed.groupLinksByNcc && typeof parsed.groupLinksByNcc === "object"
          ? { ...parsed.groupLinksByNcc }
          : {},
      updatedAt: parsed.updatedAt,
      updatedBy: parsed.updatedBy,
    };
  } catch {
    return EMPTY_ZALO_GROUP_CONFIG;
  }
}

export function writeLocalZaloGroupConfig(config: ZaloNccGroupConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ZALO_NCC_GROUPS_STORAGE_KEY, JSON.stringify(config));
  } catch {}
}

export async function fetchZaloGroupConfigFromSupabase(): Promise<ZaloNccGroupConfig> {
  const local = readLocalZaloGroupConfig();
  if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled || !supabase) return local;
  try {
    const { data, error } = await supabase
      .from("mau_chi_phi")
      .select("chi_phi")
      .eq("id", ZALO_NCC_GROUPS_DOC_ID)
      .maybeSingle();
    if (error || !data?.chi_phi || typeof data.chi_phi !== "object") return local;
    const remote = data.chi_phi as Partial<ZaloNccGroupConfig>;
    const merged: ZaloNccGroupConfig = {
      defaultGroupLink: normalizeZaloGroupLink(remote.defaultGroupLink || local.defaultGroupLink),
      groupLinksByNcc: {
        ...local.groupLinksByNcc,
        ...(remote.groupLinksByNcc && typeof remote.groupLinksByNcc === "object"
          ? remote.groupLinksByNcc
          : {}),
      },
      updatedAt: remote.updatedAt || local.updatedAt,
      updatedBy: remote.updatedBy || local.updatedBy,
    };
    writeLocalZaloGroupConfig(merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveZaloGroupConfigToSupabase(
  config: ZaloNccGroupConfig,
  updatedBy?: string
): Promise<ZaloNccGroupConfig> {
  const next: ZaloNccGroupConfig = {
    defaultGroupLink: normalizeZaloGroupLink(config.defaultGroupLink),
    groupLinksByNcc: Object.fromEntries(
      Object.entries(config.groupLinksByNcc || {})
        .map(([k, v]) => [k, normalizeZaloGroupLink(v)])
        .filter(([, v]) => Boolean(v))
    ),
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || config.updatedBy || "Quản lý",
  };
  writeLocalZaloGroupConfig(next);

  if (!LOCAL_ACCOUNT_MODE && isSupabaseEnabled && supabase) {
    const { error } = await supabase.from("mau_chi_phi").upsert(
      {
        id: ZALO_NCC_GROUPS_DOC_ID,
        ten: "Cai dat Link Nhom Zalo Dat Bo & Phu Lieu",
        chi_phi: next,
        updated_at: next.updatedAt,
      },
      { onConflict: "id" }
    );
    if (error) {
      throw new Error(error.message);
    }
  }
  return next;
}

export function extractLenhCatIdsFromOrder(
  order: Pick<PhieuDatNccPhuLieu, "lenhCatId" | "lenhCatIds" | "ghiChu">
): string[] {
  return extractPoLenhCatIds(order);
}

export function extractLenhCatIdFromOrder(
  order: Pick<PhieuDatNccPhuLieu, "lenhCatId" | "lenhCatIds" | "ghiChu">
): string {
  return extractPoLenhCatIds(order)[0] || "";
}

export function formatDateVn(isoOrDate?: string): string {
  const clean = String(isoOrDate || "").trim();
  if (!clean) return "—";
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return clean;
}

function getNormalizedItems(order: PhieuDatNccPhuLieu): PhieuDatNccLineItem[] {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }
  return [
    {
      id: order.id,
      maVatTu: order.maVatTu || "",
      tenVatTu: order.tenVatTu || "Vật tư đặt NCC",
      mauSac: order.mauSac || "",
      quyCach: order.quyCach || "",
      donVi: order.donVi || "bộ",
      soLuong: Number(order.soLuong) || 0,
      donGiaMua: Number(order.donGiaMua) || 0,
      donGiaBan: Number(order.donGiaBan) || 0,
      hinhAnh: order.hinhAnh?.[0]?.dataUrl || "",
    },
  ];
}

export function buildZaloDatBoMessage(params: {
  order: PhieuDatNccPhuLieu;
  lenhCat?: LenhCat | null;
  supplierName?: string;
  supplierPhone?: string;
  staffName?: string;
}): string {
  const { order, lenhCat, staffName } = params;
  const items = getNormalizedItems(order);
  const lcIds = extractLenhCatIdsFromOrder(order);
  const lcId = lcIds[0] || lenhCat?.id || "";
  const spName = lenhCat?.tenSP || order.tenSanPhamLC || "";
  const tongSLDat = items.reduce((s, x) => s + (Number(x.soLuong) || 0), 0);
  const dvtChinh = items[0]?.donVi || order.donVi || "bộ";
  const nguoiDat = String(order.nguoiTao || staffName || "Hồ Minh Sang").trim();

  const headerTarget =
    lcIds.length > 1
      ? `Đơn gộp ${lcIds.length} phiếu (${lcIds.join(", ")})`
      : lcId
      ? `Phiếu ${lcId}${spName ? ` (${spName})` : ""}`
      : spName || order.maPhieu;

  const lines: string[] = [
    `MIMIN ĐẶT BO / PHỤ LIỆU — ${headerTarget}`,
    `• Mã đặt NCC: ${order.maPhieu}`,
    `• Ngày đặt: ${formatDateVn(order.ngayDat)} | Hạn giao: ${formatDateVn(order.ngayGiao)}`,
    `• Người đặt: ${nguoiDat}`,
    `Chi tiết đặt (${items.length} mục):`,
  ];

  items.forEach((item) => {
    const qtyStr = (Number(item.soLuong) || 0).toLocaleString("vi-VN");
    const colorPart =
      item.mauSac && !item.tenVatTu.toLowerCase().includes(item.mauSac.toLowerCase())
        ? ` (${item.mauSac})`
        : "";
    lines.push(`- ${item.tenVatTu}${colorPart}: ${qtyStr} ${item.donVi || dvtChinh}`);
  });

  if (lcIds.length > 1 && Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 0) {
    lines.push("Phân bổ theo từng phiếu cắt:");
    order.lenhCatBreakdowns.forEach((row) => {
      const vtLabel = row.tenVT || row.sku || "Bo cổ";
      const colorPart = row.mauSac && !vtLabel.toLowerCase().includes(row.mauSac.toLowerCase()) ? ` (${row.mauSac})` : "";
      lines.push(`  · ${row.lenhCatId} · ${vtLabel}${colorPart}: ${Number(row.soLuong || 0).toLocaleString("vi-VN")} ${dvtChinh}`);
    });
  }

  lines.push(`Tổng SL: ${tongSLDat.toLocaleString("vi-VN")} ${dvtChinh}`);
  lines.push(`Nhờ anh/chị xác nhận & lên lịch sản xuất sớm giúp MIMIN ạ!`);

  return lines.join("\n");
}

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url || typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!url.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    const timer = setTimeout(() => resolve(null), 4000);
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

export interface LenhCatBoColorRow {
  mauAo: string;
  slAo: number;
  mauBo: string;
  tenBo: string;
  skuBo: string;
  slBoCan: number;
  dvtBo: string;
  hinhAnhAo?: string;
  hinhAnhBo?: string;
  mauPhoi?: string[];
}

export interface LenhCatBoShareBreakdown {
  coBoCo: boolean;
  boSummaryLines: VatTuKhoLine[];
  perColorRows: LenhCatBoColorRow[];
}

export function extractLenhCatBoBreakdownForShare(
  lenhCat?: LenhCat | null,
  khoPhuLieuList: KhoVatTuInput[] = []
): LenhCatBoShareBreakdown {
  if (!lenhCat) {
    return { coBoCo: false, boSummaryLines: [], perColorRows: [] };
  }

  const analysis = phanTichVatTuLenhCat(lenhCat, {
    khoVaiList: [],
    khoPhuLieuList,
    nhaCungCapList: [],
  });

  const perColorRows: LenhCatBoColorRow[] = [];
  const dsMau = lenhCat.dsMau || [];
  const dsPhuLieu = lenhCat.dsPhuLieu || [];

  dsMau.forEach((mau, idx) => {
    const slAo = Number(mau.slThucTe) || Number(mau.slDuKien) || 0;
    if (slAo <= 0 && !mau.ten) return;

    const targetBoColor =
      mau.boCoTheoMau === "phoiAo" && mau.mauPhoi?.[0]
        ? mau.mauPhoi[0]
        : mau.boCoTheoMau === "phoiQuan" && mau.mauPhoiQuan?.[0]
        ? mau.mauPhoiQuan[0]
        : mau.ten || "";

    // Tìm dòng Bo cổ trong dsPhuLieu theo mauIdx hoặc khớp với boItems
    const explicitBoRow = dsPhuLieu.find(
      (pl) =>
        pl.mauIdx === idx &&
        ((pl.maPL || "").trim().toUpperCase().startsWith("BO-") ||
          normalizeMaterialText(pl.tenPL).includes("bo "))
    );

    const matchedBoSummary = analysis.boItems.find((b) => {
      if (explicitBoRow?.maPL && b.sku.toUpperCase() === explicitBoRow.maPL.trim().toUpperCase()) {
        return true;
      }
      return (b.mauAoChiTiet || []).some(
        (m) => normalizeMaterialText(m.tenMau) === normalizeMaterialText(mau.ten)
      );
    }) ||
      analysis.boItems.find((b) => {
        const bc = normalizeMaterialText(b.mauSac);
        const tc = normalizeMaterialText(targetBoColor);
        return Boolean(bc && tc && (bc === tc || bc.includes(tc) || tc.includes(bc)));
      });

    const slBoCan = Number(explicitBoRow?.soLuong) || slAo;
    perColorRows.push({
      mauAo: mau.ten || `Màu ${idx + 1}`,
      slAo,
      mauBo: matchedBoSummary?.mauSac || targetBoColor || mau.ten || "",
      tenBo: analysis.coBoCo
        ? matchedBoSummary?.tenVT || explicitBoRow?.tenPL || `Bo cổ - ${targetBoColor || mau.ten}`
        : "Không dùng bo cổ",
      skuBo: analysis.coBoCo ? matchedBoSummary?.sku || explicitBoRow?.maPL || "" : "",
      slBoCan: analysis.coBoCo ? slBoCan : 0,
      dvtBo: matchedBoSummary?.dvt || explicitBoRow?.dvt || "bộ",
      hinhAnhAo: mau.img || mau.imgQuan || "",
      hinhAnhBo: matchedBoSummary?.hinhAnhVatTu || "",
      mauPhoi: Array.isArray(mau.mauPhoi) ? mau.mauPhoi.filter(Boolean) : undefined,
    });
  });

  return {
    coBoCo: analysis.coBoCo,
    boSummaryLines: analysis.boItems,
    perColorRows,
  };
}

export async function renderPhieuDatBoCanvasPng(params: {
  order: PhieuDatNccPhuLieu;
  lenhCat?: LenhCat | null;
  khoPhuLieuList?: KhoVatTuInput[];
  supplierName?: string;
  supplierPhone?: string;
  staffName?: string;
}): Promise<{ blob: Blob; dataUrl: string }> {
  const { order, lenhCat, khoPhuLieuList = [], supplierName, supplierPhone, staffName } = params;
  const items = getNormalizedItems(order);
  const lcIds = extractLenhCatIdsFromOrder(order);
  const lcId = lcIds[0] || lenhCat?.id || "";
  const isConsolidated = lcIds.length > 1 && Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 0;
  const spName = lenhCat?.tenSP || order.tenSanPhamLC || "";
  const spCode = lenhCat?.maSP || order.maSanPhamLC || "";
  const nguoiDat = String(order.nguoiTao || staffName || "Hồ Minh Sang").trim();
  const tongSL = items.reduce((s, i) => s + (Number(i.soLuong) || 0), 0);
  const dvtChinh = items[0]?.donVi || order.donVi || "bộ";

  const lcBreakdown = extractLenhCatBoBreakdownForShare(lenhCat, khoPhuLieuList);
  const colorRows = lcBreakdown.perColorRows.slice(0, 8);
  const boSummaryLines = lcBreakdown.boSummaryLines;

  // Tải ảnh từng màu áo + ảnh bo (song song, hỗ trợ fallback nếu không có)
  const colorImgEntries = await Promise.all(
    colorRows.map(async (row) => ({
      aoImg: await loadImageWithCors(row.hinhAnhAo || ""),
      boImg: await loadImageWithCors(row.hinhAnhBo || ""),
    }))
  );

  // Nếu không có lenhCat.dsMau, fallback ảnh từ items / order.hinhAnh
  const fallbackThumbs: { url: string; label: string; qtyText: string }[] = [];
  if (colorRows.length === 0) {
    const seen = new Set<string>();
    for (const item of items) {
      if (item.hinhAnh && !seen.has(item.hinhAnh)) {
        seen.add(item.hinhAnh);
        fallbackThumbs.push({
          url: item.hinhAnh,
          label: item.mauSac || item.tenVatTu || "Mẫu",
          qtyText: `${(Number(item.soLuong) || 0).toLocaleString("vi-VN")} ${item.donVi || dvtChinh}`,
        });
      }
    }
    for (const f of order.hinhAnh || []) {
      if (f.dataUrl && !seen.has(f.dataUrl) && fallbackThumbs.length < 4) {
        seen.add(f.dataUrl);
        fallbackThumbs.push({ url: f.dataUrl, label: "Mẫu đính kèm", qtyText: "" });
      }
    }
  }
  const loadedFallbackThumbs = await Promise.all(
    fallbackThumbs.map(async (t) => ({ ...t, img: await loadImageWithCors(t.url) }))
  );
  const validFallbackThumbs = loadedFallbackThumbs.filter((t) => t.img !== null);

  const width = 960;
  const cardGap = 14;
  const colorGridRows = colorRows.length > 0 ? Math.ceil(colorRows.length / 2) : 0;
  const colorCardH = 92;
  const colorBlockH = colorGridRows > 0 ? 34 + colorGridRows * (colorCardH + cardGap) : 0;
  const fallbackBlockH = validFallbackThumbs.length > 0 ? 142 : 0;

  const boSummaryRowH = 44;
  const boSummaryBlockH =
    boSummaryLines.length > 0 ? 70 + boSummaryLines.length * boSummaryRowH + 18 : 0;

  const poRowH = 54;
  const poBlockH = 44 + Math.max(1, items.length) * poRowH;
  const consolidatedList = isConsolidated ? (order.lenhCatBreakdowns || []) : [];
  const consolidatedRowH = 38;
  const consolidatedBlockH =
    consolidatedList.length > 0 ? 74 + consolidatedList.length * consolidatedRowH + 16 : 0;

  const height =
    126 + // header + top gap
    136 + // info box + gap
    colorBlockH +
    fallbackBlockH +
    boSummaryBlockH +
    consolidatedBlockH +
    poBlockH +
    96; // note + footer

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  // Nền trắng
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Header xanh đậm MIMIN
  ctx.fillStyle = "#0F3D4C";
  ctx.fillRect(0, 0, width, 108);

  ctx.fillStyle = "#5eead4";
  ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
  ctx.fillText("MIMIN ERP · PHIẾU CẮT & LỆNH ĐẶT BO / PHỤ LIỆU", 32, 34);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px Segoe UI, Arial, sans-serif";
  ctx.fillText(`PHIẾU ĐẶT NCC: ${order.maPhieu}`, 32, 68);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "14px Segoe UI, Arial, sans-serif";
  ctx.fillText(
    `Ngày đặt: ${formatDateVn(order.ngayDat)}   |   Hạn giao cần: ${formatDateVn(order.ngayGiao)}`,
    32,
    92
  );

  // Badge tổng SL đặt bên phải header
  ctx.fillStyle = "#e11d48";
  ctx.fillRect(width - 235, 22, 203, 64);
  ctx.fillStyle = "#ffe4e6";
  ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
  ctx.fillText("TỔNG SL ĐẶT ĐỢT NÀY", width - 220, 44);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px Segoe UI, Arial, sans-serif";
  ctx.fillText(`${tongSL.toLocaleString("vi-VN")} ${dvtChinh}`, width - 220, 74);

  // Box thông tin Phiếu cắt + NCC + Nhân sự đặt
  let y = 126;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(32, y, width - 64, 122);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, y, width - 64, 122);

  ctx.fillStyle = "#0f766e";
  ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
  ctx.fillText("THÔNG TIN LỆNH CẮT & NHÀ CUNG CẤP", 48, y + 24);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 16px Segoe UI, Arial, sans-serif";
  const lcLine =
    lcIds.length > 1
      ? `Đặt gộp ${lcIds.length} phiếu cắt: ${lcIds.join(", ")}`
      : lcId
      ? `Phiếu cắt: ${lcId}${spName ? ` — ${spName}${spCode ? ` (${spCode})` : ""}` : ""}`
      : "Đặt vật tư sản xuất MIMIN";
  ctx.fillText(lcLine.slice(0, 82), 48, y + 50);

  ctx.fillStyle = "#334155";
  ctx.font = "14px Segoe UI, Arial, sans-serif";
  ctx.fillText(
    `Nhà cung cấp: ${supplierName || order.maNcc}${supplierPhone ? `  ·  SĐT: ${supplierPhone}` : ""}`,
    48,
    y + 76
  );
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
  ctx.fillText(`Nhân sự đặt bo: ${nguoiDat}`, 48, y + 102);

  if (lenhCat?.tongSL) {
    ctx.fillStyle = "#0f766e";
    ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `Tổng SL lệnh cắt: ${(lenhCat.tongSLThucTe || lenhCat.tongSL).toLocaleString("vi-VN")} SP`,
      width - 270,
      y + 102
    );
  }

  y += 136;

  // KHỐI HÌNH ẢNH MÀU ÁO & BO KÈM SỐ LƯỢNG TỪNG LOẠI TỪ LỆNH CẮT
  if (colorRows.length > 0) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `HÌNH ẢNH & CHI TIẾT TỪNG MÀU TRÊN LỆNH CẮT (${colorRows.length} màu):`,
      32,
      y + 16
    );
    y += 28;

    const cardW = Math.floor((width - 64 - cardGap) / 2);
    colorRows.forEach((row, idx) => {
      const col = idx % 2;
      const r = Math.floor(idx / 2);
      const cx = 32 + col * (cardW + cardGap);
      const cy = y + r * (colorCardH + cardGap);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx, cy, cardW, colorCardH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, cy, cardW, colorCardH);

      // Ảnh sản phẩm bên trái
      const imgObj = colorImgEntries[idx]?.aoImg || colorImgEntries[idx]?.boImg || null;
      const imgX = cx + 8;
      const imgY = cy + 8;
      const imgSize = 76;
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(imgX, imgY, imgSize, imgSize);
      ctx.strokeStyle = "#e2e8f0";
      ctx.strokeRect(imgX, imgY, imgSize, imgSize);
      if (imgObj) {
        try {
          ctx.drawImage(imgObj, imgX, imgY, imgSize, imgSize);
        } catch {}
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "bold 11px Segoe UI, Arial, sans-serif";
        ctx.fillText("NO IMG", imgX + 16, imgY + 42);
      }

      // Thông tin màu áo + màu bo + số lượng bên phải
      const tx = imgX + imgSize + 12;
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
      ctx.fillText(`Áo màu: ${row.mauAo}`.slice(0, 32), tx, cy + 25);

      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
      ctx.fillText(`SL áo cắt: ${row.slAo.toLocaleString("vi-VN")} SP`, tx, cy + 45);

      if (lcBreakdown.coBoCo) {
        ctx.fillStyle = "#334155";
        ctx.font = "12.5px Segoe UI, Arial, sans-serif";
        ctx.fillText(
          `${row.tenBo}${row.skuBo ? ` [${row.skuBo}]` : ""}`.slice(0, 42),
          tx,
          cy + 65
        );

        ctx.fillStyle = "#e11d48";
        ctx.font = "bold 13.5px Segoe UI, Arial, sans-serif";
        ctx.fillText(
          `Màu Bo: ${row.mauBo}  ·  SL cần: ${row.slBoCan.toLocaleString("vi-VN")} ${row.dvtBo}`,
          tx,
          cy + 84
        );
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "12px Segoe UI, Arial, sans-serif";
        ctx.fillText("Mẫu cổ tròn — không dùng bo cổ", tx, cy + 68);
      }
    });

    y += colorGridRows * (colorCardH + cardGap) + 6;
  } else if (validFallbackThumbs.length > 0) {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
    ctx.fillText("HÌNH ẢNH MẪU SẢN PHẨM / BO ĐÍNH KÈM:", 32, y + 14);
    validFallbackThumbs.forEach((t, idx) => {
      const tx = 32 + idx * 140;
      const ty = y + 24;
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(tx, ty, 112, 112);
      if (t.img) {
        try {
          ctx.drawImage(t.img, tx, ty, 112, 112);
        } catch {}
      }
      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      ctx.fillRect(tx, ty + 84, 112, 28);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 11px Segoe UI, Arial, sans-serif";
      ctx.fillText(`${t.label.slice(0, 12)} ${t.qtyText}`.trim(), tx + 5, ty + 102);
    });
    y += fallbackBlockH;
  }

  // BẢNG 1: TỔNG HỢP SỐ LƯỢNG TỪNG LOẠI BO TRÊN LỆNH CẮT (GIÚP NCC THẤY ĐỦ TOÀN BỘ LỆNH)
  if (boSummaryLines.length > 0) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `TỔNG HỢP CÁC LOẠI BO TRÊN LỆNH CẮT ${lcId} (${boSummaryLines.length} loại bo):`,
      32,
      y + 18
    );
    y += 28;

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(32, y, width - 64, 36);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
    ctx.fillText("STT", 46, y + 22);
    ctx.fillText("LOẠI BO & MÀU SẮC (THEO MÀU ÁO)", 90, y + 22);
    ctx.fillText("MÃ BO", 550, y + 22);
    ctx.fillText("SL LỆNH CẮT", 650, y + 22);
    ctx.fillText("ĐẶT ĐỢT NÀY", width - 165, y + 22);
    y += 36;

    boSummaryLines.forEach((boLine, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? "#f8fafc" : "#ffffff";
      ctx.fillRect(32, y, width - 64, boSummaryRowH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(32, y, width - 64, boSummaryRowH);

      ctx.fillStyle = "#64748b";
      ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
      ctx.fillText(String(idx + 1), 50, y + 27);

      const shirtDetail = (boLine.mauAoChiTiet || [])
        .map((m) => `${m.tenMau} (${m.sl})`)
        .join(", ");
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 13.5px Segoe UI, Arial, sans-serif";
      ctx.fillText((boLine.tenVT || "").slice(0, 46), 90, y + 20);
      if (shirtDetail) {
        ctx.fillStyle = "#475569";
        ctx.font = "11.5px Segoe UI, Arial, sans-serif";
        ctx.fillText(`Dùng cho áo: ${shirtDetail}`.slice(0, 58), 90, y + 36);
      }

      ctx.fillStyle = "#334155";
      ctx.font = "bold 12.5px Consolas, monospace";
      ctx.fillText((boLine.sku || "—").slice(0, 14), 550, y + 27);

      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
      ctx.fillText(
        `${boLine.canDung.toLocaleString("vi-VN")} ${boLine.dvt}`,
        650,
        y + 27
      );

      const matchedOrderQty = items
        .filter((it) => {
          const itSku = (it.maVatTu || "").trim().toUpperCase();
          const boSku = (boLine.sku || "").trim().toUpperCase();
          if (boSku && itSku && boSku === itSku) return true;
          return (
            normalizeMaterialText(it.tenVatTu) === normalizeMaterialText(boLine.tenVT) ||
            (boLine.mauSac &&
              normalizeMaterialText(it.mauSac) === normalizeMaterialText(boLine.mauSac))
          );
        })
        .reduce((s, it) => s + (Number(it.soLuong) || 0), 0);

      if (matchedOrderQty > 0) {
        ctx.fillStyle = "#e11d48";
        ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
        ctx.fillText(
          `${matchedOrderQty.toLocaleString("vi-VN")} ${boLine.dvt}`,
          width - 165,
          y + 27
        );
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "12px Segoe UI, Arial, sans-serif";
        ctx.fillText("Kho đủ / không đặt", width - 165, y + 27);
      }

      y += boSummaryRowH;
    });

    y += 16;
  }

  // BẢNG 2: CHI TIẾT BO ĐẶT NHÀ CUNG CẤP ĐỢT NÀY
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(32, y, width - 64, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
  ctx.fillText("STT", 46, y + 24);
  ctx.fillText(`CHI TIẾT ĐẶT NCC ĐỢT NÀY (${order.maPhieu})`, 90, y + 24);
  ctx.fillText("MÃ SKU", 580, y + 24);
  ctx.fillText("SỐ LƯỢNG ĐẶT", width - 175, y + 24);
  y += 38;

  items.forEach((item, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
    ctx.fillRect(32, y, width - 64, poRowH);
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(32, y, width - 64, poRowH);

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
    ctx.fillText(String(idx + 1), 50, y + 32);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 15px Segoe UI, Arial, sans-serif";
    ctx.fillText((item.tenVatTu || "").slice(0, 46), 90, y + 24);
    if (item.mauSac) {
      ctx.fillStyle = "#475569";
      ctx.font = "12.5px Segoe UI, Arial, sans-serif";
      ctx.fillText(`Màu: ${item.mauSac}`, 90, y + 43);
    }

    ctx.fillStyle = "#334155";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText((item.maVatTu || "—").slice(0, 18), 580, y + 32);

    ctx.fillStyle = "#e11d48";
    ctx.font = "bold 18px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `${(Number(item.soLuong) || 0).toLocaleString("vi-VN")} ${item.donVi || dvtChinh}`,
      width - 175,
      y + 32
    );

    y += poRowH;
  });

  // BẢNG 3 (NẾU LÀ ĐƠN GỘP NHIỀU LỆNH CẮT): BẢNG CHIA CHI TIẾT THEO TỪNG LỆNH CẮT
  if (consolidatedList.length > 0) {
    y += 18;
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `CHI TIẾT PHÂN BỔ CHO TỪNG LỆNH CẮT TRONG ĐƠN GỘP (${lcIds.length} lệnh):`,
      32,
      y + 14
    );
    y += 24;

    ctx.fillStyle = "#334155";
    ctx.fillRect(32, y, width - 64, 34);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
    ctx.fillText("LỆNH CẮT", 46, y + 21);
    ctx.fillText("SẢN PHẨM / VẬT TƯ & MÀU", 210, y + 21);
    ctx.fillText("MÃ SKU", 610, y + 21);
    ctx.fillText("SỐ LƯỢNG", width - 155, y + 21);
    y += 34;

    consolidatedList.forEach((row, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? "#f8fafc" : "#ffffff";
      ctx.fillRect(32, y, width - 64, consolidatedRowH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(32, y, width - 64, consolidatedRowH);

      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 13px Consolas, monospace";
      ctx.fillText(row.lenhCatId, 46, y + 24);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
      const desc = `${row.tenVT || ""}${row.mauSac ? ` · ${row.mauSac}` : ""}${row.tenSP ? ` (${row.tenSP})` : ""}`;
      ctx.fillText(desc.slice(0, 48), 210, y + 24);

      ctx.fillStyle = "#475569";
      ctx.font = "12px Consolas, monospace";
      ctx.fillText((row.sku || "—").slice(0, 14), 610, y + 24);

      ctx.fillStyle = "#e11d48";
      ctx.font = "bold 13.5px Segoe UI, Arial, sans-serif";
      ctx.fillText(`${(Number(row.soLuong) || 0).toLocaleString("vi-VN")} ${dvtChinh}`, width - 155, y + 24);

      y += consolidatedRowH;
    });
  }

  // Footer ghi chú & chữ ký
  y += 18;
  const noteLines = wrapTextLines(
    ctx,
    `Ghi chú: ${order.ghiChu || "Sản xuất đúng màu, đúng quy cách và giao đúng hẹn."}`,
    width - 64
  ).slice(0, 2);
  ctx.fillStyle = "#475569";
  ctx.font = "13px Segoe UI, Arial, sans-serif";
  noteLines.forEach((line, i) => {
    ctx.fillText(line, 32, y + i * 18);
  });

  ctx.fillStyle = "#0f766e";
  ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
  ctx.fillText(
    `Xuất từ hệ thống MIMIN ERP lúc ${new Date().toLocaleString("vi-VN")} · Người gửi: ${nguoiDat}`,
    32,
    height - 24
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Không tạo được ảnh PNG"));
    }, "image/png");
  });
  const dataUrl = canvas.toDataURL("image/png");
  return { blob, dataUrl };
}
