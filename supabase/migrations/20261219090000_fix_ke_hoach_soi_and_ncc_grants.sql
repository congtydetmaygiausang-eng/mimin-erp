-- =============================================================================
-- Khắc phục lỗi 42501 (permission denied) trên bảng ke_hoach_soi, các bảng
-- công nợ NCC và view báo cáo NCC trên Supabase PostgREST.
-- Idempotent 100%: an toàn khi chạy lại nhiều lần trong Supabase SQL Editor.
-- =============================================================================

-- 1. Bảng ke_hoach_soi (Kế hoạch sợi từ KHSX): thiếu GRANT cho anon & authenticated
do $$
begin
  if to_regclass('public.ke_hoach_soi') is not null then
    grant select, insert, update, delete on public.ke_hoach_soi to anon, authenticated;
    alter table public.ke_hoach_soi enable row level security;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'ke_hoach_soi' and policyname = 'ke_hoach_soi_select_all'
    ) then
      create policy "ke_hoach_soi_select_all" on public.ke_hoach_soi for select to anon, authenticated using (true);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'ke_hoach_soi' and policyname = 'ke_hoach_soi_insert_all'
    ) then
      create policy "ke_hoach_soi_insert_all" on public.ke_hoach_soi for insert to anon, authenticated with check (true);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'ke_hoach_soi' and policyname = 'ke_hoach_soi_update_all'
    ) then
      create policy "ke_hoach_soi_update_all" on public.ke_hoach_soi for update to anon, authenticated using (true) with check (true);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'ke_hoach_soi' and policyname = 'ke_hoach_soi_delete_all'
    ) then
      create policy "ke_hoach_soi_delete_all" on public.ke_hoach_soi for delete to anon, authenticated using (true);
    end if;
  end if;
end $$;

-- 2. Bảng hop_dong_ncc & thanh_toan_ncc: migration cũ chỉ grant cho anon, thiếu authenticated
do $$
begin
  if to_regclass('public.hop_dong_ncc') is not null then
    grant select, insert, update, delete on public.hop_dong_ncc to anon, authenticated;
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'hop_dong_ncc' and policyname = 'hop_dong_ncc_auth_all'
    ) then
      create policy "hop_dong_ncc_auth_all" on public.hop_dong_ncc for all to authenticated using (true) with check (true);
    end if;
  end if;

  if to_regclass('public.thanh_toan_ncc') is not null then
    grant select, insert, update, delete on public.thanh_toan_ncc to anon, authenticated;
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'thanh_toan_ncc' and policyname = 'thanh_toan_ncc_auth_all'
    ) then
      create policy "thanh_toan_ncc_auth_all" on public.thanh_toan_ncc for all to authenticated using (true) with check (true);
    end if;
  end if;
end $$;

-- 3. Các view công nợ & giao dịch NCC đang thiếu GRANT SELECT cho anon / authenticated
do $$
begin
  if to_regclass('public.v_cong_no_ncc_tong') is not null then
    grant select on public.v_cong_no_ncc_tong to anon, authenticated;
  end if;
  if to_regclass('public.v_lich_su_ncc') is not null then
    grant select on public.v_lich_su_ncc to anon, authenticated;
  end if;
  if to_regclass('public.v_giao_dich_mua_ncc') is not null then
    grant select on public.v_giao_dich_mua_ncc to anon, authenticated;
  end if;
end $$;

-- Làm mới schema cache của PostgREST ngay lập tức
notify pgrst, 'reload schema';
