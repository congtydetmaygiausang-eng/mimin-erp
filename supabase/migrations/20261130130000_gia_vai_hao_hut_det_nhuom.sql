begin;

-- Bo sung ty le hao hut de cong thuc gia vai minh bach, chinh duoc tung dong.
alter table public.bang_gia_mau_vai
  add column if not exists hao_hut_det numeric not null default 5,
  add column if not exists hao_hut_nhuom numeric not null default 4;

comment on column public.bang_gia_mau_vai.hao_hut_det is 'Ty le hao hut khau det (%). De co 1kg vai moc can (1 + %) kg soi.';
comment on column public.bang_gia_mau_vai.hao_hut_nhuom is 'Ty le hao hut khau nhuom (%). De co 1kg vai thanh pham can (1 + %) kg vai moc.';

-- Gia det gia cong: 10.500 d/kg cho tat ca mau
update public.bang_gia_mau_vai set gia_det_gia_cong = 10500;

-- Tinh lai cong thuc day du:
--   Gia vai moc      = gia_soi x (1 + hao_hut_det%) + gia_det_gia_cong
--   Gia vai thanh pham = Gia vai moc x (1 + hao_hut_nhuom%) + gia nhuom gia cong
alter table public.bang_gia_mau_vai drop column if exists gia_vai_thanh_pham;
alter table public.bang_gia_mau_vai drop column if exists gia_vai_moc;

alter table public.bang_gia_mau_vai
  add column gia_vai_moc numeric
  generated always as (
    round(coalesce(gia_soi, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0) + coalesce(gia_det_gia_cong, 0))
  ) stored;

alter table public.bang_gia_mau_vai
  add column gia_vai_thanh_pham numeric
  generated always as (
    round(
      (coalesce(gia_soi, 0) * (1 + coalesce(hao_hut_det, 0) / 100.0) + coalesce(gia_det_gia_cong, 0))
        * (1 + coalesce(hao_hut_nhuom, 0) / 100.0)
      + coalesce(don_gia_gia_cong_gigatex, 0)
    )
  ) stored;

comment on column public.bang_gia_mau_vai.gia_vai_moc is
  'Gia vai moc (d/kg) = gia_soi x (1 + hao_hut_det%) + gia_det_gia_cong. Tu dong tinh.';
comment on column public.bang_gia_mau_vai.gia_vai_thanh_pham is
  'Gia vai thanh pham (d/kg) = gia_vai_moc x (1 + hao_hut_nhuom%) + gia nhuom gia cong. Tu dong tinh.';

notify pgrst, 'reload schema';
commit;
