-- =====================================================================
-- مركز التواصل، المرحلة الرابعة، المجموعة ٢: محرّك الرحلات — إثبات
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/contact-center-journeys-verification.sql
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('cc420000-0000-4000-8000-000000000001', 'cc42-a1@example.test', now(), '{}'),
  ('cc420000-0000-4000-8000-000000000002', 'cc42-a2@example.test', now(), '{}'),
  ('cc420000-0000-4000-8000-000000000011', 'cc42-live@example.test', now(), '{}'),
  ('cc420000-0000-4000-8000-000000000012', 'cc42-ended@example.test', now(), '{}'),
  ('cc420000-0000-4000-8000-000000000013', 'cc42-late@example.test', now(), '{}'),
  ('cc420000-0000-4000-8000-000000000020', 'cc42-org@example.test', now(), '{"role":"care_org"}');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc420000-0000-4000-8000-000000000001', 'admin'),
  ('cc420000-0000-4000-8000-000000000002', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('cc421000-0000-4000-8000-00000000000a', 'cc420000-0000-4000-8000-000000000020', 'جهة الرحلات', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status, approved_at, country)
VALUES ('cc422000-0000-4000-8000-000000000001', 'CC42-1', 'طفل الرحلة', 200, 'USD',
        'cc421000-0000-4000-8000-00000000000a', 'cc420000-0000-4000-8000-000000000020', 'approved', now(), 'LK');
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at, ended_at) VALUES
  ('cc423000-0000-4000-8000-000000000001', 'cc420000-0000-4000-8000-000000000011',
   'cc422000-0000-4000-8000-000000000001', 50, 'USD', 'active', now() - interval '40 days', NULL),
  ('cc423000-0000-4000-8000-000000000002', 'cc420000-0000-4000-8000-000000000012',
   'cc422000-0000-4000-8000-000000000001', 50, 'USD', 'completed', now() - interval '90 days', now() - interval '2 days'),
  ('cc423000-0000-4000-8000-000000000003', 'cc420000-0000-4000-8000-000000000013',
   'cc422000-0000-4000-8000-000000000001', 50, 'USD', 'active', now() - interval '40 days', NULL);
INSERT INTO public.offices (id, name, country_code) VALUES
  ('cc424000-0000-4000-8000-0000000000f1', 'مكتب الرحلات', 'LK');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

-- 1) رحلتا النظام معتمدتان ومجمّدتان، ولا يحرّرهما مدير
DO $$
DECLARE _err TEXT;
BEGIN
  IF (SELECT count(*) FROM public.cc_journeys WHERE system AND status = 'approved'
        AND key IN ('guest_reminders','exit_followup')) <> 2 THEN
    RAISE EXCEPTION 'FAIL — رحلتا النظام غائبتان';
  END IF;
  BEGIN
    UPDATE public.cc_journey_steps SET wait_hours = 1
     WHERE journey_id = (SELECT id FROM public.cc_journeys WHERE key = 'guest_reminders');
    _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — خطوات المعتمد تتغيّر'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc420000-0000-4000-8000-000000000001');
  BEGIN
    PERFORM public.cc_journey_save('guest_reminders', 'office_report_published', 'س', 'x', '[]');
    _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  RESET ROLE;
  IF _err NOT IN ('system_journey', 'bad_text') THEN RAISE EXCEPTION 'FAIL — حفظ رحلة نظام: %', _err; END IF;
  RAISE NOTICE 'PASS — رحلتا النظام معتمدتان ومجمّدتان ولا يحرّرهما مدير';
END $$;

