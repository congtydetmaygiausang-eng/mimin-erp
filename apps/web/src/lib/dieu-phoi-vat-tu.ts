import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";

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
  nccGoiY: NhaCungCapSummary[];
};

const OPEN_PO_STATUSES = new Set(["Nháp", "Đã gửi NCC", "NCC xác nhận", "Đang dệt"]);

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

function isBoAccessory(maPL: string, tenPL: string, matchedKho?: KhoVatTuInput): boolean {
  const skuUpper = maPL.trim().toUpperCase();
  if (skuUpper.startsWith("BO-")) return true;
  if (matchedKho && normalizeMaterialText(matchedKho.loai) === "bo co") return true;
  const normName = normalizeMaterialText(tenPL);
  if (/^bo\b/.test(normName) && !normName.startsWith("boc ")) return true;
  if (normName.includes("bo co") || normName.includes("bo tay") || normName.includes("bo vien")) return true;
  return false;
}

function inferBrand(lenhCat: LenhCat): "manpj" | "polomimin" {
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
  if (cleanSku && khoVaiBySku.has(cleanSku)) {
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

function findKhoPhuLieuMatch(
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
    const exactByName = khoList.find((item) => normalizeMaterialText(item.tenVT) === normName);
    if (exactByName) {
      const alternate = findAlternateBoWithStock(exactByName, khoList);
      return { matched: exactByName, resolvedSku: exactByName.maVT, alternate };
    }
    const partialByName = khoList.find((item) => {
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

function matchBoByColor(colorName: string, khoList: KhoVatTuInput[]): KhoVatTuInput | undefined {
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

function extractPoLenhCatId(order: Pick<PhieuDatNccPhuLieu, "lenhCatId" | "ghiChu">): string {
  const direct = String(order.lenhCatId || "").trim().toUpperCase();
  if (direct) return direct;
  const note = String(order.ghiChu || "");
  const m = note.match(/\b(LC-\d{4}-\d{3,6})\b/i);
  return m ? m[1].toUpperCase() : "";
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
    const poLcId = extractPoLenhCatId(order);
    if (normTargetLc && poLcId && poLcId !== normTargetLc) continue;
    let matchedQty = 0;

    if (Array.isArray(order.items) && order.items.length > 0) {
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

function resolveBoColorForMau(mau: MauVai): string {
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

  const appendMauAoToEntry = (
    target: { dsMau: Set<string>; mauAoMap: Map<string, MauAoBoChiTiet> },
    mau: MauVai,
    qtyOverride?: number,
    boPhan: "ao" | "quan" | "chung" = "ao"
  ) => {
    if (!mau) return;
    const label = boPhan === "quan" ? `${mau.ten} (Quần)` : mau.ten;
    if (label) target.dsMau.add(label);
    const chosenImg = boPhan === "quan" ? (mau.imgQuan || mau.img || "") : (mau.img || mau.imgQuan || "");
    const mapKey = `${mau.maSKU || mau.ten || "mau"}::${boPhan}::${chosenImg}`;
    if (!target.mauAoMap.has(mapKey)) {
      target.mauAoMap.set(mapKey, {
        tenMau: label,
        img: chosenImg,
        imgQuan: mau.imgQuan || "",
        mauPhoi: Array.isArray(mau.mauPhoi) ? mau.mauPhoi.filter(Boolean) : undefined,
        boCoTheoMau: mau.boCoTheoMau,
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
    const kgAo = roundQty(qty * dinhMucAo * haoHutMultiplier, 2);
    if (maVaiAo || kgAo > 0) {
      const matched = findKhoVaiMatch(maVaiAo, mau.ten, khoVaiBySku, khoVaiList);
      const skuKey = (matched?.maVT || maVaiAo || `CHUA_MA_${normalizeMaterialText(mau.ten)}`).toUpperCase();
      const existing = vaiMap.get(skuKey);
      const detail = `${mau.ten}: ${kgAo}kg (${qty} SP × ${dinhMucAo})`;
      if (existing) {
        existing.canDung = roundQty(existing.canDung + kgAo, 2);
        appendMauAoToEntry(existing, mau, qty, "ao");
        existing.phanBoDetail.push(detail);
      } else {
        const nextEntry = {
          sku: matched?.maVT || maVaiAo || "",
          tenVT: matched?.tenVT || (maVaiAo ? `Vải ${maVaiAo}` : `Vải màu ${mau.ten}`),
          mauSac: matched?.mauSac || mau.ten || "",
          dvt: matched?.dvt || "kg",
          donGia: Number(matched?.donGia ?? mau.donGiaVai) || 0,
          canDung: kgAo,
          matched,
          nguon: "bang_mau_ao" as const,
          dsMau: new Set<string>(),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
          phanBoDetail: [detail],
        };
        appendMauAoToEntry(nextEntry, mau, qty, "ao");
        vaiMap.set(skuKey, nextEntry);
      }
    }

    // 1b. Vải quần (nếu là Bộ hoặc có maVaiQuan)
    const maVaiQuan = (mau.maVaiQuan || "").trim();
    const dinhMucQuan = Number(mau.dinhMucQuan) || 0;
    if ((isBoProduct || maVaiQuan) && maVaiQuan && dinhMucQuan > 0) {
      const kgQuan = roundQty(qty * dinhMucQuan * haoHutMultiplier, 2);
      const matchedQ = findKhoVaiMatch(maVaiQuan, mau.tenVaiQuan || mau.ten, khoVaiBySku, khoVaiList);
      const skuKeyQ = (matchedQ?.maVT || maVaiQuan).toUpperCase();
      const existingQ = vaiMap.get(skuKeyQ);
      const detailQ = `Quần (${mau.ten}): ${kgQuan}kg (${qty} × ${dinhMucQuan})`;
      if (existingQ) {
        existingQ.canDung = roundQty(existingQ.canDung + kgQuan, 2);
        appendMauAoToEntry(existingQ, mau, qty, "quan");
        existingQ.phanBoDetail.push(detailQ);
      } else {
        const nextEntryQ = {
          sku: matchedQ?.maVT || maVaiQuan,
          tenVT: matchedQ?.tenVT || mau.tenVaiQuan || `Vải quần ${maVaiQuan}`,
          mauSac: matchedQ?.mauSac || mau.ten || "",
          dvt: matchedQ?.dvt || "kg",
          donGia: Number(matchedQ?.donGia ?? mau.donGiaVaiQuan) || 0,
          canDung: kgQuan,
          matched: matchedQ,
          nguon: "bang_mau_quan" as const,
          dsMau: new Set<string>(),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
          phanBoDetail: [detailQ],
        };
        appendMauAoToEntry(nextEntryQ, mau, qty, "quan");
        vaiMap.set(skuKeyQ, nextEntryQ);
      }
    }
  }

  const vaiItems: VatTuKhoLine[] = Array.from(vaiMap.entries()).map(([skuKey, entry]) => {
    const tonKho = roundQty(Number(entry.matched?.tonKho) || 0, 2);
    const thieu = roundQty(Math.max(0, entry.canDung - tonKho), 2);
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
      canDung: entry.canDung,
      tonKho,
      thieu,
      tonSauKhiTru: roundQty(tonKho - entry.canDung, 2),
      trangThai: computeLineStatus(entry.canDung, tonKho, matchedInKho, true),
      matchedInKho,
      nguonTrichXuat: entry.nguon,
      dsMauLienQuan: Array.from(entry.dsMau),
      hinhAnhVatTu: entry.matched?.hinhAnh,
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

  for (const pl of lenhCat.dsPhuLieu || []) {
    const qty = Number(pl.soLuong) || 0;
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
      const key = (resolvedSku || normalizeMaterialText(pl.tenPL)).toUpperCase();
      const tenVT = matched?.tenVT || pl.tenPL || resolvedSku;
      const mauSac = matched?.mauSac || extractColorFromBoName(tenVT) || mauTag;
      const matchedMaus: MauVai[] = mauObj
        ? [mauObj]
        : dsMauList.filter((m) => {
            const normBoColor = normalizeMaterialText(mauSac);
            if (!normBoColor) return false;
            const boTargetColor = normalizeMaterialText(resolveBoColorForMau(m));
            const mainColor = normalizeMaterialText(m.ten);
            const phoiMatch = (m.mauPhoi || []).some((p) => {
              const np = normalizeMaterialText(p);
              return np && (np === normBoColor || normBoColor.includes(np) || np.includes(normBoColor));
            });
            return (
              (boTargetColor && (boTargetColor === normBoColor || boTargetColor.includes(normBoColor) || normBoColor.includes(boTargetColor))) ||
              (mainColor && (mainColor === normBoColor || mainColor.includes(normBoColor) || normBoColor.includes(mainColor))) ||
              phoiMatch
            );
          });

      const existing = boAggMap.get(key);
      if (existing) {
        existing.canDung = roundQty(existing.canDung + qty, 2);
        for (const m of matchedMaus) appendMauAoToEntry(existing, m, mauObj ? qty : undefined);
        if (mauTag) existing.dsMau.add(mauTag);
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
          dsMau: new Set(mauTag ? [mauTag] : []),
          mauAoMap: new Map<string, MauAoBoChiTiet>(),
        };
        for (const m of matchedMaus) appendMauAoToEntry(nextEntry, m, mauObj ? qty : undefined);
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

  // Nếu lệnh cắt Áo trụ / Bộ trụ chưa nhập mã BO-* trong dsPhuLieu, tự bóc tách Bo theo từng màu trong dsMau
  if (!hasExplicitBoInBom && coBoCo && dsMauList.length > 0) {
    for (const mau of dsMauList) {
      const qty = resolveColorQty(mau);
      if (qty <= 0) continue;
      const colorName = resolveBoColorForMau(mau);
      const matchedBo = matchBoByColor(colorName, khoPhuLieuList);
      const alternateBo = matchedBo ? findAlternateBoWithStock(matchedBo, khoPhuLieuList) : undefined;
      const boKey = (matchedBo?.maVT || `BO_MAU_${normalizeMaterialText(colorName)}`).toUpperCase();
      const existing = boAggMap.get(boKey);
      if (existing) {
        existing.canDung = roundQty(existing.canDung + qty, 2);
        appendMauAoToEntry(existing, mau);
      } else {
        const nextEntry = {
          sku: matchedBo?.maVT || "",
          tenVT: matchedBo?.tenVT || `Bo cổ - ${colorName}`,
          mauSac: matchedBo?.mauSac || colorName,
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
    }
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
      hinhAnhVatTu: entry.matched?.hinhAnh,
      mauAoChiTiet: Array.from(entry.mauAoMap.values()),
      daDatNccSL: poInfo.daDatNccSL,
      dsPhieuDatOpen: poInfo.dsPhieuDatOpen,
      nccGoiY: findMatchingNcc("nvt", entry.sku, entry.tenVT, entry.matched?.loai, entry.matched?.maNCC, nhaCungCapList),
    };
  });

  const tongVaiCanKg = roundQty(vaiItems.reduce((s, x) => s + x.canDung, 0), 2);
  const tongVaiThieuKg = roundQty(vaiItems.reduce((s, x) => s + x.thieu, 0), 2);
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
    }
  >();

  for (const bd of breakdowns) {
    const allLines = [...bd.vaiItems, ...bd.boItems, ...bd.nvtItems];
    for (const line of allLines) {
      const groupKey = `${line.nhom}::${(line.sku || normalizeMaterialText(line.tenVT)).toUpperCase()}`;
      const existing = map.get(groupKey);
      if (existing) {
        existing.item.tongCanAllLenh = roundQty(existing.item.tongCanAllLenh + line.canDung, 2);
        existing.lenhSet.add(bd.lenhCatId);
        existing.item.soLenhAnhHuong = existing.lenhSet.size;
        existing.item.dsLenhCatIds = Array.from(existing.lenhSet);
        existing.item.tongThieuCanDat = roundQty(
          Math.max(0, existing.item.tongCanAllLenh - existing.item.tonKhoHienTai),
          2
        );
      } else {
        const lenhSet = new Set([bd.lenhCatId]);
        map.set(groupKey, {
          lenhSet,
          item: {
            key: groupKey,
            nhom: line.nhom,
            sku: line.sku,
            tenVT: line.tenVT,
            mauSac: line.mauSac,
            dvt: line.dvt,
            donGia: line.donGia,
            tongCanAllLenh: line.canDung,
            tonKhoHienTai: line.tonKho,
            tongThieuCanDat: roundQty(Math.max(0, line.canDung - line.tonKho), 2),
            daDatNccSL: line.daDatNccSL,
            soLenhAnhHuong: 1,
            dsLenhCatIds: [bd.lenhCatId],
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
