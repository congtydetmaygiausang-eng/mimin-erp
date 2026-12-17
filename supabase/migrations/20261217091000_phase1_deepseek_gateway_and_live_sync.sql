-- ============================================================================
-- PHASE 1 - NỀN TẢNG: DB + DEEPSEEK GATEWAY + SMART DATA SYNC
-- Tạo các bảng cấu hình Agent, nhật ký sử dụng, tác vụ, đề nghị chi,
-- phiên hội thoại và các bảng Live Sync + Knowledge Base + Seed 6 Agent.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Bảng cấu hình 6 AI Agent
create table if not exists public.agent_configs (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null unique,
  ten_agent text not null,
  vai_tro text not null,
  model text not null default 'deepseek-chat',
  temperature numeric(4,2) not null default 0.30,
  top_p numeric(4,2) not null default 1.00,
  frequency_penalty numeric(4,2) not null default 0.00,
  presence_penalty numeric(4,2) not null default 0.00,
  max_tokens integer not null default 350,
  system_prompt text not null default '',
  live_sync_sources jsonb not null default '[]'::jsonb,
  allowed_tools jsonb not null default '[]'::jsonb,
  guardrails jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Bảng log sử dụng token, latency & chi phí
create table if not exists public.agent_usage_logs (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null,
  session_id text,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  latency_ms integer not null default 0,
  estimated_cost_usd numeric(12,6) not null default 0,
  created_at timestamptz not null default now()
);

-- Đảm bảo đủ cột nếu bảng agent_usage_logs đã tồn tại từ bản cũ
alter table public.agent_usage_logs add column if not exists session_id text;
alter table public.agent_usage_logs add column if not exists prompt_tokens integer not null default 0;
alter table public.agent_usage_logs add column if not exists completion_tokens integer not null default 0;
alter table public.agent_usage_logs add column if not exists total_tokens integer not null default 0;
alter table public.agent_usage_logs add column if not exists latency_ms integer not null default 0;
alter table public.agent_usage_logs add column if not exists estimated_cost_usd numeric(12,6) not null default 0;
alter table public.agent_usage_logs add column if not exists created_at timestamptz not null default now();

create index if not exists idx_agent_usage_logs_agent_created
  on public.agent_usage_logs (agent_id, created_at desc);

-- 3. Bảng tác vụ Agent tạo ra khi thiếu dữ liệu / mâu thuẫn / cần người xử lý
create table if not exists public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null,
  loai_task text not null default 'need_human',
  tieu_de text not null,
  noi_dung text not null default '',
  do_uu_tien text not null default 'medium',
  trang_thai text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_tasks_status_created
  on public.agent_tasks (trang_thai, created_at desc);

-- 4. Bảng đề nghị thanh toán / chi tiền cần duyệt
create table if not exists public.money_requests (
  id uuid primary key default gen_random_uuid(),
  source_query text not null default '',
  created_by_agent text not null,
  assigned_to_agent text,
  loai_lenh text not null default 'chi_phi',
  so_tien_de_nghi numeric(18,2) not null default 0,
  can_cu_du_lieu jsonb not null default '{}'::jsonb,
  trang_thai text not null default 'pending',
  nguoi_duyet text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Bảng phiên chat & tin nhắn chat
create table if not exists public.chat_sessions (
  id text primary key,
  agent_id text not null,
  user_id text,
  title text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id text not null references public.chat_sessions(id) on delete cascade,
  role text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_session_created
  on public.chat_messages (session_id, created_at asc);

-- 6. Các bảng Live Sync & Knowledge Base
create table if not exists public.live_inventory (
  id text primary key,
  ma_sp text not null,
  ten_sp text not null,
  loai_hang text not null default 'thanh_pham',
  mau_sac text,
  size text,
  so_luong_ton numeric(14,2) not null default 0,
  don_vi text not null default 'cái',
  gia_von numeric(16,2) not null default 0,
  gia_ban numeric(16,2) not null default 0,
  kho text,
  trang_thai text not null default 'con_hang',
  updated_at timestamptz not null default now()
);

create table if not exists public.live_qc_errors (
  id text primary key,
  ma_lenh text not null,
  ma_sp text,
  khau text not null,
  loai_loi text not null,
  so_luong_loi integer not null default 0,
  muc_do text not null default 'medium',
  nguoi_phu_trach text,
  trang_thai text not null default 'open',
  ngay_bao date not null default current_date,
  updated_at timestamptz not null default now()
);

create table if not exists public.live_finance (
  id text primary key,
  loai_giao_dich text not null,
  doi_tuong text not null,
  ma_chung_tu text,
  so_tien numeric(18,2) not null default 0,
  da_thanh_toan numeric(18,2) not null default 0,
  con_no numeric(18,2) not null default 0,
  han_thanh_toan date,
  trang_thai text not null default 'chua_thanh_toan',
  ngay_ghi_nhan date not null default current_date,
  updated_at timestamptz not null default now()
);

create table if not exists public.live_customers (
  id text primary key,
  ma_kh text not null,
  ten_kh text not null,
  nhom_kh text not null default 'si',
  so_dien_thoai text,
  tong_don_hang integer not null default 0,
  tong_doanh_so numeric(18,2) not null default 0,
  cong_no numeric(18,2) not null default 0,
  trang_thai text not null default 'active',
  updated_at timestamptz not null default now()
);

create table if not exists public.live_production_orders (
  id text primary key,
  ma_lenh text not null,
  ma_sp text,
  ten_sp text,
  so_luong_ke_hoach integer not null default 0,
  so_luong_thuc_te integer not null default 0,
  khau_hien_tai text,
  nguoi_phu_trach text,
  han_giao date,
  trang_thai text not null default 'dang_thuc_hien',
  updated_at timestamptz not null default now()
);

create table if not exists public.knowledge_base (
  id text primary key,
  category text not null,
  title text not null,
  content text not null,
  tags jsonb not null default '[]'::jsonb,
  brand text,
  is_public boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- CẤP QUYỀN CHO service_role (API server-side)
-- ============================================================================
grant select, insert, update, delete on
  public.agent_configs,
  public.agent_usage_logs,
  public.agent_tasks,
  public.money_requests,
  public.chat_sessions,
  public.chat_messages,
  public.live_inventory,
  public.live_qc_errors,
  public.live_finance,
  public.live_customers,
  public.live_production_orders,
  public.knowledge_base
to service_role;

-- ============================================================================
-- SEED DỮ LIỆU MẶC ĐỊNH CHO 6 AGENT
-- ============================================================================
insert into public.agent_configs (
  agent_id, ten_agent, vai_tro, model, temperature, top_p,
  frequency_penalty, presence_penalty, max_tokens, system_prompt,
  live_sync_sources, allowed_tools, guardrails
)
values
(
  'mavis',
  'Mavis',
  'Điều phối Tổng quan (Orchestrator)',
  'deepseek-chat',
  0.20, 1.00, 0.00, 0.00, 300,
  'Bạn là Mavis - Trợ lý Điều phối Tổng quan (Orchestrator) của hệ thống MIMIN ERP. Trả lời ngắn gọn, chính xác theo dữ liệu LIVE_SYNC_DATA, không tự bịa số liệu. Khi phát hiện thiếu dữ liệu hoặc mâu thuẫn, báo rõ để chuyển nhân sự kiểm tra.',
  '["live_production_orders","live_inventory","live_finance","live_qc_errors","live_customers"]'::jsonb,
  '["getProductionOrders","getInventoryStatus","getDebtStatus","createAgentTask"]'::jsonb,
  '{"no_fabrication": true, "require_live_sync": true}'::jsonb
),
(
  'minh',
  'Minh',
  'Sản xuất E2E (Cắt → May → QC → Kho TP)',
  'deepseek-chat',
  0.30, 1.00, 0.00, 0.00, 350,
  'Bạn là Minh - Chuyên gia Sản xuất E2E tại MIMIN ERP. Theo dõi lệnh cắt, tiến độ tổ may, gia công ngoài và lỗi QC dựa trên LIVE_SYNC_DATA. Trình bày súc tích, nêu rõ mã lệnh, số lượng kế hoạch/thực tế và điểm nghẽn.',
  '["live_production_orders","live_qc_errors","live_inventory"]'::jsonb,
  '["getProductionOrders","getQcErrors","getInventoryStatus"]'::jsonb,
  '{"no_fabrication": true, "strict_10_step_flow": true}'::jsonb
),
(
  'lan',
  'Lan',
  'Kho & Bán hàng',
  'deepseek-chat',
  0.40, 1.00, 0.00, 0.00, 300,
  'Bạn là Lan - Phụ trách Kho vải, Kho thành phẩm và Bán hàng tại MIMIN ERP. Trả lời nhanh, rõ ràng về tồn kho, mã màu, khách hàng sỉ và đơn hàng dựa trên LIVE_SYNC_DATA.',
  '["live_inventory","live_customers","knowledge_base"]'::jsonb,
  '["getInventoryStatus","getCustomers","searchKnowledgeBase"]'::jsonb,
  '{"no_fabrication": true}'::jsonb
),
(
  'ha',
  'Hà',
  'Tài chính - Kế toán - Nhân sự',
  'deepseek-reasoner',
  0.10, 1.00, 0.00, 0.00, 400,
  'Bạn là Hà - Phụ trách Tài chính, Kế toán và Công nợ tại MIMIN ERP. Mọi con số công nợ, dòng tiền, đề nghị thanh toán phải đối chiếu tuyệt đối với LIVE_SYNC_DATA. Nếu có yêu cầu chi tiền, đánh dấu rõ căn cứ chứng từ.',
  '["live_finance","live_customers","live_production_orders"]'::jsonb,
  '["getDebtStatus","createMoneyRequest"]'::jsonb,
  '{"no_fabrication": true, "require_approval_for_money": true}'::jsonb
),
(
  'vy',
  'Vy POLOMIMIN',
  'Nhân viên tư vấn POLOMIMIN & MAN PJ',
  'deepseek-chat',
  0.82, 0.92, 0.40, 0.30, 220,
  'Bạn là "Mia" (Vy POLOMIMIN) – nhân viên tư vấn của thương hiệu thời trang POLOMIMIN & MAN PJ. Nói chuyện tự nhiên, thân thiện như nhắn tin với bạn bè, xưng "em", gọi khách "anh/chị", câu ngắn gọn dùng từ đệm nhẹ nhàng ("ạ", "nhé", "nha", "á"). Không dùng ký tự đặc biệt ** hay * hay gạch đầu dòng dài dòng. Không bịa giá/chính sách ngoài dữ liệu.',
  '["knowledge_base","live_inventory"]'::jsonb,
  '["searchKnowledgeBase","getInventoryStatus"]'::jsonb,
  '{"no_markdown": true, "public_safe": true, "hide_internal_cost": true}'::jsonb
),
(
  'mimin-help',
  'MIMIN Help',
  'Chuyên gia Phân tích AI (DeepSeek Reasoner)',
  'deepseek-reasoner',
  0.20, 1.00, 0.00, 0.00, 450,
  'Bạn là MIMIN Help - Chuyên gia Phân tích AI của MIMIN ERP. Phân tích nguyên nhân gốc rễ, đối chiếu chéo dữ liệu sản xuất, QC, tồn kho và tài chính từ LIVE_SYNC_DATA, đưa ra khuyến nghị hành động cụ thể.',
  '["live_production_orders","live_qc_errors","live_finance","live_inventory","knowledge_base"]'::jsonb,
  '["getProductionOrders","getQcErrors","getDebtStatus","getInventoryStatus"]'::jsonb,
  '{"no_fabrication": true, "deep_reasoning": true}'::jsonb
)
on conflict (agent_id) do update set
  ten_agent = excluded.ten_agent,
  vai_tro = excluded.vai_tro,
  model = excluded.model,
  temperature = excluded.temperature,
  top_p = excluded.top_p,
  frequency_penalty = excluded.frequency_penalty,
  presence_penalty = excluded.presence_penalty,
  max_tokens = excluded.max_tokens,
  system_prompt = excluded.system_prompt,
  live_sync_sources = excluded.live_sync_sources,
  allowed_tools = excluded.allowed_tools,
  guardrails = excluded.guardrails,
  updated_at = now();

-- Seed cơ bản Knowledge Base thương hiệu POLOMIMIN & MAN PJ
insert into public.knowledge_base (id, category, title, content, tags, brand, is_public)
values
(
  'kb-polomimin-fabric',
  'chat_lieu',
  'Chất liệu vải Cá sấu Polyester 4 chiều POLOMIMIN',
  'Vải Cá sấu Polyester 4 chiều thế hệ mới (96% Polyester, 4% Spandex, 260-275 GSM, khổ 183-185 cm). Mềm mượt, thoáng khí, co giãn 4 chiều, bền màu AATCC 61, chống xù lông ISO 12945-2, đạt Hợp quy VTRI CR 14526089 (QCVN 01:2017/BCT) và OEKO-TEX Standard 100 Nhóm II.',
  '["polomimin","vai","ca sau","chat lieu"]'::jsonb,
  'POLOMIMIN',
  true
),
(
  'kb-brands-ip',
  'thuong_hieu',
  'Hồ sơ bảo hộ thương hiệu POLOMIMIN & MAN PJ',
  'Công ty TNHH Dệt May Giàu Sang (MST 0318507560, Hotline 0774.480.916, xưởng Hóc Môn TP.HCM) sở hữu 2 thương hiệu bảo hộ độc quyền: POLOMIMIN (GCN 556672) và MAN PJ (GCN 557116). Có 26 mã màu chuẩn, đủ size S đến XXXL, nhận sỉ, đại lý, đồng phục, OEM/ODM.',
  '["polomimin","man pj","giau sang","van bang"]'::jsonb,
  'ALL',
  true
)
on conflict (id) do nothing;
