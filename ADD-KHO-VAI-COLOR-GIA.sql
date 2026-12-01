-- Thêm cột màu vải và giá nhuộm mặc định vào bảng kho
-- Chạy trên Supabase SQL Editor

ALTER TABLE kho
  ADD COLUMN IF NOT EXISTS hex_mau            TEXT          DEFAULT '#90a4ae',
  ADD COLUMN IF NOT EXISTS gia_nhuom_mac_dinh NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mo_ta              TEXT          DEFAULT '';

-- Cập nhật màu tự động cho các VAI đang có trong kho
UPDATE kho SET hex_mau = '#f8f8f8' WHERE loai = 'Vai' AND (ten_vt ILIKE '%trắng%' OR ten_vt ILIKE '%white%');
UPDATE kho SET hex_mau = '#1a1a1a' WHERE loai = 'Vai' AND (ten_vt ILIKE '%đen%' OR ten_vt ILIKE '%black%');
UPDATE kho SET hex_mau = '#1a237e' WHERE loai = 'Vai' AND ten_vt ILIKE '%navy%';
UPDATE kho SET hex_mau = '#e53935' WHERE loai = 'Vai' AND (ten_vt ILIKE '%đỏ%' OR ten_vt ILIKE '%red%');
UPDATE kho SET hex_mau = '#43a047' WHERE loai = 'Vai' AND (ten_vt ILIKE '%xanh lá%' OR ten_vt ILIKE '%green%');
UPDATE kho SET hex_mau = '#1e88e5' WHERE loai = 'Vai' AND ten_vt ILIKE '%xanh%';
UPDATE kho SET hex_mau = '#795548' WHERE loai = 'Vai' AND (ten_vt ILIKE '%nâu%' OR ten_vt ILIKE '%brown%');
UPDATE kho SET hex_mau = '#fdd835' WHERE loai = 'Vai' AND (ten_vt ILIKE '%vàng%' OR ten_vt ILIKE '%yellow%');
UPDATE kho SET hex_mau = '#f06292' WHERE loai = 'Vai' AND (ten_vt ILIKE '%hồng%' OR ten_vt ILIKE '%pink%');
UPDATE kho SET hex_mau = '#8e24aa' WHERE loai = 'Vai' AND (ten_vt ILIKE '%tím%' OR ten_vt ILIKE '%purple%');
UPDATE kho SET hex_mau = '#757575' WHERE loai = 'Vai' AND (ten_vt ILIKE '%xám%' OR ten_vt ILIKE '%grey%' OR ten_vt ILIKE '%gray%');
UPDATE kho SET hex_mau = '#d7ccc8' WHERE loai = 'Vai' AND (ten_vt ILIKE '%be%' OR ten_vt ILIKE '%beige%' OR ten_vt ILIKE '%kem%');

-- Xác nhận
SELECT sku, ten_vt, hex_mau, gia_nhuom_mac_dinh FROM kho WHERE loai = 'Vai' ORDER BY ten_vt;
