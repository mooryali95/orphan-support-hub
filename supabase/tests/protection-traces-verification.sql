-- =====================================================================
-- البلاغ لا يُعرف ممّا حوله، ولا يمحوه غير مسؤوله — إثبات (20261230120000)
-- =====================================================================
-- ١) المدير العادي وفريق الدولة يقرؤون الحروف نفسها قبل أن يصل بلاغ وبعده: من صفحة الحماية بلا اسم
--    وببريد، ومن عضوٍ في حسابه، ومن «تواصل معنا»؛ وبعد أن يفتحه المسؤول ويصعّده ويردّ عليه ويغلقه.
-- ٢) جهةٌ لا تُعرف إلا ببلاغها «غير موجودة» في كلّ دالّةٍ تأخذ معرّفها.
-- ٣) المحو يبقي البلاغ، وجوابه جوابُ من لا بلاغ له، ويُخبَر المسؤولون؛ والمحو قرارهم وحدهم.
-- ٤) لا كنس يمسّ بلاغاً ولا عنوان صاحبه.
-- ٥) صفٌّ قديم بلا نصّ يُنقل ولا يوقف الهجرة.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/reads.sql

CREATE FUNCTION pg_temp.u(_n INT) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c3a00000-0000-4000-8000-00000000000' || _n)::uuid $$;
CREATE FUNCTION pg_temp.act(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN _n = 0 THEN '{"role":"anon"}'
    ELSE format('{"sub":"%s","role":"authenticated","aal":"%s"}', pg_temp.u(_n), _aal) END, true)
$$;
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
SELECT pg_temp.u(n), 'pt-' || n || '@example.test', now(), '{}'::jsonb FROM generate_series(1, 8) n;
INSERT INTO auth.mfa_factors (user_id, status) VALUES (pg_temp.u(1), 'verified'), (pg_temp.u(2), 'verified');
-- ١ مديرٌ عادي، ٢ مسؤول الحماية، ٣ عضوٌ يبلّغ، ٤ عضوٌ مثله لا يبلّغ، ٥ مشرف الدولة، ٧ مطّلعها.
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.u(1), 'admin'), (pg_temp.u(2), 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES (pg_temp.u(5), 'SD', 'supervisor'), (pg_temp.u(7), 'SD', 'viewer');
INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.u(2), pg_temp.u(1));
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
ALTER TABLE public.support_pledges DISABLE TRIGGER trg_guard_pledge_currency;
INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, status)
SELECT pg_temp.u(n), 'qualification', 'country', 'SD', 30, 'EUR', 'fulfilled' FROM generate_series(3, 4) n;
ALTER TABLE public.support_pledges ENABLE TRIGGER trg_guard_pledge_currency;
-- وما في المركز كلّ يوم: سؤالٌ عاديّ من زائر، ليكون العدد غير الصفر.
SELECT public.public_contact_submit('pt-plain@example.test', 'payment', 'SD', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('a1', 32)) \g /dev/null

CREATE FUNCTION pg_temp.contact_of(_n INT) RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT id FROM public.cc_contacts WHERE user_id = pg_temp.u(_n) $$;
CREATE FUNCTION pg_temp.report_of(_contact UUID) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT t.id FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
   WHERE v.contact_id = _contact AND v.restricted ORDER BY t.created_at LIMIT 1 $$;
