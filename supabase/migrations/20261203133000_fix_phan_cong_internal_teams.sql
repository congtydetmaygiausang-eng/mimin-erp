-- ============================================
-- Allow internal production team codes in phan_cong trigger (2026-12-03)
-- Context: Default internal stages in lenh_cat use department codes
-- (XUONG_NHA, TO_CAT, TO_QC, TO_KHUY_NUT, TO_UI, TO_DONG_GOI, KHO_THANH_PHAM)
-- which are not individual employees in nhan_su.ma_nv.
-- ============================================

BEGIN;

CREATE OR REPLACE FUNCTION check_phan_cong_nguoi_ma()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.nguoi_loai = 'Đối tác gia công' THEN
    IF NOT EXISTS (SELECT 1 FROM nha_cung_cap WHERE ma_ncc = NEW.nguoi_ma) THEN
      RAISE EXCEPTION 'phan_cong.nguoi_ma "%" (Đối tác gia công) không tồn tại trong nha_cung_cap.ma_ncc', NEW.nguoi_ma;
    END IF;
  ELSIF NEW.nguoi_loai = 'Tổ nội bộ' OR NEW.nguoi_ma IN (
    'XUONG_NHA', 'TO_CAT', 'TO_QC', 'TO_KHUY_NUT', 'TO_UI', 'TO_DONG_GOI', 'KHO_THANH_PHAM'
  ) THEN
    RETURN NEW;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM nhan_su WHERE ma_nv = NEW.nguoi_ma) THEN
      RAISE EXCEPTION 'phan_cong.nguoi_ma "%" (Nhân viên nội bộ) không tồn tại trong nhan_su.ma_nv', NEW.nguoi_ma;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
