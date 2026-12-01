begin;

-- Bang phieu_dat_ncc_san_xuat chi cap SELECT cho anon (thieu INSERT/UPDATE/DELETE).
-- App dung phien dang nhap rieng (khong phai Supabase Auth) nen trinh duyet luon
-- chay vai tro anon -> moi lan tao/sua don dat NCC (Tach Vat Tu & Dat NCC, Ke Hoach
-- Nhuom, va tinh nang Dat NCC Phu Lieu noi chung) deu bi 42501 permission denied,
-- nhung loi nay chi console.error (khong throw len UI) nen toast van bao "thanh
-- cong" du khong luu duoc gi. Cap quyen dong bo voi cac bang nghiep vu khac.

grant select, insert, update, delete on public.phieu_dat_ncc_san_xuat to anon;

drop policy if exists phieu_dat_ncc_san_xuat_write_anon on public.phieu_dat_ncc_san_xuat;
create policy phieu_dat_ncc_san_xuat_write_anon
on public.phieu_dat_ncc_san_xuat for all
to anon
using (true)
with check (true);

notify pgrst, 'reload schema';
commit;
