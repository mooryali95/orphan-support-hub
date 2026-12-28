-- الدعم بلا حساب: لا قراءة لغير الخادم، والمطالبة برمزٍ وبريدٍ مؤكَّدٍ مطابق — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a7a00000-0000-4000-8000-000000000001', 'payer@example.test', now()),
  ('a7a00000-0000-4000-8000-000000000002', 'other@example.test', now()),
  ('a7a00000-0000-4000-8000-000000000003', 'unconfirmed@example.test', NULL);
UPDATE public.countries SET status = 'active' WHERE code = 'LK';

DO $$
DECLARE
  _g UUID; _g2 UUID; _r JSONB; _ok BOOLEAN; _n INTEGER; _roles TEXT;
  _h TEXT := repeat('a', 64);
  _h2 TEXT := repeat('b', 64);
  _cur TEXT := public.unified_currency();
BEGIN
  -- لا يقرأ الجدولين مجهولٌ ولا مستخدم، ولا ينادي الإنشاءَ غيرُ الخادم
  FOREACH _cur IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _cur);
      PERFORM 1 FROM public.guest_supports;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ guest_supports', _cur; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _cur);
      PERFORM 1 FROM public.guest_claim_tokens;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ guest_claim_tokens', _cur; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _cur);
      PERFORM public.create_guest_support('in_kind', 'country', 'LK', 10, 'USD', 'LK', repeat('c', 64), NULL);
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % أنشأ دعم ضيف', _cur; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _cur);
      PERFORM public.public_guest_receipt(gen_random_uuid(), _h);
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ إيصال ضيف مباشرة', _cur; END IF;
  END LOOP;
  _cur := public.unified_currency();
  RAISE NOTICE 'PASS — لا قراءة ولا إنشاء لغير الخادم';

  -- الطفل بعينه مرحلةٌ لاحقة، وما فوق الحدّ يحتاج حساباً
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'orphan', gen_random_uuid()::text, 10, _cur, 'LK', _h, NULL);
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'guest_child_not_supported'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ضيفٌ كفل طفلاً بعينه'; END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'country', 'LK', public.guest_amount_cap() + 1, _cur, 'LK', _h, NULL);
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'guest_amount_cap'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تجاوز حدّ مبلغ الضيف'; END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'country', 'LK', public.guest_amount_cap(_cur) + 1, _cur, 'LK', _h, NULL);
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'guest_amount_cap'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تجاوز حدّ مبلغ الضيف بعملته'; END IF;
  IF public.guest_amount_cap('PKR') <= 1000 OR public.guest_amount_cap('ZZZ') <> 1000 THEN
    RAISE EXCEPTION 'FAIL — حدّ الضيف لا يتبع العملة';
  END IF;
  RAISE NOTICE 'PASS — لا كفالة طفل للضيف ولا مبلغ فوق الحدّ';

  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', _h, 'iphash');
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_1');

  -- قبل الدفع لا مطالبة
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'not_paid' THEN RAISE EXCEPTION 'FAIL — مطالبة قبل الدفع: %', _r; END IF;
  IF public.guest_claim_target(_h)->>'code' <> 'not_paid' THEN RAISE EXCEPTION 'FAIL — بريدٌ قبل الدفع'; END IF;

  -- الدفع من الـwebhook: ذرّيّ والإعادة بلا أثر
  _r := public.record_guest_payment(_g, 'creem', 'ch_1', 'ord_1', 'cus_1', NULL, ' Payer@Example.TEST ', 25, _cur, now());
  IF _r->>'outcome' <> 'recorded' OR _r->>'receipt_no' IS NULL THEN RAISE EXCEPTION 'FAIL — تسجيل الدفع: %', _r; END IF;
  IF public.record_guest_payment(_g, 'creem', 'ch_1', 'ord_1', 'cus_1', NULL, 'x@y.z', 25, _cur, now())->>'outcome' <> 'replay'
     OR (SELECT payer_email FROM public.guest_supports WHERE id = _g) <> 'payer@example.test' THEN
    RAISE EXCEPTION 'FAIL — الإعادة غيّرت الدفع';
  END IF;
  _r := public.public_guest_receipt(_g, _h);
  IF _r->>'email_hint' <> 'p•••@example.test' OR NOT (_r->>'claimable')::boolean OR _r ? 'orphan_id' THEN
    RAISE EXCEPTION 'FAIL — الإيصال العامّ: %', _r;
  END IF;
  IF public.public_guest_receipt(_g, _h2) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — إيصالٌ بلا رمزه'; END IF;
  RAISE NOTICE 'PASS — الدفع يُسجَّل مرّةً بالبريد من المزوّد، والإيصال بالرمز وحده';

  -- بريدٌ آخر وبريدٌ غير مؤكَّد يُرفضان ويُحسبان محاولات
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000002","role":"authenticated"}';
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'email_mismatch' THEN RAISE EXCEPTION 'FAIL — بريدٌ آخر: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000003","role":"authenticated"}';
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'email_unconfirmed' THEN RAISE EXCEPTION 'FAIL — بريدٌ غير مؤكَّد: %', _r; END IF;
  IF (SELECT attempts FROM public.guest_claim_tokens WHERE token_hash = _h) <> 2 THEN
    RAISE EXCEPTION 'FAIL — المحاولات لم تُحسب';
  END IF;
  RAISE NOTICE 'PASS — لا ربط ببريدٍ آخر ولا ببريدٍ غير مؤكَّد';

  -- المطابق يربط مرّةً واحدة، ويصير تعهّداً باسمه، ويصله إشعار الأمان
  SELECT string_agg(role::text, ',' ORDER BY role) INTO _roles FROM public.user_roles
   WHERE user_id = 'a7a00000-0000-4000-8000-000000000001';
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(_h);
  IF NOT (_r->>'ok')::boolean THEN RESET ROLE; RAISE EXCEPTION 'FAIL — المطالبة المطابقة: %', _r; END IF;
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'used' THEN RAISE EXCEPTION 'FAIL — الرمز استُعمل مرّتين: %', _r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.support_pledges p JOIN public.guest_supports g ON g.pledge_id = p.id
                  WHERE g.id = _g AND p.supporter_id = 'a7a00000-0000-4000-8000-000000000001'
                    AND g.status = 'claimed' AND p.amount = 25) THEN
    RAISE EXCEPTION 'FAIL — لم يُنشأ التعهّد باسم صاحبه';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'a7a00000-0000-4000-8000-000000000001'
                  AND entity = 'guest_support' AND entity_id = _g) THEN
    RAISE EXCEPTION 'FAIL — لا إشعار أمان بعد الربط';
  END IF;
  IF (SELECT string_agg(role::text, ',' ORDER BY role) FROM public.user_roles
       WHERE user_id = 'a7a00000-0000-4000-8000-000000000001') IS DISTINCT FROM _roles
     OR EXISTS (SELECT 1 FROM public.country_staff WHERE user_id = 'a7a00000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL — الربط منح دوراً';
  END IF;
  RAISE NOTICE 'PASS — الربط مرّةً واحدة، بلا دور، مع إشعار أمان';

  -- الردّ يُلغي التعهّد المربوط
  PERFORM public.mark_guest_payment(_g, 'refunded');
  IF (SELECT p.status FROM public.support_pledges p JOIN public.guest_supports g ON g.pledge_id = p.id WHERE g.id = _g) <> 'cancelled' THEN
    RAISE EXCEPTION 'FAIL — الردّ لم يُلغِ التعهّد';
  END IF;

  -- منتهي الصلاحية يُرفض، وخمسُ محاولاتٍ تُقفل الرمز
  _g2 := public.create_guest_support('qualification', 'country', 'LK', 10, _cur, 'LK', _h2, NULL);
  PERFORM public.record_guest_payment(_g2, 'creem', 'ch_2', 'ord_2', NULL, NULL, 'payer@example.test', 10, _cur, now());
  UPDATE public.guest_claim_tokens SET expires_at = now() - interval '1 second' WHERE token_hash = _h2;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(_h2);
  RESET ROLE;
  IF _r->>'code' <> 'expired' THEN RAISE EXCEPTION 'FAIL — رمزٌ منتهٍ: %', _r; END IF;
  UPDATE public.guest_claim_tokens SET expires_at = now() + interval '1 day', attempts = 5 WHERE token_hash = _h2;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(_h2);
  RESET ROLE;
  IF _r->>'code' <> 'locked' THEN RAISE EXCEPTION 'FAIL — رمزٌ مقفل: %', _r; END IF;
  RAISE NOTICE 'PASS — الردّ يُلغي التعهّد، والمنتهي والمقفل يُرفضان';

  -- المهجورة تُنهى
  _g := public.create_guest_support('in_kind', 'country', 'LK', 5, _cur, 'LK', repeat('d', 64), NULL);
  UPDATE public.guest_supports SET created_at = now() - interval '3 days' WHERE id = _g;
  _n := public.expire_guest_checkouts();
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — الجلسات المهجورة: %', _n; END IF;
  RAISE NOTICE 'PASS — الجلسات المهجورة تُنهى';
END $$;

-- ── الإصلاحات: المحاولات وحدود الإرسال، ومطابقة الدفع، وترتيب الأحداث، وبريد الإيصال ──
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('a7a00000-0000-4000-8000-000000000010', 'admin-payer@example.test', now(), now() - interval '1 year'),
  ('a7a00000-0000-4000-8000-000000000011', 'mfa-payer@example.test', now(), now() + interval '1 minute');
INSERT INTO public.user_roles (user_id, role) VALUES ('a7a00000-0000-4000-8000-000000000010', 'admin')
  ON CONFLICT DO NOTHING;
INSERT INTO auth.mfa_factors (user_id, status) VALUES ('a7a00000-0000-4000-8000-000000000011', 'verified');

DO $$
DECLARE
  _g UUID; _r JSONB; _n INTEGER; _i INTEGER; _txt TEXT;
  _cur TEXT := public.unified_currency();
  _other TEXT;
  _h TEXT := repeat('e', 64);
BEGIN
  -- (٢) رمز دخولٍ خاطئ يُحسب، وخمسةٌ تُقفل
  _g := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', _h, NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_e');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_e', 'ord_e', NULL, NULL, 'new-payer@example.test', 20, _cur, now());
  IF public.guest_claim_target(_h)->>'code' <> 'invalid' THEN
    RAISE EXCEPTION 'FAIL — تحقّقٌ بلا إرسالٍ سابق';
  END IF;
  FOR _i IN 1..3 LOOP
    _r := public.guest_claim_begin(_h);
    IF _r->>'code' <> 'ok' OR _r->>'email' <> 'new-payer@example.test' THEN
      RAISE EXCEPTION 'FAIL — إرسال الرمز %: %', _i, _r;
    END IF;
  END LOOP;
  IF public.guest_claim_begin(_h)->>'code' <> 'rate_limited' THEN
    RAISE EXCEPTION 'FAIL — إرسالٌ رابع للرمز نفسه في ساعة';
  END IF;
  UPDATE public.guest_claim_sends SET sent_at = now() - interval '2 hours' WHERE token_hash = _h;
  _r := public.guest_claim_begin(_h);
  IF _r->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — الحدّ لا ينقضي بعد الساعة: %', _r; END IF;
  _r := public.guest_claim_begin(_h);
  IF _r->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — إرسالٌ خامس في اليوم: %', _r; END IF;
  UPDATE public.guest_claim_sends SET sent_at = now() - interval '2 hours' WHERE token_hash = _h;
  IF public.guest_claim_begin(_h)->>'code' <> 'rate_limited' THEN
    RAISE EXCEPTION 'FAIL — أكثر من خمسة إرسالاتٍ للبريد في اليوم';
  END IF;
  IF public.guest_claim_target(_h)->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — هدف التحقّق بعد الإرسال'; END IF;
  FOR _i IN 1..5 LOOP PERFORM public.guest_claim_bad_code(_h); END LOOP;
  IF public.guest_claim_target(_h)->>'code' <> 'locked' OR public.guest_claim_begin(_h)->>'code' <> 'locked' THEN
    RAISE EXCEPTION 'FAIL — خمسة رموزٍ خاطئة لم تُقفل';
  END IF;
  RAISE NOTICE 'PASS — الرمز الخاطئ يُحسب ويُقفل عند خمسة، والإرسال محدودٌ لكلّ رمزٍ وبريد';

  -- (١) لا جلسة من رمز البريد لحسابٍ سابق أو مرتفع الصلاحية أو بمصادقة ثنائية
  _g := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', repeat('f', 64), NULL);
  PERFORM public.record_guest_payment(_g, NULL, NULL, 'ord_f', NULL, NULL, 'admin-payer@example.test', 20, _cur, now());
  _r := public.guest_claim_begin(repeat('f', 64));
  IF _r->>'code' <> 'sign_in_required' OR _r ? 'email' THEN
    RAISE EXCEPTION 'FAIL — رمزٌ أُرسل لحسابٍ سابق: %', _r;
  END IF;
  UPDATE public.guest_claim_tokens SET first_send_at = now() - interval '1 day' WHERE token_hash = repeat('f', 64);
  UPDATE auth.users SET created_at = now() WHERE id = 'a7a00000-0000-4000-8000-000000000010';
  IF public.guest_claim_session_allowed(repeat('f', 64), 'a7a00000-0000-4000-8000-000000000010') <> 'sign_in_required' THEN
    RAISE EXCEPTION 'FAIL — جلسةٌ لحساب مشرف';
  END IF;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', repeat('1', 64), NULL);
  PERFORM public.record_guest_payment(_g, NULL, NULL, 'ord_1x', NULL, NULL, 'mfa-payer@example.test', 20, _cur, now());
  UPDATE public.guest_claim_tokens SET first_send_at = now() WHERE token_hash = repeat('1', 64);
  IF public.guest_claim_session_allowed(repeat('1', 64), 'a7a00000-0000-4000-8000-000000000011') <> 'sign_in_required' THEN
    RAISE EXCEPTION 'FAIL — جلسةٌ لحسابٍ بمصادقة ثنائية';
  END IF;
  DELETE FROM auth.mfa_factors WHERE user_id = 'a7a00000-0000-4000-8000-000000000011';
  IF public.guest_claim_session_allowed(repeat('1', 64), 'a7a00000-0000-4000-8000-000000000011') <> 'ok' THEN
    RAISE EXCEPTION 'FAIL — حسابٌ جديدٌ عاديّ رُفض';
  END IF;
  IF public.guest_claim_session_allowed(repeat('1', 64), 'a7a00000-0000-4000-8000-000000000002') <> 'email_mismatch' THEN
    RAISE EXCEPTION 'FAIL — جلسةٌ ببريدٍ آخر';
  END IF;
  RAISE NOTICE 'PASS — لا جلسة من رمز البريد لحسابٍ سابق أو مشرفٍ أو بمصادقةٍ ثنائية';

  -- (٤) ما لا يطابق المحفوظ ينتظر المراجعة ولا يُربط
  SELECT c.currency INTO _other FROM public.countries c WHERE c.code = 'LK';
  _other := CASE WHEN _other IS DISTINCT FROM _cur AND _other IS NOT NULL THEN _other ELSE 'XXX' END;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('2', 64), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_m1');
  _r := public.record_guest_payment(_g, 'creem', 'ch_m1', 'ord_m1', NULL, NULL, 'payer@example.test', 3, _cur, now());
  IF _r->>'outcome' <> 'needs_review' OR _r->>'reason' <> 'amount_mismatch' THEN RAISE EXCEPTION 'FAIL — مبلغٌ مختلف: %', _r; END IF;
  _r := public.public_guest_receipt(_g, repeat('2', 64));
  IF _r->>'status' <> 'needs_review' OR (_r->>'claimable')::boolean THEN RAISE EXCEPTION 'FAIL — مراجعةٌ قابلةٌ للربط: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(repeat('2', 64));
  RESET ROLE;
  IF (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — رُبطت دفعةٌ لا تطابق'; END IF;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('3', 64), NULL);
  _r := public.record_guest_payment(_g, 'creem', NULL, 'ord_m2', NULL, NULL, 'payer@example.test', 30, _other, now());
  IF _r->>'reason' <> 'currency_mismatch' THEN RAISE EXCEPTION 'FAIL — عملةٌ مختلفة: %', _r; END IF;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('4', 64), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_m3');
  _r := public.record_guest_payment(_g, 'stripe', 'ch_m3', 'ord_m3', NULL, NULL, 'payer@example.test', 30, _cur, now());
  IF _r->>'reason' <> 'provider_mismatch' THEN RAISE EXCEPTION 'FAIL — مزوّدٌ مختلف: %', _r; END IF;
  IF public.record_guest_payment(_g, 'creem', 'ch_m3', 'ord_m3', NULL, NULL, 'payer@example.test', 30, _cur, now())->>'outcome' <> 'replay'
     OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'needs_review' THEN
    RAISE EXCEPTION 'FAIL — إعادةٌ صحّحت المراجعة صامتة';
  END IF;
  RAISE NOTICE 'PASS — المبلغ والعملة والمزوّد تُقارن، وما لا يطابق ينتظر المراجعة ولا يُربط';

  -- (٥) نجاحٌ بعد الإنهاء يُسجَّل، والردّ قبل النجاح يبقى ردّاً، وحرّاس الحالة
  _g := public.create_guest_support('in_kind', 'country', 'LK', 12, _cur, 'LK', repeat('5', 64), NULL);
  UPDATE public.guest_supports SET created_at = now() - interval '3 days' WHERE id = _g;
  PERFORM public.expire_guest_checkouts();
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'cancelled' THEN RAISE EXCEPTION 'FAIL — لم تُنهَ'; END IF;
  _r := public.record_guest_payment(_g, 'creem', NULL, 'ord_l', NULL, NULL, 'payer@example.test', 12, _cur, now());
  IF _r->>'outcome' <> 'recorded_late' OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'paid' THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ متأخّرة ضاعت: %', _r;
  END IF;
  IF public.expire_guest_checkouts() <> 0 OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'paid' THEN
    RAISE EXCEPTION 'FAIL — الإنهاء مسّ دفعةً';
  END IF;
  IF public.mark_guest_payment(_g, 'cancelled')->>'outcome' <> 'ignored'
     OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'paid' THEN
    RAISE EXCEPTION 'FAIL — إلغاءٌ محا دفعةً تمّت';
  END IF;

  _g := public.create_guest_support('in_kind', 'country', 'LK', 14, _cur, 'LK', repeat('6', 64), NULL);
  PERFORM public.mark_guest_payment(_g, 'refunded');
  _r := public.record_guest_payment(_g, 'creem', NULL, 'ord_r', NULL, NULL, 'payer@example.test', 14, _cur, now());
  IF _r->>'outcome' <> 'recorded_after_reversal' THEN RAISE EXCEPTION 'FAIL — نجاحٌ بعد ردّ: %', _r; END IF;
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'refunded'
     OR (SELECT paid_at FROM public.guest_supports WHERE id = _g) IS NULL
     OR (public.public_guest_receipt(_g, repeat('6', 64))->>'claimable')::boolean THEN
    RAISE EXCEPTION 'FAIL — حالةٌ غير متّسقة بعد ردٍّ سبق النجاح';
  END IF;
  IF public.mark_guest_payment(_g, 'disputed')->>'outcome' <> 'ignored' THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ بدّلت ردّاً نهائياً';
  END IF;
  IF public.record_guest_payment(_g, 'creem', NULL, 'ord_r', NULL, NULL, 'payer@example.test', 14, _cur, now())->>'outcome' <> 'replay' THEN
    RAISE EXCEPTION 'FAIL — إعادةٌ بعد الردّ';
  END IF;

  _g := public.create_guest_support('in_kind', 'country', 'LK', 16, _cur, 'LK', repeat('7', 64), NULL);
  PERFORM public.mark_guest_payment(_g, 'disputed');
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_d', NULL, NULL, 'payer@example.test', 16, _cur, now());
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'disputed' THEN RAISE EXCEPTION 'FAIL — منازعةٌ سبقت النجاح'; END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded');
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'refunded' THEN RAISE EXCEPTION 'FAIL — ردٌّ بعد منازعة'; END IF;

  -- المربوط: المنازعة تُلغي تعهّده، والحالة تبقى متّسقة
  _g := public.create_guest_support('in_kind', 'country', 'LK', 18, _cur, 'LK', repeat('8', 64), NULL);
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_c', NULL, NULL, 'payer@example.test', 18, _cur, now());
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(repeat('8', 64));
  RESET ROLE;
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — ربطٌ للمنازعة: %', _r; END IF;
  PERFORM public.mark_guest_payment(_g, 'disputed');
  IF (SELECT g.status || '/' || p.status FROM public.guest_supports g JOIN public.support_pledges p ON p.id = g.pledge_id
       WHERE g.id = _g) <> 'disputed/cancelled' THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ على مربوطٍ بلا إلغاء تعهّده';
  END IF;
  RAISE NOTICE 'PASS — لا تضيع دفعةٌ متأخّرة، والردّ والمنازعة متّسقان أيّاً كان الترتيب';

  -- (٦) الربط بما دُفع: المبلغ والعملة معاً
  _g := public.create_guest_support('in_kind', 'country', 'LK', 22, _cur, 'LK', repeat('9', 64), NULL);
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_p', NULL, NULL, 'payer@example.test', 22, lower(_cur), now());
  UPDATE public.guest_supports SET amount = 99 WHERE id = _g;  -- ما حُفظ عند البدء لا يُستعمل في الربط
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(repeat('9', 64));
  RESET ROLE;
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — ربطٌ بالمدفوع: %', _r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.support_pledges p JOIN public.guest_supports g ON g.pledge_id = p.id
                  WHERE g.id = _g AND p.amount = g.paid_amount AND p.currency = g.paid_currency
                    AND p.amount = 22 AND p.currency = _cur) THEN
    RAISE EXCEPTION 'FAIL — التعهّد لم يأخذ المبلغ والعملة المدفوعين';
  END IF;
  RAISE NOTICE 'PASS — الربط بالمبلغ والعملة المدفوعين';

  -- (٧) بريد الإيصال: مرّةً واحدة عبر الطابور، برابطٍ بلا رمز؛ الرمز يُصكّ عند الإرسال
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 24, _cur, 'LK', repeat('0', 64), NULL);
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_m', NULL, NULL, 'mail@example.test', 24, _cur, now());
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_m', NULL, NULL, 'mail@example.test', 24, _cur, now());
  SELECT count(*) INTO _n FROM public.notifications WHERE entity = 'guest_support' AND entity_id = _g AND user_id IS NULL;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — بريد الإيصال % مرّة', _n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND recipient_email = 'mail@example.test'
                  AND link = '/support/thanks?g=' || _g) THEN
    RAISE EXCEPTION 'FAIL — رابط الإيصال يحمل غير المتوقَّع';
  END IF;
  IF NOT (public.public_guest_receipt(_g, repeat('0', 64))->>'receipt_emailed')::boolean THEN
    RAISE EXCEPTION 'FAIL — الإيصال لا يذكر البريد';
  END IF;
  CREATE TEMP TABLE _batch ON COMMIT DROP AS SELECT * FROM public.claim_email_batch(100, 300, 5);
  IF NOT EXISTS (SELECT 1 FROM _batch b WHERE b.recipient = 'mail@example.test'
                  AND b.unsubscribe_token IS NULL AND b.guest_support_id = _g) THEN
    RAISE EXCEPTION 'FAIL — الطابور لا يُخرج بريد الإيصال بمعرّف الدعم';
  END IF;
  RAISE NOTICE 'PASS — بريد الإيصال مرّةً واحدة عبر الطابور، برابطٍ بلا رمز';
