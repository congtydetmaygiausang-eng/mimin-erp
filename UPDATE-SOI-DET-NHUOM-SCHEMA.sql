-- Chạy 1 lần trên Supabase SQL Editor
-- Cập nhật schema cho flow 4 bước: Sợi → Dệt mộc → Nhuộm vải → Kho TP

-- 1. Thêm trạng thái Da_det vào lenh_det_nhuom
ALTER TABLE lenh_det_nhuom DROP CONSTRAINT IF EXISTS lenh_det_nhuom_tt_check;
ALTER TABLE lenh_det_nhuom ADD CONSTRAINT lenh_det_nhuom_tt_check
  CHECK (trang_thai IN ('Dang_det', 'Da_det', 'Dang_nhuom', 'Hoan_thanh'));

-- 2. Tạo bảng kế hoạch mua sợi
CREATE TABLE IF NOT EXISTS ke_hoach_soi (
  id            text          PRIMARY KEY,
  ten_soi       text          NOT NULL DEFAULT '',
  loai_soi      text          DEFAULT '',
  so_kg_du_kien numeric(12,2) DEFAULT 0,
  ncc_du_kien   text          DEFAULT '',
  ngay_du_kien  date,
  ghi_chu       text          DEFAULT '',
  trang_thai    text          NOT NULL DEFAULT 'Cho'
                CONSTRAINT ke_hoach_soi_tt_check CHECK (trang_thai IN ('Cho','DangMua','DaMua')),
  ngay_tao      timestamptz   NOT NULL DEFAULT now(),
  nguoi_tao     text          DEFAULT ''
);

CREATE INDEX IF NOT EXISTS ke_hoach_soi_tt_idx ON ke_hoach_soi(trang_thai);