-- المسؤول يفتح البلاغ ويصعّده ويردّ عليه ويغلقه، والبريد يخرج بعضه ويفشل بعضه.
CREATE FUNCTION pg_temp.handle(_ticket UUID, _reply BOOLEAN DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _n UUID;
BEGIN
  PERFORM pg_temp.act(2);
  PERFORM public.cc_ticket_get(_ticket);
  PERFORM public.cc_ticket_note(_ticket, 'ملاحظة المسؤول الداخلية');
  PERFORM public.cc_safeguarding_escalate(_ticket, 'child_services', NULL, 'أُبلغت الجهة المختصّة اليوم');
  IF _reply AND public.cc_ticket_reply(_ticket, NULL, 'وصلنا بلاغك ونتابعه.')->>'state' IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'FAIL — ردّ المسؤول لم يدخل الطابور';
  END IF;
  PERFORM public.cc_ticket_close(_ticket, 'escalated_external');
END $$;
-- كلّ الأبواب معاً. تُعيد معرّفات ما كُتب، ليُسأل عنها قبل أن تُكتب وبعدها.
CREATE FUNCTION pg_temp.reports() RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE _ids TEXT[]; _r RECORD; _n INT := 0;
BEGIN
  PERFORM pg_temp.act(0);
  PERFORM public.submit_safeguarding_report('بلاغٌ بلا اسم عن أمرٍ مقلق', NULL, NULL, NULL, auth.uid(), NULL);
  PERFORM public.submit_safeguarding_report('بلاغٌ ببريد صاحبه عن أمرٍ مقلق', 'PT-1', 'مبلِّغة', 'pt-whistle@example.test', auth.uid(), NULL);
  PERFORM public.public_contact_submit('pt-form@example.test', 'safeguarding', 'SD', 'أمرٌ مقلق',
    'بلاغٌ من نموذج التواصل', 'en', repeat('b2', 32));
  PERFORM pg_temp.act(3, 'aal1');
  PERFORM public.submit_safeguarding_report('بلاغُ عضوٍ عن أمرٍ مقلق يخصّ طفلاً', NULL, NULL, NULL, auth.uid(), NULL);
  FOR _r IN SELECT t.id, public.cc_contact_email(v.contact_id) AS email FROM public.cc_tickets t
              JOIN public.cc_conversations v ON v.id = t.conversation_id WHERE v.restricted ORDER BY t.id LOOP
    PERFORM pg_temp.handle(_r.id, _r.email IS NOT NULL);
  END LOOP;
  FOR _r IN SELECT id FROM public.notifications WHERE entity LIKE 'safeguarding%' OR entity = 'cc_ticket' ORDER BY id LOOP
    _n := _n + 1;
    UPDATE public.notifications SET email_state = (ARRAY['pending', 'sent', 'failed'])[_n % 3 + 1]::public.email_state,
           email_sent_at = now(), email_error = 'provider', email_attempts = 5 WHERE id = _r.id;
  END LOOP;
  IF _n < 4 THEN RAISE EXCEPTION 'FAIL — لم تُكتب إشعارات الحماية (%)', _n; END IF;
  SELECT array_agg(x) INTO _ids FROM (
    SELECT contact_id::text AS x FROM public.cc_conversations WHERE restricted
    UNION SELECT min(id::text) FROM public.cc_tickets WHERE category = 'safeguarding'
    UNION SELECT min(id::text) FROM public.cc_conversations WHERE restricted
    UNION SELECT min(id::text) FROM public.safeguarding_reports
    UNION SELECT min(id::text) FROM public.notifications WHERE entity LIKE 'safeguarding%' OR entity = 'cc_ticket') q;
  RETURN _ids;
END $$;

INSERT INTO reads_with VALUES ('text', 'NULL'), ('text', 'SD'), ('text', 'open'), ('text', 'unassigned'), ('text', 'closed'),
  ('text', 'safeguarding'), ('text', 'breached'), ('text,text', 'NULL, ''SD'''), ('text,text', '''pt-whistle@example.test'', NULL'),
  ('text,text', '''pt-3@example.test'', ''SD'''), ('text,text', '''pt-form@example.test'', NULL'), ('text,text', '''pt-plain@example.test'', NULL');
INSERT INTO reads_with SELECT 'uuid', pg_temp.contact_of(n)::text FROM generate_series(1, 4) n;
CREATE FUNCTION pg_temp.ask_about(_ids TEXT[]) RETURNS void LANGUAGE sql AS $$
  INSERT INTO reads_with SELECT 'uuid', x FROM unnest(_ids) x EXCEPT SELECT kind, arg FROM reads_with;
  INSERT INTO reads_with SELECT 'uuid,text', format('%L::uuid, %L', x, 'سببٌ مكتوبٌ للاختبار') FROM unnest(_ids) x
$$;

-- ١) قبل البلاغ وبعده
DO $$
DECLARE _who RECORD; _one jsonb; _two jsonb; _then jsonb; _after jsonb := '{}'; _diff TEXT; _ids TEXT[]; _keys INT; _n INT;
        _day DATE := public.cc_local_day(now());
BEGIN
  BEGIN
    _ids := pg_temp.reports();
    PERFORM pg_temp.ask_about(_ids);
    PERFORM public.cc_metrics_rollup(_day);
    FOR _who IN SELECT * FROM (VALUES (1, 'aal2'), (2, 'aal2'), (5, 'aal2'), (7, 'aal1')) v(n, aal) LOOP
      _after := _after || jsonb_build_object(_who.n::text, pg_temp.reads(pg_temp.u(_who.n), _who.aal));
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = 'undo';
  EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
  END;
  PERFORM pg_temp.ask_about(_ids);
  PERFORM public.cc_metrics_rollup(_day);
  FOR _who IN SELECT * FROM (VALUES (1, 'aal2', 'المدير العادي'), (5, 'aal2', 'مشرف الدولة'), (7, 'aal1', 'المطّلع'),
                                    (2, 'aal2', 'مسؤول الحماية')) v(n, aal, label) LOOP
    _one := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    _two := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    _then := _after->(_who.n::text);
    _diff := pg_temp.reads_differ(_one, _two, _then);
    SELECT count(*) INTO _keys FROM jsonb_object_keys(_one) k WHERE _one->k = _two->k;
    IF _who.n = 2 THEN
      -- والميزان يعمل: المسؤول يرى البلاغ وجهته وبريده.
      IF _diff NOT LIKE '%cc_ticket_list%' OR _diff NOT LIKE '%admin_notifications_queue() <-%'
         OR _diff NOT LIKE '%cc_contact_search(text,text,text,integer) <-%' OR _diff NOT LIKE '%cc_contact_timeline%' THEN
        RAISE EXCEPTION E'FAIL — المسؤول لا يرى ما ينبغي له:\n%', _diff;
      END IF;
      CONTINUE;
    END IF;
    IF _diff IS NOT NULL THEN RAISE EXCEPTION E'FAIL — % يعرف أنّ بلاغاً وصل من:\n%', _who.label, _diff; END IF;
    -- المقارنة لا تُثبت شيئاً إن كانت فارغة: الطابور والجهات والأعداد حاضرةٌ فيها وثابتة.
    SELECT count(*) INTO _n FROM unnest(CASE WHEN _who.n = 1 THEN ARRAY['admin_notifications_queue() <- ', 'system_health() <- ',
        'cc_analytics(text,integer) <- NULL', 'cc_contact_search(text,text,text,integer) <- ', 'cc_contact_search(text,text,text,integer) <- ''pt-plain@example.test'', NULL', 'cc_ticket_list(text,integer) <- ''open''',
        'cc_contact_timeline(uuid,integer) <- ' || quote_literal(pg_temp.contact_of(3)) || '::uuid', 'admin_overview() <- ']
      ELSE ARRAY['cc_analytics(text,integer) <- ''SD''', 'cc_contact_search(text,text,text,integer) <- ',
        'cc_contact_timeline(uuid,integer) <- ' || quote_literal(pg_temp.contact_of(3)) || '::uuid'] END) k
     WHERE _one->k = _two->k AND _one->>k !~ '^(refused|\[\]$)';
    IF _keys < 500 OR _n <> (CASE WHEN _who.n = 1 THEN 8 ELSE 3 END) THEN
      RAISE EXCEPTION 'FAIL — المقارنة لم تقرأ شاشات % (% قراءة، % لازمة)', _who.label, _keys, _n;
    END IF;
    RAISE NOTICE 'PASS — % يقرأ الحروف نفسها قبل البلاغ وبعده (% قراءة)', _who.label, _keys;
  END LOOP;
  DELETE FROM reads_with WHERE arg = ANY (_ids) OR kind = 'uuid,text';
END $$;

-- وحين لا مسؤول: يُخبَر المدير أنّ بلاغاً ينتظر في إشعاراته وحدها، ولا يقول ذلك رقمٌ سواها.
DO $$
DECLARE _one jsonb; _two jsonb; _then jsonb; _diff TEXT;
BEGIN
  UPDATE public.cc_safeguarding_officers SET revoked_at = now();
  _one := pg_temp.reads(pg_temp.u(1), 'aal2'); _two := pg_temp.reads(pg_temp.u(1), 'aal2');
  BEGIN
    PERFORM pg_temp.act(0);
    PERFORM public.submit_safeguarding_report('بلاغٌ ولا مسؤول مفعّلاً بعد', NULL, NULL, NULL, auth.uid(), NULL);
    _then := pg_temp.reads(pg_temp.u(1), 'aal2');
    RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = 'undo';
  EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
  END;
  IF _then->>'table notifications' NOT LIKE '%بلاغ حماية ينتظر مسؤولاً%' THEN RAISE EXCEPTION 'FAIL — لم يُخبَر المدير أنّ بلاغاً ينتظر'; END IF;
  _diff := pg_temp.reads_differ(_one, _two, _then - 'table notifications' || jsonb_build_object('table notifications', _one->'table notifications'));
  IF _diff IS NOT NULL THEN RAISE EXCEPTION E'FAIL — بلا مسؤول، رقمٌ آخر يقول إنّ بلاغاً وصل:\n%', _diff; END IF;
  UPDATE public.cc_safeguarding_officers SET revoked_at = NULL;
  RAISE NOTICE 'PASS — بلا مسؤول: خبرٌ واحد في إشعارات المدير، ولا أثر سواه';
END $$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO PUBLIC;
-- ٢) جهةٌ لا تُعرف إلا ببلاغها: كلّ دالّةٍ تأخذ معرّفها تجيب جوابها لمعرّفٍ لا وجود له، والمسؤول يراها.
DO $$
DECLARE _c UUID; _call TEXT; _here TEXT; _none TEXT; _plain UUID; _card jsonb;
BEGIN
  PERFORM pg_temp.act(0);
  PERFORM public.submit_safeguarding_report('بلاغٌ ببريد صاحبه عن أمرٍ مقلق', NULL, NULL, 'pt-hidden@example.test', auth.uid(), NULL);
  SELECT contact_id INTO _c FROM public.lead_addresses WHERE email = 'pt-hidden@example.test';
  SELECT contact_id INTO _plain FROM public.lead_addresses WHERE email = 'pt-plain@example.test';
  UPDATE public.cc_contacts SET created_at = now() - interval '9 days' WHERE id = _c;
  FOREACH _call IN ARRAY ARRAY['cc_contact_get(%1$L)', 'cc_contact_timeline(%1$L)', 'cc_contact_tickets(%1$L)',
      'cc_contact_consent(%1$L)', 'cc_contact_sample_state(%1$L)', 'cc_contact_reveal(%1$L, ''سببٌ مكتوبٌ للاختبار'')',
      'cc_note_add(%1$L, ''ملاحظة'')', 'cc_reply_send(%1$L, ''reply_received'')', 'cc_contact_mark_sample(%1$L, true, ''سبب الوسم'')',
      'cc_consent_set(%1$L, ''impact'', ''withdraw'', NULL, ''طلبها هاتفياً'')', 'cc_dsr_export(%1$L, ''سببٌ مكتوبٌ للاختبار'')',
      'cc_dsr_erase(%1$L, ''سببٌ مكتوبٌ للاختبار'', true)', 'cc_dsr_list(%1$L)',
      'cc_merge_propose(%1$L, %2$L, ''سبب الدمج'')', 'cc_merge_propose(%2$L, %1$L, ''سبب الدمج'')'] LOOP
    PERFORM pg_temp.act(1); PERFORM set_config('role', 'authenticated', true);
    _here := pg_temp.reads_one('public.' || format(_call, _c, _plain), true);
    _none := pg_temp.reads_one('public.' || format(_call, gen_random_uuid(), _plain), true);
    IF _here IS DISTINCT FROM _none THEN
      RAISE EXCEPTION 'FAIL — % تقول إنّ للجهة وجوداً: % بدل %', _call, left(_here, 200), left(_none, 200);
    END IF;
    PERFORM pg_temp.act(2);
    IF _call NOT LIKE 'cc_dsr_list%' AND pg_temp.reads_one('public.' || format(_call, _c, _plain), true) = _none THEN
      RAISE EXCEPTION 'FAIL — المسؤول لا يفتح جهة البلاغ من %', _call;
    END IF;
    PERFORM set_config('role', 'postgres', true);
  END LOOP;
  IF public.cc_contact_protected(_plain) OR public.cc_contact_protected(pg_temp.contact_of(3)) THEN
    RAISE EXCEPTION 'FAIL — أُخفيت جهةٌ تُعرف بغير بلاغ';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cc_segment_facts WHERE contact_id = _c) THEN RAISE EXCEPTION 'FAIL — جهة البلاغ في الشرائح'; END IF;
  -- وحين يكتب صاحبها سؤالاً عاديّاً تظهر كجهةٍ جديدة يومها: لا تاريخ أقدم من رسالته، ولا تذكرة سواها.
  PERFORM pg_temp.act(0);
  PERFORM public.public_contact_submit('pt-hidden@example.test', 'payment', NULL, 'سؤال', 'سؤالٌ عن وصول الدفعة', 'en', repeat('c3', 32));
  PERFORM pg_temp.act(1); PERFORM set_config('role', 'authenticated', true);
  _card := public.cc_contact_get(_c);
  IF (_card->>'created_at')::timestamptz IS DISTINCT FROM now() OR _card->>'locale' <> 'en'
     OR jsonb_array_length(public.cc_contact_tickets(_c)) <> 1 OR public.cc_contact_timeline(_c)::text ~ 'safeguarding|حماية' THEN
    RAISE EXCEPTION 'FAIL — بطاقة من كتب بعد بلاغه تدلّ عليه: %', _card;
  END IF;
  PERFORM set_config('role', 'postgres', true);
  RAISE NOTICE 'PASS — جهة البلاغ غير موجودة لغير المسؤول، ولا يكشفها سؤالٌ لاحق';
