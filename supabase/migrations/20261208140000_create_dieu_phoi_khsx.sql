-- ============================================================================
-- 2026-12-08: Tạo bảng public.dieu_phoi_khsx lưu trạng thái điều phối vật tư
-- (Vải, Bo cổ, Phụ liệu/NVT) & xưởng gia công theo từng Lệnh cắt trên Supabase.
-- Hỗ trợ Realtime sync và hoạt động cho cả session authenticated & anon.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.dieu_phoi_khsx (
  lenh_cat_id text PRIMARY KEY,
  trang_thai_vai text NOT NULL DEFAULT 'tu_dong',
  trang_thai_bo text NOT NULL DEFAULT 'tu_dong',
  trang_thai_nvt text NOT NULL DEFAULT 'tu_dong',
  buoc_hien_tai text NOT NULL DEFAULT 'chuan_bi',
  ma_vai text DEFAULT '',
  ten_vai text DEFAULT '',
  mau_vai text DEFAULT '',
  so_kg_vai_can numeric(12, 2) DEFAULT 0,
  so_kg_vai_co numeric(12, 2) DEFAULT 0,
  ghi_chu_vai text DEFAULT '',
  ma_bo text DEFAULT '',
  ten_bo text DEFAULT '',
  mau_bo text DEFAULT '',
  so_bo_can numeric(12, 2) DEFAULT 0,
  so_bo_co numeric(12, 2) DEFAULT 0,
  ghi_chu_bo text DEFAULT '',
  ghi_chu_nvt text DEFAULT '',
  ma_xuong_may text DEFAULT '',
  ten_xuong_may text DEFAULT '',
  sdt_xuong_may text DEFAULT '',
  ma_xuong_in_theu text DEFAULT '',
  ten_xuong_in_theu text DEFAULT '',
  sdt_xuong_in_theu text DEFAULT '',
  ngay_giao_xuong text DEFAULT '',
  han_hoan_thanh text DEFAULT '',
  ghi_chu_dieu_phoi text DEFAULT '',
  xac_nhan_vat_tu jsonb NOT NULL DEFAULT '{}'::jsonb,
  nguoi_cap_nhat text DEFAULT '',
  cap_nhat_luc timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dieu_phoi_khsx_buoc ON public.dieu_phoi_khsx (buoc_hien_tai);
CREATE INDEX IF NOT EXISTS idx_dieu_phoi_khsx_updated ON public.dieu_phoi_khsx (updated_at DESC);

ALTER TABLE public.dieu_phoi_khsx ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dieu_phoi_khsx TO anon, authenticated;

DROP POLICY IF EXISTS dieu_phoi_khsx_all ON public.dieu_phoi_khsx;
CREATE POLICY dieu_phoi_khsx_all
  ON public.dieu_phoi_khsx
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.dieu_phoi_khsx REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'dieu_phoi_khsx'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.dieu_phoi_khsx';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
