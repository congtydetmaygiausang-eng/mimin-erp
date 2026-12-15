-- ============================================================================
-- 2026-12-15: Ensure authenticated ERP admins can read, update, insert, and
-- delete rows in public.users via Supabase RLS cleanly (preventing stale F5
-- state and supporting direct admin fallback when server routes are offline).
-- ============================================================================

begin;

alter table if exists public.users enable row level security;

grant select on public.users to anon;
grant select, insert, update, delete on public.users to authenticated;
grant select, insert, update, delete on public.users to service_role;

create or replace function public.is_erp_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')) = 'admin'
    or exists (
      select 1
      from public.users u
      where (
        u.id = auth.uid()::text
        or (
          coalesce(auth.jwt() ->> 'email', '') <> ''
          and lower(coalesce(u.email, '')) = lower(auth.jwt() ->> 'email')
        )
      )
      and coalesce(u."isActive", true) = true
      and lower(coalesce(u.role, '')) = 'admin'
    );
$$;

drop policy if exists "Users can read all" on public.users;
drop policy if exists "Users can update own" on public.users;
drop policy if exists "Service role can insert" on public.users;
drop policy if exists "users_read_all" on public.users;
drop policy if exists "users_update_own_or_admin" on public.users;
drop policy if exists "users_insert_admin" on public.users;
drop policy if exists "users_delete_admin" on public.users;

create policy "users_read_all"
on public.users for select
to anon, authenticated
using (true);

create policy "users_update_own_or_admin"
on public.users for update
to authenticated
using (auth.uid()::text = id or public.is_erp_admin())
with check (auth.uid()::text = id or public.is_erp_admin());

create policy "users_insert_admin"
on public.users for insert
to authenticated
with check (public.is_erp_admin() or auth.uid()::text = id);

create policy "users_delete_admin"
on public.users for delete
to authenticated
using (public.is_erp_admin() and id <> auth.uid()::text);

notify pgrst, 'reload schema';

commit;
