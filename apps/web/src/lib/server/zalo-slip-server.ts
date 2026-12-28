import "server-only";
import crypto from "crypto";
import jsQR from "jsqr";
import sharp from "sharp";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import {
  isDuplicateSlipEvent,
  reconcileSlipWithOrder,
  type ExtractedSlipData,
  type ZaloSlipQueueItem,
  type ZaloSlipQueueStatus,
  type ZaloSlipSource,
} from "@/lib/zalo-slip-intake";

const FALLBACK_DOC_ID = "__zalo_gia_cong_queue_v1__";
const QUEUE_TABLE = "zalo_gia_cong_queue";
const MAX_QUEUE_ITEMS = 120;

const SLIP_VISION_PROMPT = `Bạn là AI đọc Phiếu Giao Nhận Gia Công & Lệnh Cắt của MIMIN ERP (POLOMIMIN / MANPJ).
Hãy đọc cẩn thận ẢNH PHIẾU (gồm cả chữ in, bảng màu sắc/size, dấu đóng, sticker, chữ viết tay sửa số hoặc tính tiền công như "320 x 1500 = 480.000") kết hợp với TIN NHẮN KÈM THEO.
Trả về DUY NHẤT 1 JSON hợp lệ (không markdown):
{
  "lenhCatId": "LC-2026-XXXX hoặc chuỗi rỗng nếu không thấy",
  "stageLabel": "tên công đoạn giao trên phiếu, vd: Thêu, In, May Áo, May Quần",
  "maXuong": "mã xưởng trên phiếu nếu có, vd: GC-IN-006",
  "tenXuong": "tên đơn vị gia công trên phiếu, vd: Xưởng thêu anh Vui",
  "slDat": 320,
  "slLoi": 0,
  "donGiaVietTay": 1500,
  "thanhTienVietTay": 480000,
  "ngayGiaoVietTay": "2026-12-27 hoặc chuỗi rỗng",
  "ghiChu": "tóm tắt ngắn mọi ghi chú viết tay, sticker hoặc số bị gạch sửa nếu có",
  "colorBreakdown": [
    { "mau": "tên màu chính xác trên bảng", "slDat": 80, "slLoi": 0 }
  ],
  "confidence": 0.95
}

Quy tắc bắt buộc:
- Nếu một ô số bị gạch đi và viết đè bằng bút bi bên cạnh, PHẢI lấy số viết tay sửa lại làm slDat và ghi rõ vào ghiChu.
- Số lượng, đơn giá, thành tiền trả về kiểu number nguyên (không dấu chấm phẩy).`;

export function parseDataUrlToBuffer(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const m = String(dataUrl || "").match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], buffer: Buffer.from(m[2], "base64") };
}

export async function bufferToDataUrlAndHash(
  buf: Buffer,
  mimeType = "image/jpeg"
): Promise<{ dataUrl: string; sha256: string }> {
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  return {
    dataUrl: `data:${mimeType};base64,${buf.toString("base64")}`,
    sha256,
  };
}

/**
 * Giải mã QR trực tiếp từ Buffer ảnh trên server bằng `sharp` + `jsQR` (không tốn chi phí AI Vision).
 * Chạy đa lớp: toàn ảnh -> crop góc trên bên phải (nơi đặt QR trên phiếu A4) -> tăng tương phản.
 */
