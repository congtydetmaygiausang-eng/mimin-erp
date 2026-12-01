-- =================================================================
-- CHẠY 1 LẦN TRÊN SUPABASE SQL EDITOR
-- Bao gồm: (1) Fix RLS kho, (2) Migration lệnh dệt/nhuộm màu
-- =================================================================

-- ============================================================
-- 1. FIX RLS TRÊN BẢNG kho
-- Cho phép authenticated user đọc/ghi kho
-- ============================================================

-- Bật RLS (nếu chưa bật)
ALTER TABLE kho ENABLE ROW LEVEL SECURITY;

-- Xoá policy cũ nếu có, rồi tạo mới
DROP POLICY IF EXISTS "kho_authenticated_read"   ON kho;
DROP POLICY IF EXISTS "kho_authenticated_insert" ON kho;
DROP POLICY IF EXISTS "kho_authenticated_update" ON kho;
DROP POLICY IF EXISTS "kho_authenticated_delete" ON kho;

-- Policy: authenticated user có thể đọc tất cả
CREATE POLICY "kho_authenticated_read"
  ON kho FOR SELECT
  TO authenticated
  USING (true);

-- Policy: authenticated user có thể thêm mới
CREATE POLICY "kho_authenticated_insert"
  ON kho FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Policy: authenticated user có thể cập nhật
CREATE POLICY "kho_authenticated_update"
  ON kho FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Policy: authenticated user có thể xoá (tùy chọn)
CREATE POLICY "kho_authenticated_delete"
  ON kho FOR DELETE
  TO authenticated
  USING (true);

-- Tương tự cho giao_dich_kho
ALTER TABLE giao_dich_kho ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gdkho_authenticated_read"   ON giao_dich_kho;
DROP POLICY IF EXISTS "gdkho_authenticated_insert" ON giao_dich_kho;
DROP POLICY IF EXISTS "gdkho_authenticated_update" ON giao_dich_kho;

CREATE POLICY "gdkho_authenticated_read"
  ON giao_dich_kho FOR SELECT TO authenticated USING (true);
CREATE POLICY "gdkho_authenticated_insert"
  ON giao_dich_kho FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "gdkho_authenticated_update"
  ON giao_dich_kho FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- 2. MIGRATION: Thêm cột vào lenh_det_nhuom
-- ============================================================

ALTER TABLE lenh_det_nhuom
  ADD COLUMN IF NOT EXISTS so_cay_moc        integer        DEFAULT 0,
  ADD COLUMN IF NOT EXISTS so_kg_det_thuc_te numeric(12,2),
  ADD COLUMN IF NOT EXISTS gia_det           numeric(12,2)  DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ncc_nhuom_id      text           DEFAULT '',
  ADD COLUMN IF NOT EXISTS ten_ncc_nhuom     text           DEFAULT '';

-- RLS cho lenh_det_nhuom
ALTER TABLE lenh_det_nhuom ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lenh_det_nhuom_auth" ON lenh_det_nhuom;
CREATE POLICY "lenh_det_nhuom_auth"
  ON lenh_det_nhuom FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- 3. MIGRATION: Tạo bảng lenh_nhuom_mau
-- ============================================================

CREATE TABLE IF NOT EXISTS lenh_nhuom_mau (
  id              text          PRIMARY KEY,
  lenh_id         text          NOT NULL REFERENCES lenh_det_nhuom(id) ON DELETE CASCADE,
  vai_sku         text          NOT NULL,
  ten_mau         text          NOT NULL,
  so_kg_du_kien   numeric(12,2) NOT NULL DEFAULT 0,
  gia_nhuom       numeric(12,2) NOT NULL DEFAULT 0,
  so_kg_thuc_te   numeric(12,2),
  trang_thai      text          NOT NULL DEFAULT 'ChuaNhuom'
                  CONSTRAINT lenh_nhuom_mau_tt CHECK (trang_thai IN ('ChuaNhuom','HoanThanh')),
  ghi_chu         text          DEFAULT '',
  ngay_hoan_thanh date,
  ngay_tao        timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lenh_nhuom_mau_lenh_idx ON lenh_nhuom_mau(lenh_id);
CREATE INDEX IF NOT EXISTS lenh_nhuom_mau_tt_idx   ON lenh_nhuom_mau(trang_thai);

ALTER TABLE lenh_nhuom_mau ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lenh_nhuom_mau_auth" ON lenh_nhuom_mau;
CREATE POLICY "lenh_nhuom_mau_auth"
  ON lenh_nhuom_mau FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- XONG. Sau khi chạy SQL này, quay lại app để nhập sợi và tạo lệnh dệt.
-- ============================================================
