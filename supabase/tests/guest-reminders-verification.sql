-- الدعم بلا حساب، المرحلة ٣: تذكيرا التسجيل، والحدّ، والإيقاف، والحجب، و/claim
\set ON_ERROR_STOP on
BEGIN;
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a7b00000-0000-4000-8000-000000000001', 'claimer@example.test', now());
INSERT INTO auth.users (id, email) VALUES ('a7b00000-0000-4000-8000-000000000009', 'author@example.test');
INSERT INTO public.offices (id, name, country_code) VALUES
  ('a7b00000-0000-4000-8000-0000000000f1', 'مكتب تجريبي', 'LK');

DO $$
DECLARE
  _cur TEXT := public.unified_currency();
  _g UUID; _g2 UUID; _g3 UUID; _n INTEGER; _ok BOOLEAN; _id UUID; _role TEXT;
  _h TEXT := repeat('d1', 32);
  _stop TEXT := repeat('e1', 32);
BEGIN
  -- لا ينادي الدوالّ الجديدة مجهولٌ ولا مستخدم
  FOREACH _role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _role);
      PERFORM public.guest_mail_stop(_stop);
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % أوقف التذكيرات مباشرةً', _role; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _role);
      PERFORM public.guest_claim_resolve(_h);
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % حلّ رمزاً مباشرةً', _role; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _role);
      PERFORM 1 FROM public.guest_mail_optouts;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ قائمة الإيقاف', _role; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — التذكيرات والإيقاف والحلّ للخادم وحده';

  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', _h, NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_r1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_r1', 'ord_r1', 'cus_r1', NULL, 'payer7@example.test', 25, _cur, now());

  -- /claim: الرمز وحده يدلّ على الدعم، ولا شيء لرمزٍ مجهول أو مستعمل أو منتهٍ
  IF public.guest_claim_resolve(_h) IS DISTINCT FROM _g THEN RAISE EXCEPTION 'FAIL — حلّ الرمز'; END IF;
  IF public.guest_claim_resolve(repeat('0', 64)) IS NOT NULL OR public.guest_claim_resolve('x') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — رمزٌ مجهول دلّ على دعم';
  END IF;
  UPDATE public.guest_claim_tokens SET attempts = 5 WHERE token_hash = _h;
  IF public.guest_claim_resolve(_h) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — رمزٌ مقفل دلّ على دعم'; END IF;
  UPDATE public.guest_claim_tokens SET attempts = 0, expires_at = now() - interval '1 minute' WHERE token_hash = _h;
  IF public.guest_claim_resolve(_h) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — رمزٌ منتهٍ دلّ على دعم'; END IF;
  UPDATE public.guest_claim_tokens SET expires_at = now() + interval '1 day' WHERE token_hash = _h;
  RAISE NOTICE 'PASS — /claim يعرف الدعم من رمزٍ صالحٍ وحده';

  -- أثناء الحجب لا يُستهلك تذكير
  UPDATE public.guest_supports SET paid_at = now() - interval '8 days' WHERE id = _g;
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  IF public.guest_enqueue_reminders() <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ أثناء حجب البريد'; END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;

  -- اليوم السابع: رابطٌ بلا رمز، بلا طفل، ومرّةً واحدة
  _n := public.guest_enqueue_reminders();
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — تذكير اليوم السابع: %', _n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                  WHERE entity_id = _g AND guest_mail = 'day7' AND link = '/claim'
                    AND user_id IS NULL AND recipient_email = 'payer7@example.test'
                    AND body NOT LIKE '%#t=%' AND body NOT LIKE '%—%') THEN
    RAISE EXCEPTION 'FAIL — صيغة تذكير اليوم السابع';
  END IF;
  IF public.guest_enqueue_reminders() <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ مكرّر'; END IF;

  -- أوّل تقريرٍ منشور في دولة الدعم بعد الدفع؛ مسودّةٌ أو تقريرٌ قبل الدفع لا يكفي
  INSERT INTO public.office_reports (office_id, author_id, title, status, published_at)
  VALUES ('a7b00000-0000-4000-8000-0000000000f1', 'a7b00000-0000-4000-8000-000000000009', 'تقرير قديم', 'published', now() - interval '9 days'),
         ('a7b00000-0000-4000-8000-0000000000f1', 'a7b00000-0000-4000-8000-000000000009', 'مسودّة', 'draft', NULL);
  IF public.guest_enqueue_reminders() <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ بلا تقريرٍ جديد'; END IF;
  INSERT INTO public.office_reports (office_id, author_id, title, status, published_at)
  VALUES ('a7b00000-0000-4000-8000-0000000000f1', 'a7b00000-0000-4000-8000-000000000009', 'تقرير الميدان', 'published', now());
  IF public.guest_enqueue_reminders() <> 1 THEN RAISE EXCEPTION 'FAIL — تذكير أوّل تقرير'; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _g AND user_id IS NULL) <> 3 THEN
    RAISE EXCEPTION 'FAIL — مجموع رسائل الدعم';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND body LIKE '%تقرير الميدان%') THEN
    RAISE EXCEPTION 'FAIL — محتوى التقرير في البريد';
  END IF;
  RAISE NOTICE 'PASS — الإيصال وتذكيران، مرّةً لكلٍّ، بلا محتوى ولا رمز في الطابور';

  -- الحدّ: ثلاث رسائل لكلّ دعم ولو استحقّ تذكيران
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('d2', 32), NULL);
  PERFORM public.attach_guest_checkout(_g2, 'creem', 'ch_r2');
  PERFORM public.record_guest_payment(_g2, 'creem', 'ch_r2', 'ord_r2', 'cus_r2', NULL, 'cap@example.test', 30, _cur, now());
  -- إيصالٌ بلا رقم لا يُنتج نصّاً فارغاً (NULL) في البريد
  UPDATE public.guest_supports SET paid_at = now() - interval '8 days', receipt_no = NULL WHERE id = _g2;
  INSERT INTO public.notifications (user_id, recipient_email, kind, title, entity, entity_id)
  VALUES (NULL, 'cap@example.test', 'other', 'سابقة', 'guest_support', _g2);
  _n := public.guest_enqueue_reminders();
  IF _n <> 1
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _g2 AND user_id IS NULL) <> 3 THEN
    RAISE EXCEPTION 'FAIL — تجاوز حدّ الرسائل الثلاث';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g2 AND guest_mail IS NOT NULL
                AND (body IS NULL OR body NOT LIKE '%إيصال -%')) THEN
    RAISE EXCEPTION 'FAIL — تذكيرٌ بلا رقم إيصال صار نصّه فارغاً';
  END IF;
  RAISE NOTICE 'PASS — لا يتجاوز الدعم ثلاث رسائل';

  -- المربوط ومن تجاوز ثلاثة وعشرين يوماً لا تذكير له
  _g3 := public.create_guest_support('in_kind', 'country', 'LK', 40, _cur, 'LK', repeat('d3', 32), NULL);
  PERFORM public.attach_guest_checkout(_g3, 'creem', 'ch_r3');
  PERFORM public.record_guest_payment(_g3, 'creem', 'ch_r3', 'ord_r3', 'cus_r3', NULL, 'old@example.test', 40, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '24 days' WHERE id = _g3;
  _n := public.guest_enqueue_reminders();
  IF _n <> 0 OR EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g3 AND guest_mail IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — تذكيرٌ بعد انقضاء مهلته';
  END IF;
  RAISE NOTICE 'PASS — لا تذكير بعد ثلاثة وعشرين يوماً';

  -- الإيقاف: رمزٌ يُصكّ لرسالةٍ في مهلة الإرسال، ثم يوقف ما ينتظر لهذا البريد وما بعده
  UPDATE public.notifications SET email_claimed_at = now()
   WHERE entity_id = _g2 AND guest_mail IS NOT NULL RETURNING id INTO _id;
  IF public.guest_mail_stop_token(gen_random_uuid(), _stop) THEN RAISE EXCEPTION 'FAIL — رمز إيقافٍ لإشعارٍ مجهول'; END IF;
  IF NOT public.guest_mail_stop_token(_id, _stop) THEN RAISE EXCEPTION 'FAIL — صكّ رمز الإيقاف'; END IF;
  IF public.guest_mail_stop(repeat('f', 64)) THEN RAISE EXCEPTION 'FAIL — إيقافٌ برمزٍ مجهول'; END IF;
  IF NOT public.guest_mail_stop(_stop) THEN RAISE EXCEPTION 'FAIL — الإيقاف'; END IF;
  IF EXISTS (SELECT 1 FROM public.notifications
              WHERE recipient_email = 'cap@example.test' AND guest_mail IS NOT NULL AND email_state = 'pending') THEN
    RAISE EXCEPTION 'FAIL — تذكيرٌ بقي في الطابور بعد الإيقاف';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.guest_mail_optouts WHERE email = 'cap@example.test') THEN
    RAISE EXCEPTION 'FAIL — البريد لم يُسجَّل موقوفاً';
  END IF;
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('d4', 32), NULL);
  PERFORM public.attach_guest_checkout(_g2, 'creem', 'ch_r4');
  PERFORM public.record_guest_payment(_g2, 'creem', 'ch_r4', 'ord_r4', 'cus_r4', NULL, 'Cap@Example.test', 30, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '8 days' WHERE id = _g2;
  IF public.guest_enqueue_reminders() <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ لبريدٍ أوقفه'; END IF;
  RAISE NOTICE 'PASS — الإيقاف يشمل ما ينتظر وكلّ دعمٍ لاحق لهذا البريد';

  -- المربوط لا تذكير له
  UPDATE public.guest_supports SET status = 'claimed', claimed_by = 'a7b00000-0000-4000-8000-000000000001',
         claimed_at = now(), paid_at = now() - interval '8 days'
   WHERE id = _g3;
  IF public.guest_enqueue_reminders() <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ لدعمٍ مربوط'; END IF;
  RAISE NOTICE 'PASS — الدعم المربوط لا يُذكَّر';
END $$;
DO $$ BEGIN RAISE NOTICE '── جميع فحوص تذكيرات الضيف اجتازت ──'; END $$;
ROLLBACK;
