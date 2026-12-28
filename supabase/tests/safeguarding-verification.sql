-- =====================================================================
-- بلاغات حماية الطفل — إثبات (20261207100400 ثم 20261230120000)
--   البلاغ يصل من خادم الصفحة وحده، بحدٍّ لكلّ مُرسِل، ويفتح تذكرةً في طابور مسؤولي الحماية.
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
-- أيقرأ الدور الحالي الجدول نفسه؟ لا أحد من الواجهة، ولو كان مسؤولاً (20261230430000).
CREATE FUNCTION pg_temp.reads_table() RETURNS boolean LANGUAGE plpgsql AS $f$
BEGIN PERFORM 1 FROM public.safeguarding_reports; RETURN true; EXCEPTION WHEN insufficient_privilege THEN RETURN false; END $f$;
GRANT EXECUTE ON FUNCTION pg_temp.reads_table() TO PUBLIC;

DO $$
DECLARE
  _admin TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _user TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _officer TEXT := '{"sub":"a5a00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}';
  _id uuid; _n int; _ok boolean; _who uuid; _body text; _t uuid;
BEGIN
  -- ١) الزائر يرفع بلاغاً بلا حساب، من خادم الصفحة: المفتاح العامّ وحده لا يكتب بلاغاً، فلا يُغرَق الباب من خارجها
  FOREACH _body IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    PERFORM set_config('role', _body, true);
    _ok := false;
    BEGIN PERFORM public.submit_safeguarding_report('بلاغ زائر عن أمرٍ مقلق يخصّ طفلاً', NULL, NULL, NULL, NULL, NULL);
    EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % يكتب بلاغاً بلا خادم الصفحة وحدّه', _body; END IF;
    RESET ROLE;
  END LOOP;
  SET LOCAL ROLE service_role;
  _id := public.submit_safeguarding_report('بلاغ زائر عن أمرٍ مقلق يخصّ طفلاً', NULL, NULL, NULL, NULL, repeat('a1', 32));
  RESET ROLE;
  SET LOCAL ROLE anon;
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
  BEGIN PERFORM public.submit_safeguarding_report('قصير', NULL, NULL, NULL, auth.uid(), NULL);
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قُبل بلاغٌ بلا وصف'; END IF;
  RAISE NOTICE 'PASS — البلاغ بلا وصفٍ كافٍ مرفوض';

  -- ٣) المستخدم المسجّل يُربط بلاغه بحسابه ولا يقرأ شيئاً
  PERFORM set_config('request.jwt.claims', _user, true);
  _id := public.submit_safeguarding_report('بلاغ مستخدم مسجّل عن أمرٍ مقلق', 'AP-1', 'سائل', 'x@example.test', auth.uid(), NULL);
  SET LOCAL ROLE authenticated;
  IF pg_temp.reads_table() THEN RAISE EXCEPTION 'FAIL — مستخدمٌ عادي يقرأ البلاغات'; END IF;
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
  IF pg_temp.reads_table() THEN RAISE EXCEPTION 'FAIL — مديرٌ عادي يقرأ البلاغات'; END IF;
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
  -- لا مسؤول فعّالاً: التسمية الأولى تقع في الحال، فالطابور لا ينتظر مديراً ثانياً وفيه بلاغ.
  IF public.admin_safeguarding_officer_set('a5a00000-0000-4000-8000-000000000003', true, 'تسمية مسؤول الحماية') <> 'done' THEN
    RAISE EXCEPTION 'FAIL — التسمية الأولى لم تقع';
  END IF;
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — المسؤول لم يُعدّ في الجاهزية';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — المدير العادي لا يقرأ البلاغ من الجدول ولا من الطابور';

  -- ٧) بلاغ صاحب جهةٍ يظهر في طابور المسؤول وحده، ويُنبَّه المسؤول وحده
  UPDATE public.notifications SET read_at = now() WHERE entity = 'safeguarding_report';
  PERFORM set_config('request.jwt.claims',
    '{"sub":"a5a00000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
  _id := public.submit_safeguarding_report('بلاغ صاحب جهة عن أمرٍ مقلق في الدار', NULL, NULL, NULL, auth.uid(), NULL);
  SET LOCAL ROLE authenticated;
  IF pg_temp.reads_table() OR public.cc_ticket_list('safeguarding') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — صاحب الجهة يقرأ البلاغات';
  END IF;
  RESET ROLE;
  SELECT ticket_id INTO _t FROM public.safeguarding_reports WHERE id = _id;
  PERFORM set_config('request.jwt.claims', _officer, true);
  SET LOCAL ROLE authenticated;
  -- الجدول نفسه لا يُقرأ من الواجهة حتى للمسؤول (20261230430000): البلاغ من طابوره.
  IF pg_temp.reads_table() OR jsonb_array_length(public.cc_ticket_list('safeguarding')) <> 3 THEN
    RAISE EXCEPTION 'FAIL — المسؤول يرى % تذكرة، أو يقرأ الجدول', jsonb_array_length(public.cc_ticket_list('safeguarding'));
  END IF;
  IF (public.cc_ticket_get(_t)->'messages'->0->>'body')
     IS DISTINCT FROM 'بلاغ صاحب جهة عن أمرٍ مقلق في الدار' THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يقرأ نصّ البلاغ';
  END IF;
  -- والمرجع الذي يحمله المُبلِّغ (من معرّف بلاغه) هو ما يراه المسؤول في القائمة وفي التذكرة
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.cc_ticket_list('safeguarding')) e
                  WHERE e->>'ref' = 'H-' || upper(left(_id::text, 8)))
     OR public.cc_ticket_get(_t)->>'ref'
        IS DISTINCT FROM 'H-' || upper(left(_id::text, 8)) THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يجد البلاغ بمرجعه';
  END IF;
  -- بجلسةٍ تركت العامل الثاني لا يقرأ شيئاً
  RESET ROLE;
  INSERT INTO auth.mfa_factors (id, user_id, status)
  VALUES (gen_random_uuid(), 'a5a00000-0000-4000-8000-000000000003', 'verified');
  PERFORM set_config('request.jwt.claims', replace(_officer, 'aal2', 'aal1'), true);
  SET LOCAL ROLE authenticated;
  IF pg_temp.reads_table() OR public.cc_ticket_list('safeguarding') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — المسؤول يقرأ بجلسة aal1';
  END IF;
  RESET ROLE;
  IF (SELECT array_agg(DISTINCT user_id::text) FROM public.notifications
       WHERE entity = 'safeguarding_report' AND read_at IS NULL)
     IS DISTINCT FROM ARRAY['a5a00000-0000-4000-8000-000000000003'] THEN
    RAISE EXCEPTION 'FAIL — التنبيه لم يقتصر على المسؤول';
  END IF;
  -- وتنبيهه يفتح طابور الحماية نفسه، لا طابوراً آخر يجده فارغاً
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity = 'safeguarding_report' AND read_at IS NULL
              AND link <> '/admin?tab=contacts&view=safeguarding') THEN
    RAISE EXCEPTION 'FAIL — تنبيه المسؤول لا يفتح طابوره';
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

