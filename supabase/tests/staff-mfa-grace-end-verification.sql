-- =====================================================================
-- نهاية مهلة المصادقة الثنائية: إثبات (هجرة 20261228103000)
-- ---------------------------------------------------------------------
--   لا مهلة بعد staff_mfa_grace_end، والمشرف لا يرفع ولا يحسم بـ aal1،
--   والمدير لا يمدّ مهلةً بعد النهاية.
-- كل شيء داخل معاملة تنتهي بـ ROLLBACK.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('a7b00000-0000-4000-8000-000000000001', 'me-admin@example.test', '{}', now()),
  ('a7b00000-0000-4000-8000-000000000002', 'me-de@example.test', '{}', now()),
  ('a7b00000-0000-4000-8000-000000000003', 'me-sup@example.test', '{}', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('a7b00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('SN', 'a7b00000-0000-4000-8000-000000000002', 'data_entry'),
  ('SN', 'a7b00000-0000-4000-8000-000000000003', 'supervisor');

DO $$
DECLARE
  _de1 TEXT := '{"sub":"a7b00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _su1 TEXT := '{"sub":"a7b00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  _su2 TEXT := '{"sub":"a7b00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}';
  _ad2 TEXT := '{"sub":"a7b00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _r JSONB;
BEGIN
  IF public.staff_mfa_grace_end() <> DATE '2027-01-31' THEN RAISE EXCEPTION 'FAIL: نهاية المهلة'; END IF;
  IF (SELECT mfa_grace_until FROM public.country_staff
       WHERE user_id = 'a7b00000-0000-4000-8000-000000000002') > public.staff_mfa_grace_end() THEN
    RAISE EXCEPTION 'FAIL: مهلةٌ افتراضية بعد النهاية';
  END IF;

  -- مهلة مخزّنة بعد النهاية لا تُحسب بعدها (نحاكي ما بعد النهاية بمهلةٍ قديمة).
  IF public.staff_mfa_ok('data_entry', DATE '2099-01-01') <>
     (current_date <= public.staff_mfa_grace_end()) THEN
    RAISE EXCEPTION 'FAIL: مهلةٌ تتجاوز النهاية';
  END IF;

  -- المشرف بـ aal1: لا رفع ولا استيراد ولا حسم؛ وبـ aal2 يمرّ.
  PERFORM set_config('request.jwt.claims', _su1, true);
  IF public.country_can('SN', 'upload') OR public.country_can('SN', 'import')
     OR public.country_can('SN', 'approve') THEN
    RAISE EXCEPTION 'FAIL: مشرفٌ يعمل بـ aal1';
  END IF;
  _r := public.my_mfa_requirement();
  IF NOT (_r ->> 'required')::boolean OR (_r ->> 'grace_end')::date <> DATE '2027-01-31' THEN
    RAISE EXCEPTION 'FAIL: متطلّب المشرف: %', _r;
  END IF;
  PERFORM set_config('request.jwt.claims', _su2, true);
  IF NOT public.country_can('SN', 'upload') OR NOT public.country_can('SN', 'approve') THEN
    RAISE EXCEPTION 'FAIL: مشرفٌ بـ aal2 مرفوض';
  END IF;

  -- مُدخل البيانات في مهلته قبل النهاية يرفع بـ aal1.
  PERFORM set_config('request.jwt.claims', _de1, true);
  IF public.country_can('SN', 'upload') <> (current_date <= public.staff_mfa_grace_end()) THEN
    RAISE EXCEPTION 'FAIL: مُدخلٌ في مهلته';
  END IF;

  -- المدير لا يمدّ بعد النهاية.
  PERFORM set_config('request.jwt.claims', _ad2, true);
  IF current_date + 30 > public.staff_mfa_grace_end() THEN
    _r := public.admin_staff_mfa_grace_set('SN', 'a7b00000-0000-4000-8000-000000000002', current_date + 30);
    IF _r ->> 'code' IS DISTINCT FROM 'grace_past_end' THEN RAISE EXCEPTION 'FAIL: مدٌّ بعد النهاية: %', _r; END IF;
  END IF;
  RAISE NOTICE 'PASS — نهاية المهلة، والمشرف بـ aal2 وحده';
END $$;
ROLLBACK;
