import { NextResponse } from "next/server";

export interface ParsedYarnReceiptItem {
  loaiSoi: string;
  maLoSoi: string;
  soThung: number;
  kgMoiThung: number;
  soKg: number;
  donGia: number;
  vat: number;
  // Thông số tem thùng sợi (optional)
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
  // Xuất xứ (optional)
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

export interface ParsedYarnReceiptResult {
  nccName: string;
  soPhieu: string;
  ngayPhieu: string;
  items: ParsedYarnReceiptItem[];
}

const EXTRACTION_PROMPT = `Bạn là AI đọc phiếu giao nhận / hóa đơn nhập sợi HOẶC TEM THÙNG SỢI (yarn carton label) ngành dệt may Việt Nam.
Hãy đọc kỹ hình ảnh đính kèm và TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không bọc markdown, không giải thích thêm) theo cấu trúc sau:
{
  "nccName": "tên nhà cung cấp nếu thấy trên phiếu, không thấy thì để chuỗi rỗng",
  "soPhieu": "số phiếu / số hóa đơn nếu thấy",
  "ngayPhieu": "YYYY-MM-DD nếu thấy, không thấy để rỗng",
  "items": [
    {
      "loaiSoi": "tên loại sợi, ví dụ Polyester Textured Yarn (DTY) 167dtex/144f",
      "maLoSoi": "mã lô / LOT NO. / SKU sợi nếu thấy, không thấy thì để rỗng",
      "soThung": 0,
      "kgMoiThung": 0,
      "soKg": 0,
      "donGia": 0,
      "vat": 8,
      "spec": "ví dụ 167dtex/144f hoặc 150D/144F",
      "machineNo": "ví dụ B813",
      "grade": "AA, A, B hoặc C",
      "qtyPerCarton": 0,
      "grossWeight": 0,
      "colorCode": "mã màu ví dụ 11-1001TCX",
      "colorName": "tên màu ví dụ RAW WHITE",
      "luster": "SD, FD, BR hoặc CD",
      "yarnType": "SIS, NIM, SIM, HIM hoặc AIR",
      "twist": "S, Z hoặc S+Z",
      "barcode": "dãy số dưới mã vạch nếu có",
      "xuatXu": "viet_nam nếu thấy nhà máy/KCN Việt Nam (như BILLION, KCN Phước Đông, Formosa, Hyosung...), nhap_khau nếu thấy Made in China/Taiwan/Korea... hoặc số tờ khai/C/O, không rõ thì để chuỗi rỗng",
      "nhaMay": "tên hãng/nhà máy sản xuất in trên tem (ví dụ BILLION)",
      "diaChiNhaMay": "địa chỉ/KCN in trên thùng nếu thấy (ví dụ Đường N14, KCN Phước Đông)",
      "quocGiaNhapKhau": "tên quốc gia nếu nhập khẩu",
      "formCO": "Form E / Form D / Form AK... nếu thấy",
      "soCO": "số C/O nếu thấy",
      "soToKhaiHQ": "số tờ khai hải quan nếu thấy",
      "soVanDon": "số vận đơn B/L nếu thấy",
      "soContainer": "số container nếu thấy"
    }
  ]
}
Quy tắc:
- Nếu ảnh là TEM THÙNG SỢI (có các ô SPEC., LOT NO., Machine No., GRADE, Q'TY, N.WT, G.WT, COLOR#, COLOR, LUSTER, TYPE, TWIS, mã vạch): đặt loaiSoi kết hợp tên sợi + SPEC (ví dụ "Polyester Textured Yarn (DTY) 167dtex/144f"), kgMoiThung = N.WT, soThung = 1 (nếu không ghi tổng số thùng), soKg = N.WT, grossWeight = G.WT, qtyPerCarton = Q'TY (số ống/thùng). Nếu thấy chữ BILLION trên tem thì đặt xuatXu = "viet_nam", nhaMay = "BILLION".
- Nếu chỉ có tổng số kg mà không tách thùng/kg mỗi thùng thì điền soKg đúng tổng kg, soThung=0, kgMoiThung=0.
- Nếu có số thùng và kg/thùng mà thiếu soKg thì tự tính soKg = soThung * kgMoiThung.
- Với mã lô (maLoSoi): CHỈ lấy phần mã LOT thực tế, BỎ tiền tố "ID" ở đầu nếu có (ví dụ "ID17001D1" -> "17001D1").
- Đơn giá (donGia) là số nguyên VNĐ/kg (bỏ dấu chấm/phẩy phân cách nghìn). Phiếu giao nhận sợi và tem thùng thường KHÔNG có đơn giá: TUYỆT ĐỐI KHÔNG lấy số kg (soKg), số thùng, kg/thùng, barcode hay mã số điền vào donGia. Chỉ điền donGia khi thấy cột "Đơn giá / Giá / Unit Price" rõ ràng (thường từ 10.000 VNĐ/kg trở lên). Nếu không thấy thì BẮT BUỘC để donGia = 0.
- Nếu không thấy VAT thì mặc định vat = 8.
- Tách riêng từng dòng loại sợi / mã lô thành từng phần tử trong mảng items.`;

function stripBase64Prefix(raw: string, fallbackMime = "image/jpeg"): { base64: string; mimeType: string } {
  const trimmed = String(raw || "").trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1] || fallbackMime, base64: match[2] };
  }
  return { mimeType: fallbackMime, base64: trimmed };
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const cleaned = String(v ?? "")
    .replace(/[^\d.,-]/g, "")
    .replace(/,/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeParsedJson(rawText: string): ParsedYarnReceiptResult | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Partial<ParsedYarnReceiptResult>;
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items: ParsedYarnReceiptItem[] = rawItems
    .map((it) => {
      const soThung = Math.max(0, toNum(it?.soThung, 0));
      const kgMoiThung = Math.max(0, toNum(it?.kgMoiThung, 0));
      let soKg = Math.max(0, toNum(it?.soKg, 0));
      if (soKg <= 0 && soThung > 0 && kgMoiThung > 0) {
        soKg = Math.round(soThung * kgMoiThung * 1000) / 1000;
      }
      let donGia = Math.max(0, Math.round(toNum(it?.donGia, 0)));
      // Chặn trường hợp AI nhầm số kg hoặc số nhỏ không phải đơn giá sợi VNĐ/kg
      if (donGia > 0 && (Math.abs(donGia - soKg) < 0.01 || donGia < 5000)) {
        donGia = 0;
      }
      const maLoSoiClean = String(it?.maLoSoi || "")
        .trim()
        .replace(/^ID[\s-]*(?=[A-Z0-9])/i, "");
      const rawXuatXu = String(it?.xuatXu || "").trim().toLowerCase();
      const xuatXu: "viet_nam" | "nhap_khau" | "" =
        rawXuatXu === "viet_nam" || rawXuatXu === "vietnam"
          ? "viet_nam"
          : rawXuatXu === "nhap_khau" || rawXuatXu === "import"
            ? "nhap_khau"
            : "";
      return {
        loaiSoi: String(it?.loaiSoi || "").trim(),
        maLoSoi: maLoSoiClean,
        soThung,
        kgMoiThung,
        soKg,
        donGia,
        vat: Math.min(100, Math.max(0, toNum(it?.vat, 8))),
        spec: String(it?.spec || "").trim(),
        machineNo: String(it?.machineNo || "").trim().toUpperCase(),
        grade: String(it?.grade || "").trim().toUpperCase(),
        qtyPerCarton: Math.max(0, Math.round(toNum(it?.qtyPerCarton, 0))),
        grossWeight: Math.max(0, toNum(it?.grossWeight, 0)),
        colorCode: String(it?.colorCode || "").trim().toUpperCase(),
        colorName: String(it?.colorName || "").trim().toUpperCase(),
        luster: String(it?.luster || "").trim().toUpperCase(),
        yarnType: String(it?.yarnType || "").trim().toUpperCase(),
        twist: String(it?.twist || "").trim().toUpperCase(),
        barcode: String(it?.barcode || "").trim(),
        xuatXu,
        nhaMay: String(it?.nhaMay || "").trim(),
        diaChiNhaMay: String(it?.diaChiNhaMay || "").trim(),
        quocGiaNhapKhau: String(it?.quocGiaNhapKhau || "").trim(),
        formCO: String(it?.formCO || "").trim(),
        soCO: String(it?.soCO || "").trim(),
        soToKhaiHQ: String(it?.soToKhaiHQ || "").trim(),
        soVanDon: String(it?.soVanDon || "").trim(),
        soContainer: String(it?.soContainer || "").trim(),
      };
    })
    .filter((it) => it.loaiSoi || it.maLoSoi || it.soKg > 0 || it.soThung > 0);

  if (items.length === 0) return null;
  return {
    nccName: String(parsed.nccName || "").trim(),
    soPhieu: String(parsed.soPhieu || "").trim(),
    ngayPhieu: String(parsed.ngayPhieu || "").trim(),
    items,
  };
}

