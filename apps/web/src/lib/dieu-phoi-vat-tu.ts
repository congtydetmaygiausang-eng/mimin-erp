import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import { getFabricSwatchImage } from "./fabric-swatches";
import { formatBoCoSocOrderLabel, isStripedBoMaterial, matchStripedBoInKho } from "./bo-soc-builder";

export type KhoVatTuInput = {
  maVT: string;
  tenVT: string;
  loai: string;
  mauSac?: string;
  dvt?: string;
  donGia?: number;
  tonKho?: number;
  tonToiThieu?: number;
  maNCC?: string;
  hinhAnh?: string;
};

export type MauAoBoChiTiet = {
  tenMau: string;
  img?: string;
  imgQuan?: string;
  mauPhoi?: string[];
  boCoTheoMau?: MauVai["boCoTheoMau"];
  boCoSoc?: MauVai["boCoSoc"];
  sl: number;
  boPhan?: "ao" | "quan" | "chung";
};

export type NhaCungCapSummary = {
  ma_ncc: string;
  ten_ncc: string;
  loai?: string;
  chuyen_mon?: string;
  nguoi_lh?: string;
  sdt?: string;
};

export type TrangThaiVatTuChiTiet = "du" | "sap_het" | "thieu" | "chua_co_ma";

export type VatTuKhoLine = {
  key: string;
  nhom: "vai" | "bo" | "nvt";
  sku: string;
  tenVT: string;
  mauSac: string;
  dvt: string;
  donGia: number;
  canDung: number;
  tonKho: number;
  thieu: number;
  tonSauKhiTru: number;
  trangThai: TrangThaiVatTuChiTiet;
  matchedInKho: boolean;
  nguonTrichXuat: "bom_lenh_cat" | "bang_mau_ao" | "bang_mau_quan" | "du_tinh_mau";
  dsMauLienQuan: string[];
  hinhAnhVatTu?: string;
  mauAoChiTiet?: MauAoBoChiTiet[];
  ghiChuChiTiet?: string;
  skuThayThe?: string;
  tonKhoThayThe?: number;
  daDatNccSL: number;
  dsPhieuDatOpen: { maPhieu: string; trangThai: string; ngayGiao: string; soLuong: number }[];
  nccGoiY: NhaCungCapSummary[];
  tonKhoGoc?: number;
  daGiuChoLenhTruoc?: number;
  tonKhaDung?: number;
};

export type PhanTichVatTuLenhCat = {
  lenhCatId: string;
  coBoCo: boolean;
  vaiItems: VatTuKhoLine[];
  boItems: VatTuKhoLine[];
  nvtItems: VatTuKhoLine[];
  tongVaiCanKg: number;
  tongVaiThieuKg: number;
  tongBoCan: number;
  tongBoThieu: number;
  tongNvtCanItems: number;
  tongNvtThieuItems: number;
  isDuVaiTheoKho: boolean;
  isDuBoTheoKho: boolean;
  isDuNvtTheoKho: boolean;
  canhBaoBoTay?: boolean;
};

export type TongHopVatTuCanDatItem = {
  key: string;
  nhom: "vai" | "bo" | "nvt";
  sku: string;
  tenVT: string;
  mauSac: string;
  dvt: string;
  donGia: number;
  tongCanAllLenh: number;
  tonKhoHienTai: number;
  tongThieuCanDat: number;
  daDatNccSL: number;
  soLenhAnhHuong: number;
  dsLenhCatIds: string[];
  dsLenhCatChiTiet?: { lenhCatId: string; thieu: number; daDatNccSL: number }[];
  nccGoiY: NhaCungCapSummary[];
};

export type BoDeadlineRiskLevel = "on_track" | "sat_han" | "nguy_hiem";

export interface BoDeadlineRiskInfo {
  level: BoDeadlineRiskLevel;
  daysDiff: number | null;
  label: string;
  urgentMaPhieu?: string;
}

const OPEN_PO_STATUSES = new Set(["Đã gửi NCC", "NCC xác nhận", "Đang dệt"]);

const PL_ALIAS_EXACT_SKU: Record<string, string> = {
  GIAYCOTRON: "GIAYCOTRON",
  GIAYCOVUONG: "GIAYCOVUONG",
  DAYKEO: "DAYKEO",
  DAYXOMAC: "DAYXOMAC",
  BAOBI_GIAY: "BAOBI_GIAY",
  EPKEOTRU: "EPKEOTRU",
  THUNQUAN: "PL-110",
  BOCTRANG: "BOCTRANG",
  BOCKIENGDEN: "BOCKIENGDEN",
};

export function normalizeMaterialText(input: string | null | undefined): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function roundQty(value: number, decimals = 2): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function isBoAccessory(maPL: string, tenPL: string, matchedKho?: Pick<KhoVatTuInput, "loai">): boolean {
  const skuUpper = maPL.trim().toUpperCase();
  if (skuUpper.startsWith("BO-")) return true;
  if (matchedKho && normalizeMaterialText(matchedKho.loai) === "bo co") return true;
  const normName = normalizeMaterialText(tenPL);
  if (/^bo\b/.test(normName) && !normName.startsWith("boc ")) return true;
  if (normName.includes("bo co") || normName.includes("bo tay") || normName.includes("bo vien")) return true;
  return false;
}

export function inferBrand(lenhCat: Pick<LenhCat, "tenSP" | "maSP" | "thuongHieu">): "manpj" | "polomimin" {
  const hay = normalizeMaterialText(`${lenhCat.tenSP} ${lenhCat.maSP} ${lenhCat.thuongHieu || ""}`);
  if (hay.includes("manpj") || hay.includes("man pj") || hay.includes("tina") || hay.includes("bpj")) {
    return "manpj";
  }
  return "polomimin";
}

function resolvePlAliasSku(maPL: string, tenPL: string, brand: "manpj" | "polomimin"): string {
  const rawUpper = maPL.trim().toUpperCase();
  if (PL_ALIAS_EXACT_SKU[rawUpper]) return PL_ALIAS_EXACT_SKU[rawUpper];

  // Dynamic SKU from LenhCat form: PL-MOI-<timestamp>-<ALIAS>
  const dynamicMatch = rawUpper.match(/^PL-MOI-\d+-(.+)$/);
  const suffix = dynamicMatch ? dynamicMatch[1] : rawUpper;

  if (PL_ALIAS_EXACT_SKU[suffix]) return PL_ALIAS_EXACT_SKU[suffix];
  if (suffix === "THEBAI") return brand === "manpj" ? "PL-117" : "PL-114";
  if (suffix === "EPNHAN") return brand === "manpj" ? "PL-116" : "PL-111";

  const normName = normalizeMaterialText(tenPL);
  if (normName === "thun quan") return "PL-110";
  if (normName === "day keo") return "DAYKEO";
  if (normName === "day xo mac") return "DAYXOMAC";
  if (normName === "ep keo tru") return "EPKEOTRU";
  if (normName === "the bai") return brand === "manpj" ? "PL-117" : "PL-114";
  if (normName === "ep nhan") return brand === "manpj" ? "PL-116" : "PL-111";
  if (normName === "tui lot") return "PL-113";
  return rawUpper;
}

function findKhoVaiMatch(
  sku: string,
  colorHint: string,
  khoVaiBySku: Map<string, KhoVatTuInput>,
  khoVaiList: KhoVatTuInput[]
): KhoVatTuInput | undefined {
  const cleanSku = sku.trim().toUpperCase();
  if (cleanSku) {
    return khoVaiBySku.get(cleanSku);
  }
  const normColor = normalizeMaterialText(colorHint);
  if (!normColor) return undefined;
  return khoVaiList.find(
    (v) =>
      normalizeMaterialText(v.mauSac) === normColor ||
      normalizeMaterialText(v.tenVT) === normColor
  );
}

