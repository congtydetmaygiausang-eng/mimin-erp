-- ============================================================================
-- 2026-12-04:
-- 1) Tạo bảng san_luong_toi_thieu_gia_cong lưu chỉ tiêu sản lượng tối thiểu
--    của từng đối tác gia công (Tổ may + In/Thêu) đồng bộ giữa mọi user/thiết bị.
-- 2) Bật Supabase Realtime + REPLICA IDENTITY FULL + quyền đồng nhất trên
--    lenh_cat, mau_cong_doan, mau_chi_phi, bang_chi_phi_co_dinh và
--    san_luong_toi_thieu_gia_cong để mọi user/thiết bị thấy 100% dữ liệu giống nhau.
-- ============================================================================

begin;

create table if not exists public.san_luong_toi_thieu_gia_cong (
  ma_doi_tac text primary key,
  san_luong_toi_thieu integer not null check (san_luong_toi_thieu >= 0),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.san_luong_toi_thieu_gia_cong to anon, authenticated;

alter table public.san_luong_toi_thieu_gia_cong enable row level security;

drop policy if exists san_luong_toi_thieu_gc_select on public.san_luong_toi_thieu_gia_cong;
create policy san_luong_toi_thieu_gc_select
on public.san_luong_toi_thieu_gia_cong for select
to anon, authenticated
using (true);

drop policy if exists san_luong_toi_thieu_gc_write on public.san_luong_toi_thieu_gia_cong;
create policy san_luong_toi_thieu_gc_write
on public.san_luong_toi_thieu_gia_cong for all
to anon, authenticated
using (true)
with check (true);

-- Bảo đảm mọi bảng Lệnh cắt & Chi phí / Chỉ tiêu gia công đều mở SELECT/CRUD cho hệ thống
grant select, insert, update, delete on public.lenh_cat to anon, authenticated;
grant select, insert, update, delete on public.mau_cong_doan to anon, authenticated;
grant select, insert, update, delete on public.mau_chi_phi to anon, authenticated;
grant select, insert, update, delete on public.bang_chi_phi_co_dinh to anon, authenticated;

drop policy if exists lenh_cat_select on public.lenh_cat;
drop policy if exists lenh_cat_select_all on public.lenh_cat;
create policy lenh_cat_select_all
on public.lenh_cat for select
to anon, authenticated
using (true);

drop policy if exists mau_chi_phi_select_all on public.mau_chi_phi;
create policy mau_chi_phi_select_all
on public.mau_chi_phi for select
to anon, authenticated
using (true);

drop policy if exists mau_chi_phi_write_all on public.mau_chi_phi;
create policy mau_chi_phi_write_all
on public.mau_chi_phi for all
to anon, authenticated
using (true)
with check (true);

-- REPLICA IDENTITY FULL + thêm vào supabase_realtime để DELETE/UPDATE phát đủ payload realtime
alter table if exists public.lenh_cat replica identity full;
alter table if exists public.mau_cong_doan replica identity full;
alter table if exists public.mau_chi_phi replica identity full;
alter table if exists public.bang_chi_phi_co_dinh replica identity full;
alter table if exists public.san_luong_toi_thieu_gia_cong replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'lenh_cat',
    'mau_cong_doan',
    'mau_chi_phi',
    'bang_chi_phi_co_dinh',
    'san_luong_toi_thieu_gia_cong'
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
