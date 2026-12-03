-- مركز التواصل، المجموعة ٣: بوابة الإرسال الواحدة — إثبات
\set ON_ERROR_STOP on
BEGIN;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc300000-0000-4000-8000-000000000001', 'cc3-admin-a@example.test', now()),
  ('cc300000-0000-4000-8000-000000000002', 'cc3-admin-b@example.test', now()),
  ('cc300000-0000-4000-8000-000000000003', 'cc3-member@example.test', now()),
  ('cc300000-0000-4000-8000-000000000004', 'cc3-bounce@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc300000-0000-4000-8000-000000000001', 'admin'),
  ('cc300000-0000-4000-8000-000000000002', 'admin');

DO $$
DECLARE _r JSONB; _n INTEGER; _c UUID; _b UUID; _lead UUID; _id UUID; _bad TEXT;
        _m UUID := 'cc300000-0000-4000-8000-000000000003';
BEGIN
  _c := public.cc_member_contact(_m);
  _b := public.cc_member_contact('cc300000-0000-4000-8000-000000000004');

  -- 1) لا كتابة في notifications إلا من دوال القائمة
  SELECT string_agg(p.proname, ', ') INTO _bad
    FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prokind IN ('f','p')
     AND pg_get_functiondef(p.oid) ~* 'insert\s+into\s+(public\.)?notifications\M'
     AND p.proname <> ALL (public.cc_notification_writers());
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — كتابة خارج البوابة: %', _bad; END IF;
  RAISE NOTICE 'PASS — لا كتابة في notifications خارج البوابة';

  -- 2) كل صف يحمل جهة، والقيد قائم
  IF EXISTS (SELECT 1 FROM public.notifications WHERE user_id IS NULL AND contact_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL — صف بلا جهة';
  END IF;
  BEGIN
    INSERT INTO public.notifications (title, recipient_email, contact_id) VALUES ('x', NULL, NULL);
    RAISE EXCEPTION 'FAIL — قبل صفاً بلا مستلم';
  EXCEPTION WHEN check_violation THEN NULL; END;
  _id := public.notify(_m, 'welcome', 'مرحباً');
  IF (SELECT contact_id FROM public.notifications WHERE id = _id) IS DISTINCT FROM _c
     OR (SELECT purpose FROM public.notifications WHERE id = _id) <> 'service' THEN
    RAISE EXCEPTION 'FAIL — notify لم يملأ الجهة والغرض';
  END IF;
  RAISE NOTICE 'PASS — الجهة والغرض يُملآن، والقيد قائم';

  -- 3) الغرض الإلزامي يمر، والتبرع بلا موافقة يُمنع
  IF public.comm_can_send(_c, 'email', 'transactional') <> 'ok'
     OR public.comm_can_send(_c, 'email', 'fundraising') <> 'no_consent'
     OR public.comm_can_send(_c, 'sms', 'service') <> 'channel_unavailable' THEN
    RAISE EXCEPTION 'FAIL — البوابة الأساسية';
  END IF;
  RAISE NOTICE 'PASS — الموافقة الصريحة شرط لجمع التبرع';

  -- 4) الإيقاف الكامل يغلب دائماً، حتى التعاملي
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  IF public.comm_can_send(_c, 'email', 'transactional') <> 'platform_hold' THEN
    RAISE EXCEPTION 'FAIL — الإيقاف لم يغلب';
  END IF;
  _r := public.cc_enqueue(_c, 'service', 'other', 'أثناء الإيقاف');
  IF _r->>'state' <> 'skipped' OR _r->>'reason' <> 'platform_hold' THEN
    RAISE EXCEPTION 'FAIL — الإدراج أثناء الإيقاف: %', _r;
  END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  RAISE NOTICE 'PASS — إيقاف البريد يغلب';

  -- 5) إيقاف العضو يمنع غير التعاملي، والارتداد يمنع الكل
  UPDATE public.notification_prefs SET email_enabled = false WHERE user_id = _m;
  IF public.comm_can_send(_c, 'email', 'impact') NOT IN ('user_unsubscribed','opted_out')
     OR public.comm_can_send(_c, 'email', 'transactional') <> 'ok' THEN
    RAISE EXCEPTION 'FAIL — إيقاف العضو';
  END IF;
  UPDATE public.notification_prefs SET email_enabled = true WHERE user_id = _m;
  INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
  VALUES (public.cc_email_hash('cc3-bounce@example.test'), 'email', 'all', 'hard_bounce', 'provider');
  IF public.comm_can_send(_b, 'email', 'transactional') <> 'suppressed' THEN
    RAISE EXCEPTION 'FAIL — الارتداد الصلب لم يمنع';
  END IF;
  RAISE NOTICE 'PASS — إيقاف العضو يمنع غير التعاملي، والارتداد يمنع الكل';

  -- 6) سقف جمع التبرع: اثنتان في ٣٠ يوماً
  INSERT INTO public.cc_consent_texts (purpose, channel, version, body_ar, body_en, created_by, approved_by, approved_at)
  VALUES ('fundraising', 'email', 1, 'أوافق على دعوات الدعم', 'I agree to appeals',
          'cc300000-0000-4000-8000-000000000001', 'cc300000-0000-4000-8000-000000000002', now());
  INSERT INTO public.cc_consent_events (contact_id, channel, purpose, action, basis, text_version, source)
  VALUES (_c, 'email', 'fundraising', 'grant', 'consent', 1, 'member');
  FOR _n IN 1..2 LOOP
    _r := public.cc_enqueue(_c, 'fundraising', 'other', 'دعوة ' || _n);
    IF _r->>'state' <> 'pending' THEN RAISE EXCEPTION 'FAIL — دعوة %: %', _n, _r; END IF;
  END LOOP;
  _r := public.cc_enqueue(_c, 'fundraising', 'other', 'دعوة ٣');
  IF _r->>'reason' <> 'cap_fundraising' THEN RAISE EXCEPTION 'FAIL — سقف التبرع: %', _r; END IF;
  RAISE NOTICE 'PASS — سقف جمع التبرع رسالتان في ٣٠ يوماً';

  -- 7) سقف الشهر: ست رسائل غير تعاملية (اثنتان سبقتا)
  FOR _n IN 1..4 LOOP PERFORM public.cc_enqueue(_c, 'impact', 'other', 'أثر ' || _n); END LOOP;
  _r := public.cc_enqueue(_c, 'impact', 'other', 'أثر ٥');
  IF _r->>'reason' <> 'cap_monthly' THEN RAISE EXCEPTION 'FAIL — سقف الشهر: %', _r; END IF;
  IF public.comm_can_send(_c, 'email', 'service') <> 'ok' THEN
    RAISE EXCEPTION 'FAIL — الرد الفردي حُسب في السقف';
  END IF;
  RAISE NOTICE 'PASS — ست رسائل غير تعاملية في الشهر، والرد الفردي خارج السقف';

  -- 8) مستوى الإفصاح يفشل مغلقاً
  IF public.cc_recipient_level(_c) <> 'member' THEN RAISE EXCEPTION 'FAIL — مستوى العضو'; END IF;
  BEGIN
    PERFORM public.cc_enqueue(_c, 'impact', 'other', 'طفلك', _min_level => 'authorized_sponsor');
    RAISE EXCEPTION 'FAIL — قالب الطفل وصل لعضو';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  _lead := public.cc_notification_contact(NULL, 'cc3-lead@example.test', NULL, NULL);
  IF public.cc_recipient_level(_lead) <> 'anonymous' THEN RAISE EXCEPTION 'FAIL — مستوى المهتم'; END IF;
  BEGIN
    PERFORM public.cc_enqueue(_lead, 'service', 'other', 'إيصال', _min_level => 'guest_unclaimed',
                              _email => 'cc3-lead@example.test');
    RAISE EXCEPTION 'FAIL — قالب الضيف وصل لمهتم';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.cc_level_allows('authorized_sponsor', 'authorized_sponsor', 'fundraising')
     OR public.cc_level_allows('partner', 'member', 'service')
     OR NOT public.cc_level_allows('staff', 'member', 'service') THEN
    RAISE EXCEPTION 'FAIL — جدول المستويات';
  END IF;
  RAISE NOTICE 'PASS — القالب الذي يحتاج أكثر من مستوى المستلم يفشل';

  -- 9) جهة بلا حساب: العنوان يجب أن يطابق الهاش، والتكرار بالمفتاح يُطرح
  BEGIN
    PERFORM public.cc_enqueue(_lead, 'service', 'other', 'رد', _email => 'other@example.test');
    RAISE EXCEPTION 'FAIL — عنوان غير مطابق';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  _r := public.cc_enqueue(_lead, 'service', 'other', 'رد', _email => 'cc3-lead@example.test', _dedupe => 'r1');
  IF _r->>'state' <> 'pending' THEN RAISE EXCEPTION 'FAIL — رد للمهتم: %', _r; END IF;
  _r := public.cc_enqueue(_lead, 'service', 'other', 'رد', _email => 'cc3-lead@example.test', _dedupe => 'r1');
  IF _r->>'state' <> 'duplicate' THEN RAISE EXCEPTION 'FAIL — التكرار: %', _r; END IF;
  RAISE NOTICE 'PASS — العنوان يطابق الهاش، والتكرار يُطرح';

  -- 10) البوابة عند السحب: سحب الموافقة بعد الإدراج يمنع الإرسال
  UPDATE public.notifications SET email_state = 'sent'
   WHERE email_state = 'pending' AND contact_id IS DISTINCT FROM _c;
  INSERT INTO public.cc_consent_events (contact_id, channel, purpose, action, basis, source)
  VALUES (_c, 'email', 'fundraising', 'withdraw', 'consent', 'member');
  PERFORM 1 FROM public.claim_email_batch(100, 300, 5);
  IF EXISTS (SELECT 1 FROM public.notifications WHERE contact_id = _c AND purpose = 'fundraising'
                AND email_state = 'pending')
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE contact_id = _c AND purpose = 'fundraising'
                     AND email_skip_reason = 'consent_withdrawn') THEN
    RAISE EXCEPTION 'FAIL — البوابة عند السحب';
  END IF;
  RAISE NOTICE 'PASS — البوابة تُفحص مرة ثانية عند السحب';

  -- 11) الإيقاف عند السحب يكنس المعلّق كله
  PERFORM public.cc_enqueue(_c, 'transactional', 'payment_succeeded', 'إيصال');
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SELECT count(*) INTO _n FROM public.claim_email_batch(100, 300, 5);
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — خرج شيء أثناء الإيقاف'; END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  RAISE NOTICE 'PASS — الإيقاف يغلب عند السحب';
END $$;

ROLLBACK;
