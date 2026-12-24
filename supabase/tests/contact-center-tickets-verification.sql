-- مركز التواصل، المرحلة الثانية، المجموعة ٢: سير التذاكر وحماية الطفل — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc600000-0000-4000-8000-000000000001', 'cc6-admin-a@example.test', now()),
  ('cc600000-0000-4000-8000-000000000002', 'cc6-admin-b@example.test', now()),
  ('cc600000-0000-4000-8000-000000000003', 'cc6-lk-entry@example.test', now()),
  ('cc600000-0000-4000-8000-000000000004', 'cc6-pk-super@example.test', now()),
  ('cc600000-0000-4000-8000-000000000005', 'cc6-lk-viewer@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc600000-0000-4000-8000-000000000001', 'admin'),
  ('cc600000-0000-4000-8000-000000000002', 'admin');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc600000-0000-4000-8000-000000000003', 'data_entry'),
  ('PK', 'cc600000-0000-4000-8000-000000000004', 'supervisor'),
  ('LK', 'cc600000-0000-4000-8000-000000000005', 'viewer');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _a TEXT := 'cc600000-0000-4000-8000-000000000001'; _b TEXT := 'cc600000-0000-4000-8000-000000000002';
        _lk TEXT := 'cc600000-0000-4000-8000-000000000003'; _pk TEXT := 'cc600000-0000-4000-8000-000000000004';
        _vw TEXT := 'cc600000-0000-4000-8000-000000000005';
        _r JSONB; _t1 UUID; _t2 UUID; _t3 UUID; _sg UUID; _e TEXT; _d TIMESTAMPTZ;
