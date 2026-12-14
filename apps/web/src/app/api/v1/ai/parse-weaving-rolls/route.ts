import { NextResponse } from "next/server";

export interface ParsedWeavingRollItem {
  stt: number;
  kg: number;
}

export interface ParsedWeavingRollsResult {
  danhSachCay: ParsedWeavingRollItem[];
  soCayMoc: number;
  tongKgMoc: number;
  ghiChu: string;
}

const EXTRACTION_PROMPT = `Bạn là AI đọc phiếu cân / bảng kê từng cây vải mộc hoặc danh sách xuất sợi / nhập mộc ngành dệt may Việt Nam.
Hãy đọc kỹ hình ảnh phiếu đính kèm (có thể có nhiều cột, bảng viết tay hoặc phiếu in cân điện tử) và TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không bọc markdown, không giải thích thêm) theo cấu trúc sau:
{
  "danhSachCay": [
    { "stt": 1, "kg": 20.5 },
    { "stt": 2, "kg": 19.8 }
  ],
  "soCayMoc": 2,
  "tongKgMoc": 40.3,
  "ghiChu": "ghi chú ngắn gọn nếu thấy (ví dụ mã lô, ngày cân, xưởng dệt)"
}
Quy tắc bắt buộc:
- Đọc ĐẦY ĐỦ TẤT CẢ các cây/cuộn trên phiếu theo thứ tự từ trái sang phải, trên xuống dưới (kể cả khi trên ảnh có nhiều khung bảng tách rời nhau hoặc 1 bảng chia nhiều cột máy song song như "M2 - 14 cây" | "M10 - 14 cây": đọc hết toàn bộ cột M2 rồi đọc tiếp toàn bộ cột M10). KHÔNG bỏ sót cây nào.
- Nhận diện bảng ô lưới số lượng: mỗi ô chứa cụm số thập phân 3 chữ số dạng ~10,0 đến ~40,0 (ví dụ: 19,4, 21,4, 21,3, 21,2, 20.1, 20.5...) — hoặc viết liền 3 chữ số kiểu 194, 214 trong cột cân nặng — CHÍNH LÀ 1 cây vải với số kg tương ứng (19.4 kg, 21.4 kg...). KHÔNG nhầm cột STT (01, 02... 14), tên máy (M2, M10), SĐT, năm (2026) hay ngày tháng vào danhSachCay. Bỏ qua các ô trống.
- Số thập phân luôn xuất ra dạng dấu chấm (ví dụ "19,4" -> 19.4, "21,4" -> 21.4, "21,3" -> 21.3). Nếu viết liền 3 chữ số trong ô cân cây vải (ví dụ "194", "214") thì quy đổi thành 19.4, 21.4.
- Nếu phiếu ghi cả tổng từng cột hoặc tổng cộng (Tổng, TỔNG, Cộng, Total, 298,1 kg, 297,0 kg, 595,1 kg) ở cuối hàng/cột thì KHÔNG đưa số tổng cộng đó vào danhSachCay.
- Tính soCayMoc = số phần tử trong danhSachCay (nếu không liệt kê từng cây mà chỉ ghi tổng số cây trên phiếu thì điền số đó).
- Tính tongKgMoc = tổng kg của toàn bộ danhSachCay (làm tròn 2 chữ số thập phân; nếu không có danhSachCay thì điền tổng kg ghi trên phiếu).`;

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
  const raw = String(v ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!raw) return fallback;
  // Handle Vietnamese decimal comma when no dot is present (e.g. "20,5" -> "20.5")
  let normalized = raw;
  if (raw.includes(",") && !raw.includes(".")) {
    normalized = raw.replace(",", ".");
  } else if (raw.includes(",") && raw.includes(".")) {
    normalized = raw.replace(/,/g, "");
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeParsedJson(rawText: string): ParsedWeavingRollsResult | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as {
    danhSachCay?: unknown[];
    soCayMoc?: unknown;
    tongKgMoc?: unknown;
    ghiChu?: unknown;
  };

  const rawList = Array.isArray(parsed.danhSachCay) ? parsed.danhSachCay : [];
  const normalizeRollKg = (val: number) => {
    // Nếu AI đọc nhầm 3 chữ số không dấu phẩy (VD: "19,4" -> 194, "21,4" -> 214)
    if (Number.isInteger(val) && val >= 100 && val <= 450) {
      return Math.round((val / 10) * 100) / 100;
    }
    return Math.round(val * 100) / 100;
  };
  const danhSachCay: ParsedWeavingRollItem[] = [];
  rawList.forEach((entry, idx) => {
    if (typeof entry === "number" || typeof entry === "string") {
      const kg = toNum(entry, 0);
      if (kg > 0) {
        danhSachCay.push({ stt: idx + 1, kg: normalizeRollKg(kg) });
      }
      return;
    }
    if (entry && typeof entry === "object") {
      const rec = entry as { stt?: unknown; kg?: unknown; weight?: unknown; soKg?: unknown };
      const kg = toNum(rec.kg ?? rec.weight ?? rec.soKg, 0);
      if (kg > 0) {
        const stt = Math.max(1, Math.round(toNum(rec.stt, idx + 1)));
        danhSachCay.push({ stt, kg: normalizeRollKg(kg) });
      }
    }
  });

  const sumKg = Math.round(danhSachCay.reduce((s, item) => s + item.kg, 0) * 100) / 100;
  const fallbackCay = Math.max(0, Math.round(toNum(parsed.soCayMoc, 0)));
  const fallbackTong = Math.round(Math.max(0, toNum(parsed.tongKgMoc, 0)) * 100) / 100;

  const soCayMoc = danhSachCay.length > 0 ? danhSachCay.length : fallbackCay;
  const tongKgMoc = danhSachCay.length > 0 ? sumKg : fallbackTong;

  if (soCayMoc <= 0 && tongKgMoc <= 0) return null;

  return {
    danhSachCay,
    soCayMoc,
    tongKgMoc,
    ghiChu: String(parsed.ghiChu || "").trim(),
  };
}

async function callGemini(base64: string, mimeType: string, apiKey: string): Promise<ParsedWeavingRollsResult | null> {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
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

async function callOpenAI(base64: string, mimeType: string, apiKey: string): Promise<ParsedWeavingRollsResult | null> {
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
      return NextResponse.json({ ok: false, error: "Thiếu ảnh phiếu cân / danh sách số cây" }, { status: 400 });
    }
    const { base64, mimeType } = stripBase64Prefix(body.imageBase64, body.mimeType || "image/jpeg");
    if (!mimeType.startsWith("image/")) {
      return NextResponse.json({ ok: false, error: "Vui lòng tải tệp hình ảnh (JPG, PNG, WebP)" }, { status: 400 });
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      try {
        const result = await callGemini(base64, mimeType, geminiKey);
        if (result) {
          return NextResponse.json({ ok: true, provider: "gemini", ...result });
        }
      } catch (e) {
        console.warn("[parse-weaving-rolls] Gemini error:", e);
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
        console.warn("[parse-weaving-rolls] OpenAI error:", e);
      }
    }

    return NextResponse.json(
      { ok: false, error: "AI chưa đọc được số cây từ ảnh này. Vui lòng chụp rõ hơn hoặc nhập tay." },
      { status: 422 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý AI đọc phiếu cân" },
      { status: 500 }
    );
  }
}
