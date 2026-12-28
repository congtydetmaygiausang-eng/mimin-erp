export interface HiddenSyncColorInput {
  ten?: string;
  tenMau?: string;
  mau?: string;
  maSKU?: string;
  sku?: string;
  img?: string;
  image?: string;
  imgQuan?: string;
  dinhMuc?: number;
  slDuKien?: number;
  slThucTe?: number;
  phanBoSize?: Array<{ size: string; sl: number }>;
  tyLeSizeChiTiet?: Record<string, Array<{ size: string; sl: number }>>;
}

export interface HiddenSyncOrderInput {
  id: string;
  maSP?: string;
  tenSP?: string;
  loaiSP?: string;
  thuongHieu?: string;
  khachHang?: string;
  trangThai?: string;
  daAn?: boolean;
  tongSL?: number;
  tongSLThucTe?: number;
  tiLeSize?: string;
  hinhAnh?: string;
  hanHoanThanh?: string;
  dsMau?: HiddenSyncColorInput[];
  phanCong?: Array<{
    id?: string;
    tenCongDoan?: string;
    chiTietMau?: Array<{
      mau?: string;
      mauIdx?: number;
      soLuongDat?: number;
      sizes?: Array<{ size: string; sl: number }>;
    }>;
  }>;
  bangCOGS?: {
    giaVon1SP?: number;
    giaVonBinhQuan?: number;
    tongGiaVon?: number;
  };
}

export interface ExistingProductRef {
  id?: string;
  maSP?: string;
  ma_sp?: string;
  tenSP?: string;
  ten_sp?: string;
}

export interface HiddenSyncVariantPlan {
  colorIndex: number;
  mauTen: string;
  maSKU: string;
  img: string;
  imgQuan?: string;
  dinhMuc: number;
  soLuong: number;
  chiTietSize: Array<{ size: string; sl: number }>;
  sizeLabel: string;
  tiLeSize: string;
  variantKey: string;
}

export interface HiddenSyncOrderPlan {
  orderId: string;
  maSP: string;
  tenSP: string;
  loaiSP: string;
  phanLoaiLabel: string;
  thuongHieu: "Man PJ" | "Polomimin";
  tongSL: number;
  giaVon1SP: number;
  tiLeSize: string;
  bangSize: { sizes: string[]; ratios: number[]; riSo: number };
  hinhAnhDaiDien: string;
  ngayNhap: string;
  variants: HiddenSyncVariantPlan[];
}

export interface HiddenSyncScanResult {
  eligible: HiddenSyncOrderPlan[];
  skippedExisting: Array<{ orderId: string; maSP: string; tenSP: string; reason: string }>;
  skippedNotEnoughImages: Array<{ orderId: string; maSP: string; distinctImageCount: number }>;
}

const cleanAlnum = (val?: string): string =>
  String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();

export const cleanVariantKeyForKho = (str: string): string =>
  String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toUpperCase() || "DEFAULT";

export function isValidShirtColorImageUrl(url?: string): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes("/phieu-cat/")) return false;
  return true;
}

export function countDistinctValidColorImages(dsMau?: HiddenSyncColorInput[]): number {
  const unique = new Set<string>();
  for (const m of dsMau || []) {
    const img = m?.img || m?.image;
    if (isValidShirtColorImageUrl(img)) {
      unique.add(String(img).trim());
    }
  }
  return unique.size;
}

export function extractAliasCodesFromOrder(lc: Pick<HiddenSyncOrderInput, "maSP" | "tenSP" | "dsMau">): string[] {
  const aliases = new Set<string>();
  const maSP = String(lc.maSP || "").trim();
  if (maSP) aliases.add(maSP.toUpperCase());

  const tenSP = String(lc.tenSP || "");
  for (const m of tenSP.matchAll(/\(([A-Za-z0-9-]+)\)/g)) {
    const code = m[1].trim().toUpperCase();
    if (code.length >= 3) aliases.add(code);
  }

  for (const c of lc.dsMau || []) {
    const sku = String(c?.maSKU || c?.sku || "").trim().toUpperCase();
    if (!sku) continue;
    const match = sku.match(/^([A-Z]+-\d+(?:-[A-Z0-9]+)?)-[^-]+$/);
    if (match?.[1] && match[1].length >= 4) {
      aliases.add(match[1]);
    }
  }

  return Array.from(aliases);
}

