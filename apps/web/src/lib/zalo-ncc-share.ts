import type { LenhCat } from "./data/lenh-cat-store";
import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import {
  extractPoLenhCatIds,
  normalizeMaterialText,
  phanTichVatTuLenhCat,
  type KhoVatTuInput,
  type VatTuKhoLine,
} from "./dieu-phoi-vat-tu";
import { formatBoCoSocOrderLabel } from "./bo-soc-builder";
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

  const hasMultiBreakdowns = Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 1;
  const headerTarget =
    lcIds.length > 1
      ? `Đơn gộp ${lcIds.length} phiếu (${lcIds.join(", ")})`
      : hasMultiBreakdowns
      ? `Đơn gộp ${order.lenhCatBreakdowns!.length} dòng phiếu`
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

  if ((lcIds.length > 1 || hasMultiBreakdowns) && Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 0) {
    lines.push("Phân bổ theo từng phiếu:");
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
  tonKhoBo?: number;
  thieuBo?: number;
  coSanTrongKho?: boolean;
}

export interface LenhCatBoShareBreakdown {
  coBoCo: boolean;
  boSummaryLines: VatTuKhoLine[];
  perColorRows: LenhCatBoColorRow[];
}

export interface ZaloShareOrderTableRow {
  id: string;
  maVatTu: string;
  tenVatTu: string;
  mauSac: string;
  donVi: string;
  soLuong: number;
  slLenhCat?: number;
  tonKho?: number;
  aoDetail?: string;
  hinhAnh?: string;
}

export interface ZaloShareVisibleColorRow extends LenhCatBoColorRow {
  slBoDat: number;
}

export interface ZaloShareBoPlan {
  coBoCo: boolean;
  visibleColorRows: ZaloShareVisibleColorRow[];
  orderTableRows: ZaloShareOrderTableRow[];
}

function findMatchedKhoBoItem(
  sku: string,
  tenVT: string,
  mauSac: string,
  khoPhuLieuList: KhoVatTuInput[]
): KhoVatTuInput | undefined {
  const cleanSku = sku.trim().toUpperCase();
  if (cleanSku) {
    const bySku = khoPhuLieuList.find((k) => (k.maVT || "").trim().toUpperCase() === cleanSku);
    if (bySku) return bySku;
  }
  const normTen = normalizeMaterialText(tenVT);
  if (normTen) {
    const byName = khoPhuLieuList.find((k) => normalizeMaterialText(k.tenVT) === normTen);
    if (byName) return byName;
  }
  const normMau = normalizeMaterialText(mauSac);
  if (normMau) {
    return khoPhuLieuList.find(
      (k) =>
        (normalizeMaterialText(k.loai) === "bo co" || (k.maVT || "").toUpperCase().startsWith("BO-")) &&
        normalizeMaterialText(k.mauSac) === normMau
    );
  }
  return undefined;
}

function findMatchingBoSummary(
  sku: string,
  tenVT: string,
  mauSac: string,
  boSummaryLines: VatTuKhoLine[]
): VatTuKhoLine | undefined {
  const cleanSku = sku.trim().toUpperCase();
  if (cleanSku) {
    const bySku = boSummaryLines.find((b) => (b.sku || "").trim().toUpperCase() === cleanSku);
    if (bySku) return bySku;
  }
  const normTen = normalizeMaterialText(tenVT);
  if (normTen) {
    const byName = boSummaryLines.find((b) => normalizeMaterialText(b.tenVT) === normTen);
    if (byName) return byName;
  }
  const normMau = normalizeMaterialText(mauSac);
  if (normMau) {
    return boSummaryLines.find((b) => normalizeMaterialText(b.mauSac) === normMau);
  }
  return undefined;
}

