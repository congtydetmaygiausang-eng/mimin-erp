// ============================================================
// CLIENT-SIDE YARN CARTON LABEL OCR (Tesseract.js ESM CDN)
// Tự động đọc tem thùng sợi (BILLION, Formosa, Hyosung, DTY/FDY/POY...)
// ngay trên trình duyệt — miễn phí 0đ, chạy được cả trên localhost khi
// server chưa cấu hình GEMINI_API_KEY / OPENAI_API_KEY.
// ============================================================

import { findVnFactoryPreset } from "./yarn-lot-metadata";

export interface ParsedYarnLabelItem {
  loaiSoi: string;
  maLoSoi: string;
  soThung: number;
  kgMoiThung: number;
  soKg: number;
  donGia: number;
  vat: number;
  spec?: string;
  machineNo?: string;
  grade?: string;
  qtyPerCarton?: number;
  grossWeight?: number;
  colorCode?: string;
  colorName?: string;
  luster?: string;
  yarnType?: string;
  twist?: string;
  barcode?: string;
  xuatXu?: "viet_nam" | "nhap_khau" | "";
  nhaMay?: string;
  diaChiNhaMay?: string;
  quocGiaNhapKhau?: string;
  formCO?: string;
  soCO?: string;
  soToKhaiHQ?: string;
  soVanDon?: string;
  soContainer?: string;
}

const COUNTRY_NAME_MAP: Record<string, string> = {
  china: "Trung Quốc",
  prc: "Trung Quốc",
  taiwan: "Đài Loan",
  korea: "Hàn Quốc",
  "south korea": "Hàn Quốc",
  india: "Ấn Độ",
  indonesia: "Indonesia",
  thailand: "Thái Lan",
  malaysia: "Malaysia",
  japan: "Nhật Bản",
  turkey: "Thổ Nhĩ Kỳ",
  turkiye: "Thổ Nhĩ Kỳ",
  vietnam: "Việt Nam",
  "viet nam": "Việt Nam",
};

const LUSTER_NORMALIZE: Record<string, string> = {
  SD: "SD",
  SEMIDULL: "SD",
  "SEMI-DULL": "SD",
  "SEMI DULL": "SD",
  FD: "FD",
  FULLDULL: "FD",
  "FULL-DULL": "FD",
  "FULL DULL": "FD",
  BR: "BR",
  BRIGHT: "BR",
  CD: "CD",
};

const VN_FACTORY_KEYWORDS: Array<{ pattern: RegExp; presetKey: string }> = [
  { pattern: /\bBILLION\b|BACH\s*LONG|PHUOC\s*DONG/i, presetKey: "billion" },
  { pattern: /\bFORMOSA\b|\bFIC\b/i, presetKey: "formosa" },
  { pattern: /\bHYOSUNG\b/i, presetKey: "hyosung" },
  { pattern: /FAR\s*EASTERN|POLYTEX/i, presetKey: "polytex" },
  { pattern: /\bCENTURY\b|THE\s*KY/i, presetKey: "century" },
  { pattern: /\bTEXHONG\b|NGAN\s*LONG|HAI\s*HA/i, presetKey: "texhong" },
  { pattern: /PHU\s*BAI|VINATEX/i, presetKey: "phubai" },
];

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d");
}

