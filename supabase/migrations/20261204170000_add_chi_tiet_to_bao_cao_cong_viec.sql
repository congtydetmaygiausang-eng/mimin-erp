-- ============================================================================
-- 2026-12-04: Bổ sung cột mau_sac & chi_tiet (jsonb) vào bảng bao_cao_cong_viec
-- để lưu chi tiết Áo tròn / Áo trụ / Bộ tròn / Bộ trụ cho khâu Ủi & Gấp xếp
-- và Mã hàng / Màu sắc đã làm cho khâu Khuy nút.
-- ============================================================================

begin;

alter table public.bao_cao_cong_viec
  add column if not exists mau_sac text not null default '',
  add column if not exists chi_tiet jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';

commit;
