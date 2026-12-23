-- مركز التواصل، المرحلة الثانية، المجموعة ٣: الرد من التذكرة والردود الجاهزة وتذاكر الجهة — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc700000-0000-4000-8000-000000000001', 'cc7-admin-a@example.test', now()),
  ('cc700000-0000-4000-8000-000000000003', 'cc7-lk-entry@example.test', now()),
  ('cc700000-0000-4000-8000-000000000004', 'cc7-pk-super@example.test', now()),
  ('cc700000-0000-4000-8000-000000000005', 'cc7-lk-viewer@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('cc700000-0000-4000-8000-000000000001', 'admin');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc700000-0000-4000-8000-000000000003', 'data_entry'),
  ('PK', 'cc700000-0000-4000-8000-000000000004', 'supervisor'),
  ('LK', 'cc700000-0000-4000-8000-000000000005', 'viewer');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _a TEXT := 'cc700000-0000-4000-8000-000000000001';
        _lk TEXT := 'cc700000-0000-4000-8000-000000000003'; _pk TEXT := 'cc700000-0000-4000-8000-000000000004';
        _vw TEXT := 'cc700000-0000-4000-8000-000000000005';
        _r JSONB; _t1 UUID; _t2 UUID; _t3 UUID; _sg UUID; _e TEXT; _contact UUID; _s1 UUID; _s2 UUID; _n UUID;
