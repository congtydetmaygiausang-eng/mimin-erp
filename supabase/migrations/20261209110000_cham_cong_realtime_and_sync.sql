-- Enable REPLICA IDENTITY FULL on cham_cong, normalize employee code comparisons
-- (e.g., NV-018 vs NV018), verify supabase_realtime membership, and ensure 'sales' role permissions exist.

begin;

alter table if exists public.cham_cong replica identity full;

create or replace function public.is_own_cham_cong_employee(target_ma_nv text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_ma_nv is not null
    and length(trim(target_ma_nv)) > 0
    and (
      regexp_replace(upper(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'maNV', ''))), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(trim(target_ma_nv)), '[^A-Z0-9]', '', 'g')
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
        and regexp_replace(upper(trim(coalesce(u."maNV", ''))), '[^A-Z0-9]', '', 'g')
          = regexp_replace(upper(trim(target_ma_nv)), '[^A-Z0-9]', '', 'g')
      )
    );
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'cham_cong'
     ) then
    alter publication supabase_realtime add table public.cham_cong;
  end if;
end $$;

do $$
declare
  current_matrix jsonb;
begin
  select matrix into current_matrix
  from public.permission_settings
  where id = 'global';

  if current_matrix is not null
     and jsonb_typeof(current_matrix) = 'object'
     and coalesce(current_matrix -> 'sales' ->> 'cham-cong', '') = ''
  then
    update public.permission_settings
    set matrix = jsonb_set(
      current_matrix,
      array['sales'],
      '{"cham-cong":"rcu","don-hang":"rcu","kho-thanh-pham":"rcu","danh-muc-sp":"rcu"}'::jsonb,
      true
    ),
    updated_at = now()
    where id = 'global';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
