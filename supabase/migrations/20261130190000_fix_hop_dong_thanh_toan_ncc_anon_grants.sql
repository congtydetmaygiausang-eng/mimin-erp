begin;

-- hop_dong_ncc (Hop dong NCC) va thanh_toan_ncc (Thanh toan NCC) thieu quyen
-- ghi cho anon (giong dung pattern loi da gap voi phieu_dat_ncc_san_xuat va
-- kho_vai_me_nhuom hom nay) - app chay vai tro anon nen tao/sua hop dong hay
-- ghi nhan thanh toan NCC se that bai am tham.

grant select, insert, update, delete on public.hop_dong_ncc to anon;
grant select, insert, update, delete on public.thanh_toan_ncc to anon;

drop policy if exists hop_dong_ncc_write_anon on public.hop_dong_ncc;
create policy hop_dong_ncc_write_anon
on public.hop_dong_ncc for all
to anon
using (true)
with check (true);

drop policy if exists thanh_toan_ncc_write_anon on public.thanh_toan_ncc;
create policy thanh_toan_ncc_write_anon
on public.thanh_toan_ncc for all
to anon
using (true)
with check (true);

notify pgrst, 'reload schema';
commit;