END $$;

-- ٣) المحو: توأمان، أحدهما بلّغ. الجواب واحد، والبلاغ باقٍ، والقرار للمسؤول.
CREATE FUNCTION pg_temp.erase(_contact UUID) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act(1);
  RETURN public.cc_dsr_erase(_contact, 'طلب صاحب البيانات محوها', true) - 'request';
END $$;
CREATE FUNCTION pg_temp.text_of(_ticket UUID) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT string_agg(m.body, ' / ' ORDER BY m.direction, m.body) FROM public.cc_messages m
    JOIN public.cc_tickets t ON t.conversation_id = m.conversation_id WHERE t.id = _ticket $$;
DO $$
DECLARE _a UUID; _b UUID; _m UUID; _g UUID; _rm UUID; _rg UUID; _w UUID; _rw UUID; _x jsonb; _y jsonb; _was TEXT; _err TEXT; _n INT; _l jsonb; _x1 jsonb; _was2 TIMESTAMPTZ;
BEGIN
  -- زائران لكلٍّ سؤالٌ عاديّ، والأوّل بلّغ من النموذج نفسه؛ وعضوان، والثالث بلّغ من صفحة الحماية.
  PERFORM pg_temp.act(0);
  FOR _n IN 1..2 LOOP
    PERFORM public.public_contact_submit('pt-twin' || _n || '@example.test', 'payment', 'SD', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('d' || _n, 32));
  END LOOP;
  PERFORM public.public_contact_submit('pt-twin1@example.test', 'safeguarding', 'SD', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'ar', repeat('d1', 32));
  SELECT contact_id INTO _a FROM public.lead_addresses WHERE email = 'pt-twin1@example.test';
  SELECT contact_id INTO _b FROM public.lead_addresses WHERE email = 'pt-twin2@example.test';
  PERFORM pg_temp.act(3, 'aal1');
  PERFORM public.submit_safeguarding_report('بلاغُ عضوٍ عن أمرٍ مقلق يخصّ طفلاً', NULL, NULL, NULL, auth.uid(), NULL);
  _m := pg_temp.contact_of(3); _g := pg_temp.contact_of(4);
  _rg := pg_temp.report_of(_a); _rm := pg_temp.report_of(_m);
  -- وثالثٌ له سؤالٌ عاديّ، وبلاغه كُتب من حساب غيره وفيه بريده: يُطلب محوه فيُطلب من المسؤول كذلك.
  PERFORM pg_temp.act(0);
  PERFORM public.public_contact_submit('pt-twin3@example.test', 'payment', 'SD', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('d3', 32));
  SELECT contact_id INTO _w FROM public.lead_addresses WHERE email = 'pt-twin3@example.test';
  _rw := public.submit_safeguarding_report(
    'بلاغٌ كتبه غيره عن أمرٍ مقلق، راسلوه على PT-Twin3@Example.test', NULL, NULL, NULL, pg_temp.u(6), NULL);
  SELECT ticket_id INTO _rw FROM public.safeguarding_reports WHERE id = _rw;
  PERFORM pg_temp.handle(_rm);  -- ردٌّ في الطابور لم يخرج بعد: لا يُعدّ في جواب المحو
  _was := pg_temp.text_of(_rm);
  UPDATE public.notifications SET read_at = now(); SELECT count(*) INTO _n FROM public.notifications;

  _x := pg_temp.erase(_a); _y := pg_temp.erase(_b);
  _x1 := _x;
  IF _x IS DISTINCT FROM _y OR (_x->>'message_bodies')::int <> 1 THEN RAISE EXCEPTION 'FAIL — محو زائرٍ بلّغ غير محو من لم يبلّغ: % / %', _x, _y; END IF;
  _x := pg_temp.erase(_m); _y := pg_temp.erase(_g);
  IF _x IS DISTINCT FROM _y THEN RAISE EXCEPTION 'FAIL — محو عضوٍ بلّغ غير محو من لم يبلّغ: % / %', _x, _y; END IF;
  -- والجواب نفسه لمن كُتب عنوانه في بلاغ غيره، والمسؤول يجد الطلب على ذلك البلاغ.
  UPDATE public.notifications SET read_at = now() WHERE entity = 'safeguarding_erasure' AND user_id = pg_temp.u(2);
  SELECT erased_at INTO _was2 FROM public.cc_contacts WHERE id = _w;
  _y := pg_temp.erase(_w);
  IF _was2 IS NOT NULL OR _y IS DISTINCT FROM _x1 THEN RAISE EXCEPTION 'FAIL — محو من ذُكر عنوانه في بلاغ يجيب جواباً آخر: % / %', _y, _x1; END IF;
  IF pg_temp.text_of(_rw) NOT LIKE '%طُلب محو بيانات صاحب عنوانٍ مكتوبٍ في هذا البلاغ%عنوانه قبل المحو: pt-twin3@example.test%'
     OR NOT public.cc_safeguarding_erasure_waiting(_rw)
     OR (SELECT count(*) FROM public.notifications WHERE entity = 'safeguarding_erasure' AND read_at IS NULL AND user_id = pg_temp.u(2)) <> 1 THEN
    RAISE EXCEPTION 'FAIL — بلاغٌ فيه عنوانُ من طلب المحو ولم يُخبَر المسؤول: %', pg_temp.text_of(_rw);
  END IF;
  UPDATE public.notifications SET read_at = NULL WHERE entity = 'safeguarding_erasure';
  PERFORM set_config('role', 'authenticated', true);
  IF (SELECT jsonb_agg(e - 'id') FROM jsonb_array_elements(public.cc_dsr_list(_m)) e)
     IS DISTINCT FROM (SELECT jsonb_agg(e - 'id') FROM jsonb_array_elements(public.cc_dsr_list(_g)) e) THEN
    RAISE EXCEPTION 'FAIL — سجلّ طلبات المحو يفرّق بينهما';
  END IF;
  PERFORM set_config('role', 'postgres', true);

  -- البلاغ كما هو، ومعه أنّ المحو طُلب وعنوان صاحبه؛ وما سواه مُحي.
  IF pg_temp.text_of(_rm) NOT LIKE '%بلاغُ عضوٍ عن أمرٍ مقلق%' OR length(pg_temp.text_of(_rm)) <= length(_was)
     OR pg_temp.text_of(_rg) NOT LIKE '%بلاغٌ من نموذج التواصل%' OR pg_temp.text_of(_rg) NOT LIKE '%عنوانه قبل المحو: pt-twin1@example.test%'
     OR (SELECT v.subject FROM public.cc_conversations v JOIN public.cc_tickets t ON t.conversation_id = v.id WHERE t.id = _rg) IS NULL
     OR EXISTS (SELECT 1 FROM public.lead_addresses WHERE contact_id = _a)
     OR EXISTS (SELECT 1 FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
                 WHERE m.contact_id = _a AND NOT v.restricted AND m.body_purged_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL — المحو مسّ البلاغ أو أبقى غيره: % / %', pg_temp.text_of(_rm), pg_temp.text_of(_rg);
  END IF;
  IF (SELECT array_agg(DISTINCT user_id) FROM public.notifications WHERE read_at IS NULL) IS DISTINCT FROM ARRAY[pg_temp.u(2)]
     OR (SELECT count(*) FROM public.notifications WHERE read_at IS NULL AND entity = 'safeguarding_erasure'
          AND entity_id IS NULL AND title || body !~ 'pt-|example|مقلق') <> 3 THEN
    RAISE EXCEPTION 'FAIL — لم يُخبَر المسؤولون وحدهم أنّ طلب محوٍ ينتظر';
  END IF;

  -- لا يمحوه أحدٌ من بابٍ آخر، ولا القاعدة نفسها بسطر تعديل.
  FOREACH _err IN ARRAY ARRAY['UPDATE public.cc_messages SET body = ''x'' WHERE contact_id = %L',
      'DELETE FROM public.cc_messages WHERE contact_id = %L', 'UPDATE public.cc_conversations SET subject = NULL WHERE contact_id = %L'] LOOP
    BEGIN EXECUTE format(_err, _m); RAISE EXCEPTION 'FAIL — مُسّ نصّ البلاغ: %', _err;
    EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'safeguarding_text' THEN RAISE; END IF; END;
  END LOOP;

  -- القرار: للمسؤول وحده، بجلسته القويّة وبسبب، ولا محو قبل الإغلاق.
  _l := '[]';
  FOR _n, _err IN SELECT * FROM (VALUES (1, 'not_found'), (5, 'not_found'), (3, 'not_found')) v LOOP
    PERFORM pg_temp.act(_n); PERFORM set_config('role', 'authenticated', true);
    IF pg_temp.reads_one(format('public.cc_safeguarding_erasure_settle(%L, true, ''سببٌ مكتوبٌ للمحو'')', _rm), true) <> 'refused: ' || _err THEN
      RAISE EXCEPTION 'FAIL — المستخدم % نفّذ محو البلاغ أو عرف به', _n; END IF;
    PERFORM set_config('role', 'postgres', true);
  END LOOP;
  PERFORM pg_temp.act(2); PERFORM set_config('role', 'authenticated', true);
  SELECT jsonb_agg(e->>'id') INTO _l FROM jsonb_array_elements(public.cc_ticket_list('safeguarding')) e WHERE (e->>'erasure_waiting')::boolean;
  IF jsonb_array_length(_l) <> 3 OR NOT (public.cc_ticket_get(_rm)->>'erasure_waiting')::boolean THEN RAISE EXCEPTION 'FAIL — المسؤول لا يرى الطلب المنتظر: %', _l; END IF;
  IF pg_temp.reads_one(format('public.cc_safeguarding_erasure_settle(%L, true, ''قصير'')', _rm), true) <> 'refused: bad_reason'
     OR pg_temp.reads_one(format('public.cc_safeguarding_erasure_settle(%L, true, ''سببٌ مكتوبٌ للمحو'')', _rg), true) <> 'refused: close_first' THEN
    RAISE EXCEPTION 'FAIL — محوٌ بلا سببٍ أو قبل الإغلاق'; END IF;
  PERFORM public.cc_safeguarding_erasure_settle(_rg, false, 'البلاغ قيد المتابعة لدى الجهة المختصّة');
  PERFORM public.cc_safeguarding_erasure_settle(_rm, true, 'أُغلق البلاغ ولا حاجة إلى نصّه');
  IF pg_temp.reads_one(format('public.cc_safeguarding_erasure_settle(%L, true, ''سببٌ مكتوبٌ للمحو'')', _rm), true) <> 'refused: no_erasure_request' THEN
    RAISE EXCEPTION 'FAIL — القرار يُعاد'; END IF;
  PERFORM set_config('role', 'postgres', true);
  IF pg_temp.text_of(_rg) NOT LIKE '%بلاغٌ من نموذج التواصل%' OR pg_temp.text_of(_rm) ~ 'مقلق|عنوانه|المسؤول'
     OR EXISTS (SELECT 1 FROM public.cc_conversations v JOIN public.cc_tickets t ON t.conversation_id = v.id WHERE t.id = _rm AND v.subject IS NOT NULL)
     OR (SELECT string_agg(action, ',' ORDER BY id) FROM public.cc_safeguarding_audit WHERE action LIKE 'erasure%' AND actor IN (pg_temp.u(1), pg_temp.u(2)))
        IS DISTINCT FROM 'erasure_wait,erasure_wait,erasure_wait,erasure_keep,erasure_purge' THEN
    RAISE EXCEPTION 'FAIL — الإبقاء أو المحو لم ينفَّذ كما قُرّر: % / %', pg_temp.text_of(_rg), pg_temp.text_of(_rm);
  END IF;
  RAISE NOTICE 'PASS — المحو يبقي البلاغ وجوابه واحد، والمسؤول وحده يقرّر';
END $$;

-- بلا مسؤول مفعّل: المحو صامت، ولا يُخبَر مديرٌ أنّ لمن محاه بلاغاً، ويجده من يُسمّى بعده.
DO $$
DECLARE _c UUID; _n INT;
BEGIN
  UPDATE public.cc_safeguarding_officers SET revoked_at = now();
  PERFORM pg_temp.act(0);
  PERFORM public.public_contact_submit('pt-late@example.test', 'payment', 'SD', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('e1', 32));
  PERFORM public.public_contact_submit('pt-late@example.test', 'safeguarding', 'SD', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'ar', repeat('e1', 32));
  SELECT contact_id INTO _c FROM public.lead_addresses WHERE email = 'pt-late@example.test';
  SELECT count(*) INTO _n FROM public.notifications;
  PERFORM pg_temp.erase(_c);
  IF (SELECT count(*) FROM public.notifications) <> _n THEN RAISE EXCEPTION 'FAIL — المحو أخبر من لا يحقّ له'; END IF;
  UPDATE public.cc_safeguarding_officers SET revoked_at = NULL;
  PERFORM pg_temp.act(2);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.cc_ticket_list('safeguarding')) e
                  WHERE e->>'id' = pg_temp.report_of(_c)::text AND (e->>'erasure_waiting')::boolean) THEN
    RAISE EXCEPTION 'FAIL — المسؤول الجديد لا يجد الطلب المنتظر';
  END IF;
  RAISE NOTICE 'PASS — بلا مسؤول: لا خبر لغيره، والطلب ينتظر على تذكرته';
