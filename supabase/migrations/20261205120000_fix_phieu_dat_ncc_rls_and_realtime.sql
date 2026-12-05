-- ============================================================================
-- 2026-12-05: Fix RLS & permissions for phieu_dat_ncc_san_xuat across both
-- anon and authenticated sessions (Select / Insert / Update / Delete) so all
-- ERP staff (e.g. Đoàn Văn Lý) can create, view, edit, and delete orders on
-- Supabase without "new row violates row-level security policy" errors, and
-- enable Realtime sync across devices.
-- ============================================================================

begin;

-- Allow NULL created_by when creating orders without Supabase Auth JWT or across team accounts
alter table public.phieu_dat_ncc_san_xuat
  alter column created_by drop not null;

-- Keep FK safe if a staff user is removed
alter table public.phieu_dat_ncc_san_xuat
  drop constraint if exists phieu_dat_ncc_san_xuat_created_by_fkey;

-- Allow all valid UI statuses including "Đã hủy"
alter table public.phieu_dat_ncc_san_xuat
  drop constraint if exists phieu_dat_ncc_trang_thai_check;
alter table public.phieu_dat_ncc_san_xuat
  add constraint phieu_dat_ncc_trang_thai_check
  check (trang_thai in ('Nháp', 'Đã gửi NCC', 'NCC xác nhận', 'Đang dệt', 'Hoàn thành', 'Đã giao', 'Đã hủy'));

alter table public.phieu_dat_ncc_san_xuat enable row level security;

grant select, insert, update, delete on public.phieu_dat_ncc_san_xuat to anon, authenticated;

-- Remove old restrictive authenticated-only & anon-only policies
drop policy if exists phieu_dat_ncc_select on public.phieu_dat_ncc_san_xuat;
drop policy if exists phieu_dat_ncc_insert on public.phieu_dat_ncc_san_xuat;
drop policy if exists phieu_dat_ncc_update on public.phieu_dat_ncc_san_xuat;
drop policy if exists phieu_dat_ncc_delete on public.phieu_dat_ncc_san_xuat;
drop policy if exists phieu_dat_ncc_san_xuat_write_anon on public.phieu_dat_ncc_san_xuat;
drop policy if exists phieu_dat_ncc_san_xuat_all on public.phieu_dat_ncc_san_xuat;

create policy phieu_dat_ncc_san_xuat_all
on public.phieu_dat_ncc_san_xuat for all
to anon, authenticated
using (true)
with check (true);

-- Ensure Realtime broadcasts INSERT / UPDATE / DELETE cleanly
alter table if exists public.phieu_dat_ncc_san_xuat replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'phieu_dat_ncc_san_xuat'
  ) then
    execute 'alter publication supabase_realtime add table public.phieu_dat_ncc_san_xuat';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