function doesItemMatchBoIdentity(
  item: Pick<PhieuDatNccLineItem, "maVatTu" | "tenVatTu" | "mauSac">,
  sku: string,
  tenBo: string,
  mauBo: string
): boolean {
  const itemSku = (item.maVatTu || "").trim().toUpperCase();
  const targetSku = sku.trim().toUpperCase();
  if (itemSku && targetSku) {
    return itemSku === targetSku;
  }

  const itemName = normalizeMaterialText(item.tenVatTu);
  const targetName = normalizeMaterialText(tenBo);
  if (itemName && targetName && itemName === targetName) {
    return true;
  }

  const itemColor = normalizeMaterialText(item.mauSac);
  const targetColor = normalizeMaterialText(mauBo);
  if (itemColor && targetColor && itemColor === targetColor) {
    return true;
  }

  return false;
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
      mau.boCoTheoMau === "boSoc" && mau.boCoSoc?.coSoc
        ? formatBoCoSocOrderLabel(mau.boCoSoc)
        : mau.boCoTheoMau === "phoiAo" && mau.mauPhoi?.[0]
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
    const tonKhoBo = matchedBoSummary ? Number(matchedBoSummary.tonKho) || 0 : undefined;
    const thieuBo = matchedBoSummary ? Number(matchedBoSummary.thieu) || 0 : undefined;
    const coSanTrongKho = Boolean(
      matchedBoSummary &&
        matchedBoSummary.matchedInKho &&
        matchedBoSummary.thieu <= 0 &&
        matchedBoSummary.tonKho >= matchedBoSummary.canDung
    );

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
      tonKhoBo,
      thieuBo,
      coSanTrongKho,
    });
  });

  return {
    coBoCo: analysis.coBoCo,
    boSummaryLines: analysis.boItems,
    perColorRows,
  };
}

/**
 * Xây dựng dữ liệu hiển thị chính xác cho Ảnh Phiếu Cắt & Đặt Bo gửi Zalo:
 * - Loại bỏ hoàn toàn các loại Bo đã có sẵn đủ trong Kho Phụ Liệu (tránh NCC nhầm lẫn dệt dư).
 * - Chỉ giữ hình ảnh các màu áo gắn với Bo thực sự đặt trong phiếu PO này.
 * - Gộp thành 1 bảng Bo cần đặt duy nhất kèm thông tin áo sử dụng & tồn kho đã trừ (nếu có).
 */
