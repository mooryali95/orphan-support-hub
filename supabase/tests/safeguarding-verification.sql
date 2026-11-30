-- =====================================================================
-- بلاغات حماية الطفل — إثبات (هجرة 20261207100000_safeguarding_reports)
--   الزائر والمستخدم يرفعان البلاغ بالدالّة وحدها، ولا يقرأ الجدول إلا المشرف.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a5a00000-0000-4000-8000-000000000001', 'sg-admin@example.test', '{}'::jsonb),
  ('a5a00000-0000-4000-8000-000000000002', 'sg-user@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('a5a00000-0000-4000-8000-000000000001', 'admin');

DO $$
DECLARE
  _admin TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _user TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _id uuid; _n int; _ok boolean; _who uuid;
BEGIN
  -- ١) الزائر يرفع بلاغاً بلا حساب
  SET LOCAL ROLE anon;
  _id := public.submit_safeguarding_report('بلاغ زائر عن أمرٍ مقلق يخصّ طفلاً', NULL, NULL, NULL);
  _ok := false;
  BEGIN PERFORM 1 FROM public.safeguarding_reports;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الزائر يقرأ البلاغات'; END IF;
  _ok := false;
  BEGIN INSERT INTO public.safeguarding_reports (concern) VALUES ('كتابة مباشرة بلا دالّة طويلة كفاية');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الزائر يكتب في الجدول مباشرة'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — الزائر يرفع البلاغ ولا يقرأ الجدول ولا يكتب فيه مباشرة';

  -- ٢) البلاغ القصير مرفوض
  _ok := false;
  BEGIN PERFORM public.submit_safeguarding_report('قصير', NULL, NULL, NULL);
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قُبل بلاغٌ بلا وصف'; END IF;
  RAISE NOTICE 'PASS — البلاغ بلا وصفٍ كافٍ مرفوض';

  -- ٣) المستخدم المسجّل يُربط بلاغه بحسابه ولا يقرأ شيئاً
  PERFORM set_config('request.jwt.claims', _user, true);
  SET LOCAL ROLE authenticated;
  _id := public.submit_safeguarding_report('بلاغ مستخدم مسجّل عن أمرٍ مقلق', 'AP-1', 'سائل', 'x@example.test');
  SELECT count(*) INTO _n FROM public.safeguarding_reports;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — مستخدمٌ عادي يقرأ % بلاغاً', _n; END IF;
  RESET ROLE;
  SELECT reporter_id INTO _who FROM public.safeguarding_reports WHERE id = _id;
  IF _who IS DISTINCT FROM 'a5a00000-0000-4000-8000-000000000002'::uuid THEN
    RAISE EXCEPTION 'FAIL — البلاغ لم يُربط بصاحبه';
  END IF;
  RAISE NOTICE 'PASS — بلاغ المسجّل مربوطٌ بحسابه ولا يقرأ البلاغات';

  -- ٤) المشرف يقرأ البلاغين
  PERFORM set_config('request.jwt.claims', _admin, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO _n FROM public.safeguarding_reports;
  RESET ROLE;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — المشرف يرى % بلاغاً بدل ٢', _n; END IF;
  RAISE NOTICE 'PASS — المشرف وحده يقرأ البلاغات';
END $$;
ROLLBACK;
