-- Sửa trigger công nợ NCC khi nhập kho (trg_inventory_receipt_supplier_debt):
-- 1. Giữ nguyên quy tắc chặt cho Kho phụ liệu ('phu-lieu'): bắt buộc có NCC: NCC-xxx và thành tiền > 0 để cộng công nợ NCC.
-- 2. Với Kho vải ('vai'): chỉ cộng công nợ NCC khi trong ghi_chu thật sự có mã 'NCC: NCC-<số>'.
--    Các giao dịch nhập nội bộ không qua NCC (VD: "Vải tồn kho", "Lô vải nhuộm", hoàn vải về kho...)
--    vẫn được phép lưu đầy đủ vào bảng giao_dich_kho mà không báo lỗi thiếu mã NCC và không cộng nhầm nợ NCC.

BEGIN;

CREATE OR REPLACE FUNCTION public.sync_inventory_receipt_supplier_debt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ma_ncc text;
BEGIN
  v_ma_ncc := substring(COALESCE(NEW.ghi_chu, '') FROM 'NCC: (NCC-[0-9]+)');

  IF NEW.loai_kho = 'vai' THEN
    IF v_ma_ncc IS NULL THEN
      RETURN NEW;
    END IF;
    IF COALESCE(NEW.thanh_tien, 0) <= 0 THEN
      RAISE EXCEPTION 'Giao dịch nhập vải theo nhà cung cấp thiếu thành tiền hợp lệ';
    END IF;
  ELSE
    IF v_ma_ncc IS NULL OR COALESCE(NEW.thanh_tien, 0) <= 0 THEN
      RAISE EXCEPTION 'Giao dịch nhập phụ liệu thiếu mã NCC hoặc thành tiền hợp lệ';
    END IF;
  END IF;

  UPDATE public.nha_cung_cap
  SET cong_no = COALESCE(cong_no, 0) + NEW.thanh_tien,
      updated_at = now()
  WHERE ma_ncc = v_ma_ncc;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy nhà cung cấp %', v_ma_ncc;
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