BEGIN
  -- 0) ساعات العمل: الخميس ١٥:٠٠ الرياض + ٢ ساعة = الأحد ٠٩:٠٠؛ الجمعة تقفز إلى الأحد.
  _d := public.cc_business_add('2026-12-03 15:00:00+03', 2);
  IF _d <> '2026-12-06 09:00:00+03' THEN RAISE EXCEPTION 'FAIL — ساعات العمل %', _d; END IF;
  IF public.cc_business_add('2026-12-04 10:00:00+03', 1) <> '2026-12-06 09:00:00+03'
     OR public.cc_business_add('2026-12-06 07:00:00+03', 8) <> '2026-12-06 16:00:00+03'
     OR public.cc_business_add('2026-12-06 07:00:00+03', 9) <> '2026-12-07 09:00:00+03' THEN
    RAISE EXCEPTION 'FAIL — ساعات العمل حدود';
  END IF;
  IF (public.cc_sla_due('2026-12-03 15:00:00+03', 'safeguarding', 'urgent'))[1] <> '2026-12-03 16:00:00+03' THEN
    RAISE EXCEPTION 'FAIL — حماية الطفل بساعات الساعة';
  END IF;
  IF public.cc_mask_text('  كفالة أحمد  Ali ') <> 'ك••• أ••• A••' OR public.cc_mask_text('') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — قناع النص %', public.cc_mask_text('كفالة أحمد Ali');
  END IF;
  RAISE NOTICE 'PASS — SLA بساعات العمل وقناع العنوان';

  _r := public.public_contact_submit(
    'cc6.one@example.test', 'payment', 'LK', 'سؤال عن كفالة سارة', 'أين إيصال كفالة سارة؟ Where is the receipt?', 'ar', repeat('b1', 32));
  _t1 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc6.one@example.test', 'payment', 'LK', 'مكرر', 'السؤال نفسه مرة ثانية للتجربة', 'ar', repeat('b2', 32));
  _t2 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc6.two@example.test', 'general', 'PK', 'سؤال', 'سؤال عام من باكستان للتجربة', 'ar', repeat('b3', 32));
  _t3 := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);
  _r := public.public_contact_submit(
    'cc6.three@example.test', 'safeguarding', 'LK', 'بلاغ عن الطفل سارة', 'بلاغ حماية للتجربة عن الطفلة سارة', 'ar', repeat('b4', 32));
  _sg := (SELECT id FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid);

  -- 1) لا سياسة للعميل، والدوال الداخلية مغلقة
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename IN
               ('cc_safeguarding_officers','cc_safeguarding_audit','cc_safeguarding_escalations'))
     OR has_table_privilege('authenticated', 'public.cc_safeguarding_escalations', 'SELECT')
     OR has_function_privilege('authenticated', 'public.cc_ticket_scoped(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cc_ticket_list(text,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — صلاحية للعميل';
  END IF;
  RAISE NOTICE 'PASS — الجداول الجديدة بلا سياسة والدوال الداخلية مغلقة';

  SET LOCAL ROLE authenticated;

  -- 2) القائمة: عنوان مقنّع، بلا نصّ، وفريق البلد يرى بلده وحده
  PERFORM pg_temp.as_user(_lk);
  _r := public.cc_ticket_list('open');
  IF jsonb_array_length(_r) <> 2 OR _r::text LIKE '%سارة%' OR _r::text LIKE '%receipt%'
     OR NOT (_r::text LIKE '%س••• ع• ك••• س•••%') THEN
    RAISE EXCEPTION 'FAIL — قائمة LK %', _r;
  END IF;
  BEGIN PERFORM public.cc_ticket_get(_t3); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — تذكرة دولة أخرى %', _e; END IF;
  RAISE NOTICE 'PASS — القائمة مقنّعة بلا نص، والدولة الأخرى not_found';

  -- 3) حماية الطفل: لا يراها فريق الدولة ولا مدير بلا علامة
  BEGIN PERFORM public.cc_ticket_get(_sg); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' OR public.cc_ticket_list('safeguarding') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — الحماية لفريق الدولة';
  END IF;
  PERFORM pg_temp.as_user(_b);
  BEGIN PERFORM public.cc_ticket_get(_sg); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' OR public.cc_ticket_list('safeguarding') <> '[]'::jsonb
     OR public.cc_ticket_list('open')::text LIKE '%' || _sg || '%' THEN
    RAISE EXCEPTION 'FAIL — الحماية لمدير بلا علامة';
  END IF;
  RAISE NOTICE 'PASS — طابور الحماية مخفي عن الفريق وعن المدير بلا علامة';

  -- 4) المنح: لا لنفسه، ولغير المدير مرفوض، وبسبب، ومدقَّق
  BEGIN PERFORM public.admin_safeguarding_officer_set(_b::uuid, true, 'تجربة لنفسي'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_self' THEN RAISE EXCEPTION 'FAIL — منح النفس'; END IF;
  BEGIN PERFORM public.admin_safeguarding_officer_set(_lk::uuid, true, 'ليس مديراً'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_admin' THEN RAISE EXCEPTION 'FAIL — منح غير المدير'; END IF;
  PERFORM public.admin_safeguarding_officer_set(_a::uuid, true, 'تسمية مسؤول الحماية');
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.admin_safeguarding_officer_set(_lk::uuid, true, 'محاولة من الفريق'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — منح من الفريق'; END IF;
  RAISE NOTICE 'PASS — المنح لمدير آخر بسبب، ومرفوض للنفس وللفريق';

  -- 5) الضابط يرى الطابور والنص، ولا يغلق بلا تصعيد
  PERFORM pg_temp.as_user(_a);
  _r := public.cc_ticket_list('safeguarding');
  IF jsonb_array_length(_r) <> 1 OR _r::text LIKE '%سارة%' THEN RAISE EXCEPTION 'FAIL — طابور الضابط'; END IF;
  _r := public.cc_ticket_get(_sg);
  IF NOT (_r::text LIKE '%سارة%') OR (_r->>'body_withheld')::boolean THEN RAISE EXCEPTION 'FAIL — عرض الضابط'; END IF;
  BEGIN PERFORM public.cc_ticket_close(_sg, 'answered'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'escalation_required' THEN RAISE EXCEPTION 'FAIL — إغلاق بلا تصعيد %', _e; END IF;
  BEGIN PERFORM public.cc_ticket_set_priority(_sg, 'low'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'safeguarding_urgent' THEN RAISE EXCEPTION 'FAIL — أولوية الحماية'; END IF;
  BEGIN PERFORM public.cc_ticket_assign(_sg, _b::uuid); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_assignee' THEN RAISE EXCEPTION 'FAIL — إسناد الحماية لغير الضابط'; END IF;
  PERFORM public.cc_safeguarding_escalate(_sg, 'wamy_safeguarding_lead', 'REF-1', 'أُبلغ مسؤول الحماية في الندوة هاتفياً');
  PERFORM public.cc_ticket_close(_sg, 'escalated_external');
  RESET ROLE;
  IF (SELECT row(status, close_reason, escalated_at IS NOT NULL, first_responded_at IS NOT NULL)::text
        FROM public.cc_tickets WHERE id = _sg) <> '(resolved,escalated_external,t,t)'
     OR (SELECT count(*) FROM public.cc_safeguarding_audit WHERE ticket = _sg AND action IN ('view','escalate','close')) <> 3
     OR (SELECT count(*) FROM public.cc_safeguarding_audit WHERE action = 'grant' AND subject = _a::uuid) <> 1 THEN
    RAISE EXCEPTION 'FAIL — أثر التصعيد والتدقيق';
  END IF;
  BEGIN DELETE FROM public.cc_safeguarding_escalations; _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e NOT LIKE '%append_only' THEN RAISE EXCEPTION 'FAIL — التصعيد للإضافة فقط'; END IF;
  RAISE NOTICE 'PASS — التصعيد إلزامي قبل الإغلاق، ومدقَّق، وللإضافة فقط';

  -- 6) سحب العلامة يخفي الطابور
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_b);
  -- آخر مسؤولٍ لا يُسحب، ومن سواه يسحبه مديران: فتُسحب العلامة من القاعدة ليُختبر ما تخفيه وحدها.
  BEGIN PERFORM public.admin_safeguarding_officer_set(_a::uuid, false, 'انتهاء التكليف'); _e := 'none';
  EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'last_officer' THEN RAISE EXCEPTION 'FAIL — سُحب آخر مسؤول حماية: %', _e; END IF;
  RESET ROLE;
  UPDATE public.cc_safeguarding_officers SET revoked_at = now() WHERE user_id = _a::uuid;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a);
  IF public.cc_ticket_list('safeguarding') <> '[]'::jsonb THEN RAISE EXCEPTION 'FAIL — بعد السحب'; END IF;
  RAISE NOTICE 'PASS — السحب يخفي طابور الحماية';

  -- 7) المشاهد يقرأ بلا نص ولا يعمل
  PERFORM pg_temp.as_user(_vw);
  _r := public.cc_ticket_get(_t1);
  IF NOT (_r->>'body_withheld')::boolean OR _r::text LIKE '%سارة%' OR (_r->>'can_act')::boolean THEN
    RAISE EXCEPTION 'FAIL — عرض المشاهد';
  END IF;
  BEGIN PERFORM public.cc_ticket_note(_t1, 'ملاحظة'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — المشاهد يعمل'; END IF;
  RAISE NOTICE 'PASS — المشاهد يرى البيانات الوصفية بلا نص';

  -- 8) مدخل البيانات: إسناد وحالة وأولوية وملاحظة ودمج وإغلاق
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.cc_ticket_assign(_t1, _pk::uuid); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'bad_assignee' THEN RAISE EXCEPTION 'FAIL — إسناد لفريق دولة أخرى'; END IF;
  PERFORM public.cc_ticket_assign(_t1, _lk::uuid);
  PERFORM public.cc_ticket_set_status(_t1, 'pending');
  PERFORM public.cc_ticket_set_priority(_t1, 'urgent');
  PERFORM public.cc_ticket_note(_t1, 'اتصلت بالمكتب، ننتظر الإيصال');
  BEGIN PERFORM public.cc_ticket_merge(_t2, _t3); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'not_found' THEN RAISE EXCEPTION 'FAIL — دمج عبر الدول %', _e; END IF;
  PERFORM public.cc_ticket_merge(_t2, _t1);
  _r := public.cc_ticket_list('mine');
  IF jsonb_array_length(_r) <> 1 OR (_r->0->>'priority') <> 'urgent' THEN RAISE EXCEPTION 'FAIL — قائمتي'; END IF;
  _r := public.cc_ticket_get(_t1);
  IF jsonb_array_length(_r->'messages') <> 3
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'messages') m WHERE (m->>'from_merged')::boolean) THEN
    RAISE EXCEPTION 'FAIL — رسائل المدمج %', _r->'messages';
  END IF;
  BEGIN PERFORM public.cc_ticket_close(_t2, 'answered'); _e := 'none'; EXCEPTION WHEN OTHERS THEN _e := SQLERRM; END;
  IF _e <> 'ticket_closed' THEN RAISE EXCEPTION 'FAIL — إغلاق المدمج'; END IF;
  PERFORM public.cc_ticket_close(_t1, 'answered');
  RESET ROLE;
  IF (SELECT row(status, close_reason, merged_into)::text FROM public.cc_tickets WHERE id = _t2)
       <> format('(resolved,duplicate,%s)', _t1)
     OR EXISTS (SELECT 1 FROM public.cc_messages WHERE direction = 'note' AND notification_id IS NOT NULL)
     OR (SELECT count(*) FROM public.cc_ticket_events WHERE ticket_id = _t1
          AND type IN ('assigned','status','priority','note','merged','closed')) <> 6
     OR (SELECT first_response_due - created_at FROM public.cc_tickets WHERE id = _t1) <> INTERVAL '4 hours' THEN
    RAISE EXCEPTION 'FAIL — أثر سير العمل';
  END IF;
  RAISE NOTICE 'PASS — الإسناد والحالة والأولوية والملاحظة والدمج والإغلاق بسبب';

  -- 9) التجاوز والرد الأول
  UPDATE public.cc_tickets SET first_response_due = now() - INTERVAL '1 minute' WHERE id = _t3;
  IF NOT (public.cc_ticket_breach((SELECT t FROM public.cc_tickets t WHERE id = _t3))->>'first_response')::boolean THEN
    RAISE EXCEPTION 'FAIL — علامة التجاوز';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_pk);
  IF NOT public.cc_ticket_list('breached')::text LIKE '%' || _t3 || '%' THEN RAISE EXCEPTION 'FAIL — عرض المتجاوز'; END IF;
  RESET ROLE;
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body)
  SELECT c.id, c.contact_id, 'out', 'email', 'رد' FROM public.cc_conversations c
    JOIN public.cc_tickets t ON t.conversation_id = c.id WHERE t.id = _t3;
  IF (SELECT first_responded_at FROM public.cc_tickets WHERE id = _t3) IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.cc_ticket_events WHERE ticket_id = _t3 AND type = 'responded') THEN
    RAISE EXCEPTION 'FAIL — الرد الأول';
  END IF;
  RAISE NOTICE 'PASS — التجاوز يظهر، والرسالة الصادرة تسجّل الرد الأول';
END $$;
ROLLBACK;
