begin;

-- SUA CONG THUC (chot voi nguoi dung 30/11/2026):
--   Gia vai = Gia soi + Gia det x (1 + hao hut det %) + Gia nhuom x (1 + hao hut nhuom %)
-- Truoc do ap nham: hao hut det tinh tren tien SOI va hao hut nhuom tinh tren tien MOC.
-- Cong thuc moi khop voi don gia vai thuc te dang dung (vd Trang 71.110 -> 71.585).

alter table public.bang_gia_mau_vai drop column if exists gia_vai_thanh_pham;
alter table public.bang_gia_mau_vai drop column if exists gia_vai_moc;

alter table public.bang_gia_mau_vai
  add column gia_vai_moc numeric
  generated always as (
    round(coalesce(gia_soi, 0) + coalesce(gia_det_gia_cong, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0))
  ) stored;

alter table public.bang_gia_mau_vai
  add column gia_vai_thanh_pham numeric
  generated always as (
    round(
      coalesce(gia_soi, 0)
      + coalesce(gia_det_gia_cong, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0)
      + coalesce(don_gia_gia_cong_gigatex, 0) * (1 + coalesce(hao_hut_nhuom, 0) / 100.0)
    )
  ) stored;

comment on column public.bang_gia_mau_vai.gia_vai_moc is
  'Gia vai moc (d/kg) = gia_soi + gia_det_gia_cong x (1 + hao_hut_det%). Tu dong tinh.';
comment on column public.bang_gia_mau_vai.gia_vai_thanh_pham is
  'Gia vai thanh pham (d/kg) = gia_vai_moc + gia nhuom x (1 + hao_hut_nhuom%). Tu dong tinh.';

notify pgrst, 'reload schema';
commit;
