import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type VisionActionType =
  | "nhap_kho_vai"
  | "xuat_kho_vai"
  | "ghi_thu_chi"
  | "tao_lenh_can_tien"
  | "doc_thong_tin";

export interface VisionParsedAction {
  action_type: VisionActionType;
  title: string;
  summary: string;
  fields: Record<string, string | number>;
}

const VISION_SYSTEM_PROMPT = `Bạn là trợ lý AI của hệ thống MIMIN ERP ngành dệt may.
Nhiệm vụ: Đọc kỹ HÌNH ẢNH (phiếu giao hàng, phiếu cân vải, hóa đơn, tem thùng sợi, lệnh cắt, ảnh chụp màn hình...) kết hợp với CÂU LỆNH của người dùng, rồi TRẢ VỀ DUY NHẤT 1 JSON hợp lệ (không markdown, không **, không #).

Cấu trúc JSON:
{
  "action_type": "nhap_kho_vai" | "xuat_kho_vai" | "ghi_thu_chi" | "tao_lenh_can_tien" | "doc_thong_tin",
  "title": "Tiêu đề ngắn gọn hành động sẽ thực hiện",
  "summary": "Tóm tắt nội dung đọc được từ ảnh bằng tiếng Việt sạch sẽ, dễ hiểu, không dùng ký tự * hay #",
  "fields": {
    // Nếu action_type là "nhap_kho_vai" hoặc "xuat_kho_vai":
    //   "sku": "VAI-01" (mã vải chuẩn nếu nhận ra từ màu/mã trên ảnh, vd TRẮNG=VAI-01, ĐEN THƯỜNG=VAI-14, XANH ĐEN=VAI-15, XANH ĐEN CM=VAI-12, ĐỎ ĐÔ=VAI-34, BEIGE=VAI-33, CÀ PHÊ=VAI-17, BÒ=VAI-22, XÁM CHÌ=VAI-10, CỎ ÚA=VAI-18),
    //   "mau_vai": "tên màu vải",
    //   "so_kg": 0,
    //   "so_cay": 0,
    //   "don_gia": 0,
    //   "ngay": "YYYY-MM-DD",
    //   "ghi_chu": "ghi chú ngắn gọn"
    //
    // Nếu action_type là "ghi_thu_chi":
    //   "loai": "CHI" hoặc "THU",
    //   "so_tien": 0,
    //   "noi_dung": "nội dung thu chi",
    //   "doi_tuong": "tên NCC hoặc khách hàng",
    //   "hinh_thuc": "Tiền mặt" hoặc "Chuyển khoản",
    //   "ngay": "YYYY-MM-DD"
    //
    // Nếu action_type là "tao_lenh_can_tien":
    //   "loai_lenh": "thanh_toan_ncc" | "mua_bu_vat_tu" | "chi_phi",
    //   "so_tien_de_nghi": 0,
    //   "noi_dung": "lý do đề nghị chi"
    //
    // Nếu chỉ hỏi đọc thông tin ("doc_thong_tin"):
    //   "ket_qua": "nội dung chi tiết đọc được"
  }
}

Quy tắc:
- Ngày mặc định nếu ảnh không ghi năm hoặc không rõ thì lấy ngày hôm nay theo định dạng YYYY-MM-DD.
- Số kg, số cây, số tiền là số thuần (không dấu chấm phẩy ngăn cách hàng nghìn).`;

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function cleanJsonText(raw: string): VisionParsedAction | null {
  const stripped = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const obj = JSON.parse(stripped) as Partial<VisionParsedAction>;
    if (!obj || typeof obj !== "object") return null;
    const actionType: VisionActionType =
      obj.action_type === "nhap_kho_vai" ||
      obj.action_type === "xuat_kho_vai" ||
      obj.action_type === "ghi_thu_chi" ||
      obj.action_type === "tao_lenh_can_tien"
        ? obj.action_type
        : "doc_thong_tin";
    return {
      action_type: actionType,
      title: String(obj.title || "Kết quả đọc hình ảnh").replace(/\*/g, "").trim(),
      summary: String(obj.summary || "").replace(/\*/g, "").replace(/^#+\s*/gm, "").trim(),
      fields: (obj.fields && typeof obj.fields === "object" ? obj.fields : {}) as Record<
        string,
        string | number
      >,
    };
  } catch {
    return null;
  }
}

