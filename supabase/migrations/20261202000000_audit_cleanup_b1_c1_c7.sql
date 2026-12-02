-- ============================================================
-- AUDIT CLEANUP 2026-12-02
-- Dry-run approved by user 2026-11-30
-- A1: Delete 4 test kho entries (0 kg, test SKUs)
-- A2: Delete 3 Hoan_thanh lenh_det_nhuom (linked test lệnh)
-- B1: Rename camelCase columns in cong_nhan_gia_cong → snake_case
-- C1: Add RLS policies to kho
-- C2: Add RLS policies to cong_no_gia_cong_vai
-- C3: Add SELECT policy to don_hang
-- C4: Add SELECT policy to lenh_cat
-- C5: Add SELECT/INSERT/UPDATE to lenh_det_nhuom
-- C6: Add SELECT/INSERT/UPDATE to lenh_nhuom_mau
-- C7: Add SELECT policy to khach_hang
-- NOTE: LDN-MX5F86Y4 (COTTON-STAGE, Dang_nhuom) is HELD — delete manually if needed
-- ============================================================


-- ── A1 + A2: Delete test/seed data ──────────────────────────────────────────

-- lenh_nhuom_mau child rows first (FK dependency)
DELETE FROM lenh_nhuom_mau
  WHERE lenh_det_nhuom_id IN ('LDN-MX4YEI1V', 'LDN-MX51DUXS', 'LDN-MX5ECU2J');

-- test lenh_det_nhuom rows (Hoan_thanh only)
DELETE FROM lenh_det_nhuom
  WHERE id IN ('LDN-MX4YEI1V', 'LDN-MX51DUXS', 'LDN-MX5ECU2J');

-- giao_dich_kho rows linked to test SKUs (cascade-safe)
DELETE FROM giao_dich_kho
  WHERE sku IN ('COTTON-TESTV', 'COTTON-GVTEST', 'COTTON-TLTEST', 'COTTON-STAGE');

-- test kho entries (all 0 kg)
DELETE FROM kho
  WHERE sku IN ('COTTON-TESTV', 'COTTON-GVTEST', 'COTTON-TLTEST', 'COTTON-STAGE');


-- ── B1: cong_nhan_gia_cong – rename camelCase → snake_case ──────────────────
-- Note: writes were broken before this fix because supabaseUpsert converts
-- hoTen → ho_ten before sending to DB, but the column was named "hoTen".
-- After rename, reads & writes both work correctly via the sync helper.

ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "hoTen"    TO ho_ten;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "loaiHang" TO loai_hang;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "soTho"    TO so_tho;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "diaChi"   TO dia_chi;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "ghiChu"   TO ghi_chu;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "trangThai" TO trang_thai;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "nguoiTao" TO nguoi_tao;
ALTER TABLE cong_nhan_gia_cong RENAME COLUMN "ngayTao"  TO ngay_tao;


-- ── C1: kho – add RLS (currently 0 policies = fully exposed) ────────────────

ALTER TABLE kho ENABLE ROW LEVEL SECURITY;

CREATE POLICY "kho_select"
  ON kho FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "kho_insert"
  ON kho FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "kho_update"
  ON kho FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "kho_delete"
  ON kho FOR DELETE
  USING (auth.uid() IS NOT NULL);


-- ── C2: cong_no_gia_cong_vai – add RLS (currently 0 policies) ───────────────

ALTER TABLE cong_no_gia_cong_vai ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cong_no_select"
  ON cong_no_gia_cong_vai FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "cong_no_insert"
  ON cong_no_gia_cong_vai FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "cong_no_update"
  ON cong_no_gia_cong_vai FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "cong_no_delete"
  ON cong_no_gia_cong_vai FOR DELETE
  USING (auth.uid() IS NOT NULL);


-- ── C3: don_hang – add missing SELECT policy ────────────────────────────────

CREATE POLICY "don_hang_select"
  ON don_hang FOR SELECT
  USING (auth.uid() IS NOT NULL);


-- ── C4: lenh_cat – add missing SELECT policy ────────────────────────────────

CREATE POLICY "lenh_cat_select"
  ON lenh_cat FOR SELECT
  USING (auth.uid() IS NOT NULL);


-- ── C5: lenh_det_nhuom – add SELECT / INSERT / UPDATE ───────────────────────

CREATE POLICY "lenh_det_nhuom_select"
  ON lenh_det_nhuom FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "lenh_det_nhuom_insert"
  ON lenh_det_nhuom FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "lenh_det_nhuom_update"
  ON lenh_det_nhuom FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);


-- ── C6: lenh_nhuom_mau – add SELECT / INSERT / UPDATE ───────────────────────

CREATE POLICY "lenh_nhuom_mau_select"
  ON lenh_nhuom_mau FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "lenh_nhuom_mau_insert"
  ON lenh_nhuom_mau FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "lenh_nhuom_mau_update"
  ON lenh_nhuom_mau FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);


-- ── C7: khach_hang – add missing SELECT policy (903 rows unreachable) ───────

CREATE POLICY "khach_hang_select"
  ON khach_hang FOR SELECT
  USING (auth.uid() IS NOT NULL);
