-- Chạy trên Supabase SQL Editor
-- Kiểm tra + tắt hẳn RLS trên lenh_det_nhuom và lenh_nhuom_mau
-- (ERP nội bộ, mọi user authenticated đều tin cậy — không cần RLS phức tạp ở 2 bảng này)

-- 1. Xem policy + trạng thái RLS hiện tại (để biết vì sao vẫn bị chặn)
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE tablename IN ('lenh_det_nhuom','lenh_nhuom_mau');

SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE tablename IN ('lenh_det_nhuom','lenh_nhuom_mau');

-- 2. Tắt hẳn RLS (đơn giản và chắc chắn nhất cho ERP nội bộ)
ALTER TABLE lenh_det_nhuom DISABLE ROW LEVEL SECURITY;
ALTER TABLE lenh_nhuom_mau DISABLE ROW LEVEL SECURITY;

-- 3. Xác nhận lại sau khi tắt
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE tablename IN ('lenh_det_nhuom','lenh_nhuom_mau');
