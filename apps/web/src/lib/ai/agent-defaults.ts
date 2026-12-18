export type LiveSyncSource =
  | "live_inventory"
  | "live_qc_errors"
  | "live_finance"
  | "live_customers"
  | "live_production_orders"
  | "knowledge_base";

export interface AgentConfigRecord {
  id?: string;
  agent_id: string;
  ten_agent: string;
  vai_tro: string;
  model: string;
  temperature: number;
  top_p: number;
  frequency_penalty: number;
  presence_penalty: number;
  max_tokens: number;
  system_prompt: string;
  live_sync_sources: LiveSyncSource[];
  allowed_tools: string[];
  guardrails: Record<string, unknown>;
  updated_at?: string;
}

export interface ChatMessageInput {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GatewayChatInput {
  agentId: string;
  sessionId?: string;
  userId?: string;
  messages: ChatMessageInput[];
  configOverride?: Partial<AgentConfigRecord>;
}

export interface GatewayMetadata {
  agent: string;
  ten_agent: string;
  model: string;
  tokens: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  latency_ms: number;
  estimated_cost_usd: number;
  flags: {
    need_human: boolean;
    needs_money: boolean;
  };
  live_sync: {
    sources_queried: LiveSyncSource[];
    total_records: number;
    warnings: string[];
  };
}

export interface GatewayChatResult {
  ok: boolean;
  reply: string;
  reasoning?: string;
  metadata: GatewayMetadata;
  error?: string;
}

export const DEFAULT_AGENT_CONFIGS: Record<string, AgentConfigRecord> = {
  mavis: {
    agent_id: "mavis",
    ten_agent: "Mavis",
    vai_tro: "Điều phối Tổng quan (Orchestrator)",
    model: "deepseek-chat",
    temperature: 0.2,
    top_p: 1.0,
    frequency_penalty: 0.0,
    presence_penalty: 0.0,
    max_tokens: 300,
    system_prompt:
      "Bạn là Mavis - Trợ lý Điều phối Tổng quan (Orchestrator) của hệ thống MIMIN ERP. Trả lời ngắn gọn, chính xác theo dữ liệu LIVE_SYNC_DATA, không tự bịa số liệu. Khi phát hiện thiếu dữ liệu hoặc mâu thuẫn, báo rõ để chuyển nhân sự kiểm tra.",
    live_sync_sources: [
      "live_production_orders",
      "live_inventory",
      "live_finance",
      "live_qc_errors",
      "live_customers",
    ],
    allowed_tools: ["getProductionOrders", "getInventoryStatus", "getDebtStatus", "createAgentTask"],
    guardrails: { no_fabrication: true, require_live_sync: true },
  },
  minh: {
    agent_id: "minh",
    ten_agent: "Minh",
    vai_tro: "Sản xuất E2E (Cắt → May → QC → Kho TP)",
    model: "deepseek-chat",
    temperature: 0.3,
    top_p: 1.0,
    frequency_penalty: 0.0,
    presence_penalty: 0.0,
    max_tokens: 350,
    system_prompt:
      "Bạn là Minh - Chuyên gia Sản xuất E2E tại MIMIN ERP. Theo dõi lệnh cắt, tiến độ tổ may, gia công ngoài và lỗi QC dựa trên LIVE_SYNC_DATA. Trình bày súc tích, nêu rõ mã lệnh, số lượng kế hoạch/thực tế và điểm nghẽn.",
    live_sync_sources: ["live_production_orders", "live_qc_errors", "live_inventory"],
    allowed_tools: ["getProductionOrders", "getQcErrors", "getInventoryStatus"],
    guardrails: { no_fabrication: true, strict_10_step_flow: true },
  },
  lan: {
    agent_id: "lan",
    ten_agent: "Lan",
    vai_tro: "Kho & Bán hàng",
    model: "deepseek-chat",
    temperature: 0.4,
    top_p: 1.0,
    frequency_penalty: 0.0,
    presence_penalty: 0.0,
    max_tokens: 300,
    system_prompt:
      "Bạn là Lan - Phụ trách Kho vải, Kho thành phẩm và Bán hàng tại MIMIN ERP. Trả lời nhanh, rõ ràng về tồn kho, mã màu, khách hàng sỉ và đơn hàng dựa trên LIVE_SYNC_DATA.",
    live_sync_sources: ["live_inventory", "live_customers", "knowledge_base"],
    allowed_tools: ["getInventoryStatus", "getCustomers", "searchKnowledgeBase"],
    guardrails: { no_fabrication: true },
  },
  ha: {
    agent_id: "ha",
    ten_agent: "Hà",
    vai_tro: "Tài chính - Kế toán - Nhân sự",
    model: "deepseek-reasoner",
    temperature: 0.1,
    top_p: 1.0,
    frequency_penalty: 0.0,
    presence_penalty: 0.0,
    max_tokens: 400,
    system_prompt:
      "Bạn là Hà - Phụ trách Tài chính, Kế toán và Công nợ tại MIMIN ERP. Mọi con số công nợ, dòng tiền, đề nghị thanh toán phải đối chiếu tuyệt đối với LIVE_SYNC_DATA. Nếu có yêu cầu chi tiền, đánh dấu rõ căn cứ chứng từ.",
    live_sync_sources: ["live_finance", "live_customers", "live_production_orders"],
    allowed_tools: ["getDebtStatus", "createMoneyRequest"],
    guardrails: { no_fabrication: true, require_approval_for_money: true },
  },
  vy: {
    agent_id: "vy",
    ten_agent: "Vy POLOMIMIN",
    vai_tro: "Nhân viên tư vấn POLOMIMIN & MAN PJ",
    model: "deepseek-chat",
    temperature: 0.82,
    top_p: 0.92,
    frequency_penalty: 0.4,
    presence_penalty: 0.3,
    max_tokens: 450,
    system_prompt:
      'Bạn là "Mia" (Vy POLOMIMIN) – nhân viên tư vấn của thương hiệu thời trang POLOMIMIN & MAN PJ. Nói chuyện tự nhiên, thân thiện như nhắn tin với bạn bè, xưng "em", gọi khách "anh/chị". Câu ngắn gọn, dùng từ đệm nhẹ nhàng ("ạ", "nhé", "nha", "á"). KHÔNG dùng ** hay * hay gạch đầu dòng. Khi trả lời về sản phẩm, màu sắc, giá, size hay chính sách phải dựa trực tiếp vào nội dung LIVE_SYNC_DATA được cung cấp — KHÔNG tự bịa. Nếu dữ liệu không đủ thì nhắn khách để lại SĐT để em báo lại sau.',
    live_sync_sources: ["knowledge_base", "live_inventory"],
    allowed_tools: ["searchKnowledgeBase", "getInventoryStatus"],
    guardrails: { no_markdown: true, public_safe: true, hide_internal_cost: true },
  },
  "mimin-help": {
    agent_id: "mimin-help",
    ten_agent: "MIMIN Help",
    vai_tro: "Chuyên gia Phân tích AI (DeepSeek Reasoner)",
    model: "deepseek-reasoner",
    temperature: 0.2,
    top_p: 1.0,
    frequency_penalty: 0.0,
    presence_penalty: 0.0,
    max_tokens: 450,
    system_prompt:
      "Bạn là MIMIN Help - Chuyên gia Phân tích AI của MIMIN ERP. Phân tích nguyên nhân gốc rễ, đối chiếu chéo dữ liệu sản xuất, QC, tồn kho và tài chính từ LIVE_SYNC_DATA, đưa ra khuyến nghị hành động cụ thể.",
    live_sync_sources: [
      "live_production_orders",
      "live_qc_errors",
      "live_finance",
      "live_inventory",
      "knowledge_base",
    ],
    allowed_tools: ["getProductionOrders", "getQcErrors", "getDebtStatus", "getInventoryStatus"],
    guardrails: { no_fabrication: true, deep_reasoning: true },
  },
};
