-- ============================================================================
-- 2026-12-10: Tạo bảng public.kiem_dem_gia_cong lưu lịch sử giao nhận & kiểm đếm
-- hàng gia công (May Áo, May Quần, In/Thêu) theo từng Lệnh cắt, kèm ảnh chụp
-- xác nhận thực tế, chữ ký người giao & người nhận, hỗ trợ chốt bù hàng lỗi.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.kiem_dem_gia_cong (
  id text PRIMARY KEY,
  lenh_cat_id text NOT NULL,
  ma_sp text NOT NULL DEFAULT '',
  ten_sp text NOT NULL DEFAULT '',
  loai_sp text NOT NULL DEFAULT '',
  cong_doan text NOT NULL CHECK (cong_doan IN ('may_ao', 'may_quan', 'in_theu')),
  ma_xuong text NOT NULL DEFAULT '',
  ten_xuong text NOT NULL DEFAULT '',
  ngay_giao_thuc_te timestamptz NOT NULL DEFAULT now(),
  ky_doi_soat text NOT NULL DEFAULT '',
  sl_dat integer NOT NULL DEFAULT 0 CHECK (sl_dat >= 0),
  sl_loi integer NOT NULL DEFAULT 0 CHECK (sl_loi >= 0),
  chot_hoan_tat boolean NOT NULL DEFAULT false,
  ly_do_chot text NOT NULL DEFAULT '',
  nguoi_giao text NOT NULL DEFAULT '',
  ma_nv_nhan text NOT NULL DEFAULT '',
  ten_nv_nhan text NOT NULL DEFAULT '',
  hinh_anh_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  chu_ky_nguoi_giao_url text NOT NULL DEFAULT '',
  chu_ky_nguoi_nhan_url text NOT NULL DEFAULT '',
  ghi_chu text NOT NULL DEFAULT '',
  trang_thai text NOT NULL DEFAULT 'hop_le' CHECK (trang_thai IN ('hop_le', 'da_huy')),
  ly_do_huy text NOT NULL DEFAULT '',
  nguoi_huy text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kiem_dem_gc_lenh_cat ON public.kiem_dem_gia_cong (lenh_cat_id);
CREATE INDEX IF NOT EXISTS idx_kiem_dem_gc_ky_doi_soat ON public.kiem_dem_gia_cong (ky_doi_soat);
CREATE INDEX IF NOT EXISTS idx_kiem_dem_gc_xuong ON public.kiem_dem_gia_cong (ten_xuong);
CREATE INDEX IF NOT EXISTS idx_kiem_dem_gc_ngay ON public.kiem_dem_gia_cong (ngay_giao_thuc_te DESC);

ALTER TABLE public.kiem_dem_gia_cong ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.kiem_dem_gia_cong TO anon, authenticated;

DROP POLICY IF EXISTS kiem_dem_gia_cong_all ON public.kiem_dem_gia_cong;
CREATE POLICY kiem_dem_gia_cong_all
  ON public.kiem_dem_gia_cong
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.kiem_dem_gia_cong REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'kiem_dem_gia_cong'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kiem_dem_gia_cong;
  END IF;
END
$$;

COMMIT;
