-- Bảng Lệnh Dệt Nhuộm (3 bước đơn giản: Kho sợi → Dệt & Nhuộm → Kho vải TP)
-- Chạy 1 lần trên Supabase SQL Editor

CREATE TABLE IF NOT EXISTS lenh_det_nhuom (
  id            text        PRIMARY KEY,
  ma_lo_soi     text        NOT NULL,
  ten_soi       text        NOT NULL DEFAULT '',
  so_kg_soi     numeric(12,2) NOT NULL DEFAULT 0,
  xuong_det     text        DEFAULT '',
  xuong_nhuom   text        DEFAULT '',
  mau_nhuom     text        DEFAULT '',
  so_kg_vai_tp  numeric(12,2),
  trang_thai    text        NOT NULL DEFAULT 'Dang_det',
  ghi_chu       text        DEFAULT '',
  ngay_tao      timestamptz NOT NULL DEFAULT now(),
  nguoi_tao     text        DEFAULT '',
  CONSTRAINT lenh_det_nhuom_tt_check
    CHECK (trang_thai IN ('Dang_det', 'Dang_nhuom', 'Hoan_thanh'))
);

CREATE INDEX IF NOT EXISTS lenh_det_nhuom_tt_idx       ON lenh_det_nhuom(trang_thai);
CREATE INDEX IF NOT EXISTS lenh_det_nhuom_soi_idx      ON lenh_det_nhuom(ma_lo_soi);
CREATE INDEX IF NOT EXISTS lenh_det_nhuom_ngay_tao_idx ON lenh_det_nhuom(ngay_tao DESC);

-- Enable RLS (optional - bỏ comment nếu cần)
-- ALTER TABLE lenh_det_nhuom ENABLE ROW LEVEL SECURITY;
-- CREATE POLICY "allow_all" ON lenh_det_nhuom FOR ALL USING (true) WITH CHECK (true);
