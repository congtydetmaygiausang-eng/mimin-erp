import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import { FABRIC_HEX_BY_CODE, normalizeFabricCode, resolveKnownKhoVaiColorHex } from "./fabric-color-palette";
import { computeLenhCatCostSummary, type LenhCatSummaryInput } from "../app/(main)/lenh-cat/components/lenh-cat-summary-utils";

const QUOTATION_LOAI_SP_LABELS: Record<string, string> = {
  AoTru: "Áo Trụ",
  AoCoTron: "Áo Cổ Tròn",
  BoTru: "Bộ Trụ",
  BoCoTron: "Bộ Cổ Tròn",
  AoPolo: "Áo Polo",
  Quan: "Quần",
  PhuKien: "Phụ Kiện",
};

export interface QuotationColorVariantRow {
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  mauSac: string;
  hex: string;
  isLightColor: boolean;
  maVai: string;
  maVaiQuan?: string;
  sl: number;
  dinhMuc: number;
  dinhMucQuan: number;
  donGiaVaiKg: number;
  donGiaVaiQuanKg: number;
  vaiPerSp: number;
  tongTienVai: number;
  phuLieuBqSp: number;
  giaCongSp: number;
  chiPhiCoDinhSp: number;
  giaVonMauSp: number;
  tongVonMau: number;
}

export interface QuotationOrderRow {
  stt: number;
  id: string;
  maSP: string;
  tenSP: string;
  loaiSP: string;
  loaiSPLabel: string;
  loaiPillClass: "tru" | "tron" | "quan";
  thuongHieu: string;
  trangThai: string;
  imageUrl: string;
  soLuong: number;
  soMau: number;
  dinhMucDisplay: string;
  colors: Array<{
    ten: string;
    sl: number;
    hex: string;
    isLight: boolean;
    maVai: string;
  }>;
  vaiPerSp: number;
  tongTienVai: number;
  phuLieuPerSp: number;
  tongTienPhuLieu: number;
  phuLieuItemCount: number;
  catPerSp: number;
  catWorkshop: string;
  inTheuPerSp: number;
  inTheuWorkshop: string;
  mayPerSp: number;
  mayWorkshop: string;
  hoanThienPerSp: number;
  hoanThienWorkshop: string;
  tongGiaCongPerSp: number;
  tongTienGiaCong: number;
  coDinhPerSp: number;
  tongTienCoDinh: number;
  coDinhBreakdownText: string;
  giaVonPerSp: number;
  tongVonLenh: number;
  giaBanDeXuatPerSp: number;
  tongGiaBanDeXuat: number;
}

export interface QuotationCostCategoryRow {
  label: string;
  totalAmount: number;
  perSp: number;
  pct: number;
}

export interface QuotationWorkshopRow {
  workshopName: string;
  stageName: string;
  orderCount: number;
  totalSl: number;
  totalAmount: number;
}

export interface BatchQuotationSummary {
  orders: QuotationOrderRow[];
  colorVariants: QuotationColorVariantRow[];
  costCategories: QuotationCostCategoryRow[];
  workshops: QuotationWorkshopRow[];
  totalOrders: number;
  totalSl: number;
  totalColorsCount: number;
  totalTienVai: number;
  avgVaiPerSp: number;
  vaiPct: number;
  totalTienPhuLieu: number;
  avgPhuLieuPerSp: number;
  phuLieuPct: number;
  totalTienGiaCong: number;
  avgGiaCongPerSp: number;
  giaCongPct: number;
  totalTienCoDinh: number;
  avgCoDinhPerSp: number;
  coDinhPct: number;
  grandTotalCogs: number;
  avgCogsPerSp: number;
  profitMarginPct: number;
  grandTotalSale: number;
  avgSalePerSp: number;
}

export interface BatchQuotationBuildOptions {
  docNumber?: string;
  title?: string;
  subtitle?: string;
  customerLabel?: string;
  includeColorTable?: boolean;
  profitMarginPct?: number;
  exportDateLabel?: string;
  logoUrl?: string;
  crBadgeUrl?: string;
  imageUrlOverrides?: Record<string, string>;
  khoVaiList?: Array<{ maVT?: string; donGia?: number; mauSac?: string; tenVT?: string }>;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>'"]/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[ch] || ch
  );
}

function fmtMoney(n: number): string {
  return `${Math.round(Number(n) || 0).toLocaleString("vi-VN")} đ`;
}

function fmtQty(n: number): string {
  return (Number(n) || 0).toLocaleString("vi-VN");
}

function isLightHexColor(hex: string): boolean {
  const c = hex.replace("#", "");
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 225;
}

export function resolveMauHexColor(mau: Partial<MauVai>): { hex: string; isLight: boolean } {
  const code = normalizeFabricCode(mau.maVai || "");
  const text = `${mau.ten || ""} ${mau.maSKU || ""}`.trim();
  const resolved =
    resolveKnownKhoVaiColorHex({
      maVT: code || mau.maVai || "",
      maMoi: code,
      tenVT: text,
      tenChuan: text,
      mauSac: text,
      mauChuan: text,
    }) ||
    (code ? FABRIC_HEX_BY_CODE[code] : undefined) ||
    "#94A3B8";
  return { hex: resolved, isLight: isLightHexColor(resolved) };
}

function resolveOrderImageForExport(
  lc: LenhCat,
  overrides?: Record<string, string>
): string {
  if (overrides?.[lc.id]) return overrides[lc.id];
  if (lc.hinhAnh && typeof lc.hinhAnh === "string" && !lc.hinhAnh.includes("/phieu-cat/")) {
    return lc.hinhAnh;
  }
  const cogsImg = (lc.bangCOGS as { hinhAnh?: string } | undefined)?.hinhAnh;
  if (cogsImg && typeof cogsImg === "string" && !cogsImg.includes("/phieu-cat/")) {
    return cogsImg;
  }
  const mauImg = lc.dsMau?.find((m) => m.img && typeof m.img === "string" && !m.img.includes("/phieu-cat/"))?.img;
  if (mauImg) return mauImg;
  if (lc.maSP) {
    const clean = String(lc.maSP).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (clean) return `/product-models/${clean}.png`;
  }
  return "";
}

