// ============================================================
// METADATA LÔ SỢI: THÔNG SỐ TEM THÙNG & XUẤT XỨ (VIỆT NAM / NHẬP KHẨU)
// Lưu trữ an toàn trong cột `ghi_chu` (dưới dạng tóm tắt dễ đọc + tag
// `[YARN_META:{...}]`) và `mau_sac` của bảng `kho` / `giao_dich_kho`,
// không yêu cầu sửa schema SQL trên Supabase.
// ============================================================

export type YarnOriginType = "viet_nam" | "nhap_khau";

export interface YarnLotTechnicalSpecs {
  spec: string; // VD: 167dtex/144f
  machineNo: string; // VD: B813
  grade: string; // VD: AA, A, B, C
  qtyPerCarton: number; // Số ống/thùng (Q'TY), VD: 6
  grossWeight: number; // Trọng lượng cả bì (G.WT kg), VD: 38.44
  colorCode: string; // Mã màu Pantone/TCX (COLOR#), VD: 11-1001TCX
  colorName: string; // Tên màu (COLOR), VD: RAW WHITE
  luster: string; // Độ bóng (LUSTER), VD: SD, FD, BR, CD
  yarnType: string; // Độ đan (TYPE), VD: SIS, NIM, SIM, HIM, AIR
  twist: string; // Chiều xoắn (TWIS), VD: S, Z, S+Z
  barcode: string; // Mã vạch trên tem, VD: 240607518723981
}

export interface YarnOriginInfo {
  xuatXu: YarnOriginType;
  // Sản xuất tại Việt Nam
  nhaMayVN: string;
  diaChiNhaMayVN: string;
  soCoa: string;
  // Nhập khẩu
  quocGiaNhapKhau: string;
  nhaMayNuocNgoai: string;
  formCO: string;
  soCO: string;
  soToKhaiHQ: string;
  ngayThongQuan: string; // ISO YYYY-MM-DD
  soVanDon: string;
  soContainer: string;
  donViNhapKhau: string;
}

export interface YarnLotMetadata {
  specs: YarnLotTechnicalSpecs;
  origin: YarnOriginInfo;
}

export interface VnYarnFactoryPreset {
  id: string;
  name: string;
  shortName: string;
  address: string;
}

export const VN_YARN_FACTORIES: VnYarnFactoryPreset[] = [
  {
    id: "billion",
    name: "Billion Industrial Vietnam (Bách Long)",
    shortName: "BILLION",
    address: "Đường N14, KCN Phước Đông, Gò Dầu, Tây Ninh",
  },
  {
    id: "formosa",
    name: "Formosa Industries Corporation (FIC)",
    shortName: "FORMOSA",
    address: "KCN Nhơn Trạch 3, Đồng Nai",
  },
  {
    id: "hyosung",
    name: "Hyosung Vietnam",
    shortName: "HYOSUNG",
    address: "KCN Nhơn Trạch 5, Đồng Nai",
  },
  {
    id: "polytex",
    name: "Polytex Far Eastern Vietnam",
    shortName: "FAR EASTERN",
    address: "KCN Bàu Bàng, Bình Dương",
  },
  {
    id: "century",
    name: "Công ty CP Sợi Thế Kỷ (Century)",
    shortName: "THẾ KỶ",
    address: "KCN Tây Bắc Củ Chi, TP.HCM / KCN Trảng Bàng, Tây Ninh",
  },
  {
    id: "texhong",
    name: "Texhong Ngân Long / Hải Hà",
    shortName: "TEXHONG",
    address: "KCN Hải Yên / KCN Texhong Hải Hà, Quảng Ninh",
  },
  {
    id: "phubai",
    name: "Sợi Phú Bài / Vinatex",
    shortName: "PHÚ BÀI",
    address: "KCN Phú Bài, Thừa Thiên Huế",
  },
];