END $$;

-- ٤) الكنس: مضت خمس سنوات على سؤالٍ وبلاغ من البريد نفسه.
DO $$
DECLARE _c UUID; _t UUID; _old TIMESTAMPTZ := now() - interval '5 years'; _r jsonb;
BEGIN
  PERFORM pg_temp.act(0);
  PERFORM public.submit_safeguarding_report('بلاغٌ قديمٌ عن أمرٍ مقلق', NULL, NULL, 'pt-aged@example.test', auth.uid(), NULL);
  PERFORM public.public_contact_submit('pt-idle@example.test', 'payment', NULL, 'سؤال', 'سؤالٌ قديم عن الدفعة', 'ar', repeat('f1', 32));
  SELECT contact_id INTO _c FROM public.lead_addresses WHERE email = 'pt-aged@example.test';
  _t := pg_temp.report_of(_c);
  PERFORM pg_temp.handle(_t);
  UPDATE public.lead_addresses SET created_at = _old;
  UPDATE public.cc_messages SET at = _old, purge_after = _old;
  UPDATE public.cc_conversations SET last_message_at = _old, created_at = _old;
  UPDATE public.cc_tickets SET status = 'resolved', close_reason = 'answered', resolved_at = _old, updated_at = _old WHERE category <> 'safeguarding';
  UPDATE public.cc_tickets SET resolved_at = _old, updated_at = _old WHERE id = _t;
  PERFORM pg_temp.act(1);
  _r := public.cc_analytics(NULL)->'quality'->'bodies_past_retention';
  IF _r::int <> (SELECT count(*) FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
                  WHERE NOT v.restricted AND m.body_purged_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL — عدد ما تجاوز مدّته يعدّ البلاغات: %', _r; END IF;
  PERFORM public.cc_retention_sweep();
  IF EXISTS (SELECT 1 FROM public.lead_addresses WHERE email = 'pt-idle@example.test')
     OR EXISTS (SELECT 1 FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
                 WHERE NOT v.restricted AND m.body_purged_at IS NULL) THEN RAISE EXCEPTION 'FAIL — الكنس لم يعمل على العاديّ'; END IF;
  IF pg_temp.text_of(_t) NOT LIKE '%بلاغٌ قديمٌ عن أمرٍ مقلق%' OR pg_temp.text_of(_t) NOT LIKE '%وصلنا بلاغك%'
     OR NOT EXISTS (SELECT 1 FROM public.lead_addresses WHERE contact_id = _c) THEN
    RAISE EXCEPTION 'FAIL — الكنس مسّ بلاغ حماية أو عنوان صاحبه: %', pg_temp.text_of(_t); END IF;
  PERFORM set_config('role', 'authenticated', true);
  IF (SELECT count(*) FROM public.admin_retention_schedule() WHERE key = 'cc_conversations.safeguarding' AND days IS NULL
       AND note LIKE '%لا مدّة لها حتى تعتمدها الجهة القانونية%') <> 1 THEN
    RAISE EXCEPTION 'FAIL — جدول الاحتفاظ لا يقول إنّ البلاغات بلا مدّة'; END IF;
  PERFORM set_config('role', 'postgres', true);
  RAISE NOTICE 'PASS — لا كنس يمسّ بلاغاً، والجدول يقول ذلك في سطرٍ واحد';
END $$;

-- ٥) النقل: صفٌّ قديم بلا نصّ (قبله القيد القديم وفيه فراغٌ وحده) يُنقل بتاريخه وما فيه، ولا يوقف الهجرة.
DO $$
DECLARE _t UUID; _at TIMESTAMPTZ := now() - interval '30 days'; _b TEXT;
BEGIN
  FOREACH _b IN ARRAY ARRAY[repeat(' ', 25), repeat(E'\n\t', 15)] LOOP
    _t := public.safeguarding_report_ticket(_b, 'PT-9', NULL, NULL, NULL, _at);
    IF pg_temp.text_of(_t) NOT LIKE '%بلاغٌ بلا نصّ.%PT-9%'
       OR NOT EXISTS (SELECT 1 FROM public.cc_tickets WHERE id = _t AND created_at = _at AND category = 'safeguarding') THEN
      RAISE EXCEPTION 'FAIL — صفٌّ قديم بلا نصّ لم يُنقل كما هو: %', pg_temp.text_of(_t); END IF;
  END LOOP;
  RAISE NOTICE 'PASS — صفٌّ قديم بلا نصّ يصل الطابور ولا يوقف النقل';
END $$;
ROLLBACK;
