-- Migration: them moc thoi gian tung khau (de in phieu + xem hao hut tung khau)
-- Chay 1 lan tren Supabase SQL Editor (hoac qua ket noi Postgres truc tiep)

ALTER TABLE lenh_det_nhuom
  ADD COLUMN IF NOT EXISTS ngay_hoan_thanh_det timestamptz,
  ADD COLUMN IF NOT EXISTS ngay_xuat_moc       timestamptz,
  ADD COLUMN IF NOT EXISTS ngay_hoan_thanh     timestamptz;
