begin;

alter table public.ke_hoach_san_xuat_30_ngay
  add column if not exists ngay_bat_dau date,
  add column if not exists ngay_ket_thuc date;

comment on column public.ke_hoach_san_xuat_30_ngay.ngay_bat_dau is 'Ngay bat dau cat/san xuat cho dong ke hoach nay (lich thuc te).';
comment on column public.ke_hoach_san_xuat_30_ngay.ngay_ket_thuc is 'Ngay ket thuc/ra hang cho dong ke hoach nay (lich thuc te).';

notify pgrst, 'reload schema';
commit;