function extractColorFromBoName(name: string): string {
  const clean = String(name || "").trim();
  const dashIdx = clean.indexOf("-");
  if (dashIdx >= 0) return normalizeMaterialText(clean.slice(dashIdx + 1));
  return normalizeMaterialText(clean.replace(/^bo\s+/i, ""));
}

function hasNeckTypeConflict(nameA: string, nameB: string): boolean {
  const lowerA = String(nameA || "").toLowerCase();
  const lowerB = String(nameB || "").toLowerCase();
  const isTron = (s: string) => s.includes("cổ trơn") || s.includes("co trơn");
  const isTronRound = (s: string) => s.includes("cổ tròn") || s.includes("co tròn");
  if ((isTron(lowerA) && isTronRound(lowerB)) || (isTronRound(lowerA) && isTron(lowerB))) {
    return true;
  }
  const stripedA = isStripedBoMaterial({ tenMau: nameA });
  const stripedB = isStripedBoMaterial({ tenMau: nameB });
  return stripedA !== stripedB;
}

export function findKhoPhuLieuMatch(
  rawSku: string,
  rawName: string,
  brand: "manpj" | "polomimin",
  khoBySku: Map<string, KhoVatTuInput>,
  khoList: KhoVatTuInput[]
): { matched?: KhoVatTuInput; resolvedSku: string; alternate?: KhoVatTuInput } {
  const cleanUpper = rawSku.trim().toUpperCase();
  if (cleanUpper && khoBySku.has(cleanUpper)) {
    const matched = khoBySku.get(cleanUpper)!;
    const alternate = findAlternateBoWithStock(matched, khoList);
    return { matched, resolvedSku: matched.maVT, alternate };
  }

  const aliasedSku = resolvePlAliasSku(rawSku, rawName, brand);
  if (aliasedSku && khoBySku.has(aliasedSku)) {
    const matched = khoBySku.get(aliasedSku)!;
    const alternate = findAlternateBoWithStock(matched, khoList);
    return { matched, resolvedSku: matched.maVT, alternate };
  }

  const normName = normalizeMaterialText(rawName);
  if (normName) {
    const exactByName = khoList.find(
      (item) =>
        normalizeMaterialText(item.tenVT) === normName &&
        !hasNeckTypeConflict(rawName, item.tenVT)
    );
    if (exactByName) {
      const alternate = findAlternateBoWithStock(exactByName, khoList);
      return { matched: exactByName, resolvedSku: exactByName.maVT, alternate };
    }
    const partialByName = khoList.find((item) => {
      if (hasNeckTypeConflict(rawName, item.tenVT)) return false;
      const normItem = normalizeMaterialText(item.tenVT);
      return normItem.length > 2 && (normItem.includes(normName) || normName.includes(normItem));
    });
    if (partialByName) {
      const alternate = findAlternateBoWithStock(partialByName, khoList);
      return { matched: partialByName, resolvedSku: partialByName.maVT, alternate };
    }
  }

  return { resolvedSku: aliasedSku || cleanUpper || rawName };
}

function findAlternateBoWithStock(
  primary: KhoVatTuInput,
  khoList: KhoVatTuInput[]
): KhoVatTuInput | undefined {
  if ((Number(primary.tonKho) || 0) > 0) return undefined;
  if (normalizeMaterialText(primary.loai) !== "bo co" && !primary.maVT.toUpperCase().startsWith("BO-")) {
    return undefined;
  }
  const colorKey = normalizeMaterialText(primary.mauSac || extractColorFromBoName(primary.tenVT));
  if (!colorKey) return undefined;
  return khoList.find(
    (item) =>
      item.maVT !== primary.maVT &&
      (Number(item.tonKho) || 0) > 0 &&
      (normalizeMaterialText(item.loai) === "bo co" || normalizeMaterialText(item.tenVT).startsWith("bo ")) &&
      (normalizeMaterialText(item.mauSac) === colorKey || extractColorFromBoName(item.tenVT) === colorKey)
  );
}

export function matchBoByColor(colorName: string, khoList: KhoVatTuInput[]): KhoVatTuInput | undefined {
  const normColor = normalizeMaterialText(colorName);
  if (!normColor) return undefined;
  const boItems = khoList.filter(
    (item) =>
      normalizeMaterialText(item.loai) === "bo co" ||
      item.maVT.toUpperCase().startsWith("BO-") ||
      normalizeMaterialText(item.tenVT).startsWith("bo ")
  );
  // Ưu tiên mã chuẩn BO-xx trước, rồi mới tới PL-0xx
  const sorted = [...boItems].sort((a, b) => {
    const aStd = a.maVT.toUpperCase().startsWith("BO-") ? 0 : 1;
    const bStd = b.maVT.toUpperCase().startsWith("BO-") ? 0 : 1;
    if (aStd !== bStd) return aStd - bStd;
    return (Number(b.tonKho) || 0) - (Number(a.tonKho) || 0);
  });

  const exact = sorted.find(
    (item) =>
      normalizeMaterialText(item.mauSac) === normColor ||
      extractColorFromBoName(item.tenVT) === normColor
  );
  if (exact) return exact;

  // Match base color prefix (e.g. "den thuong" -> "den", "xam nhat 81" -> "xam nhat" / "xam")
  return sorted.find((item) => {
    const itemColor = normalizeMaterialText(item.mauSac || extractColorFromBoName(item.tenVT));
    if (!itemColor) return false;
    return normColor.includes(itemColor) || itemColor.includes(normColor);
  });
}

function findMatchingNcc(
  nhom: "vai" | "bo" | "nvt",
  sku: string,
  tenVT: string,
  loaiKhoItem: string | undefined,
  preferredMaNcc: string | undefined,
  nccList: NhaCungCapSummary[]
): NhaCungCapSummary[] {
  const results: NhaCungCapSummary[] = [];
  const seen = new Set<string>();
  const push = (item?: NhaCungCapSummary) => {
    if (!item || seen.has(item.ma_ncc)) return;
    seen.add(item.ma_ncc);
    results.push(item);
  };

  if (preferredMaNcc) {
    push(nccList.find((n) => n.ma_ncc === preferredMaNcc));
  }

  const hay = normalizeMaterialText(`${sku} ${tenVT} ${loaiKhoItem || ""}`);
  if (nhom === "bo") {
    nccList
      .filter((n) => {
        const l = normalizeMaterialText(`${n.loai || ""} ${n.chuyen_mon || ""}`);
        return l.includes("bo co") || l.includes("det bo");
      })
      .forEach(push);
    return results.slice(0, 3);
  }

  if (nhom === "vai") {
    nccList
      .filter((n) => {
        const l = normalizeMaterialText(`${n.loai || ""} ${n.chuyen_mon || ""}`);
        return l.includes("nhuom") || l === "det" || l.includes("ban soi");
      })
      .forEach(push);
    return results.slice(0, 3);
  }

  // Nhóm NVT / phụ liệu khác
  nccList
    .filter((n) => {
      const l = normalizeMaterialText(`${n.loai || ""} ${n.chuyen_mon || ""} ${n.ten_ncc}`);
      if (hay.includes("bao bi") || hay.includes("boc ") || hay.includes("zip") || hay.includes("giay co")) {
        return l.includes("tui zip") || l.includes("bao bi") || l.includes("phu lieu");
      }
      if (hay.includes("nhan") || hay.includes("the bai") || hay.includes("day xo mac")) {
        return l.includes("nhan") || l.includes("in an") || l.includes("day xo mac") || l.includes("phu lieu");
      }
      if (hay.includes("nut")) {
        return l.includes("cuc nut") || l.includes("phu lieu");
      }
      if (hay.includes("thun") || hay.includes("day keo") || hay.includes("chi")) {
        return l.includes("phu lieu") || l.includes("day luon");
      }
      return l.includes("phu lieu");
    })
    .forEach(push);

  return results.slice(0, 3);
}