-- 2) التأليف بالعينين، والتعديل بعد الاعتماد يبطله
DO $$
DECLARE _a1 TEXT := 'cc420000-0000-4000-8000-000000000001'; _a2 TEXT := 'cc420000-0000-4000-8000-000000000002';
        _tpl UUID; _hash TEXT; _j UUID; _j2 UUID; _err TEXT;
        _steps JSONB := '[{"key":"thanks","wait_hours":0,"template_key":"cc42_report"}]';
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  _tpl := (public.cc_template_save('cc42_report', 'impact', 'anonymous', '{countryName}',
           'تقرير جديد من الميدان', 'نشر المكتب في {{countryName}} تقريراً جديداً. تجده في لوحتك.',
           'A new field report', 'The office in {{countryName}} published a new report. Find it on your dashboard.'))->>'id';
  _hash := (public.cc_template_submit(_tpl))->>'content_hash';
  _j := (public.cc_journey_save('cc42_report_journey', 'office_report_published', 'تقرير للكافلين',
         'Report for sponsors', _steps))->>'id';
  BEGIN PERFORM public.cc_journey_submit(_j); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'template_not_approved' THEN RAISE EXCEPTION 'FAIL — رحلة بقالب غير معتمد: %', _err; END IF;
  PERFORM pg_temp.as_user(_a2);
  PERFORM public.cc_template_approve(_tpl, _hash, true);
  PERFORM pg_temp.as_user(_a1);
  _hash := (public.cc_journey_submit(_j))->>'content_hash';
  BEGIN PERFORM public.cc_journey_approve(_j, _hash, true); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'four_eyes' THEN RAISE EXCEPTION 'FAIL — الكاتب يعتمد: %', _err; END IF;
  PERFORM pg_temp.as_user(_a2);
  BEGIN PERFORM public.cc_journey_approve(_j, repeat('0', 64), true); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'stale' THEN RAISE EXCEPTION 'FAIL — بصمة قديمة: %', _err; END IF;
  BEGIN PERFORM public.cc_journey_approve(_j, _hash, false); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'ethics_ack_required' THEN RAISE EXCEPTION 'FAIL — بلا مراجعة أخلاقية: %', _err; END IF;
  PERFORM public.cc_journey_approve(_j, _hash, true);

  -- تعديل بعد الاعتماد: يبطل النسخة ١ ويفتح ٢ مسودة، فلا معتمد حتى يُعتمد من جديد.
  PERFORM pg_temp.as_user(_a1);
  _j2 := (public.cc_journey_save('cc42_report_journey', 'office_report_published', 'تقرير للكافلين',
          'Report for sponsors', '[{"key":"thanks","wait_hours":1,"template_key":"cc42_report"}]'))->>'id';
  RESET ROLE;
  IF (SELECT status FROM public.cc_journeys WHERE id = _j) <> 'void'
     OR (SELECT version FROM public.cc_journeys WHERE id = _j2) <> 2 THEN
    RAISE EXCEPTION 'FAIL — التعديل بعد الاعتماد لم يُبطل';
  END IF;
  -- a1 يعيد المهلة صفراً في المسودة نفسها ويرسلها، وa2 الذي لم يحرّر يعتمدها.
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  PERFORM public.cc_journey_save('cc42_report_journey', 'office_report_published', 'تقرير للكافلين',
          'Report for sponsors', _steps);
  _hash := (public.cc_journey_submit(_j2))->>'content_hash';
  PERFORM pg_temp.as_user(_a2);
  PERFORM public.cc_journey_approve(_j2, _hash, true);
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'journey_approve') THEN
    RAISE EXCEPTION 'FAIL — الاعتماد غير مدقّق';
  END IF;
  RAISE NOTICE 'PASS — الرحلة تُكتب وتُعتمد بالعينين على البصمة، وتعديل المعتمد يبطله';
END $$;

