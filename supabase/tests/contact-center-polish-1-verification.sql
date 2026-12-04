-- صقل مركز التواصل، المجموعة 1: قفل دولة الدافع على الملف، وحالة علامة العيّنة للمدير — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc710000-0000-4000-8000-000000000001', 'cc71-admin@example.test', now()),
  ('cc710000-0000-4000-8000-000000000002', 'cc71-member@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc710000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.profiles (id) VALUES
  ('cc710000-0000-4000-8000-000000000001'), ('cc710000-0000-4000-8000-000000000002')
  ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _ok BOOLEAN; _member UUID; _r JSONB; _n INT;
BEGIN
  -- 1) الكتابة المباشرة مرفوضة لصاحب الصف وللمدير، والدالة وحدها تكتب
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc710000-0000-4000-8000-000000000002');
  _ok := false;
  BEGIN UPDATE public.profiles SET payer_country = 'PK' WHERE id = auth.uid();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كتابة مباشرة لدولة الدافع'; END IF;
  _ok := false;
  BEGIN UPDATE public.profiles SET payer_country_at = now() WHERE id = auth.uid();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كتابة مباشرة لتاريخ الدولة'; END IF;
  IF public.set_my_payer_country('lk') <> 'LK' OR public.my_payer_country() <> 'LK' THEN
    RAISE EXCEPTION 'FAIL — الدالة لم تكتب';
  END IF;
  -- العلامة لا تبقى بعد الدالة في المعاملة نفسها
  _ok := false;
  BEGIN UPDATE public.profiles SET payer_country = 'PK' WHERE id = auth.uid();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok OR public.my_payer_country() <> 'LK' THEN RAISE EXCEPTION 'FAIL — تسرّب العلامة'; END IF;
  -- تعديل أعمدة الملف الأخرى يبقى ممكناً
  UPDATE public.profiles SET updated_at = now() WHERE id = auth.uid();
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — تعديل عادي للملف'; END IF;
  PERFORM pg_temp.as_user('cc710000-0000-4000-8000-000000000001');
  _ok := false;
  BEGIN UPDATE public.profiles SET payer_country = NULL
         WHERE id = 'cc710000-0000-4000-8000-000000000002';
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المدير كتب دولة غيره مباشرة'; END IF;
  RESET ROLE;
  _ok := false;
  BEGIN INSERT INTO public.profiles (id, payer_country)
        VALUES ('cc710000-0000-4000-8000-000000000009', 'PK');
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — إدراج بدولة دافع'; END IF;
  RAISE NOTICE 'PASS — دولة الدافع وتاريخها لا يكتبهما إلا set_my_payer_country';

  -- 2) حالة علامة العيّنة: للمدير وحده، وتتبع الوسم
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc710000-0000-4000-8000-000000000002';
  IF _member IS NULL THEN RAISE EXCEPTION 'FAIL — جهة العضو'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc710000-0000-4000-8000-000000000002');
  _ok := false;
  BEGIN PERFORM public.cc_contact_sample_state(_member);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير قرأ الحالة'; END IF;
  PERFORM pg_temp.as_user('cc710000-0000-4000-8000-000000000001');
  _r := public.cc_contact_sample_state(_member);
  IF (_r->>'marked')::boolean OR (_r->>'sample')::boolean THEN RAISE EXCEPTION 'FAIL — حالة أولى: %', _r; END IF;
  PERFORM public.cc_contact_mark_sample(_member, true, 'حساب عرض');
  _r := public.cc_contact_sample_state(_member);
  IF NOT (_r->>'marked')::boolean OR NOT (_r->>'sample')::boolean THEN RAISE EXCEPTION 'FAIL — بعد الوسم: %', _r; END IF;
  _ok := false;
  BEGIN PERFORM public.cc_contact_sample_state('00000000-0000-4000-8000-0000000000ff');
  EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — جهة مفقودة'; END IF;
  RESET ROLE;
  IF has_function_privilege('anon', 'public.cc_contact_sample_state(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — anon يقرأ';
  END IF;
  RAISE NOTICE 'PASS — حالة علامة العيّنة للمدير وحده وتتبع الوسم المدقّق';
END $$;
ROLLBACK;
