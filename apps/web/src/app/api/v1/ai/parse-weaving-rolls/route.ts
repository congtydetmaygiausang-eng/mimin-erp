import { NextResponse } from "next/server";

export interface ParsedWeavingRollItem {
  stt: number;
  kg: number;
}

export interface ParsedWeavingRollsResult {
  danhSachCay: ParsedWeavingRollItem[];
  soCayMoc: number;
  soCayGhiTrenPhieu?: number;
  tongKgMoc: number;
  tongKgGhiTrenPhieu?: number;
  canhBaoLech?: string;
  nhaCungCap?: string;
  matHang?: string;
  mauVai?: string;
  ngayGiao?: string;
  ghiChu: string;
}

const EXTRACTION_PROMPT = `Bạn là AI chuyên đọc phiếu giao hàng / phiếu cân / bảng kê từng cây vải mộc, vải nhuộm thành phẩm hoặc phiếu xuất sợi trong quy trình Sợi - Dệt - Nhuộm ngành dệt may Việt Nam.
Hãy đọc kỹ hình ảnh phiếu đính kèm (đặc biệt là PHIẾU GIAO HÀNG viết tay trên giấy than hồng/xanh 10 cột 1..100 của CÔNG TY HẢI DƯƠNG, phiếu in nhiều cột máy kiểu Trung Hiếu, hoặc phiếu cân điện tử) và TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không bọc markdown, không giải thích thêm) theo cấu trúc sau:
{
  "danhSachCay": [
    { "stt": 1, "kg": 21.5 },
    { "stt": 2, "kg": 21.6 }
  ],
  "soCayMoc": 2,
  "soCayGhiTrenPhieu": 20,
  "tongKgMoc": 43.1,
  "tongKgGhiTrenPhieu": 43.1,
  "nhaCungCap": "Tên công ty / xưởng dệt / xưởng nhuộm trên đầu phiếu (nếu có)",
  "matHang": "Tên loại vải / sợi (nếu có)",
  "mauVai": "Tên màu viết tay trên phiếu (VD: Đỏ Đô, Cỏ úa 044, XANH ĐEN CM, ĐEN CẦM MÀU)",
  "ngayGiao": "YYYY-MM-DD hoặc ngày ghi trên phiếu (nếu có)",
  "ghiChu": "ghi chú ngắn gọn: tên xưởng, mặt hàng, màu, người giao/nhận nếu thấy"
}
Quy tắc bắt buộc (TUYỆT ĐỐI TUÂN THỦ):
1. MẪU BẢNG 10 CỘT STT | SỐ KÝ (1..100) VIẾT TAY GIẤY THAN (CÔNG TY HẢI DƯƠNG):
   - BƯỚC 1: Nhìn dòng "Tổng cộng:" ở dưới bảng TRƯỚC để biết tổng số cây ghi trên phiếu (VD: "16 cây", "20 cây", "34 CÂY") và ghi vào "soCayGhiTrenPhieu". Đồng thời đọc tên màu viết tay ngay bên dưới dòng Tổng cộng (VD: "màu Đỏ Đô", "màu cỏ úa 044", "XANH ĐEN CM", "ĐEN CẦM MÀU") ghi vào "mauVai".
   - BƯỚC 2: Quét TUẦN TỰ TỪ TRÁI SANG PHẢI TẤT CẢ CÁC CỘT CÓ CHỮ VIẾT TAY:
     + Cột 1: STT 1 đến 10
     + Cột 2: STT 11 đến 20 (TUYỆT ĐỐI KHÔNG BỎ SÓT CỘT 2, 3, 4!)
     + Cột 3: STT 21 đến 30
     + Cột 4: STT 31 đến 40 (và tiếp tục nếu còn chữ viết tay)
   - CHỈ đọc các ô "Số ký" CÓ CHỮ VIẾT TAY (mực bút bi xanh/tím trên giấy than hồng hoặc xanh nhạt).
   - TUYỆT ĐỐI BỎ QUA các cột trống và KHÔNG BAO GIỜ lấy số thứ tự in sẵn ở cột STT (1..100) đưa vào danhSachCay!
   - BƯỚC 3 (TỰ KIỂM TRA): Đếm lại số phần tử trong danhSachCay phải KHỚP ĐÚNG với "soCayGhiTrenPhieu" (VD phiếu ghi 16 cây -> phải đọc đủ 16 ô từ STT 1..16; phiếu ghi 20 cây -> phải đọc đủ 20 ô từ STT 1..20; phiếu ghi 34 cây -> phải đọc đủ 34 ô từ STT 1..34!).
2. MẪU BẢNG NHIỀU CỘT MÁY SONG SONG (VD: "M2 - 14 cây" | "M10 - 14 cây"):
   - Đọc hết toàn bộ cột máy đầu tiên rồi đọc tiếp toàn bộ cột máy tiếp theo. KHÔNG bỏ sót dòng nào.
   - KHÔNG nhầm cột STT (01..14), tên máy (M2, M10), SĐT, năm (2026), ngày tháng vào danhSachCay.
3. CHUẨN HOÁ SỐ CÂN TỪNG CÂY:
   - Mỗi cây vải thường nặng khoảng ~10.0 đến ~40.0 kg, hay viết 3 chữ số thập phân kiểu Việt Nam (21,4 / 21,5 / 21,6 / 21,7 / 19,7 / 20,0 / 23,3) hoặc viết liền 3 chữ số (214, 215, 216, 197).
   - Luôn xuất dấu chấm thập phân (21,5 -> 21.5; 214 -> 21.4; 20,0 -> 20).
4. ĐỐI SOÁT DÒNG TỔNG CỘNG:
   - KHÔNG đưa dòng "Tổng cộng" / "TỔNG" / tổng từng cột vào danhSachCay.
   - Nếu phiếu có ghi tổng kg ở dòng "Tổng cộng" thì ghi vào "tongKgGhiTrenPhieu" (nếu chỉ ghi số cây như "20 cây =" không ghi tổng kg thì để tongKgGhiTrenPhieu = 0).
   - Tính soCayMoc = số phần tử trong danhSachCay.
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
    soCayGhiTrenPhieu?: unknown;
    tongKgMoc?: unknown;
    tongKgGhiTrenPhieu?: unknown;
    nhaCungCap?: unknown;
    matHang?: unknown;
    mauVai?: unknown;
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
  const soCayPhieu = Math.max(0, Math.round(toNum(parsed.soCayGhiTrenPhieu, 0)));
  const fallbackTong = Math.round(Math.max(0, toNum(parsed.tongKgMoc, 0)) * 100) / 100;
  const tongPhieu = Math.round(Math.max(0, toNum(parsed.tongKgGhiTrenPhieu, 0)) * 100) / 100;

  const soCayMoc = danhSachCay.length > 0 ? danhSachCay.length : fallbackCay;
  const tongKgMoc = danhSachCay.length > 0 ? sumKg : fallbackTong;

  if (soCayMoc <= 0 && tongKgMoc <= 0) return null;

  const warnings: string[] = [];
  if (danhSachCay.length > 0 && soCayPhieu > 0 && danhSachCay.length !== soCayPhieu) {
    warnings.push(`⚠️ Phiếu ghi ${soCayPhieu} cây nhưng AI đọc được ${danhSachCay.length} cây — kiểm tra lại giúp anh`);
  }
  if (danhSachCay.length > 0 && tongPhieu > 0) {
    const diff = Math.round((tongPhieu - sumKg) * 100) / 100;
    if (Math.abs(diff) >= 0.05) {
      const sign = diff > 0 ? "+" : "";
      warnings.push(`⚠️ Lệch tổng trên phiếu: cộng ${soCayMoc} cây = ${sumKg.toLocaleString("vi-VN")} kg, nhưng phiếu ghi ${tongPhieu.toLocaleString("vi-VN")} kg (chênh ${sign}${diff.toLocaleString("vi-VN")} kg)`);
    }
  }
  const canhBaoLech = warnings.join(" · ");

  const baseGhiChu = String(parsed.ghiChu || "").trim();
  const ghiChu = [baseGhiChu, canhBaoLech].filter(Boolean).join(" · ");

  return {
    danhSachCay,
    soCayMoc,
    soCayGhiTrenPhieu: soCayPhieu > 0 ? soCayPhieu : undefined,
    tongKgMoc,
    tongKgGhiTrenPhieu: tongPhieu > 0 ? tongPhieu : undefined,
    canhBaoLech: canhBaoLech || undefined,
    nhaCungCap: String(parsed.nhaCungCap || "").trim() || undefined,
    matHang: String(parsed.matHang || "").trim() || undefined,
    mauVai: String(parsed.mauVai || "").trim() || undefined,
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
    const body = (await req.json()) as {
      imageBase64?: string;
      imageDataUrl?: string;
      mimeType?: string;
      textInput?: string;
    };

    // Chế độ 2: AI đọc danh sách cây từ văn bản / tin nhắn chat
    if (body?.textInput && String(body.textInput).trim()) {
      const textPrompt = `Bạn là AI chuyên bóc tách danh sách cân từng cây vải từ tin nhắn văn bản (Zalo/ghi chú) ngành dệt may Việt Nam.