-- 3) رحلة التقرير لا تصل كافلاً انتهت كفالته قبل السحب، ولا من انتهت بعده قبل الخطوة
DO $$
DECLARE _r UUID; _res JSONB; _live UUID; _ended UUID; _late UUID; _n INTEGER;
BEGIN
  INSERT INTO public.office_reports (office_id, author_id, title, status, published_at)
  VALUES ('cc424000-0000-4000-8000-0000000000f1', 'cc420000-0000-4000-8000-000000000020',
          'تقرير الرحلة', 'published', now())
  RETURNING id INTO _r;

  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SET LOCAL ROLE service_role;
  _res := public.cc_journey_run_reports(200);
  RESET ROLE;
  IF (_res->>'held')::boolean IS NOT TRUE
     OR EXISTS (SELECT 1 FROM public.cc_journey_enrollments WHERE journey_key = 'cc42_report_journey') THEN
    RAISE EXCEPTION 'FAIL — الرحلة تعمل تحت تعليق البريد';
  END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;

  _live := (SELECT id FROM public.cc_contacts WHERE user_id = 'cc420000-0000-4000-8000-000000000011');
  SET LOCAL ROLE service_role;
  _res := public.cc_journeys_tick(200);
  RESET ROLE;
  IF (_res->'reports'->>'enrolled')::int <> 2 THEN
    RAISE EXCEPTION 'FAIL — السحب: %', _res;
  END IF;
  _ended := (SELECT id FROM public.cc_contacts WHERE user_id = 'cc420000-0000-4000-8000-000000000012');
  IF EXISTS (SELECT 1 FROM public.cc_journey_enrollments
              WHERE journey_key = 'cc42_report_journey' AND sponsorship_id = 'cc423000-0000-4000-8000-000000000002')
     OR EXISTS (SELECT 1 FROM public.notifications
                 WHERE user_id = 'cc420000-0000-4000-8000-000000000012' AND entity = 'office_report') THEN
    RAISE EXCEPTION 'FAIL — الرحلة وصلت كافلاً انتهت كفالته قبل السحب';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                  WHERE user_id = 'cc420000-0000-4000-8000-000000000011' AND entity = 'office_report'
                    AND entity_id = _r AND purpose = 'impact' AND dedupe_key LIKE 'journey:cc42_report_journey:%') THEN
    RAISE EXCEPTION 'FAIL — الكافل النشط لم يصله شيء عبر cc_enqueue';
  END IF;
  IF (SELECT state FROM public.cc_journey_enrollments
       WHERE journey_key = 'cc42_report_journey' AND contact_id = _live) <> 'completed' THEN
    RAISE EXCEPTION 'FAIL — الرحلة لم تكتمل للكافل النشط';
  END IF;

  -- لا تكرار في التشغيل التالي.
  SET LOCAL ROLE service_role;
  PERFORM public.cc_journeys_tick(200);
  RESET ROLE;
  IF (SELECT count(*) FROM public.notifications
       WHERE user_id = 'cc420000-0000-4000-8000-000000000011' AND entity = 'office_report') <> 1 THEN
    RAISE EXCEPTION 'FAIL — تكرار رسالة التقرير';
  END IF;
  RAISE NOTICE 'PASS — رحلة التقرير لا تصل كافلاً انتهت كفالته قبل السحب، ولا تعمل تحت التعليق، ولا تتكرّر';

  -- كفالة تنتهي بين السحب والخطوة: التحاق مستحق ثم إنهاء الكفالة.
  INSERT INTO public.office_reports (office_id, author_id, title, status, published_at)
  VALUES ('cc424000-0000-4000-8000-0000000000f1', 'cc420000-0000-4000-8000-000000000020',
          'تقرير ثانٍ', 'published', now())
  RETURNING id INTO _r;
  _late := public.cc_member_contact('cc420000-0000-4000-8000-000000000013');
  INSERT INTO public.cc_journey_enrollments (journey_key, journey_id, entity, entity_id, contact_id, sponsorship_id, next_at)
  SELECT 'cc42_report_journey', id, 'office_report', _r, _late, 'cc423000-0000-4000-8000-000000000003', now()
    FROM public.cc_journeys WHERE key = 'cc42_report_journey' AND status = 'approved';
  UPDATE public.sponsorships SET status = 'completed', ended_at = now()
   WHERE id = 'cc423000-0000-4000-8000-000000000003';
  SET LOCAL ROLE service_role;
  PERFORM public.cc_journey_run_reports(200);
  RESET ROLE;
  IF (SELECT exit_reason FROM public.cc_journey_enrollments
       WHERE journey_key = 'cc42_report_journey' AND contact_id = _late AND entity_id = _r) <> 'sponsorship_ended'
     OR EXISTS (SELECT 1 FROM public.notifications
                 WHERE user_id = 'cc420000-0000-4000-8000-000000000013' AND entity_id = _r) THEN
    RAISE EXCEPTION 'FAIL — خطوة بعد انتهاء الكفالة';
  END IF;
  RAISE NOTICE 'PASS — كفالة تنتهي بعد السحب تُخرج صاحبها قبل الخطوة';
END $$;

-- 4) تذكيرات الضيف تمرّ بالرحلة بالسلوك نفسه، والسجل لا يُعدّل
DO $$
DECLARE _g UUID; _e UUID; _err TEXT; _res JSONB;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, public.unified_currency(), 'LK',
                                    repeat('c4', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc42');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc42', 'ord_cc42', 'cus_cc42', NULL,
                                      'cc42-guest@example.test', 25, public.unified_currency(), now());
  UPDATE public.guest_supports SET paid_at = now() - interval '8 days' WHERE id = _g;
  SET LOCAL ROLE service_role;
  _res := public.cc_journeys_tick(200);
  RESET ROLE;
  SELECT id INTO _e FROM public.cc_journey_enrollments
   WHERE journey_key = 'guest_reminders' AND entity_id = _g;
  IF _e IS NULL OR NOT EXISTS (SELECT 1 FROM public.notifications
                                WHERE entity_id = _g AND guest_mail IN ('day7','first_report'))
     OR NOT EXISTS (SELECT 1 FROM public.cc_journey_events WHERE enrollment_id = _e AND event = 'step') THEN
    RAISE EXCEPTION 'FAIL — تذكير الضيف لم يمرّ بالرحلة: %', _res;
  END IF;
  BEGIN DELETE FROM public.cc_journey_events WHERE enrollment_id = _e; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — سجل الرحلة يُعدّل'; END IF;
  UPDATE public.guest_supports SET paid_at = now() - interval '24 days' WHERE id = _g;
  SET LOCAL ROLE service_role;
  PERFORM public.cc_journeys_tick(200);
  RESET ROLE;
  IF (SELECT exit_reason FROM public.cc_journey_enrollments WHERE id = _e) <> 'window_closed' THEN
    RAISE EXCEPTION 'FAIL — لا خروج بعد اليوم ٢٣';
  END IF;
  RAISE NOTICE 'PASS — تذكيرات الضيف عبر الرحلة بمساراتها المسمّاة، والخروج بعد اليوم ٢٣، والسجل لا يُعدّل';
