-- Create public.ke_hoach_soi for yarn purchase planning (FlowSimple -> SoiKeHoach)
CREATE TABLE IF NOT EXISTS public.ke_hoach_soi (
  id TEXT PRIMARY KEY,
  ten_soi TEXT NOT NULL,
  loai_soi TEXT DEFAULT '',
  so_kg_du_kien NUMERIC(14, 3) NOT NULL DEFAULT 0,
  ncc_du_kien TEXT DEFAULT '',
  ngay_du_kien DATE,
  ghi_chu TEXT DEFAULT '',
  trang_thai TEXT NOT NULL DEFAULT 'Cho',
  nguoi_tao TEXT DEFAULT 'system',
  ngay_tao TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ke_hoach_soi_ngay_tao
  ON public.ke_hoach_soi (ngay_tao DESC);

ALTER TABLE public.ke_hoach_soi ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ke_hoach_soi_select_all" ON public.ke_hoach_soi;
CREATE POLICY "ke_hoach_soi_select_all"
  ON public.ke_hoach_soi FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "ke_hoach_soi_insert_all" ON public.ke_hoach_soi;
CREATE POLICY "ke_hoach_soi_insert_all"
  ON public.ke_hoach_soi FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "ke_hoach_soi_update_all" ON public.ke_hoach_soi;
CREATE POLICY "ke_hoach_soi_update_all"
  ON public.ke_hoach_soi FOR UPDATE
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "ke_hoach_soi_delete_all" ON public.ke_hoach_soi;
CREATE POLICY "ke_hoach_soi_delete_all"
  ON public.ke_hoach_soi FOR DELETE
  USING (true);

NOTIFY pgrst, 'reload schema';
