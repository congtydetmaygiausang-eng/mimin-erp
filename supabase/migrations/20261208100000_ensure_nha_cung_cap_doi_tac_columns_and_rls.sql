-- Bổ sung các cột mở rộng & đảm bảo quyền CRUD cho đối tác gia công trên public.nha_cung_cap
-- Tương thích ngược 100% với bảng nha_cung_cap hiện tại trên production.

BEGIN;

ALTER TABLE public.nha_cung_cap
  ADD COLUMN IF NOT EXISTS da_thanh_toan numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ngay_hop_tac text DEFAULT '',
  ADD COLUMN IF NOT EXISTS thoi_han_thanh_toan integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS phuong_thuc_tt text DEFAULT 'Chuyển khoản',
  ADD COLUMN IF NOT EXISTS avatar_url text DEFAULT '';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.nha_cung_cap TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nha_cung_cap TO authenticated;

ALTER TABLE public.nha_cung_cap ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ncc_doi_tac_full_access_anon ON public.nha_cung_cap;
CREATE POLICY ncc_doi_tac_full_access_anon
  ON public.nha_cung_cap
  FOR ALL
  TO anon
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS ncc_doi_tac_full_access_auth ON public.nha_cung_cap;
CREATE POLICY ncc_doi_tac_full_access_auth
  ON public.nha_cung_cap
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
