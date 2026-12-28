-- Migration: Lưu bằng chứng đồng ý Điều khoản Sử dụng & Bảo vệ Dữ liệu Cá nhân
-- Tuân thủ Nghị định 13/2023/NĐ-CP, Luật Bảo vệ dữ liệu cá nhân & Luật Giao dịch điện tử 2023

CREATE TABLE IF NOT EXISTS public.user_legal_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  user_email TEXT,
  guest_id TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('public', 'internal')),
  legal_version TEXT NOT NULL,
  accepted_terms BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_privacy BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_nda BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  user_agent TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_user_legal_consents_version
  ON public.user_legal_consents (legal_version, accepted_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_legal_consents_user
  ON public.user_legal_consents (user_id, user_email);

CREATE INDEX IF NOT EXISTS idx_user_legal_consents_guest
  ON public.user_legal_consents (guest_id);
