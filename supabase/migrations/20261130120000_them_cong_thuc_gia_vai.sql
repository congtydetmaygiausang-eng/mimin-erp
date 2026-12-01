begin;

-- Cong thuc gia vai thanh pham (d/kg):
--   Gia Soi (mac dinh 46.000) + Gia Det Gia Cong + Gia Nhuom Gia Cong
-- Gia nhuom lay tu cot san co `don_gia_gia_cong_gigatex`.
alter table public.bang_gia_mau_vai
  add column if not exists gia_soi numeric not null default 46000,
  add column if not exists gia_det_gia_cong numeric not null default 0;

comment on column public.bang_gia_mau_vai.gia_soi is 'Gia soi (d/kg) - mac dinh 46.000.';
comment on column public.bang_gia_mau_vai.gia_det_gia_cong is 'Don gia det gia cong (d/kg).';

-- Cot tinh tu dong, khong the nhap tay -> luon dung cong thuc
alter table public.bang_gia_mau_vai
  drop column if exists gia_vai_thanh_pham;

alter table public.bang_gia_mau_vai
  add column gia_vai_thanh_pham numeric
  generated always as (
    coalesce(gia_soi, 0) + coalesce(gia_det_gia_cong, 0) + coalesce(don_gia_gia_cong_gigatex, 0)
  ) stored;

comment on column public.bang_gia_mau_vai.gia_vai_thanh_pham is
  'Gia vai thanh pham = gia_soi + gia_det_gia_cong + don_gia_gia_cong_gigatex (tu dong tinh).';

-- Cap quyen dong bo voi cac bang nghiep vu khac (app chay vai tro anon)
grant select, insert, update, delete on public.bang_gia_mau_vai to anon, authenticated;

notify pgrst, 'reload schema';
commit;
