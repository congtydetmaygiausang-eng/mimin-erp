-- Chạy trên Supabase SQL Editor
-- Bổ sung trạng thái 'Da_det' (Đã dệt - vải mộc chờ nhuộm) vào check constraint
-- App dùng 4 trạng thái: Dang_det -> Da_det -> Dang_nhuom -> Hoan_thanh
-- nhưng constraint cũ chỉ cho phép 3 giá trị, thiếu Da_det

ALTER TABLE lenh_det_nhuom DROP CONSTRAINT IF EXISTS lenh_det_nhuom_tt_check;

ALTER TABLE lenh_det_nhuom
  ADD CONSTRAINT lenh_det_nhuom_tt_check
  CHECK (trang_thai IN ('Dang_det', 'Da_det', 'Dang_nhuom', 'Hoan_thanh'));

-- Xác nhận
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'lenh_det_nhuom'::regclass AND contype = 'c';
