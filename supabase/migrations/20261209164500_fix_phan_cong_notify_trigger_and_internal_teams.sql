-- Fix PostgreSQL operator precedence bug in public.notify_on_new_phan_cong():
-- Previously:
--   'https://' || current_setting('request.headers')::json->>'host' || '/functions/v1/send-push'
-- failed on every INSERT into public.phan_cong with:
--   ERROR: operator does not exist: text ->> unknown
-- because PostgreSQL binds `||` left-to-right before `->>`.
--
-- Also ensure public.check_phan_cong_nguoi_ma() preserves internal production team
-- exemptions (matching 20261203133000_fix_phan_cong_internal_teams.sql).

CREATE OR REPLACE FUNCTION public.notify_on_new_phan_cong()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_raw_headers text;
  v_host text;
  v_sub text;
  v_headers jsonb;
BEGIN
  v_raw_headers := nullif(current_setting('request.headers', true), '');
  IF v_raw_headers IS NOT NULL THEN
    BEGIN
      v_host := nullif(v_raw_headers::jsonb ->> 'host', '');
    EXCEPTION WHEN OTHERS THEN
      v_host := NULL;
    END;
  END IF;
  v_host := coalesce(v_host, 'ejcuqyaiwabfygyesvxj.supabase.co');

  v_sub := nullif(current_setting('request.jwt.claim.sub', true), '');
  v_headers := jsonb_build_object('Content-Type', 'application/json');
  IF v_sub IS NOT NULL THEN
    v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_sub);
  END IF;

  -- Gọi Edge Function send-push (lỗi push không làm hỏng lưu công nợ phan_cong)
  BEGIN
    PERFORM net.http_post(
      url := 'https://' || v_host || '/functions/v1/send-push',
      headers := v_headers,
      body := jsonb_build_object(
        'type', 'NEW_TASK',
        'record', row_to_json(NEW)
      )
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_new_phan_cong non-fatal warning: %', SQLERRM;
  END;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_phan_cong_nguoi_ma()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.nguoi_loai = 'Đối tác gia công' THEN
    IF NOT EXISTS (SELECT 1 FROM public.nha_cung_cap WHERE ma_ncc = NEW.nguoi_ma) THEN
      RAISE EXCEPTION 'phan_cong.nguoi_ma "%" (Đối tác gia công) không tồn tại trong nha_cung_cap.ma_ncc', NEW.nguoi_ma;
    END IF;
  ELSIF NEW.nguoi_loai = 'Tổ nội bộ' OR NEW.nguoi_ma IN (
    'XUONG_NHA', 'TO_CAT', 'TO_QC', 'TO_KHUY_NUT', 'TO_UI', 'TO_DONG_GOI', 'KHO_THANH_PHAM', 'NV006'
  ) OR NEW.nguoi_ma LIKE 'THO-%' THEN
    RETURN NEW;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.nhan_su WHERE ma_nv = NEW.nguoi_ma) THEN
      RAISE EXCEPTION 'phan_cong.nguoi_ma "%" (Nhân viên nội bộ) không tồn tại trong nhan_su.ma_nv', NEW.nguoi_ma;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
