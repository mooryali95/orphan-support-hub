-- K7 — إثبات: `my_office_report_months` يعيد للكافل نفسه، لدوله وحدها (كفالة أو تعهّد)، رمز الدولة
-- وأسماءها وشهر نشر التقارير المنشورة فقط؛ لا مسوّدة، ولا دولة غيره، ولا عنوان ولا نصّ ولا مرفق،
-- ولا شيء للمجهول. المطابقة على رمز دولة الطفل (`orphans.country_code`، 20261228116000) لا على اسمها.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 'k7-sponsor@example.test', '{}'::jsonb),
  ('f9a00000-0000-4000-8000-000000000002', 'k7-pledger@example.test', '{}'::jsonb),
  ('f9a00000-0000-4000-8000-000000000003', 'k7-org@example.test', '{"role":"care_org"}'::jsonb),
  ('f9a00000-0000-4000-8000-000000000004', 'k7-none@example.test', '{}'::jsonb);
INSERT INTO public.countries (code, name_ar, status) VALUES ('AL', 'ألبانيا', 'active'), ('SN', 'السنغال', 'active')
  ON CONFLICT (code) DO NOTHING;
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('f9b00000-0000-4000-8000-00000000000a', 'f9a00000-0000-4000-8000-000000000003', 'جهة الهالة', 'approved');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, country, country_code, region, city, gender,
                            birth_date, education_stage, monthly_need, status, approved_at)
VALUES ('f9c00000-0000-4000-8000-000000000001', 'K7-1', 'طفل الهالة', 'f9b00000-0000-4000-8000-00000000000a',
        'f9a00000-0000-4000-8000-000000000003', (SELECT name_ar FROM public.countries WHERE code = 'AL'), 'AL',
        'تيرانا', 'مدينة', 'male', (now() - interval '8 years')::date, 'ابتدائي', 100, 'approved', now());
INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
VALUES ('f9a00000-0000-4000-8000-000000000001', 'f9c00000-0000-4000-8000-000000000001', 50, 'USD', 'active',
        now() - interval '60 days');
INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, status)
VALUES ('f9a00000-0000-4000-8000-000000000002', 'in_kind', 'country', 'SN', 25, 'USD', 'active');
INSERT INTO public.offices (id, name, country_code) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'مكتب الهالة ألبانيا', 'AL'),
  ('f9d00000-0000-4000-8000-000000000002', 'مكتب الهالة السنغال', 'SN');
INSERT INTO public.office_reports (office_id, author_id, title, body, status, published_at) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'f9a00000-0000-4000-8000-000000000003',
   'تقرير سرّي العنوان', 'نصّ لا يخرج', 'published', '2026-11-15T10:00:00Z'),
  ('f9d00000-0000-4000-8000-000000000001', 'f9a00000-0000-4000-8000-000000000003',
   'مسوّدة', 'لا تُعدّ', 'draft', NULL),
  ('f9d00000-0000-4000-8000-000000000002', 'f9a00000-0000-4000-8000-000000000003',
   'تقرير السنغال', 'نصّ', 'published', '2026-10-02T10:00:00Z');

DO $$
DECLARE _j JSONB; _n INTEGER;
BEGIN
  IF has_function_privilege('anon', 'public.my_office_report_months()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — المجهول يستطيع قراءة أشهر التقارير';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.my_office_report_months()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — المسجَّل لا يستطيع قراءة أشهر تقارير دوله';
  END IF;

  -- الكافل: رمز دولة طفله AL، وشهر المنشور وحده
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f9a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  SELECT jsonb_agg(to_jsonb(r)) INTO _j FROM public.my_office_report_months() r;
  RESET ROLE;
  IF _j IS NULL OR jsonb_array_length(_j) <> 1
     OR _j->0->>'code' <> 'AL' OR _j->0->>'month' <> '2026-11' THEN
    RAISE EXCEPTION 'FAIL — الكافل لا يرى تقرير دولته المنشور وحده: %', _j;
  END IF;
  IF _j::text LIKE '%سرّي%' OR _j::text LIKE '%نصّ%' OR _j::text LIKE '%طفل الهالة%' THEN
    RAISE EXCEPTION 'FAIL — خرج عنوانٌ أو نصٌّ أو اسم طفل: %', _j;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_j->0) k
              WHERE k NOT IN ('code', 'name_ar', 'name_local', 'month')) THEN
    RAISE EXCEPTION 'FAIL — أعمدةٌ زائدة: %', _j->0;
  END IF;

  -- صاحب التعهّد: دولة تعهّده SN وحدها
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f9a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  SELECT jsonb_agg(to_jsonb(r)) INTO _j FROM public.my_office_report_months() r;
  RESET ROLE;
  IF _j IS NULL OR jsonb_array_length(_j) <> 1 OR _j->0->>'code' <> 'SN' THEN
    RAISE EXCEPTION 'FAIL — صاحب التعهّد لا يرى دولته وحدها: %', _j;
  END IF;

  -- من لا دعم له: لا شيء
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f9a00000-0000-4000-8000-000000000004","role":"authenticated"}', true);
  SELECT count(*) INTO _n FROM public.my_office_report_months();
  RESET ROLE;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — من لا دعم له يرى تقارير'; END IF;

  -- بلا جلسة: رفض
  PERFORM set_config('request.jwt.claims', '{}', true);
  BEGIN
    PERFORM public.my_office_report_months();
    RAISE EXCEPTION 'FAIL — قراءةٌ بلا جلسة';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'PASS — K7 أشهر تقارير المكاتب لدول الكافل وحده';
END $$;
ROLLBACK;