async function callGemini(base64: string, mimeType: string, apiKey: string): Promise<ParsedYarnReceiptResult | null> {
  const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: EXTRACTION_PROMPT },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );
    if (!res.ok) continue;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!text) continue;
    const normalized = normalizeParsedJson(text);
    if (normalized) return normalized;
  }
  return null;
}

async function callOpenAI(base64: string, mimeType: string, apiKey: string): Promise<ParsedYarnReceiptResult | null> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: EXTRACTION_PROMPT },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content || "";
  if (!text) return null;
  return normalizeParsedJson(text);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { imageBase64?: string; mimeType?: string };
    if (!body?.imageBase64) {
      return NextResponse.json({ ok: false, error: "Thiếu ảnh chứng từ phiếu sợi" }, { status: 400 });
    }
    const { base64, mimeType } = stripBase64Prefix(body.imageBase64, body.mimeType || "image/jpeg");
    if (!mimeType.startsWith("image/")) {
      return NextResponse.json({ ok: false, error: "Vui lòng tải tệp hình ảnh (JPG, PNG, WebP)" }, { status: 400 });
    }

    const geminiKeys = Array.from(
      new Set(
        [
          process.env.GEMINI_API_KEY,
          process.env.GOOGLE_GENERATIVE_AI_API_KEY,
          process.env.GOOGLE_API_KEY,
        ]
          .map((k) => k?.trim())
          .filter((k): k is string => Boolean(k))
      )
    );
    for (const geminiKey of geminiKeys) {
      try {
        const result = await callGemini(base64, mimeType, geminiKey);
        if (result) {
          return NextResponse.json({ ok: true, provider: "gemini", ...result });
        }
      } catch (e) {
        console.warn("[parse-yarn-receipt] Gemini error:", e);
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (openaiKey) {
      try {
        const result = await callOpenAI(base64, mimeType, openaiKey);
        if (result) {
          return NextResponse.json({ ok: true, provider: "openai", ...result });
        }
      } catch (e) {
        console.warn("[parse-yarn-receipt] OpenAI error:", e);
      }
    }

    const missingApiKey = geminiKeys.length === 0 && !openaiKey;
    return NextResponse.json(
      {
        ok: false,
        missingApiKey,
        error: missingApiKey
          ? "Máy chủ local chưa cấu hình API Key — đang chuyển sang OCR trình duyệt..."
          : "AI chưa đọc được số liệu từ ảnh này. Vui lòng chụp rõ hơn hoặc nhập tay.",
      },
      { status: 422 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý AI đọc phiếu sợi" },
      { status: 500 }
    );
  }
}
