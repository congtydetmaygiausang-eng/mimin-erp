# Hướng dẫn chạy & nghiệm thu Phase 1 – DeepSeek Gateway + Smart Data Sync

## 1. Cấu hình biến môi trường
Copy `.env.example` thành `apps/web/.env.local` và điền đầy đủ:
- `DEEPSEEK_API_KEY`
- `DEEPSEEK_BASE_URL=https://api.deepseek.com`
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

## 2. Chạy Migration DB trên Supabase
Chạy file SQL:
`supabase/migrations/20261217091000_phase1_deepseek_gateway_and_live_sync.sql`

Migration sẽ tạo đủ các bảng:
- `agent_configs` (kèm seed 6 Agent: `mavis`, `minh`, `lan`, `ha`, `vy`, `mimin-help`)
- `agent_usage_logs`, `agent_tasks`, `money_requests`, `chat_sessions`, `chat_messages`
- `live_inventory`, `live_qc_errors`, `live_finance`, `live_customers`, `live_production_orders`, `knowledge_base`

## 3. Chạy server local & Test API
```powershell
cd apps/web
npm run dev
```

Mở terminal mới và chạy:
```powershell
node apps/web/scripts/test-phase1-gateway.mjs
```

Hoặc test từng endpoint:
- `GET http://localhost:3000/api/agents`
- `GET http://localhost:3000/api/agents/vy/config`
- `POST http://localhost:3000/api/agents/vy/test-connection`
- `POST http://localhost:3000/api/gateway/chat` với body:
```json
{
  "agentId": "vy",
  "sessionId": "test-vy-01",
  "messages": [{ "role": "user", "content": "Áo POLOMIMIN mặc có mát không em?" }]
}
```

## 4. Kiểm tra log DB thật
Truy vấn Supabase SQL Editor:
```sql
select agent_id, session_id, prompt_tokens, completion_tokens, total_tokens, latency_ms, estimated_cost_usd, created_at
from public.agent_usage_logs
order by created_at desc
limit 20;
```
