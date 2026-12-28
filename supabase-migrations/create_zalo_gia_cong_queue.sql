-- Bảng lưu hàng đợi Phiếu Giao Nhận Gia Công nhận từ Zalo OA / Nhóm Zalo / Upload ERP
-- Hệ thống tự chống trùng bằng `msg_id` và `image_sha256`.

CREATE TABLE IF NOT EXISTS public.zalo_gia_cong_queue (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'zalo_oa',
  msg_id TEXT,
  image_sha256 TEXT,
  zalo_user_id TEXT,
  zalo_sender_name TEXT,
  zalo_group_id TEXT,
  zalo_group_name TEXT,
  raw_text TEXT,
  image_url TEXT,
  qr_detected_url TEXT,
  qr_sig_valid BOOLEAN,
  extracted JSONB NOT NULL DEFAULT '{}'::jsonb,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  matched_stage_id TEXT,
  matched_stage_label TEXT,
  matched_xuong_ma TEXT,
  matched_xuong_ten TEXT,
  eligible_for_auto_apply BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'cho_duyet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT,
  applied_kiem_dem_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_zalo_gia_cong_queue_status_created
  ON public.zalo_gia_cong_queue (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_zalo_gia_cong_queue_sha256
  ON public.zalo_gia_cong_queue (image_sha256)
  WHERE image_sha256 IS NOT NULL;