END $$;


-- 5) سلوك الضيف القديم حرفياً: ثلاث رسائل بالإيصال، لا شيء بعد اليوم ٢٣، والإيقاف والتعليق
DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _o UUID; _late UUID; _n INTEGER; _e UUID;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', repeat('c5', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc42b');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc42b', 'ord_cc42b', 'cus_cc42b', NULL,
                                      'cc42-cap@example.test', 20, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '10 days' WHERE id = _g;
  _o := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', repeat('c6', 32), NULL);
  PERFORM public.attach_guest_checkout(_o, 'creem', 'ch_cc42c');
  PERFORM public.record_guest_payment(_o, 'creem', 'ch_cc42c', 'ord_cc42c', 'cus_cc42c', NULL,
                                      'cc42-optout@example.test', 20, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '10 days' WHERE id = _o;
  INSERT INTO public.guest_mail_optouts (email) VALUES ('cc42-optout@example.test') ON CONFLICT DO NOTHING;
  _late := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', repeat('c7', 32), NULL);
  PERFORM public.attach_guest_checkout(_late, 'creem', 'ch_cc42d');
  PERFORM public.record_guest_payment(_late, 'creem', 'ch_cc42d', 'ord_cc42d', 'cus_cc42d', NULL,
                                      'cc42-late@example.test', 20, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '24 days' WHERE id = _late;

  -- تحت تعليق البريد لا تذكير.
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SET LOCAL ROLE service_role; PERFORM public.cc_journeys_tick(200); RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id IN (_g, _o, _late)
              AND guest_mail IN ('first_report','day7','before_second')) THEN
    RAISE EXCEPTION 'FAIL — تذكير تحت تعليق البريد';
  END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  FOR _n IN 1..4 LOOP
    SET LOCAL ROLE service_role; PERFORM public.cc_journeys_tick(200); RESET ROLE;
  END LOOP;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _g AND guest_mail IS NOT NULL) > 3 THEN
    RAISE EXCEPTION 'FAIL — أكثر من ثلاث رسائل مع الإيصال';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _o
              AND guest_mail IN ('first_report','day7','before_second')) THEN
    RAISE EXCEPTION 'FAIL — تذكير لبريد أوقف الرسائل';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _late
              AND guest_mail IN ('first_report','day7','before_second'))
     OR EXISTS (SELECT 1 FROM public.cc_journey_enrollments WHERE entity_id = _late) THEN
    RAISE EXCEPTION 'FAIL — تذكير أو التحاق بعد اليوم ٢٣';
  END IF;
  -- رقم الخطوة من النسخة المعتمدة.
  SELECT id INTO _e FROM public.cc_journey_enrollments WHERE entity_id = _g;
  IF (SELECT step FROM public.cc_journey_enrollments WHERE id = _e) NOT IN
       (SELECT s.step_no FROM public.cc_journey_steps s JOIN public.cc_journeys j ON j.id = s.journey_id
         WHERE j.key = 'guest_reminders' AND j.status = 'approved') THEN
    RAISE EXCEPTION 'FAIL — رقم الخطوة لا يطابق النسخة المعتمدة';
  END IF;
  RAISE NOTICE 'PASS — ثلاث رسائل بالإيصال، ولا شيء بعد اليوم ٢٣ ولا تحت التعليق ولا لمن أوقف';
END $$;

-- 6) رحلات التقارير لا تعمل تحت تعليق البريد
DO $$
DECLARE _r JSONB;
BEGIN
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SET LOCAL ROLE service_role; _r := public.cc_journey_run_reports(200); RESET ROLE;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  IF (_r->>'held')::boolean IS NOT TRUE OR (_r->>'sent')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — رحلة تقرير تحت التعليق: %', _r;
  END IF;
  RAISE NOTICE 'PASS — رحلات التقارير متوقفة تحت تعليق البريد';
END $$;

ROLLBACK;