BEGIN
  _r := public.public_contact_submit(
    'cc7.one@example.test', 'payment', 'LK', 'سؤال عن كفالة سارة', 'أين إيصال كفالة سارة؟', 'ar', repeat('c1', 32));
  _t1 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _contact := (SELECT contact_id FROM public.cc_conversations WHERE id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc7.stop@example.test', 'general', 'LK', 'سؤال', 'سؤال من عنوان أوقف البريد', 'ar', repeat('c2', 32));
  _t2 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc7.two@example.test', 'general', 'PK', 'سؤال', 'سؤال عام من باكستان', 'ar', repeat('c3', 32));
  _t3 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc7.one@example.test', 'safeguarding', 'LK', 'بلاغ', 'بلاغ حماية للتجربة', 'ar', repeat('c4', 32));
  _sg := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
  VALUES (public.cc_email_hash('cc7.stop@example.test'), 'email', 'all', 'complaint', 'provider');

  -- 1) لا سياسة ولا صلاحية مباشرة
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cc_saved_replies')
     OR has_table_privilege('authenticated', 'public.cc_saved_replies', 'SELECT')
     OR has_function_privilege('authenticated', 'public.cc_contact_address_hash(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cc_ticket_reply(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — صلاحية للعميل';
  END IF;
  IF public.cc_contact_address_hash(_contact) <> public.cc_email_hash('cc7.one@example.test') THEN
    RAISE EXCEPTION 'FAIL — هاش عنوان العميل المحتمل';
  END IF;
  RAISE NOTICE 'PASS — الجدول بلا سياسة، وهاش العميل المحتمل من lead_addresses';

  SET LOCAL ROLE authenticated;

  -- 2) الرد بنص حرّ: عبر cc_enqueue لغرض service، ورسالة صادرة بإشعار، والحالة تنتظر الجهة
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.cc_ticket_reply(_t1, NULL, 'مرحباً {{child_name}}'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_body' THEN RAISE EXCEPTION 'FAIL — متغير في النص الحرّ %', _e; END IF;
  BEGIN PERFORM public.cc_ticket_reply(_t1, 'reply_received', 'نص'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_input' THEN RAISE EXCEPTION 'FAIL — قالب ونص معاً'; END IF;
  _r := public.cc_ticket_reply(_t1, NULL, 'وصل إيصالك إلى بريدك مرة ثانية.');
  IF _r->>'state' <> 'pending' OR _r->>'message' IS NULL THEN RAISE EXCEPTION 'FAIL — الرد الحرّ %', _r; END IF;
  _r := public.cc_ticket_reply(_t1, 'reply_received', NULL);
  IF _r->>'state' <> 'pending' THEN RAISE EXCEPTION 'FAIL — رد القالب %', _r; END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.cc_messages m JOIN public.notifications n ON n.id = m.notification_id
       WHERE m.conversation_id = (SELECT conversation_id FROM public.cc_tickets WHERE id = _t1)
         AND m.direction = 'out' AND n.purpose = 'service' AND n.contact_id = _contact
         AND n.recipient_email = 'cc7.one@example.test' AND n.entity = 'cc_ticket') <> 2
     OR (SELECT row(status, first_responded_at IS NOT NULL)::text FROM public.cc_tickets WHERE id = _t1)
        <> '(waiting_contact,t)'
     OR (SELECT count(*) FROM public.cc_ticket_events WHERE ticket_id = _t1 AND type = 'replied') <> 2 THEN
    RAISE EXCEPTION 'FAIL — أثر الرد';
  END IF;
  RAISE NOTICE 'PASS — الرد بقالب أو نص حرّ يمرّ بـ cc_enqueue ويسجّل رسالة صادرة بإشعار';

  -- 3) البوابة: الإيقاف يمنع، فلا رسالة صادرة ولا رد أول
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_lk);
  _r := public.cc_ticket_reply(_t2, NULL, 'رد على عنوان موقوف');
  IF _r->>'state' <> 'skipped' OR _r->>'reason' <> 'suppressed' OR _r->>'message' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — الإيقاف %', _r;
  END IF;
  RESET ROLE;
  IF (SELECT first_responded_at FROM public.cc_tickets WHERE id = _t2) IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.cc_messages m JOIN public.cc_tickets t ON t.conversation_id = m.conversation_id
                 WHERE t.id = _t2 AND m.direction = 'out') THEN
    RAISE EXCEPTION 'FAIL — رد ممنوع سُجّل';
  END IF;
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_lk);
  _r := public.cc_ticket_reply(_t1, NULL, 'أثناء تعليق البريد');
  IF _r->>'reason' <> 'platform_hold' THEN RAISE EXCEPTION 'FAIL — التعليق %', _r; END IF;
  RESET ROLE;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  RAISE NOTICE 'PASS — الإيقاف والتعليق يمنعان الرد ولا يُحسب رداً';

  -- 4) النطاق: دولة أخرى not_found، والمشاهد forbidden، والحماية لغير مسؤولها not_found
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.cc_ticket_reply(_t3, NULL, 'رد'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — رد عبر الدول %', _e; END IF;
  BEGIN PERFORM public.cc_ticket_reply(_sg, NULL, 'رد'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — رد على الحماية %', _e; END IF;
  PERFORM pg_temp.as_user(_vw);
  BEGIN PERFORM public.cc_ticket_reply(_t1, NULL, 'رد'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — رد المشاهد %', _e; END IF;
  RAISE NOTICE 'PASS — الرد في النطاق وحده';

  -- 5) تذاكر الجهة: مقنّعة بلا نص، والحماية مخفية عن غير مسؤولها (العميل المحتمل بلا دولة
  --    فلا يراه فريق دولة، كما في cc_scoped)
  PERFORM pg_temp.as_user(_a);
  _r := public.cc_contact_tickets(_contact);
  IF jsonb_array_length(_r) <> 1 OR _r::text LIKE '%سارة%' OR _r::text LIKE '%' || _sg || '%' THEN
    RAISE EXCEPTION 'FAIL — تذاكر الجهة للفريق %', _r;
  END IF;
  PERFORM pg_temp.as_user(_pk);
  BEGIN PERFORM public.cc_contact_tickets(_contact); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — تذاكر جهة دولة أخرى %', _e; END IF;
  RESET ROLE;
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (_a::uuid, _a::uuid);
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a);
  IF jsonb_array_length(public.cc_contact_tickets(_contact)) <> 2 THEN RAISE EXCEPTION 'FAIL — تذاكر الجهة للضابط'; END IF;
  RAISE NOTICE 'PASS — تذاكر الجهة مقنّعة، والحماية لمسؤولها وحده';

  -- 6) الردود الجاهزة: العامة للمدير، وردود الدولة لمشرفها، بلا متغيرات
  _s1 := public.cc_saved_reply_save(NULL, 'شكر', 'شكراً لتواصلك.', 'Thank you for reaching out.', NULL);
  BEGIN PERFORM public.cc_saved_reply_save(NULL, 'متغير', 'مرحباً {{name}}', NULL, NULL); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_input' THEN RAISE EXCEPTION 'FAIL — متغير في الرد الجاهز'; END IF;
  PERFORM pg_temp.as_user(_pk);
  _s2 := public.cc_saved_reply_save(NULL, 'مكتب باكستان', 'سيتواصل معك مكتب باكستان.', NULL, 'PK');
  BEGIN PERFORM public.cc_saved_reply_save(_s1, 'تعديل', 'نص', NULL, NULL); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — مشرف يعدّل العامة %', _e; END IF;
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.cc_saved_reply_save(NULL, 'مدخل', 'نص', NULL, 'LK'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — مدخل البيانات يكتب ردّاً جاهزاً %', _e; END IF;
  _r := public.cc_saved_reply_list();
  IF jsonb_array_length(_r) <> 1 OR (_r->0->>'can_edit')::boolean THEN RAISE EXCEPTION 'FAIL — قائمة LK %', _r; END IF;
  BEGIN PERFORM public.cc_saved_reply_archive(_s2); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — أرشفة رد دولة أخرى %', _e; END IF;
  PERFORM pg_temp.as_user(_pk);
  IF jsonb_array_length(public.cc_saved_reply_list()) <> 2 THEN RAISE EXCEPTION 'FAIL — قائمة PK'; END IF;
  PERFORM public.cc_saved_reply_archive(_s2);
  IF jsonb_array_length(public.cc_saved_reply_list()) <> 1 THEN RAISE EXCEPTION 'FAIL — بعد الأرشفة'; END IF;
  PERFORM set_config('request.jwt.claims', '', true);
  BEGIN PERFORM public.cc_saved_reply_list(); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — قائمة بلا مستخدم %', _e; END IF;
  RAISE NOTICE 'PASS — الردود الجاهزة: العامة للمدير، وردود الدولة لمشرفها، بلا متغيرات';
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
-- 7) رفع تذكرة إلى طابور الحماية: لمن يراها، بسبب، باتجاه واحد، وتخرج من فريق الدولة
DO $$
DECLARE _lk TEXT := 'cc700000-0000-4000-8000-000000000003'; _pk TEXT := 'cc700000-0000-4000-8000-000000000004';
        _vw TEXT := 'cc700000-0000-4000-8000-000000000005'; _r JSONB; _t UUID; _e TEXT;
