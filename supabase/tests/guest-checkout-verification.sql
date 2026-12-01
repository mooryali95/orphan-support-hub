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
DO $$ BEGIN RAISE NOTICE '── جميع فحوص الدعم بلا حساب اجتازت ──'; END $$;
ROLLBACK;
