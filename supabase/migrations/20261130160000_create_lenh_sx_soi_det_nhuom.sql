begin;

-- "Lenh SX vai (Moc/Mau)" trong module San Xuat Soi-Det-Nhuom (/san-xuat-erp)
-- truoc gio CHI luu o localStorage key "mimin_lenh_tong_list" -> moi may/trinh
-- duyet thay du lieu khac nhau, xoa cache la mat. Chuyen sang Supabase de dong bo
-- that. Dung 1 cot jsonb `data` chua nguyen record (nhieu truong long nhau:
-- danhSachSoi, danhSachMau, giaVonTheoMau, anh chung tu...) de khong phai liet ke
-- hang chuc cot va giam rui ro sai lech khi migrate - giong quy uoc da dung o
-- bang permission_settings.matrix.

create table if not exists public.lenh_sx_soi_det_nhuom (
  id text primary key,
  ngay_tao timestamptz not null default now(),
  trang_thai text not null default 'Đang sản xuất',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.lenh_sx_soi_det_nhuom is
  'Lenh SX vai (Soi -> Det -> Nhuom -> Kho TP), thay the localStorage key mimin_lenh_tong_list.';
comment on column public.lenh_sx_soi_det_nhuom.data is
  'Toan bo record LenhSXRecord (danh sach soi, danh sach mau nhuom, gia von, anh chung tu...).';

create index if not exists idx_lenh_sx_soi_det_nhuom_ngay_tao on public.lenh_sx_soi_det_nhuom (ngay_tao desc);

-- App dung phien dang nhap rieng (khong phai Supabase Auth) -> trinh duyet luon
-- chay vai tro anon. Cap quyen dong bo voi cac bang nghiep vu khac.
grant select, insert, update, delete on public.lenh_sx_soi_det_nhuom to anon, authenticated;

drop policy if exists lenh_sx_soi_det_nhuom_all_anon on public.lenh_sx_soi_det_nhuom;
create policy lenh_sx_soi_det_nhuom_all_anon
on public.lenh_sx_soi_det_nhuom for all
to anon
using (true)
with check (true);

notify pgrst, 'reload schema';
commit;
