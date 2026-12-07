-- ============================================================================
-- 2026-12-07: Fix lenh_cat (and khsx) RLS policies for UPDATE/INSERT/DELETE
-- across both anon and authenticated sessions, and auto-update updated_at.
--
-- Why:
-- 1) App uses local/TTL user sessions alongside Supabase Auth; when a browser
--    runs with the `anon` role or an expired JWT, an UPDATE on `lenh_cat`
--    blocked by an authenticated-only RLS policy silently matches 0 rows
--    (HTTP 200, data = []) so stage edits (In/Thêu, May áo...) on drafts
--    appear saved locally then revert on sync.
-- 2) Earlier 20261204113000 recreated `lenh_cat_select_all` (SELECT only)
--    without ensuring a unified FOR ALL policy for anon + authenticated.
-- ============================================================================

begin;

alter table if exists public.lenh_cat enable row level security;
alter table if exists public.khsx enable row level security;

grant select, insert, update, delete on public.lenh_cat to anon, authenticated;
grant select, insert, update, delete on public.khsx to anon, authenticated;
grant select, insert, update, delete on public.mau_cong_doan to anon, authenticated;
grant select, insert, update, delete on public.mau_chi_phi to anon, authenticated;

-- Clean up partial / restrictive policies on lenh_cat
drop policy if exists "Allow all for authenticated" on public.lenh_cat;
drop policy if exists lenh_cat_select on public.lenh_cat;
drop policy if exists lenh_cat_select_all on public.lenh_cat;
drop policy if exists lenh_cat_insert on public.lenh_cat;
drop policy if exists lenh_cat_update on public.lenh_cat;
drop policy if exists lenh_cat_delete on public.lenh_cat;
drop policy if exists lenh_cat_all on public.lenh_cat;

create policy lenh_cat_all
on public.lenh_cat for all
to anon, authenticated
using (true)
with check (true);

-- Ensure khsx can also be synced from LenhCatModal without RLS rejection
drop policy if exists "Allow all for authenticated" on public.khsx;
drop policy if exists khsx_select on public.khsx;
drop policy if exists khsx_insert on public.khsx;
drop policy if exists khsx_update on public.khsx;
drop policy if exists khsx_delete on public.khsx;
drop policy if exists khsx_all on public.khsx;

create policy khsx_all
on public.khsx for all
to anon, authenticated
using (true)
with check (true);

-- Auto-stamp updated_at on every lenh_cat UPDATE
create or replace function public.set_lenh_cat_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_lenh_cat_updated_at on public.lenh_cat;
create trigger trg_lenh_cat_updated_at
before update on public.lenh_cat
for each row
execute function public.set_lenh_cat_updated_at();

notify pgrst, 'reload schema';

commit;
