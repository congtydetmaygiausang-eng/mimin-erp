-- Cho phép lưu loai_sp = 'Quan' cho các đơn hàng Quần riêng lẻ trên lenh_cat, khsx và don_hang
-- Đồng thời giữ nguyên toàn bộ 6 phân loại cũ ('AoTru', 'AoCoTron', 'BoTru', 'BoCoTron', 'AoPolo', 'PhuKien')

ALTER TABLE public.lenh_cat DROP CONSTRAINT IF EXISTS lenh_cat_loai_sp_check;
ALTER TABLE public.lenh_cat ADD CONSTRAINT lenh_cat_loai_sp_check
  CHECK (loai_sp IN ('AoTru', 'AoCoTron', 'BoTru', 'BoCoTron', 'AoPolo', 'Quan', 'PhuKien'));

ALTER TABLE public.khsx DROP CONSTRAINT IF EXISTS khsx_loai_sp_check;
ALTER TABLE public.khsx ADD CONSTRAINT khsx_loai_sp_check
  CHECK (loai_sp IN ('AoTru', 'AoCoTron', 'BoTru', 'BoCoTron', 'AoPolo', 'Quan', 'PhuKien', NULL, ''));

ALTER TABLE public.don_hang DROP CONSTRAINT IF EXISTS don_hang_loai_sp_check;
ALTER TABLE public.don_hang ADD CONSTRAINT don_hang_loai_sp_check
  CHECK (loai_sp IN ('AoTru', 'AoCoTron', 'BoTru', 'BoCoTron', 'AoPolo', 'Quan', 'PhuKien', NULL, ''));
