-- Chạy trên Supabase SQL Editor để cấp quyền bảng lenh_det_nhuom
-- (cũng fix luôn lenh_nhuom_mau nếu chưa có)

-- 1. Tắt RLS tạm thời rồi xoá policy cũ
ALTER TABLE lenh_det_nhuom DISABLE ROW LEVEL SECURITY;

ALTER TABLE lenh_det_nhuom ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lenh_det_nhuom_auth" ON lenh_det_nhuom;
DROP POLICY IF EXISTS "lenh_det_nhuom_all"  ON lenh_det_nhuom;

CREATE POLICY "lenh_det_nhuom_all"
  ON lenh_det_nhuom FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 2. Tương tự cho lenh_nhuom_mau
ALTER TABLE lenh_nhuom_mau DISABLE ROW LEVEL SECURITY;

ALTER TABLE lenh_nhuom_mau ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lenh_nhuom_mau_auth" ON lenh_nhuom_mau;
DROP POLICY IF EXISTS "lenh_nhuom_mau_all"  ON lenh_nhuom_mau;

CREATE POLICY "lenh_nhuom_mau_all"
  ON lenh_nhuom_mau FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Xác nhận
SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE tablename IN ('lenh_det_nhuom','lenh_nhuom_mau');