-- ٩) الإغراق: الحدّ لكلّ مُرسِلٍ وحده، ولا يُغلق البابُ على غيره
DO $$
DECLARE _n INT := 0; _err TEXT; _t UUID;
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.safeguarding_reports (reporter_id, ticket_id)
    SELECT NULL, public.safeguarding_ticket_open('سطرٌ من موجة بلاغات ' || g, 'موجة') FROM generate_series(1, 200) g;
  -- جهازٌ واحد يُردّ بعد عشرة، وجهازٌ آخر في الساعة نفسها يُقبل ويُكتب في بلاغه أنّه وصل ضمن موجة
  _err := 'none';
  BEGIN
    FOR _i IN 1..11 LOOP
      PERFORM public.submit_safeguarding_report('بلاغٌ مكرّر من جهازٍ واحد عن أمر', NULL, NULL, NULL, NULL, repeat('d4', 32));
      _n := _i;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'rate_limited' OR _n <> 10 THEN RAISE EXCEPTION 'FAIL — حدّ الجهاز: % بعد %', _err, _n; END IF;
  _t := public.submit_safeguarding_report('بلاغٌ صادق وصل وسط الموجة', NULL, NULL, NULL, NULL, repeat('e5', 32));
  SELECT ticket_id INTO _t FROM public.safeguarding_reports WHERE id = _t;
  IF (SELECT m.body FROM public.cc_messages m JOIN public.cc_tickets t ON t.conversation_id = m.conversation_id WHERE t.id = _t)
     NOT LIKE '%ضمن موجةٍ من البلاغات%بلاغٌ صادق وصل وسط الموجة%' THEN
    RAISE EXCEPTION 'FAIL — البلاغ وسط الموجة رُدّ أو لم يُعلَّم';
  END IF;
  -- وصاحب الحساب حدّه بحسابه ولو تبدّل جهازه
  _err := 'none'; _n := 0;
  BEGIN
    FOR _i IN 1..25 LOOP
      PERFORM public.submit_safeguarding_report('بلاغٌ من الحساب نفسه عن أمرٍ', NULL, NULL, NULL,
        'a5a00000-0000-4000-8000-000000000004', repeat(lpad(to_hex(_i), 2, '0'), 32));
      _n := _i;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  -- له بلاغٌ سابق في هذه الساعة، فالتاسع عشر بعده آخر ما يُقبل
  IF _err <> 'rate_limited' OR _n <> 19 THEN RAISE EXCEPTION 'FAIL — حدّ الحساب: % بعد %', _err, _n; END IF;
  RAISE NOTICE 'PASS — من يُغرق الباب يُردّ وحده، والبلاغ الصادق وسط الموجة يصل';
