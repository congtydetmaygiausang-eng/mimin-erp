import type { LenhCat } from "./data/lenh-cat-store";
import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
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

export function extractLenhCatIdFromOrder(order: Pick<PhieuDatNccPhuLieu, "lenhCatId" | "ghiChu">): string {
  const direct = String(order.lenhCatId || "").trim().toUpperCase();
  if (direct) return direct;
  const note = String(order.ghiChu || "");
  const match = note.match(/\b(LC-\d{4}-\d{3,6})\b/i);
  return match ? match[1].toUpperCase() : "";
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
  const { order, lenhCat, supplierName, supplierPhone, staffName } = params;
  const items = getNormalizedItems(order);
  const lcId = extractLenhCatIdFromOrder(order) || lenhCat?.id || "";
  const spName = lenhCat?.tenSP || order.tenSanPhamLC || "";
  const spCode = lenhCat?.maSP || order.maSanPhamLC || "";
  const tongSLDat = items.reduce((s, x) => s + (Number(x.soLuong) || 0), 0);
  const dvtChinh = items[0]?.donVi || order.donVi || "bộ";
  const nguoiDat = String(order.nguoiTao || staffName || "Hồ Minh Sang").trim();

  const lines: string[] = [
    `📦 LỆNH ĐẶT BO / PHỤ LIỆU SẢN XUẤT — MIMIN ERP`,
    `• Mã phiếu đặt NCC: ${order.maPhieu}`,
  ];

  if (lcId || spName) {
    lines.push(
      `• Phiếu cắt / Lệnh cắt: ${lcId || "Theo đơn"}${spName ? ` — ${spName}${spCode ? ` (${spCode})` : ""}` : ""}`
    );
  }
  if (lenhCat?.tongSL) {
    lines.push(
      `• Tổng SL lệnh cắt: ${(lenhCat.tongSLThucTe || lenhCat.tongSL).toLocaleString("vi-VN")} SP`
    );
  }

  lines.push(`• Ngày đặt: ${formatDateVn(order.ngayDat)} | Hạn giao cần: ${formatDateVn(order.ngayGiao)}`);
  lines.push(`• Nhân sự đặt hàng: ${nguoiDat}`);
  lines.push(
    `• Nhà cung cấp: ${supplierName || order.maNcc}${supplierPhone ? ` (${supplierPhone})` : ""}`
  );
  lines.push(`────────────────────`);
  lines.push(`📋 CHI TIẾT SỐ LƯỢNG ĐẶT (${items.length} mục):`);

  items.forEach((item, idx) => {
    const qtyStr = (Number(item.soLuong) || 0).toLocaleString("vi-VN");
    const skuPart = item.maVatTu ? ` [${item.maVatTu}]` : "";
    const colorPart = item.mauSac && !item.tenVatTu.toLowerCase().includes(item.mauSac.toLowerCase())
      ? ` · Màu: ${item.mauSac}`
      : "";
    lines.push(`${idx + 1}. ${item.tenVatTu}${skuPart}${colorPart}: ${qtyStr} ${item.donVi || dvtChinh}`);
  });

  lines.push(`────────────────────`);
  lines.push(`✅ TỔNG SỐ LƯỢNG ĐẶT: ${tongSLDat.toLocaleString("vi-VN")} ${dvtChinh}`);
  if (order.ghiChu) {
    lines.push(`📝 Ghi chú: ${order.ghiChu}`);
  }
  lines.push(`👉 Nhờ bên xưởng xác nhận đơn và lên lịch sản xuất sớm giúp MIMIN ạ!`);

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

export async function renderPhieuDatBoCanvasPng(params: {
  order: PhieuDatNccPhuLieu;
  lenhCat?: LenhCat | null;
  supplierName?: string;
  supplierPhone?: string;
  staffName?: string;
}): Promise<{ blob: Blob; dataUrl: string }> {
  const { order, lenhCat, supplierName, supplierPhone, staffName } = params;
  const items = getNormalizedItems(order);
  const lcId = extractLenhCatIdFromOrder(order) || lenhCat?.id || "";
  const spName = lenhCat?.tenSP || order.tenSanPhamLC || "";
  const spCode = lenhCat?.maSP || order.maSanPhamLC || "";
  const nguoiDat = String(order.nguoiTao || staffName || "Hồ Minh Sang").trim();
  const tongSL = items.reduce((s, i) => s + (Number(i.soLuong) || 0), 0);
  const dvtChinh = items[0]?.donVi || order.donVi || "bộ";

  // Thu thập tối đa 4 ảnh mẫu áo / bo từ Lệnh cắt hoặc Phiếu đặt
  const thumbUrls: { url: string; label: string }[] = [];
  const seenUrls = new Set<string>();
  const pushThumb = (url: string | undefined, label: string) => {
    if (!url || seenUrls.has(url) || thumbUrls.length >= 4) return;
    seenUrls.add(url);
    thumbUrls.push({ url, label });
  };
  for (const item of items) {
    pushThumb(item.hinhAnh, item.mauSac || item.maVatTu || "Mẫu");
  }
  for (const m of lenhCat?.dsMau || []) {
    pushThumb(m.img, m.ten);
  }
  for (const f of order.hinhAnh || []) {
    pushThumb(f.dataUrl, "Mẫu đính kèm");
  }

  const loadedThumbs = await Promise.all(
    thumbUrls.map(async (t) => ({ label: t.label, img: await loadImageWithCors(t.url) }))
  );
  const validThumbs = loadedThumbs.filter((t) => t.img !== null);

  const width = 920;
  const thumbBlockH = validThumbs.length > 0 ? 136 : 0;
  const rowH = 52;
  const height = 390 + thumbBlockH + Math.max(1, items.length) * rowH + 110;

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

  // Badge tổng SL bên phải header
  ctx.fillStyle = "#e11d48";
  ctx.fillRect(width - 215, 22, 183, 64);
  ctx.fillStyle = "#ffe4e6";
  ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
  ctx.fillText("TỔNG SL ĐẶT", width - 200, 44);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px Segoe UI, Arial, sans-serif";
  ctx.fillText(`${tongSL.toLocaleString("vi-VN")} ${dvtChinh}`, width - 200, 74);

  // Box thông tin Phiếu cắt + NCC + Nhân sự đặt
  let y = 128;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(32, y, width - 64, 134);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, y, width - 64, 134);

  ctx.fillStyle = "#0f766e";
  ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
  ctx.fillText("THÔNG TIN PHIẾU CẮT & NHÀ CUNG CẤP", 48, y + 26);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 16px Segoe UI, Arial, sans-serif";
  const lcLine = lcId
    ? `Phiếu cắt: ${lcId}${spName ? ` — ${spName}${spCode ? ` (${spCode})` : ""}` : ""}`
    : "Đặt vật tư sản xuất MIMIN";
  ctx.fillText(lcLine.slice(0, 76), 48, y + 54);

  ctx.fillStyle = "#334155";
  ctx.font = "14px Segoe UI, Arial, sans-serif";
  ctx.fillText(
    `Nhà cung cấp: ${supplierName || order.maNcc}${supplierPhone ? `  ·  SĐT: ${supplierPhone}` : ""}`,
    48,
    y + 82
  );
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
  ctx.fillText(`Nhân sự đặt bo: ${nguoiDat}`, 48, y + 108);

  if (lenhCat?.tongSL) {
    ctx.fillStyle = "#475569";
    ctx.font = "14px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `SL lệnh cắt: ${(lenhCat.tongSLThucTe || lenhCat.tongSL).toLocaleString("vi-VN")} SP`,
      width - 260,
      y + 108
    );
  }

  y += 152;

  // Ảnh mẫu áo & bo nếu có
  if (validThumbs.length > 0) {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
    ctx.fillText("HÌNH ẢNH MẪU SẢN PHẨM / BO ĐÍNH KÈM:", 32, y + 14);
    validThumbs.forEach((t, idx) => {
      const tx = 32 + idx * 116;
      const ty = y + 24;
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(tx, ty, 96, 96);
      if (t.img) {
        try {
          ctx.drawImage(t.img, tx, ty, 96, 96);
        } catch {}
      }
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(tx, ty + 74, 96, 22);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 11px Segoe UI, Arial, sans-serif";
      ctx.fillText(t.label.slice(0, 14), tx + 6, ty + 89);
    });
    y += thumbBlockH;
  }

  // Bảng chi tiết Bo / Vật tư đặt
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(32, y, width - 64, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
  ctx.fillText("STT", 46, y + 24);
  ctx.fillText("LOẠI BO / VẬT TƯ & MÀU SẮC", 96, y + 24);
  ctx.fillText("MÃ SKU", 560, y + 24);
  ctx.fillText("SỐ LƯỢNG ĐẶT", width - 170, y + 24);
  y += 38;

  items.forEach((item, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
    ctx.fillRect(32, y, width - 64, rowH);
    ctx.strokeStyle = "#e2e8f0";
    ctx.strokeRect(32, y, width - 64, rowH);

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
    ctx.fillText(String(idx + 1), 52, y + 32);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 15px Segoe UI, Arial, sans-serif";
    ctx.fillText((item.tenVatTu || "").slice(0, 44), 96, y + 24);
    if (item.mauSac) {
      ctx.fillStyle = "#64748b";
      ctx.font = "12px Segoe UI, Arial, sans-serif";
      ctx.fillText(`Màu: ${item.mauSac}`, 96, y + 42);
    }

    ctx.fillStyle = "#334155";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText((item.maVatTu || "—").slice(0, 18), 560, y + 32);

    ctx.fillStyle = "#e11d48";
    ctx.font = "bold 17px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `${(Number(item.soLuong) || 0).toLocaleString("vi-VN")} ${item.donVi || dvtChinh}`,
      width - 170,
      y + 32
    );

    y += rowH;
  });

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
