-- ============================================================================
-- 2026-12-04: Báo cáo công việc cuối ca theo khâu (Cắt, Khuy nút, Ủi, Gấp xếp,
--             Media - số lượng mã ảnh hoàn tất, Khác) & Định mức/người/ngày.
-- Bật RLS + Realtime + REPLICA IDENTITY FULL để đồng bộ tức thì mọi thiết bị.
-- ============================================================================

begin;

create table if not exists public.bao_cao_cong_viec (
  id text primary key,
  ma_nv text not null,
  ho_ten text not null default '',
  bo_phan text not null default '',
  ngay text not null,
  cham_cong_id text,
  khau text not null check (khau in ('cat', 'khuy_nut', 'ui', 'gap_xep', 'media', 'khac')),
  lenh_cat_id text,
  ma_sp text,
  san_luong integer not null check (san_luong >= 0),
  san_luong_loi integer not null default 0 check (san_luong_loi >= 0),
  so_gio_lam numeric(5,2) not null default 0 check (so_gio_lam >= 0),
  dinh_muc_ngay integer not null default 0 check (dinh_muc_ngay >= 0),
  ghi_chu text not null default '',
  trang_thai_duyet text not null default 'da_gui' check (trang_thai_duyet in ('da_gui', 'da_duyet')),
  auth_user_id uuid,
  updated_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bao_cao_cong_viec_ngay on public.bao_cao_cong_viec (ngay);
create index if not exists idx_bao_cao_cong_viec_ma_nv_ngay on public.bao_cao_cong_viec (ma_nv, ngay);
create index if not exists idx_bao_cao_cong_viec_khau_ngay on public.bao_cao_cong_viec (khau, ngay);

create table if not exists public.cau_hinh_dinh_muc_khau (
  khau text primary key check (khau in ('cat', 'khuy_nut', 'ui', 'gap_xep', 'media', 'khac')),
  dinh_muc_ngay integer not null default 0 check (dinh_muc_ngay >= 0),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.bao_cao_cong_viec to anon, authenticated;
grant select, insert, update, delete on public.cau_hinh_dinh_muc_khau to anon, authenticated;

alter table public.bao_cao_cong_viec enable row level security;
alter table public.cau_hinh_dinh_muc_khau enable row level security;

drop policy if exists bao_cao_cong_viec_all on public.bao_cao_cong_viec;
create policy bao_cao_cong_viec_all
on public.bao_cao_cong_viec for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists cau_hinh_dinh_muc_khau_all on public.cau_hinh_dinh_muc_khau;
create policy cau_hinh_dinh_muc_khau_all
on public.cau_hinh_dinh_muc_khau for all
to anon, authenticated
using (true)
with check (true);

alter table if exists public.bao_cao_cong_viec replica identity full;
alter table if exists public.cau_hinh_dinh_muc_khau replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'bao_cao_cong_viec',
    'cau_hinh_dinh_muc_khau'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
