begin;

-- kho_vai_me_nhuom (Khu Me Nhuom / Vai thanh pham theo me) chi cap SELECT cho
-- anon. Bang nay dung boi createFabricDyeLot/approveFabricDyeLot (fabric-dye-lots.ts),
-- duoc goi tu Ke Hoach Nhuom va tu LenhTongForm (/san-xuat-erp) khi nhap kho vai
-- thanh pham tu me nhuom. App chay vai tro anon -> thieu INSERT/UPDATE se khien
-- cac buoc nay that bai am tham. Cap quyen dong bo voi cac bang nghiep vu khac.

grant select, insert, update, delete on public.kho_vai_me_nhuom to anon;

drop policy if exists kho_vai_me_nhuom_write_anon on public.kho_vai_me_nhuom;
create policy kho_vai_me_nhuom_write_anon
on public.kho_vai_me_nhuom for all
to anon
using (true)
with check (true);

notify pgrst, 'reload schema';
commit;