export function findExistingMatchReason(
  lc: HiddenSyncOrderInput,
  existingKhoRows: ExistingProductRef[],
  existingDanhMucRows: ExistingProductRef[]
): string | null {
  const aliases = extractAliasCodesFromOrder(lc);
  const aliasAlnums = new Set(aliases.map(cleanAlnum).filter((s) => s.length >= 3));

  const matchesList = (rows: ExistingProductRef[], sourceLabel: string): string | null => {
    for (const row of rows) {
      const candidateRaw = String(row.maSP || row.ma_sp || row.id || "").trim().toUpperCase();
      const candidateClean = cleanAlnum(candidateRaw);
      if (!candidateRaw) continue;
      if (aliases.includes(candidateRaw) || (candidateClean.length >= 3 && aliasAlnums.has(candidateClean))) {
        return `Đã có trong ${sourceLabel} (${candidateRaw})`;
      }
    }
    return null;
  };

  return (
    matchesList(existingKhoRows, "Kho thành phẩm") ||
    matchesList(existingDanhMucRows, "Danh mục sản phẩm")
  );
}

export function resolveOrderColorNames(lc: HiddenSyncOrderInput): string[] {
  const dsMau = lc.dsMau || [];
  const plusParts = String(lc.maSP || "")
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);

  const rawNames = dsMau.map((m, idx) => {
    const direct = String(m?.ten || m?.tenMau || m?.mau || "").trim();
    if (direct) return direct;
    const fromSku = String(m?.maSKU || m?.sku || "").trim();
    if (fromSku) return fromSku;
    return plusParts[idx] || `Màu ${idx + 1}`;
  });

  // Nếu tên màu bị trùng (VD: LC-2026-0393 có 4 dòng cùng tên "TRẮNG IN" và maSP="HKAS5 + HKAS6 + KLAS14 + KLAS17")
  const freq = new Map<string, number>();
  for (const name of rawNames) {
    const k = name.toUpperCase();
    freq.set(k, (freq.get(k) || 0) + 1);
  }

  const used = new Set<string>();
  return rawNames.map((name, idx) => {
    const isDup = (freq.get(name.toUpperCase()) || 0) > 1;
    let candidate = name;
    if (isDup && plusParts.length === dsMau.length && plusParts[idx]) {
      candidate = plusParts[idx];
    }
    let finalName = candidate;
    let suffix = 2;
    while (used.has(finalName.toUpperCase())) {
      finalName = `${candidate} #${suffix++}`;
    }
    used.add(finalName.toUpperCase());
    return finalName;
  });
}

function sumSizes(sizes?: Array<{ size: string; sl: number }>): number {
  if (!Array.isArray(sizes)) return 0;
  return sizes.reduce((sum, item) => sum + Math.max(0, Number(item?.sl) || 0), 0);
}

