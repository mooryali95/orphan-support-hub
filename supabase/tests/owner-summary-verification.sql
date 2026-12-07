-- O2 وO1 — إثبات: التحويل المتأخّر يُعلَّم في قائمة الإدارة وينبَّه المشرف مرّةً واحدة
-- (بلا اسم الطفل)، والملخّص الأسبوعي للمشرف بجلسة aal2 وحده، وأعدادٌ فقط.
\set ON_ERROR_STOP on
BEGIN;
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
INSERT INTO public.disbursements (id, org_id, orphan_id, amount, currency, period_start, period_end, status, created_at)
VALUES
  ('f8d00000-0000-4000-8000-000000000001', 'f8b00000-0000-4000-8000-00000000000a',
   'f8c00000-0000-4000-8000-000000000001', 40, 'EUR',
   date_trunc('month', now() - interval '2 month')::date,
   (date_trunc('month', now() - interval '1 month') - interval '1 day')::date, 'transferred',
   now() - make_interval(days => public.delivery_overdue_days() + 3)),
  ('f8d00000-0000-4000-8000-000000000002', 'f8b00000-0000-4000-8000-00000000000a',
   'f8c00000-0000-4000-8000-000000000001', 40, 'EUR',
   date_trunc('month', now() - interval '1 month')::date,
   (date_trunc('month', now()) - interval '1 day')::date, 'transferred', now() - interval '2 days');

DO $$
DECLARE _j JSONB; _ok BOOLEAN; _n INTEGER; _before INTEGER;
BEGIN
  IF public.delivery_overdue_days() <> 14 THEN RAISE EXCEPTION 'FAIL — مهلة التأخّر ليست 14 يوماً'; END IF;
  IF has_function_privilege('authenticated', 'public.delivery_overdue_alerts_tick(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — المسجَّل يستطيع تشغيل تنبيه التأخّر';
  END IF;

  -- القائمة تعلّم المتأخّر وحده
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f8a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
  _j := public.admin_pending_deliveries();
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j) x
                  WHERE x->>'id' = 'f8d00000-0000-4000-8000-000000000001' AND (x->>'overdue')::boolean)
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j) x
                  WHERE x->>'id' = 'f8d00000-0000-4000-8000-000000000002' AND NOT (x->>'overdue')::boolean) THEN
    RAISE EXCEPTION 'FAIL — علامة التأخّر خاطئة: %', _j;
  END IF;

  -- التنبيه مرّة واحدة لكل تحويل متأخّر، وبلا اسم الطفل
  SELECT count(*) INTO _before FROM public.notifications WHERE entity = 'disbursement_overdue';
  _n := public.delivery_overdue_alerts_tick(500);
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                  WHERE user_id = 'f8a00000-0000-4000-8000-000000000001'
                    AND entity = 'disbursement_overdue' AND entity_id = 'f8d00000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.notifications
                 WHERE entity = 'disbursement_overdue' AND entity_id = 'f8d00000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL — التنبيه لم يصل المشرف أو نبّه على تحويلٍ في مهلته';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity = 'disbursement_overdue'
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
  IF (_j->>'overdue_deliveries')::int < 1 OR (_j->>'pending_deliveries')::int < 2
     OR (_j->>'overdue_days')::int <> 14 OR _j::text LIKE '%طفل الملخّص%' OR _j::text LIKE '%f8c00000%' THEN
    RAISE EXCEPTION 'FAIL — الملخّص خاطئ أو كشف طفلاً: %', _j;
  END IF;
  RAISE NOTICE 'PASS — التأخّر يُعلَّم وينبَّه مرّة بلا اسم طفل، والملخّص أعدادٌ للمشرف بجلسة aal2';
END $$;
ROLLBACK;