export async function decodeQrFromBufferServer(
  buf: Buffer
): Promise<{ qrUrl: string | null; sha256: string }> {
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  try {
    const meta = await sharp(buf).metadata();
    const natW = meta.width || 0;
    const natH = meta.height || 0;
    if (!natW || !natH) return { qrUrl: null, sha256 };

    const scanPipeline = async (
      pipeline: sharp.Sharp
    ): Promise<string | null> => {
      const { data, info } = await pipeline
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const found = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), info.width, info.height, {
        inversionAttempts: "attemptBoth",
      });
      return found?.data || null;
    };

    // Pass 1: Toàn ảnh thu gọn vừa phải
    const p1 = await scanPipeline(
      sharp(buf).rotate().resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
    );
    if (p1) return { qrUrl: p1, sha256 };

    // Pass 2: Góc trên bên phải (vùng QR chuẩn trên phiếu A4 MIMIN) phóng to + tăng tương phản
    const cropLeft = Math.floor(natW * 0.45);
    const cropWidth = Math.max(100, natW - cropLeft);
    const cropHeight = Math.max(100, Math.ceil(natH * 0.45));
    const p2 = await scanPipeline(
      sharp(buf)
        .rotate()
        .extract({ left: cropLeft, top: 0, width: cropWidth, height: cropHeight })
        .resize({ width: 1100, height: 1100, fit: "inside" })
        .normalise()
    );
    if (p2) return { qrUrl: p2, sha256 };

    // Pass 3: Toàn ảnh tăng tương phản
    const p3 = await scanPipeline(
      sharp(buf)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .normalise()
    );
    if (p3) return { qrUrl: p3, sha256 };
  } catch (err) {
    console.warn("[zalo-slip-server] decodeQrFromBufferServer warning:", err);
  }
  return { qrUrl: null, sha256 };
}

function cleanVisionSlipJson(raw: string): Partial<ExtractedSlipData> | null {
  const stripped = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const obj = JSON.parse(stripped) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return null;
    const toNum = (v: unknown): number | undefined => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const breakdownRaw = Array.isArray(obj.colorBreakdown) ? obj.colorBreakdown : [];
    const colorBreakdown = breakdownRaw
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const mau = String(rec.mau || "").trim();
        if (!mau) return null;
        return {
          mau,
          slDat: toNum(rec.slDat) ?? 0,
          slLoi: toNum(rec.slLoi),
        };
      })
      .filter((x): x is { mau: string; slDat: number; slLoi: number | undefined } => Boolean(x));

    return {
      lenhCatId: String(obj.lenhCatId || "").trim().toUpperCase() || undefined,
      stageLabel: String(obj.stageLabel || "").trim() || undefined,
      maXuong: String(obj.maXuong || "").trim().toUpperCase() || undefined,
      tenXuong: String(obj.tenXuong || "").trim() || undefined,
      slDat: toNum(obj.slDat),
      slLoi: toNum(obj.slLoi),
      donGiaVietTay: toNum(obj.donGiaVietTay),
      thanhTienVietTay: toNum(obj.thanhTienVietTay),
      ngayGiaoVietTay: String(obj.ngayGiaoVietTay || "").trim() || undefined,
      ghiChu: String(obj.ghiChu || "").trim() || undefined,
      colorBreakdown: colorBreakdown.length > 0 ? colorBreakdown : undefined,
      confidence: Math.min(1, Math.max(0.1, Number(obj.confidence) || 0.8)),
    };
  } catch {
    return null;
  }
}