export function extractPoLenhCatIds(
  order: Pick<PhieuDatNccPhuLieu, "lenhCatId" | "lenhCatIds" | "lenhCatBreakdowns" | "ghiChu">
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (val?: string | null) => {
    const clean = String(val || "").trim().toUpperCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  push(order.lenhCatId);
  if (Array.isArray(order.lenhCatIds)) {
    for (const id of order.lenhCatIds) push(id);
  }
  if (Array.isArray(order.lenhCatBreakdowns)) {
    for (const bd of order.lenhCatBreakdowns) push(bd.lenhCatId);
  }
  const note = String(order.ghiChu || "");
  const matches = note.match(/\bLC-\d{4}-\d{3,6}\b/gi);
  if (matches) {
    for (const m of matches) push(m);
  }
  return result;
}

/**
 * Tính số lượng còn thiếu thực sự cần đặt thêm cho 1 dòng vật tư (sau khi trừ phần đã có phiếu PO mở).
 * Dùng để chặn đặt trùng những mã đã đặt đủ PO.
 */
export function getRemainingOrderQtyForLine(
  line: Pick<VatTuKhoLine, "canDung" | "thieu" | "matchedInKho" | "daDatNccSL">
): number {
  const baseNeed = line.thieu > 0 ? line.thieu : !line.matchedInKho ? line.canDung : 0;
  return roundQty(Math.max(0, baseNeed - (Number(line.daDatNccSL) || 0)), 2);
}

function findOpenPurchaseOrders(
  sku: string,
  tenVT: string,
  openOrders: PhieuDatNccPhuLieu[],
  targetLenhCatId?: string
): { daDatNccSL: number; dsPhieuDatOpen: VatTuKhoLine["dsPhieuDatOpen"] } {
  const cleanSku = sku.trim().toUpperCase();
  const normName = normalizeMaterialText(tenVT);
  const normTargetLc = String(targetLenhCatId || "").trim().toUpperCase();
  let daDatNccSL = 0;
  const dsPhieuDatOpen: VatTuKhoLine["dsPhieuDatOpen"] = [];

  for (const order of openOrders) {
    if (!OPEN_PO_STATUSES.has(order.trangThai)) continue;
    const poLcIds = extractPoLenhCatIds(order);
    if (normTargetLc && !poLcIds.includes(normTargetLc)) continue;
    let matchedQty = 0;

    if (normTargetLc && Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 0) {
      for (const bd of order.lenhCatBreakdowns) {
        if (String(bd.lenhCatId || "").trim().toUpperCase() !== normTargetLc) continue;
        const bSku = String(bd.sku || "").trim().toUpperCase();
        const bName = normalizeMaterialText(bd.tenVT);
        if ((cleanSku && bSku === cleanSku) || (normName && bName && bName === normName)) {
          matchedQty += Number(bd.soLuong) || 0;
        }
      }
    } else if (Array.isArray(order.items) && order.items.length > 0) {
      for (const item of order.items) {
        const itemSku = (item.maVatTu || "").trim().toUpperCase();
        const itemName = normalizeMaterialText(item.tenVatTu);
        if ((cleanSku && itemSku === cleanSku) || (normName && itemName === normName)) {
          matchedQty += Number(item.soLuong) || 0;
        }
      }
    } else {
      const orderSku = (order.maVatTu || "").trim().toUpperCase();
      const orderName = normalizeMaterialText(order.tenVatTu);
      if ((cleanSku && orderSku === cleanSku) || (normName && orderName === normName)) {
        matchedQty += Number(order.soLuong) || 0;
      }
    }

    if (matchedQty > 0) {
      daDatNccSL += matchedQty;
      dsPhieuDatOpen.push({
        maPhieu: order.maPhieu,
        trangThai: order.trangThai,
        ngayGiao: order.ngayGiao,
        soLuong: matchedQty,
      });
    }
  }

  return { daDatNccSL: roundQty(daDatNccSL, 2), dsPhieuDatOpen };
}

function computeLineStatus(canDung: number, tonKho: number, matchedInKho: boolean, isKhoVai = false): TrangThaiVatTuChiTiet {
  if (!matchedInKho) return "chua_co_ma";
  if (canDung <= 0) return "du";
  if (tonKho + 0.001 < canDung) return "thieu";
  if (isKhoVai && tonKho - canDung < Math.max(5, canDung * 0.1)) return "sap_het";
  return "du";
}

function resolveColorQty(mau: MauVai): number {
  const thucTe = Number(mau.slThucTe) || 0;
  if (thucTe > 0) return thucTe;
  return Number(mau.slDuKien) || 0;
}

export function resolveBoColorForMau(
  mau: Pick<MauVai, "ten" | "boCoTheoMau" | "boCoSoc" | "mauPhoi" | "mauPhoiQuan">
): string {
  if (mau.boCoTheoMau === "boSoc" && mau.boCoSoc?.coSoc) {
    return formatBoCoSocOrderLabel(mau.boCoSoc) || mau.ten || "";
  }
  if (mau.boCoTheoMau === "phoiAo" && mau.mauPhoi?.[0]) return mau.mauPhoi[0];
  if (mau.boCoTheoMau === "phoiQuan" && mau.mauPhoiQuan?.[0]) return mau.mauPhoiQuan[0];
  return mau.ten || "";
}

/**
 * Chỉ có Áo trụ (AoTru / AoPolo) và Bộ trụ (BoTru) mới sử dụng bo cổ.
 * Các mẫu Cổ tròn (AoCoTron, BoCoTron) và Phụ kiện không dùng bo cổ dệt.
 */
export function isLenhCatCoBoCo(lenhCat: Pick<LenhCat, "loaiSP" | "tenSP">): boolean {
  if (lenhCat.loaiSP === "BoTru" || lenhCat.loaiSP === "AoTru" || lenhCat.loaiSP === "AoPolo") {
    return true;
  }
  if (
    lenhCat.loaiSP === "BoCoTron" ||
    lenhCat.loaiSP === "AoCoTron" ||
    lenhCat.loaiSP === "PhuKien"
  ) {
    return false;
  }
  const norm = normalizeMaterialText(lenhCat.tenSP);
  if (norm.includes("co tron") || norm.includes("ao tron") || norm.includes("bo tron")) {
    return false;
  }
  return (
    norm.includes("ao tru") ||
    norm.includes("bo tru") ||
    norm.includes("co tru") ||
    norm.includes("ao polo") ||
    norm.includes("bo polo")
  );
}

export function phanTichVatTuLenhCat(
  lenhCat: LenhCat,
  params: {
    khoVaiList: KhoVatTuInput[];
    khoPhuLieuList: KhoVatTuInput[];
    nhaCungCapList: NhaCungCapSummary[];
    phieuDatNccList?: PhieuDatNccPhuLieu[];
  }
): PhanTichVatTuLenhCat {
  const { khoVaiList, khoPhuLieuList, nhaCungCapList, phieuDatNccList = [] } = params;
  const brand = inferBrand(lenhCat);
  const coBoCo = isLenhCatCoBoCo(lenhCat);

  const khoVaiBySku = new Map<string, KhoVatTuInput>();
  for (const v of khoVaiList) {
    if (v.maVT) khoVaiBySku.set(v.maVT.trim().toUpperCase(), v);
  }

  const khoPlBySku = new Map<string, KhoVatTuInput>();
  for (const item of khoPhuLieuList) {
    if (item.maVT) khoPlBySku.set(item.maVT.trim().toUpperCase(), item);
  }

  // ── 1. BÓC TÁCH VẢI TỪ dsMau (ÁO + QUẦN) ──
  const vaiMap = new Map<
    string,
    {
      sku: string;
      tenVT: string;
      mauSac: string;
      dvt: string;
      donGia: number;
      canDung: number;
      matched?: KhoVatTuInput;
      nguon: "bang_mau_ao" | "bang_mau_quan";
      dsMau: Set<string>;
      mauAoMap: Map<string, MauAoBoChiTiet>;
      phanBoDetail: string[];
    }
  >();

  const dsMauList = lenhCat.dsMau || [];
  const isBoProduct = lenhCat.loaiSP === "BoTru" || lenhCat.loaiSP === "BoCoTron";

  const resolveMauDisplayName = (mau: MauVai, fallbackColor?: string): string => {
    const raw = (mau.ten || "").trim();
    if (raw) return raw;
    const maVaiClean = (mau.maVai || "").trim().toUpperCase();
    if (maVaiClean && khoVaiBySku.has(maVaiClean)) {
      const kv = khoVaiBySku.get(maVaiClean)!;
      return (kv.mauSac || kv.tenVT || maVaiClean).trim();
    }
    if (fallbackColor && fallbackColor.trim()) return fallbackColor.trim();
    return maVaiClean || "";
  };

  const appendMauAoToEntry = (
    target: { dsMau: Set<string>; mauAoMap: Map<string, MauAoBoChiTiet> },
    mau: MauVai,
    qtyOverride?: number,
    boPhan: "ao" | "quan" | "chung" = "ao",
    fallbackColor?: string
  ) => {
    if (!mau) return;
    const baseName = resolveMauDisplayName(mau, fallbackColor);
    const label = boPhan === "quan" ? (baseName ? `${baseName} (Quần)` : "Quần") : baseName;
    if (label) target.dsMau.add(label);
    const chosenImg = boPhan === "quan" ? (mau.imgQuan || mau.img || "") : (mau.img || mau.imgQuan || "");
    const mapKey = `${mau.maSKU || baseName || "mau"}::${boPhan}::${chosenImg}`;
    if (!target.mauAoMap.has(mapKey)) {
      target.mauAoMap.set(mapKey, {
        tenMau: label,
        img: chosenImg,
        imgQuan: mau.imgQuan || "",
        mauPhoi: Array.isArray(mau.mauPhoi) ? mau.mauPhoi.filter(Boolean) : undefined,
        boCoTheoMau: mau.boCoTheoMau,
        boCoSoc: mau.boCoSoc,
        sl: qtyOverride ?? resolveColorQty(mau),
        boPhan,
      });
    }
  };

  for (const mau of dsMauList) {
    const qty = resolveColorQty(mau);
    const haoHutMultiplier = 1 + (Number(mau.haoHut) || 0) / 100;

    // 1a. Vải chính (Áo)
    const maVaiAo = (mau.maVai || "").trim();
    const dinhMucAo = Number(mau.dinhMuc) || 0;
    const rawKgAo = qty * dinhMucAo * haoHutMultiplier;
    const kgAo = roundQty(rawKgAo, 3);
    if (maVaiAo || kgAo > 0) {
      const matched = findKhoVaiMatch(maVaiAo, mau.ten, khoVaiBySku, khoVaiList);
      const skuKey = (matched?.maVT || maVaiAo || `CHUA_MA_${normalizeMaterialText(mau.ten)}`).toUpperCase();
      const existing = vaiMap.get(skuKey);
      const detail = `${mau.ten}: ${kgAo}kg (${qty} SP × ${dinhMucAo})`;
      if (existing) {
        existing.canDung += rawKgAo;
        appendMauAoToEntry(existing, mau, qty, "ao", matched?.mauSac || matched?.tenVT);
        existing.phanBoDetail.push(detail);
      } else {
        const nextEntry = {
          sku: matched?.maVT || maVaiAo || "",
          tenVT: matched?.tenVT || (maVaiAo ? `Vải ${maVaiAo}` : `Vải màu ${mau.ten}`),
          mauSac: matched?.mauSac || mau.ten || "",
          dvt: matched?.dvt || "kg",
          donGia: Number(matched?.donGia ?? mau.donGiaVai) || 0,
          canDung: rawKgAo,
          matched,
          nguon: "bang_mau_ao" as const,
          dsMau: new Set<string>(),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
          phanBoDetail: [detail],
        };
        appendMauAoToEntry(nextEntry, mau, qty, "ao", matched?.mauSac || matched?.tenVT);
        vaiMap.set(skuKey, nextEntry);
      }
    }

    // 1b. Vải quần (nếu là Bộ hoặc có maVaiQuan)
    const maVaiQuan = (mau.maVaiQuan || "").trim();
    const dinhMucQuan = Number(mau.dinhMucQuan) || 0;
    if ((isBoProduct || maVaiQuan) && maVaiQuan && dinhMucQuan > 0) {
      const rawKgQuan = qty * dinhMucQuan * haoHutMultiplier;
      const kgQuan = roundQty(rawKgQuan, 3);
      const matchedQ = findKhoVaiMatch(maVaiQuan, mau.tenVaiQuan || mau.ten, khoVaiBySku, khoVaiList);
      const skuKeyQ = (matchedQ?.maVT || maVaiQuan).toUpperCase();
      const existingQ = vaiMap.get(skuKeyQ);
      const detailQ = `Quần (${mau.ten}): ${kgQuan}kg (${qty} × ${dinhMucQuan})`;
      if (existingQ) {
        existingQ.canDung += rawKgQuan;
        appendMauAoToEntry(existingQ, mau, qty, "quan", matchedQ?.mauSac || matchedQ?.tenVT || mau.tenVaiQuan);
        existingQ.phanBoDetail.push(detailQ);
      } else {
        const nextEntryQ = {
          sku: matchedQ?.maVT || maVaiQuan,
          tenVT: matchedQ?.tenVT || mau.tenVaiQuan || `Vải quần ${maVaiQuan}`,
          mauSac: matchedQ?.mauSac || mau.ten || "",
          dvt: matchedQ?.dvt || "kg",
          donGia: Number(matchedQ?.donGia ?? mau.donGiaVaiQuan) || 0,
          canDung: rawKgQuan,
          matched: matchedQ,
          nguon: "bang_mau_quan" as const,
          dsMau: new Set<string>(),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
          phanBoDetail: [detailQ],
        };
        appendMauAoToEntry(nextEntryQ, mau, qty, "quan", matchedQ?.mauSac || matchedQ?.tenVT || mau.tenVaiQuan);
        vaiMap.set(skuKeyQ, nextEntryQ);
      }
    }
  }

  const vaiItems: VatTuKhoLine[] = Array.from(vaiMap.entries()).map(([skuKey, entry]) => {
    const canDung = roundQty(entry.canDung, 3);
    const tonKho = roundQty(Number(entry.matched?.tonKho) || 0, 3);
    const thieu = roundQty(Math.max(0, canDung - tonKho), 3);
    const matchedInKho = Boolean(entry.matched);
    const poInfo = findOpenPurchaseOrders(entry.sku, entry.tenVT, phieuDatNccList, lenhCat.id);
    return {
      key: `vai::${skuKey}`,
      nhom: "vai",
      sku: entry.sku,
      tenVT: entry.tenVT,
      mauSac: entry.mauSac,
      dvt: entry.dvt,
      donGia: entry.donGia,
      canDung,
      tonKho,
      thieu,
      tonSauKhiTru: roundQty(tonKho - canDung, 3),
      trangThai: computeLineStatus(canDung, tonKho, matchedInKho, true),
      matchedInKho,
      nguonTrichXuat: entry.nguon,
      dsMauLienQuan: Array.from(entry.dsMau),
      hinhAnhVatTu: entry.matched?.hinhAnh || (entry.sku ? getFabricSwatchImage(entry.mauSac || entry.tenVT, entry.sku) : undefined),
      mauAoChiTiet: Array.from(entry.mauAoMap.values()),
      ghiChuChiTiet: entry.phanBoDetail.join(" · "),
      daDatNccSL: poInfo.daDatNccSL,
      dsPhieuDatOpen: poInfo.dsPhieuDatOpen,
      nccGoiY: findMatchingNcc("vai", entry.sku, entry.tenVT, "Vải", entry.matched?.maNCC, nhaCungCapList),
    };
  });

  // ── 2. BÓC TÁCH BO CỔ & PHỤ LIỆU / NVT TỪ dsPhuLieu ──
  const boAggMap = new Map<
    string,
    {
      sku: string;
      tenVT: string;
      mauSac: string;
      dvt: string;
      donGia: number;
      canDung: number;
      matched?: KhoVatTuInput;
      alternate?: KhoVatTuInput;
      nguon: "bom_lenh_cat" | "du_tinh_mau";
      dsMau: Set<string>;
      mauAoMap: Map<string, MauAoBoChiTiet>;
    }
  >();

  const nvtAggMap = new Map<
    string,
    {
      sku: string;
      tenVT: string;
      mauSac: string;
      dvt: string;
      donGia: number;
      canDung: number;
      matched?: KhoVatTuInput;
      dsMau: Set<string>;
      mauAoMap: Map<string, MauAoBoChiTiet>;
    }
  >();

  let hasExplicitBoInBom = false;
  const handledStripedColorIdxs = new Set<number>();
  const pendingLegacyStripedClaims = new Map<number, number>();
  dsMauList.forEach((m, idx) => {
    if (m.boCoTheoMau === "boSoc" && m.boCoSoc?.coSoc) {
      const q = resolveColorQty(m);
      if (q > 0) pendingLegacyStripedClaims.set(idx, q);
    }
  });

  for (const pl of lenhCat.dsPhuLieu || []) {
    let qty = Number(pl.soLuong) || 0;
    if (qty <= 0 && !pl.maPL && !pl.tenPL) continue;

    const { matched, resolvedSku, alternate } = findKhoPhuLieuMatch(
      pl.maPL || "",
      pl.tenPL || "",
      brand,
      khoPlBySku,
      khoPhuLieuList
    );

    const mauTag =
      typeof pl.mauIdx === "number" && dsMauList[pl.mauIdx]?.ten
        ? dsMauList[pl.mauIdx].ten
        : "";

    if (isBoAccessory(resolvedSku, pl.tenPL || matched?.tenVT || "", matched)) {
      if (!coBoCo) {
        // Mẫu Cổ tròn / Phụ kiện không dùng bo cổ (chỉ Áo trụ & Bộ trụ mới dùng bo cổ)
        continue;
      }
      hasExplicitBoInBom = true;
      const mauObj =
        typeof pl.mauIdx === "number" && dsMauList[pl.mauIdx] ? dsMauList[pl.mauIdx] : undefined;
      const rowIsStriped = isStripedBoMaterial({
        maMau: matched?.maVT || pl.maPL,
        tenMau: matched?.tenVT || pl.tenPL,
        loai: matched?.loai,
        mauSac: matched?.mauSac,
      });

      // Nếu dòng BOM trỏ tới màu đang chọn Bo cổ sọc nhưng dòng BOM lại bị lưu nhầm là Bo trơn cũ -> bỏ qua để sinh đúng Bo cổ sọc từ dsMau
      if (typeof pl.mauIdx === "number" && mauObj?.boCoTheoMau === "boSoc" && mauObj.boCoSoc?.coSoc) {
        if (!rowIsStriped) {
          pendingLegacyStripedClaims.delete(pl.mauIdx);
          continue;
        }
        handledStripedColorIdxs.add(pl.mauIdx);
        pendingLegacyStripedClaims.delete(pl.mauIdx);
      } else if (!rowIsStriped && pendingLegacyStripedClaims.size > 0) {
        const plColorNorm = normalizeMaterialText(
          matched?.mauSac || extractColorFromBoName(matched?.tenVT || pl.tenPL || "")
        );
        if (plColorNorm) {
          for (const [sIdx, sRemain] of Array.from(pendingLegacyStripedClaims.entries())) {
            if (qty <= 0 || sRemain <= 0) continue;
            const sMau = dsMauList[sIdx];
            const sColors = [sMau?.ten, sMau?.boCoSoc?.mauNen]
              .map((c) => normalizeMaterialText(c))
              .filter(Boolean);
            if (
              sColors.some(
                (c) => c === plColorNorm || c.includes(plColorNorm) || plColorNorm.includes(c)
              )
            ) {
              const deduct = Math.min(qty, sRemain);
              qty = roundQty(qty - deduct, 2);
              const left = roundQty(sRemain - deduct, 2);
              if (left <= 0) pendingLegacyStripedClaims.delete(sIdx);
              else pendingLegacyStripedClaims.set(sIdx, left);
            }
          }
          if (qty <= 0) continue;
        }
      }
      const key = (resolvedSku || normalizeMaterialText(pl.tenPL)).toUpperCase();
      const tenVT = matched?.tenVT || pl.tenPL || resolvedSku;
      const mauSac = matched?.mauSac || extractColorFromBoName(tenVT) || mauTag;
      const resolvedMauTag =
        mauTag ||
        resolveMauDisplayName(mauObj || ({} as MauVai), matched?.mauSac || extractColorFromBoName(tenVT));
      const exactBoTargetMaus = dsMauList.filter((m) => {
        const normBoColor = normalizeMaterialText(mauSac);
        if (!normBoColor) return false;
        const resolvedForM = resolveMauDisplayName(m);
        const boTargetColor = normalizeMaterialText(
          m.boCoTheoMau === "phoiAo" && m.mauPhoi?.[0]
            ? m.mauPhoi[0]
            : m.boCoTheoMau === "phoiQuan" && m.mauPhoiQuan?.[0]
            ? m.mauPhoiQuan[0]
            : resolvedForM
        );
        return Boolean(
          boTargetColor &&
            (boTargetColor === normBoColor ||
              boTargetColor.includes(normBoColor) ||
              normBoColor.includes(boTargetColor))
        );
      });

      const matchedMaus: MauVai[] = mauObj
        ? [mauObj]
        : exactBoTargetMaus.length > 0
        ? exactBoTargetMaus
        : dsMauList.filter((m) => {
            const normBoColor = normalizeMaterialText(mauSac);
            if (!normBoColor) return false;
            const mainColor = normalizeMaterialText(resolveMauDisplayName(m));
            const phoiMatch = (m.mauPhoi || []).some((p) => {
              const np = normalizeMaterialText(p);
              return np && (np === normBoColor || normBoColor.includes(np) || np.includes(normBoColor));
            });
            return Boolean(
              (mainColor &&
                (mainColor === normBoColor ||
                  mainColor.includes(normBoColor) ||
                  normBoColor.includes(mainColor))) ||
                phoiMatch
            );
          });

      const existing = boAggMap.get(key);
      if (existing) {
        existing.canDung = roundQty(existing.canDung + qty, 2);
        for (const m of matchedMaus) appendMauAoToEntry(existing, m, mauObj ? qty : undefined, "ao", resolvedMauTag);
        if (resolvedMauTag) existing.dsMau.add(resolvedMauTag);
      } else {
        const nextEntry = {
          sku: matched?.maVT || resolvedSku,
          tenVT,
          mauSac,
          dvt: matched?.dvt || pl.dvt || "bộ",
          donGia: Number(matched?.donGia ?? pl.donGia) || 0,
          canDung: qty,
          matched,
          alternate,
          nguon: "bom_lenh_cat" as const,
          dsMau: new Set(resolvedMauTag ? [resolvedMauTag] : []),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
        };
        for (const m of matchedMaus) appendMauAoToEntry(nextEntry, m, mauObj ? qty : undefined, "ao", resolvedMauTag);
        boAggMap.set(key, nextEntry);
      }
      continue;
    }

    const nvtKey = (resolvedSku || normalizeMaterialText(pl.tenPL)).toUpperCase();
    const tenNvt = matched?.tenVT || pl.tenPL || resolvedSku;
    const mauObjNvt =
      typeof pl.mauIdx === "number" && dsMauList[pl.mauIdx] ? dsMauList[pl.mauIdx] : undefined;
    const normNvtName = normalizeMaterialText(`${tenNvt} ${resolvedSku}`);
    const nvtBoPhan: "ao" | "quan" | "chung" =
      pl.apDungCho === "quan" ||
      normNvtName.includes("quan") ||
      normNvtName.includes("day keo") ||
      normNvtName.includes("tui lot")
        ? "quan"
        : pl.apDungCho === "ao" ||
          normNvtName.includes("nut") ||
          normNvtName.includes("ep keo") ||
          normNvtName.includes("co ")
        ? "ao"
        : "chung";

    const nvtColorHint = normalizeMaterialText(matched?.mauSac || extractColorFromBoName(tenNvt));
    const matchedNvtMaus: MauVai[] = mauObjNvt
      ? [mauObjNvt]
      : nvtColorHint && (resolvedSku.toUpperCase().startsWith("NUT-") || matched?.mauSac)
      ? dsMauList.filter((m) => {
          const mc = normalizeMaterialText(m.ten);
          return mc && (mc === nvtColorHint || mc.includes(nvtColorHint) || nvtColorHint.includes(mc));
        })
      : [];

    const attachNvtVisuals = (target: { dsMau: Set<string>; mauAoMap: Map<string, MauAoBoChiTiet> }) => {
      if (matchedNvtMaus.length > 0) {
        for (const m of matchedNvtMaus) {
          appendMauAoToEntry(target, m, mauObjNvt ? qty : undefined, nvtBoPhan === "quan" ? "quan" : "ao");
        }
      } else if (dsMauList.length > 0) {
        const rep =
          nvtBoPhan === "quan"
            ? dsMauList.find((m) => Boolean(m.imgQuan)) || dsMauList[0]
            : dsMauList.find((m) => Boolean(m.img)) || dsMauList[0];
        if (rep) {
          const chosenImg = nvtBoPhan === "quan" ? (rep.imgQuan || rep.img || "") : (rep.img || rep.imgQuan || "");
          if (chosenImg) {
            const label =
              nvtBoPhan === "quan"
                ? `Quần (${dsMauList.length} màu)`
                : nvtBoPhan === "ao"
                ? `Áo (${dsMauList.length} màu)`
                : `Mẫu chung (${dsMauList.length} màu)`;
            const mapKey = `shared::${nvtBoPhan}::${chosenImg}`;
            if (!target.mauAoMap.has(mapKey)) {
              target.mauAoMap.set(mapKey, {
                tenMau: label,
                img: chosenImg,
                imgQuan: rep.imgQuan || "",
                sl: qty,
                boPhan: nvtBoPhan,
              });
            }
          }
        }
      }
    };

    const existingNvt = nvtAggMap.get(nvtKey);
    if (existingNvt) {
      existingNvt.canDung = roundQty(existingNvt.canDung + qty, 2);
      if (mauTag) existingNvt.dsMau.add(mauTag);
      attachNvtVisuals(existingNvt);
    } else {
      const nextNvt = {
        sku: matched?.maVT || resolvedSku,
        tenVT: tenNvt,
        mauSac: matched?.mauSac || mauTag || "",
        dvt: matched?.dvt || pl.dvt || "cái",
        donGia: Number(matched?.donGia ?? pl.donGia) || 0,
        canDung: qty,
        matched,
        dsMau: new Set(mauTag ? [mauTag] : []),
        mauAoMap: new Map<string, MauAoBoChiTiet>(),
      };
      attachNvtVisuals(nextNvt);
      nvtAggMap.set(nvtKey, nextNvt);
    }
  }

  // Bổ sung các màu đang chọn Bo cổ sọc trong dsMau (hoặc toàn bộ màu nếu BOM chưa có Bo)
  if (coBoCo && dsMauList.length > 0) {
    const boVariants = khoPhuLieuList.filter((k) => {
      const sku = (k.maVT || "").toUpperCase();
      return sku.startsWith("BO-") || normalizeMaterialText(k.loai).includes("bo");
    });
    dsMauList.forEach((mau, idx) => {
      const qty = resolveColorQty(mau);
      if (qty <= 0) return;
      const isStripedChoice =
        mau.boCoTheoMau === "boSoc" || (!mau.boCoTheoMau && Boolean(mau.boCoSoc?.coSoc));

      // Nếu BOM đã có Bo trơn cho các màu khác, vẫn phải bảo đảm các màu Bo sọc được bóc ra chuẩn xác
      if (hasExplicitBoInBom) {
        if (!isStripedChoice || !mau.boCoSoc?.coSoc || handledStripedColorIdxs.has(idx)) {
          return;
        }
      }

      const matchedStriped =
        isStripedChoice && mau.boCoSoc?.coSoc
          ? matchStripedBoInKho(boVariants, mau.boCoSoc) || undefined
          : undefined;
      const colorName = resolveBoColorForMau(mau);
      const matchedBo = isStripedChoice
        ? matchedStriped
        : matchBoByColor(colorName, khoPhuLieuList);
      const alternateBo = matchedBo ? findAlternateBoWithStock(matchedBo, khoPhuLieuList) : undefined;
      const boKey = (
        matchedBo?.maVT ||
        (isStripedChoice
          ? `BO_SOC_${normalizeMaterialText(mau.boCoSoc?.soSoc)}_${normalizeMaterialText(mau.boCoSoc?.mauNen)}_${normalizeMaterialText(mau.boCoSoc?.mauSoc)}`
          : `BO_MAU_${normalizeMaterialText(colorName)}`)
      ).toUpperCase();
      const existing = boAggMap.get(boKey);
      if (existing) {
        existing.canDung = roundQty(existing.canDung + qty, 2);
        appendMauAoToEntry(existing, mau);
      } else {
        const stripedLabel = isStripedChoice ? formatBoCoSocOrderLabel(mau.boCoSoc) : "";
        const nextEntry = {
          sku: matchedBo?.maVT || "",
          tenVT:
            matchedBo?.tenVT ||
            (stripedLabel ? stripedLabel : `Bo cổ - ${colorName}`),
          mauSac:
            matchedBo?.mauSac ||
            (isStripedChoice && mau.boCoSoc?.coSoc
              ? `Nền ${mau.boCoSoc.mauNen} · Sọc ${mau.boCoSoc.mauSoc}`
              : colorName),
          dvt: matchedBo?.dvt || "bộ",
          donGia: Number(matchedBo?.donGia) || 6000,
          canDung: qty,
          matched: matchedBo,
          alternate: alternateBo,
          nguon: "du_tinh_mau" as const,
          dsMau: new Set(mau.ten ? [mau.ten] : []),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
        };
        appendMauAoToEntry(nextEntry, mau);
        boAggMap.set(boKey, nextEntry);
      }
    });
  }

  const boItems: VatTuKhoLine[] = Array.from(boAggMap.entries()).map(([key, entry]) => {
    const tonKho = roundQty(Number(entry.matched?.tonKho) || 0, 2);
    const thieu = roundQty(Math.max(0, entry.canDung - tonKho), 2);
    const matchedInKho = Boolean(entry.matched);
    const poInfo = findOpenPurchaseOrders(entry.sku, entry.tenVT, phieuDatNccList, lenhCat.id);
    const mauAoChiTiet = Array.from(entry.mauAoMap.values());
    return {
      key: `bo::${key}`,
      nhom: "bo",
      sku: entry.sku,
      tenVT: entry.tenVT,
      mauSac: entry.mauSac,
      dvt: entry.dvt,
      donGia: entry.donGia,
      canDung: entry.canDung,
      tonKho,
      thieu,
      tonSauKhiTru: roundQty(tonKho - entry.canDung, 2),
      trangThai: computeLineStatus(entry.canDung, tonKho, matchedInKho),
      matchedInKho,
      nguonTrichXuat: entry.nguon,
      dsMauLienQuan: Array.from(entry.dsMau),
      hinhAnhVatTu: entry.matched?.hinhAnh || entry.alternate?.hinhAnh,
      mauAoChiTiet,
      skuThayThe: entry.alternate?.maVT,
      tonKhoThayThe: entry.alternate ? roundQty(Number(entry.alternate.tonKho) || 0, 2) : undefined,
      ghiChuChiTiet:
        entry.nguon === "du_tinh_mau"
          ? "Bóc tách từ bảng màu lệnh cắt"
          : "Từ BOM phụ liệu lệnh cắt",
      daDatNccSL: poInfo.daDatNccSL,
      dsPhieuDatOpen: poInfo.dsPhieuDatOpen,
      nccGoiY: findMatchingNcc("bo", entry.sku, entry.tenVT, "Bo cổ", entry.matched?.maNCC, nhaCungCapList),
    };
  });

  const nvtItems: VatTuKhoLine[] = Array.from(nvtAggMap.entries()).map(([key, entry]) => {
    const tonKho = roundQty(Number(entry.matched?.tonKho) || 0, 2);
    const thieu = roundQty(Math.max(0, entry.canDung - tonKho), 2);
    const matchedInKho = Boolean(entry.matched);
    const poInfo = findOpenPurchaseOrders(entry.sku, entry.tenVT, phieuDatNccList, lenhCat.id);
    return {
      key: `nvt::${key}`,
      nhom: "nvt",
      sku: entry.sku,
      tenVT: entry.tenVT,
      mauSac: entry.mauSac,
      dvt: entry.dvt,
      donGia: entry.donGia,
      canDung: entry.canDung,
      tonKho,
      thieu,
      tonSauKhiTru: roundQty(tonKho - entry.canDung, 2),
      trangThai: computeLineStatus(entry.canDung, tonKho, matchedInKho),
      matchedInKho,
      nguonTrichXuat: "bom_lenh_cat",
      dsMauLienQuan: Array.from(entry.dsMau),
      hinhAnhVatTu: entry.matched?.hinhAnh || (entry.sku ? getFabricSwatchImage(entry.mauSac || entry.tenVT, entry.sku) : undefined),
      mauAoChiTiet: Array.from(entry.mauAoMap.values()),
      daDatNccSL: poInfo.daDatNccSL,
      dsPhieuDatOpen: poInfo.dsPhieuDatOpen,
      nccGoiY: findMatchingNcc("nvt", entry.sku, entry.tenVT, entry.matched?.loai, entry.matched?.maNCC, nhaCungCapList),
    };
  });

  const tongVaiCanKg = roundQty(vaiItems.reduce((s, x) => s + x.canDung, 0), 3);
  const tongVaiThieuKg = roundQty(vaiItems.reduce((s, x) => s + x.thieu, 0), 3);
  const tongBoCan = roundQty(boItems.reduce((s, x) => s + x.canDung, 0), 2);
  const tongBoThieu = roundQty(boItems.reduce((s, x) => s + x.thieu, 0), 2);
  const tongNvtThieuItems = nvtItems.filter((x) => x.thieu > 0 || !x.matchedInKho).length;

  const isDuVaiTheoKho = vaiItems.length > 0 && vaiItems.every((x) => x.matchedInKho && x.thieu <= 0);
  const isDuBoTheoKho = boItems.length === 0 ? true : boItems.every((x) => x.matchedInKho && x.thieu <= 0);
  const isDuNvtTheoKho = nvtItems.length === 0 ? true : nvtItems.every((x) => x.matchedInKho && x.thieu <= 0);

  const normNameLC = normalizeMaterialText(lenhCat.tenSP);
  const canhBaoBoTay = coBoCo && (normNameLC.includes("bo tay") || normNameLC.includes("bo tai"));

  return {
    lenhCatId: lenhCat.id,
    coBoCo,
    vaiItems,
    boItems,
    nvtItems,
    tongVaiCanKg,
    tongVaiThieuKg,
    tongBoCan,
    tongBoThieu,
    tongNvtCanItems: nvtItems.length,
    tongNvtThieuItems,
    isDuVaiTheoKho,
    isDuBoTheoKho,
    isDuNvtTheoKho,
    canhBaoBoTay,
  };
}

/**
 * Gom tổng nhu cầu & tồn kho chung trên toàn bộ các Lệnh cắt đang chạy,
 * giúp nhân sự mua hàng thấy tổng số kg vải / bộ bo / cái phụ liệu đang thiếu gộp theo từng mã SKU.
 */
export function tinhTongHopThieuVatTuToanCuc(
  breakdowns: PhanTichVatTuLenhCat[]
): TongHopVatTuCanDatItem[] {
  const map = new Map<
    string,
    {
      item: TongHopVatTuCanDatItem;
      lenhSet: Set<string>;
      detailMap: Map<string, { lenhCatId: string; thieu: number; daDatNccSL: number }>;
    }
  >();

  for (const bd of breakdowns) {
    const allLines = [...bd.vaiItems, ...bd.boItems, ...bd.nvtItems];
    for (const line of allLines) {
      const groupKey = `${line.nhom}::${(line.sku || normalizeMaterialText(line.tenVT)).toUpperCase()}`;
      const existing = map.get(groupKey);
      const lineNeed = line.thieu > 0 ? line.thieu : !line.matchedInKho ? line.canDung : 0;

      if (existing) {
        existing.item.tongCanAllLenh = roundQty(existing.item.tongCanAllLenh + line.canDung, 2);
        existing.item.daDatNccSL = roundQty(existing.item.daDatNccSL + (Number(line.daDatNccSL) || 0), 2);
        existing.lenhSet.add(bd.lenhCatId);
        existing.item.soLenhAnhHuong = existing.lenhSet.size;
        existing.item.dsLenhCatIds = Array.from(existing.lenhSet);
        existing.item.tongThieuCanDat = roundQty(
          Math.max(0, existing.item.tongCanAllLenh - existing.item.tonKhoHienTai),
          2
        );
        const curDetail = existing.detailMap.get(bd.lenhCatId);
        if (curDetail) {
          curDetail.thieu = roundQty(curDetail.thieu + lineNeed, 2);
          curDetail.daDatNccSL = roundQty(curDetail.daDatNccSL + (Number(line.daDatNccSL) || 0), 2);
        } else {
          existing.detailMap.set(bd.lenhCatId, {
            lenhCatId: bd.lenhCatId,
            thieu: lineNeed,
            daDatNccSL: Number(line.daDatNccSL) || 0,
          });
        }
        existing.item.dsLenhCatChiTiet = Array.from(existing.detailMap.values());
      } else {
        const lenhSet = new Set([bd.lenhCatId]);
        const detailMap = new Map<string, { lenhCatId: string; thieu: number; daDatNccSL: number }>([
          [
            bd.lenhCatId,
            {
              lenhCatId: bd.lenhCatId,
              thieu: lineNeed,
              daDatNccSL: Number(line.daDatNccSL) || 0,
            },
          ],
        ]);
        map.set(groupKey, {
          lenhSet,
          detailMap,
          item: {
            key: groupKey,
            nhom: line.nhom,
            sku: line.sku,
            tenVT: line.tenVT,
            mauSac: line.mauSac,
            dvt: line.dvt,
            donGia: line.donGia,
            tongCanAllLenh: line.canDung,
            tonKhoHienTai: line.tonKhoGoc ?? line.tonKho,
            tongThieuCanDat: roundQty(Math.max(0, line.canDung - (line.tonKhoGoc ?? line.tonKho)), 2),
            daDatNccSL: Number(line.daDatNccSL) || 0,
            soLenhAnhHuong: 1,
            dsLenhCatIds: [bd.lenhCatId],
            dsLenhCatChiTiet: Array.from(detailMap.values()),
            nccGoiY: line.nccGoiY,
          },
        });
      }
    }
  }

  return Array.from(map.values())
    .map((entry) => entry.item)
    .filter((item) => item.tongThieuCanDat > 0)
    .sort((a, b) => {
      const priority = { bo: 0, vai: 1, nvt: 2 };
      if (priority[a.nhom] !== priority[b.nhom]) return priority[a.nhom] - priority[b.nhom];
      return b.tongThieuCanDat - a.tongThieuCanDat;
    });
}

function parseIsoDayUtcMs(isoDate?: string | null): number | null {
  const match = String(isoDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Đánh giá rủi ro tiến độ Bo cổ so với hạn hoàn thành của lệnh cắt:
 * - Trễ hạn: hạn giao PO > hạn hoàn thành lệnh cắt
 * - Sát hạn: hạn giao PO chỉ trước hạn hoàn thành < 3 ngày (0..2 ngày)
 */
export function danhGiaRuiRoTienDoBo(params: {
  hanHoanThanh?: string | null;
  boItems: VatTuKhoLine[];
}): BoDeadlineRiskInfo {
  const hanMs = parseIsoDayUtcMs(params.hanHoanThanh);
  if (hanMs === null) {
    return { level: "on_track", daysDiff: null, label: "" };
  }

  let worstDiff: number | null = null;
  let worstPoCode = "";
  let worstPoDate = "";

  for (const item of params.boItems) {
    for (const po of item.dsPhieuDatOpen || []) {
      const poMs = parseIsoDayUtcMs(po.ngayGiao);
      if (poMs === null) continue;
      const diff = Math.round((hanMs - poMs) / 86_400_000);
      if (worstDiff === null || diff < worstDiff) {
        worstDiff = diff;
        worstPoCode = po.maPhieu;
        worstPoDate = po.ngayGiao;
      }
    }
  }

  if (worstDiff === null) {
    return { level: "on_track", daysDiff: null, label: "" };
  }

  if (worstDiff < 0) {
    return {
      level: "nguy_hiem",
      daysDiff: worstDiff,
      urgentMaPhieu: worstPoCode,
      label: `Cảnh báo chạm hạn may: ${worstPoCode} hẹn giao ${worstPoDate}, TRỄ ${Math.abs(worstDiff)} ngày so với hạn lệnh cắt (${params.hanHoanThanh})!`,
    };
  }

  if (worstDiff < 3) {
    return {
      level: "sat_han",
      daysDiff: worstDiff,
      urgentMaPhieu: worstPoCode,
      label: `Sát hạn may: ${worstPoCode} giao ${worstPoDate} (chỉ trước hạn hoàn thành ${worstDiff} ngày) — cần hối NCC dệt bo!`,
    };
  }

  return { level: "on_track", daysDiff: worstDiff, label: "", urgentMaPhieu: worstPoCode };
}

/**
 * Phân bổ "Tồn kho khả dụng sau giữ chỗ" theo thứ tự ưu tiên hạn hoàn thành gần nhất trước.
 * Không làm thay đổi kết quả của từng lệnh đơn lẻ khi gọi phanTichVatTuLenhCat trực tiếp.
 */
export function phanBoTonKhoKhaDungChoDanhSach<
  T extends { lc: Pick<LenhCat, "id" | "hanHoanThanh">; bd: PhanTichVatTuLenhCat }
>(entries: T[]): T[] {
  if (entries.length === 0) return entries;

  const indexed = entries.map((entry, idx) => ({ entry, idx }));
  const priorityOrder = [...indexed].sort((a, b) => {
    const ha = String(a.entry.lc.hanHoanThanh || "9999-12-31");
    const hb = String(b.entry.lc.hanHoanThanh || "9999-12-31");
    if (ha !== hb) return ha.localeCompare(hb);
    return a.entry.lc.id.localeCompare(b.entry.lc.id);
  });

  const pool = new Map<string, number>();
  const allocatedByIdx = new Map<number, PhanTichVatTuLenhCat>();

  const allocateLines = (lines: VatTuKhoLine[]): VatTuKhoLine[] =>
    lines.map((line) => {
      if (!line.matchedInKho) {
        return {
          ...line,
          tonKhoGoc: 0,
          daGiuChoLenhTruoc: 0,
          tonKhaDung: 0,
        };
      }
      const poolKey = `${line.nhom}::${(line.sku || normalizeMaterialText(line.tenVT)).toUpperCase()}`;
      if (!pool.has(poolKey)) {
        pool.set(poolKey, roundQty(Number(line.tonKho) || 0, 2));
      }
      const avail = pool.get(poolKey) ?? 0;
      const tonKhoGoc = roundQty(Number(line.tonKho) || 0, 2);
      const daGiuChoLenhTruoc = roundQty(Math.max(0, tonKhoGoc - avail), 2);
      const useFromKho = roundQty(Math.min(avail, line.canDung), 2);
      pool.set(poolKey, roundQty(Math.max(0, avail - useFromKho), 2));

      const newThieu = roundQty(Math.max(0, line.canDung - avail), 2);
      return {
        ...line,
        tonKhoGoc,
        daGiuChoLenhTruoc,
        tonKhaDung: avail,
        thieu: newThieu,
        tonSauKhiTru: roundQty(avail - line.canDung, 2),
        trangThai: computeLineStatus(line.canDung, avail, true, line.nhom === "vai"),
      };
    });

  for (const { entry, idx } of priorityOrder) {
    const vaiItems = allocateLines(entry.bd.vaiItems);
    const boItems = allocateLines(entry.bd.boItems);
    const nvtItems = allocateLines(entry.bd.nvtItems);

    allocatedByIdx.set(idx, {
      ...entry.bd,
      vaiItems,
      boItems,
      nvtItems,
      tongVaiThieuKg: roundQty(vaiItems.reduce((s, x) => s + x.thieu, 0), 2),
      tongBoThieu: roundQty(boItems.reduce((s, x) => s + x.thieu, 0), 2),
      tongNvtThieuItems: nvtItems.filter((x) => x.thieu > 0 || !x.matchedInKho).length,
      isDuVaiTheoKho: vaiItems.length > 0 && vaiItems.every((x) => x.matchedInKho && x.thieu <= 0),
      isDuBoTheoKho: boItems.length === 0 ? true : boItems.every((x) => x.matchedInKho && x.thieu <= 0),
      isDuNvtTheoKho: nvtItems.length === 0 ? true : nvtItems.every((x) => x.matchedInKho && x.thieu <= 0),
    });
  }

  return entries.map((entry, idx) => ({
    ...entry,
    bd: allocatedByIdx.get(idx) || entry.bd,
  }));
}