END $$;

-- (٨) لا رمز صريح في أيّ جدولٍ بعد الإرسال: المُصرِّف يصكّه ويحفظ تجزئته وحدها
DO $$
DECLARE
  _g UUID; _nid UUID; _r JSONB; _plain TEXT := 'Pl41nT0k3n_' || repeat('x', 32);
  _hash TEXT; _hit TEXT; _col RECORD; _found BOOLEAN;
BEGIN
  _hash := encode(sha256(convert_to(_plain, 'UTF8')), 'hex');
  SELECT b.id, b.guest_support_id INTO _nid, _g FROM _batch b WHERE b.recipient = 'mail@example.test' LIMIT 1;
  IF public.guest_receipt_mail_token(gen_random_uuid(), _hash) THEN RAISE EXCEPTION 'FAIL — رمزٌ لإشعارٍ غير موجود'; END IF;
  IF NOT public.guest_receipt_mail_token(_nid, _hash) THEN RAISE EXCEPTION 'FAIL — لم يُصكّ رمز البريد'; END IF;
  PERFORM public.mark_email_sent(ARRAY[_nid]);
  IF public.guest_receipt_mail_token(_nid, repeat('9', 64)) THEN RAISE EXCEPTION 'FAIL — رمزٌ بعد الإرسال'; END IF;
  _r := public.public_guest_receipt(_g, _hash);
  IF NOT (_r->>'claimable')::boolean THEN RAISE EXCEPTION 'FAIL — رمز البريد لا يفتح الإيصال: %', _r; END IF;
  -- مسحٌ لكلّ عمودٍ نصّيّ في public وauth: لا يظهر الرمز الصريح في أيّ صفّ.
  FOR _col IN
    SELECT c.table_schema, c.table_name, c.column_name FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema IN ('public', 'auth') AND t.table_type = 'BASE TABLE'
       AND c.data_type IN ('text', 'character varying', 'jsonb', 'json')
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I::text LIKE %L)',
                   _col.table_schema, _col.table_name, _col.column_name, '%' || _plain || '%')
      INTO _found;
    IF _found THEN RAISE EXCEPTION 'FAIL — الرمز الصريح في %.%.%', _col.table_schema, _col.table_name, _col.column_name; END IF;
  END LOOP;
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  RAISE NOTICE 'PASS — لا رمز صريح في أيّ جدولٍ بعد الإرسال، والتجزئة تفتح الإيصال';
END $$;