export function resolveOrderColorQuantityAndSizes(
  lc: HiddenSyncOrderInput,
  color: HiddenSyncColorInput,
  colorIndex: number,
  resolvedColorName: string
): { soLuong: number; chiTietSize: Array<{ size: string; sl: number }> } {
  const dsMau = lc.dsMau || [];
  const dongGoiPCs = (lc.phanCong || []).filter((pc) => {
    const idLower = String(pc?.id || "").toLowerCase();
    const tenLower = String(pc?.tenCongDoan || "").toLowerCase();
    return idLower === "donggoi" || idLower === "dong_goi" || tenLower.includes("đóng gói");
  });
  const chiTietMauAll = dongGoiPCs.flatMap((pc) => pc.chiTietMau || []);
  const matchedCT =
    chiTietMauAll.find((c) => typeof c.mauIdx === "number" && c.mauIdx === colorIndex) ||
    chiTietMauAll.find(
      (c) =>
        String(c.mau || "").trim().toUpperCase() ===
        String(color.ten || resolvedColorName || "").trim().toUpperCase()
    );

  const dgSizes =
    color.tyLeSizeChiTiet?.dong_goi ||
    color.tyLeSizeChiTiet?.dongGoi ||
    matchedCT?.sizes;
  const catSizes = color.tyLeSizeChiTiet?.cat;
  const phanBo = color.phanBoSize;

  let chiTietSize: Array<{ size: string; sl: number }> = [];
  if (sumSizes(dgSizes) > 0) {
    chiTietSize = (dgSizes || []).map((s) => ({ size: s.size, sl: Math.max(0, Number(s.sl) || 0) }));
  } else if (sumSizes(catSizes) > 0) {
    chiTietSize = (catSizes || []).map((s) => ({ size: s.size, sl: Math.max(0, Number(s.sl) || 0) }));
  } else if (sumSizes(phanBo) > 0) {
    chiTietSize = (phanBo || []).map((s) => ({ size: s.size, sl: Math.max(0, Number(s.sl) || 0) }));
  }

  const ctDat = Number(matchedCT?.soLuongDat) || 0;
  const slTT = Number(color.slThucTe) || 0;
  const slDK = Number(color.slDuKien) || 0;
  const sizeSum = sumSizes(chiTietSize);

  const soLuong =
    ctDat > 0
      ? ctDat
      : slTT > 0
      ? slTT
      : sizeSum > 0
      ? sizeSum
      : slDK > 0
      ? slDK
      : Math.max(0, Math.round((Number(lc.tongSL) || 0) / Math.max(1, dsMau.length)));

  return { soLuong, chiTietSize };
}

export function mapLoaiSPToPhanLoaiLabel(loaiSP?: string): string {
  switch (loaiSP) {
    case "BoTru":
      return "Bộ Trụ";
    case "AoTru":
      return "Áo Trụ";
    case "AoCoTron":
      return "Áo Cổ Tròn";
    case "BoCoTron":
      return "Bộ Cổ Tròn";
    case "AoPolo":
      return "Áo Polo";
    case "PhuKien":
      return "Phụ Kiện";
    default:
      return loaiSP || "Bộ Trụ";
  }
}

export function detectOrderBrand(lc: HiddenSyncOrderInput): "Man PJ" | "Polomimin" {
  const th = String(lc.thuongHieu || "").toUpperCase();
  const ma = String(lc.maSP || "").toUpperCase();
  const ten = String(lc.tenSP || "").toUpperCase();
  const skus = (lc.dsMau || []).map((m) => String(m?.maSKU || "").toUpperCase()).join(" ");
  if (
    th.includes("MANPJ") ||
    th.includes("MAN PJ") ||
    ma.includes("BPJ") ||
    ma.includes("TPJ") ||
    ma.startsWith("PJ-") ||
    ten.includes("MANPJ") ||
    skus.includes("BPJ-") ||
    skus.includes("TPJ-") ||
    skus.includes("PJ-")
  ) {
    return "Man PJ";
  }
  return "Polomimin";
}

