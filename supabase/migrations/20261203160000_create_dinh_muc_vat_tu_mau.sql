-- ============================================================
-- Bảng lưu cấu hình thống kê & định mức vật tư theo 4 loại sản phẩm chuẩn:
-- Áo Cổ Tròn (AoCoTron), Áo Cổ Trụ (AoTru), Bộ Cổ Tròn (BoCoTron), Bộ Cổ Trụ (BoTru)
-- Mỗi dòng liên kết trực tiếp tới mã kho (public.kho.sku) hoặc nhóm Bo/Nút theo màu.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.dinh_muc_vat_tu_mau (
  id TEXT PRIMARY KEY,
  loai_sp TEXT NOT NULL CHECK (loai_sp IN ('AoCoTron', 'AoTru', 'BoCoTron', 'BoTru')),
  target_type TEXT NOT NULL DEFAULT 'sku' CHECK (target_type IN ('sku', 'group_bo', 'group_nut')),
  ma_vt TEXT NOT NULL,
  ten_vt_tham_chieu TEXT NOT NULL DEFAULT '',
  bo_phan TEXT NOT NULL DEFAULT 'chung' CHECK (bo_phan IN ('ao', 'quan', 'chung')),
  so_luong_1_sp NUMERIC(12, 4) NOT NULL DEFAULT 1 CHECK (so_luong_1_sp >= 0),
  dvt_mac_dinh TEXT NOT NULL DEFAULT 'sp',
  bat_buoc BOOLEAN NOT NULL DEFAULT true,
  ghi_chu TEXT NOT NULL DEFAULT '',
  thu_tu INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dinh_muc_vt_mau_loai_sp
  ON public.dinh_muc_vat_tu_mau (loai_sp, thu_tu);

CREATE INDEX IF NOT EXISTS idx_dinh_muc_vt_mau_ma_vt
  ON public.dinh_muc_vat_tu_mau (ma_vt);

CREATE OR REPLACE FUNCTION public.set_dinh_muc_vt_mau_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dinh_muc_vt_mau_updated_at ON public.dinh_muc_vat_tu_mau;
CREATE TRIGGER trg_dinh_muc_vt_mau_updated_at
BEFORE UPDATE ON public.dinh_muc_vat_tu_mau
FOR EACH ROW EXECUTE FUNCTION public.set_dinh_muc_vt_mau_updated_at();

REVOKE ALL ON FUNCTION public.set_dinh_muc_vt_mau_updated_at() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.dinh_muc_vat_tu_mau ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dinh_muc_vt_mau_select ON public.dinh_muc_vat_tu_mau;
CREATE POLICY dinh_muc_vt_mau_select
ON public.dinh_muc_vat_tu_mau FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS dinh_muc_vt_mau_write ON public.dinh_muc_vat_tu_mau;
CREATE POLICY dinh_muc_vt_mau_write
ON public.dinh_muc_vat_tu_mau FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dinh_muc_vat_tu_mau TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