END $$;

-- ١٠) بلاغٌ فات وقت ردّه يعود التنبيه به، ولا يُذكَّر بما فُتح كلّ ساعة، ولا بما صُعّد
DO $$
DECLARE _o UUID := 'a5a00000-0000-4000-8000-000000000003'; _t UUID; _n INT;
        _count TEXT := $q$SELECT count(*) FROM public.notifications WHERE entity = 'safeguarding_overdue'$q$;
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (_o, 'admin');
  UPDATE public.cc_tickets SET status = 'resolved', resolved_at = now() WHERE category = 'safeguarding';
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ ولا بلاغ ينتظر'; END IF;
  _t := public.safeguarding_ticket_open('بلاغٌ لم يفتحه أحد عن أمرٍ مقلق', 'بلاغ');
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ قبل أن يفوت الوقت'; END IF;
  UPDATE public.cc_tickets SET first_response_due = now() - interval '1 minute' WHERE id = _t;
  PERFORM public.safeguarding_overdue_tick(); PERFORM public.safeguarding_overdue_tick();
  IF (SELECT string_agg(user_id::text || link, ',') FROM public.notifications WHERE entity = 'safeguarding_overdue'
        AND title || body !~ 'مقلق' AND entity_id IS NULL)
     IS DISTINCT FROM _o::text || '/admin?tab=contacts&view=safeguarding' THEN
    RAISE EXCEPTION 'FAIL — التذكير لم يصل المسؤول وحده مرّةً، أو يحمل من البلاغ شيئاً';
  END IF;
  -- لم يفتحه أحد: يعود بعد ستّ ساعات ولو قُرئ التنبيه. وبعد أن يُفتح: مرّةً في اليوم
  UPDATE public.notifications SET created_at = now() - interval '7 hours', read_at = now() WHERE entity = 'safeguarding_overdue';
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — بلاغٌ لم يُفتح ولم يعد تذكيره: %', _n; END IF;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket) VALUES (_o, 'view', _t);
  UPDATE public.notifications SET created_at = now() - interval '7 hours' WHERE entity = 'safeguarding_overdue';
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — ما فُتح يُذكَّر به كلّ ستّ ساعات'; END IF;
  UPDATE public.notifications SET created_at = now() - interval '25 hours' WHERE entity = 'safeguarding_overdue';
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 3 THEN RAISE EXCEPTION 'FAIL — ما فُتح ولم يُجَب نُسي'; END IF;
  UPDATE public.notifications SET created_at = now() - interval '25 hours' WHERE entity = 'safeguarding_overdue';
  UPDATE public.cc_tickets SET escalated_at = now() WHERE id = _t;
  PERFORM public.safeguarding_overdue_tick();
  EXECUTE _count INTO _n; IF _n <> 3 THEN RAISE EXCEPTION 'FAIL — ما صُعّد يُذكَّر به'; END IF;
  RAISE NOTICE 'PASS — البلاغ الذي فات وقته يعود تنبيهه حتى يُعمل به';