-- (٩) الحصّة تُردّ عند فشل الإرسال، وإلغاءٌ قبل نجاحٍ متأخّر لا يُبطل رمز المتصفّح
DO $$
DECLARE _g UUID; _r JSONB; _i INTEGER; _cur TEXT := public.unified_currency(); _h TEXT := repeat('a1', 32);
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 20, _cur, 'LK', _h, NULL);
  PERFORM public.record_guest_payment(_g, NULL, NULL, 'ord_q', NULL, NULL, 'quota@example.test', 20, _cur, now());
  FOR _i IN 1..5 LOOP
    _r := public.guest_claim_begin(_h);
    IF _r->>'code' <> 'ok' OR _r->>'send_id' IS NULL THEN RAISE EXCEPTION 'FAIL — حجز الإرسال %: %', _i, _r; END IF;
    IF NOT public.guest_claim_send_failed(_h, (_r->>'send_id')::uuid) THEN RAISE EXCEPTION 'FAIL — لم تُردّ الحصّة'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.guest_claim_sends WHERE token_hash = _h) <> 0 THEN
    RAISE EXCEPTION 'FAIL — إرسالٌ فاشل حُسب على الحدّ';
  END IF;
  IF public.guest_claim_begin(_h)->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — فشل الإرسال استنفد الحدّ'; END IF;
  RAISE NOTICE 'PASS — لا يُحسب على الحدّ إلا إرسالٌ نجح';

  _h := repeat('b2', 32);
  _g := public.create_guest_support('in_kind', 'country', 'LK', 21, _cur, 'LK', _h, NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_late');
  _r := public.mark_guest_payment(_g, 'cancelled');
  IF _r->>'outcome' <> 'applied' THEN RAISE EXCEPTION 'FAIL — إلغاء المزوّد: %', _r; END IF;
  -- حتى لو أبطله مسارٌ قديم، يعود صالحاً مع النجاح المتأخّر.
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE token_hash = _h;
  _r := public.record_guest_payment(_g, 'creem', 'ch_late', 'ord_late', NULL, NULL, 'late@example.test', 21, _cur, now());
  IF _r->>'outcome' <> 'recorded_late' THEN RAISE EXCEPTION 'FAIL — نجاحٌ متأخّر: %', _r; END IF;
  IF NOT (public.public_guest_receipt(_g, _h)->>'claimable')::boolean
     OR public.guest_claim_begin(_h)->>'code' <> 'ok' THEN
    RAISE EXCEPTION 'FAIL — رمز المتصفّح بقي مستعملاً بعد نجاحٍ متأخّر';
  END IF;
  RAISE NOTICE 'PASS — إلغاءٌ قبل نجاحٍ متأخّر يترك رمز المتصفّح صالحاً';
END $$;

-- (١٠) الردّ الجزئيّ لا يُلغي، والكامل يُلغي، والمنازعة المكسوبة تعود؛ وطابور الإدارة يرى كلّ ذلك
INSERT INTO public.user_roles (user_id, role) VALUES ('a7a00000-0000-4000-8000-000000000010', 'admin')
  ON CONFLICT DO NOTHING;
DO $$
DECLARE _g UUID; _g2 UUID; _r JSONB; _q JSONB; _ok BOOLEAN; _cur TEXT := public.unified_currency();
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 40, _cur, 'LK', repeat('c3', 32), NULL);
  PERFORM public.record_guest_payment(_g, 'creem', NULL, 'ord_pr', NULL, NULL, 'payer@example.test', 40, _cur, now());
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
  _r := public.claim_guest_support(repeat('c3', 32));
  RESET ROLE;
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — ربطٌ للردّ الجزئيّ: %', _r; END IF;
  _r := public.mark_guest_payment(_g, 'refunded', 15);
  IF _r->>'outcome' <> 'partial_refund'
     OR (SELECT g.status || '/' || p.status || '/' || g.refunded_amount FROM public.guest_supports g
           JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'claimed/fulfilled/15.00' THEN
    RAISE EXCEPTION 'FAIL — ردٌّ جزئيّ ألغى الدعم: %', _r;
  END IF;
  _r := public.mark_guest_payment(_g, 'refunded', 25);
  IF _r->>'outcome' <> 'applied'
     OR (SELECT g.status || '/' || p.status || '/' || g.refunded_amount FROM public.guest_supports g
           JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'refunded/cancelled/40.00' THEN
    RAISE EXCEPTION 'FAIL — ما اكتمل ردّه لم يُلغَ: %', _r;
  END IF;

  -- المنازعة المكسوبة: غير المربوط يعود مدفوعاً بربطٍ ممكن، والمربوط يستعيد تعهّده
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', repeat('d4', 32), NULL);
  PERFORM public.record_guest_payment(_g2, 'creem', NULL, 'ord_dw', NULL, NULL, 'payer@example.test', 30, _cur, now());
  PERFORM public.mark_guest_payment(_g2, 'disputed');
  IF (public.public_guest_receipt(_g2, repeat('d4', 32))->>'claimable')::boolean THEN
    RAISE EXCEPTION 'FAIL — منازَعٌ قابلٌ للربط';
  END IF;
  _r := public.mark_guest_payment(_g2, 'dispute_won');
  IF _r->>'status' <> 'paid' OR NOT (public.public_guest_receipt(_g2, repeat('d4', 32))->>'claimable')::boolean THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ مكسوبة لم تُعِد الدفع: %', _r;
  END IF;

  -- طابور الإدارة: للمشرف وحده، ويرى المراجعة والمردود والمنازَع، ويُقرّ بملاحظة
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000001","role":"authenticated"}';
    PERFORM public.admin_guest_review_queue();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المشرف قرأ طابور الضيوف'; END IF;
  _ok := false;
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM public.admin_guest_review_queue();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المجهول قرأ طابور الضيوف'; END IF;

  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000010","role":"authenticated","aal":"aal2"}';
  _q := public.admin_guest_review_queue();
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_q) e WHERE e->>'id' = _g::text AND e->>'status' = 'refunded')
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_q) e WHERE e->>'status' = 'needs_review')
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_q) e WHERE e->>'id' = _g2::text)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_q) e WHERE e->>'email_hint' LIKE 'payer@%') THEN
    RAISE EXCEPTION 'FAIL — طابور الضيوف: %', _q;
  END IF;
  PERFORM public.mark_guest_payment(_g2, 'disputed');
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"a7a00000-0000-4000-8000-000000000010","role":"authenticated","aal":"aal2"}';
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_guest_review_queue()) e
                  WHERE e->>'id' = _g2::text AND e->>'status' = 'disputed') THEN
    RESET ROLE; RAISE EXCEPTION 'FAIL — منازعةٌ لا تظهر للمشرف';
  END IF;
  _r := public.admin_guest_review_resolve(_g2, 'dispute_won', 'كسبنا المنازعة لدى Creem');
  PERFORM public.admin_guest_review_resolve(_g, 'acknowledge', 'رُدّ المبلغ كاملاً للداعم');
  _q := public.admin_guest_review_queue();
  RESET ROLE;
  IF _r->>'status' <> 'paid'
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_q) e WHERE e->>'id' IN (_g::text, _g2::text)) THEN
    RAISE EXCEPTION 'FAIL — الإقرار لم يُخرج البند: % %', _r, _q;
  END IF;
  RAISE NOTICE 'PASS — الردّ الجزئيّ لا يُلغي، والمنازعة المكسوبة تعود، وطابور المشرف لا يُسكت شيئاً';
