-- Migration: gia von vai (sau hao hut det+nhuom) + cong no tu dong cho NCC gia cong det/nhuom
-- Chay 1 lan tren Supabase SQL Editor (hoac qua ket noi Postgres truc tiep)

-- 1. Them cot NCC det (song song voi ncc_nhuom da co) + cot gia von vao lenh_det_nhuom
ALTER TABLE lenh_det_nhuom
  ADD COLUMN IF NOT EXISTS ncc_det_id        text          DEFAULT '',
  ADD COLUMN IF NOT EXISTS ten_ncc_det       text          DEFAULT '',
  ADD COLUMN IF NOT EXISTS gia_soi_binh_quan numeric(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tong_chi_phi      numeric(12,2),
  ADD COLUMN IF NOT EXISTS gia_von_vai       numeric(12,2);

-- 2. Bang cong no gia cong vai (NCC det / NCC nhuom) - rieng voi bang cong_no (do la cong no lenh cat noi bo)
CREATE TABLE IF NOT EXISTS cong_no_gia_cong_vai (
  id               text          PRIMARY KEY,
  lenh_id          text          NOT NULL REFERENCES lenh_det_nhuom(id) ON DELETE CASCADE,
  ncc_id           text          NOT NULL DEFAULT '',
  ten_ncc          text          NOT NULL DEFAULT '',
  loai             text          NOT NULL CHECK (loai IN ('Det','Nhuom')),
  so_kg            numeric(12,2) NOT NULL DEFAULT 0,
  don_gia          numeric(12,2) NOT NULL DEFAULT 0,
  so_tien          numeric(12,2) NOT NULL DEFAULT 0,
  so_tien_da_tra   numeric(12,2) NOT NULL DEFAULT 0,
  trang_thai       text          NOT NULL DEFAULT 'ChuaThanhToan'
                   CHECK (trang_thai IN ('ChuaThanhToan','DaThanhToanMotPhan','DaThanhToan')),
  ghi_chu          text          DEFAULT '',
  ngay_tao         timestamptz   NOT NULL DEFAULT now(),
  ngay_thanh_toan  timestamptz
);

CREATE INDEX IF NOT EXISTS cong_no_gcv_lenh_idx ON cong_no_gia_cong_vai(lenh_id);
CREATE INDEX IF NOT EXISTS cong_no_gcv_ncc_idx  ON cong_no_gia_cong_vai(ncc_id);
CREATE INDEX IF NOT EXISTS cong_no_gcv_tt_idx   ON cong_no_gia_cong_vai(trang_thai);

ALTER TABLE cong_no_gia_cong_vai DISABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE cong_no_gia_cong_vai TO authenticated;
GRANT ALL ON TABLE cong_no_gia_cong_vai TO anon;
GRANT ALL ON TABLE cong_no_gia_cong_vai TO service_role;

-- 3. Dam bao kho.don_gia khong NULL mac dinh (dung de luu gia binh quan soi/vai)
ALTER TABLE kho ALTER COLUMN don_gia SET DEFAULT 0;
UPDATE kho SET don_gia = 0 WHERE don_gia IS NULL;
