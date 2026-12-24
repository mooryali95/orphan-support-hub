-- سجلّ الاطّلاع على ملفّ الطفل (20261228111000) — إثبات: العميل لا يكتب ولا يعدّل ولا يحذف،
-- سطرٌ واحد لكلّ مطّلعٍ وطفلٍ في الساعة، المشرف بجلسة aal1 مرفوض، ودولةٌ أخرى not_found.
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('ca100000-0000-4000-8000-000000000001', 'cal-admin@example.test', '{}'::jsonb),
  ('ca100000-0000-4000-8000-000000000002', 'cal-sd-sup@example.test', '{}'::jsonb),
  ('ca100000-0000-4000-8000-000000000003', 'cal-th-sup@example.test', '{}'::jsonb),
  ('ca100000-0000-4000-8000-000000000004', 'cal-sd-viewer@example.test', '{}'::jsonb),
  ('ca100000-0000-4000-8000-000000000005', 'cal-sponsor@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('ca100000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES
  ('ca100000-0000-4000-8000-000000000002', 'SD', 'supervisor'),
  ('ca100000-0000-4000-8000-000000000003', 'TH', 'supervisor'),
  ('ca100000-0000-4000-8000-000000000004', 'SD', 'viewer');
INSERT INTO public.orphans (id, code, display_name, created_by, country, country_code, region, city, gender,
                            birth_date, education_stage, monthly_need, status)
VALUES ('ca200000-0000-4000-8000-000000000001', 'CAL-1', 'طفل السجلّ', 'ca100000-0000-4000-8000-000000000001',
        'السودان', 'SD', 'كسلا', 'كسلا', 'male', (now() - interval '9 years')::date, 'ابتدائي', 100, 'draft');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"ca100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _ok BOOLEAN; _j JSONB; _n INTEGER; _name TEXT; _staff BOOLEAN; _seen BOOLEAN[] := '{}';
BEGIN
  -- العميل لا يكتب في الجدول مباشرةً
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(2);
    INSERT INTO public.child_access_log (viewer_id, orphan_id, viewer_kind)
    VALUES ('ca100000-0000-4000-8000-000000000001', 'ca200000-0000-4000-8000-000000000001', 'admin');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — العميل أدرج في سجلّ الاطّلاع'; END IF;

  -- قراءة ملفّ الفريق تسجّل، والتكرار في الساعة لا يضيف سطراً
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(4);
  PERFORM public.country_child_file('ca200000-0000-4000-8000-000000000001');
  PERFORM public.country_child_file('ca200000-0000-4000-8000-000000000001');
  PERFORM pg_temp.as_user(1);
  PERFORM public.country_child_file('ca200000-0000-4000-8000-000000000001');
  RESET ROLE;
  SELECT count(*) INTO _n FROM public.child_access_log WHERE orphan_id = 'ca200000-0000-4000-8000-000000000001';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — التكرار لم يُدمج: % سطر', _n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.child_access_log
                  WHERE viewer_id = 'ca100000-0000-4000-8000-000000000004'
                    AND viewer_kind = 'country_staff' AND country_code = 'SD') THEN
    RAISE EXCEPTION 'FAIL — نوع المطّلع أو دولته خاطئ';
  END IF;

  -- لا تعديل ولا حذف، ولا حتى للعميل الذي يملك صلاحيةً لاحقاً
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    UPDATE public.child_access_log SET viewer_kind = 'other';
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — العميل عدّل السجلّ'; END IF;
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    DELETE FROM public.child_access_log;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — العميل حذف من السجلّ'; END IF;
  -- والمُشغِّل يحرس حتى صاحب الجدول
  _ok := false;
  BEGIN
    UPDATE public.child_access_log SET viewer_kind = 'other';
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'child_access_log_append_only';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — السجلّ قَبِل التعديل'; END IF;

  -- المشرف بجلسة aal1 مرفوض
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المشرف قرأ السجلّ دون عامل ثانٍ'; END IF;

  -- والتبويب القديم: aal1 مرفوض، وaal2 يرى البريد مقنّعاً
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.admin_records('access_log', 'CAL');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — التبويب القديم قُرئ دون عامل ثانٍ'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_records('access_log', 'CAL');
  RESET ROLE;
  IF (_j->>'total')::int <> 2 OR _j::text LIKE '%cal-admin@%' OR _j::text LIKE '%cal-sd-viewer@%' THEN
    RAISE EXCEPTION 'FAIL — التبويب القديم كشف البريد: %', _j;
  END IF;

  -- مشرف دولةٍ أخرى، والمشاهد في الدولة نفسها: not_found
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(3);
  _j := public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — دولةٌ أخرى قرأت السجلّ: %', _j; END IF;
  PERFORM pg_temp.as_user(4);
  _j := public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — المشاهد قرأ السجلّ: %', _j; END IF;
  _j := public.child_access_summary(gen_random_uuid());
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — ملفٌّ مجهول لم يُرفض: %', _j; END IF;

  -- مشرف الدولة والمشرف بجلسة aal2 يقرآن الملخّص بالبريد مقنّعاً
  PERFORM pg_temp.as_user(2);
  _j := public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  IF (_j->>'total')::int <> 2 OR (_j->>'distinct_viewers')::int <> 2
     OR (_j->'by_kind'->'country_staff'->>'views')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — ملخّص مشرف الدولة خاطئ: %', _j;
  END IF;
  IF _j::text LIKE '%cal-sd-viewer@example.test%' THEN RAISE EXCEPTION 'FAIL — البريد غير مقنّع: %', _j; END IF;
  -- الموظّف باسمه، فيُعرف من يُسأل؛ والكافل ومن لا صفة له يبقيان مقنّعَين وإن كان لهما اسم.
  RESET ROLE;
  INSERT INTO public.profiles (id, full_name) SELECT u.id, 'اسمٌ ' || split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE 'cal-%'
    ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;
  FOR _name, _staff IN SELECT public.access_viewer_name(u.id), public.has_role(u.id, 'admin') OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = u.id)
      FROM auth.users u WHERE u.email LIKE 'cal-%' LOOP
    IF (_name LIKE 'اسمٌ cal-%') IS DISTINCT FROM _staff OR _name LIKE '%@example.test' AND _name NOT LIKE '%•%' THEN
      RAISE EXCEPTION 'FAIL — سجلّ الاطّلاع: % (موظّف: %)', _name, _staff; END IF;
    _seen := _seen || _staff;
  END LOOP;
  IF NOT (true = ANY (_seen) AND false = ANY (_seen)) THEN RAISE EXCEPTION 'FAIL — المقارنة لم تجد موظّفاً وغير موظّف'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(2);
  _j := public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  IF _j->'recent' @> '[{"viewer": "اسمٌ cal-sd-viewer"}]'::jsonb IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الملخّص لا يسمّي الموظّف: %', _j->'recent'; END IF;
  PERFORM pg_temp.as_user(1);
  IF public.admin_records('access_log')->'rows' @> '[{"viewer": "اسمٌ cal-sd-viewer"}]'::jsonb IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — سجلّ الإدارة لا يسمّي الموظّف'; END IF;
  PERFORM pg_temp.as_user(1);
  _j := public.child_access_summary('ca200000-0000-4000-8000-000000000001');
  IF NOT (_j->>'ok')::boolean OR (_j->>'alert')::boolean THEN RAISE EXCEPTION 'FAIL — ملخّص المشرف: %', _j; END IF;
  -- البحث والنظرة بنطاق الدولة
  _j := public.admin_children_search('CAL', 'SD', NULL, 'under_review', 10, 0);
  IF (_j->>'total')::int <> 1 THEN RAISE EXCEPTION 'FAIL — بحث الأطفال: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  _j := public.admin_child_overview('ca200000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — نظرة دولةٍ أخرى: %', _j; END IF;
  RESET ROLE;

  -- الكنس يمحو ما تجاوز المدّة وحده
  IF public.child_access_log_sweep() <> 0 THEN RAISE EXCEPTION 'FAIL — الكنس محا سطراً حديثاً'; END IF;
  IF has_function_privilege('authenticated', 'public.child_access_log_sweep()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.child_access_record(uuid,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — الكاتب أو الكنس ممنوحان للعميل';
  END IF;
  RAISE NOTICE 'PASS — سجلّ الاطّلاع: إلحاقٌ وحده، دمجٌ بالساعة، aal2 للمشرف، ونطاق الدولة';
END $$;
ROLLBACK;