export async function extractSlipWithAiVision(args: {
  imageDataUrl?: string;
  rawText?: string;
  qrHint?: string;
}): Promise<Partial<ExtractedSlipData> | null> {
  const { imageDataUrl, rawText, qrHint } = args;
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "").trim();
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const userText = [
    qrHint ? `Gợi ý QR đã đọc được: ${qrHint}` : "",
    rawText ? `Tin nhắn xưởng gửi kèm: ${rawText}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const parsedImg = imageDataUrl ? parseDataUrlToBuffer(imageDataUrl) : null;

  if (geminiKey) {
    const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
    for (const model of models) {
      try {
        const parts: Array<Record<string, unknown>> = [
          { text: `${SLIP_VISION_PROMPT}\n${userText}` },
        ];
        if (parsedImg) {
          parts.push({
            inlineData: {
              mimeType: parsedImg.mimeType,
              data: parsedImg.buffer.toString("base64"),
            },
          });
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
            }),
          }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const clean = cleanVisionSlipJson(text);
        if (clean) return clean;
      } catch {
        continue;
      }
    }
  }

  if (openaiKey && imageDataUrl) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: `${SLIP_VISION_PROMPT}\n${userText}` },
                { type: "image_url", image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const clean = cleanVisionSlipJson(json.choices?.[0]?.message?.content || "");
        if (clean) return clean;
      }
    } catch {}
  }

  return null;
}

/**
 * Đọc Lệnh cắt từ Supabase `lenh_cat` theo ID (quy đổi snake_case -> camelCase chuẩn App).
 */
export async function fetchLenhCatByIdServer(lenhCatId?: string): Promise<LenhCat | null> {
  const id = String(lenhCatId || "").trim().toUpperCase();
  if (!id || !supabaseAdmin) return null;

  const { data, error } = await supabaseAdmin
    .from("lenh_cat")
    .select("*")
    .ilike("id", id)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as Record<string, any>;
  return {
    id: String(row.id),
    maSP: String(row.ma_sp ?? row.maSP ?? ""),
    tenSP: String(row.ten_sp ?? row.tenSP ?? ""),
    loaiSP: row.loai_sp ?? row.loaiSP ?? "AoCoTron",
    loaiLenh: row.loai_lenh ?? row.loaiLenh ?? "HangNha",
    ngayTao: String(row.ngay_tao ?? row.ngayTao ?? ""),
    hanHoanThanh: String(row.han_hoan_thanh ?? row.hanHoanThanh ?? ""),
    tongSL: Number(row.tong_sl ?? row.tongSL ?? 0),
    tongSLThucTe: row.tong_sl_thuc_te ?? row.tongSLThucTe,
    tiLeSize: String(row.ti_le_size ?? row.tiLeSize ?? ""),
    trangThai: row.trang_thai ?? row.trangThai ?? "DangCat",
    tongChiPhi: Number(row.tong_chi_phi ?? row.tongChiPhi ?? 0),
    chiPhiCoDinh: (row.chi_phi_co_dinh ?? row.chiPhiCoDinh ?? {}) as LenhCat["chiPhiCoDinh"],
    phuTrachCat: String(row.phu_trach_cat ?? row.phuTrachCat ?? "NV006"),
    phienBanDinhMuc: Number(row.phien_ban_dinh_muc ?? row.phienBanDinhMuc ?? 1),
    dsMau: Array.isArray(row.ds_mau ?? row.dsMau) ? (row.ds_mau ?? row.dsMau) : [],
    dsPhuLieu: Array.isArray(row.ds_phu_lieu ?? row.dsPhuLieu) ? (row.ds_phu_lieu ?? row.dsPhuLieu) : [],
    phanCong: Array.isArray(row.phan_cong ?? row.phanCong) ? (row.phan_cong ?? row.phanCong) : [],
  } as LenhCat;
}

function isMissingQueueTableError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || "").toLowerCase();
  const code = String((err as { code?: string })?.code || "");
  return code === "42P01" || code === "PGRST205" || msg.includes("does not exist") || msg.includes("could not find the table");
}

function normalizeQueueRowFromDb(row: Record<string, any>): ZaloSlipQueueItem {
  return {
    id: String(row.id),
    source: (row.source || "zalo_oa") as ZaloSlipSource,
    msgId: row.msg_id ?? row.msgId ?? undefined,
    imageSha256: row.image_sha256 ?? row.imageSha256 ?? undefined,
    zaloUserId: row.zalo_user_id ?? row.zaloUserId ?? undefined,
    zaloSenderName: row.zalo_sender_name ?? row.zaloSenderName ?? undefined,
    zaloGroupId: row.zalo_group_id ?? row.zaloGroupId ?? undefined,
    zaloGroupName: row.zalo_group_name ?? row.zaloGroupName ?? undefined,
    rawText: row.raw_text ?? row.rawText ?? undefined,
    imageUrl: row.image_url ?? row.imageUrl ?? undefined,
    qrDetectedUrl: row.qr_detected_url ?? row.qrDetectedUrl ?? undefined,
    qrSigValid: row.qr_sig_valid ?? row.qrSigValid ?? undefined,
    extracted: (row.extracted || { confidence: 0.5, extractionMethod: "text_only" }) as ExtractedSlipData,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
    matchedStageId: row.matched_stage_id ?? row.matchedStageId ?? undefined,
    matchedStageLabel: row.matched_stage_label ?? row.matchedStageLabel ?? undefined,
    matchedXuongMa: row.matched_xuong_ma ?? row.matchedXuongMa ?? undefined,
    matchedXuongTen: row.matched_xuong_ten ?? row.matchedXuongTen ?? undefined,
    eligibleForAutoApply: Boolean(row.eligible_for_auto_apply ?? row.eligibleForAutoApply),
    status: (row.status || "cho_duyet") as ZaloSlipQueueStatus,
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
    reviewedAt: row.reviewed_at ?? row.reviewedAt ?? undefined,
    reviewedBy: row.reviewed_by ?? row.reviewedBy ?? undefined,
    appliedKiemDemId: row.applied_kiem_dem_id ?? row.appliedKiemDemId ?? undefined,
  };
}

export async function loadZaloSlipQueueServer(): Promise<{ items: ZaloSlipQueueItem[]; storageMode: "table" | "fallback" | "none" }> {
  if (!supabaseAdmin) return { items: [], storageMode: "none" };

  const { data, error } = await supabaseAdmin
    .from(QUEUE_TABLE)
    .select("*")
    .order("created_at", { ascending: false })
    .limit(MAX_QUEUE_ITEMS);

  if (!error && Array.isArray(data)) {
    return {
      items: data.map((r) => normalizeQueueRowFromDb(r as Record<string, any>)),
      storageMode: "table",
    };
  }

  if (error && !isMissingQueueTableError(error)) {
    console.warn("[zalo-slip-server] Lỗi đọc bảng queue:", error.message);
  }

  const fb = await supabaseAdmin
    .from("dieu_phoi_khsx")
    .select("xac_nhan_vat_tu")
    .eq("lenh_cat_id", FALLBACK_DOC_ID)
    .maybeSingle();

  if (fb.error) {
    console.warn("[zalo-slip-server] Lỗi đọc fallback dieu_phoi_khsx:", fb.error.message);
  }

  const rawItems = (fb.data?.xac_nhan_vat_tu as { items?: unknown } | undefined)?.items;
  if (Array.isArray(rawItems)) {
    return {
      items: rawItems.map((r) => normalizeQueueRowFromDb(r as Record<string, any>)),
      storageMode: "fallback",
    };
  }

  return { items: [], storageMode: "fallback" };
}

function trimHeavyImageForFallback(item: ZaloSlipQueueItem): ZaloSlipQueueItem {
  if (item.imageUrl && item.imageUrl.startsWith("data:") && item.imageUrl.length > 220_000) {
    return { ...item, imageUrl: undefined };
  }
  return item;
}

export async function saveZaloSlipQueueItemServer(item: ZaloSlipQueueItem): Promise<{ ok: boolean; duplicate?: boolean }> {
  if (!supabaseAdmin) return { ok: false };

  const existing = await loadZaloSlipQueueServer();
  if (isDuplicateSlipEvent(existing.items, { msgId: item.msgId, imageSha256: item.imageSha256 })) {
    return { ok: true, duplicate: true };
  }

  const dbRow = {
    id: item.id,
    source: item.source,
    msg_id: item.msgId || null,
    image_sha256: item.imageSha256 || null,
    zalo_user_id: item.zaloUserId || null,
    zalo_sender_name: item.zaloSenderName || null,
    zalo_group_id: item.zaloGroupId || null,
    zalo_group_name: item.zaloGroupName || null,
    raw_text: item.rawText || null,
    image_url: item.imageUrl || null,
    qr_detected_url: item.qrDetectedUrl || null,
    qr_sig_valid: item.qrSigValid ?? null,
    extracted: item.extracted,
    warnings: item.warnings,
    matched_stage_id: item.matchedStageId || null,
    matched_stage_label: item.matchedStageLabel || null,
    matched_xuong_ma: item.matchedXuongMa || null,
    matched_xuong_ten: item.matchedXuongTen || null,
    eligible_for_auto_apply: Boolean(item.eligibleForAutoApply),
    status: item.status,
    created_at: item.createdAt,
  };

  const { error: tblErr } = await supabaseAdmin.from(QUEUE_TABLE).upsert(dbRow);
  if (!tblErr) return { ok: true };
  if (!isMissingQueueTableError(tblErr)) {
    console.warn("[zalo-slip-server] Lỗi ghi bảng queue:", tblErr.message);
  }

  const merged = [trimHeavyImageForFallback(item), ...existing.items].slice(0, MAX_QUEUE_ITEMS);
  const nowIso = new Date().toISOString();
  const { error: fbErr } = await supabaseAdmin.from("dieu_phoi_khsx").upsert(
    {
      lenh_cat_id: FALLBACK_DOC_ID,
      buoc_hien_tai: "zalo_queue_sync",
      xac_nhan_vat_tu: { items: merged, updatedAt: nowIso },
      nguoi_cap_nhat: item.zaloSenderName || "Zalo OA",
      cap_nhat_luc: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "lenh_cat_id" }
  );
  if (fbErr) {
    console.error("[zalo-slip-server] Lỗi lưu fallback dieu_phoi_khsx:", fbErr.message);
  }
  return { ok: !fbErr };
}

export async function updateZaloSlipQueueStatusServer(args: {
  id: string;
  status: ZaloSlipQueueStatus;
  reviewedBy?: string;
  appliedKiemDemId?: string;
}): Promise<{ ok: boolean }> {
  if (!supabaseAdmin) return { ok: false };
  const nowIso = new Date().toISOString();

  const { error } = await supabaseAdmin
    .from(QUEUE_TABLE)
    .update({
      status: args.status,
      reviewed_at: nowIso,
      reviewed_by: args.reviewedBy || null,
      applied_kiem_dem_id: args.appliedKiemDemId || null,
    })
    .eq("id", args.id);

  if (!error) return { ok: true };

  const current = await loadZaloSlipQueueServer();
  const next = current.items.map((it) =>
    it.id === args.id
      ? {
          ...it,
          status: args.status,
          reviewedAt: nowIso,
          reviewedBy: args.reviewedBy || it.reviewedBy,
          appliedKiemDemId: args.appliedKiemDemId || it.appliedKiemDemId,
        }
      : it
  );
  const { error: fbErr } = await supabaseAdmin.from("dieu_phoi_khsx").upsert(
    {
      lenh_cat_id: FALLBACK_DOC_ID,
      buoc_hien_tai: "zalo_queue_sync",
      xac_nhan_vat_tu: { items: next, updatedAt: nowIso },
      nguoi_cap_nhat: args.reviewedBy || "Quản lý",
      cap_nhat_luc: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "lenh_cat_id" }
  );
  if (fbErr) {
    console.error("[zalo-slip-server] Lỗi cập nhật fallback dieu_phoi_khsx:", fbErr.message);
  }
  return { ok: !fbErr };
}

export async function uploadSlipEvidenceServer(
  buf: Buffer,
  mimeType = "image/jpeg",
  tag = "slip"
): Promise<string | undefined> {
  if (!supabaseAdmin) return undefined;
  try {
    const ext = mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
    const path = `zalo-slips/${Date.now()}-${tag}.${ext}`;
    const { error } = await supabaseAdmin.storage
      .from("chung-tu-san-xuat")
      .upload(path, buf, { contentType: mimeType, upsert: true });
    if (error) return undefined;
    const { data } = supabaseAdmin.storage.from("chung-tu-san-xuat").getPublicUrl(path);
    return data?.publicUrl;
  } catch {
    return undefined;
  }
}

/**
 * Pipeline xử lý 1 ảnh / tin nhắn phiếu (dùng chung cho Zalo OA Webhook và Test Upload trong ERP).
 */
export async function processIncomingSlipServer(args: {
  source: ZaloSlipSource;
  msgId?: string;
  zaloUserId?: string;
  zaloSenderName?: string;
  zaloGroupId?: string;
  zaloGroupName?: string;
  rawText?: string;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  remoteImageUrl?: string;
  persist?: boolean;
}): Promise<{
  item: ZaloSlipQueueItem;
  duplicate?: boolean;
  reconciled: ReturnType<typeof reconcileSlipWithOrder>;
}> {
  let imageSha256: string | undefined;
  let qrDetectedUrl: string | undefined;
  let imageDataUrl: string | undefined;
  let storedImageUrl = args.remoteImageUrl;

  if (args.imageBuffer) {
    const qrRes = await decodeQrFromBufferServer(args.imageBuffer);
    imageSha256 = qrRes.sha256;
    if (qrRes.qrUrl) qrDetectedUrl = qrRes.qrUrl;

    const encoded = await bufferToDataUrlAndHash(args.imageBuffer, args.imageMimeType || "image/jpeg");
    imageDataUrl = encoded.dataUrl;

    if (args.persist !== false) {
      const publicUrl = await uploadSlipEvidenceServer(args.imageBuffer, args.imageMimeType || "image/jpeg", args.msgId || "zalo");
      if (publicUrl) storedImageUrl = publicUrl;
    }
  }

  // Luôn gọi AI Vision nếu chưa có QR, hoặc khi cần kiểm tra số viết tay / sticker đè lên phiếu
  const shouldCallVision = Boolean(imageDataUrl) || Boolean(args.rawText && !qrDetectedUrl);
  const aiExtracted = shouldCallVision
    ? (await extractSlipWithAiVision({
        imageDataUrl,
        rawText: args.rawText,
        qrHint: qrDetectedUrl,
      })) || undefined
    : undefined;

  // Tra tìm mã lệnh cắt từ QR trước, fallback sang AI Vision hoặc regex text
  const textLcMatch = (args.rawText || "").match(/\b(LC-\d{4}-\d{3,5})\b/i);
  const preliminaryParsed = qrDetectedUrl ? reconcileSlipWithOrder({ qrDetectedUrl }) : null;
  const candidateLcId =
    preliminaryParsed?.extracted.lenhCatId ||
    aiExtracted?.lenhCatId ||
    textLcMatch?.[1]?.toUpperCase();

  const order = candidateLcId ? await fetchLenhCatByIdServer(candidateLcId) : null;
  const reconciled = reconcileSlipWithOrder({
    qrDetectedUrl,
    aiExtracted,
    rawText: args.rawText,
    order,
  });

  const item: ZaloSlipQueueItem = {
    id: `ZLP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    source: args.source,
    msgId: args.msgId,
    imageSha256,
    zaloUserId: args.zaloUserId,
    zaloSenderName: args.zaloSenderName || reconciled.extracted.tenXuong,
    zaloGroupId: args.zaloGroupId,
    zaloGroupName: args.zaloGroupName,
    rawText: args.rawText,
    imageUrl: storedImageUrl || imageDataUrl,
    qrDetectedUrl,
    qrSigValid: reconciled.qrSigValid,
    extracted: reconciled.extracted,
    warnings: reconciled.warnings,
    matchedStageId: reconciled.matchedStage?.id,
    matchedStageLabel: reconciled.matchedStage?.tenCongDoan,
    matchedXuongMa: reconciled.matchedStage?.nguoiMa,
    matchedXuongTen: reconciled.matchedStage?.nguoiTen,
    eligibleForAutoApply: reconciled.eligibleForAutoApply,
    status: "cho_duyet",
    createdAt: new Date().toISOString(),
  };

  let duplicate = false;
  if (args.persist !== false) {
    const saved = await saveZaloSlipQueueItemServer(item);
    duplicate = Boolean(saved.duplicate);
  }

  return { item, duplicate, reconciled };
}
