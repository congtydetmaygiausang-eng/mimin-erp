begin;

-- App dùng phiên đăng nhập riêng (localStorage), KHONG dung Supabase Auth, nen trinh duyet
-- luon chay voi vai tro `anon`. Moi bang nghiep vu khac (kho, khsx, lenh_cat, kho_thanh_pham)
-- deu cap full CRUD cho anon; rieng bang nay chi cap SELECT nen moi INSERT tu trinh duyet
-- deu bi tu choi 401 (42501). Cap quyen dong bo voi cac bang con lai.

grant select, insert, update, delete on public.ke_hoach_san_xuat_30_ngay to anon;

drop policy if exists khsx30_write_anon on public.ke_hoach_san_xuat_30_ngay;
create policy khsx30_write_anon
on public.ke_hoach_san_xuat_30_ngay for all
to anon
using (true)
with check (true);

notify pgrst, 'reload schema';
commit;
