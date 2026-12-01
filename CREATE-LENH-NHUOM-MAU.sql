-- Chạy 1 lần trên Supabase SQL Editor
-- Thêm cột vào lenh_det_nhuom + tạo bảng lenh_nhuom_mau cho theo dõi từng màu

-- 1. Thêm cột mới vào lenh_det_nhuom
ALTER TABLE lenh_det_nhuom
  ADD COLUMN IF NOT EXISTS so_cay_moc        integer        DEFAULT 0,
  ADD COLUMN IF NOT EXISTS so_kg_det_thuc_te numeric(12,2),
  ADD COLUMN IF NOT EXISTS gia_det           numeric(12,2)  DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ncc_nhuom_id      text           DEFAULT '',
  ADD COLUMN IF NOT EXISTS ten_ncc_nhuom     text           DEFAULT '';

-- 2. Tạo bảng lenh_nhuom_mau (theo dõi nhuộm từng màu)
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
  ngay_hoan_thanh date,
  ngay_tao        timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lenh_nhuom_mau_lenh_idx ON lenh_nhuom_mau(lenh_id);
CREATE INDEX IF NOT EXISTS lenh_nhuom_mau_tt_idx   ON lenh_nhuom_mau(trang_thai);
