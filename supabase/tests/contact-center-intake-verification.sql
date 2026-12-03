-- مركز التواصل، المرحلة الثانية، المجموعة ١: الوارد والاستقبال — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc500000-0000-4000-8000-000000000001', 'member.five@example.test', now());

DO $$
DECLARE _r JSONB; _r2 JSONB; _lead UUID; _member UUID; _cv UUID; _n INTEGER; _ok BOOLEAN; _i INTEGER;
        _notif UUID; _m UUID; _t UUID; _ip TEXT := repeat('a1', 32);
BEGIN
  -- 1) لا سياسة للعميل، ولا صلاحية للعميل على الجداول
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename IN
              ('cc_conversations','cc_messages','cc_tickets','cc_ticket_events','cc_reply_tokens',
               'cc_intake_attempts','lead_addresses')) THEN
    RAISE EXCEPTION 'FAIL — سياسة للعميل';
  END IF;
  IF has_table_privilege('authenticated', 'public.cc_messages', 'SELECT')
     OR has_table_privilege('anon', 'public.lead_addresses', 'SELECT')
     OR has_function_privilege('anon', 'public.public_contact_submit(text,text,text,text,text,text,text,integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.cc_inbound_ingest(text,text,text,text,text,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — صلاحية للعميل';
  END IF;
  RAISE NOTICE 'PASS — RLS بلا سياسة للعميل والدوال لدور الخدمة';

  -- 2) النموذج: عميل محتمل جديد، والبريد خارج cc_contacts، وتذكرة بمواعيد SLA
  _r := public.public_contact_submit('New.Lead@Example.test', 'payment', 'LK', 'سؤال', 'متى يصل الإيصال؟ When is the receipt?', 'en', _ip, 3);
  SELECT contact_id INTO _lead FROM public.cc_conversations WHERE id = (_r->>'conversation_id')::uuid;
  IF (SELECT row(kind, source, locale, email_hash IS NULL)::text FROM public.cc_contacts WHERE id = _lead) <> '(lead,contact_form,en,t)'
     OR (SELECT email FROM public.lead_addresses WHERE contact_id = _lead) <> 'new.lead@example.test'
     OR public.cc_contact_email(_lead) <> 'new.lead@example.test' THEN
    RAISE EXCEPTION 'FAIL — جهة العميل المحتمل';
  END IF;
  IF (SELECT row(status, priority, country, first_response_due > now() + INTERVAL '23 hours')::text
        FROM public.cc_tickets WHERE conversation_id = (_r->>'conversation_id')::uuid) <> '(open,normal,LK,t)'
     OR (SELECT row(sender_verified, consent_text_version)::text FROM public.cc_messages WHERE id = (_r->>'message_id')::uuid) <> '(f,3)'
     OR NOT EXISTS (SELECT 1 FROM public.cc_ticket_events e JOIN public.cc_tickets t ON t.id = e.ticket_id
                     WHERE t.conversation_id = (_r->>'conversation_id')::uuid AND e.type = 'opened') THEN
    RAISE EXCEPTION 'FAIL — التذكرة';
  END IF;
  RAISE NOTICE 'PASS — النموذج ينشئ عميلاً محتملاً وتذكرة';

  -- 3) البريد نفسه يُربط بالجهة نفسها؛ بريد عضو يُربط بالعضو بلا إثبات
  _r2 := public.public_contact_submit('new.lead@example.TEST ', 'general', NULL, NULL, 'رسالة ثانية للتجربة', 'ar', repeat('a2', 32));
  IF (SELECT contact_id FROM public.cc_conversations WHERE id = (_r2->>'conversation_id')::uuid) <> _lead THEN
    RAISE EXCEPTION 'FAIL — ربط بالهاش';
  END IF;
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc500000-0000-4000-8000-000000000001';
  _r2 := public.public_contact_submit('member.five@example.test', 'general', NULL, NULL, 'من نموذج العضو', 'ar', repeat('a3', 32));
  IF (SELECT contact_id FROM public.cc_conversations WHERE id = (_r2->>'conversation_id')::uuid) <> _member
     OR (SELECT sender_verified FROM public.cc_messages WHERE id = (_r2->>'message_id')::uuid) THEN
    RAISE EXCEPTION 'FAIL — ربط العضو';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lead_addresses WHERE contact_id = _member) THEN
    RAISE EXCEPTION 'FAIL — عنوان محتمل لعضو';
  END IF;
  RAISE NOTICE 'PASS — الربط بهاش البريد، والرسالة من النموذج غير مُثبتة';

  -- 4) حماية الطفل: مقيّدة وعاجلة بساعة للرد الأول
  _r2 := public.public_contact_submit('safe.one@example.test', 'safeguarding', 'PK', NULL, 'بلاغ حماية للتجربة', 'ar', repeat('a4', 32));
  IF (SELECT row(c.restricted, t.priority, t.first_response_due <= now() + INTERVAL '1 hour')::text
        FROM public.cc_conversations c JOIN public.cc_tickets t ON t.conversation_id = c.id
       WHERE c.id = (_r2->>'conversation_id')::uuid) <> '(t,urgent,t)' THEN
    RAISE EXCEPTION 'FAIL — فئة الحماية';
  END IF;
  RAISE NOTICE 'PASS — حماية الطفل مقيّدة وعاجلة';

  -- 5) حدّ المعدل: الرابعة لنفس البريد في الساعة، والسادسة لنفس الشبكة
  _ok := false;
  BEGIN
    FOR _i IN 1..4 LOOP
      PERFORM public.public_contact_submit('rate.mail@example.test', 'general', NULL, NULL, 'تجربة الحد ' || _i, 'ar', repeat('b' || _i, 32));
    END LOOP;
  EXCEPTION WHEN SQLSTATE '54000' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حد البريد'; END IF;
  _ok := false;
  BEGIN
    FOR _i IN 1..6 LOOP
      PERFORM public.public_contact_submit('ip' || _i || '@example.test', 'general', NULL, NULL, 'تجربة حد الشبكة', 'ar', repeat('c9', 32));
    END LOOP;
  EXCEPTION WHEN SQLSTATE '54000' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حد الشبكة'; END IF;
  RAISE NOTICE 'PASS — حد المعدل';

  -- 6) مدخل غير صالح مرفوض
  _ok := false;
  BEGIN PERFORM public.public_contact_submit('x@example.test', 'nope', NULL, NULL, 'نص طويل كفاية', 'ar', repeat('d1', 32));
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — فئة غير صالحة'; END IF;
  RAISE NOTICE 'PASS — المدخل غير الصالح مرفوض';

  -- 7) رمز الرد: يُصكّ لرسالة صادرة وتُحفظ تجزئته، والرد يصل إلى محادثته
  _cv := (_r->>'conversation_id')::uuid;
  _notif := public.notify('cc500000-0000-4000-8000-000000000001', 'other', 'رد', 'نص');
  _m := public.cc_message_out(_cv, _notif, 'ردّنا عليك', NULL);
  IF public.cc_reply_mail_token(gen_random_uuid(), public.cc_token_hash('nothing')) THEN
    RAISE EXCEPTION 'FAIL — رمز بلا رسالة';
  END IF;
  IF NOT public.cc_reply_mail_token(_notif, public.cc_token_hash('tok-one')) THEN
    RAISE EXCEPTION 'FAIL — صك الرمز';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cc_reply_tokens WHERE hash = 'tok-one') THEN
    RAISE EXCEPTION 'FAIL — رمز صريح';
  END IF;
  UPDATE public.cc_tickets SET status = 'resolved', resolved_at = now() WHERE conversation_id = _cv;
  _r2 := public.cc_inbound_ingest('pm-1', 'New.Lead@example.test', 'tok-one', 'Re: سؤال', 'شكراً، وصل', ARRAY['receipt.pdf', 'photo.jpg']);
  IF (_r2->>'conversation_id')::uuid <> _cv OR NOT (_r2->>'threaded')::boolean
     OR (SELECT status FROM public.cc_tickets WHERE conversation_id = _cv) <> 'open'
     OR NOT EXISTS (SELECT 1 FROM public.cc_ticket_events e JOIN public.cc_tickets t ON t.id = e.ticket_id
                     WHERE t.conversation_id = _cv AND e.type = 'reopened')
     OR (SELECT attachment_names FROM public.cc_messages WHERE id = (_r2->>'message_id')::uuid) <> ARRAY['receipt.pdf','photo.jpg'] THEN
    RAISE EXCEPTION 'FAIL — الرد في محادثته: %', _r2;
  END IF;
  RAISE NOTICE 'PASS — الرد البريدي يصل إلى محادثته ويعيد فتح التذكرة، والمرفقات أسماء فقط';

  -- 8) التكرار بلا أثر؛ الرمز المجهول والمنتهي مرفوضان
  IF NOT (public.cc_inbound_ingest('pm-1', 'new.lead@example.test', 'tok-one', NULL, 'x')->>'duplicate')::boolean THEN
    RAISE EXCEPTION 'FAIL — التكرار';
  END IF;
  _ok := false;
  BEGIN PERFORM public.cc_inbound_ingest('pm-2', 'new.lead@example.test', 'tok-unknown', NULL, 'x');
  EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — رمز مجهول'; END IF;
  UPDATE public.cc_reply_tokens SET expires_at = now() - INTERVAL '1 minute' WHERE message_id = _m;
  _ok := false;
  BEGIN PERFORM public.cc_inbound_ingest('pm-3', 'new.lead@example.test', 'tok-one', NULL, 'x');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — رمز منتهٍ'; END IF;
  IF EXISTS (SELECT 1 FROM public.cc_messages WHERE provider_message_id IN ('pm-2','pm-3')) THEN
    RAISE EXCEPTION 'FAIL — حُفظ ما رُفض';
  END IF;
  RAISE NOTICE 'PASS — التكرار بلا أثر، والرمز المجهول أو المنتهي مرفوض';

  -- 9) وارد بلا رمز: محادثة جديدة للمرسل
  _r2 := public.cc_inbound_ingest('pm-4', 'member.five@example.test', NULL, 'سؤال جديد', 'مرحباً');
  IF (SELECT contact_id FROM public.cc_conversations WHERE id = (_r2->>'conversation_id')::uuid) <> _member
     OR (_r2->>'threaded')::boolean
     OR NOT (SELECT sender_verified FROM public.cc_messages WHERE id = (_r2->>'message_id')::uuid) THEN
    RAISE EXCEPTION 'FAIL — وارد بلا رمز';
  END IF;
  RAISE NOTICE 'PASS — وارد بلا رمز يفتح محادثة، وبريد العضو المؤكّد مُثبت';

  -- 10) سجل أحداث التذكرة للإضافة فقط
  SELECT id INTO _t FROM public.cc_tickets WHERE conversation_id = _cv;
  _ok := false;
  BEGIN UPDATE public.cc_ticket_events SET type = 'status' WHERE ticket_id = _t; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدّل السجل'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.cc_ticket_events WHERE ticket_id = _t; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف السجل'; END IF;
  RAISE NOTICE 'PASS — cc_ticket_events للإضافة فقط';
END $$;
ROLLBACK;
