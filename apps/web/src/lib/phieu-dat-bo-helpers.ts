import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import {
  extractPoLenhCatIds,
  phanTichVatTuLenhCat,
  type KhoVatTuInput,
  type MauAoBoChiTiet,
  type NhaCungCapSummary,
  type VatTuKhoLine,
} from "./dieu-phoi-vat-tu";
import { formatBoCoSocOrderLabel, matchStripedBoInKho } from "./bo-soc-builder";

export type LenhCatBoBreakdownItem = NonNullable<PhieuDatNccPhuLieu["lenhCatBreakdowns"]>[number];

export interface LenhCatBoOrderTarget {
  title: string;
  lenhCatId?: string;
  lenhCatIds: string[];
  lenhCatBreakdowns: LenhCatBoBreakdownItem[];
  lines: VatTuKhoLine[];
  skippedOrderIds: string[];
}

export interface ConsolidatedContributor {
  orderId: string;
  maPhieu: string;
  lenhCatIds: string[];
  soLuong: number;
}

export interface ConsolidatedOrderLinePreview {
  key: string;
  maVatTu: string;
  tenVatTu: string;
  mauSac: string;
  quyCach: string;
  donVi: string;
  soLuong: number;
  donGiaMua: number;
  hinhAnh?: string;
  contributors: ConsolidatedContributor[];
}

export interface ConsolidatedPhieuDatResult {
  mergedOrder: PhieuDatNccPhuLieu;
  accumulatedLines: ConsolidatedOrderLinePreview[];
  sourceOrderIds: string[];
  sourceOrderCodes: string[];
  distinctSuppliers: string[];
  hasMultipleSuppliers: boolean;
  totalQuantity: number;
}