END $$;

-- ١١) من يقرأ البلاغات يغيّره اثنان، ولا يُسحب آخر مسؤول، ولا يقع ذلك في صمت
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a5a00000-0000-4000-8000-000000000005', 'sg-admin-b@example.test', '{}'::jsonb),
  ('a5a00000-0000-4000-8000-000000000006', 'sg-friend@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES
  ('a5a00000-0000-4000-8000-000000000005', 'admin'), ('a5a00000-0000-4000-8000-000000000006', 'admin');
CREATE FUNCTION pg_temp.try(_n INT, _call TEXT, _aal TEXT DEFAULT 'aal2') RETURNS text LANGUAGE plpgsql AS $f$
DECLARE _out TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"a5a00000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN EXECUTE 'SELECT public.' || _call INTO _out; EXCEPTION WHEN OTHERS THEN _out := 'refused: ' || SQLERRM; END;
  PERFORM set_config('role', 'postgres', true);
  RETURN _out;
END $f$;
DO $$
DECLARE _r RECORD; _got TEXT; _q TEXT; _o TEXT := 'a5a00000-0000-4000-8000-000000000003'; _f TEXT := 'a5a00000-0000-4000-8000-000000000006';
        _set TEXT := 'admin_safeguarding_officer_set(%L, %s, ''سببٌ مكتوبٌ للتغيير'')';
        _dec TEXT := 'admin_safeguarding_officer_decide(%L, %s, ''راجعته ووافقت'')';
BEGIN
  UPDATE public.notifications SET read_at = now();
  -- مديرٌ واحد: لا يسحب آخر مسؤول، ولا يسمّي زميله وحده
  FOR _r IN SELECT * FROM (VALUES
      (1, 1, format(_set, _o, 'false'), 'refused: last_officer'),
      (2, 1, format(_set, _o, 'true'), 'refused: already_officer'),
      (3, 1, format(_set, _f, 'false'), 'refused: not_officer'),
      (4, 1, format(_set, _f, 'true'), 'asked'),
      (5, 5, format(_set, _f, 'true'), 'refused: already_asked')) v(i, who, call, want) ORDER BY i LOOP
    _got := pg_temp.try(_r.who, _r.call);
    IF _got IS DISTINCT FROM _r.want THEN RAISE EXCEPTION 'FAIL — الخطوة %: أُريد % وجاء %', _r.i, _r.want, _got; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.safeguarding_officers_active() x WHERE x = _f::uuid) THEN
    RAISE EXCEPTION 'FAIL — مديرٌ واحد سمّى زميله مسؤولاً';
  END IF;
  -- كلّ مديرٍ يعرف أنّ تغييراً طُلب إلا من طلبه، وفيهم المسؤول والمعنيّ
  IF (SELECT array_agg(right(user_id::text, 1) ORDER BY user_id) FROM public.notifications
       WHERE entity = 'safeguarding_officer' AND read_at IS NULL) IS DISTINCT FROM ARRAY['3', '5', '6'] THEN
    RAISE EXCEPTION 'FAIL — التغيير طُلب في صمت';
  END IF;
  SELECT id INTO _q FROM public.cc_safeguarding_officer_requests WHERE decision IS NULL;
  IF pg_temp.try(5, 'admin_safeguarding_candidates()') NOT LIKE '%' || _q || '%' THEN
    RAISE EXCEPTION 'FAIL — الطلب لا يظهر لمن يعتمده';
  END IF;
  FOR _r IN SELECT * FROM (VALUES
      (1, 1, format(_dec, _q, 'true'), 'refused: same_person'),
      (2, 6, format(_dec, _q, 'true'), 'refused: not_self'),
      (3, 6, format(_dec, _q, 'false'), 'refused: not_self'),
      (4, 2, format(_dec, _q, 'true'), 'refused: forbidden'),
      (5, 5, 'admin_safeguarding_officer_decide(''' || _q || ''', true, ''لا'')', 'refused: bad_reason'),
      (6, 5, format(_dec, _q, 'true'), 'approved'),
      (7, 5, format(_dec, _q, 'true'), 'refused: not_found')) v(i, who, call, want) ORDER BY i LOOP
    _got := pg_temp.try(_r.who, _r.call);
    IF _got IS DISTINCT FROM _r.want THEN RAISE EXCEPTION 'FAIL — القرار %: أُريد % وجاء %', _r.i, _r.want, _got; END IF;
  END LOOP;
  IF pg_temp.try(5, format(_dec, gen_random_uuid(), 'true'), 'aal1') <> 'refused: mfa_required' THEN
    RAISE EXCEPTION 'FAIL — قرارٌ بجلسةٍ ضعيفة';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.safeguarding_officers_active() x WHERE x = _f::uuid) THEN
    RAISE EXCEPTION 'FAIL — الاعتماد لم يسمّه';
  END IF;
  -- سحب الأوّل يعتمده غيرُ الطالب، ويُخبَر المسحوب؛ ومن سحب طلبه لا يتغيّر بعده شيء
  UPDATE public.notifications SET read_at = now();
  IF pg_temp.try(1, format(_set, _o, 'false')) <> 'asked' THEN RAISE EXCEPTION 'FAIL — طلب السحب'; END IF;
  SELECT id INTO _q FROM public.cc_safeguarding_officer_requests WHERE decision IS NULL;
  _got := pg_temp.try(1, format(_dec, _q, 'false'));
  IF _got <> 'withdrawn' OR NOT EXISTS (SELECT 1 FROM public.safeguarding_officers_active() x WHERE x = _o::uuid) THEN
    RAISE EXCEPTION 'FAIL — سحب الطلب غيّر المسؤول';
  END IF;
  IF pg_temp.try(1, format(_set, _o, 'false')) <> 'asked' THEN RAISE EXCEPTION 'FAIL — طلب السحب ثانيةً'; END IF;
  SELECT id INTO _q FROM public.cc_safeguarding_officer_requests WHERE decision IS NULL;
  UPDATE public.notifications SET read_at = now();
  _got := pg_temp.try(5, format(_dec, _q, 'true'));
  IF _got <> 'approved' OR EXISTS (SELECT 1 FROM public.safeguarding_officers_active() x WHERE x = _o::uuid)
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = _o::uuid AND entity = 'safeguarding_officer' AND read_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL — السحب المعتمد لم يقع أو لم يُخبَر به صاحبه';
  END IF;
  -- الجدول نفسه لا يقبل اعتماداً من الطالب، ولا يقرؤه عميل
  BEGIN UPDATE public.cc_safeguarding_officer_requests SET decided_by = requested_by WHERE decision = 'approved';
    RAISE EXCEPTION 'FAIL — الجدول قبل اعتماد الطالب لنفسه'; EXCEPTION WHEN check_violation THEN NULL; END;
  IF has_table_privilege('authenticated', 'public.cc_safeguarding_officer_requests', 'SELECT') THEN RAISE EXCEPTION 'FAIL — الطلبات تُقرأ من الجدول'; END IF;
  IF (SELECT string_agg(action, ',' ORDER BY id) FROM public.cc_safeguarding_audit WHERE subject IS NOT NULL AND ticket IS NULL)
     <> 'grant,grant_ask,grant,revoke_ask,ask_withdrawn,revoke_ask,revoke' THEN
    RAISE EXCEPTION 'FAIL — سجلّ الحماية لا يروي ما جرى';
  END IF;
  RAISE NOTICE 'PASS — تغيير مسؤول الحماية بمديرين، والمعنيّ يعرف، ولا يُسحب آخر مسؤول';
END $$;
ROLLBACK;