async function analyzeWithGemini(
  base64: string,
  mimeType: string,
  instruction: string,
  apiKey: string
): Promise<VisionParsedAction | null> {
  const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
  const prompt = `${VISION_SYSTEM_PROMPT}\n\nCÂU LỆNH CỦA NGƯỜI DÙNG: ${instruction || "Đọc thông tin trên ảnh này giúp tôi."}`;
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }],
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
    const parsed = cleanJsonText(text);
    if (parsed) return parsed;
  }
  return null;
}

async function analyzeWithOpenAI(
  dataUrl: string,
  instruction: string,
  apiKey: string
): Promise<VisionParsedAction | null> {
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
            {
              type: "text",
              text: `${VISION_SYSTEM_PROMPT}\n\nCÂU LỆNH CỦA NGƯỜI DÙNG: ${instruction || "Đọc thông tin trên ảnh này giúp tôi."}`,
            },
            { type: "image_url", image_url: { url: dataUrl } },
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
  return cleanJsonText(text);
}

async function executeParsedAction(
  agentId: string,
  instruction: string,
  parsed: VisionParsedAction
): Promise<{ ok: boolean; message: string; link?: string }> {
  if (!supabaseAdmin) {
    return { ok: false, message: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." };
  }
  const today = new Date().toISOString().slice(0, 10);
  const f = parsed.fields || {};

  if (parsed.action_type === "nhap_kho_vai" || parsed.action_type === "xuat_kho_vai") {
    const sku = String(f.sku || "").trim().toUpperCase();
    const soKg = Math.round((Number(f.so_kg) || 0) * 100) / 100;
    const soCay = Math.round((Number(f.so_cay) || 0) * 100) / 100;
    if (!sku || soKg <= 0) {
      return { ok: false, message: "Thiếu mã vải (sku) hoặc số kg hợp lệ (> 0) để cập nhật kho." };
    }

    const { data: row, error: fetchErr } = await supabaseAdmin
      .from("kho")
      .select("sku, ten_vat_tu, ton_kho, ton_cay, don_gia")
      .eq("sku", sku)
      .maybeSingle();

    if (fetchErr || !row) {
      return { ok: false, message: `Không tìm thấy mã vải ${sku} trong bảng kho.` };
    }

    const isNhap = parsed.action_type === "nhap_kho_vai";
    const oldKg = Number(row.ton_kho || 0);
    const oldCay = Number(row.ton_cay || 0);
    const newKg = isNhap
      ? Math.round((oldKg + soKg) * 100) / 100
      : Math.max(0, Math.round((oldKg - soKg) * 100) / 100);
    const newCay = isNhap
      ? Math.round((oldCay + soCay) * 100) / 100
      : Math.max(0, Math.round((oldCay - soCay) * 100) / 100);

    const { error: updErr } = await supabaseAdmin
      .from("kho")
      .update({
        ton_kho: newKg,
        ton_cay: newCay,
        updated_at: new Date().toISOString(),
      })
      .eq("sku", sku);

    if (updErr) {
      return { ok: false, message: `Lỗi cập nhật kho ${sku}: ${updErr.message}` };
    }

    const donGia = Number(f.don_gia) || Number(row.don_gia) || 0;
    await supabaseAdmin.from("giao_dich_kho").insert({
      ngay: String(f.ngay || today),
      loai: isNhap ? "NHAP" : "XUAT",
      loai_kho: "Vai",
      sku,
      ten_vat_tu: String(row.ten_vat_tu || sku),
      so_luong: soKg,
      don_vi: "kg",
      don_gia: donGia,
      thanh_tien: Math.round(soKg * donGia),
      nguoi_thuc_hien: `Agent ${agentId} (Vision)`,
      ghi_chu: String(f.ghi_chu || parsed.title),
    });

    return {
      ok: true,
      message: `Đã ${isNhap ? "nhập" : "xuất"} kho ${sku} (${isNhap ? "+" : "-"}${soKg} kg${soCay > 0 ? `, ${soCay} cây` : ""}). Tồn kho mới: ${newKg} kg.`,
      link: "/kho-vai-tinhmann/",
    };
  }

  if (parsed.action_type === "ghi_thu_chi") {
    const soTien = Math.round(Number(f.so_tien) || 0);
    if (soTien <= 0) {
      return { ok: false, message: "Số tiền thu chi phải lớn hơn 0." };
    }
    const loai = String(f.loai || "CHI").toUpperCase() === "THU" ? "THU" : "CHI";
    const { error } = await supabaseAdmin.from("thu_chi").insert({
      ngay: String(f.ngay || today),
      loai,
      so_tien: soTien,
      noi_dung: String(f.noi_dung || parsed.title),
      doi_tuong: String(f.doi_tuong || ""),
      hinh_thuc: String(f.hinh_thuc || "Chuyển khoản"),
      nguoi_tao: `Agent ${agentId} (Vision)`,
    });
    if (error) {
      return { ok: false, message: `Lỗi ghi sổ thu chi: ${error.message}` };
    }
    return {
      ok: true,
      message: `Đã ghi phiếu ${loai} ${soTien.toLocaleString("vi-VN")}đ (${String(f.noi_dung || parsed.title)}) vào sổ Thu Chi.`,
      link: "/thu-chi/",
    };
  }

  if (parsed.action_type === "tao_lenh_can_tien") {
    const soTien = Math.round(Number(f.so_tien_de_nghi) || 0);
    const { error } = await supabaseAdmin.from("money_requests").insert({
      source_query: instruction || parsed.title,
      created_by_agent: agentId,
      assigned_to_agent: "ha",
      loai_lenh: String(f.loai_lenh || "chi_phi"),
      so_tien_de_nghi: soTien,
      can_cu_du_lieu: { source: "vision_upload", parsed },
      trang_thai: "CHO_DUYET",
    });
    if (error) {
      return { ok: false, message: `Lỗi tạo lệnh cần tiền: ${error.message}` };
    }
    return {
      ok: true,
      message: `Đã tạo lệnh đề nghị chi ${soTien.toLocaleString("vi-VN")}đ ở trạng thái CHỜ DUYỆT (giao cho Hà kiểm tra).`,
      link: "/agents/",
    };
  }

  return { ok: true, message: parsed.summary || "Đã đọc xong thông tin trên ảnh." };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      agentId?: string;
      instruction?: string;
      imageDataUrl?: string;
      confirmExecute?: boolean;
      parsedAction?: VisionParsedAction;
    };

    const agentId = (body.agentId || "mavis").trim();
    const instruction = (body.instruction || "").trim();

    // Bước xác nhận thực thi ghi dữ liệu vào ERP
    if (body.confirmExecute && body.parsedAction) {
      const exec = await executeParsedAction(agentId, instruction, body.parsedAction);
      return NextResponse.json({ executed: true, ...exec });
    }

    const imageDataUrl = (body.imageDataUrl || "").trim();
    const parsedUrl = parseDataUrl(imageDataUrl);
    if (!parsedUrl) {
      return NextResponse.json(
        { ok: false, error: "Thiếu ảnh hợp lệ (data:image/...;base64,...)." },
        { status: 400 }
      );
    }

    const geminiKey =
      process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    const openaiKey = process.env.OPENAI_API_KEY || "";

    let parsed: VisionParsedAction | null = null;
    if (geminiKey) {
      parsed = await analyzeWithGemini(
        parsedUrl.base64,
        parsedUrl.mimeType,
        instruction,
        geminiKey
      );
    }
    if (!parsed && openaiKey) {
      parsed = await analyzeWithOpenAI(imageDataUrl, instruction, openaiKey);
    }

    if (!parsed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Chưa đọc được nội dung ảnh (vui lòng kiểm tra GEMINI_API_KEY / OPENAI_API_KEY hoặc gửi ảnh rõ nét hơn).",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      executed: false,
      parsedAction: parsed,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý ảnh Vision" },
      { status: 500 }
    );
  }
}