function classifyStageBucket(tenCongDoan?: string, stageId?: string): "cat" | "in_theu" | "may" | "hoan_thien" {
  const key = `${stageId || ""} ${tenCongDoan || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

  if (key.includes("cat") || key === "cat") return "cat";
  if (key.includes("in") || key.includes("theu") || key.includes("dap")) return "in_theu";
  if (key.includes("may")) return "may";
  return "hoan_thien";
}

function resolveLoaiPillClass(loaiSP?: string): "tru" | "tron" | "quan" {
  const l = String(loaiSP || "").toLowerCase();
  if (l.includes("quan")) return "quan";
  if (l.includes("tron")) return "tron";
  return "tru";
}

export function computeBatchQuotationData(
  selectedOrders: ReadonlyArray<LenhCat>,
  options?: {
    profitMarginPct?: number;
    imageUrlOverrides?: Record<string, string>;
    khoVaiList?: Array<{ maVT?: string; donGia?: number; mauSac?: string; tenVT?: string }>;
  }
): BatchQuotationSummary {
  const profitMarginPct = Math.max(0, Number(options?.profitMarginPct) || 0);
  const khoVaiList = options?.khoVaiList || [];

  const orderRows: QuotationOrderRow[] = [];
  const colorVariants: QuotationColorVariantRow[] = [];

  let totalSl = 0;
  let totalTienVai = 0;
  let totalTienPhuLieu = 0;
  let totalInTheuAmount = 0;
  let totalMayAmount = 0;
  let totalCatAmount = 0;
  let totalHoanThienAmount = 0;
  let totalTienGiaCong = 0;
  let totalTienCoDinh = 0;

  const workshopMap = new Map<string, QuotationWorkshopRow & { orderIds: Set<string> }>();

  selectedOrders.forEach((lc, index) => {
    const cost = computeLenhCatCostSummary(lc as unknown as LenhCatSummaryInput, khoVaiList);
    const sl = cost.soLuongTinh;
    const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
    const phanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
    const dsPhuLieu = Array.isArray(lc.dsPhuLieu) ? lc.dsPhuLieu : [];
    const isBo = String(lc.loaiSP || "").toLowerCase().includes("bo");
    const activePhuLieu = dsPhuLieu.filter((p) => isBo || p.apDungCho !== "quan");

    // Stage buckets
    let catPerSp = 0;
    const catWorkshops: string[] = [];
    let inTheuPerSp = 0;
    const inTheuWorkshops: string[] = [];
    let mayPerSp = 0;
    const mayWorkshops: string[] = [];
    let hoanThienPerSp = 0;
    const hoanThienDetails: string[] = [];

    for (const pc of phanCong) {
      const dg = Number(pc?.donGia) || 0;
      const tenXuong = String(pc?.nguoiTen || pc?.nguoiMa || "").trim();
      const bucket = classifyStageBucket(pc?.tenCongDoan, pc?.id);

      if (bucket === "cat") {
        catPerSp += dg;
        if (dg > 0 || catWorkshops.length === 0) {
          catWorkshops.push(tenXuong || "Xưởng nhà");
        }
        totalCatAmount += dg * sl;
      } else if (bucket === "in_theu") {
        inTheuPerSp += dg;
        if (dg > 0 && tenXuong) inTheuWorkshops.push(tenXuong);
        totalInTheuAmount += dg * sl;
      } else if (bucket === "may") {
        mayPerSp += dg;
        if (dg > 0 && tenXuong) mayWorkshops.push(tenXuong);
        totalMayAmount += dg * sl;
      } else {
        hoanThienPerSp += dg;
        if (dg > 0) {
          hoanThienDetails.push(`${pc?.tenCongDoan || "HT"}: ${fmtQty(dg)} đ`);
        }
        totalHoanThienAmount += dg * sl;
      }

      if (dg > 0) {
        const workshopKey = `${tenXuong || "Nội bộ"}__${pc?.tenCongDoan || "Công đoạn"}`;
        const cur = workshopMap.get(workshopKey);
        const amount = dg * sl;
        if (cur) {
          cur.totalAmount += amount;
          if (!cur.orderIds.has(lc.id)) {
            cur.orderIds.add(lc.id);
            cur.orderCount += 1;
            cur.totalSl += sl;
          }
        } else {
          workshopMap.set(workshopKey, {
            workshopName: tenXuong || "Nội bộ",
            stageName: pc?.tenCongDoan || "Công đoạn",
            orderCount: 1,
            totalSl: sl,
            totalAmount: amount,
            orderIds: new Set([lc.id]),
          });
        }
      }
    }

    // Chi phí cố định chi tiết
    const cpEntries = Object.entries(lc.chiPhiCoDinh || {})
      .filter(([, val]) => (Number(val) || 0) > 0)
      .map(([k, v]) => `${k.replace(/^CHI\s*PHÍ\s*/i, "").trim()}: ${fmtQty(Number(v) || 0)}`);

    // Tính lại từng màu vải cho Bảng II & màu sắc hiển thị ở Bảng I
    const colorsSummary: QuotationOrderRow["colors"] = [];
    const dmValues = new Set<string>();

    for (const m of dsMau) {
      const colorSl = Number(m.slDuKien) || Number(m.slThucTe) || 0;
      const dmAo = Number(m.dinhMuc) || 0;
      const dmQuan = isBo ? Number(m.dinhMucQuan) || 0 : 0;
      const vaiObj = khoVaiList.find((x) => x.maVT === m.maVai);
      const dgVai =
        m.donGiaVai !== undefined && m.donGiaVai !== null && Number(m.donGiaVai) > 0
          ? Number(m.donGiaVai)
          : Number(vaiObj?.donGia) || 0;
      const vaiQuanObj = m.maVaiQuan ? khoVaiList.find((x) => x.maVT === m.maVaiQuan) : undefined;
      const dgVaiQuan =
        isBo && m.donGiaVaiQuan !== undefined && m.donGiaVaiQuan !== null && Number(m.donGiaVaiQuan) > 0
          ? Number(m.donGiaVaiQuan)
          : Number(vaiQuanObj?.donGia) || 0;

      const vaiPerSpColor = dmAo * dgVai + (isBo ? dmQuan * dgVaiQuan : 0);
      const tongTienVaiColor = Math.round(colorSl * vaiPerSpColor);
      const giaVonMauSp = vaiPerSpColor + cost.phuLieu1SP + cost.giaCong1SP + cost.coDinh1SP;
      const tongVonMau = Math.round(colorSl * giaVonMauSp);
      const { hex, isLight } = resolveMauHexColor(m);

      if (dmAo > 0) {
        dmValues.add(isBo && dmQuan > 0 ? `${dmAo}+${dmQuan}` : String(dmAo));
      }

      colorsSummary.push({
        ten: m.ten || m.maVai || "Màu",
        sl: colorSl,
        hex,
        isLight,
        maVai: m.maVai || "",
      });

      colorVariants.push({
        lenhCatId: lc.id,
        maSP: lc.maSP || lc.id,
        tenSP: lc.tenSP || "",
        mauSac: m.ten || m.maVai || "Màu",
        hex,
        isLightColor: isLight,
        maVai: m.maVai || "—",
        ...(isBo && m.maVaiQuan ? { maVaiQuan: m.maVaiQuan } : {}),
        sl: colorSl,
        dinhMuc: dmAo,
        dinhMucQuan: dmQuan,
        donGiaVaiKg: dgVai,
        donGiaVaiQuanKg: dgVaiQuan,
        vaiPerSp: Math.round(vaiPerSpColor),
        tongTienVai: tongTienVaiColor,
        phuLieuBqSp: cost.phuLieu1SP,
        giaCongSp: cost.giaCong1SP,
        chiPhiCoDinhSp: cost.coDinh1SP,
        giaVonMauSp: Math.round(giaVonMauSp),
        tongVonMau,
      });
    }

    const loaiSPKey = String(lc.loaiSP || "");
    const loaiSPLabel = QUOTATION_LOAI_SP_LABELS[loaiSPKey] || loaiSPKey || "Sản phẩm";
    const giaBanDeXuatPerSp = Math.round(cost.giaVon1SP * (1 + profitMarginPct / 100));
    const tongGiaBanDeXuat = Math.round(cost.tongGiaVon * (1 + profitMarginPct / 100));

    totalSl += sl;
    totalTienVai += cost.tongTienVai;
    totalTienPhuLieu += cost.tongTienPhuLieu;
    totalTienGiaCong += cost.tongGiaCong;
    totalTienCoDinh += cost.tongChiPhiCoDinh;

    orderRows.push({
      stt: index + 1,
      id: lc.id,
      maSP: lc.maSP || lc.id,
      tenSP: lc.tenSP || lc.maSP || lc.id,
      loaiSP: String(lc.loaiSP || ""),
      loaiSPLabel,
      loaiPillClass: resolveLoaiPillClass(lc.loaiSP),
      thuongHieu: lc.thuongHieu === "ManPJ" ? "MAN PJ" : "POLOMIMIN",
      trangThai: lc.trangThai === "HoanThanh" ? "Đã chốt" : lc.trangThai || "Đang làm",
      imageUrl: resolveOrderImageForExport(lc, options?.imageUrlOverrides),
      soLuong: sl,
      soMau: dsMau.length,
      dinhMucDisplay: Array.from(dmValues).join("/") || "0",
      colors: colorsSummary,
      vaiPerSp: cost.vai1SP,
      tongTienVai: cost.tongTienVai,
      phuLieuPerSp: cost.phuLieu1SP,
      tongTienPhuLieu: cost.tongTienPhuLieu,
      phuLieuItemCount: activePhuLieu.length,
      catPerSp,
      catWorkshop: Array.from(new Set(catWorkshops)).join(" · ") || "Xưởng nhà",
      inTheuPerSp,
      inTheuWorkshop: Array.from(new Set(inTheuWorkshops)).join(" · ") || "Nội bộ 0đ",
      mayPerSp,
      mayWorkshop: Array.from(new Set(mayWorkshops)).join(" · ") || "Nội bộ 0đ",
      hoanThienPerSp,
      hoanThienWorkshop: hoanThienDetails.join(" · ") || "Nội bộ 0đ",
      tongGiaCongPerSp: cost.giaCong1SP,
      tongTienGiaCong: cost.tongGiaCong,
      coDinhPerSp: cost.coDinh1SP,
      tongTienCoDinh: cost.tongChiPhiCoDinh,
      coDinhBreakdownText: cpEntries.join(" · ") || "Theo định mức",
      giaVonPerSp: cost.giaVon1SP,
      tongVonLenh: cost.tongGiaVon,
      giaBanDeXuatPerSp,
      tongGiaBanDeXuat,
    });
  });

  const grandTotalCogs = totalTienVai + totalTienPhuLieu + totalTienGiaCong + totalTienCoDinh;
  const safeTotalSl = Math.max(1, totalSl);
  const pct = (part: number) => (grandTotalCogs > 0 ? Math.round((part / grandTotalCogs) * 1000) / 10 : 0);

  const costCategories: QuotationCostCategoryRow[] = [
    {
      label: "Vải chính theo màu & định mức",
      totalAmount: totalTienVai,
      perSp: Math.round(totalTienVai / safeTotalSl),
      pct: pct(totalTienVai),
    },
    {
      label: "Phụ liệu (Bo cổ, nút, giấy cổ, thẻ bài, ép nhãn, bao bì)",
      totalAmount: totalTienPhuLieu,
      perSp: Math.round(totalTienPhuLieu / safeTotalSl),
      pct: pct(totalTienPhuLieu),
    },
    {
      label: "Công đoạn In / Thêu gia công",
      totalAmount: totalInTheuAmount,
      perSp: Math.round(totalInTheuAmount / safeTotalSl),
      pct: pct(totalInTheuAmount),
    },
    {
      label: "Công đoạn May gia công",
      totalAmount: totalMayAmount,
      perSp: Math.round(totalMayAmount / safeTotalSl),
      pct: pct(totalMayAmount),
    },
    ...(totalCatAmount > 0
      ? [
          {
            label: "Công đoạn Cắt",
            totalAmount: totalCatAmount,
            perSp: Math.round(totalCatAmount / safeTotalSl),
            pct: pct(totalCatAmount),
          },
        ]
      : []),
    ...(totalHoanThienAmount > 0
      ? [
          {
            label: "Khâu Hoàn thiện / Khuy nút / Ủi / Đóng gói / Nhập kho",
            totalAmount: totalHoanThienAmount,
            perSp: Math.round(totalHoanThienAmount / safeTotalSl),
            pct: pct(totalHoanThienAmount),
          },
        ]
      : []),
    {
      label: "Chi phí cố định (Vận hành + Vải cầm màu)",
      totalAmount: totalTienCoDinh,
      perSp: Math.round(totalTienCoDinh / safeTotalSl),
      pct: pct(totalTienCoDinh),
    },
  ];

  const workshops: QuotationWorkshopRow[] = Array.from(workshopMap.values())
    .map(({ workshopName, stageName, orderCount, totalSl: wSl, totalAmount }) => ({
      workshopName,
      stageName,
      orderCount,
      totalSl: wSl,
      totalAmount,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const grandTotalSale = Math.round(grandTotalCogs * (1 + profitMarginPct / 100));

  return {
    orders: orderRows,
    colorVariants,
    costCategories,
    workshops,
    totalOrders: orderRows.length,
    totalSl,
    totalColorsCount: colorVariants.length,
    totalTienVai,
    avgVaiPerSp: Math.round(totalTienVai / safeTotalSl),
    vaiPct: pct(totalTienVai),
    totalTienPhuLieu,
    avgPhuLieuPerSp: Math.round(totalTienPhuLieu / safeTotalSl),
    phuLieuPct: pct(totalTienPhuLieu),
    totalTienGiaCong,
    avgGiaCongPerSp: Math.round(totalTienGiaCong / safeTotalSl),
    giaCongPct: pct(totalTienGiaCong),
    totalTienCoDinh,
    avgCoDinhPerSp: Math.round(totalTienCoDinh / safeTotalSl),
    coDinhPct: pct(totalTienCoDinh),
    grandTotalCogs,
    avgCogsPerSp: Math.round(grandTotalCogs / safeTotalSl),
    profitMarginPct,
    grandTotalSale,
    avgSalePerSp: Math.round(grandTotalSale / safeTotalSl),
  };
}

export function buildBatchQuotationTitleDefault(orders: ReadonlyArray<Pick<LenhCat, "maSP" | "id">>): string {
  if (orders.length === 0) return "BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN & CHI PHÍ CÔNG ĐOẠN";
  if (orders.length === 1) {
    return `BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN · ${orders[0].maSP || orders[0].id}`;
  }
  const codes = orders.map((o) => String(o.maSP || o.id || "").trim()).filter(Boolean);
  if (codes.length <= 3) {
    return `BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN · ${codes.join(" · ")}`;
  }
  return `BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN · ${codes[0]} ĐẾN ${codes[codes.length - 1]} (${codes.length} MÃ)`;
}

export function buildBatchQuotationHtml(
  summary: BatchQuotationSummary,
  options?: BatchQuotationBuildOptions
): string {
  const nowDateLabel =
    options?.exportDateLabel ||
    new Date().toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  const docNumber =
    options?.docNumber ||
    `BG-GV-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(summary.totalOrders).padStart(2, "0")}`;
  const titleText =
    options?.title ||
    (summary.orders.length > 0
      ? `BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN & CHI PHÍ CÔNG ĐOẠN (${summary.totalOrders} MÃ)`
      : "BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN & CHI PHÍ CÔNG ĐOẠN");
  const subtitleText =
    options?.subtitle ||
    "Chi tiết giá vốn chuẩn theo từng Lệnh cắt (Vải chính · Phụ liệu · Cắt · In/Thêu · May · Khâu HT · Chi phí cố định) & đầy đủ cơ cấu màu sắc sản phẩm.";
  const customerLine = options?.customerLabel ? ` · Đối tác/Khách hàng: ${options.customerLabel}` : "";
  const includeColorTable = options?.includeColorTable !== false && summary.colorVariants.length > 0;
  const hasProfit = summary.profitMarginPct > 0;
  const logoUrl = options?.logoUrl || "/company/logo-polomimin.jpg";
  const crBadgeUrl = options?.crBadgeUrl || "/company/vtri-cr-14526089.png";

  const orderRowsHtml = summary.orders
    .map((o) => {
      const colorBadgesHtml = o.colors
        .map(
          (c) =>
            `<span class="color-chip"><span class="c-dot${c.isLight ? " light" : ""}" style="background:${escapeHtml(c.hex)}"></span><span>${escapeHtml(c.ten)} (${fmtQty(c.sl)})</span></span>`
        )
        .join("");

      const imgHtml = o.imageUrl
        ? `<img class="prod-img" src="${escapeHtml(o.imageUrl)}" alt="${escapeHtml(o.maSP)}" />`
        : `<div class="prod-img-empty">${escapeHtml(o.maSP.slice(0, 6))}</div>`;

      return `
      <tr>
        <td class="c" style="font-weight:800;">${String(o.stt).padStart(2, "0")}</td>
        <td class="c">
          <div class="prod-cell">
            ${imgHtml}
            <span class="code-badge">${escapeHtml(o.maSP)}</span>
            <span class="lc-id">${escapeHtml(o.id)}</span>
          </div>
        </td>
        <td>
          <div class="prod-name">${escapeHtml(o.tenSP)}</div>
          <div style="margin-top:0.6mm;display:flex;align-items:center;gap:1mm;flex-wrap:wrap;">
            <span class="type-pill ${o.loaiPillClass}">${escapeHtml(o.loaiSPLabel)}</span>
            <span style="font-size:6.2pt;font-weight:800;color:#0f172a;">${fmtQty(o.soLuong)} SP (${o.soMau} màu)</span>
          </div>
          <div class="color-chip-wrap">${colorBadgesHtml || '<span class="prod-sub">Chưa chia màu</span>'}</div>
        </td>
        <td class="r">
          <div class="val-main">${fmtMoney(o.vaiPerSp)}</div>
          <div class="val-sub">ĐM: ${escapeHtml(o.dinhMucDisplay)} kg</div>
          <div class="val-sub">Tổng: ${fmtMoney(o.tongTienVai)}</div>
        </td>
        <td class="r">
          <div class="val-main">${fmtMoney(o.phuLieuPerSp)}</div>
          <div class="val-sub">${o.phuLieuItemCount} mục PL</div>
          <div class="val-sub">Tổng: ${fmtMoney(o.tongTienPhuLieu)}</div>
        </td>
        <td class="r">
          <div class="val-main ${o.catPerSp === 0 ? "zero" : ""}">${fmtMoney(o.catPerSp)}</div>
          <div class="val-sub">${escapeHtml(o.catWorkshop)}</div>
        </td>
        <td class="r">
          <div class="val-main ${o.inTheuPerSp === 0 ? "zero" : ""}">${fmtMoney(o.inTheuPerSp)}</div>
          <div class="val-sub">${escapeHtml(o.inTheuWorkshop)}</div>
        </td>
        <td class="r">
          <div class="val-main ${o.mayPerSp === 0 ? "zero" : ""}">${fmtMoney(o.mayPerSp)}</div>
          <div class="val-sub">${escapeHtml(o.mayWorkshop)}</div>
        </td>
        <td class="r">
          <div class="val-main ${o.hoanThienPerSp === 0 ? "zero" : ""}">${fmtMoney(o.hoanThienPerSp)}</div>
          <div class="val-sub">${escapeHtml(o.hoanThienWorkshop)}</div>
        </td>
        <td class="r">
          <div class="val-main indigo">${fmtMoney(o.tongGiaCongPerSp)}</div>
          <div class="val-sub">${fmtMoney(o.tongTienGiaCong)}</div>
        </td>
        <td class="r">
          <div class="val-main">${fmtMoney(o.coDinhPerSp)}</div>
          <div class="val-sub">${escapeHtml(o.coDinhBreakdownText)}</div>
        </td>
        <td class="r">
          <div class="val-main teal">${fmtMoney(hasProfit ? o.giaBanDeXuatPerSp : o.giaVonPerSp)}</div>
          <div class="val-sub ok">${hasProfit ? `GV: ${fmtMoney(o.giaVonPerSp)}` : escapeHtml(o.trangThai)}</div>
        </td>
        <td class="r">
          <div class="val-main" style="font-size:7pt;">${fmtMoney(hasProfit ? o.tongGiaBanDeXuat : o.tongVonLenh)}</div>
          <div class="val-sub">${fmtQty(o.soLuong)} SP</div>
        </td>
      </tr>`;
    })
    .join("");

  const costCategoryRowsHtml = summary.costCategories
    .map(
      (c) => `
      <tr>
        <td>${escapeHtml(c.label)}</td>
        <td class="r">${fmtMoney(c.totalAmount)}</td>
        <td class="r">${fmtMoney(c.perSp)}</td>
        <td class="r">${c.pct.toFixed(1)}%<span class="pct-bar-wrap"><span class="pct-bar" style="width:${Math.min(100, c.pct)}%"></span></span></td>
      </tr>`
    )
    .join("");

  const workshopRowsHtml =
    summary.workshops.length > 0
      ? summary.workshops
          .map(
            (w) => `
      <tr>
        <td><b>${escapeHtml(w.workshopName)}</b></td>
        <td>${escapeHtml(w.stageName)}</td>
        <td class="c">${w.orderCount}</td>
        <td class="r">${fmtQty(w.totalSl)}</td>
        <td class="r"><b>${fmtMoney(w.totalAmount)}</b></td>
      </tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="c" style="color:#64748b;">Chưa có công đoạn gia công ngoài có đơn giá</td></tr>`;

  const colorRowsHtml = summary.colorVariants
    .map(
      (v) => `
      <tr>
        <td class="c" style="font-family:Consolas,monospace;font-weight:700;color:#0f766e;">${escapeHtml(v.lenhCatId)}</td>
        <td><b>${escapeHtml(v.maSP)}</b></td>
        <td>
          <div class="c-cell">
            <span class="c-dot${v.isLightColor ? " light" : ""}" style="background:${escapeHtml(v.hex)}"></span>
            <b>${escapeHtml(v.mauSac)}</b>
          </div>
        </td>
        <td class="c" style="font-family:Consolas,monospace;">${escapeHtml(v.maVai)}${v.maVaiQuan ? ` + ${escapeHtml(v.maVaiQuan)}` : ""}</td>
        <td class="r">${fmtQty(v.sl)}</td>
        <td class="r">${v.dinhMuc}${v.dinhMucQuan > 0 ? `+${v.dinhMucQuan}` : ""}</td>
        <td class="r">${fmtMoney(v.donGiaVaiKg)}</td>
        <td class="r"><b>${fmtMoney(v.vaiPerSp)}</b></td>
        <td class="r">${fmtMoney(v.tongTienVai)}</td>
        <td class="r">${fmtMoney(v.phuLieuBqSp)}</td>
        <td class="r">${fmtMoney(v.giaCongSp)}</td>
        <td class="r">${fmtMoney(v.chiPhiCoDinhSp)}</td>
        <td class="r" style="font-weight:900;color:#0f766e;">${fmtMoney(v.giaVonMauSp)}</td>
        <td class="r" style="font-weight:800;">${fmtMoney(v.tongVonMau)}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docNumber)} — POLOMIMIN®</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 5.5mm 6.5mm 6mm 6.5mm;
      @bottom-left {
        content: "CÔNG TY TNHH DỆT MAY GIÀU SANG · POLOMIMIN® · MST: 0318507560 · ${escapeHtml(docNumber)}";
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 6.4pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Trang " counter(page) " / " counter(pages);
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 6.8pt;
        font-weight: 700;
        color: #0f766e;
      }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    :root {
      --teal: #0f766e; --teal-dark: #115e59; --teal-soft: #f0fdfa; --teal-border: #99f6e4;
      --slate: #0f172a; --slate-700: #334155; --slate-500: #64748b; --slate-300: #cbd5e1;
      --slate-200: #e2e8f0; --slate-100: #f1f5f9; --slate-50: #f8fafc;
      --gold: #b45309; --gold-soft: #fffbeb; --gold-border: #fcd34d;
      --indigo: #3730a3; --indigo-soft: #eef2ff; --indigo-border: #c7d2fe;
    }
    html, body { margin: 0; padding: 0; font-family: "Segoe UI", Arial, sans-serif; color: var(--slate); background: #ffffff; font-size: 8pt; line-height: 1.25; }
    .sheet { width: 100%; background: #ffffff; }
    .doc-header { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding-bottom: 2.2mm; border-bottom: 2pt solid var(--teal); }
    .brand-left { display: flex; align-items: center; gap: 9px; flex: 1.5; }
    .brand-logo { width: 13.5mm; height: 13.5mm; object-fit: contain; border: 0.8pt solid var(--slate-200); border-radius: 2.4mm; padding: 0.6mm; background: #ffffff; }
    .company-name { font-size: 10.8pt; font-weight: 900; color: var(--teal); text-transform: uppercase; line-height: 1.15; }
    .company-sub { font-size: 7pt; font-weight: 700; color: var(--slate); margin-top: 1px; }
    .company-meta { font-size: 6.6pt; color: var(--slate-700); line-height: 1.3; margin-top: 1px; }
    .brand-right { display: flex; align-items: center; gap: 8px; text-align: right; flex-shrink: 0; }
    .cr-badge { width: 11mm; height: 11mm; object-fit: contain; border-radius: 2mm; border: 0.6pt solid var(--slate-200); padding: 0.4mm; background: #ffffff; }
    .doc-meta-box { border-left: 1.8pt solid var(--gold); padding-left: 7px; }
    .doc-no { font-size: 7.6pt; font-weight: 800; color: var(--slate); }
    .doc-date { font-size: 6.6pt; color: var(--slate-500); margin-top: 1px; }
    .doc-cert { font-size: 6pt; font-weight: 700; color: var(--gold); margin-top: 1.5px; }
    .title-banner { margin-top: 2.2mm; background: linear-gradient(125deg, #0f172a 0%, #1e293b 48%, #0f766e 100%); color: #ffffff; border-radius: 2.4mm; padding: 2.6mm 4.8mm; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .title-main { font-size: 11.6pt; font-weight: 900; letter-spacing: 0.35px; text-transform: uppercase; line-height: 1.15; }
    .title-sub { font-size: 7.1pt; color: #ccfbf1; margin-top: 1px; }
    .title-pill { background: rgba(255, 255, 255, 0.14); border: 0.8pt solid rgba(255, 255, 255, 0.35); border-radius: 2mm; padding: 1.4mm 3.2mm; text-align: center; flex-shrink: 0; }
    .title-pill-num { font-size: 10.6pt; font-weight: 900; color: #fef08a; line-height: 1.1; }
    .title-pill-lbl { font-size: 5.8pt; text-transform: uppercase; color: #e2e8f0; margin-top: 1px; }
    .kpi-grid { margin-top: 2mm; display: grid; grid-template-columns: 1fr 1fr 1.15fr 0.95fr 1.2fr; gap: 2mm; }
    .kpi-card { border: 0.75pt solid var(--slate-200); border-radius: 2mm; padding: 1.6mm 2.4mm; background: #ffffff; }
    .kpi-card.indigo { background: var(--indigo-soft); border-color: var(--indigo-border); }
    .kpi-card.teal { background: var(--teal-soft); border-color: var(--teal-border); }
    .kpi-card.gold { background: var(--gold-soft); border-color: var(--gold-border); }
    .kpi-card.slate { background: var(--slate-50); border-color: var(--slate-300); }
    .kpi-lbl { font-size: 5.8pt; font-weight: 800; text-transform: uppercase; color: var(--slate-500); }
    .kpi-val { font-size: 9.8pt; font-weight: 900; color: var(--slate); line-height: 1.2; margin-top: 0.3mm; font-variant-numeric: tabular-nums; }
    .kpi-card.teal .kpi-val { color: var(--teal-dark); }
    .kpi-card.gold .kpi-val { color: var(--gold); }
    .kpi-card.indigo .kpi-val { color: var(--indigo); }
    .kpi-sub { font-size: 5.7pt; color: var(--slate-500); margin-top: 0.25mm; }
    .section-head { margin-top: 2.2mm; margin-bottom: 1.1mm; display: flex; justify-content: space-between; align-items: center; border-bottom: 0.9pt solid var(--slate-200); padding-bottom: 0.6mm; }
    .section-title { font-size: 7.9pt; font-weight: 900; text-transform: uppercase; color: var(--teal-dark); }
    .section-note { font-size: 6.1pt; color: var(--slate-500); font-style: italic; }
    table.sc-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.3pt; }
    table.sc-table thead { display: table-header-group; }
    table.sc-table th { background: #1e293b; color: #ffffff; font-weight: 800; font-size: 5.8pt; text-transform: uppercase; padding: 1.4mm 0.9mm; border: 0.5pt solid #0f172a; text-align: center; vertical-align: middle; line-height: 1.12; }
    table.sc-table th.sub-stage { background: #0f766e; border-color: #115e59; }
    table.sc-table th.sub-total { background: #0f172a; border-color: #0f172a; }
    table.sc-table tr { break-inside: avoid; page-break-inside: avoid; }
    table.sc-table tbody tr:nth-child(even) { background: #f8fafc; }
    table.sc-table td { border: 0.45pt solid var(--slate-200); padding: 0.95mm 0.9mm; vertical-align: middle; font-variant-numeric: tabular-nums; }
    .c { text-align: center; } .r { text-align: right; }
    .prod-cell { display: flex; flex-direction: column; align-items: center; gap: 0.5mm; text-align: center; }
    .prod-img { width: 15.5mm; height: 15.5mm; object-fit: cover; border-radius: 1.4mm; border: 0.6pt solid var(--slate-300); background: #f8fafc; }
    .prod-img-empty { width: 15.5mm; height: 15.5mm; display: flex; align-items: center; justify-content: center; border-radius: 1.4mm; border: 0.6pt solid var(--slate-300); background: #f1f5f9; font-weight: 800; font-size: 5.5pt; color: #64748b; }
    .code-badge { display: inline-block; background: var(--slate); color: #ffffff; font-weight: 900; font-size: 5.5pt; padding: 0.25mm 1.1mm; border-radius: 1mm; white-space: nowrap; }
    .lc-id { font-size: 5pt; color: var(--slate-500); font-family: Consolas, monospace; white-space: nowrap; }
    .type-pill { display: inline-block; font-size: 5pt; font-weight: 800; padding: 0.15mm 1mm; border-radius: 99px; white-space: nowrap; }
    .type-pill.tru { background: #ccfbf1; color: #115e59; border: 0.4pt solid #5eead4; }
    .type-pill.tron { background: #fef3c7; color: #92400e; border: 0.4pt solid #fcd34d; }
    .type-pill.quan { background: #e0f2fe; color: #0369a1; border: 0.4pt solid #7dd3fc; }
    .prod-name { font-size: 6.5pt; font-weight: 800; color: var(--slate); line-height: 1.15; }
    .prod-sub { font-size: 5.3pt; color: var(--slate-500); line-height: 1.2; }
    .color-chip-wrap { display: flex; flex-wrap: wrap; gap: 0.7mm; margin-top: 0.7mm; }
    .color-chip { display: inline-flex; align-items: center; gap: 0.7mm; padding: 0.2mm 1.1mm; border-radius: 99px; background: #ffffff; border: 0.45pt solid var(--slate-300); font-size: 5.1pt; font-weight: 700; color: var(--slate-700); line-height: 1.15; }
    .c-cell { display: inline-flex; align-items: center; gap: 1mm; }
    .c-dot { display: inline-block; width: 2.1mm; height: 2.1mm; border-radius: 99px; flex-shrink: 0; border: 0.35pt solid rgba(15, 23, 42, 0.25); }
    .c-dot.light { border: 0.5pt solid #94a3b8; }
    .val-main { font-size: 6.5pt; font-weight: 800; color: var(--slate); white-space: nowrap; }
    .val-main.teal { color: var(--teal-dark); font-size: 7pt; }
    .val-main.zero { color: #94a3b8; font-weight: 600; }
    .val-main.indigo { color: var(--indigo); }
    .val-sub { font-size: 4.9pt; color: var(--slate-500); margin-top: 0.25mm; line-height: 1.15; }
    .val-sub.ok { color: #047857; font-weight: 700; }
    .page-break { page-break-before: always; break-before: page; }
    .avoid-break { break-inside: avoid; page-break-inside: avoid; }
    .summary-grid { margin-top: 2.6mm; display: grid; grid-template-columns: 1fr 1.12fr; gap: 3mm; align-items: start; }
    .sum-box { border: 0.75pt solid var(--slate-300); border-radius: 2mm; overflow: hidden; }
    .sum-box-head { background: #0f766e; color: #ffffff; font-weight: 800; font-size: 6.5pt; text-transform: uppercase; padding: 1.3mm 2.2mm; }
    .sum-box-head.slate { background: #1e293b; }
    .sum-table { width: 100%; border-collapse: collapse; font-size: 6.2pt; }
    .sum-table th { background: var(--slate-100); color: var(--slate-700); font-weight: 800; font-size: 5.7pt; text-transform: uppercase; padding: 1.1mm 1.6mm; border-bottom: 0.6pt solid var(--slate-300); text-align: left; }
    .sum-table th.r, .sum-table td.r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .sum-table th.c, .sum-table td.c { text-align: center; white-space: nowrap; }
    .sum-table td { padding: 1mm 1.6mm; border-bottom: 0.45pt solid var(--slate-200); }
    .sum-table tr.total-row td { background: var(--teal-soft); font-weight: 900; color: var(--teal-dark); border-top: 0.9pt solid var(--teal); border-bottom: none; }
    .pct-bar-wrap { display: inline-block; width: 13mm; height: 2mm; background: var(--slate-200); border-radius: 99px; vertical-align: middle; margin-left: 1mm; overflow: hidden; }
    .pct-bar { height: 100%; background: var(--teal); border-radius: 99px; }
    .sig-grid { margin-top: 2.5mm; display: grid; grid-template-columns: 1fr 1fr; gap: 16mm; padding-top: 1.2mm; border-top: 0.8pt solid var(--slate-200); page-break-inside: avoid; break-inside: avoid; }
    .sig-col { text-align: center; }
    .sig-title { font-size: 6.8pt; font-weight: 900; text-transform: uppercase; color: var(--slate); }
    .sig-sub { font-size: 5.4pt; font-style: italic; color: var(--slate-500); margin-top: 0.2mm; line-height: 1.2; }
    .sig-space { height: 10mm; display: flex; align-items: center; justify-content: center; }
    .stamp-guide { width: 9mm; height: 9mm; border: 0.6pt dashed #cbd5e1; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 4.1pt; color: #94a3b8; text-align: center; line-height: 1.05; }
    .sig-name { font-size: 7pt; font-weight: 800; color: var(--slate); width: 58%; margin: 0 auto; border-top: 0.7pt dotted #94a3b8; padding-top: 0.45mm; }
    .doc-bottom-note { margin-top: 0.8mm; text-align: center; font-size: 5.2pt; color: var(--slate-500); border-top: 0.5pt solid var(--slate-200); padding-top: 0.45mm; }
    table.sc-table.color-table td, table.sc-table.color-table th { padding: 0.34mm 0.65mm !important; font-size: 5.2pt !important; line-height: 1.04 !important; }
    table.sc-table.color-table th { padding: 0.75mm 0.65mm !important; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="doc-header">
      <div class="brand-left">
        <img class="brand-logo" src="${escapeHtml(logoUrl)}" alt="POLOMIMIN Logo" />
        <div>
          <div class="company-name">CÔNG TY TNHH DỆT MAY GIÀU SANG</div>
          <div class="company-sub">Thương hiệu độc quyền: POLOMIMIN® (Số VB: 556672) · MAN PJ® (Số VB: 557116)</div>
          <div class="company-meta">MST: 0318507560 · Hotline / Zalo: 0774 480 916 · Website: mimin.vn · Trụ sở: 13/4E2, Ấp 3, Đường Xuân Thới Sơn 19, Xã Xuân Thới Sơn, TP. Hồ Chí Minh</div>
        </div>
      </div>
      <div class="brand-right">
        <div class="doc-meta-box">
          <div class="doc-no">Số: ${escapeHtml(docNumber)}</div>
          <div class="doc-date">Xuất trực tiếp từ MIMIN ERP: ${escapeHtml(nowDateLabel)}</div>
          <div class="doc-cert">✓ Hợp quy VTRI CR 14526089 · QCVN 01:2017/BCT</div>
        </div>
        <img class="cr-badge" src="${escapeHtml(crBadgeUrl)}" alt="VTRI CR 14526089" />
      </div>
    </div>

    <div class="title-banner">
      <div>
        <div class="title-main">${escapeHtml(titleText)}</div>
        <div class="title-sub">${escapeHtml(subtitleText + customerLine)}</div>
      </div>
      <div class="title-pill">
        <div class="title-pill-num">${String(summary.totalOrders).padStart(2, "0")} MÃ</div>
        <div class="title-pill-lbl">${fmtQty(summary.totalSl)} SẢN PHẨM</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card slate">
        <div class="kpi-lbl">1. Tổng tiền vải chính</div>
        <div class="kpi-val">${fmtMoney(summary.totalTienVai)}</div>
        <div class="kpi-sub">BQ: ${fmtMoney(summary.avgVaiPerSp)}/SP · ${summary.vaiPct}% giá vốn</div>
      </div>
      <div class="kpi-card slate">
        <div class="kpi-lbl">2. Tổng tiền phụ liệu</div>
        <div class="kpi-val">${fmtMoney(summary.totalTienPhuLieu)}</div>
        <div class="kpi-sub">BQ: ${fmtMoney(summary.avgPhuLieuPerSp)}/SP · ${summary.phuLieuPct}% giá vốn</div>
      </div>
      <div class="kpi-card indigo">
        <div class="kpi-lbl">3. Tổng chi phí công đoạn GC</div>
        <div class="kpi-val">${fmtMoney(summary.totalTienGiaCong)}</div>
        <div class="kpi-sub">BQ: ${fmtMoney(summary.avgGiaCongPerSp)}/SP · ${summary.giaCongPct}% giá vốn</div>
      </div>
      <div class="kpi-card slate">
        <div class="kpi-lbl">4. Tổng chi phí cố định</div>
        <div class="kpi-val">${fmtMoney(summary.totalTienCoDinh)}</div>
        <div class="kpi-sub">BQ: ${fmtMoney(summary.avgCoDinhPerSp)}/SP · ${summary.coDinhPct}% giá vốn</div>
      </div>
      <div class="kpi-card teal">
        <div class="kpi-lbl">${hasProfit ? `5. Tổng báo giá (+${summary.profitMarginPct}% LN)` : `5. Tổng giá vốn toàn lô (${summary.totalOrders} mã)`}</div>
        <div class="kpi-val">${fmtMoney(hasProfit ? summary.grandTotalSale : summary.grandTotalCogs)}</div>
        <div class="kpi-sub">BQ chung: <b>${fmtMoney(hasProfit ? summary.avgSalePerSp : summary.avgCogsPerSp)}/SP</b> · ${fmtQty(summary.totalSl)} SP</div>
      </div>
    </div>

    <div class="section-head">
      <div class="section-title">I. Bảng chi tiết giá vốn, màu sắc &amp; đơn giá công đoạn từng mã (${summary.totalOrders} lệnh cắt)</div>
      <div class="section-note">Đơn vị: VNĐ · Tính trực tiếp theo cấu hình vải, phụ liệu, gia công &amp; chi phí cố định ngày ${escapeHtml(nowDateLabel)}</div>
    </div>

    <table class="sc-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:2.6%;">STT</th>
          <th rowspan="2" style="width:8.2%;">Ảnh &amp; Mã SP / Lệnh</th>
          <th rowspan="2" style="width:20%;">Tên SP, Số lượng &amp; Đầy đủ Màu sắc</th>
          <th rowspan="2" style="width:7.2%;">Vải chính / 1 SP</th>
          <th rowspan="2" style="width:6.8%;">Phụ liệu / 1 SP</th>
          <th colspan="4" class="sub-stage" style="width:26.4%;">Đơn giá công đoạn gia công / 1 SP (Theo xưởng)</th>
          <th rowspan="2" class="sub-total" style="width:6.2%;">Tổng GC / 1 SP</th>
          <th rowspan="2" style="width:6.8%;">Chi phí CĐ / 1 SP</th>
          <th rowspan="2" class="sub-stage" style="width:7.4%;">${hasProfit ? "Giá báo / 1 SP" : "Giá vốn / 1 SP"}</th>
          <th rowspan="2" class="sub-total" style="width:8.4%;">${hasProfit ? "Tổng báo giá" : "Tổng vốn lệnh"}</th>
        </tr>
        <tr>
          <th class="sub-stage">Cắt</th>
          <th class="sub-stage">In / Thêu</th>
          <th class="sub-stage">May</th>
          <th class="sub-stage">Khâu HT</th>
        </tr>
      </thead>
      <tbody>${orderRowsHtml}</tbody>
    </table>

    <div class="summary-grid avoid-break">
      <div class="sum-box">
        <div class="sum-box-head">1. Tổng hợp cơ cấu chi phí toàn lô (${summary.totalOrders} mã)</div>
        <table class="sum-table">
          <thead><tr><th>Khoản mục / Công đoạn</th><th class="r">Tổng tiền (VNĐ)</th><th class="r">BQ / 1 SP</th><th class="r">Tỷ trọng</th></tr></thead>
          <tbody>
            ${costCategoryRowsHtml}
            <tr class="total-row"><td>TỔNG GIÁ VỐN ${summary.totalOrders} MÃ (${fmtQty(summary.totalSl)} SP)</td><td class="r">${fmtMoney(summary.grandTotalCogs)}</td><td class="r">${fmtMoney(summary.avgCogsPerSp)}</td><td class="r">100.0%</td></tr>
          </tbody>
        </table>
      </div>

      <div class="sum-box">
        <div class="sum-box-head slate">2. Tổng hợp dự toán chi phí theo xưởng gia công</div>
        <table class="sum-table">
          <thead><tr><th>Đơn vị / Xưởng</th><th>Công đoạn</th><th class="c">Số mã</th><th class="r">Tổng SL</th><th class="r">Tổng tiền (VNĐ)</th></tr></thead>
          <tbody>
            ${workshopRowsHtml}
            <tr class="total-row"><td colspan="3">TỔNG CHI PHÍ GIA CÔNG</td><td class="r">${fmtQty(summary.totalSl)}</td><td class="r">${fmtMoney(summary.totalTienGiaCong)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    ${
      includeColorTable
        ? `
    <div class="page-break"></div>
    <div class="section-head" style="margin-top:0;">
      <div class="section-title">II. Bảng đối chiếu giá vốn chi tiết theo từng màu vải (${summary.totalColorsCount} biến thể màu)</div>
      <div class="section-note">Giá vốn từng màu = (Định mức × Đơn giá vải màu) + Phụ liệu BQ + Gia công + Chi phí cố định</div>
    </div>
    <table class="sc-table color-table">
      <thead>
        <tr>
          <th style="width:8.8%;">Lệnh cắt</th>
          <th style="width:10.5%;">Mã SP</th>
          <th style="width:12.2%;text-align:left;">Màu sắc</th>
          <th style="width:6.2%;">Mã vải</th>
          <th style="width:4.2%;">SL</th>
          <th style="width:5.8%;">ĐM (kg)</th>
          <th style="width:7.2%;">ĐG vải/kg</th>
          <th style="width:6.8%;">Vải / 1 SP</th>
          <th style="width:8.5%;">Tổng tiền vải</th>
          <th style="width:6.3%;">PL BQ/SP</th>
          <th style="width:6.3%;">GC / SP</th>
          <th style="width:5.8%;">CP CĐ/SP</th>
          <th class="sub-stage" style="width:7.2%;">Giá vốn màu/SP</th>
          <th class="sub-total" style="width:8.2%;">Tổng vốn màu</th>
        </tr>
      </thead>
      <tbody>${colorRowsHtml}</tbody>
    </table>`
        : ""
    }

    <div class="sig-grid avoid-break">
      <div class="sig-col">
        <div class="sig-title">NGƯỜI LẬP BẢNG / KẾ TOÁN SẢN XUẤT</div>
        <div class="sig-sub">Đã kiểm tra đơn giá vải, phụ liệu, công đoạn &amp; lệnh cắt (Ký, ghi rõ họ tên)</div>
        <div class="sig-space"><div class="stamp-guide">Ký tên<br/>Xác nhận</div></div>
        <div class="sig-name">Họ và tên: ..................................................</div>
      </div>
      <div class="sig-col">
        <div class="sig-title">DUYỆT BÁO GIÁ · GIÁM ĐỐC CÔNG TY</div>
        <div class="sig-sub"><b>CÔNG TY TNHH DỆT MAY GIÀU SANG</b> · POLOMIMIN® (Ký, ghi rõ họ tên &amp; đóng dấu)</div>
        <div class="sig-space"><div class="stamp-guide">Đóng dấu &amp;<br/>Chữ ký</div></div>
        <div class="sig-name">HỒ MINH SANG</div>
      </div>
    </div>

    <div class="doc-bottom-note">
      Báo giá cơ cấu giá vốn (${summary.totalOrders} mã · ${fmtQty(summary.totalSl)} SP) xuất từ hệ thống <b>MIMIN ERP</b> (${escapeHtml(nowDateLabel)}) · <b>Hotline: 0774 480 916</b>.
    </div>
  </div>
</body>
</html>`;
}
