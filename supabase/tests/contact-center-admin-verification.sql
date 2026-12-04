-- مركز التواصل، المجموعة ٤: الإدارة، الجدول الزمني، الرد، الكشف، أحداث المزوّد، توثيق النطاق — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc400000-0000-4000-8000-000000000001', 'cc4-admin-a@example.test', now()),
  ('cc400000-0000-4000-8000-000000000002', 'cc4-lk-entry@example.test', now()),
  ('cc400000-0000-4000-8000-000000000003', 'cc4-pk-super@example.test', now()),
  ('cc400000-0000-4000-8000-000000000004', 'cc4-lk-super@example.test', now()),
  ('cc400000-0000-4000-8000-000000000005', 'cc4-lk-viewer@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('cc400000-0000-4000-8000-000000000001', 'admin');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc400000-0000-4000-8000-000000000002', 'data_entry'),
  ('PK', 'cc400000-0000-4000-8000-000000000003', 'supervisor'),
  ('LK', 'cc400000-0000-4000-8000-000000000004', 'supervisor'),
  ('LK', 'cc400000-0000-4000-8000-000000000005', 'viewer');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _guest UUID; _r JSONB; _ok BOOLEAN;
        _n INTEGER; _email TEXT; _i INTEGER; _bad TEXT;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('d4', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc4');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc4', 'ord_cc4', 'cus_cc4', NULL,
                                      'Guest.Four@example.test', 25, _cur, now());
  SELECT contact_id INTO _guest FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text;
  IF _guest IS NULL THEN RAISE EXCEPTION 'FAIL — جهة الضيف'; END IF;

  -- 1) الجدول الزمني لفريق LK: الدفع ظاهر، والبريد مقنّع، ولا معرّف طفل
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000005');
  _r := public.cc_contact_timeline(_guest);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'items') x WHERE x->>'type' = 'payment' AND x->>'source' = 'guest')
     OR _r::text ILIKE '%guest.four%' OR _r::text ~* 'orphan|child' THEN
    RAISE EXCEPTION 'FAIL — الجدول الزمني: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الجدول الزمني بالدفع، والبريد مقنّع';

  -- 2) المطّلع لا يرد ولا يكتب ملاحظة ولا يكشف
  _ok := false;
  BEGIN PERFORM public.cc_note_add(_guest, 'ملاحظة'); EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مطّلع كتب ملاحظة'; END IF;
  _ok := false;
  BEGIN PERFORM public.cc_contact_reveal(_guest, 'سبب الاختبار'); EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مطّلع كشف بريداً'; END IF;
  RAISE NOTICE 'PASS — المطّلع يقرأ فقط';

  -- 3) فريق دولة أخرى: not_found في كل دالة، كالمعدومة
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000003');
  FOR _i IN 1..4 LOOP
    _ok := false;
    BEGIN
      CASE _i
        WHEN 1 THEN PERFORM public.cc_contact_timeline(_guest);
        WHEN 2 THEN PERFORM public.cc_note_add(_guest, 'ملاحظة');
        WHEN 3 THEN PERFORM public.cc_reply_send(_guest, 'reply_received');
        ELSE PERFORM public.cc_contact_reveal(_guest, 'سبب الاختبار');
      END CASE;
    EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := SQLERRM = 'not_found'; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — PK وصل إلى جهة LK (%)', _i; END IF;
  END LOOP;
  _ok := false;
  BEGIN PERFORM public.cc_contact_timeline(gen_random_uuid()); EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := SQLERRM = 'not_found'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المعدومة تختلف'; END IF;
  RAISE NOTICE 'PASS — جهة دولة أخرى تعطي not_found كالمعدومة';

  -- 4) مدخل بيانات LK: ملاحظة ورد عبر البوابة، والرد مدقَّق، والملاحظة لا تصير رسالة
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000002');
  PERFORM public.cc_note_add(_guest, 'اتصل يسأل NOTECC4');
  _r := public.cc_reply_send(_guest, 'claim_help');
  IF _r->>'state' <> 'pending' THEN RAISE EXCEPTION 'FAIL — الرد: %', _r; END IF;
  RESET ROLE;
  IF (SELECT row(purpose, entity, lower(recipient_email) = 'guest.four@example.test')::text FROM public.notifications WHERE id = (_r->>'id')::uuid)
       <> '(service,cc_reply,t)' THEN
    RAISE EXCEPTION 'FAIL — صف الرد';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE body ILIKE '%NOTECC4%' OR title ILIKE '%NOTECC4%') THEN
    RAISE EXCEPTION 'FAIL — ملاحظة صارت رسالة';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'reply' AND contact_id = _guest)
     OR NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'note' AND contact_id = _guest) THEN
    RAISE EXCEPTION 'FAIL — تدقيق الرد والملاحظة';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM public.cc_reply_send(_guest, 'reply_received');
  PERFORM public.cc_reply_send(_guest, 'payment_confirmed');
  _ok := false;
  BEGIN PERFORM public.cc_reply_send(_guest, 'reply_received'); EXCEPTION WHEN SQLSTATE '54000' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حد الردود اليومي'; END IF;
  _ok := false;
  BEGIN PERFORM public.cc_reply_send(_guest, 'nope'); EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قالب مجهول'; END IF;
  _r := public.cc_contact_timeline(_guest);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'items') x WHERE x->>'type' = 'note')
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'items') x
                     WHERE x->>'type' = 'message' AND x->>'title' IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — الملاحظة والرسالة في الجدول: %', _r;
  END IF;
  RAISE NOTICE 'PASS — رد من قالب خدمة عبر البوابة، مدقَّق ومحدود، والملاحظة داخلية';

  -- 5) كشف البريد: مشرف LK بجلسة قوية، مدقَّق بالهاش، ويتوقف عند الحد اليومي
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000004');
  _ok := false;
  BEGIN PERFORM public.cc_contact_reveal(_guest, 'x'); EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كشف بلا سبب'; END IF;
  _email := public.cc_contact_reveal(_guest, 'تأكيد عنوان لإرسال إيصال');
  IF lower(_email) <> 'guest.four@example.test' THEN RAISE EXCEPTION 'FAIL — الكشف: %', _email; END IF;
  FOR _i IN 2..public.cc_reveal_daily_cap() LOOP
    PERFORM public.cc_contact_reveal(_guest, 'تأكيد عنوان لإرسال إيصال');
  END LOOP;
  _ok := false;
  BEGIN PERFORM public.cc_contact_reveal(_guest, 'تأكيد عنوان لإرسال إيصال');
  EXCEPTION WHEN SQLSTATE '54000' THEN _ok := SQLERRM = 'reveal_cap'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حد الكشف'; END IF;
  RESET ROLE;
  SELECT count(*) INTO _n FROM public.cc_audit
   WHERE action = 'reveal' AND contact_id = _guest AND detail->>'email_hash' = public.cc_email_hash('guest.four@example.test');
  IF _n <> public.cc_reveal_daily_cap() OR EXISTS (SELECT 1 FROM public.cc_audit WHERE detail::text ILIKE '%guest.four%') THEN
    RAISE EXCEPTION 'FAIL — تدقيق الكشف (%)', _n;
  END IF;
  RAISE NOTICE 'PASS — الكشف مدقَّق بالهاش ومحدود يومياً';

  -- 6) أحداث المزوّد: لدور الخدمة وحده، والارتداد الصلب يمنع الإرسال التالي، ومرة واحدة
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000001');
  _ok := false;
  BEGIN PERFORM public.cc_provider_event('lovable', 'ev1', 'hard_bounce', 'guest.four@example.test');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشرف استدعى حدث المزوّد'; END IF;
  RESET ROLE;
  _r := public.cc_provider_event('lovable', 'ev_soft', 'soft_bounce', 'guest.four@example.test');
  IF public.comm_can_send(_guest, 'email', 'service') <> 'ok' THEN RAISE EXCEPTION 'FAIL — المؤقت أوقف'; END IF;
  _r := public.cc_provider_event('lovable', 'ev_hard', 'hard_bounce', 'GUEST.four@example.test');
  IF NOT (_r->>'suppressed')::boolean OR public.comm_can_send(_guest, 'email', 'service') <> 'suppressed' THEN
    RAISE EXCEPTION 'FAIL — الارتداد الصلب: % %', _r, public.comm_can_send(_guest, 'email', 'service');
  END IF;
  _r := public.cc_provider_event('lovable', 'ev_hard', 'hard_bounce', 'guest.four@example.test');
  IF NOT (_r->>'duplicate')::boolean THEN RAISE EXCEPTION 'FAIL — تكرار الحدث'; END IF;
  PERFORM public.cc_provider_event('lovable', 'ev_c', 'complaint', 'cc4-lk-viewer@example.test');
  IF NOT EXISTS (SELECT 1 FROM public.cc_suppressions WHERE reason = 'complaint' AND source = 'provider'
                  AND address_hash = public.cc_email_hash('cc4-lk-viewer@example.test')) THEN
    RAISE EXCEPTION 'FAIL — الشكوى';
  END IF;
  RAISE NOTICE 'PASS — الارتداد والشكوى يضيفان إيقافاً، والحدث يُحتسب مرة';

  -- 7) توثيق النطاق: مشرف فقط، للإضافة فقط
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000004');
  _ok := false;
  BEGIN PERFORM public.admin_email_auth_set('spf', 'mail.example.org', 'confirmed', 'فحصت السجل');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشرف دولة أكّد SPF'; END IF;
  PERFORM pg_temp.as_user('cc400000-0000-4000-8000-000000000001');
  PERFORM public.admin_email_auth_set('spf', 'mail.example.org', 'confirmed', 'فحصت السجل بأداة DNS');
  PERFORM public.admin_email_auth_set('dkim', 'mail.example.org', 'confirmed', 'المفتاح منشور');
  PERFORM public.admin_email_auth_set('dkim', 'mail.example.org', 'revoked', 'المفتاح تغيّر');
  _r := public.admin_email_auth_overview();
  IF jsonb_array_length(_r) <> 2
     OR (SELECT x->>'state' FROM jsonb_array_elements(_r) x WHERE x->>'record' = 'dkim') <> 'revoked' THEN
    RAISE EXCEPTION 'FAIL — نظرة التوثيق: %', _r;
  END IF;
  RESET ROLE;
  _ok := false;
  BEGIN DELETE FROM public.cc_email_auth_checks; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حذف من سجل التوثيق'; END IF;
  _ok := false;
  BEGIN UPDATE public.cc_notes SET body = 'x'; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعديل ملاحظة'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'email_auth_confirmed') THEN
    RAISE EXCEPTION 'FAIL — تدقيق التوثيق';
  END IF;
  RAISE NOTICE 'PASS — تأكيدات SPF وDKIM وDMARC للمشرف، مدقَّقة وللإضافة فقط';

  -- 8) لا كتابة في notifications خارج البوابة
  SELECT string_agg(p.proname, ', ') INTO _bad
    FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prokind IN ('f','p')
     AND pg_get_functiondef(p.oid) ~* 'insert\s+into\s+(public\.)?notifications\M'
     AND p.proname <> ALL (public.cc_notification_writers());
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — كتابة خارج البوابة: %', _bad; END IF;
  RAISE NOTICE 'PASS — الرد الفردي لا يكتب خارج البوابة';
END $$;
ROLLBACK;