export const IMPORT_COUNTRIES: string[] = [
  "Trung Quốc",
  "Đài Loan",
  "Hàn Quốc",
  "Ấn Độ",
  "Indonesia",
  "Thái Lan",
  "Malaysia",
  "Nhật Bản",
  "Thổ Nhĩ Kỳ",
  "Khác",
];

export const CO_FORM_OPTIONS: string[] = [
  "Form E (Trung Quốc - ACFTA)",
  "Form D (ASEAN - ATIGA)",
  "Form AK / VK (Hàn Quốc)",
  "Form AI (Ấn Độ)",
  "Form AJ / VJ (Nhật Bản)",
  "Form B (Không ưu đãi)",
  "Chưa có / Không yêu cầu",
];

export const YARN_GRADES: string[] = ["AA", "A", "B", "C"];
export const YARN_LUSTERS: string[] = ["SD", "FD", "BR", "CD"];
export const YARN_TYPES: string[] = ["SIS", "NIM", "SIM", "HIM", "AIR"];
export const YARN_TWISTS: string[] = ["S", "Z", "S+Z", "Không xoắn"];

const YARN_META_REGEX = /\[YARN_META:(\{[\s\S]*?\})\]/;

function normalizeAscii(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export function createDefaultYarnLotMetadata(): YarnLotMetadata {
  return {
    specs: {
      spec: "",
      machineNo: "",
      grade: "",
      qtyPerCarton: 0,
      grossWeight: 0,
      colorCode: "",
      colorName: "",
      luster: "",
      yarnType: "",
      twist: "",
      barcode: "",
    },
    origin: {
      xuatXu: "viet_nam",
      nhaMayVN: "",
      diaChiNhaMayVN: "",
      soCoa: "",
      quocGiaNhapKhau: "",
      nhaMayNuocNgoai: "",
      formCO: "",
      soCO: "",
      soToKhaiHQ: "",
      ngayThongQuan: "",
      soVanDon: "",
      soContainer: "",
      donViNhapKhau: "",
    },
  };
}

export function findVnFactoryPreset(nameOrId: string): VnYarnFactoryPreset | undefined {
  const key = normalizeAscii(nameOrId);
  if (!key) return undefined;
  return VN_YARN_FACTORIES.find((p) => {
    const pId = normalizeAscii(p.id);
    const pShort = normalizeAscii(p.shortName);
    const pName = normalizeAscii(p.name);
    return (
      key === pId ||
      key === pShort ||
      key === pName ||
      pName.includes(key) ||
      key.includes(pShort) ||
      key.includes(pId)
    );
  });
}

export function formatYarnColorLabel(specs: YarnLotTechnicalSpecs): string {
  const name = specs.colorName.trim();
  const code = specs.colorCode.trim();
  if (name && code) return `${name} (${code})`;
  return name || code;
}

export function formatYarnOriginLabel(origin: YarnOriginInfo): string {
  if (origin.xuatXu === "nhap_khau") {
    const country = origin.quocGiaNhapKhau.trim();
    const mill = origin.nhaMayNuocNgoai.trim();
    const head = country
      ? `Nhập khẩu (${country})${mill ? ` — ${mill}` : ""}`
      : mill
        ? `Nhập khẩu — ${mill}`
        : "";
    const parts: string[] = [];
    if (head) parts.push(head);
    const coStr = [origin.formCO.trim(), origin.soCO.trim()].filter(Boolean).join(" ");
    if (coStr) parts.push(`C/O: ${coStr}`);
    if (origin.soToKhaiHQ.trim()) {
      parts.push(
        `TKHQ: ${origin.soToKhaiHQ.trim()}${origin.ngayThongQuan.trim() ? ` (${origin.ngayThongQuan.trim()})` : ""}`
      );
    }
    if (origin.soVanDon.trim()) parts.push(`B/L: ${origin.soVanDon.trim()}`);
    if (origin.soContainer.trim()) parts.push(`Cont: ${origin.soContainer.trim()}`);
    if (origin.donViNhapKhau.trim()) parts.push(`ĐVNK: ${origin.donViNhapKhau.trim()}`);
    return parts.join(" · ");
  }

  const factory = origin.nhaMayVN.trim();
  const addr = origin.diaChiNhaMayVN.trim();
  const parts: string[] = [];
  if (factory || addr) {
    const main = factory
      ? `Việt Nam — ${factory}${addr ? ` (${addr})` : ""}`
      : `Việt Nam (${addr})`;
    parts.push(main);
  }
  if (origin.soCoa.trim()) parts.push(`COA: ${origin.soCoa.trim()}`);
  return parts.join(" · ");
}

export function formatYarnOriginShortBadge(origin: YarnOriginInfo): string {
  if (origin.xuatXu === "nhap_khau") {
    const country = origin.quocGiaNhapKhau.trim();
    const mill = origin.nhaMayNuocNgoai.trim();
    if (country && mill) return `NK · ${country} · ${mill}`;
    if (country) return `NK · ${country}`;
    if (mill) return `NK · ${mill}`;
    return "Nhập khẩu";
  }
  const factory = origin.nhaMayVN.trim();
  if (factory) return `VN · ${factory}`;
  return "";
}

export function formatYarnSpecsChips(specs: YarnLotTechnicalSpecs): string[] {
  const chips: string[] = [];
  if (specs.spec.trim()) chips.push(`SPEC: ${specs.spec.trim()}`);
  if (specs.grade.trim()) chips.push(`Grade: ${specs.grade.trim()}`);
  if (specs.machineNo.trim()) chips.push(`Máy: ${specs.machineNo.trim()}`);
  if (specs.luster.trim()) chips.push(`Luster: ${specs.luster.trim()}`);
  if (specs.yarnType.trim()) chips.push(`Type: ${specs.yarnType.trim()}`);
  if (specs.twist.trim()) chips.push(`Twist: ${specs.twist.trim()}`);
  const colorLabel = formatYarnColorLabel(specs);
  if (colorLabel) chips.push(`Màu: ${colorLabel}`);
  if (Number(specs.qtyPerCarton) > 0) chips.push(`${Number(specs.qtyPerCarton)} ống/thùng`);
  if (Number(specs.grossWeight) > 0) chips.push(`G.WT: ${Number(specs.grossWeight)}kg`);
  if (specs.barcode.trim()) chips.push(`Barcode: ${specs.barcode.trim()}`);
  return chips;
}

function compactObject(obj: Record<string, string | number>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number") {
      if (Number.isFinite(v) && v > 0) out[k] = v;
    } else if (typeof v === "string" && v.trim().length > 0) {
      out[k] = v.trim();
    }
  }
  return out;
}

