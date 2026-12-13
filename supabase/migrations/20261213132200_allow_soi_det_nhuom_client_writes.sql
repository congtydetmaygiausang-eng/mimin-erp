begin;

-- Module Sợi - Dệt - Nhuộm (FlowSimple) chạy qua phiên đăng nhập nội bộ của ERP
-- nên request trình duyệt đi tới Supabase bằng role `anon`.
-- Bổ sung quyền ghi cho `kho` (loại 'Soi'), `giao_dich_kho`, `lenh_det_nhuom`,
-- `lenh_nhuom_mau` và `cong_no_gia_cong_vai` để không bị lỗi RLS.

-- 1. public.kho (mở SELECT + bổ sung 'Soi' vào policy INSERT/UPDATE hiện có)
alter table public.kho enable row level security;
drop policy if exists "kho_client_select" on public.kho;
create policy "kho_client_select"
on public.kho for select to anon, authenticated
using (true);

drop policy if exists "kho_client_insert" on public.kho;
create policy "kho_client_insert"
on public.kho for insert to anon
with check (
  sku is not null
  and length(trim(sku)) between 1 and 80
  and loai in ('Vai', 'Phu lieu', 'Soi')
  and coalesce(ton_kho, 0) >= 0
  and coalesce(don_gia, 0) >= 0
);

drop policy if exists "kho_client_update" on public.kho;
create policy "kho_client_update"
on public.kho for update to anon
using (loai in ('Vai', 'Phu lieu', 'Soi'))
with check (
  sku is not null
  and length(trim(sku)) between 1 and 80
  and loai in ('Vai', 'Phu lieu', 'Soi')
  and coalesce(ton_kho, 0) >= 0
  and coalesce(don_gia, 0) >= 0
);
grant select, insert, update, delete on public.kho to anon, authenticated;

-- 2. public.giao_dich_kho (phiếu nhập/xuất sợi, vải, phụ liệu)
alter table public.giao_dich_kho enable row level security;
drop policy if exists "giao_dich_kho_anon_all" on public.giao_dich_kho;
create policy "giao_dich_kho_anon_all"
on public.giao_dich_kho for all to anon, authenticated
using (true)
with check (true);
grant select, insert, update, delete on public.giao_dich_kho to anon, authenticated;

-- 3. public.lenh_det_nhuom
do $$
begin
  if to_regclass('public.lenh_det_nhuom') is not null then
    execute 'alter table public.lenh_det_nhuom enable row level security';
    execute 'drop policy if exists "lenh_det_nhuom_anon_all" on public.lenh_det_nhuom';
    execute 'create policy "lenh_det_nhuom_anon_all" on public.lenh_det_nhuom for all to anon, authenticated using (true) with check (true)';
    execute 'grant select, insert, update, delete on public.lenh_det_nhuom to anon, authenticated';
  end if;
end $$;

-- 4. public.lenh_nhuom_mau
do $$
begin
  if to_regclass('public.lenh_nhuom_mau') is not null then
    execute 'alter table public.lenh_nhuom_mau enable row level security';
    execute 'drop policy if exists "lenh_nhuom_mau_anon_all" on public.lenh_nhuom_mau';
    execute 'create policy "lenh_nhuom_mau_anon_all" on public.lenh_nhuom_mau for all to anon, authenticated using (true) with check (true)';
    execute 'grant select, insert, update, delete on public.lenh_nhuom_mau to anon, authenticated';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
