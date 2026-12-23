-- =====================================================================
-- مهلة المصادقة الثنائية لفريق الدولة: إثبات (هجرة 20261207100000)
-- ---------------------------------------------------------------------
--   مُدخل البيانات يرفع بجلسة aal1 في مهلته، ولا يرفع بعدها إلا بـ aal2.
--   المشرف لا يحسم بـ aal1، والمدير لا يمدّ المهلة بـ aal1 ولا فوق ثلاثين يوماً.
--   والمهلة ثلاثون يوماً أو نهايتها الثابتة أيّهما أقرب (`staff_mfa_grace_end`): فإن مضت النهاية لم
--   تبقَ مهلةٌ لأحد، ويقول الإثبات ذلك بدل أن يسقط بتاريخه.
-- كل شيء داخل معاملة تنتهي بـ ROLLBACK.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('a7a00000-0000-4000-8000-000000000001', 'mg-admin@example.test', '{}', now()),
  ('a7a00000-0000-4000-8000-000000000002', 'mg-de@example.test', '{}', now()),
  ('a7a00000-0000-4000-8000-000000000003', 'mg-sup@example.test', '{}', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('a7a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('SN', 'a7a00000-0000-4000-8000-000000000002', 'data_entry'),
  ('SN', 'a7a00000-0000-4000-8000-000000000003', 'supervisor');

DO $$
DECLARE
  _de1 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _de2 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
  _su1 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  _su2 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}';
  _ad1 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
  _ad2 TEXT := '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _r JSONB;
  _until DATE := LEAST(current_date + 30, public.staff_mfa_grace_end());
  _open BOOLEAN := current_date <= public.staff_mfa_grace_end();
  _past DATE := LEAST(current_date - 1, public.staff_mfa_grace_end());
BEGIN
  IF (SELECT mfa_grace_until FROM public.country_staff
       WHERE user_id = 'a7a00000-0000-4000-8000-000000000002') IS DISTINCT FROM _until THEN
    RAISE EXCEPTION 'FAIL: المهلة الافتراضية ليست ثلاثين يوماً أو نهايتها الثابتة';
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', _de1, true);
  IF public.country_can('SN', 'upload') IS DISTINCT FROM _open OR public.country_can('SN', 'import') IS DISTINCT FROM _open THEN
    RAISE EXCEPTION 'FAIL: مُدخلٌ في مهلته لا يرفع بـ aal1، أو رفع بها بعد نهايتها الثابتة';
  END IF;
  _r := public.my_mfa_requirement();
  IF (_r ->> 'required')::boolean IS NOT DISTINCT FROM _open OR (_r ->> 'grace_until')::date IS DISTINCT FROM _until THEN
    RAISE EXCEPTION 'FAIL: my_mfa_requirement في المهلة: %', _r;
  END IF;
  RAISE NOTICE 'PASS — %', CASE WHEN _open THEN 'مُدخل البيانات يرفع بـ aal1 في مهلته' ELSE 'مضت نهاية المهلة: لا رفع بـ aal1 لأحد' END;

  -- المدير لا يضبط المهلة بـ aal1، ولا فوق ثلاثين يوماً
  PERFORM set_config('request.jwt.claims', _ad1, true);
  _r := public.admin_staff_mfa_grace_set('SN', 'a7a00000-0000-4000-8000-000000000002', _past);
  IF _r ->> 'code' IS DISTINCT FROM 'mfa_required' THEN RAISE EXCEPTION 'FAIL: مدير aal1 ضبط المهلة: %', _r; END IF;
  PERFORM set_config('request.jwt.claims', _ad2, true);
  _r := public.admin_staff_mfa_grace_set('SN', 'a7a00000-0000-4000-8000-000000000002', current_date + 31);
  IF _r ->> 'code' IS DISTINCT FROM 'grace_too_long' THEN RAISE EXCEPTION 'FAIL: مهلةٌ فوق ثلاثين يوماً: %', _r; END IF;
  _r := public.admin_staff_mfa_grace_set('SN', 'a7a00000-0000-4000-8000-000000000002', _past);
  IF NOT (_r ->> 'ok')::boolean THEN RAISE EXCEPTION 'FAIL: مدير aal2 لم يضبط المهلة: %', _r; END IF;
  RAISE NOTICE 'PASS — ضبط المهلة للمدير بـ aal2 وحده وبحدّ ثلاثين يوماً';

  -- بعد المهلة
  PERFORM set_config('request.jwt.claims', _de1, true);
  IF public.country_can('SN', 'upload') OR public.country_can('SN', 'import') THEN
    RAISE EXCEPTION 'FAIL: مُدخلٌ انتهت مهلته رفع بـ aal1';
  END IF;
  IF NOT (public.my_mfa_requirement() ->> 'required')::boolean THEN
    RAISE EXCEPTION 'FAIL: my_mfa_requirement لا يُلزم بعد المهلة';
  END IF;
  PERFORM set_config('request.jwt.claims', _de2, true);
  IF NOT public.country_can('SN', 'upload') THEN RAISE EXCEPTION 'FAIL: مُدخلٌ بـ aal2 لا يرفع'; END IF;
  IF public.country_can('SN', 'approve') THEN RAISE EXCEPTION 'FAIL: مُدخلٌ يحسم'; END IF;
  RAISE NOTICE 'PASS — بعد المهلة لا رفع إلا بـ aal2';

  -- المشرف والمدير يحسمان بـ aal2 وحدها
  PERFORM set_config('request.jwt.claims', _su1, true);
  IF public.country_can('SN', 'approve') THEN
    RAISE EXCEPTION 'FAIL: مشرفٌ يحسم بـ aal1';
  END IF;
  IF NOT (public.my_mfa_requirement() ->> 'required')::boolean THEN RAISE EXCEPTION 'FAIL: المشرف بلا إلزام'; END IF;
  PERFORM set_config('request.jwt.claims', _su2, true);
  IF NOT public.country_can('SN', 'approve') OR (public.my_mfa_requirement() ->> 'required')::boolean THEN
    RAISE EXCEPTION 'FAIL: مشرفٌ بـ aal2 لا يحسم';
  END IF;
  PERFORM set_config('request.jwt.claims', _ad1, true);
  IF NOT (public.my_mfa_requirement() ->> 'required')::boolean THEN RAISE EXCEPTION 'FAIL: مديرٌ يحسم بـ aal1'; END IF;
  RAISE NOTICE 'PASS — الحسم للمدير والمشرف بـ aal2 وحدها';

  RESET ROLE;
  IF has_function_privilege('anon', 'public.my_mfa_requirement()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_staff_mfa_grace_set(text,uuid,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: دالّةٌ جديدة مفتوحةٌ للزائر';
  END IF;
  RAISE NOTICE 'PASS — الدوالّ الجديدة مغلقةٌ أمام الزائر';
END $$;
ROLLBACK;