BEGIN
  _r := public.public_contact_submit(
    'cc7.flag@example.test', 'report', 'LK', 'تقرير', 'نص فيه إفصاح عن أذى لطفل للتجربة', 'ar', repeat('c9', 32));
  _t := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  IF has_function_privilege('anon', 'public.cc_ticket_flag_safeguarding(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — رفع الحماية للمجهول';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_lk);
  PERFORM public.cc_ticket_assign(_t, _lk::uuid);
  PERFORM pg_temp.as_user(_pk);
  BEGIN PERFORM public.cc_ticket_flag_safeguarding(_t, 'بلاغ من دولة أخرى'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — رفع من دولة أخرى %', _e; END IF;
  PERFORM pg_temp.as_user(_vw);
  BEGIN PERFORM public.cc_ticket_flag_safeguarding(_t, 'قصير'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_reason' THEN RAISE EXCEPTION 'FAIL — رفع بلا سبب %', _e; END IF;
  PERFORM public.cc_ticket_flag_safeguarding(_t, 'النص يذكر أذى لطفل، يحتاج مسؤول الحماية');
  BEGIN PERFORM public.cc_ticket_get(_t); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — المشاهد ما زال يرى التذكرة %', _e; END IF;
  PERFORM pg_temp.as_user(_lk);
  IF public.cc_ticket_list('open')::text LIKE '%' || _t || '%'
     OR public.cc_ticket_list('mine')::text LIKE '%' || _t || '%' THEN
    RAISE EXCEPTION 'FAIL — التذكرة المرفوعة في طابور الدولة';
  END IF;
  BEGIN PERFORM public.cc_ticket_set_priority(_t, 'low'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — الفريق يعمل على المرفوعة %', _e; END IF;
  RESET ROLE;
  IF (SELECT row(t.category, t.priority, t.assignee IS NULL, c.category)::text
        FROM public.cc_tickets t JOIN public.cc_conversations c ON c.id = t.conversation_id WHERE t.id = _t)
       <> '(safeguarding,urgent,t,safeguarding)'
     OR NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_audit
                     WHERE ticket = _t AND action = 'flag' AND actor = _vw::uuid)
     OR NOT EXISTS (SELECT 1 FROM public.cc_ticket_events
                     WHERE ticket_id = _t AND type = 'category' AND data->>'to' = 'safeguarding') THEN
    RAISE EXCEPTION 'FAIL — أثر الرفع';
  END IF;
  RAISE NOTICE 'PASS — رفع التذكرة إلى الحماية باتجاه واحد، عاجلة، بلا إسناد، ومدقَّق';
END $$;
ROLLBACK;
