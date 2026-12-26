import "server-only";
import { supabaseAdmin, supabaseRead } from "@/lib/supabase/admin";
import { deepSeekGateway } from "./deepseek-gateway";
import type { GatewayChatResult } from "./agent-defaults";

export type TargetAgentId = "lan" | "minh" | "ha" | "vy" | "mimin-help" | "mavis";

export interface IntentClassification {
  intent: string;
  entities: {
    ma_lenh?: string[];
    ma_sp?: string[];
    doi_tuong?: string[];
    so_tien?: number | null;
  };
  target_agent: TargetAgentId;
  target_agents: TargetAgentId[];
  is_multi_agent: boolean;
  needs_money: boolean;
  money_loai_lenh?: string;
  priority: "low" | "medium" | "high" | "urgent";
}

export interface MoneyRequestRecord {
  id: string;
  source_query: string;
  created_by_agent: string;
  assigned_to_agent: string;
  loai_lenh: string;
  so_tien_de_nghi: number;
  can_cu_du_lieu: Record<string, unknown>;
  trang_thai: string;
  nguoi_duyet: string | null;
  created_at: string;
  updated_at: string;
}

function norm(v: string): string {
  return v
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function extractAmountVnd(text: string): number {
  const mTrieu = text.match(/(\d+(?:[.,]\d+)?)\s*(?:triệu|tr)\b/i);
  if (mTrieu) {
    return Math.round(Number(mTrieu[1].replace(",", ".")) * 1_000_000);
  }
  const mRaw = text.match(/(\d{1,3}(?:[.,]\d{3})+|\d{5,})\s*(?:đ|vnd|dong)?/i);
  if (mRaw) {
    return Math.round(Number(mRaw[1].replace(/[.,]/g, "")));
  }
  return 0;
}

function extractEntities(query: string): IntentClassification["entities"] {
  const maLenh = Array.from(
    new Set(query.match(/\b(LC-\d{4}-\d+|LSX-\d+|IDLSXV-[A-Z0-9-]+|MOC-[A-Z0-9-]+)\b/gi) || [])
  );
  const maSp = Array.from(
    new Set(query.match(/\b(POLO-[A-Z0-9-]+|BPJ-[A-Z0-9-]+|VAI-\d+|M\d{2,3})\b/gi) || [])
  );
  const soTien = extractAmountVnd(query);
  return {
    ...(maLenh.length > 0 ? { ma_lenh: maLenh } : {}),
    ...(maSp.length > 0 ? { ma_sp: maSp } : {}),
    so_tien: soTien > 0 ? soTien : null,
  };
}

/**
 * Bộ phân loại Intent chuẩn Phase 2:
 * - Tồn kho vải/phụ liệu, đơn bán, khách sỉ, VAT → lan
 * - Cắt/may/QC, hao hụt, tiến độ SX → minh
 * - Công nợ, quỹ tiền mặt, lương, tạm ứng → ha
 * - Chất liệu/giá/chính sách sỉ/OEM POLOMIMIN & MAN PJ → vy
 * - Phân tích xu hướng, tối ưu định mức, BI → mimin-help
 * - Tổng hợp nhiều mảng → target_agents (chạy song song & tổng hợp có dẫn nguồn)
 */
export function classifyOrchestratorIntent(query: string): IntentClassification {
  const q = norm(query);
  const entities = extractEntities(query);
  const matchedAgents = new Set<TargetAgentId>();

  const isKhoBanHang =
    /ton kho|kho vai|kho thanh pham|phu lieu|don ban|khach si|vat|hoa don|xuat kho|thieu vai|thieu phu lieu|mua bu/.test(
      q
    );
  const isSanXuat =
    /cat|may|qc|loi|hao hut|tien do|lenh cat|lenh sx|gia cong|nhuom|det|sua hang/.test(q);
  const isTaiChinh =
    /cong no|quy tien|tien mat|luong|tam ung|thanh toan|chi tien|duyet chi|hoan tien|chiet khau|ncc|nha cung cap/.test(
      q
    );
  const isTuVanBrand =
    /polomimin|man pj|chat lieu|mac mat|xu long|chinh sach si|dai ly|oem|odm|gcn|556672|557116/.test(
      q
    );
  const isPhanTichBI =
    /phan tich|xu huong|toi uu|dinh muc|bao cao bi|tong the|nguyen nhan goc|so sanh hieu suat/.test(
      q
    );

  if (isKhoBanHang) matchedAgents.add("lan");
  if (isSanXuat) matchedAgents.add("minh");
  if (isTaiChinh) matchedAgents.add("ha");
  if (isTuVanBrand) matchedAgents.add("vy");
  if (isPhanTichBI) matchedAgents.add("mimin-help");

  // Phát hiện nhu cầu chi tiền
  let needsMoney = false;
  let moneyLoaiLenh = "chi_phi";
  if (/mua bu|thieu vai|thieu phu lieu|nhap bu/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "mua_bu_vat_tu";
  } else if (/thanh toan ncc|tra tien ncc|thanh toan nha cung cap|tra no ncc/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "thanh_toan_ncc";
  } else if (/tam ung|ung tien|ung luong/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "tam_ung";
  } else if (/hoan tien|tra lai tien/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "hoan_tien";
  } else if (/chiet khau/.test(q) && /vuot|han muc|dac biet/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "chiet_khau_vuot_han_muc";
  } else if (/sua hang.*qc|hang loi.*qc|chi phi sua/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "sua_hang_loi_qc";
  } else if (/chi tien|duyet chi|de nghi chi/.test(q)) {
    needsMoney = true;
    moneyLoaiLenh = "chi_phi";
  }

  const agentsArr = Array.from(matchedAgents);
  const isMulti = agentsArr.length > 1 || /tong hop/.test(q);
  const primary: TargetAgentId =
    agentsArr.length === 0 ? "mavis" : agentsArr.length === 1 ? agentsArr[0] : agentsArr[0];

  let intent = "general_inquiry";
  if (needsMoney) intent = moneyLoaiLenh;
  else if (isPhanTichBI) intent = "bi_analytics";
  else if (isTaiChinh) intent = "finance_debt";
  else if (isSanXuat) intent = "production_qc";
  else if (isKhoBanHang) intent = "inventory_sales";
  else if (isTuVanBrand) intent = "brand_consultation";

  const priority: IntentClassification["priority"] =
    needsMoney || /khan|gap|qua han|thieu|loi/.test(q)
      ? "high"
      : isPhanTichBI
        ? "medium"
        : "medium";

  return {
    intent,
    entities,
    target_agent: primary,
    target_agents: agentsArr.length > 0 ? agentsArr : ["mavis"],
    is_multi_agent: isMulti,
    needs_money: needsMoney,
    ...(needsMoney ? { money_loai_lenh: moneyLoaiLenh } : {}),
    priority,
  };
}

class MavisOrchestratorService {
  async routeAndExecute(params: {
    query: string;
    sessionId?: string;
    userId?: string;
  }) {
    const query = params.query.trim();
    const classification = classifyOrchestratorIntent(query);

    let responses: GatewayChatResult[] = [];
    let finalReply = "";

    if (classification.is_multi_agent && classification.target_agents.length > 1) {
      // Gọi song song các agent qua DeepSeekGateway
      responses = await Promise.all(
        classification.target_agents.map((agentId) =>
          deepSeekGateway.chat({
            agentId,
            sessionId: params.sessionId ? `${params.sessionId}:${agentId}` : undefined,
            userId: params.userId,
            messages: [{ role: "user", content: query }],
          })
        )
      );

      // Tổng hợp có dẫn nguồn
      const parts = responses.map((r) => {
        const label = r.metadata.ten_agent || r.metadata.agent;
        return `[Nguồn: ${label} (${r.metadata.model})]\n${r.ok ? r.reply : `Lỗi: ${r.error}`}`;
      });
      finalReply = parts.join("\n\n");
    } else {
      // Route 1 lần gọi đúng Agent
      const single = await deepSeekGateway.chat({
        agentId: classification.target_agent,
        sessionId: params.sessionId,
        userId: params.userId,
        messages: [{ role: "user", content: query }],
      });
      responses = [single];
      finalReply = single.ok ? single.reply : `Không thể xử lý yêu cầu: ${single.error}`;
    }

    // Kiểm tra phát sinh nhu cầu tiền từ intent HOẶC từ gateway flag
    const triggeredMoney =
      classification.needs_money || responses.some((r) => r.metadata.flags.needs_money);

    let createdMoneyRequest: MoneyRequestRecord | null = null;
    if (triggeredMoney) {
      const canCuDuLieu = {
        source_query: query,
        intent: classification.intent,
        entities: classification.entities,
        routed_agents: classification.target_agents,
        live_sync_evidence: responses.map((r) => ({
          agent: r.metadata.agent,
          model: r.metadata.model,
          live_sync: r.metadata.live_sync,
          tokens: r.metadata.tokens.total_tokens,
          latency_ms: r.metadata.latency_ms,
        })),
        auto_approve: false,
      };

      const insertPayload = {
        source_query: query,
        created_by_agent: "mavis",
        assigned_to_agent: "ha",
        loai_lenh: classification.money_loai_lenh || "chi_phi",
        so_tien_de_nghi: classification.entities.so_tien || 0,
        can_cu_du_lieu: canCuDuLieu,
        trang_thai: "CHO_DUYET",
        nguoi_duyet: null,
      };

      if (supabaseAdmin) {
        const { data } = await supabaseAdmin
          .from("money_requests")
          .insert(insertPayload)
          .select("*")
          .single();
        if (data) {
          createdMoneyRequest = data as MoneyRequestRecord;
        }
      }
    }

    return {
      ok: responses.every((r) => r.ok),
      classification,
      reply: finalReply,
      agent_responses: responses.map((r) => ({
        agent: r.metadata.agent,
        ten_agent: r.metadata.ten_agent,
        model: r.metadata.model,
        tokens: r.metadata.tokens,
        latency_ms: r.metadata.latency_ms,
        flags: r.metadata.flags,
        live_sync: r.metadata.live_sync,
        reply: r.reply,
      })),
      money_request: createdMoneyRequest,
    };
  }

  async listMoneyRequests(status?: string) {
    const db = supabaseAdmin || supabaseRead;
    let q = db.from("money_requests").select("*").order("created_at", { ascending: false }).limit(100);
    if (status && status !== "ALL") {
      q = q.eq("trang_thai", status);
    }
    const { data, error } = await q;
    if (error) {
      return { ok: false, error: error.message, items: [] as MoneyRequestRecord[] };
    }
    return { ok: true, count: (data || []).length, items: (data || []) as MoneyRequestRecord[] };
  }

  async decideMoneyRequest(params: {
    id: string;
    decision: "DA_DUYET" | "TU_CHOI";
    nguoiDuyet: string;
    ghiChu?: string;
  }) {
    if (!supabaseAdmin) {
      return { ok: false, error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." };
    }
    const approver = params.nguoiDuyet.trim();
    if (!approver || /^(ai|mavis|ha|minh|lan|vy|bot)$/i.test(approver)) {
      return {
        ok: false,
        error: "Tuyệt đối không cho AI tự duyệt chi. Phải có tên người duyệt thật.",
      };
    }

    const { data: existing, error: findErr } = await supabaseAdmin
      .from("money_requests")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();

    if (findErr || !existing) {
      return { ok: false, error: findErr?.message || `Không tìm thấy money_request "${params.id}".` };
    }

    const prevEvidence =
      typeof existing.can_cu_du_lieu === "object" && existing.can_cu_du_lieu !== null
        ? (existing.can_cu_du_lieu as Record<string, unknown>)
        : {};

    const { data, error } = await supabaseAdmin
      .from("money_requests")
      .update({
        trang_thai: params.decision,
        nguoi_duyet: approver,
        can_cu_du_lieu: {
          ...prevEvidence,
          decision_note: params.ghiChu || null,
          decided_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id)
      .select("*")
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, item: data as MoneyRequestRecord };
  }
}

export const mavisOrchestrator = new MavisOrchestratorService();