export function buildHiddenOrderSyncPlan(
  lc: HiddenSyncOrderInput,
  ngayNhapFallback?: string
): HiddenSyncOrderPlan {
  const maSP = String(lc.maSP || lc.id).trim();
  const dsMau = lc.dsMau || [];
  const colorNames = resolveOrderColorNames(lc);
  const ngayNhap = ngayNhapFallback || lc.hanHoanThanh || new Date().toISOString().slice(0, 10);
  const giaVon1SP = Math.round(
    Number(lc.bangCOGS?.giaVon1SP || lc.bangCOGS?.giaVonBinhQuan || 0)
  );

  const variants: HiddenSyncVariantPlan[] = [];
  const usedKeys = new Set<string>();

  for (let i = 0; i < dsMau.length; i++) {
    const color = dsMau[i];
    const mauTen = colorNames[i];
    const { soLuong, chiTietSize } = resolveOrderColorQuantityAndSizes(lc, color, i, mauTen);
    const baseKey = cleanVariantKeyForKho(mauTen);
    let variantKey = baseKey;
    let dupCounter = 2;
    while (usedKeys.has(variantKey)) {
      variantKey = `${baseKey}-${dupCounter++}`;
    }
    usedKeys.add(variantKey);

    const img = isValidShirtColorImageUrl(color?.img || color?.image)
      ? String(color.img || color.image).trim()
      : "";

    const rawSku = String(color?.maSKU || color?.sku || "").trim();
    const maSKU =
      rawSku && rawSku.toUpperCase() !== "TRẮNG IN"
        ? rawSku
        : `${maSP}-${variantKey}`;

    const nonZeroSizes = chiTietSize.filter((s) => s.sl > 0);
    const sizeLabel =
      nonZeroSizes.map((s) => s.size).join(", ") ||
      chiTietSize.map((s) => s.size).filter(Boolean).join(", ") ||
      "Chưa có size";
    const tiLeStr = nonZeroSizes.map((s) => `${s.size}:${s.sl}`).join(", ");

    variants.push({
      colorIndex: i,
      mauTen,
      maSKU,
      img,
      imgQuan: color?.imgQuan || undefined,
      dinhMuc: Number(color?.dinhMuc) > 0 ? Number(color.dinhMuc) : 0.25,
      soLuong,
      chiTietSize,
      sizeLabel,
      tiLeSize: tiLeStr,
      variantKey,
    });
  }

  const firstSizes = variants.find((v) => v.chiTietSize.length > 0)?.chiTietSize.map((s) => s.size) || [
    "L",
    "XL",
    "2XL",
    "3XL",
  ];
  const rawTiLe = String(lc.tiLeSize || "").trim();
  const parsedRatios = rawTiLe
    .split(/[:,-]+/)
    .map((n) => parseInt(n.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const ratios =
    parsedRatios.length === firstSizes.length ? parsedRatios : firstSizes.map(() => 1);
  const riSo = ratios.reduce((s, n) => s + n, 0) || firstSizes.length || 1;
  const normalizedTiLe = /^\d+([:,-]\d+)+$/.test(rawTiLe) ? rawTiLe : ratios.join(":");

  const hinhAnhDaiDien =
    variants.find((v) => v.img)?.img ||
    (isValidShirtColorImageUrl(lc.hinhAnh) ? String(lc.hinhAnh).trim() : "") ||
    "";

  return {
    orderId: lc.id,
    maSP,
    tenSP: String(lc.tenSP || maSP).trim(),
    loaiSP: lc.loaiSP || "BoTru",
    phanLoaiLabel: mapLoaiSPToPhanLoaiLabel(lc.loaiSP),
    thuongHieu: detectOrderBrand(lc),
    tongSL: variants.reduce((s, v) => s + v.soLuong, 0),
    giaVon1SP,
    tiLeSize: normalizedTiLe,
    bangSize: { sizes: firstSizes, ratios, riSo },
    hinhAnhDaiDien,
    ngayNhap,
    variants,
  };
}

export function scanHiddenOrdersForProductSync(params: {
  orders: HiddenSyncOrderInput[];
  existingKhoRows: ExistingProductRef[];
  existingDanhMucRows: ExistingProductRef[];
  minDistinctColorImages?: number;
  ngayNhapFallback?: string;
}): HiddenSyncScanResult {
  const minImgs = params.minDistinctColorImages ?? 4;
  const eligible: HiddenSyncOrderPlan[] = [];
  const skippedExisting: HiddenSyncScanResult["skippedExisting"] = [];
  const skippedNotEnoughImages: HiddenSyncScanResult["skippedNotEnoughImages"] = [];
  const plannedMaSPs = new Set<string>();

  for (const lc of params.orders) {
    if (!lc.daAn) continue;
    const maSP = String(lc.maSP || lc.id).trim();
    const maClean = cleanAlnum(maSP);

    const distinctImgCount = countDistinctValidColorImages(lc.dsMau);
    if (distinctImgCount < minImgs) {
      skippedNotEnoughImages.push({
        orderId: lc.id,
        maSP,
        distinctImageCount: distinctImgCount,
      });
      continue;
    }

    const existingReason = findExistingMatchReason(
      lc,
      params.existingKhoRows,
      params.existingDanhMucRows
    );
    if (existingReason) {
      skippedExisting.push({
        orderId: lc.id,
        maSP,
        tenSP: String(lc.tenSP || maSP),
        reason: existingReason,
      });
      continue;
    }

    if (plannedMaSPs.has(maClean)) {
      skippedExisting.push({
        orderId: lc.id,
        maSP,
        tenSP: String(lc.tenSP || maSP),
        reason: `Trùng mã ${maSP} với một lệnh ẩn khác trong danh sách`,
      });
      continue;
    }

    plannedMaSPs.add(maClean);
    eligible.push(buildHiddenOrderSyncPlan(lc, params.ngayNhapFallback));
  }

  return { eligible, skippedExisting, skippedNotEnoughImages };
}

export function buildKhoThanhPhamDbRowsFromPlan(plan: HiddenSyncOrderPlan) {
  const dateCompact = plan.ngayNhap.replaceAll("-", "");
  return plan.variants.map((v) => {
    const id = `TP-${plan.maSP}-${v.variantKey}`;
    const lsxSuffix = id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6).padStart(6, "0");
    return {
      id,
      ma_sp: plan.maSP,
      ten_sp: plan.tenSP,
      phan_loai: plan.loaiSP,
      mau: v.mauTen,
      size: v.sizeLabel,
      lsx: `LTK-${dateCompact}-${lsxSuffix}`,
      ngay_nhap: plan.ngayNhap,
      so_luong: v.soLuong,
      don_gia: plan.giaVon1SP,
      gia_tri: v.soLuong * plan.giaVon1SP,
      gia_von: plan.giaVon1SP,
      vi_tri: "Khu A1",
      trang_thai: v.soLuong > 0 ? "con" : "het",
      ti_le_size: v.tiLeSize || null,
      ghi_chu: `Đồng bộ từ lệnh cắt ẩn ${plan.orderId}`,
      kenh_ban: ["ban-le"],
      hinh_anh: v.img ? [v.img] : null,
      img_quan: v.imgQuan ?? null,
      chi_tiet_size: v.chiTietSize,
    };
  });
}

export function buildSanPhamDbPayloadFromPlan(plan: HiddenSyncOrderPlan) {
  return {
    ma_sp: plan.maSP,
    ma_dm: `DM-${plan.loaiSP}`,
    ten_sp: plan.tenSP,
    loai_sp: plan.loaiSP,
    gia_ban_du_kien: 0,
    gia_von_du_kien: plan.giaVon1SP,
    ti_le_size: plan.tiLeSize,
    bang_size: plan.bangSize,
    ds_mau: plan.variants.map((v) => ({
      img: v.img,
      ten: v.mauTen,
      maSKU: v.maSKU,
      video: "",
      dinhMuc: v.dinhMuc,
      soLuongKho: v.soLuong,
      hinhAnhChiTiet: [],
    })),
    trang_thai: plan.tongSL > 0 ? "con-hang" : "het-hang",
    da_ban: 0,
    ncc: plan.thuongHieu,
    chat_lieu: "Cotton CVC",
    luot_xem: 0,
    rating: 0,
    hinh_anh: plan.hinhAnhDaiDien,
    dinh_muc: 0,
  };
}
