begin;

-- Bo sung VAT khau soi 8% (chot 30/11/2026).
-- Cong thuc day du:
--   Gia vai = Gia soi x (1 + VAT soi %)
--           + Gia det x (1 + hao hut det %)
--           + Gia nhuom x (1 + hao hut nhuom %)
alter table public.bang_gia_mau_vai
  add column if not exists vat_soi numeric not null default 8;

comment on column public.bang_gia_mau_vai.vat_soi is 'Thue VAT khau soi (%).';

alter table public.bang_gia_mau_vai drop column if exists gia_vai_thanh_pham;
alter table public.bang_gia_mau_vai drop column if exists gia_vai_moc;

alter table public.bang_gia_mau_vai
  add column gia_vai_moc numeric
  generated always as (
    round(
      coalesce(gia_soi, 0) * (1 + coalesce(vat_soi, 0) / 100.0)
      + coalesce(gia_det_gia_cong, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0)
    )
  ) stored;

alter table public.bang_gia_mau_vai
  add column gia_vai_thanh_pham numeric
  generated always as (
    round(
      coalesce(gia_soi, 0) * (1 + coalesce(vat_soi, 0) / 100.0)
      + coalesce(gia_det_gia_cong, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0)
      + coalesce(don_gia_gia_cong_gigatex, 0) * (1 + coalesce(hao_hut_nhuom, 0) / 100.0)
    )
  ) stored;

comment on column public.bang_gia_mau_vai.gia_vai_moc is
  'Gia vai moc (d/kg) = gia_soi x (1 + vat_soi%) + gia_det x (1 + hao_hut_det%). Tu dong tinh.';
comment on column public.bang_gia_mau_vai.gia_vai_thanh_pham is
  'Gia vai thanh pham (d/kg) = gia_vai_moc + gia nhuom x (1 + hao_hut_nhuom%). Tu dong tinh.';

notify pgrst, 'reload schema';
commit;
