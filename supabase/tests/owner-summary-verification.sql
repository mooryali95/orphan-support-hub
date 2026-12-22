-- O2 وO1 — إثبات: التحويل المتأخّر ينبَّه عليه المشرف مرّةً واحدة من يوم البنك
-- (بلا اسم الطفل)، والملخّص الأسبوعي للمشرف بجلسة aal2 وحده، وأعدادٌ فقط.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('f8a00000-0000-4000-8000-000000000001', 'os-admin@example.test', '{}'::jsonb),
  ('f8a00000-0000-4000-8000-000000000002', 'os-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('f8a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('f8b00000-0000-4000-8000-00000000000a', 'f8a00000-0000-4000-8000-000000000002', 'جهة الملخّص', 'approved');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, country, region, city, gender,
                            birth_date, education_stage, monthly_need, status, approved_at)
VALUES ('f8c00000-0000-4000-8000-000000000001', 'OS-1', 'طفل الملخّص', 'f8b00000-0000-4000-8000-00000000000a',
        'f8a00000-0000-4000-8000-000000000002', 'ألبانيا', 'تيرانا', 'مدينة', 'male',
        (now() - interval '8 years')::date, 'ابتدائي', 100, 'approved', now());
-- تحويلٌ مضى على يومه في البنك 17 يوماً وسُجّل اليوم، وآخر عمره يومان وسُجّل صفّه قبل شهر.
SELECT pg_temp.tf_sent(pg_temp.tf_paid('f8c00000-0000-4000-8000-000000000001', 40, 'EUR', current_date - 60),
                       'transferred', public.transfer_today() - public.delivery_overdue_days() - 3,
                       'f8d00000-0000-4000-8000-000000000001', now());
SELECT pg_temp.tf_sent(pg_temp.tf_paid('f8c00000-0000-4000-8000-000000000001', 40, 'EUR', current_date - 30),
                       'transferred', public.transfer_today() - 2,
                       'f8d00000-0000-4000-8000-000000000002', now() - interval '30 days');
-- ودفعةٌ مضى عليها 40 يوماً ولم تدخل تحويلاً، وأخرى عمرها 10 أيام.
SELECT pg_temp.tf_paid('f8c00000-0000-4000-8000-000000000001', 40, 'EUR', current_date - 40),
       pg_temp.tf_paid('f8c00000-0000-4000-8000-000000000001', 40, 'EUR', current_date - 10);

DO $$
DECLARE _j JSONB; _ok BOOLEAN; _n INTEGER; _late UUID; _new UUID; _body TEXT;
BEGIN
  IF public.delivery_overdue_days() <> 14 THEN RAISE EXCEPTION 'FAIL — مهلة التأخّر ليست 14 يوماً'; END IF;
  IF has_function_privilege('authenticated', 'public.delivery_overdue_alerts_tick(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — المسجَّل يستطيع تشغيل تنبيه التأخّر';
  END IF;
  SELECT batch_id INTO _late FROM public.disbursements WHERE id = 'f8d00000-0000-4000-8000-000000000001';
  SELECT batch_id INTO _new FROM public.disbursements WHERE id = 'f8d00000-0000-4000-8000-000000000002';

  -- التنبيه مرّة واحدة لكلّ تحويلٍ متأخّر، من يوم البنك لا من يوم التسجيل، وبلا اسم الطفل
  _n := public.delivery_overdue_alerts_tick(500);
  IF _n <> 1 OR (SELECT count(*) FROM public.notifications
                  WHERE user_id = 'f8a00000-0000-4000-8000-000000000001'
                    AND entity = 'transfer_batch_overdue' AND entity_id = _late) <> 1
     OR EXISTS (SELECT 1 FROM public.notifications
                 WHERE entity = 'transfer_batch_overdue' AND entity_id = _new) THEN
    RAISE EXCEPTION 'FAIL — التنبيه لم يصل المشرف مرّةً أو نبّه على تحويلٍ في مهلته (%)', _n;
  END IF;
  SELECT body INTO _body FROM public.notifications
   WHERE user_id = 'f8a00000-0000-4000-8000-000000000001' AND entity = 'transfer_batch_overdue';
  IF _body <> format('التحويل %s مضى عليه 17 يوماً، ولم يُؤكَّد بعد وصول 1 من 1 (المهلة 14).',
                     (SELECT batch_no FROM public.transfer_batches WHERE id = _late)) THEN
    RAISE EXCEPTION 'FAIL — نصّ التنبيه: %', _body;
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity = 'transfer_batch_overdue'
              AND (title || COALESCE(body, '')) LIKE '%طفل الملخّص%') THEN
    RAISE EXCEPTION 'FAIL — التنبيه حمل اسم الطفل';
  END IF;
  _n := public.delivery_overdue_alerts_tick(500);
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — التشغيل الثاني كرّر التنبيه (%)', _n; END IF;

  -- الملخّص: الجهة مرفوضة، والمشرف بلا عامل ثانٍ مرفوض بـ mfa_required
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"f8a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
    PERFORM public.admin_weekly_summary();
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM LIKE '%not authorised%';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الجهة قرأت ملخّص المالك'; END IF;
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"f8a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
    PERFORM public.admin_weekly_summary();
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المشرف قرأ الملخّص دون عامل ثانٍ'; END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f8a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
  _j := public.admin_weekly_summary();
  RESET ROLE;
  IF (_j->>'overdue_transfers')::int <> 1 OR (_j->>'pending_transfers')::int <> 2
     OR (_j->>'unbatched_payments')::int <> 1 OR (_j->>'overdue_days')::int <> 14 OR _j::text LIKE '%طفل الملخّص%' OR _j::text LIKE '%f8c00000%' THEN
    RAISE EXCEPTION 'FAIL — الملخّص خاطئ أو كشف طفلاً: %', _j;
  END IF;
  RAISE NOTICE 'PASS — التأخّر ينبَّه عليه مرّة لكلّ تحويلٍ بلا اسم طفل، والملخّص أعدادٌ للمشرف بجلسة aal2';
END $$;
ROLLBACK;