END $$;

-- (١١) تنظيف الحسابات غير المؤكَّدة التي أنشأها هذا المسار وحده
INSERT INTO auth.users (id, email, email_confirmed_at, created_at, last_sign_in_at) VALUES
  ('a7a00000-0000-4000-8000-000000000020', 'quota@example.test', NULL, now() - interval '8 days', NULL),
  ('a7a00000-0000-4000-8000-000000000021', 'late@example.test', NULL, now() - interval '3 days', NULL),
  ('a7a00000-0000-4000-8000-000000000022', 'stranger@example.test', NULL, now() - interval '30 days', NULL);
DO $$
DECLARE _ids UUID[];
BEGIN
  UPDATE public.guest_claim_sends SET sent_at = now() - interval '8 days' - interval '1 minute'
   WHERE email = 'quota@example.test';
  INSERT INTO public.guest_claim_sends (token_hash, email, sent_at)
  SELECT token_hash, 'late@example.test', now() - interval '3 days' - interval '1 minute'
    FROM public.guest_claim_tokens WHERE token_hash = repeat('b2', 32);
  SELECT array_agg(x) INTO _ids FROM public.guest_stale_claim_users() x;
  IF _ids IS DISTINCT FROM ARRAY['a7a00000-0000-4000-8000-000000000020'::uuid] THEN
    RAISE EXCEPTION 'FAIL — مرشّحو التنظيف: %', _ids;
  END IF;
  -- أيّ أثرٍ آخر يُخرجه: تأكيد، دخول، دور، تعهّد
  UPDATE auth.users SET last_sign_in_at = now() WHERE id = 'a7a00000-0000-4000-8000-000000000020';
  IF EXISTS (SELECT 1 FROM public.guest_stale_claim_users()) THEN RAISE EXCEPTION 'FAIL — حسابٌ دخل صار مرشّحاً'; END IF;
  UPDATE auth.users SET last_sign_in_at = NULL WHERE id = 'a7a00000-0000-4000-8000-000000000020';
  INSERT INTO public.user_roles (user_id, role) VALUES ('a7a00000-0000-4000-8000-000000000020', 'admin');
  IF EXISTS (SELECT 1 FROM public.guest_stale_claim_users()) THEN RAISE EXCEPTION 'FAIL — حسابٌ بدورٍ صار مرشّحاً'; END IF;
  DELETE FROM public.user_roles WHERE user_id = 'a7a00000-0000-4000-8000-000000000020' AND role = 'admin';
  -- المهلة لا تقلّ عن سبعة أيام: 'late' (٣ أيام) لا يظهر ولو طُلبت مهلةٌ أقصر
  IF EXISTS (SELECT 1 FROM public.guest_stale_claim_users(interval '1 day') x
              WHERE x = 'a7a00000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'FAIL — مهلةٌ أقصر من سبعة أيام';
  END IF;
  RAISE NOTICE 'PASS — التنظيف يقتصر على حساباتٍ غير مؤكَّدة أنشأها هذا المسار بلا أيّ أثر';
END $$;
-- كلُّ سببِ مراجعةٍ تكتبه دالّة رمزٌ بحروفه وفي هذه القائمة، ولكلّ رمزٍ فيها كلامٌ باللغتين (GuestReviewPanel.test.ts يقرؤها من هنا).
DO $$
DECLARE _known TEXT[] := ARRAY['amount_mismatch', 'charge_after_claim', 'charge_before_claim', 'checkout_mismatch', 'child_flagged', 'child_taken', 'currency_mismatch',
          'email_reservation_limit', 'first_payment_disputed_after_claim', 'first_payment_refunded_after_claim', 'paid_twice', 'past_due_before_claim', 'provider_mismatch'];
        _written TEXT[]; _built TEXT;
BEGIN
  CREATE TEMP TABLE written ON COMMIT DROP AS
    SELECT p.proname, CASE WHEN x.part ~ '^CASE' THEN split_part(split_part(x.part, ';', 1), 'END', 1) WHEN x.part ~ '^COALESCE' THEN split_part(x.part, ')', 1)
                           ELSE split_part(split_part(x.part, ';', 1), ',', 1) END AS expr
      FROM pg_proc p CROSS JOIN LATERAL regexp_split_to_table(p.prosrc, '\mreview_reason\s*=\s*|\m_reason\s*:=\s*') WITH ORDINALITY x(part, n)
     WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ 'review_reason' AND x.n > 1;
  SELECT string_agg(proname || ': ' || expr, ' · ') INTO _built FROM written WHERE expr ~ '\|\|';
  IF _built IS NOT NULL THEN RAISE EXCEPTION 'FAIL — سببُ مراجعةٍ يُركَّب فلا يُعرف كلامه: %', _built; END IF;
  SELECT array_agg(DISTINCT c[1] ORDER BY c[1]) INTO _written FROM written, regexp_matches(expr, '(?:THEN|ELSE|,|^)\s*''(\w+)''', 'g') c;
  IF _written IS DISTINCT FROM _known THEN RAISE EXCEPTION 'FAIL — أسبابُ المراجعة: تُكتب % والمعروف %', _written, _known; END IF;
  RAISE NOTICE 'PASS — كلّ سبب مراجعةٍ رمزٌ معروف';
END $$;
DO $$ BEGIN RAISE NOTICE '── جميع فحوص الدعم بلا حساب اجتازت ──'; END $$;
ROLLBACK;
