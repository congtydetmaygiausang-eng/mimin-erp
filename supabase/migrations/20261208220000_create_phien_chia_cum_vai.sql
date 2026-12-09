-- ============================================================================
-- 2026-12-08: Tạo bảng lưu phiên AI chia cụm màu vải (Áo rời & Bộ trụ)
-- Nguyên tắc an toàn dữ liệu:
--   - Chỉ đọc tồn kho vải gốc, không sửa/xóa cứng bảng tồn kho hay lệnh cắt cũ.
--   - Lưu kết quả chia cụm ra phiên DRAFT/CONFIRMED/CANCELLED (soft-delete).
--   - Khi chốt phương án mới ghi bản ghi phân bổ vào public.phan_bo_chia_cum.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.phien_chia_cum_vai (
  id text PRIMARY KEY,
  ma_phien text NOT NULL,
  ten_phien text NOT NULL DEFAULT '',
  trang_thai text NOT NULL DEFAULT 'DRAFT' CHECK (trang_thai IN ('DRAFT', 'CONFIRMED', 'CANCELLED')),
  is_deleted boolean NOT NULL DEFAULT false,
  cau_hinh jsonb NOT NULL DEFAULT '{}'::jsonb,
  ket_qua_cum jsonb NOT NULL DEFAULT '[]'::jsonb,
  doi_soat_ton jsonb NOT NULL DEFAULT '[]'::jsonb,
  goi_y_nhuom_bu jsonb NOT NULL DEFAULT '[]'::jsonb,
  tom_tat jsonb NOT NULL DEFAULT '{}'::jsonb,
  nguoi_tao text NOT NULL DEFAULT '',
  nguoi_chot text DEFAULT '',
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_phien_chia_cum_status
  ON public.phien_chia_cum_vai (trang_thai, is_deleted, created_at DESC);

CREATE TABLE IF NOT EXISTS public.phan_bo_chia_cum (
  id text PRIMARY KEY,
  phien_id text NOT NULL REFERENCES public.phien_chia_cum_vai(id),
  ma_phien text NOT NULL,
  cum_id text NOT NULL,
  loai_cum text NOT NULL CHECK (loai_cum IN ('AO_ROI', 'BO_TRU')),
  ten_cum text NOT NULL,
  ma_hang text NOT NULL,
  ma_vt text NOT NULL,
  ten_vai text NOT NULL,
  mau_sac text NOT NULL,
  vai_tro text NOT NULL CHECK (vai_tro IN ('CHINH', 'AO', 'QUAN')),
  so_cay numeric(10, 2) NOT NULL DEFAULT 1,
  so_kg numeric(12, 2) NOT NULL DEFAULT 20,
  nguoi_chot text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_phan_bo_chia_cum_phien
  ON public.phan_bo_chia_cum (phien_id, cum_id);

ALTER TABLE public.phien_chia_cum_vai ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phan_bo_chia_cum ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.phien_chia_cum_vai TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.phan_bo_chia_cum TO anon, authenticated;

DROP POLICY IF EXISTS phien_chia_cum_vai_all ON public.phien_chia_cum_vai;
CREATE POLICY phien_chia_cum_vai_all
  ON public.phien_chia_cum_vai
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS phan_bo_chia_cum_all ON public.phan_bo_chia_cum;
CREATE POLICY phan_bo_chia_cum_all
  ON public.phan_bo_chia_cum
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.phien_chia_cum_vai REPLICA IDENTITY FULL;
ALTER TABLE public.phan_bo_chia_cum REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'phien_chia_cum_vai'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.phien_chia_cum_vai';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'phan_bo_chia_cum'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.phan_bo_chia_cum';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