function parseNumberToken(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeOcrText(rawText: string): string {
  return String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/[|[\]{}—–_]+/g, " ")
    .replace(/[‘’`´]/g, "'")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function detectYarnFamily(text: string): string {
  if (/POLYESTER\s+TEXTURED\s+YARN\s*\(?\s*DTY\s*\)?/i.test(text)) {
    return "Polyester Textured Yarn (DTY)";
  }
  if (/POLYESTER\s+.*?\bDTY\b/i.test(text)) return "Polyester DTY";
  if (/POLYESTER\s+.*?\bFDY\b/i.test(text)) return "Polyester FDY";
  if (/POLYESTER\s+.*?\bPOY\b/i.test(text)) return "Polyester POY";
  if (/\bDTY\b/i.test(text)) return "Sợi DTY";
  if (/\bFDY\b/i.test(text)) return "Sợi FDY";
  if (/\bPOY\b/i.test(text)) return "Sợi POY";
  if (/\bNYLON\b/i.test(text)) return "Nylon";
  if (/\bSPANDEX\b/i.test(text)) return "Spandex";
  if (/\bCOTTON\b/i.test(text)) return "Cotton";
  if (/\bCVC\b/i.test(text)) return "CVC";
  if (/\bTC\b/i.test(text)) return "TC";
  return "";
}

/**
 * Phân tích văn bản OCR từ tem thùng sợi (ví dụ tem BILLION, Formosa, Hyosung, tem nhập khẩu)
 * thành dữ liệu cấu trúc đầy đủ để tự điền vào form Nhập kho Sợi.
 */
export function parseYarnLabelOcrText(rawText: string): ParsedYarnLabelItem | null {
  const cleaned = normalizeOcrText(rawText);
  if (!cleaned) return null;
  const ascii = stripDiacritics(cleaned);

  // SPEC. (167dtex/144f, 150D/144F, 75D/72F...)
  const specLabeled = cleaned.match(
    /\bSPEC\.?\s*[:#]?\s*(\d{2,4}\s*(?:dtex|DTEX|d|D)\s*\/\s*\d{1,4}\s*[fF]?)/i
  );
  const specStandalone = cleaned.match(
    /\b(\d{2,4}\s*(?:dtex|DTEX|D)\s*\/\s*\d{1,4}\s*[fF]?)\b/
  );
  const spec = (specLabeled?.[1] || specStandalone?.[1] || "").replace(/\s+/g, "");

  // Machine No. (B813...)
  const machineMatch = cleaned.match(
    /\bMachine\s*No\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-]{1,11})/i
  );
  const machineNo = machineMatch?.[1] ? machineMatch[1].trim().toUpperCase() : "";

  // LOT NO. (19S0580W...) — strip accidental leading "ID"
  const lotMatch = cleaned.match(
    /\bLOT\s*(?:NO\.?|NUM\.?)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-]{3,19})/i
  );
  const maLoSoi = (lotMatch?.[1] || "")
    .trim()
    .toUpperCase()
    .replace(/^ID[\s-]*(?=[A-Z0-9])/i, "");

  // GRADE (AA, A, B, C)
  const gradeMatch = cleaned.match(/\bGRADE\s*[:#]?\s*(AA|A|B|C)\b/i);
  const grade = gradeMatch?.[1] ? gradeMatch[1].toUpperCase() : "";

  // Q'TY (số ống/thùng)
  const qtyMatch = cleaned.match(/\bQ['"]?TY\.?\s*[:#]?\s*(\d{1,3})\b/i);
  const qtyPerCarton = qtyMatch?.[1] ? Math.round(Number(qtyMatch[1])) : 0;

  // N.WT & G.WT
  const nwtMatch = cleaned.match(
    /\bN\.?\s*W\.?T\.?\s*[:#]?\s*(\d+(?:[.,]\d+)?)/i
  );
  const gwtMatch = cleaned.match(
    /\bG\.?\s*W\.?T\.?\s*[:#]?\s*(\d+(?:[.,]\d+)?)/i
  );
  const kgMoiThung = parseNumberToken(nwtMatch?.[1]);
  const grossWeight = parseNumberToken(gwtMatch?.[1]);

  // COLOR# (Pantone / TCX) & COLOR (name)
  const colorCodeMatch = cleaned.match(
    /\bCOLOR\s*#\s*[:.]?\s*([A-Z0-9][A-Z0-9\-]{2,23})/i
  );
  const colorCode = colorCodeMatch?.[1] ? colorCodeMatch[1].trim().toUpperCase() : "";

  const colorNameMatch = cleaned.match(
    /\bCOLOR(?!\s*#)\s*[:.]?\s*([A-Z][A-Z0-9 \-]{1,28}?)(?=\s*(?:\n|G\.?\s*W\.?T|LUSTER|TYPE|TWIS|$))/i
  );
  const colorName = colorNameMatch?.[1]
    ? colorNameMatch[1].replace(/\s+/g, " ").trim().toUpperCase()
    : "";

  // LUSTER (SD, FD, BR, CD)
  const lusterMatch = cleaned.match(
    /\bLUSTER\s*[:#]?\s*(SEMI[\s-]*DULL|FULL[\s-]*DULL|BRIGHT|SD|FD|BR|CD)\b/i
  );
  const rawLuster = (lusterMatch?.[1] || "").trim().toUpperCase();
  const luster = LUSTER_NORMALIZE[rawLuster] || rawLuster;

  // TYPE (SIS, NIM, SIM, HIM, AIR, DTY, FDY, POY)
  const typeMatch = cleaned.match(
    /\bTYPE\s*[:#]?\s*(SIS|NIM|SIM|HIM|AIR|DTY|FDY|POY)\b/i
  );
  const yarnType = typeMatch?.[1] ? typeMatch[1].toUpperCase() : "";

  // TWIS / TWIST (S+Z, S, Z)
  const twistMatch = cleaned.match(/\bTWIS(?:T)?\.?\s*[:#]?\s*(S\+Z|S|Z)\b/i);
  const twist = twistMatch?.[1] ? twistMatch[1].toUpperCase() : "";

  // Barcode (12..20 digits)
  const barcodeMatch = cleaned.match(/\b(\d{12,20})\b/);
  const barcode = barcodeMatch?.[1] || "";

  // Origin & Factory matching
  let xuatXu: "viet_nam" | "nhap_khau" | "" = "";
  let nhaMay = "";
  let diaChiNhaMay = "";
  let quocGiaNhapKhau = "";

  for (const kw of VN_FACTORY_KEYWORDS) {
    if (kw.pattern.test(ascii)) {
      const preset = findVnFactoryPreset(kw.presetKey);
      if (preset) {
        xuatXu = "viet_nam";
        nhaMay = preset.name;
        diaChiNhaMay = preset.address;
        break;
      }
    }
  }

  if (!xuatXu) {
    const madeInMatch = ascii.match(
      /\bMADE\s+IN\s+(SOUTH\s+KOREA|VIET\s*NAM|CHINA|PRC|TAIWAN|KOREA|INDIA|INDONESIA|THAILAND|MALAYSIA|JAPAN|TURKEY|TURKIYE)\b/i
    );
    if (madeInMatch?.[1]) {
      const rawCountry = madeInMatch[1].replace(/\s+/g, " ").toLowerCase();
      const mapped = COUNTRY_NAME_MAP[rawCountry] || "";
      if (mapped === "Việt Nam") {
        xuatXu = "viet_nam";
      } else if (mapped) {
        xuatXu = "nhap_khau";
        quocGiaNhapKhau = mapped;
      }
    }
  }

  const family = detectYarnFamily(cleaned);
  const loaiSoi = [family, spec].filter(Boolean).join(" ").trim();

  if (!loaiSoi && !maLoSoi && !spec && kgMoiThung <= 0 && !barcode) {
    return null;
  }

  return {
    loaiSoi,
    maLoSoi,
    soThung: kgMoiThung > 0 ? 1 : 0,
    kgMoiThung,
    soKg: kgMoiThung,
    donGia: 0,
    vat: 8,
    spec,
    machineNo,
    grade,
    qtyPerCarton,
    grossWeight,
    colorCode,
    colorName,
    luster,
    yarnType,
    twist,
    barcode,
    xuatXu,
    nhaMay,
    diaChiNhaMay,
    quocGiaNhapKhau,
  };
}

interface TesseractWorkerLike {
  recognize: (image: string) => Promise<{ data?: { text?: string } }>;
}

interface TesseractModuleLike {
  createWorker: (
    langs?: string,
    oem?: number,
    options?: {
      workerPath?: string;
      logger?: (msg: { status?: string; progress?: number }) => void;
    }
  ) => Promise<TesseractWorkerLike>;
}

const TESSERACT_CDN_URL =
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";
const TESSERACT_WORKER_URL =
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js";

let cachedWorkerPromise: Promise<TesseractWorkerLike> | null = null;

function loadRemoteTesseract(): Promise<TesseractModuleLike> {
  const importer = new Function("u", "return import(u)") as (
    url: string
  ) => Promise<TesseractModuleLike>;
  return importer(TESSERACT_CDN_URL);
}

async function preprocessLabelImage(imageDataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(imageDataUrl);
    img.onload = () => {
      try {
        const maxSide = Math.max(img.width, img.height);
        const targetMax = maxSide < 1200 ? 1400 : Math.min(1800, maxSide);
        const scale = targetMax / Math.max(1, maxSide);
        const w = Math.max(32, Math.round(img.width * scale));
        const h = Math.max(32, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(imageDataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        let minLum = 255;
        let maxLum = 0;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (lum < minLum) minLum = lum;
          if (lum > maxLum) maxLum = lum;
        }
        const span = Math.max(20, maxLum - minLum);
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const norm = Math.max(0, Math.min(255, ((lum - minLum) / span) * 255));
          // Light contrast boost so printed black text stands out sharply on thermal stickers
          const contrasted = norm > 185 ? 255 : norm < 85 ? 0 : Math.round(norm);
          d[i] = contrasted;
          d[i + 1] = contrasted;
          d[i + 2] = contrasted;
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(imageDataUrl);
      }
    };
    img.src = imageDataUrl;
  });
}

async function getOrInitTesseractWorker(
  onProgress?: (pct: number) => void
): Promise<TesseractWorkerLike> {
  if (cachedWorkerPromise) return cachedWorkerPromise;
  cachedWorkerPromise = (async () => {
    const mod = await loadRemoteTesseract();
    const createFn =
      mod.createWorker ||
      (mod as unknown as { default?: TesseractModuleLike }).default?.createWorker;
    if (!createFn) {
      throw new Error("Không tải được Tesseract OCR.");
    }
    return createFn("eng", 1, {
      workerPath: TESSERACT_WORKER_URL,
      logger: (m) => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          onProgress?.(Math.round(m.progress * 100));
        }
      },
    });
  })().catch((err) => {
    cachedWorkerPromise = null;
    throw err;
  });
  return cachedWorkerPromise;
}

/**
 * Đọc tem thùng sợi trực tiếp trên trình duyệt bằng Tesseract.js OCR (0đ, không cần API Key server).
 */
export async function recognizeYarnLabelInBrowser(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<ParsedYarnLabelItem | null> {
  if (typeof window === "undefined") return null;
  const preprocessed = await preprocessLabelImage(imageDataUrl);
  const worker = await getOrInitTesseractWorker(onProgress);
  const result = await worker.recognize(preprocessed);
  const rawText = result?.data?.text || "";
  return parseYarnLabelOcrText(rawText);
}
