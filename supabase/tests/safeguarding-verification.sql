-- =====================================================================
-- بلاغات حماية الطفل — إثبات (20261207100400 ثم 20261230120000)
--   الزائر والمستخدم يرفعان البلاغ بالدالّة وحدها، فيفتح تذكرةً في طابور مسؤولي الحماية.
--   المدير العادي لا يقرأ نصّ البلاغ من أيّ باب، ويُخبَر بأنّ بلاغاً ينتظر حين لا مسؤول.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a5a00000-0000-4000-8000-000000000001', 'sg-admin@example.test', '{}'::jsonb),
  ('a5a00000-0000-4000-8000-000000000002', 'sg-user@example.test', '{}'::jsonb),
  ('a5a00000-0000-4000-8000-000000000003', 'sg-officer@example.test', '{}'::jsonb),
  ('a5a00000-0000-4000-8000-000000000004', 'sg-owner@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES
  ('a5a00000-0000-4000-8000-000000000001', 'admin'),
  ('a5a00000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('a5a10000-0000-4000-8000-000000000001', 'a5a00000-0000-4000-8000-000000000004', 'جهة البلاغ', 'approved');

DO $$
DECLARE
  _admin TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _user TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _officer TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}';
  _id uuid; _n int; _ok boolean; _who uuid; _body text;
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

  -- ٤) النصّ في تذكرةٍ عاجلة مقيّدة مرّةً واحدة، ولا نسخة منه في الجدول
  IF EXISTS (SELECT 1 FROM public.safeguarding_reports
              WHERE ticket_id IS NULL OR concern IS NOT NULL OR child_ref IS NOT NULL
                 OR reporter_name IS NOT NULL OR reporter_contact IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — بلاغٌ بلا تذكرة، أو نصّه باقٍ في الجدول';
  END IF;
  IF (SELECT count(*) FROM public.safeguarding_reports r
        JOIN public.cc_tickets t ON t.id = r.ticket_id
        JOIN public.cc_conversations v ON v.id = t.conversation_id
        JOIN public.cc_messages m ON m.conversation_id = v.id
       WHERE t.category = 'safeguarding' AND t.priority = 'urgent' AND v.restricted AND t.country IS NULL
         AND m.direction = 'in' AND m.body LIKE '%أمرٍ مقلق%') <> 2 THEN
    RAISE EXCEPTION 'FAIL — البلاغان لم يصلا إلى طابور الحماية';
  END IF;
  SELECT m.body, c.user_id INTO _body, _who
    FROM public.safeguarding_reports r JOIN public.cc_tickets t ON t.id = r.ticket_id
    JOIN public.cc_conversations v ON v.id = t.conversation_id JOIN public.cc_contacts c ON c.id = v.contact_id
    JOIN public.cc_messages m ON m.conversation_id = v.id
   WHERE r.id = _id;
  IF _body NOT LIKE '%AP-1%' OR _body NOT LIKE '%سائل%' OR _body NOT LIKE '%x@example.test%'
     OR _who IS DISTINCT FROM 'a5a00000-0000-4000-8000-000000000002'::uuid THEN
    RAISE EXCEPTION 'FAIL — ضاع من البلاغ شيء: % (%)', _body, _who;
  END IF;
  RAISE NOTICE 'PASS — كلّ بلاغٍ تذكرةٌ عاجلة مقيّدة تحمل ما كُتب كاملاً، ولا نسخة ثانية منه';

  -- ٥) لا مسؤول بعد: كلّ مديرٍ يُخبَر مرّةً أنّ بلاغاً ينتظر، بلا حرفٍ من مضمونه
  IF (SELECT count(*) FROM public.notifications WHERE entity = 'safeguarding_report') <> 2
     OR (SELECT count(DISTINCT user_id) FROM public.notifications WHERE entity = 'safeguarding_report') <> 2 THEN
    RAISE EXCEPTION 'FAIL — التنبيه لم يصل كلّ مديرٍ مرّةً واحدة';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity = 'safeguarding_report'
              AND (title || ' ' || body ~ 'مقلق|سائل|AP-1|example' OR title NOT LIKE '%ينتظر مسؤولاً%'
                   OR link <> '/admin?tab=contacts' OR entity_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'FAIL — التنبيه يحمل من البلاغ شيئاً أو لا يقول ما ينقص';
  END IF;
  RAISE NOTICE 'PASS — بلا مسؤول تُخبَر الإدارة أنّ بلاغاً ينتظر، بلا مضمونه';

  -- ٦) المدير العادي لا يقرأ البلاغ: لا الجدول ولا الطابور ولا التذكرة
  PERFORM set_config('request.jwt.claims', _admin, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO _n FROM public.safeguarding_reports;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — مديرٌ عادي يقرأ % بلاغاً', _n; END IF;
  IF public.cc_ticket_list('safeguarding') <> '[]'::jsonb OR public.cc_ticket_list('open') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — البلاغ ظهر في طابورٍ يفتحه المدير العادي';
  END IF;
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — الجاهزية تعدّ مسؤولاً غير موجود';
  END IF;
  -- التسمية والسحب بخطوتين: مديرٌ بخطوةٍ واحدة، فعّل العامل الثاني أو لم يفعّله، يُقال له ما ينقصه
  PERFORM set_config('request.jwt.claims', replace(_admin, 'aal2', 'aal1'), true);
  FOR _n IN 0..1 LOOP
    RESET ROLE;
    IF _n = 1 THEN
      INSERT INTO auth.mfa_factors (id, user_id, status)
      VALUES (gen_random_uuid(), 'a5a00000-0000-4000-8000-000000000001', 'verified');
    END IF;
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM public.admin_safeguarding_officer_set('a5a00000-0000-4000-8000-000000000003', _n = 0, 'تسميةٌ بخطوةٍ واحدة');
      RAISE EXCEPTION 'FAIL — مسؤول الحماية يُسمّى أو يُسحب بجلسة aal1';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'mfa_required' THEN RAISE EXCEPTION 'FAIL — رفضٌ بلا دليل: %', SQLERRM; END IF;
    END;
  END LOOP;
  PERFORM set_config('request.jwt.claims', _admin, true);
  RAISE NOTICE 'PASS — تسمية مسؤول الحماية وسحبه بجلسة aal2 وحدها';
  PERFORM public.admin_safeguarding_officer_set('a5a00000-0000-4000-8000-000000000003', true, 'تسمية مسؤول الحماية');
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — المسؤول لم يُعدّ في الجاهزية';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — المدير العادي لا يقرأ البلاغ من الجدول ولا من الطابور';

  -- ٧) بلاغ صاحب جهةٍ يظهر في طابور المسؤول وحده، ويُنبَّه المسؤول وحده
  UPDATE public.notifications SET read_at = now() WHERE entity = 'safeguarding_report';
  PERFORM set_config('request.jwt.claims',
    '{"sub":"a5a00000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
  SET LOCAL ROLE authenticated;
  _id := public.submit_safeguarding_report('بلاغ صاحب جهة عن أمرٍ مقلق في الدار', NULL, NULL, NULL);
  IF (SELECT count(*) FROM public.safeguarding_reports) <> 0 OR public.cc_ticket_list('safeguarding') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — صاحب الجهة يقرأ البلاغات';
  END IF;
  PERFORM set_config('request.jwt.claims', _officer, true);
  SELECT count(*) INTO _n FROM public.safeguarding_reports;
  IF _n <> 3 OR jsonb_array_length(public.cc_ticket_list('safeguarding')) <> 3 THEN
    RAISE EXCEPTION 'FAIL — المسؤول يرى % بلاغاً و% تذكرة', _n, jsonb_array_length(public.cc_ticket_list('safeguarding'));
  END IF;
  IF (public.cc_ticket_get((SELECT ticket_id FROM public.safeguarding_reports WHERE id = _id))->'messages'->0->>'body')
     IS DISTINCT FROM 'بلاغ صاحب جهة عن أمرٍ مقلق في الدار' THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يقرأ نصّ البلاغ';
  END IF;
  -- بجلسةٍ تركت العامل الثاني لا يقرأ شيئاً
  RESET ROLE;
  INSERT INTO auth.mfa_factors (id, user_id, status)
  VALUES (gen_random_uuid(), 'a5a00000-0000-4000-8000-000000000003', 'verified');
  PERFORM set_config('request.jwt.claims', replace(_officer, 'aal2', 'aal1'), true);
  SET LOCAL ROLE authenticated;
  IF (SELECT count(*) FROM public.safeguarding_reports) <> 0 THEN
    RAISE EXCEPTION 'FAIL — المسؤول يقرأ بجلسة aal1';
  END IF;
  RESET ROLE;
  IF (SELECT array_agg(DISTINCT user_id::text) FROM public.notifications
       WHERE entity = 'safeguarding_report' AND read_at IS NULL)
     IS DISTINCT FROM ARRAY['a5a00000-0000-4000-8000-000000000003'] THEN
    RAISE EXCEPTION 'FAIL — التنبيه لم يقتصر على المسؤول';
  END IF;
  RAISE NOTICE 'PASS — المسؤول وحده يُنبَّه ويقرأ، وبجلسة aal2';

  -- ٨) مسؤولٌ نُزع عنه دور الإدارة لا يُعدّ، فيعود التنبيه إلى الإدارة؛ و«تواصل معنا» يُنبِّه كذلك
  DELETE FROM public.user_roles WHERE user_id = 'a5a00000-0000-4000-8000-000000000003';
  UPDATE public.notifications SET read_at = now() WHERE entity = 'safeguarding_report';
  PERFORM public.public_contact_submit('sg-visitor@example.test', 'safeguarding', NULL, NULL,
    'بلاغ حماية من نموذج التواصل', 'ar', repeat('c5', 32));
  PERFORM set_config('request.jwt.claims', _admin, true);
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 0
     OR (SELECT array_agg(user_id::text) FROM public.notifications
          WHERE entity = 'safeguarding_report' AND read_at IS NULL AND title LIKE '%ينتظر مسؤولاً%')
        IS DISTINCT FROM ARRAY['a5a00000-0000-4000-8000-000000000001'] THEN
    RAISE EXCEPTION 'FAIL — من لا يستطيع القراءة عُدّ مسؤولاً، أو ضاع تنبيه نموذج التواصل';
  END IF;
  RAISE NOTICE 'PASS — لا يُعدّ مسؤولاً من لا يستطيع فتح الطابور، ولكلّ بابٍ تنبيهه';
END $$;
ROLLBACK;
