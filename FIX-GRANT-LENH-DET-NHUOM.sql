-- Chạy trên Supabase SQL Editor
-- Cấp quyền GRANT cho bảng lenh_det_nhuom và lenh_nhuom_mau

GRANT ALL ON TABLE lenh_det_nhuom TO authenticated;
GRANT ALL ON TABLE lenh_det_nhuom TO anon;
GRANT ALL ON TABLE lenh_det_nhuom TO service_role;

GRANT ALL ON TABLE lenh_nhuom_mau TO authenticated;
GRANT ALL ON TABLE lenh_nhuom_mau TO anon;
GRANT ALL ON TABLE lenh_nhuom_mau TO service_role;

-- Xác nhận
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_name IN ('lenh_det_nhuom','lenh_nhuom_mau')
  AND grantee IN ('authenticated','anon','service_role')
ORDER BY table_name, grantee, privilege_type;