function roundQty2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function normalizeKeyText(val?: string | null): string {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function buildFallbackBoColorName(mau: MauVai): string {
  if (mau.boCoTheoMau === "phoiAo" && mau.mauPhoi?.[0]) return mau.mauPhoi[0].trim();
  if (mau.boCoTheoMau === "phoiQuan" && mau.mauPhoiQuan?.[0]) return mau.mauPhoiQuan[0].trim();
  return String(mau.ten || mau.maSKU || "Đặt Bo").trim();
}

function findMatchingBoInKho(colorName: string, khoPhuLieuList: KhoVatTuInput[]): KhoVatTuInput | undefined {
  const normColor = normalizeKeyText(colorName);
  if (!normColor) return undefined;
  const boItems = khoPhuLieuList.filter((k) => {
    const sku = (k.maVT || "").toUpperCase();
    return sku.startsWith("BO-") || normalizeKeyText(k.loai).includes("bo");
  });
  return (
    boItems.find((k) => {
      const kColor = normalizeKeyText(k.mauSac || k.tenVT);
      return kColor && (kColor === normColor || kColor.includes(normColor) || normColor.includes(kColor));
    }) || undefined
  );
}

function deriveFallbackBoLinesForOrder(
  lc: LenhCat,
  khoPhuLieuList: KhoVatTuInput[],
  nhaCungCapList: NhaCungCapSummary[]
): VatTuKhoLine[] {
  const loai = lc.loaiSP;
  if (loai === "Quan" || loai === "PhuKien") return [];
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  if (dsMau.length === 0) return [];

  const totalFallback = Number(lc.tongSLThucTe || lc.tongSL || 0);
  const evenShare = dsMau.length > 0 && totalFallback > 0 ? roundQty2(totalFallback / dsMau.length) : 0;

  const boNccs: NhaCungCapSummary[] = nhaCungCapList
    .filter((n) => {
      const hay = normalizeKeyText(`${n.loai || ""} ${n.chuyen_mon || ""} ${n.ten_ncc || ""}`);
      return hay.includes("bo") || hay.includes("det") || hay.includes("phu lieu");
    })
    .slice(0, 5);

  const grouped = new Map<string, VatTuKhoLine>();
  const boVariants = khoPhuLieuList.filter((k) => {
    const sku = (k.maVT || "").toUpperCase();
    return sku.startsWith("BO-") || normalizeKeyText(k.loai).includes("bo");
  });

  for (const mau of dsMau) {
    const rawQty = Number(mau.slThucTe || 0) > 0 ? Number(mau.slThucTe) : Number(mau.slDuKien || 0);
    const qty = rawQty > 0 ? rawQty : evenShare;
    if (qty <= 0) continue;

    const isStriped = mau.boCoTheoMau === "boSoc" || (!mau.boCoTheoMau && Boolean(mau.boCoSoc?.coSoc));
    const matchedStriped =
      isStriped && mau.boCoSoc?.coSoc ? matchStripedBoInKho(boVariants, mau.boCoSoc) || undefined : undefined;
    const colorName = buildFallbackBoColorName(mau);
    const matchedBo = isStriped ? matchedStriped : findMatchingBoInKho(colorName, khoPhuLieuList);

    const sku = matchedBo?.maVT || "";
    const stripedLabel = isStriped && mau.boCoSoc?.coSoc ? formatBoCoSocOrderLabel(mau.boCoSoc) : "";
    const tenVT = matchedBo?.tenVT || stripedLabel || `Bo cổ - ${colorName}`;
    const mauSac =
      matchedBo?.mauSac ||
      (isStriped && mau.boCoSoc?.coSoc
        ? `Nền ${mau.boCoSoc.mauNen} · Sọc ${mau.boCoSoc.mauSoc}`
        : colorName);
    const tonKho = roundQty2(Number(matchedBo?.tonKho) || 0);
    const key = `bo::${(sku || normalizeKeyText(tenVT)).toUpperCase()}`;

    const mauChiTiet: MauAoBoChiTiet = {
      tenMau: mau.ten || colorName,
      img: mau.img || mau.imgQuan || "",
      imgQuan: mau.imgQuan || "",
      mauPhoi: mau.mauPhoi,
      boCoTheoMau: mau.boCoTheoMau,
      boCoSoc: mau.boCoSoc,
      sl: qty,
      boPhan: "ao",
    };

    const existing = grouped.get(key);
    if (existing) {
      existing.canDung = roundQty2(existing.canDung + qty);
      existing.thieu = roundQty2(Math.max(0, existing.canDung - existing.tonKho));
      existing.tonSauKhiTru = roundQty2(existing.tonKho - existing.canDung);
      if (mau.ten && !existing.dsMauLienQuan.includes(mau.ten)) {
        existing.dsMauLienQuan.push(mau.ten);
      }
      existing.mauAoChiTiet = [...(existing.mauAoChiTiet || []), mauChiTiet];
    } else {
      const nccGoiY = matchedBo?.maNCC
        ? nhaCungCapList.filter((n) => n.ma_ncc === matchedBo.maNCC)
        : boNccs;
      grouped.set(key, {
        key,
        nhom: "bo",
        sku,
        tenVT,
        mauSac,
        dvt: matchedBo?.dvt || "bộ",
        donGia: Number(matchedBo?.donGia) || 6000,
        canDung: qty,
        tonKho,
        thieu: roundQty2(Math.max(0, qty - tonKho)),
        tonSauKhiTru: roundQty2(tonKho - qty),
        trangThai: matchedBo ? (qty > tonKho ? "thieu" : "du") : "chua_co_ma",
        matchedInKho: Boolean(matchedBo),
        nguonTrichXuat: "du_tinh_mau",
        dsMauLienQuan: mau.ten ? [mau.ten] : [],
        hinhAnhVatTu: matchedBo?.hinhAnh || mau.img || "",
        mauAoChiTiet: [mauChiTiet],
        nccGoiY,
        daDatNccSL: 0,
        dsPhieuDatOpen: [],
      });
    }
  }

  return Array.from(grouped.values());
}

/**
 * Bóc tách & cộng gộp toàn bộ nhu cầu Bo cổ từ 1 hoặc nhiều Lệnh Cắt được chọn tại tab `/lenh-cat/`
 * để mở modal Đặt Bo NCC và chuyển sang tab `/phieu-dat-ncc-phu-lieu/`.
 */
export function buildBoOrderTargetFromLenhCats(params: {
  selectedOrders: LenhCat[];
  khoVaiList: KhoVai[];
  khoPhuLieuList: KhoVatTuInput[];
  nhaCungCapList: NhaCungCapSummary[];
  openPhieuDatList: PhieuDatNccPhuLieu[];
}): LenhCatBoOrderTarget {
  const { selectedOrders, khoVaiList, khoPhuLieuList, nhaCungCapList, openPhieuDatList } = params;

  const lineAggMap = new Map<string, VatTuKhoLine>();
  const lenhCatBreakdowns: LenhCatBoBreakdownItem[] = [];
  const includedLcIds: string[] = [];
  const skippedOrderIds: string[] = [];

  for (const lc of selectedOrders) {
    const hasExplicitBoSku = (lc.dsPhuLieu || []).some((pl) =>
      String(pl.maPL || "").trim().toUpperCase().startsWith("BO-")
    );
    if ((lc.loaiSP === "Quan" || lc.loaiSP === "PhuKien") && !hasExplicitBoSku) {
      skippedOrderIds.push(lc.id);
      continue;
    }

    const analysis = phanTichVatTuLenhCat(lc, {
      khoVaiList,
      khoPhuLieuList,
      nhaCungCapList,
      phieuDatNccList: openPhieuDatList,
    });

    const lcBoLines =
      analysis.boItems.length > 0
        ? analysis.boItems
        : deriveFallbackBoLinesForOrder(lc, khoPhuLieuList, nhaCungCapList);

    if (lcBoLines.length === 0) {
      skippedOrderIds.push(lc.id);
      continue;
    }

    includedLcIds.push(lc.id);

    for (const line of lcBoLines) {
      const aggKey = `bo::${(line.sku || normalizeKeyText(line.tenVT)).toUpperCase()}`;
      const existing = lineAggMap.get(aggKey);

      lenhCatBreakdowns.push({
        lenhCatId: lc.id,
        tenSP: lc.tenSP || "",
        sku: line.sku || aggKey,
        tenVT: line.tenVT,
        mauSac: line.mauSac,
        soLuong: roundQty2(line.canDung),
      });

      if (existing) {
        const nextCanDung = roundQty2(existing.canDung + line.canDung);
        const nextDaDat = roundQty2((Number(existing.daDatNccSL) || 0) + (Number(line.daDatNccSL) || 0));
        const sharedTon = existing.tonKho;
        const mergedMauSet = new Set([...existing.dsMauLienQuan, ...line.dsMauLienQuan]);
        const mergedMauChiTiet = [...(existing.mauAoChiTiet || []), ...(line.mauAoChiTiet || [])];
        const mergedNccMap = new Map<string, NhaCungCapSummary>();
        for (const n of [...(existing.nccGoiY || []), ...(line.nccGoiY || [])]) {
          mergedNccMap.set(n.ma_ncc, n);
        }

        lineAggMap.set(aggKey, {
          ...existing,
          canDung: nextCanDung,
          thieu: roundQty2(Math.max(0, nextCanDung - sharedTon)),
          tonSauKhiTru: roundQty2(sharedTon - nextCanDung),
          daDatNccSL: nextDaDat,
          dsMauLienQuan: Array.from(mergedMauSet),
          mauAoChiTiet: mergedMauChiTiet,
          hinhAnhVatTu: existing.hinhAnhVatTu || line.hinhAnhVatTu,
          nccGoiY: Array.from(mergedNccMap.values()),
        });
      } else {
        lineAggMap.set(aggKey, {
          ...line,
          key: aggKey,
          dsMauLienQuan: [...line.dsMauLienQuan],
          mauAoChiTiet: [...(line.mauAoChiTiet || [])],
          nccGoiY: [...(line.nccGoiY || [])],
        });
      }
    }
  }

  const lines = Array.from(lineAggMap.values());
  const title =
    includedLcIds.length === 1
      ? `Đặt Bo Cổ NCC · ${includedLcIds[0]}`
      : includedLcIds.length > 1
      ? `Đặt Gộp Bo Cổ NCC · ${includedLcIds.length} Lệnh Cắt`
      : "Đặt Bo Cổ NCC";

  return {
    title,
    lenhCatId: includedLcIds.length === 1 ? includedLcIds[0] : undefined,
    lenhCatIds: includedLcIds,
    lenhCatBreakdowns,
    lines,
    skippedOrderIds,
  };
}

function getNormalizedItemsForConsolidation(order: PhieuDatNccPhuLieu): PhieuDatNccLineItem[] {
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

export function buildConsolidationItemKey(item: Pick<PhieuDatNccLineItem, "maVatTu" | "tenVatTu" | "mauSac" | "quyCach" | "donVi">): string {
  const unit = normalizeKeyText(item.donVi || "bộ");
  const sku = String(item.maVatTu || "").trim().toUpperCase();
  if (sku) {
    return `SKU::${sku}::${unit}`;
  }
  return [
    "NAME",
    normalizeKeyText(item.tenVatTu),
    normalizeKeyText(item.mauSac),
    normalizeKeyText(item.quyCach),
    unit,
  ].join("::");
}

/**
 * Gom nhiều đơn đặt NCC phụ liệu thành 1 phiếu tổng hợp để gửi nhóm Zalo 1 lần:
 * - Tự động `+ dồn số lượng` các dòng vật tư cùng mã / cùng quy cách màu sắc.
 * - Giữ đầy đủ danh sách mã đơn nguồn, danh sách lệnh cắt & bảng phân bổ chi tiết.
 */
export function consolidatePhieuDatNccOrders(params: {
  selectedOrders: PhieuDatNccPhuLieu[];
  dsLenhCat?: LenhCat[];
  targetMaNcc?: string;
  ngayGiaoOverride?: string;
  ghiChuOverride?: string;
  staffName?: string;
  nowIso?: string;
}): ConsolidatedPhieuDatResult {
  const {
    selectedOrders,
    dsLenhCat = [],
    targetMaNcc,
    ngayGiaoOverride,
    ghiChuOverride,
    staffName = "Hồ Minh Sang",
    nowIso = new Date().toISOString(),
  } = params;

  const validOrders = selectedOrders.filter((o) => o && o.trangThai !== "Đã hủy");
  const distinctSuppliers = Array.from(
    new Set(validOrders.map((o) => String(o.maNcc || "").trim()).filter(Boolean))
  );
  const resolvedMaNcc = targetMaNcc?.trim() || distinctSuppliers[0] || "";
  const sourceOrderIds = validOrders.map((o) => o.id);
  const sourceOrderCodes = validOrders.map((o) => o.maPhieu);

  const lineAccMap = new Map<string, ConsolidatedOrderLinePreview>();
  const lcIdSet = new Set<string>();
  const breakdownMap = new Map<string, LenhCatBoBreakdownItem>();
  const attachedMap = new Map<string, NonNullable<PhieuDatNccPhuLieu["hinhAnh"]>[number]>();
  const spNameSet = new Set<string>();

  let earliestDeadline = "";

  for (const order of validOrders) {
    const orderLcIds = extractPoLenhCatIds(order);
    orderLcIds.forEach((id) => lcIdSet.add(id));
    if (order.tenSanPhamLC) spNameSet.add(order.tenSanPhamLC);

    if (order.ngayGiao) {
      if (!earliestDeadline || order.ngayGiao < earliestDeadline) {
        earliestDeadline = order.ngayGiao;
      }
    }

    for (const file of order.hinhAnh || []) {
      if (file?.dataUrl && !attachedMap.has(file.dataUrl) && attachedMap.size < 12) {
        attachedMap.set(file.dataUrl, file);
      }
    }

    const items = getNormalizedItemsForConsolidation(order);
    for (const item of items) {
      const qty = roundQty2(Number(item.soLuong) || 0);
      if (qty <= 0) continue;

      if (item.hinhAnh && !attachedMap.has(item.hinhAnh) && attachedMap.size < 12) {
        attachedMap.set(item.hinhAnh, {
          id: `img-${item.id || order.id}`,
          name: `${item.tenVatTu || item.maVatTu || "Vat-tu"}.jpg`,
          type: "image/jpeg",
          size: 0,
          dataUrl: item.hinhAnh,
          category: "Ảnh sản phẩm",
          uploadedAt: nowIso,
        });
      }

      const key = buildConsolidationItemKey(item);
      const existing = lineAccMap.get(key);
      const contributor: ConsolidatedContributor = {
        orderId: order.id,
        maPhieu: order.maPhieu,
        lenhCatIds: orderLcIds,
        soLuong: qty,
      };

      if (existing) {
        existing.soLuong = roundQty2(existing.soLuong + qty);
        if (!existing.donGiaMua && item.donGiaMua) existing.donGiaMua = Number(item.donGiaMua) || 0;
        if (!existing.hinhAnh && item.hinhAnh) existing.hinhAnh = item.hinhAnh;
        existing.contributors.push(contributor);
      } else {
        lineAccMap.set(key, {
          key,
          maVatTu: String(item.maVatTu || "").trim(),
          tenVatTu: String(item.tenVatTu || "Vật tư đặt NCC").trim(),
          mauSac: String(item.mauSac || "").trim(),
          quyCach: String(item.quyCach || "Bo cổ").trim(),
          donVi: String(item.donVi || order.donVi || "bộ").trim(),
          soLuong: qty,
          donGiaMua: Number(item.donGiaMua) || 0,
          hinhAnh: item.hinhAnh || "",
          contributors: [contributor],
        });
      }
    }

    // Tổng hợp bảng phân bổ từng lệnh cắt / phiếu nguồn
    if (Array.isArray(order.lenhCatBreakdowns) && order.lenhCatBreakdowns.length > 0) {
      for (const bd of order.lenhCatBreakdowns) {
        const bdKey = `${bd.lenhCatId.toUpperCase()}::${(bd.sku || normalizeKeyText(bd.tenVT)).toUpperCase()}`;
        const existingBd = breakdownMap.get(bdKey);
        const bdQty = roundQty2(Number(bd.soLuong) || 0);
        if (existingBd) {
          existingBd.soLuong = roundQty2(existingBd.soLuong + bdQty);
        } else {
          breakdownMap.set(bdKey, { ...bd, soLuong: bdQty });
        }
      }
    } else {
      const targetRef = orderLcIds[0] || order.maPhieu;
      const lcMatch = orderLcIds[0]
        ? dsLenhCat.find((x) => x.id.toUpperCase() === orderLcIds[0].toUpperCase())
        : undefined;
      for (const item of items) {
        const itemQty = roundQty2(Number(item.soLuong) || 0);
        if (itemQty <= 0) continue;
        const skuOrName = item.maVatTu || item.tenVatTu || "Bo cổ";
        const bdKey = `${targetRef.toUpperCase()}::${normalizeKeyText(skuOrName).toUpperCase()}`;
        const existingBd = breakdownMap.get(bdKey);
        if (existingBd) {
          existingBd.soLuong = roundQty2(existingBd.soLuong + itemQty);
        } else {
          breakdownMap.set(bdKey, {
            lenhCatId: targetRef,
            tenSP: lcMatch?.tenSP || order.tenSanPhamLC || (orderLcIds.length === 0 ? `Đơn ${order.maPhieu}` : ""),
            sku: skuOrName,
            tenVT: item.tenVatTu || "Bo cổ",
            mauSac: item.mauSac || "",
            soLuong: itemQty,
          });
        }
      }
    }
  }

  const accumulatedLines = Array.from(lineAccMap.values());
  const totalQuantity = roundQty2(accumulatedLines.reduce((s, l) => s + l.soLuong, 0));
  const ymd = nowIso.slice(0, 10).replaceAll("-", "");
  const mergedCode =
    sourceOrderCodes.length === 1
      ? sourceOrderCodes[0]
      : `GOP-${ymd}-${sourceOrderCodes.length}DON`;
  const allLcIds = Array.from(lcIdSet);
  const multiColorLabel = accumulatedLines
    .map((l) => l.mauSac)
    .filter(Boolean)
    .join(", ")
    .slice(0, 140);
  const summaryNote =
    ghiChuOverride?.trim() ||
    `[Gộp ${sourceOrderCodes.length} đơn gửi Zalo: ${sourceOrderCodes.join(", ")}]${
      allLcIds.length > 0 ? ` · Lệnh cắt: ${allLcIds.join(", ")}` : ""
    }`;

  const mergedOrder: PhieuDatNccPhuLieu = {
    id: `merged-${sourceOrderIds.join("_")}`,
    maPhieu: mergedCode,
    ngayDat: nowIso.slice(0, 10),
    ngayGiao: ngayGiaoOverride || earliestDeadline || nowIso.slice(0, 10),
    nguoiTao: staffName,
    maKhachHang: "",
    maNcc: resolvedMaNcc,
    ownerOrganizationId: "mimin",
    supplierOrganizationId: resolvedMaNcc ? `ncc:${resolvedMaNcc}` : undefined,
    maVatTu: accumulatedLines[0]?.maVatTu || "",
    tenVatTu: accumulatedLines
      .map((l) => `${l.tenVatTu} (${l.soLuong} ${l.donVi})`)
      .join(", ")
      .slice(0, 240),
    mauSac: accumulatedLines.length === 1 ? accumulatedLines[0].mauSac : multiColorLabel,
    quyCach: accumulatedLines[0]?.quyCach || "Bo cổ",
    donVi: accumulatedLines[0]?.donVi || "bộ",
    soLuong: totalQuantity,
    donGiaMua: accumulatedLines[0]?.donGiaMua || 0,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "Kho phụ liệu MIMIN",
    ghiChu: summaryNote,
    hinhAnh: Array.from(attachedMap.values()),
    items: accumulatedLines.map((l, idx) => ({
      id: `merged-item-${idx + 1}`,
      maVatTu: l.maVatTu,
      tenVatTu: l.tenVatTu,
      mauSac: l.mauSac,
      quyCach: l.quyCach,
      donVi: l.donVi,
      soLuong: l.soLuong,
      donGiaMua: l.donGiaMua,
      donGiaBan: 0,
      hinhAnh: l.hinhAnh || "",
    })),
    trangThai: "Đã gửi NCC",
    createdAt: nowIso,
    lenhCatId: allLcIds.length === 1 ? allLcIds[0] : undefined,
    lenhCatIds: allLcIds.length > 0 ? allLcIds : undefined,
    lenhCatBreakdowns: Array.from(breakdownMap.values()),
    tenSanPhamLC: allLcIds.length === 1 ? Array.from(spNameSet)[0] : undefined,
  };

  return {
    mergedOrder,
    accumulatedLines,
    sourceOrderIds,
    sourceOrderCodes,
    distinctSuppliers,
    hasMultipleSuppliers: distinctSuppliers.length > 1,
    totalQuantity,
  };
}
