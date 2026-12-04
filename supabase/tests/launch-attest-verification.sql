-- إقرارات الإطلاق وأعمار المهامّ ونسخة المخطط (20261228101000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('1a710000-0000-4000-8000-000000000001', 'la-admin@example.test', now()),
  ('1a710000-0000-4000-8000-000000000002', 'la-member@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('1a710000-0000-4000-8000-000000000001', 'admin');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _ok BOOLEAN; _r JSONB; _row JSONB;
BEGIN
  SET LOCAL ROLE authenticated;

  -- 1) غير المدير لا يُقرّ ولا يقرأ
  PERFORM pg_temp.as_user('1a710000-0000-4000-8000-000000000002');
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest('smtp', 'attested', 'فحصت الإرسال');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير أقرّ'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest_overview();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير قرأ الإقرارات'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_ops_job_ages();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير قرأ أعمار المهامّ'; END IF;
  RAISE NOTICE 'PASS — الإقرارات وأعمار المهامّ للمدير وحده';

  -- 2) السبب لازم، وبند مجهول يُرفض، والنسخ الاحتياطي يحتاج تاريخ تمرينٍ غير مستقبلي
  PERFORM pg_temp.as_user('1a710000-0000-4000-8000-000000000001');
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest('smtp', 'attested', 'لا');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — إقرار بلا سبب'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest('nonsense', 'attested', 'سببٌ كافٍ');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — بند مجهول'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest('backup_pitr', 'attested', 'PITR مفعّل');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نسخ احتياطي بلا تاريخ تمرين'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_launch_attest('backup_pitr', 'attested', 'PITR مفعّل', current_date + 1);
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تاريخ تمرين في المستقبل'; END IF;
  RAISE NOTICE 'PASS — السبب لازم، والبند معروف، والنسخ الاحتياطي بتاريخ تمرين';

  -- 3) الإقرار ثم السحب: آخر حالٍ يظهر، ومن أقرّ ببريدٍ مقنّع
  PERFORM public.admin_launch_attest('backup_pitr', 'attested', 'PITR مفعّل وتمرين ناجح', current_date - 3);
  PERFORM public.admin_launch_attest('smtp', 'attested', 'وصل رمزٌ تجريبي');
  PERFORM public.admin_launch_attest('smtp', 'revoked', 'تغيّر المزوّد');
  _r := public.admin_launch_attest_overview();
  SELECT e INTO _row FROM jsonb_array_elements(_r) e WHERE e->>'item' = 'backup_pitr';
  IF _row->>'state' <> 'attested' OR (_row->>'drill_on')::date <> current_date - 3
     OR _row->>'by' IS NULL OR _row->>'by' ILIKE 'la-admin@%' OR _row->>'at' IS NULL THEN
    RAISE EXCEPTION 'FAIL — إقرار النسخ: %', _row;
  END IF;
  SELECT e INTO _row FROM jsonb_array_elements(_r) e WHERE e->>'item' = 'smtp';
  IF _row->>'state' <> 'revoked' THEN RAISE EXCEPTION 'FAIL — السحب لم يغلب: %', _row; END IF;
  RAISE NOTICE 'PASS — آخر حالٍ لكلّ بند، والمُقرّ ببريد مقنّع وتاريخ';

  -- 4) نسخة المخطط: null حيث لا سجلّ هجرات
  IF public.admin_schema_version() IS NOT NULL
     AND to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'FAIL — نسخة بلا سجلّ';
  END IF;
  RAISE NOTICE 'PASS — نسخة المخطط تُقرأ من سجلّ الهجرات وحده';

  -- 5) المسجَّل لا يكتب تشغيلاً ولا يقرأ الجدولين
  _ok := false;
  BEGIN PERFORM public.ops_job_record('ops', true);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المسجَّل سجّل تشغيلاً'; END IF;
  _ok := false;
  BEGIN PERFORM 1 FROM public.launch_attestations;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المسجَّل قرأ الإقرارات مباشرة'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — التسجيل للعميل المميّز وحده، والجداول بلا قراءة مباشرة';

  -- 6) أعمار المهامّ: آخر نجاح، والفشل لا يُحسب
  INSERT INTO public.ops_job_runs (job, ok, at) VALUES
    ('dispatch', true, now() - interval '50 minutes'),
    ('dispatch', false, now() - interval '1 minute');
  SET LOCAL ROLE service_role;
  PERFORM public.ops_job_record('reconcile', true);
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('1a710000-0000-4000-8000-000000000001');
  _r := public.admin_ops_job_ages();
  SELECT e INTO _row FROM jsonb_array_elements(_r) e WHERE e->>'job' = 'dispatch';
  IF (_row->>'age_minutes')::int NOT BETWEEN 49 AND 51 THEN RAISE EXCEPTION 'FAIL — عمر الإرسال: %', _row; END IF;
  SELECT e INTO _row FROM jsonb_array_elements(_r) e WHERE e->>'job' = 'reconcile';
  IF (_row->>'age_minutes')::int <> 0 THEN RAISE EXCEPTION 'FAIL — عمر المطابقة: %', _row; END IF;
  SELECT e INTO _row FROM jsonb_array_elements(_r) e WHERE e->>'job' = 'retention';
  IF _row->>'last_ok_at' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — مهمّة لم تنجح قطّ'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — عمر آخر نجاحٍ لكلّ مهمّة، والفشل لا يجدّده';

  -- 7) إلحاقٌ فقط
  _ok := false;
  BEGIN UPDATE public.launch_attestations SET note = 'تعديل لاحق';
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدّل إقرار'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.ops_job_runs;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف تشغيل'; END IF;
  RAISE NOTICE 'PASS — الإقرارات والتشغيلات للإضافة وحدها';
END $$;

ROLLBACK;