function hasAnyMetaContent(meta: YarnLotMetadata): boolean {
  const specsChips = formatYarnSpecsChips(meta.specs);
  const originLabel = formatYarnOriginLabel(meta.origin);
  return specsChips.length > 0 || originLabel.length > 0;
}

export function buildYarnLotNoteWithMeta(
  baseNotes: string[],
  meta: YarnLotMetadata
): string {
  const cleanBase = baseNotes.map((s) => String(s || "").trim()).filter(Boolean);
  const originLabel = formatYarnOriginLabel(meta.origin);
  const specChips = formatYarnSpecsChips(meta.specs);

  const humanParts = [...cleanBase];
  if (originLabel) humanParts.push(`Xuất xứ: ${originLabel}`);
  if (specChips.length > 0) humanParts.push(specChips.join(" · "));

  if (!hasAnyMetaContent(meta)) {
    return humanParts.join(" | ");
  }

  const compactSpecs = compactObject({
    spec: meta.specs.spec,
    machineNo: meta.specs.machineNo,
    grade: meta.specs.grade,
    qtyPerCarton: meta.specs.qtyPerCarton,
    grossWeight: meta.specs.grossWeight,
    colorCode: meta.specs.colorCode,
    colorName: meta.specs.colorName,
    luster: meta.specs.luster,
    yarnType: meta.specs.yarnType,
    twist: meta.specs.twist,
    barcode: meta.specs.barcode,
  });

  const compactOrigin = compactObject(
    meta.origin.xuatXu === "nhap_khau"
      ? {
          xuatXu: "nhap_khau",
          quocGiaNhapKhau: meta.origin.quocGiaNhapKhau,
          nhaMayNuocNgoai: meta.origin.nhaMayNuocNgoai,
          formCO: meta.origin.formCO,
          soCO: meta.origin.soCO,
          soToKhaiHQ: meta.origin.soToKhaiHQ,
          ngayThongQuan: meta.origin.ngayThongQuan,
          soVanDon: meta.origin.soVanDon,
          soContainer: meta.origin.soContainer,
          donViNhapKhau: meta.origin.donViNhapKhau,
        }
      : {
          xuatXu: "viet_nam",
          nhaMayVN: meta.origin.nhaMayVN,
          diaChiNhaMayVN: meta.origin.diaChiNhaMayVN,
          soCoa: meta.origin.soCoa,
        }
  );

  const tagJson = JSON.stringify({ s: compactSpecs, o: compactOrigin });
  return [...humanParts, `[YARN_META:${tagJson}]`].filter(Boolean).join(" | ");
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asNum(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function parseYarnLotMeta(ghiChu?: string | null): YarnLotMetadata | null {
  if (!ghiChu) return null;
  const match = String(ghiChu).match(YARN_META_REGEX);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      s?: Record<string, unknown>;
      o?: Record<string, unknown>;
    };
    if (!parsed || typeof parsed !== "object") return null;
    const base = createDefaultYarnLotMetadata();
    const s = parsed.s && typeof parsed.s === "object" ? parsed.s : {};
    const o = parsed.o && typeof parsed.o === "object" ? parsed.o : {};

    base.specs = {
      spec: asStr(s.spec),
      machineNo: asStr(s.machineNo),
      grade: asStr(s.grade),
      qtyPerCarton: asNum(s.qtyPerCarton),
      grossWeight: asNum(s.grossWeight),
      colorCode: asStr(s.colorCode),
      colorName: asStr(s.colorName),
      luster: asStr(s.luster),
      yarnType: asStr(s.yarnType),
      twist: asStr(s.twist),
      barcode: asStr(s.barcode),
    };

    const rawXuatXu = asStr(o.xuatXu);
    base.origin = {
      xuatXu: rawXuatXu === "nhap_khau" ? "nhap_khau" : "viet_nam",
      nhaMayVN: asStr(o.nhaMayVN),
      diaChiNhaMayVN: asStr(o.diaChiNhaMayVN),
      soCoa: asStr(o.soCoa),
      quocGiaNhapKhau: asStr(o.quocGiaNhapKhau),
      nhaMayNuocNgoai: asStr(o.nhaMayNuocNgoai),
      formCO: asStr(o.formCO),
      soCO: asStr(o.soCO),
      soToKhaiHQ: asStr(o.soToKhaiHQ),
      ngayThongQuan: asStr(o.ngayThongQuan),
      soVanDon: asStr(o.soVanDon),
      soContainer: asStr(o.soContainer),
      donViNhapKhau: asStr(o.donViNhapKhau),
    };
    return base;
  } catch {
    return null;
  }
}

export function stripYarnMetaTag(ghiChu?: string | null): string {
  if (!ghiChu) return "";
  return String(ghiChu)
    .replace(YARN_META_REGEX, "")
    .replace(/\s*\|\s*$/, "")
    .replace(/^\s*\|\s*/, "")
    .replace(/\s*\|\s*\|\s*/g, " | ")
    .trim();
}
