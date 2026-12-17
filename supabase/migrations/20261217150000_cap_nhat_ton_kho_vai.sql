-- Cập nhật tồn kho vải theo số liệu kiểm kê ngày 2026-12-17
-- Người lập: Mavis — dữ liệu do admin POLOMIMIN cung cấp
-- VAI-03 (KEM 029) giữ nguyên — đang chờ xác nhận

-- ── 1. Cập nhật tồn kho (ton_kho + ton_cay) ────────────────────────────────

UPDATE public.kho SET ton_kho = 400,    ton_cay = 20     WHERE sku = 'VAI-01';
UPDATE public.kho SET ton_kho = 40,     ton_cay = 2      WHERE sku = 'VAI-02';
-- VAI-03 KEM 029: BỎ QUA — chờ xác nhận
UPDATE public.kho SET ton_kho = 220,    ton_cay = 11     WHERE sku = 'VAI-04';
UPDATE public.kho SET ton_kho = 231.05, ton_cay = 11.55  WHERE sku = 'VAI-06';
UPDATE public.kho SET ton_kho = 204.99, ton_cay = 10.25  WHERE sku = 'VAI-08';
UPDATE public.kho SET ton_kho = 156.18, ton_cay = 7.81   WHERE sku = 'VAI-09';
UPDATE public.kho SET ton_kho = 296.20, ton_cay = 14.81  WHERE sku = 'VAI-10';
UPDATE public.kho SET ton_kho = 80,     ton_cay = 4      WHERE sku = 'VAI-11';
UPDATE public.kho SET ton_kho = 520,    ton_cay = 26     WHERE sku = 'VAI-12';
UPDATE public.kho SET ton_kho = 370,    ton_cay = 18     WHERE sku = 'VAI-13';
UPDATE public.kho SET ton_kho = 780,    ton_cay = 39     WHERE sku = 'VAI-14';
UPDATE public.kho SET ton_kho = 147.78, ton_cay = 7.39   WHERE sku = 'VAI-15';
UPDATE public.kho SET ton_kho = 430,    ton_cay = 21.50  WHERE sku = 'VAI-16';
UPDATE public.kho SET ton_kho = 200.27, ton_cay = 10.01  WHERE sku = 'VAI-17';
UPDATE public.kho SET ton_kho = 20.85,  ton_cay = 1.04   WHERE sku = 'VAI-18';
UPDATE public.kho SET ton_kho = 0,      ton_cay = 0      WHERE sku = 'VAI-20';
UPDATE public.kho SET ton_kho = 248.42, ton_cay = 12.42  WHERE sku = 'VAI-22';
UPDATE public.kho SET ton_kho = 100,    ton_cay = 5      WHERE sku = 'VAI-23';
UPDATE public.kho SET ton_kho = 200,    ton_cay = 10     WHERE sku = 'VAI-25';
UPDATE public.kho SET ton_kho = 0,      ton_cay = 0      WHERE sku = 'VAI-28';
UPDATE public.kho SET ton_kho = 80,     ton_cay = 4      WHERE sku = 'VAI-31';
UPDATE public.kho SET ton_kho = 80,     ton_cay = 4      WHERE sku = 'VAI-33';
UPDATE public.kho SET ton_kho = 355,    ton_cay = 16     WHERE sku = 'VAI-34';
UPDATE public.kho SET ton_kho = 200,    ton_cay = 10     WHERE sku = 'VAI-35';

-- ── 2. VAI-26: đổi tên màu "NÂU 11" → "NÂU TÂY" + cập nhật tồn ──────────

UPDATE public.kho
SET
  mau_sac   = 'NÂU TÂY',
  ten_vt    = REPLACE(ten_vt, 'NÂU 11', 'NÂU TÂY'),
  ton_kho   = 140,
  ton_cay   = 7
WHERE sku = 'VAI-26';

-- ── 3. KEM VÀM: thêm mới (upsert) ─────────────────────────────────────────

INSERT INTO public.kho (sku, ten_vt, loai, mau_sac, dvt, ton_kho, ton_cay, don_gia, ton_toi_thieu, ty_le_hao_hut, kho, ghi_chu)
VALUES (
  'VAI-36',
  'KEM VÀM',
  'Vai',
  'KEM VÀM',
  'kg',
  80,
  4,
  0,
  0,
  0,
  'Kho vải chính',
  'Thêm mới 2026-12-17'
)
ON CONFLICT (sku) DO UPDATE SET
  ton_kho = EXCLUDED.ton_kho,
  ton_cay = EXCLUDED.ton_cay,
  ten_vt  = EXCLUDED.ten_vt,
  mau_sac = EXCLUDED.mau_sac;

-- Xác nhận kết quả
SELECT sku, ten_vt, mau_sac, ton_kho, ton_cay
FROM public.kho
WHERE sku IN (
  'VAI-01','VAI-02','VAI-04','VAI-06','VAI-08','VAI-09','VAI-10',
  'VAI-11','VAI-12','VAI-13','VAI-14','VAI-15','VAI-16','VAI-17',
  'VAI-18','VAI-20','VAI-22','VAI-23','VAI-25','VAI-26','VAI-28',
  'VAI-31','VAI-33','VAI-34','VAI-35','VAI-36'
)
ORDER BY sku;
