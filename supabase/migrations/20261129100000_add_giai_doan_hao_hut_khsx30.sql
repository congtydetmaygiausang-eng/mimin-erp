begin;

alter table public.ke_hoach_san_xuat_30_ngay
  add column if not exists giai_doan smallint not null default 1 check (giai_doan in (1, 2, 3)),
  add column if not exists dm_bo_co numeric(8, 4) not null default 0 check (dm_bo_co >= 0),
  add column if not exists hao_hut_cat numeric(5, 2) not null default 5 check (hao_hut_cat >= 0),
  add column if not exists hao_hut_nhuom numeric(5, 2) not null default 8 check (hao_hut_nhuom >= 0);

comment on column public.ke_hoach_san_xuat_30_ngay.giai_doan is 'Giai doan thuc hien trong chu ky 30 ngay: 1, 2 hoac 3.';
comment on column public.ke_hoach_san_xuat_30_ngay.dm_bo_co is 'Dinh muc vai bo co/phoi (kg/SP), tach rieng voi dm_vai_chinh.';
comment on column public.ke_hoach_san_xuat_30_ngay.hao_hut_cat is 'Ty le hao hut khi cat (%), ap dung cho vai chinh + vai bo/phoi.';
comment on column public.ke_hoach_san_xuat_30_ngay.hao_hut_nhuom is 'Ty le hao hut khi nhuom (%), ap dung tren tong vai thanh pham de ra vai moc can nhuom.';

create index if not exists idx_khsx30_giai_doan on public.ke_hoach_san_xuat_30_ngay (giai_doan);

notify pgrst, 'reload schema';
commit;
