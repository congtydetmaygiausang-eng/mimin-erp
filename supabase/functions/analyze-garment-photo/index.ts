import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type TemplateSummary = {
  pieceName: string;
  category: string;
  defaultGroup: string;
  widthCm: number;
  heightCm: number;
};

type KhoVaiSummary = {
  maVT: string;
  tenVT: string;
  mauSac: string;
  hex?: string;
  tonKho: number;
};

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildPatternVisionPrompt(templates: TemplateSummary[], khoVai: KhoVaiSummary[]): string {
  return `Bạn là Kỹ Thuật Trưởng ngành may mặc (chuyên rập & giác sơ đồ áo polo, áo thun, quần thể thao MIMIN).
Hãy quan sát ảnh mẫu sản phẩm và đối chiếu với danh sách mảnh rập (.PLT) + bảng Kho Vải dưới đây để quyết định CHÍNH XÁC rập cần những mảnh nào và phối màu ra sao.

QUY TẮC BẮT BUỘC:
1. BỎ QUA HOÀN TOÀN nền tường, cửa, móc treo áo (hanger), ma-nơ-canh, bóng đổ và da người mẫu. Chỉ lấy màu vải thật của sản phẩm.
2. Phân biệt rõ:
   - "Bo cổ dệt / bo tay dệt sẵn" (cổ sơ mi/polo bo sọc, viền bo tay dệt mỏng) KHÔNG phải là đường cắt phối trên thân áo và KHÔNG biến cả ống tay áo thành màu phối! Tuyệt đối KHÔNG bịa ra cắt ngang thân nếu thân áo liền 1 màu, và KHÔNG gán mảnh tay chính (VD: TAY, BO TRON MAU TAY, TAY-DOC-1) hay mảnh nẹp trụ đồng màu (VD: TRU, TRU-TMDT-TRU) sang "phoi1" nếu chỉ có đường viền bo cổ/bo tay khác màu (khi toàn bộ ống tay và trụ nút vẫn cùng màu thân áo → đặt hasContrastSleeve = false, hasPlacketContrast = false, hasCuffTrim = true, và giữ cả TAY + TRU ở "chinh").
   - CHỐNG NHẦM HÌNH IN / LOGO NGỰC: Chữ in, hình in hoặc thêu nằm ở giữa ngực (2 bên sườn trái/phải của áo vẫn CÙNG 1 MÀU VẢI) tuyệt đối KHÔNG phải đường cắt phối rã rập → đặt anatomicalCut.isGraphicPrintOnly = true và anatomicalCut.cutShape = "none"!
   - ĐỊNH VỊ MỐC GIẢI PHẪU (imageLandmarks): Đo tọa độ % chiều cao ảnh (0..100 từ mép trên ảnh xuống mép dưới) của chân cổ áo (neckY), ngang nách áo (armpitY) và mép gấu lai áo (hemY). Nếu trên THÂN hoặc TAY thật sự có đường nối hai mảnh vải khác màu chạy xuyên từ mép sườn trái sang mép sườn phải, đo thêm cutLeftY, cutMidY, cutRightY (%) và đặt targetRegion ("torso" | "sleeve") + cutShape ("horizontal" | "diagonal" | "v_cut" | "vertical_side").
   - CHỈ đặt spliceCut.axis = "horizontal" | "vertical" | "diagonal" khi trên THÂN hoặc TAY thật sự có mảng vải phối màu khác ghép nối vào nhau. Nếu thân áo trơn 1 màu, đặt spliceCut.axis = "none".
   - NHẬN DIỆN MÀU VẢI KHO & BO CỔ SỌC (CHỈ Áo Polo / Cổ trụ):
     * Đối chiếu mã màu `hex` thật trong bảng KHO VẢI THÀNH PHẨM (VD: phân biệt CỎ ÚA 044 `#635832` với BÒ 068 `#4A452E`, phân biệt KEM 029 `#FBF6DB` / TRẮNG `#FFFFFF` với CÀ PHÊ 03 `#D3AE6D`). Nếu áo có kẻ ô/carô mảnh thì bỏ qua đường kẻ mảnh, lấy đúng màu nền vải chính.
     * BỎ QUA HOÀN TOÀN chữ tiêu đề quảng cáo trên ảnh (VD: "TRANG 02", "HÀNG ĐẶT"), da mặt/tóc/cổ người mẫu và cảnh xung quanh.
     * QUY TẮC TÍNH MÀU & SỐ SỌC CHÍNH XÁC: Màu chiếm diện tích nhiều nhất trên bo cổ là `mauNen` (màu nền bo — nếu bo cổ đồng màu thân chỉ tối hơn nhẹ do bóng cổ thì chọn cùng `maVT` với thân áo). KHÔNG tính màu nền bo là sọc! Khi đo màu sọc (`mauSoc` / `mauSocHex`), lấy điểm ảnh ngay LÕI GIỮA đường sọc để tránh nhòa biên với màu cổ tối; đếm đúng số đường sọc dệt chạy trên bo cổ (`"1 sọc"` / `"2 sọc"` / `"3 sọc"`).
   - Nếu file .PLT đang chứa cả mảnh thân trơn lẫn mảnh phối sườn/tay phối (VD: TT SUON, TAY PHOI) nhưng ảnh mẫu KHÔNG có phối sườn / không có phối tay, bắt buộc đặt included = false cho mảnh thừa đó để tiết kiệm vải và không cắt nhầm!
   - Phân nhóm màu:
     * "chinh": Vải chính chiếm diện tích lớn nhất (Thân trước, Thân sau, Tay chính, và Trụ nút nếu trụ đồng màu thân).
     * "phoi1": Vải phối 1 (chỉ dùng cho mảng phối cắt ghép rõ rệt hoặc Bo cổ/Bo tay nếu thật sự khác màu; đặt isTrimOnly = true nếu chỉ là bo dệt/viền cổ-tay).
     * "phoi2": Vải phối 2 (nếu mẫu có từ 3 màu vải trở lên).

DANH SÁCH MẢNH RẬP (.PLT) ĐANG CÓ:
${JSON.stringify(templates)}

KHO VẢI THÀNH PHẨM HIỆN CÓ:
${JSON.stringify(khoVai)}

Trả về DUY NHẤT JSON đúng cấu trúc sau (không kèm giải thích ngoài JSON):
{
  "detectedStyle": "Mô tả ngắn cấu trúc mẫu, VD: Áo Polo cổ trụ · Thân liền 1 màu · Bo cổ + bo tay phối trắng kem",
  "summary": "Tóm tắt 1-2 câu về màu chủ đạo, phối bo/phối mảng và mảnh nào được giữ/bỏ",
  "garmentFeatures": {
    "garmentType": "Áo Polo | Áo Cổ Tròn | Bộ / Quần (nếu ảnh có cả áo và quần thì ghi Bộ / Quần)",
    "collarType": "Cổ trụ | Cổ tròn | Khóa kéo | Khác",
    "hasCollarTrim": true,
    "hasCuffTrim": true,
    "hasContrastSleeve": false,
    "hasSidePanelSplice": false,
    "hasColorBlockTorso": false,
    "hasPlacketContrast": false
  },
  "collarSpec": {
    "hasStripe": true,
    "kieuBo": "Bo cổ sọc | Bo cổ + Bo tay sọc | Bo trơn",
    "mauNenLabelVi": "Màu nền bo cổ, VD: Kem vàng / Xám chì",
    "mauNenHex": "#EFE5C8",
    "soSoc": "1 sọc | 2 sọc | 3 sọc | Sọc biên",
    "mauSocLabelVi": "Màu đường sọc trên bo cổ, VD: Xanh đen / Đen / Trắng",
    "mauSocHex": "#1B2845",
    "matchedNenMaVT": "Mã maVT trong KHO VẢI hoặc null",
    "matchedSocMaVT": "Mã maVT trong KHO VẢI hoặc null"
  },
  "colors": [
    {
      "labelVi": "Tên màu tiếng Việt ngắn gọn, VD: Xanh rêu đậm / Đen CM",
      "hex": "#1B2E26",
      "ratioPct": 85,
      "matchedMaVT": "Mã maVT phù hợp nhất trong KHO VẢI hoặc null"
    }
  ],
  "assignments": [
    {
      "pieceName": "Đúng y tên mảnh trong DANH SÁCH MẢNH RẬP",
      "group": "chinh | phoi1 | phoi2",
      "included": true,
      "isTrimOnly": false,
      "reason": "Lý do ngắn gọn tiếng Việt"
    }
  ],
  "imageLandmarks": {
    "neckY": 16,
    "armpitY": 36,
    "hemY": 72,
    "cutLeftY": null,
    "cutMidY": null,
    "cutRightY": null
  },
  "anatomicalCut": {
    "targetRegion": "torso",
    "cutShape": "none",
    "fromTopPct": 38,
    "deltaPct": 0,
    "isGraphicPrintOnly": false,
    "upperColorGroup": "phoi1",
    "lowerColorGroup": "chinh",
    "reason": "Giải thích ngắn tọa độ mốc cổ/nách/lai và vị trí đường cắt nếu có"
  },
  "spliceCut": {
    "axis": "none | horizontal | vertical | diagonal | v_cut",
    "positionPct": 38,
    "diagonalDeltaPct": 0,
    "targetCategories": ["than_truoc", "than_sau"],
    "partAGroup": "phoi1",
    "partBGroup": "chinh"
  }
}`;
}

async function callGeminiVision(
  prompt: string,
  base64: string,
  mimeType: string,
  apiKey: string
): Promise<Record<string, unknown> | null> {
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
                { text: prompt },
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
    const parsed = extractJsonObject(text);
    if (parsed) return parsed;
  }
  return null;
}

async function callOpenAiVision(
  prompt: string,
  base64: string,
  mimeType: string,
  apiKey: string
): Promise<Record<string, unknown> | null> {
  const models = ["gpt-4o-mini", "gpt-4o"];
  for (const model of models) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}`, detail: "high" } },
            ],
          },
        ],
      }),
    });
    if (!res.ok) continue;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content || "";
    const parsed = extractJsonObject(text);
    if (parsed) return parsed;
  }
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      mimeType?: string;
      templates?: TemplateSummary[];
      khoVai?: KhoVaiSummary[];
    };

    const base64 = (body.imageBase64 || "").trim();
    const mimeType = body.mimeType || "image/jpeg";
    const templates = Array.isArray(body.templates) ? body.templates : [];
    const khoVai = Array.isArray(body.khoVai) ? body.khoVai : [];

    if (!base64) {
      return new Response(
        JSON.stringify({ ok: false, reason: "missing_image" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
    const openaiKey = Deno.env.get("OPENAI_API_KEY") || "";

    if (!geminiKey && !openaiKey) {
      return new Response(
        JSON.stringify({ ok: false, reason: "missing_ai_key" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const prompt = buildPatternVisionPrompt(templates, khoVai);

    if (geminiKey) {
      const geminiResult = await callGeminiVision(prompt, base64, mimeType, geminiKey);
      if (geminiResult) {
        return new Response(
          JSON.stringify({ ok: true, method: "gemini-vision", ...geminiResult }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    if (openaiKey) {
      const openaiResult = await callOpenAiVision(prompt, base64, mimeType, openaiKey);
      if (openaiResult) {
        return new Response(
          JSON.stringify({ ok: true, method: "openai-vision", ...openaiResult }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    return new Response(
      JSON.stringify({ ok: false, reason: "ai_provider_failed" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, reason: err instanceof Error ? err.message : "unknown_error" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  }
});
