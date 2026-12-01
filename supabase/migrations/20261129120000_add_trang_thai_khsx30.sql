begin;

alter table public.ke_hoach_san_xuat_30_ngay
  add column if not exists trang_thai text not null default 'chinh_thuc'
    check (trang_thai in ('du_kien', 'chinh_thuc'));

comment on column public.ke_hoach_san_xuat_30_ngay.trang_thai is
  'du_kien = dong du kien/nhap thu (chua day sang Dieu Phoi Lenh Cat), chinh_thuc = da chot ke hoach chinh thuc.';

create index if not exists idx_khsx30_trang_thai on public.ke_hoach_san_xuat_30_ngay (trang_thai);

notify pgrst, 'reload schema';
commit;
