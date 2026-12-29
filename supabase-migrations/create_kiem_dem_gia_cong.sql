-- Bảng lưu biên bản Kiểm Đếm Hàng Gia Công (nhận từng đợt, ảnh chụp thực tế & chữ ký 2 bên)
-- Đồng bộ với `use-kiem-dem-gia-cong.ts` & `kiem-dem-gia-cong.ts`.

CREATE TABLE IF NOT EXISTS public.kiem_dem_gia_cong (
  id TEXT PRIMARY KEY,
  lenh_cat_id TEXT NOT NULL,
  ma_sp TEXT NOT NULL DEFAULT '',
  ten_sp TEXT NOT NULL DEFAULT '',
  loai_sp TEXT NOT NULL DEFAULT '',
  cong_doan TEXT NOT NULL CHECK (cong_doan IN ('may_ao', 'may_quan', 'in_theu')),
  ma_xuong TEXT NOT NULL DEFAULT '',
  ten_xuong TEXT NOT NULL DEFAULT '',
  ngay_giao_thuc_te TEXT NOT NULL,
  ky_doi_soat TEXT NOT NULL DEFAULT '',
  sl_dat INTEGER NOT NULL DEFAULT 0 CHECK (sl_dat >= 0),
  sl_loi INTEGER NOT NULL DEFAULT 0 CHECK (sl_loi >= 0),
  chot_hoan_tat BOOLEAN NOT NULL DEFAULT false,
  ly_do_chot TEXT NOT NULL DEFAULT '',
  nguoi_giao TEXT NOT NULL DEFAULT '',
  ma_nv_nhan TEXT NOT NULL DEFAULT '',
  ten_nv_nhan TEXT NOT NULL DEFAULT '',
  hinh_anh_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  chu_ky_nguoi_giao_url TEXT NOT NULL DEFAULT '',
  chu_ky_nguoi_nhan_url TEXT NOT NULL DEFAULT '',
  ghi_chu TEXT NOT NULL DEFAULT '',
  trang_thai TEXT NOT NULL DEFAULT 'hop_le' CHECK (trang_thai IN ('hop_le', 'da_huy')),
  ly_do_huy TEXT NOT NULL DEFAULT '',
  nguoi_huy TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kiem_dem_lenh_cat_stage
  ON public.kiem_dem_gia_cong (lenh_cat_id, cong_doan, ngay_giao_thuc_te DESC);

CREATE INDEX IF NOT EXISTS idx_kiem_dem_ky_doi_soat
  ON public.kiem_dem_gia_cong (ky_doi_soat, trang_thai);

ALTER TABLE public.kiem_dem_gia_cong ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kiem_dem_gia_cong' AND policyname = 'Allow full access to kiem_dem_gia_cong'
  ) THEN
    CREATE POLICY "Allow full access to kiem_dem_gia_cong"
      ON public.kiem_dem_gia_cong
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.kiem_dem_gia_cong;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Storage bucket lưu ảnh bằng chứng kiểm đếm & chữ ký (nếu chưa có; code cũng tự fallback sang san-pham-media)
INSERT INTO storage.buckets (id, name, public)
VALUES ('chung-tu-san-xuat', 'chung-tu-san-xuat', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('san-pham-media', 'san-pham-media', true)
ON CONFLICT (id) DO NOTHING;