export function buildZaloShareBoPlan(params: {
  order: PhieuDatNccPhuLieu;
  lenhCat?: LenhCat | null;
  khoPhuLieuList?: KhoVatTuInput[];
}): ZaloShareBoPlan {
  const { order, lenhCat, khoPhuLieuList = [] } = params;
  const rawItems = getNormalizedItems(order);
  const positiveItems = rawItems.filter((it) => (Number(it.soLuong) || 0) > 0);
  const items = positiveItems.length > 0 ? positiveItems : rawItems;

  const lcBreakdown = extractLenhCatBoBreakdownForShare(lenhCat, khoPhuLieuList);
  const orderHasExplicitItems = items.length > 0;

  // Lọc bảng ảnh từng màu trên lệnh cắt: bỏ Bo đã có sẵn đủ trong Kho hoặc không nằm trong đơn đặt này
  const matchedVisibleCandidates = lcBreakdown.perColorRows
    .map((row) => {
      if (!lcBreakdown.coBoCo) return null;
      if (row.coSanTrongKho) return null;
      const matchedOrderItems = items.filter((it) =>
        doesItemMatchBoIdentity(it, row.skuBo, row.tenBo, row.mauBo)
      );
      if (orderHasExplicitItems && matchedOrderItems.length === 0) return null;
      const matchedOrderQty = matchedOrderItems.reduce((s, it) => s + (Number(it.soLuong) || 0), 0);
      return { row, matchedOrderQty };
    })
    .filter((x): x is { row: LenhCatBoColorRow; matchedOrderQty: number } => x !== null);

  // Đếm số màu áo cùng dùng chung 1 mã Bo để tính số lượng đặt chính xác trên từng card
  const countByBoKey = new Map<string, number>();
  for (const { row } of matchedVisibleCandidates) {
    const key = (row.skuBo || normalizeMaterialText(row.tenBo) || normalizeMaterialText(row.mauBo)).toUpperCase();
    countByBoKey.set(key, (countByBoKey.get(key) || 0) + 1);
  }

  const visibleColorRows: ZaloShareVisibleColorRow[] = matchedVisibleCandidates.map(
    ({ row, matchedOrderQty }) => {
      const key = (row.skuBo || normalizeMaterialText(row.tenBo) || normalizeMaterialText(row.mauBo)).toUpperCase();
      const sharedCardCount = countByBoKey.get(key) || 1;
      const slBoDat =
        sharedCardCount === 1 && matchedOrderQty > 0 ? matchedOrderQty : row.slBoCan;
      return {
        ...row,
        slBoDat,
      };
    }
  );

  // Bảng duy nhất: Chi tiết các mã Bo / vật tư cần đặt NCC đợt này (có đối chiếu kho & áo sử dụng)
  const orderTableRows: ZaloShareOrderTableRow[] = items.map((item) => {
    const matchedSummary = findMatchingBoSummary(
      item.maVatTu || "",
      item.tenVatTu || "",
      item.mauSac || "",
      lcBreakdown.boSummaryLines
    );
    const matchedKho = findMatchedKhoBoItem(
      item.maVatTu || "",
      item.tenVatTu || "",
      item.mauSac || "",
      khoPhuLieuList
    );
    const aoDetail = matchedSummary?.mauAoChiTiet?.length
      ? matchedSummary.mauAoChiTiet.map((m) => `${m.tenMau} (${m.sl})`).join(", ")
      : undefined;

    return {
      id: item.id,
      maVatTu: item.maVatTu || matchedSummary?.sku || "",
      tenVatTu: item.tenVatTu || matchedSummary?.tenVT || "Vật tư đặt NCC",
      mauSac: item.mauSac || matchedSummary?.mauSac || "",
      donVi: item.donVi || matchedSummary?.dvt || order.donVi || "bộ",
      soLuong: Number(item.soLuong) || 0,
      slLenhCat: matchedSummary?.canDung,
      tonKho: matchedSummary ? matchedSummary.tonKho : matchedKho ? Number(matchedKho.tonKho) || 0 : undefined,
      aoDetail,
      hinhAnh: item.hinhAnh || matchedSummary?.hinhAnhVatTu || matchedKho?.hinhAnh || "",
    };
  });

  return {
    coBoCo: lcBreakdown.coBoCo,
    visibleColorRows,
    orderTableRows,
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
  const isConsolidated =
    (lcIds.length > 1 || (Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 1)) &&
    Array.isArray(order.lenhCatBreakdowns) &&
    order.lenhCatBreakdowns.length > 0;
  const spName = lenhCat?.tenSP || order.tenSanPhamLC || "";
  const spCode = lenhCat?.maSP || order.maSanPhamLC || "";
  const nguoiDat = String(order.nguoiTao || staffName || "Hồ Minh Sang").trim();
  const tongSL = items.reduce((s, i) => s + (Number(i.soLuong) || 0), 0);
  const dvtChinh = items[0]?.donVi || order.donVi || "bộ";

  const sharePlan = buildZaloShareBoPlan({ order, lenhCat, khoPhuLieuList });
  const colorRows = sharePlan.visibleColorRows.slice(0, 8);
  const orderTableRows = sharePlan.orderTableRows;

  // Tải ảnh từng màu áo + ảnh bo (song song, hỗ trợ fallback nếu không có)
  const colorImgEntries = await Promise.all(
    colorRows.map(async (row) => ({
      aoImg: await loadImageWithCors(row.hinhAnhAo || ""),
      boImg: await loadImageWithCors(row.hinhAnhBo || ""),
    }))
  );

  // Nếu không có card màu áo từ Lệnh cắt, fallback ảnh từ items / order.hinhAnh
  const fallbackThumbs: { url: string; label: string; qtyText: string }[] = [];
  if (colorRows.length === 0) {
    const seen = new Set<string>();
    for (const row of orderTableRows) {
      if (row.hinhAnh && !seen.has(row.hinhAnh)) {
        seen.add(row.hinhAnh);
        fallbackThumbs.push({
          url: row.hinhAnh,
          label: row.mauSac || row.tenVatTu || "Mẫu",
          qtyText: `${(Number(row.soLuong) || 0).toLocaleString("vi-VN")} ${row.donVi || dvtChinh}`,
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
  const isSingleColorCard = colorRows.length === 1;
  const colorGridRows = isSingleColorCard ? 1 : colorRows.length > 0 ? Math.ceil(colorRows.length / 2) : 0;
  const colorCardH = isSingleColorCard ? 104 : 96;
  const colorBlockH = colorGridRows > 0 ? 34 + colorGridRows * (colorCardH + cardGap) : 0;
  const fallbackBlockH = validFallbackThumbs.length > 0 ? 142 : 0;

  const poRowH = 62;
  const poBlockH = 44 + Math.max(1, orderTableRows.length) * poRowH;
  const consolidatedList = isConsolidated ? (order.lenhCatBreakdowns || []) : [];
  const consolidatedRowH = 38;
  const consolidatedBlockH =
    consolidatedList.length > 0 ? 74 + consolidatedList.length * consolidatedRowH + 16 : 0;

  const height =
    126 + // header + top gap
    136 + // info box + gap
    colorBlockH +
    fallbackBlockH +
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

  // KHỐI HÌNH ẢNH MÀU ÁO & BO CẦN ĐẶT (ĐÃ LOẠI BỎ CÁC MÀU BO ĐÃ CÓ SẴN TRONG KHO)
  if (colorRows.length > 0) {
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `HÌNH ẢNH MÀU ÁO & BO CẦN ĐẶT (${colorRows.length} màu thiếu kho · đặt NCC):`,
      32,
      y + 16
    );
    y += 28;

    const cardW = isSingleColorCard ? width - 64 : Math.floor((width - 64 - cardGap) / 2);
    colorRows.forEach((row, idx) => {
      const col = isSingleColorCard ? 0 : idx % 2;
      const r = isSingleColorCard ? 0 : Math.floor(idx / 2);
      const cx = 32 + col * (cardW + cardGap);
      const cy = y + r * (colorCardH + cardGap);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx, cy, cardW, colorCardH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, cy, cardW, colorCardH);

      const aoImg = colorImgEntries[idx]?.aoImg || null;
      const boImg = colorImgEntries[idx]?.boImg || null;
      const hasDistinctBoImg = Boolean(
        aoImg && boImg && row.hinhAnhAo && row.hinhAnhBo && row.hinhAnhAo !== row.hinhAnhBo
      );
      const imgSize = isSingleColorCard ? 86 : 78;
      const imgY = cy + Math.floor((colorCardH - imgSize) / 2);
      const imgX = cx + 10;

      const drawThumbBox = (xPos: number, img: HTMLImageElement | null, tag?: string) => {
        ctx.fillStyle = "#f1f5f9";
        ctx.fillRect(xPos, imgY, imgSize, imgSize);
        ctx.strokeStyle = "#e2e8f0";
        ctx.strokeRect(xPos, imgY, imgSize, imgSize);
        if (img) {
          try {
            ctx.drawImage(img, xPos, imgY, imgSize, imgSize);
          } catch {}
        } else {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "bold 11px Segoe UI, Arial, sans-serif";
          ctx.fillText("NO IMG", xPos + 16, imgY + Math.floor(imgSize / 2) + 4);
        }
        if (tag) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
          ctx.fillRect(xPos, imgY + imgSize - 16, imgSize, 16);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 9.5px Segoe UI, Arial, sans-serif";
          ctx.fillText(tag, xPos + 5, imgY + imgSize - 4);
        }
      };

      let tx = imgX + imgSize + 14;
      if (hasDistinctBoImg) {
        drawThumbBox(imgX, aoImg, "ÁO");
        drawThumbBox(imgX + imgSize + 8, boImg, "MẪU BO");
        tx = imgX + imgSize * 2 + 22;
      } else {
        drawThumbBox(imgX, aoImg || boImg);
      }

      const maxTextWidth = cx + cardW - tx - 14;
      const titleLimit = isSingleColorCard ? 68 : 34;
      const subLimit = isSingleColorCard ? 74 : 42;

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 14.5px Segoe UI, Arial, sans-serif";
      ctx.fillText(`Áo màu: ${row.mauAo}`.slice(0, titleLimit), tx, cy + 25);

      ctx.fillStyle = "#0f766e";
      ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
      const tonInfo =
        row.tonKhoBo && row.tonKhoBo > 0
          ? `  ·  Kho sẵn: ${row.tonKhoBo.toLocaleString("vi-VN")} ${row.dvtBo}`
          : "";
      ctx.fillText(`SL áo cắt: ${row.slAo.toLocaleString("vi-VN")} SP${tonInfo}`, tx, cy + 46);

      ctx.fillStyle = "#334155";
      ctx.font = "12.5px Segoe UI, Arial, sans-serif";
      ctx.fillText(
        `${row.tenBo}${row.skuBo ? ` [${row.skuBo}]` : ""}`.slice(0, subLimit),
        tx,
        cy + 67
      );

      ctx.fillStyle = "#e11d48";
      ctx.font = "bold 13.5px Segoe UI, Arial, sans-serif";
      const qtyLine = wrapTextLines(
        ctx,
        `Màu Bo: ${row.mauBo}  ·  Cần đặt: ${row.slBoDat.toLocaleString("vi-VN")} ${row.dvtBo}`,
        maxTextWidth
      )[0];
      ctx.fillText(qtyLine, tx, cy + 88);
    });

    y += colorGridRows * (colorCardH + cardGap) + 6;
  } else if (validFallbackThumbs.length > 0) {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 12px Segoe UI, Arial, sans-serif";
    ctx.fillText("HÌNH ẢNH MẪU SẢN PHẨM / BO CẦN ĐẶT:", 32, y + 14);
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

  // CHỈ HIỂN THỊ 1 BẢNG BO CẦN ĐẶT DUY NHẤT (ĐÃ ĐỐI CHIẾU TỒN KHO & ÁO SỬ DỤNG)
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(32, y, width - 64, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
  ctx.fillText("STT", 46, y + 24);
  ctx.fillText(`BẢNG BO / VẬT TƯ CẦN ĐẶT NCC (${order.maPhieu})`, 90, y + 24);
  ctx.fillText("MÃ SKU", 590, y + 24);
  ctx.fillText("SL CẦN ĐẶT", width - 175, y + 24);
  y += 38;

  orderTableRows.forEach((row, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
    ctx.fillRect(32, y, width - 64, poRowH);
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(32, y, width - 64, poRowH);

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 14px Segoe UI, Arial, sans-serif";
    ctx.fillText(String(idx + 1), 50, y + 36);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 15px Segoe UI, Arial, sans-serif";
    ctx.fillText((row.tenVatTu || "").slice(0, 48), 90, y + 24);

    const detailParts: string[] = [];
    if (row.mauSac) detailParts.push(`Màu: ${row.mauSac}`);
    if (row.aoDetail) detailParts.push(`Áo: ${row.aoDetail}`);
    if (row.tonKho && row.tonKho > 0) detailParts.push(`Kho sẵn: ${row.tonKho.toLocaleString("vi-VN")}`);
    if (detailParts.length > 0) {
      ctx.fillStyle = "#475569";
      ctx.font = "12px Segoe UI, Arial, sans-serif";
      ctx.fillText(detailParts.join("  ·  ").slice(0, 72), 90, y + 46);
    }

    ctx.fillStyle = "#334155";
    ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText((row.maVatTu || "—").slice(0, 18), 590, y + 36);

    ctx.fillStyle = "#e11d48";
    ctx.font = "bold 18px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `${(Number(row.soLuong) || 0).toLocaleString("vi-VN")} ${row.donVi || dvtChinh}`,
      width - 175,
      y + 36
    );

    y += poRowH;
  });

  // BẢNG 3 (NẾU LÀ ĐƠN GỘP NHIỀU LỆNH CẮT): BẢNG CHIA CHI TIẾT THEO TỪNG LỆNH CẮT
  if (consolidatedList.length > 0) {
    y += 18;
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
    ctx.fillText(
      `CHI TIẾT PHÂN BỔ CHO TỪNG PHIẾU TRONG ĐƠN GỘP (${lcIds.length > 1 ? `${lcIds.length} lệnh` : `${consolidatedList.length} mục`}):`,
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