Đọc đoạn văn bản sau và TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không bọc markdown):
{
  "danhSachCay": [{ "stt": 1, "kg": 21.5 }],
  "soCayMoc": 1,
  "tongKgMoc": 21.5,
  "mauVai": "tên màu nếu có trong tin nhắn",
  "ghiChu": "ghi chú ngắn gọn nếu có"
}
Quy tắc:
- Nếu ghi "5 cây 21.5kg" hoặc "5x21,5" thì tách thành 5 phần tử kg: 21.5 trong danhSachCay.
- Nếu ghi danh sách số cách nhau bằng dấu cách/phẩy/xuống dòng (VD: "21,4 21,5 21,6" hoặc "214 215 216") thì chuyển thành từng cây (214 -> 21.4).
- Bỏ qua ngày tháng, SĐT, năm (2026), mã lệnh.
Văn bản cần đọc:
"""
${String(body.textInput).trim()}
"""`;
      const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
      if (deepseekKey) {
        try {
          const dsRes = await fetch("https://api.deepseek.com/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${deepseekKey}`,
            },
            body: JSON.stringify({
              model: "deepseek-chat",
              temperature: 0.1,
              response_format: { type: "json_object" },
              messages: [{ role: "user", content: textPrompt }],
            }),
          });
          if (dsRes.ok) {
            const dsJson = (await dsRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
            const txt = dsJson.choices?.[0]?.message?.content || "";
            const norm = txt ? normalizeParsedJson(txt) : null;
            if (norm) return NextResponse.json({ ok: true, provider: "deepseek-text", ...norm });
          }
        } catch (e) {
          console.warn("[parse-weaving-rolls] DeepSeek text error:", e);
        }
      }
      const geminiKeyText = process.env.GEMINI_API_KEY?.trim();
      if (geminiKeyText) {
        try {
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKeyText)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ parts: [{ text: textPrompt }] }],
                generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
              }),
            }
          );
          if (gRes.ok) {
            const gJson = (await gRes.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
            const txt = gJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
            const norm = txt ? normalizeParsedJson(txt) : null;
            if (norm) return NextResponse.json({ ok: true, provider: "gemini-text", ...norm });
          }
        } catch (e) {
          console.warn("[parse-weaving-rolls] Gemini text error:", e);
        }
      }
      return NextResponse.json(
        { ok: false, error: "AI chưa tách được số cây từ nội dung văn bản này." },
        { status: 422 }
      );
    }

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
