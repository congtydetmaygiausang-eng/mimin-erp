import { NextResponse } from "next/server";

export interface ParsedWeavingRollItem {
  stt: number;
  kg: number;
}

export interface ParsedWeavingRollsResult {
  danhSachCay: ParsedWeavingRollItem[];
  soCayMoc: number;
  tongKgMoc: number;
  tongKgGhiTrenPhieu?: number;
  canhBaoLech?: string;
  nhaCungCap?: string;
  matHang?: string;
  ngayGiao?: string;
  ghiChu: string;
}

const EXTRACTION_PROMPT = `Bạn là AI chuyên đọc phiếu giao hàng / phiếu cân / bảng kê từng cây vải mộc, vải nhuộm thành phẩm hoặc phiếu xuất sợi trong quy trình Sợi - Dệt - Nhuộm ngành dệt may Việt Nam.
Hãy đọc kỹ hình ảnh phiếu đính kèm (phiếu viết tay nhiều cột kiểu Công ty Hải Dương, phiếu in nhiều cột máy kiểu Trung Hiếu, hoặc phiếu cân điện tử) và TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không bọc markdown, không giải thích thêm) theo cấu trúc sau:
{
  "danhSachCay": [
    { "stt": 1, "kg": 21.5 },
    { "stt": 2, "kg": 21.6 }
  ],
  "soCayMoc": 2,
  "tongKgMoc": 43.1,
  "tongKgGhiTrenPhieu": 43.1,
  "nhaCungCap": "Tên công ty / xưởng dệt / xưởng nhuộm trên đầu phiếu (nếu có)",
  "matHang": "Tên loại vải / sợi / màu sắc (nếu có)",
  "ngayGiao": "YYYY-MM-DD hoặc ngày ghi trên phiếu (nếu có)",
  "ghiChu": "ghi chú ngắn gọn: tên xưởng, mặt hàng, người giao/nhận nếu thấy"
}
Quy tắc bắt buộc:
1. MẪU BẢNG 10 CỘT STT | SỐ KÝ (1..100) VIẾT TAY (VD: PHIẾU GIAO HÀNG CÔNG TY HẢI DƯƠNG):
   - Phiếu in sẵn các cặp cột "STT | Số ký" từ 1..10, 11..20, 21..30 ... đến 91..100.
   - CHỈ đọc các ô "Số ký" CÓ GHI SỐ CÂN (viết tay hoặc in).
   - TUYỆT ĐỐI BỎ QUA các cột trống và KHÔNG BAO GIỜ lấy số thứ tự in sẵn ở cột STT (1, 2, ..., 21, 22, ..., 100) đưa vào danhSachCay!
   - Đọc đúng thứ tự STT tăng dần (hết cột 1..10 rồi sang cột 11..20, tiếp 21..30...).
2. MẪU BẢNG NHIỀU CỘT MÁY SONG SONG (VD: "M2 - 14 cây" | "M10 - 14 cây"):
   - Đọc hết toàn bộ cột máy đầu tiên rồi đọc tiếp toàn bộ cột máy tiếp theo. KHÔNG bỏ sót dòng nào.
   - KHÔNG nhầm cột STT (01..14), tên máy (M2, M10), SĐT, năm (2026), ngày tháng vào danhSachCay.
3. CHUẨN HOÁ SỐ CÂN TỪNG CÂY:
   - Mỗi cây vải thường nặng khoảng ~10.0 đến ~40.0 kg, hay viết 3 chữ số thập phân kiểu Việt Nam (21,5 / 21,6 / 21,7 / 21,4 / 19,4 / 20,1) hoặc viết liền 3 chữ số (194, 214, 215).
   - Luôn xuất dấu chấm thập phân (21,5 -> 21.5; 194 -> 19.4; 214 -> 21.4).
4. ĐỐI SOÁT DÒNG TỔNG CỘNG:
   - KHÔNG đưa dòng "Tổng cộng" / "TỔNG" / tổng từng cột (vd: 298,1 kg, 297,0 kg, 431,8 kg, 595,1 kg) vào danhSachCay.
   - Ghi riêng số tổng kg in/viết tay ở dòng "Tổng cộng" vào trường "tongKgGhiTrenPhieu" để hệ thống tự đối soát chênh lệch.
   - Tính soCayMoc = số phần tử trong danhSachCay (nếu không liệt kê từng cây mà chỉ ghi tổng số cây trên phiếu thì điền số đó).
   - Tính tongKgMoc = tổng kg thực tế cộng lại từ danhSachCay (làm tròn 2 chữ số thập phân).`;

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
    tongKgGhiTrenPhieu?: unknown;
    nhaCungCap?: unknown;
    matHang?: unknown;
    ngayGiao?: unknown;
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
  const tongPhieu = Math.round(Math.max(0, toNum(parsed.tongKgGhiTrenPhieu, 0)) * 100) / 100;

  const soCayMoc = danhSachCay.length > 0 ? danhSachCay.length : fallbackCay;
  const tongKgMoc = danhSachCay.length > 0 ? sumKg : fallbackTong;

  if (soCayMoc <= 0 && tongKgMoc <= 0) return null;

  let canhBaoLech = "";
  if (danhSachCay.length > 0 && tongPhieu > 0) {
    const diff = Math.round((tongPhieu - sumKg) * 100) / 100;
    if (Math.abs(diff) >= 0.05) {
      const sign = diff > 0 ? "+" : "";
      canhBaoLech = `⚠️ Lệch tổng trên phiếu: cộng ${soCayMoc} cây = ${sumKg.toLocaleString("vi-VN")} kg, nhưng phiếu ghi ${tongPhieu.toLocaleString("vi-VN")} kg (chênh ${sign}${diff.toLocaleString("vi-VN")} kg)`;
    }
  }

  const baseGhiChu = String(parsed.ghiChu || "").trim();
  const ghiChu = [baseGhiChu, canhBaoLech].filter(Boolean).join(" · ");

  return {
    danhSachCay,
    soCayMoc,
    tongKgMoc,
    tongKgGhiTrenPhieu: tongPhieu > 0 ? tongPhieu : undefined,
    canhBaoLech: canhBaoLech || undefined,
    nhaCungCap: String(parsed.nhaCungCap || "").trim() || undefined,
    matHang: String(parsed.matHang || "").trim() || undefined,
    ngayGiao: String(parsed.ngayGiao || "").trim() || undefined,
    ghiChu,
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
    const body = (await req.json()) as { imageBase64?: string; imageDataUrl?: string; mimeType?: string };
    const rawImage = body?.imageBase64 || body?.imageDataUrl;
    if (!rawImage) {
      return NextResponse.json({ ok: false, error: "Thiếu ảnh phiếu cân / danh sách số cây" }, { status: 400 });
    }
    const { base64, mimeType } = stripBase64Prefix(rawImage, body.mimeType || "image/jpeg");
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
