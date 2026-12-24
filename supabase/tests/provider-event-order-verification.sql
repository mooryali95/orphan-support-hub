-- أحداث المزوّد متأخّرةً ومعكوسةً ومكرّرةً بمعرّفٍ جديد (20261230100000) — إثبات
-- يعيد المزوّد الإرسال بعد نصف دقيقةٍ وبعد ستّ ساعات، وإعادةُ الإرسال بيد إنسانٍ حدثٌ جديد بوقتٍ جديد.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('b3a00000-0000-4000-8000-000000000001', 'order-1@example.test', now()),
  ('b3a00000-0000-4000-8000-000000000002', 'order-2@example.test', now()),
  ('b3a00000-0000-4000-8000-000000000003', 'order-3@example.test', NULL);
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
SELECT ('b3c00000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'ORD-' || n, 'اسمٌ سرّيّ ' || n, 300, 'USD',
       'approved', now(), 'SN', 'SN' FROM generate_series(1, 40) n;
SELECT pg_temp.tf_open('SN');

-- كفالةٌ بخمسين دولاراً، دفع صاحبها شهرها الأوّل عن مدّةٍ تبدأ في `_start`.
CREATE FUNCTION pg_temp.live(_n INT, _start TIMESTAMPTZ, _user INT DEFAULT 1) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _x TEXT := lpad(_n::text, 2, '0'); _id UUID := ('b3d00000-0000-4000-8000-0000000000' || _x)::uuid;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES (_id, ('b3a00000-0000-4000-8000-00000000000' || _user)::uuid, ('b3c00000-0000-4000-8000-0000000000' || _x)::uuid,
          50, 'USD', 'pending_payment', 'creem');
  PERFORM public.record_provider_charge(_id, 'creem', 'evt_o1_' || _x, 'tran_o1_' || _x, NULL, 'sub_o' || _x, 50, 'USD', _start, _start);
  DELETE FROM public.notifications WHERE entity_id = _id;
  RETURN _id;
END $$;
CREATE FUNCTION pg_temp.sub(_s UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s;
$$;
CREATE FUNCTION pg_temp.pay(_s UUID, _ref TEXT, _at TIMESTAMPTZ, _period TIMESTAMPTZ) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.record_provider_charge(_s, 'creem', 'evt_' || _ref, _ref, NULL, pg_temp.sub(_s), 50, 'USD', _at, _period);
$$;
CREATE FUNCTION pg_temp.fail(_s UUID, _event TEXT, _at TIMESTAMPTZ, _period TIMESTAMPTZ) RETURNS TEXT LANGUAGE sql AS $$
  SELECT public.record_provider_failure(_s, 'creem', _event, NULL, NULL, NULL, NULL, 'past_due', _at, pg_temp.sub(_s), _period)->>'outcome';
$$;
CREATE FUNCTION pg_temp.state(_s UUID, _state TEXT, _at TIMESTAMPTZ, _end TIMESTAMPTZ DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.record_provider_subscription_state(_s, _state, pg_temp.sub(_s), _at, _end);
$$;
-- «شهر:مرجع» لما دُفع
CREATE FUNCTION pg_temp.paid(_s UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(to_char(period_start, 'YYYY-MM') || ':' || provider_payment_id, ' ' ORDER BY period_start, paid_at)
    FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'paid';
$$;
CREATE FUNCTION pg_temp.told(_s UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(kind::text, ',' ORDER BY created_at, kind::text), '') FROM public.notifications WHERE entity_id = _s;
$$;
CREATE FUNCTION pg_temp.issue(_ref TEXT, _kind TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT status || ' ' || COALESCE(amount::float8::text, 'null') || ' ' || COALESCE(currency, 'null')
    FROM public.money_issues WHERE provider_payment_id = _ref AND kind = _kind;
$$;
CREATE FUNCTION pg_temp.act_as(_user INT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"sub":"b3a00000-0000-4000-8000-00000000000' || _user || '","role":"authenticated"}', true);
$$;
CREATE FUNCTION pg_temp.receipt(_s UUID, _month TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT m->>'receipt' FROM jsonb_array_elements(public.sponsorship_ledger(_s)->'months') m WHERE m->>'month' = _month;
$$;
CREATE TEMP TABLE guest_case (n INT PRIMARY KEY, g UUID, s UUID, h TEXT);
CREATE FUNCTION pg_temp.guest(_n INT, _paid TIMESTAMPTZ, _user INT DEFAULT NULL, _mail TEXT DEFAULT NULL) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _g UUID; _r JSONB; _h TEXT := repeat(to_hex(10 + _n % 6), 62) || lpad(_n::text, 2, '0');
        _m TEXT := COALESCE(_mail, 'order-' || COALESCE(_user::text, 'g' || _n) || '@example.test');
BEGIN
  _g := public.create_guest_child_support(('b3c00000-0000-4000-8000-0000000000' || _n)::uuid, 50, 'USD', _h, 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_og' || _n, 'tran_og' || _n, 'cus_og' || _n, 'sub_og' || _n, _m, 50, 'USD', _paid);
  IF _user IS NOT NULL THEN
    PERFORM pg_temp.act_as(_user);
    SET LOCAL ROLE authenticated;
    _r := public.claim_guest_support(_h);
    RESET ROLE;
    IF _r->>'ok' <> 'true' THEN RAISE EXCEPTION 'FAIL — المطالبة: %', _r; END IF;
  END IF;
  INSERT INTO guest_case SELECT _n, _g, g.sponsorship_id, _h FROM public.guest_supports g WHERE g.id = _g;
  RETURN _g;
END $$;

-- ١) كلّ زوج أحوالٍ معكوساً: الأحدث وقتاً هو الحال، لا الأحدث وصولاً
DO $$
DECLARE _s UUID := pg_temp.live(1, '2027-12-05 10:00+00'); _x public.sponsorships; _r JSONB;
BEGIN
  -- ألغى ثم تراجع بعد خمس دقائق، ووصل الإلغاء آخراً.
  PERFORM pg_temp.state(_s, 'resumed', '2027-12-10 12:05+00');
  _r := pg_temp.state(_s, 'ending', '2027-12-10 12:00+00', '2028-01-05 10:00+00');
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  IF _r->>'outcome' IS DISTINCT FROM 'ignored' OR _x.cancel_effective_at IS NOT NULL OR _x.cancel_requested_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — إلغاءٌ تراجع عنه صاحبه عاد: % / %', _r, _x.cancel_effective_at;
  END IF;
  -- فالتجديد يُقيَّد ولا يُرفض.
  _r := pg_temp.pay(_s, 'tran_o_jan', '2028-01-05 10:00+00', '2028-01-05 10:00+00');
  IF _r->>'outcome' <> 'recorded' OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — تجديدٌ بعد تراجعٍ رُفض: %', _r;
  END IF;
  -- وإلغاءٌ قائم لا يمحوه «جارٍ» أقدم منه.
  PERFORM pg_temp.state(_s, 'ending', '2028-01-10 12:00+00', '2028-02-05 10:00+00');
  PERFORM pg_temp.state(_s, 'resumed', '2028-01-05 10:00:01+00');
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  IF _x.cancel_effective_at IS DISTINCT FROM '2028-02-05 10:00+00' OR _x.cancel_requested_at IS NULL THEN
    RAISE EXCEPTION 'FAIL — «جارٍ» قديم محا إلغاءً: %', _x.cancel_effective_at;
  END IF;
  RAISE NOTICE 'PASS — إلغاءٌ وتراجعٌ وصلا معكوسين: يبقى الأحدث وقتاً';
END $$;
DO $$
DECLARE _s UUID := pg_temp.live(2, '2027-12-05 10:00+00'); _status TEXT;
BEGIN
  -- عاد ثم وصل إيقافُه الأقدم
  PERFORM pg_temp.state(_s, 'resumed', '2027-12-10 12:05+00');
  PERFORM pg_temp.state(_s, 'paused', '2027-12-10 12:00+00');
  SELECT status INTO _status FROM public.sponsorships WHERE id = _s;
  IF _status <> 'active' THEN RAISE EXCEPTION 'FAIL — إيقافٌ قديم أوقف كفالةً عادت: %', _status; END IF;
  -- وأُوقف ثم وصل «جارٍ» أقدم
  PERFORM pg_temp.state(_s, 'paused', '2027-12-11 12:05+00');
  PERFORM pg_temp.state(_s, 'resumed', '2027-12-11 12:00+00');
  SELECT status INTO _status FROM public.sponsorships WHERE id = _s;
  IF _status <> 'paused' THEN RAISE EXCEPTION 'FAIL — «جارٍ» قديم رفع إيقافاً: %', _status; END IF;
  -- والإلغاء المجدول والإيقاف كذلك
  PERFORM pg_temp.state(_s, 'ending', '2027-12-12 12:05+00', '2028-01-05 10:00+00');
  PERFORM pg_temp.state(_s, 'paused', '2027-12-12 12:00+00');
  IF (SELECT provider_status FROM public.sponsorship_billing WHERE sponsorship_id = _s) <> 'scheduled_cancel' THEN
    RAISE EXCEPTION 'FAIL — إيقافٌ قديم بدّل حال اشتراكٍ ينتهي';
  END IF;
  -- أمّا الإنهاء فنهائيٌّ متى وصل، ولو سبقه وصول خبرٍ أحدث.
  PERFORM pg_temp.state(_s, 'cancelled', '2027-12-12 11:00+00');
  SELECT status INTO _status FROM public.sponsorships WHERE id = _s;
  IF _status <> 'cancelled' THEN RAISE EXCEPTION 'FAIL — إنهاءٌ وصل متأخّراً لم يُنهِ: %', _status; END IF;
  RAISE NOTICE 'PASS — الإيقاف والعودة معكوسين: الأحدث وقتاً، والإنهاء نهائيّ';
END $$;

-- ٢) من دفع بلا حساب: الترتيب نفسه قبل المطالبة وبعدها
DO $$
DECLARE _g UUID := pg_temp.guest(21, now() - interval '5 days'); _x public.guest_supports; _r JSONB; _s UUID; _h TEXT := (SELECT h FROM guest_case WHERE n = 21);
BEGIN
  PERFORM public.guest_subscription_event(_g, 'active', 'sub_og21', now() - interval '1 hour');
  _r := public.guest_subscription_event(_g, 'scheduled_cancel', 'sub_og21', now() - interval '2 hours', now() + interval '25 days');
  PERFORM public.guest_subscription_event(_g, 'paused', 'sub_og21', now() - interval '3 hours');
  SELECT * INTO _x FROM public.guest_supports WHERE id = _g;
  IF _x.subscription_status <> 'active' OR _r->>'reason' IS DISTINCT FROM 'stale' THEN
    RAISE EXCEPTION 'FAIL — خبرٌ قديم بدّل حال اشتراك الضيف: % / %', _x.subscription_status, _r;
  END IF;
  PERFORM pg_temp.act_as(2);
  UPDATE public.guest_supports SET payer_email = 'order-2@example.test' WHERE id = _g;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'claimed_child' THEN RAISE EXCEPTION 'FAIL — المطالبة بعد خبرٍ قديم: %', _r; END IF;
  _s := (_r->>'sponsorship_id')::uuid;
  -- بعد المطالبة: وقت الحال ينتقل مع الكفالة، فخبرٌ أقدم منه لا يُجدول إنهاءً.
  PERFORM public.guest_subscription_event(_g, 'scheduled_cancel', 'sub_og21', now() - interval '2 hours', now() + interval '25 days');
  IF (SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s) IS NOT NULL
     OR (SELECT subscription_status FROM public.guest_supports WHERE id = _g) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — بعد المطالبة جدول خبرٌ قديم إنهاء الكفالة';
  END IF;
  RAISE NOTICE 'PASS — الضيف: خبرٌ أقدم لا يغيّر شيئاً قبل المطالبة ولا بعدها';
END $$;

-- ٣) خبر تعثّرٍ يُعاد إرساله بيد إنسانٍ بعد أن دُفع الشهر
DO $$
DECLARE _s UUID := pg_temp.live(3, '2026-08-05 10:00+00'); _sep TIMESTAMPTZ := '2026-09-05 10:00+00'; _code TEXT; _r JSONB; _out TEXT;
BEGIN
  IF pg_temp.fail(_s, 'evt_o3_f', '2026-09-05 10:01+00', _sep) <> 'recorded' THEN RAISE EXCEPTION 'FAIL — التعثّر الأوّل لم يُسجَّل'; END IF;
  PERFORM pg_temp.pay(_s, 'tran_o3_sep', '2026-09-06 10:00+00', _sep);
  PERFORM pg_temp.act_as(1);
  _code := pg_temp.receipt(_s, '2026-09');
  IF _code IS NULL OR (public.verify_ledger_receipt(_s, '2026-09', _code)->>'match')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — إيصال سبتمبر لم يصدر: %', _code;
  END IF;
  -- أسبوعان بعدها: الحدث نفسه بمعرّفٍ ووقتٍ جديدين
  _out := pg_temp.fail(_s, 'evt_o3_f_again', '2026-09-20 10:00+00', _sep);
  IF _out <> 'stale' OR pg_temp.told(_s) <> 'payment_failed,payment_succeeded'
     OR (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL
     OR (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed') <> 1 THEN
    RAISE EXCEPTION 'FAIL — تعثّرٌ أُعيد إرساله بعد الدفع صدّقناه: % / %', _out, pg_temp.told(_s);
  END IF;
  -- وبلا مدّةٍ كذلك: الشهر مدفوع
  _out := pg_temp.fail(_s, 'evt_o3_f_bare', '2026-09-21 10:00+00', NULL);
  IF _out <> 'stale' THEN RAISE EXCEPTION 'FAIL — تعثّرٌ لشهرٍ دُفع، بلا مدّة: %', _out; END IF;
  PERFORM pg_temp.pay(_s, 'tran_o3_oct', '2026-10-05 10:00+00', '2026-10-05 10:00+00');
  IF pg_temp.paid(_s) <> '2026-08:tran_o1_03 2026-09:tran_o3_sep 2026-10:tran_o3_oct' THEN
    RAISE EXCEPTION 'FAIL — أكتوبر قُيّد على غير شهره: %', pg_temp.paid(_s);
  END IF;
  _r := public.verify_ledger_receipt(_s, '2026-09', _code);
  IF (_r->>'match')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — إيصالٌ صدر لم يعد يُتحقَّق منه: %', _r; END IF;
  RAISE NOTICE 'PASS — تعثّرٌ أُعيد إرساله بعد الدفع: لا إشعار ولا شهر، والإيصال الصادر كما هو';
END $$;

-- ٤) الشهر من المدّة: شهران تعثّرا واستُرجعا، وتعثّرٌ وصل بعد استرجاعه، وتجديدٌ وصل بعد أيّام
DO $$
DECLARE _s UUID := pg_temp.live(4, '2027-09-10 10:00+00'); _oct TIMESTAMPTZ := '2027-10-10 10:00+00'; _nov TIMESTAMPTZ := '2027-11-10 10:00+00';
BEGIN
  PERFORM pg_temp.fail(_s, 'evt_o4_o', '2027-10-10 10:01+00', _oct);
  IF pg_temp.fail(_s, 'evt_o4_n', '2027-11-10 10:01+00', _nov) <> 'recorded'
     OR pg_temp.fail(_s, 'evt_o4_o2', '2027-11-10 11:00+00', _oct) <> 'repeated' THEN
    RAISE EXCEPTION 'FAIL — شهران تعثّرا: لكلٍّ سطره، ومحاولاته محاولات';
  END IF;
  PERFORM pg_temp.pay(_s, 'tran_o4_oct', '2027-11-12 10:00+00', _oct);
  IF (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS DISTINCT FROM '2027-11-01'::date THEN
    RAISE EXCEPTION 'FAIL — دفعُ أكتوبر محا تعثّر نوفمبر';
  END IF;
  PERFORM pg_temp.pay(_s, 'tran_o4_nov', '2027-11-12 10:05+00', _nov);
  IF pg_temp.paid(_s) <> '2027-09:tran_o1_04 2027-10:tran_o4_oct 2027-11:tran_o4_nov'
     OR (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — شهران استُرجعا معاً: %', pg_temp.paid(_s);
  END IF;
  RAISE NOTICE 'PASS — شهران تعثّرا واستُرجعا: كلٌّ في مكانه';
END $$;
DO $$
DECLARE _s UUID := pg_temp.live(5, '2027-09-10 10:00+00');
BEGIN
  -- والمزوّد لا يذكر المدّة: يُملأ أقدمُ شهرٍ تعثّر
  PERFORM pg_temp.fail(_s, 'evt_o5_o', '2027-10-10 10:01+00', NULL);
  PERFORM pg_temp.fail(_s, 'evt_o5_n', '2027-11-10 10:01+00', NULL);
  PERFORM pg_temp.pay(_s, 'tran_o5_a', '2027-11-12 10:00+00', NULL);
  PERFORM pg_temp.pay(_s, 'tran_o5_b', '2027-11-12 10:05+00', NULL);
  IF pg_temp.paid(_s) <> '2027-09:tran_o1_05 2027-10:tran_o5_a 2027-11:tran_o5_b' THEN
    RAISE EXCEPTION 'FAIL — بلا مدّة لا يُملأ أقدمُ شهرٍ أوّلاً: %', pg_temp.paid(_s);
  END IF;
  RAISE NOTICE 'PASS — بلا مدّة: أقدمُ شهرٍ تعثّر يُملأ أوّلاً';
END $$;
DO $$
DECLARE _s UUID := pg_temp.live(6, '2027-09-30 10:00+00'); _out TEXT;
BEGIN
  PERFORM pg_temp.pay(_s, 'tran_o6_oct', '2027-11-01 10:00+00', '2027-10-30 10:00+00');
  _out := pg_temp.fail(_s, 'evt_o6_o', '2027-10-30 10:01+00', '2027-10-30 10:00+00');
  PERFORM pg_temp.pay(_s, 'tran_o6_nov', '2027-11-30 10:00+00', '2027-11-30 10:00+00');
  -- تجديدٌ فات يوم عطلٍ ولم يصل إلا بعد أيّام، في الشهر التالي
  PERFORM pg_temp.pay(_s, 'tran_o6_dec', '2028-01-03 09:00+00', '2027-12-30 10:00+00');
  PERFORM pg_temp.pay(_s, 'tran_o6_jan', '2028-01-30 10:00+00', '2028-01-30 10:00+00');
  IF _out <> 'stale' OR pg_temp.paid(_s) <>
     '2027-09:tran_o1_06 2027-10:tran_o6_oct 2027-11:tran_o6_nov 2027-12:tran_o6_dec 2028-01:tran_o6_jan' THEN
    RAISE EXCEPTION 'FAIL — خبرٌ متأخّر أزاح شهراً: % / %', _out, pg_temp.paid(_s);
  END IF;
  RAISE NOTICE 'PASS — استرجاعٌ وتجديدٌ وصلا متأخّرين: شهرُهما شهرُ مدّتهما';
END $$;
DO $$
DECLARE _s UUID := pg_temp.live(7, '2028-01-30 22:00+00');
BEGIN
  -- من يُخصم منه ليلاً آخر الشهر: ٢٨ و٢٩ فبراير، ثم ٣٠ مارس. مدّتان لا تُدفعان في شهرٍ واحد.
  PERFORM pg_temp.pay(_s, 'tran_o7_b', '2028-02-29 22:00+00', '2028-02-29 22:00+00');
  PERFORM pg_temp.pay(_s, 'tran_o7_c', '2028-03-30 22:00+00', '2028-03-30 22:00+00');
  IF pg_temp.paid(_s) <> '2028-01:tran_o1_07 2028-03:tran_o7_b 2028-04:tran_o7_c' THEN
    RAISE EXCEPTION 'FAIL — مدّتان في شهرٍ واحد: %', pg_temp.paid(_s);
  END IF;
  RAISE NOTICE 'PASS — مدّتان متتاليتان لا يحملهما شهرٌ واحد';
END $$;

-- ٥) الردّ الواحد مرّةً واحدة، مهما أُعيد بمعرّف حدثٍ جديد
DO $$
DECLARE _s UUID := pg_temp.live(8, '2027-10-05 10:00+00'); _r JSONB; _p public.sponsorship_payments;
BEGIN
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o1_08', NULL, 'refunded', 20, 'evt_o8_a', 'ref_o8', 'USD');
  _r := public.mark_provider_payment(_s, 'creem', 'tran_o1_08', NULL, 'refunded', 20, 'evt_o8_b', 'ref_o8', 'USD');
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o1_08', NULL, 'refunded', 20, 'evt_o8_c', 'ref_o8', 'USD');
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_o1_08';
  IF _r->>'outcome' <> 'replayed' OR _p.refunded_amount <> 20 OR _p.status <> 'paid'
     OR (SELECT count(*) FROM public.sponsorship_refund_events WHERE payment_id = _p.id) <> 1 THEN
    RAISE EXCEPTION 'FAIL — ردٌّ واحد عُدّ ردوداً: % % %', _r, _p.refunded_amount, _p.status;
  END IF;
  -- وردٌّ ثانٍ حقيقيّ بمبلغه نفسه ردٌّ ثانٍ
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o1_08', NULL, 'refunded', 20, 'evt_o8_d', 'ref_o8_2', 'USD');
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_o1_08';
  IF _p.refunded_amount <> 40 THEN RAISE EXCEPTION 'FAIL — الردّ الثاني لم يُقيَّد: %', _p.refunded_amount; END IF;
  RAISE NOTICE 'PASS — الردّ بمعرّفه: لا يُعدّ مرّتين، والثاني يُعدّ';
END $$;
DO $$
DECLARE _g UUID := pg_temp.guest(22, now() - interval '5 days', 2); _r JSONB; _x public.guest_supports; _s UUID;
BEGIN
  SELECT s INTO _s FROM guest_case WHERE n = 22;
  PERFORM public.mark_guest_payment(_g, 'refunded', 25, 'tran_og22', 'evt_o22_a', 'ref_o22', 'USD');
  _r := public.mark_guest_payment(_g, 'refunded', 25, 'tran_og22', 'evt_o22_b', 'ref_o22', 'USD');
  SELECT * INTO _x FROM public.guest_supports WHERE id = _g;
  IF _r->>'outcome' <> 'replayed' OR _x.refunded_amount <> 25 OR _x.status <> 'claimed'
     OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — ردُّ نصف شهر الضيف مرّتين أنهى كفالته: % % %', _r, _x.status, _x.refunded_amount;
  END IF;
  RAISE NOTICE 'PASS — ردُّ الضيف مرّةً واحدة، وكفالته باقية';
END $$;

-- ٦) ردٌّ بعملةٍ ليست عملة الدفعة لا يُقارن بها ولا يُبلَّغ به بغير عملته
DO $$
DECLARE _s UUID := pg_temp.live(9, '2027-10-05 10:00+00'); _r JSONB; _g UUID := pg_temp.guest(23, now() - interval '5 days', 2);
BEGIN
  _r := public.mark_provider_payment(_s, 'creem', 'tran_o1_09', NULL, 'refunded', 60, 'evt_o9_a', 'ref_o9', 'PLN');
  IF _r->>'outcome' <> 'needs_review' OR (SELECT refunded_amount FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_o1_09') <> 0
     OR pg_temp.issue('tran_o1_09', 'refund_unmatched') IS DISTINCT FROM 'open 60 PLN'
     OR EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'b3a00000-0000-4000-8000-000000000001' AND title LIKE 'رُدّ%' AND body LIKE '%60%') THEN
    RAISE EXCEPTION 'FAIL — ستّون زلوتي رُدّت خمسين دولاراً: % / %', _r, pg_temp.issue('tran_o1_09', 'refund_unmatched');
  END IF;
  _r := public.mark_guest_payment(_g, 'refunded', 60, 'tran_og23', 'evt_o23_a', 'ref_o23', 'PLN');
  IF _r->>'outcome' <> 'needs_review' OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'claimed'
     OR (SELECT status FROM public.sponsorships WHERE id = (SELECT s FROM guest_case WHERE n = 23)) <> 'active'
     OR pg_temp.issue('tran_og23', 'refund_unmatched') IS DISTINCT FROM 'open 60 PLN' THEN
    RAISE EXCEPTION 'FAIL — ردٌّ صغير بعملة الدافع أنهى كفالة الضيف: %', _r;
  END IF;
  RAISE NOTICE 'PASS — ردٌّ بعملة الدافع لا يُحسب يُرفع للإدارة وحده';
END $$;

-- ٧) صفحة البطاقة لصاحب بريدها وحده
DO $$
DECLARE _a UUID := pg_temp.live(10, '2027-10-05 10:00+00', 1); _b UUID := pg_temp.live(11, '2027-10-05 10:00+00', 2);
        _c UUID := pg_temp.live(12, '2027-10-05 10:00+00', 3); _r JSONB; _g UUID;
  _u1 UUID := 'b3a00000-0000-4000-8000-000000000001'; _u2 UUID := 'b3a00000-0000-4000-8000-000000000002';
BEGIN
  PERFORM public.billing_state_apply(_a, 'creem', 'cus_o_1', NULL, NULL, now());
  _r := public.billing_portal_ref(_a, _u1);
  IF _r->>'payer' IS DISTINCT FROM 'unknown' OR _r->>'customer_id' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — عميلٌ لا يُعرف بريده فُتح: %', _r; END IF;
  PERFORM public.billing_state_apply(_a, 'creem', 'cus_o_1', NULL, NULL, now(), NULL, ' Order-1@Example.test ');
  _r := public.billing_portal_ref(_a, _u1);
  IF _r <> '{"provider":"creem","payer":"self","customer_id":"cus_o_1","subscription_id":"sub_o10"}'::jsonb THEN
    RAISE EXCEPTION 'FAIL — صاحب البريد لا تُفتح له: %', _r;
  END IF;
  -- دفع كفالته ببريد غيره
  PERFORM public.billing_state_apply(_b, 'creem', 'cus_o_2', NULL, NULL, now(), NULL, 'order-1@example.test');
  _r := public.billing_portal_ref(_b, _u2);
  IF _r->>'payer' <> 'other' OR _r->>'customer_id' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — فُتحت صفحة بريدٍ ليس بريده: %', _r; END IF;
  -- وعميلٌ واحد في حسابين: لا يُفتح لأيّهما، فصفحته تعرض مشتريات الاثنين.
  PERFORM public.billing_state_apply(_b, 'creem', 'cus_o_1', NULL, NULL, now(), NULL, 'order-2@example.test');
  IF public.billing_portal_ref(_b, _u2)->>'payer' <> 'other' OR public.billing_portal_ref(_a, _u1)->>'payer' <> 'other' THEN
    RAISE EXCEPTION 'FAIL — عميلٌ يحمله حسابان فُتح لأحدهما';
  END IF;
  -- وبريدُ حسابٍ لم يُؤكَّد لا يثبت شيئاً
  PERFORM public.billing_state_apply(_c, 'creem', 'cus_o_3', NULL, NULL, now(), NULL, 'order-3@example.test');
  IF public.billing_portal_ref(_c, 'b3a00000-0000-4000-8000-000000000003')->>'payer' <> 'other' THEN
    RAISE EXCEPTION 'FAIL — بريدٌ غير مؤكَّد فتح صفحة البطاقة';
  END IF;
  -- وعميلٌ جديد بلا بريد لا يرث بريد السابق
  PERFORM public.billing_state_apply(_c, 'creem', 'cus_o_4', NULL, NULL, now());
  IF (SELECT customer_email_hash FROM public.sponsorship_billing WHERE sponsorship_id = _c) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — بريدُ عميلٍ سابق بقي على عميلٍ جديد';
  END IF;
  -- ومن ربط دعماً دفعه غيره: صفحة الدافع ليست له. ومن دفعه بنفسه تُفتح له من يوم الربط.
  PERFORM pg_temp.guest(24, now() - interval '3 days', 2);
  IF public.billing_portal_ref((SELECT s FROM guest_case WHERE n = 24), _u2)->>'payer' <> 'self' THEN
    RAISE EXCEPTION 'FAIL — من دفع وربط ببريده لا تُفتح له';
  END IF;
  UPDATE public.sponsorship_billing SET customer_email_hash = public.cc_email_hash('payer-x@example.test')
   WHERE sponsorship_id = (SELECT s FROM guest_case WHERE n = 24);
  IF public.billing_portal_ref((SELECT s FROM guest_case WHERE n = 24), _u2)->>'payer' <> 'other' THEN
    RAISE EXCEPTION 'FAIL — من ربط دعم غيره فُتحت له صفحة الدافع';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sponsorship_billing WHERE to_jsonb(sponsorship_billing)::text LIKE '%@%') THEN
    RAISE EXCEPTION 'FAIL — بريدٌ صريح في سجلّ البطاقة';
  END IF;
  RAISE NOTICE 'PASS — صفحة البطاقة لمن بريدُها بريدُ حسابه المؤكَّد، ولا يشاركه فيها حساب';
END $$;

-- ٨) إيقافنا نحن عند مهلة المطالبة لا يفكّ حجز الطفل قبل اليوم التاسع والثلاثين
DO $$
DECLARE _g UUID := pg_temp.guest(25, now() - interval '26 days'); _g2 UUID := pg_temp.guest(26, now() - interval '5 days'); _until TIMESTAMPTZ; _r JSONB; _h TEXT := (SELECT h FROM guest_case WHERE n = 25);
BEGIN
  UPDATE public.guest_supports SET sub_stop_state = 'pending' WHERE id = _g;
  PERFORM public.mark_guest_subscription_stop(_g, true, NULL);
  SELECT reserved_until INTO _until FROM public.guest_supports WHERE id = _g;
  PERFORM public.guest_subscription_event(_g, 'canceled', 'sub_og25', now());
  IF _until IS NULL OR (SELECT reserved_until FROM public.guest_supports WHERE id = _g) IS DISTINCT FROM _until
     OR public.guest_child_free('b3c00000-0000-4000-8000-000000000025', NULL) THEN
    RAISE EXCEPTION 'FAIL — إيقافنا نحن فكّ حجز الطفل';
  END IF;
  UPDATE public.guest_supports SET payer_email = 'order-2@example.test' WHERE id = _g;
  PERFORM pg_temp.act_as(2);
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'resume_needed' THEN RAISE EXCEPTION 'FAIL — المطالبة داخل الحجز: %', _r; END IF;
  -- وإلغاؤه هو من صفحة المزوّد يفكّه في الحال
  PERFORM public.guest_subscription_event(_g2, 'canceled', 'sub_og26', now());
  IF (SELECT reserved_until FROM public.guest_supports WHERE id = _g2) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — ألغى الضيف وبقي الحجز'; END IF;
  RAISE NOTICE 'PASS — الحجز إلى أجله حين نوقف نحن، ويُفكّ حين يلغي هو';
END $$;

-- ٩) تجديدٌ تعثّر قبل الإصدار: يُعرض من يوم الإصدار
DO $$
DECLARE _s UUID; _n INT;
  _at CONSTANT TIMESTAMPTZ[] := ARRAY['2027-10-05 10:00+00', '2027-10-05 10:00+00', '2027-10-05 10:00+00'];
BEGIN
  FOR _n IN 13..15 LOOP
    _s := pg_temp.live(_n, '2027-10-05 10:00+00');
    UPDATE public.sponsorship_billing SET provider_status = NULL, provider_status_at = NULL, provider_status_since = NULL WHERE sponsorship_id = _s;
    INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, signature_verified, processed_at, payload)
    SELECT 'creem', 'evt_o' || _n || '_' || e.t || e.d, 'x', _s, true, now(), jsonb_build_object('eventType', 'subscription.' || e.t,
             'created_at', extract(epoch FROM e.d::timestamptz) * 1000,
             'object', jsonb_build_object('id', 'sub_o' || _n, 'current_period_start_date', '2027-10-05T10:00:00Z', 'current_period_end_date', '2027-11-05T10:00:00Z'))
      FROM (VALUES (13, 'paid', '2027-10-05 10:00+00'), (13, 'past_due', '2027-11-05 10:01+00'), (13, 'past_due', '2027-11-08 10:01+00'), (13, 'expired', '2027-11-06 02:00+00'),
                   (14, 'past_due', '2027-11-05 10:01+00'), (14, 'paid', '2027-11-08 10:00+00'), (15, 'active', '2027-10-05 10:00+00')) e(n, t, d)
     WHERE e.n = _n;
  END LOOP;
  IF public.sponsorship_billing_backfill() <> 1 OR public.sponsorship_billing_backfill() <> 0 THEN RAISE EXCEPTION 'FAIL — ملءُ الحال لغير المتعثّر، أو مرّتين'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sponsorship_billing WHERE sponsorship_id = 'b3d00000-0000-4000-8000-000000000013'
                  AND provider_status = 'past_due' AND past_due_month = '2027-11-01' AND past_due_since = '2027-11-05 10:01+00'
                  AND provider_status_at = '2027-11-08 10:01+00') THEN
    RAISE EXCEPTION 'FAIL — تعثّرٌ سابق للإصدار لم يُعرف: %', (SELECT to_jsonb(b) FROM public.sponsorship_billing b WHERE sponsorship_id = 'b3d00000-0000-4000-8000-000000000013');
  END IF;
  PERFORM pg_temp.act_as(1);
  IF NOT public.my_giving_state()->'sponsorships' @> '[{"id":"b3d00000-0000-4000-8000-000000000013","past_due_month":"2027-11"}]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — صاحب التعثّر السابق لا يراه';
  END IF;
  RAISE NOTICE 'PASS — تعثّرٌ سابق للإصدار يُعرض من يومه، ومن دفع بعده لا يُقال له شيء';
END $$;

-- ١٠) الردّ والمنازعة قبل الخصم الذي هما عليه
DO $$
DECLARE _s UUID := pg_temp.live(16, '2027-10-05 10:00+00'); _q UUID := pg_temp.live(17, '2027-10-05 10:00+00'); _nov TIMESTAMPTZ := '2027-11-05 10:00+00'; _p public.sponsorship_payments;
BEGIN
  -- ردّان جزئيّان قبل خصمهما، والأوّل أُعيد إرساله
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o16', NULL, 'refunded', 10, 'evt_o16_a', 'ref_o16_a', 'USD');
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o16', NULL, 'refunded', 10, 'evt_o16_a2', 'ref_o16_a', 'USD');
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o16', NULL, 'refunded', 15, 'evt_o16_b', 'ref_o16_b', 'USD');
  IF pg_temp.issue('tran_o16', 'refund_unmatched') IS DISTINCT FROM 'open 25 USD' THEN
    RAISE EXCEPTION 'FAIL — ردّان بلا خصم: %', pg_temp.issue('tran_o16', 'refund_unmatched');
  END IF;
  PERFORM pg_temp.pay(_s, 'tran_o16', _nov, _nov);
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_o16';
  IF _p.status <> 'paid' OR _p.refunded_amount <> 25 OR pg_temp.issue('tran_o16', 'refund_unmatched') NOT LIKE 'resolved%' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ رُدّ بعضه قبل وصوله: % % %', _p.status, _p.refunded_amount, pg_temp.issue('tran_o16', 'refund_unmatched');
  END IF;
  -- وإعادة إرسال أيّهما بعدها بلا أثر
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_o16', NULL, 'refunded', 15, 'evt_o16_b2', 'ref_o16_b', 'USD');
  IF (SELECT refunded_amount FROM public.sponsorship_payments WHERE id = _p.id) <> 25 THEN RAISE EXCEPTION 'FAIL — ردٌّ طُبّق مرّتين'; END IF;
  -- ومنازعةٌ سبقت خصمها: تُنهي الكفالة كما لو وصلت بعده
  PERFORM public.mark_provider_payment(_q, 'creem', 'tran_o17', NULL, 'disputed', NULL, 'evt_o17', 'dis_o17');
  PERFORM pg_temp.pay(_q, 'tran_o17', _nov, _nov);
  IF (SELECT status FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_o17') <> 'disputed'
     OR (SELECT status FROM public.sponsorships WHERE id = _q) <> 'cancelled'
     OR pg_temp.issue('tran_o17', 'payment_disputed') NOT LIKE 'open%' OR pg_temp.issue('tran_o17', 'dispute_unmatched') NOT LIKE 'resolved%' THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ سبقت خصمها لم تُطبَّق عليه';
  END IF;
  RAISE NOTICE 'PASS — ردٌّ ومنازعةٌ سبقا خصمهما يُطبَّقان حين يصل';
END $$;

-- ١١) تجديدٌ يحمل طلب شهرٍ سابق شهرٌ جديد، لا إعادة
DO $$
DECLARE _s UUID := pg_temp.live(18, '2027-10-05 10:00+00'); _ref TEXT;
BEGIN
  PERFORM pg_temp.pay(_s, 'ord_o18', '2027-11-05 10:00+00', '2027-11-05 10:00+00');
  IF public.provider_payment_ref('creem', 'tran_o18_nov', 'ord_o18', '2027-11-05 10:00+00') <> 'ord_o18'
     OR public.provider_payment_ref('creem', 'tran_o18_nov', 'ord_o18', '2027-10-25 10:00+00') <> 'ord_o18'
     OR public.provider_payment_ref('creem', 'tran_o18_nov', 'ord_o18') <> 'ord_o18' THEN
    RAISE EXCEPTION 'FAIL — الشهر نفسه لا يُعرف بطلبه';
  END IF;
  _ref := public.provider_payment_ref('creem', 'tran_o18_dec', 'ord_o18', '2027-12-05 10:00+00');
  PERFORM pg_temp.pay(_s, _ref, '2027-12-05 10:00+00', '2027-12-05 10:00+00');
  IF _ref <> 'tran_o18_dec' OR pg_temp.paid(_s) <> '2027-10:tran_o1_18 2027-11:ord_o18 2027-12:tran_o18_dec' THEN
    RAISE EXCEPTION 'FAIL — تجديدٌ بطلب شهرٍ سابق ضاع: % / %', _ref, pg_temp.paid(_s);
  END IF;
  RAISE NOTICE 'PASS — الطلب يُقبل مرجعاً للمدّة نفسها وحدها';
END $$;

-- ١٢) تجديدٌ خُصم بعملة الدافع: الشهر مدفوعٌ في مكانه، والرقم الآخر أمام الإدارة
DO $$
DECLARE _s UUID := pg_temp.live(19, '2027-10-05 10:00+00'); _nov TIMESTAMPTZ := '2027-11-05 10:00+00'; _r JSONB; _m public.money_issues;
BEGIN
  _r := public.record_provider_charge(_s, 'creem', 'evt_o19', 'tran_o19', NULL, 'sub_o19', 50, 'USD', _nov, _nov, 189.85, 'PLN');
  SELECT * INTO _m FROM public.money_issues WHERE provider_payment_id = 'tran_o19' AND kind = 'amount_mismatch';
  IF _r->>'outcome' <> 'recorded' OR pg_temp.paid(_s) <> '2027-10:tran_o1_19 2027-11:tran_o19'
     OR _m.amount IS DISTINCT FROM 189.85 OR _m.currency <> 'PLN' OR _m.detail->>'reason' <> 'payer_currency' THEN
    RAISE EXCEPTION 'FAIL — تجديدٌ بعملة الدافع: % / %', _r, to_jsonb(_m);
  END IF;
  -- وما لا يُعرف سعره يُرفع بشهره، ولا يُقيَّد بعملةٍ ليست له
  _r := public.record_provider_charge(_s, 'creem', 'evt_o19b', 'tran_o19b', NULL, 'sub_o19', 189.85, 'PLN', '2028-01-02 10:00+00', '2027-12-05 10:00+00');
  SELECT * INTO _m FROM public.money_issues WHERE provider_payment_id = 'tran_o19b';
  IF _r->>'outcome' <> 'refused' OR _m.kind <> 'currency_mismatch' OR _m.detail->>'month' IS DISTINCT FROM '2027-12' THEN
    RAISE EXCEPTION 'FAIL — بندُ العملة بلا شهره: %', to_jsonb(_m);
  END IF;
  RAISE NOTICE 'PASS — من خُصم بعملته: شهرُه لا يضيع ولا يُقيَّد بغير مكانه';
END $$;

-- ١٣) السجلّ يقول الخصم التالي كما يقوله المزوّد، ويسكت حيث لا خصم
DO $$
DECLARE _s UUID := pg_temp.live(20, now() - interval '3 days'); _next TIMESTAMPTZ := date_trunc('second', now() + interval '27 days');
BEGIN
  PERFORM public.billing_state_apply(_s, 'creem', 'cus_o_20', 'active', _next, now());
  PERFORM pg_temp.act_as(1);
  IF (public.sponsorship_ledger(_s)->'sponsorship'->>'next_charge_at')::timestamptz IS DISTINCT FROM _next THEN
    RAISE EXCEPTION 'FAIL — الخصم التالي في السجلّ: %', public.sponsorship_ledger(_s)->'sponsorship';
  END IF;
  PERFORM public.billing_state_apply(_s, 'creem', NULL, 'past_due', _next, now());
  IF public.sponsorship_ledger(_s)->'sponsorship'->>'next_charge_at' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — «الدفعة القادمة» وبطاقته متعثّرة'; END IF;
  PERFORM public.billing_state_apply(_s, 'creem', NULL, 'active', _next, now());
  PERFORM pg_temp.state(_s, 'ending', now(), _next);
  IF public.sponsorship_ledger(_s)->'sponsorship'->>'next_charge_at' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — «الدفعة القادمة» لكفالةٍ تنتهي'; END IF;
  -- وموعدٌ مضى لا يُقال
  UPDATE public.sponsorship_billing SET next_charge_on = now() - interval '1 day' WHERE sponsorship_id = _s;
  UPDATE public.sponsorships SET cancel_effective_at = NULL, cancel_requested_at = NULL WHERE id = _s;
  IF public.sponsorship_ledger(_s)->'sponsorship'->>'next_charge_at' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — «الدفعة القادمة» في يومٍ مضى'; END IF;
  RAISE NOTICE 'PASS — السجلّ والخصم التالي';
END $$;

-- الطفل المكفول يخرج من طريقه الحقيقي: مديرٌ يطلب، واثنان يوافقان.
CREATE FUNCTION pg_temp.leaves(_orphan UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _r UUID; _who UUID; _n INT := 0;
BEGIN
  FOREACH _who IN ARRAY ARRAY[pg_temp.tf_user('order-a@example.test'), pg_temp.tf_user('order-b@example.test'), pg_temp.tf_user('order-c@example.test')] LOOP
    _n := _n + 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', _who, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    IF _n = 1 THEN _r := public.admin_request_unlock(_orphan, 'archive', '{"exit_reason":"returned_to_family"}', 'قرارٌ مكتوب في ملف الطفل');
    ELSE PERFORM public.admin_approve_unlock(_r); END IF;
  END LOOP;
  PERFORM public.admin_apply_unlock(_r);
  PERFORM set_config('request.jwt.claims', '', true);
END $$;
-- ١٤) تجديدٌ خُصم قبل نهاية الكفالة ووصل خبره بعدها شهرٌ عاديّ، ولا يعيدها. وما خُصم بعد نهايتها يُردّ.
DO $$
DECLARE _s UUID; _t TIMESTAMPTZ := date_trunc('second', now()); _r JSONB; _x public.sponsorships;
BEGIN
  -- انتهت عند المزوّد قبل ساعة، ووصل خبر نهايتها الآن، ثم خصمٌ سبقها بدقيقة، ثم خصمٌ تلاها بدقيقة.
  _s := pg_temp.live(22, _t - interval '31 days');
  PERFORM pg_temp.state(_s, 'cancelled', _t - interval '1 hour');
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  IF _x.ended_at IS DISTINCT FROM _t - interval '1 hour' THEN RAISE EXCEPTION 'FAIL — تنتهي بوصول الخبر لا بوقتها: %', _x.ended_at; END IF;
  DELETE FROM public.notifications WHERE entity_id = _s;
  _r := pg_temp.pay(_s, 'tran_late_before', _t - interval '61 minutes', _t - interval '61 minutes');
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  IF _r->>'outcome' <> 'recorded' OR pg_temp.issue('tran_late_before', 'charge_after_end') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — خصمٌ سبق نهايتها رُفض: %', _r;
  END IF;
  IF _x.status <> 'cancelled' OR _x.ended_at <> _t - interval '1 hour' OR _x.provider_cancel_state = 'pending' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ متأخّر أعاد كفالةً انتهت: % %', _x.status, _x.ended_at;
  END IF;
  IF (SELECT string_agg(title, ',') FROM public.notifications WHERE entity_id = _s) IS DISTINCT FROM 'وصلت دفعةٌ سبقت نهاية كفالتك' THEN
    RAISE EXCEPTION 'FAIL — خبره لصاحبها: %', (SELECT string_agg(title, ',') FROM public.notifications WHERE entity_id = _s);
  END IF;
  -- وانتهت بغير طلبه: القرار في شهريها يُفتح الآن.
  IF (SELECT m.amount FROM public.money_issues m WHERE m.sponsorship_id = _s AND m.kind = 'charge_held_month' AND m.status = 'open') IS DISTINCT FROM 100 THEN
    RAISE EXCEPTION 'FAIL — شهرٌ وصل بعد نهايتها ولا يُسأل عنه';
  END IF;
  IF pg_temp.pay(_s, 'tran_late_before', _t - interval '61 minutes', NULL)->>'outcome' <> 'replay' THEN RAISE EXCEPTION 'FAIL — قُيّد مرّتين'; END IF;
  _r := pg_temp.pay(_s, 'tran_late_after', _t - interval '59 minutes', NULL);
  IF _r->>'reason' IS DISTINCT FROM 'charge_after_end' THEN RAISE EXCEPTION 'FAIL — خصمٌ بعد نهايتها قُبل: %', _r; END IF;

  -- وأنهاها صاحبها حالاً: ما خُصم قبل ضغطته شهرٌ يُرسل لطفله، بلا سؤال.
  _s := pg_temp.live(23, _t - interval '31 days');
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = _t - interval '10 minutes', cancel_requested_at = _t - interval '10 minutes', end_reason = 'sponsor_cancelled' WHERE id = _s;
  _r := pg_temp.pay(_s, 'tran_late_own', _t - interval '11 minutes', NULL);
  IF _r->>'outcome' <> 'recorded' OR EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s) THEN RAISE EXCEPTION 'FAIL — خصمٌ سبق ضغطته: %', _r; END IF;

  -- وغادر الطفل بعد الخصم وقبل وصول خبره: يُقيَّد، والقرار يذكره.
  _s := pg_temp.live(24, _t - interval '31 days');
  PERFORM pg_temp.leaves('b3c00000-0000-4000-8000-000000000024');
  _r := pg_temp.pay(_s, 'tran_late_left', _t - interval '5 minutes', NULL);
  IF _r->>'outcome' <> 'recorded' OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'completed'
     OR (SELECT m.amount FROM public.money_issues m WHERE m.sponsorship_id = _s AND m.kind = 'charge_held_month' AND m.status = 'open') IS DISTINCT FROM 100 THEN
    RAISE EXCEPTION 'FAIL — خصمٌ سبق مغادرة الطفل: %', _r;
  END IF;
  IF pg_temp.pay(_s, 'tran_late_gone', _t + interval '1 minute', NULL)->>'reason' IS DISTINCT FROM 'charge_after_end' THEN RAISE EXCEPTION 'FAIL — خصمٌ بعد مغادرته قُبل'; END IF;

  -- وكفالةٌ لم تبدأ وأُغلق طلبها: لا يفتحها خصمٌ سبق الإغلاق، ويُردّ.
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES ('b3d00000-0000-4000-8000-000000000025', 'b3a00000-0000-4000-8000-000000000001', 'b3c00000-0000-4000-8000-000000000025', 50, 'USD', 'pending_payment', 'creem');
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = _t, end_reason = 'sponsor_cancelled' WHERE id = 'b3d00000-0000-4000-8000-000000000025';
  _r := pg_temp.pay('b3d00000-0000-4000-8000-000000000025', 'tran_late_never', _t - interval '1 minute', NULL);
  IF _r->>'reason' IS DISTINCT FROM 'charge_after_end' THEN RAISE EXCEPTION 'FAIL — كفالةٌ لم تبدأ فتحها خصمٌ سبق إغلاقها: %', _r; END IF;
  RAISE NOTICE 'PASS — الخصم يُحكم بوقته لا بوقت وصول خبره';
END $$;

-- خبرٌ سُجّل بتوقيعه ولم يُطبَّق: قاعدةٌ كانت بلا الهجرات، أو عطلٌ طال عن إعادات المزوّد.
CREATE FUNCTION pg_temp.waiting() RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(e.provider_event_id, ' ' ORDER BY w.n), '')
    FROM jsonb_array_elements(public.payment_events_waiting(100)) WITH ORDINALITY w(x, n) JOIN public.payment_events e ON e.id = (w.x->>'id')::uuid
   WHERE e.provider_event_id LIKE 'evt\_wait%';
$$;
CREATE FUNCTION pg_temp.replayed(_ev TEXT, _error TEXT DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT public.payment_event_replayed((SELECT id FROM public.payment_events WHERE provider_event_id = _ev), _error, 50, 'usd', 'tran_' || _ev);
$$;
CREATE FUNCTION pg_temp.unapplied(_ev TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(concat_ws(' ', status, amount::float8, currency), ','), '') FROM public.money_issues WHERE kind = 'event_unapplied' AND provider_event_id = _ev;
$$;
DO $$
DECLARE _row JSONB;
BEGIN
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, payload, signature_verified, created_at, error, processed_at) VALUES
    ('creem', 'evt_wait_a', 'checkout.completed', '{"customer":{"email":"payer@example.test"}}', true, now() - interval '3 days', 'function does not exist', NULL),
    ('creem', 'evt_wait_b', 'subscription.paid', '{}', true, now() - interval '2 days', 'function does not exist', NULL),
    ('creem', 'evt_wait_c', 'refund.created', '{}', true, now() - interval '1 day', NULL, NULL),
    ('creem', 'evt_wait_new', 'subscription.paid', '{}', true, now() - interval '9 minutes', NULL, NULL),
    ('creem', 'evt_wait_unsigned', 'subscription.paid', '{}', false, now() - interval '1 day', NULL, NULL),
    ('creem', 'evt_wait_done', 'subscription.paid', '{}', true, now() - interval '1 day', NULL, now());
  -- ما يعالجه الخادم الآن، وما لا توقيع له، وما طُبّق: لا يُعاد.
  IF pg_temp.waiting() <> 'evt_wait_a evt_wait_b evt_wait_c' THEN RAISE EXCEPTION 'FAIL — ما ينتظر الإعادة: %', pg_temp.waiting(); END IF;

  -- فشل ثانيةً: بندٌ واحد مهما أُعيد، بلا نصّ الخطأ ولا الحمولة، ويتأخّر عمّا لم يُجرَّب، ويبقى يُعاد.
  PERFORM pg_temp.replayed('evt_wait_a', 'لا صاحب له payer@example.test');
  PERFORM pg_temp.replayed('evt_wait_a', 'لا صاحب له payer@example.test');
  IF pg_temp.unapplied('evt_wait_a') <> 'open 50 USD' THEN RAISE EXCEPTION 'FAIL — بندُ ما فشل: %', pg_temp.unapplied('evt_wait_a'); END IF;
  SELECT to_jsonb(m) INTO _row FROM public.money_issues m WHERE provider_event_id = 'evt_wait_a';
  IF _row::text ~ 'example\.test|لا صاحب' OR _row->'detail'->>'payment_ref' <> 'tran_evt_wait_a' OR _row->'detail'->>'event_type' <> 'checkout.completed' THEN
    RAISE EXCEPTION 'FAIL — تفصيل البند: %', _row;
  END IF;
  IF pg_temp.waiting() <> 'evt_wait_b evt_wait_c evt_wait_a' THEN RAISE EXCEPTION 'FAIL — ترتيب الإعادة: %', pg_temp.waiting(); END IF;

  -- طُبّق في دورٍ لاحق، أو بإعادة المزوّد نفسه: يُغلق بندُه ولا يُعاد.
  PERFORM pg_temp.replayed('evt_wait_a');
  PERFORM pg_temp.replayed('evt_wait_b', 'عطل');
  UPDATE public.payment_events SET processed_at = now(), error = NULL WHERE provider_event_id = 'evt_wait_b';
  IF pg_temp.unapplied('evt_wait_a') || '|' || pg_temp.unapplied('evt_wait_b') <> 'resolved 50 USD|resolved 50 USD' OR pg_temp.waiting() <> 'evt_wait_c' THEN
    RAISE EXCEPTION 'FAIL — بندُ ما طُبّق: % % %', pg_temp.unapplied('evt_wait_a'), pg_temp.unapplied('evt_wait_b'), pg_temp.waiting();
  END IF;
  -- ونتيجةٌ متأخّرة لما طُبّق لا تفتحه ثانية.
  PERFORM pg_temp.replayed('evt_wait_b', 'عطلٌ قديم');
  IF (SELECT processed_at IS NULL OR error IS NOT NULL FROM public.payment_events WHERE provider_event_id = 'evt_wait_b') THEN RAISE EXCEPTION 'FAIL — نتيجةٌ متأخّرة فتحت ما طُبّق'; END IF;

  -- وأغلقه مديرٌ بيده: سُوّي، ولا يُعاد.
  PERFORM pg_temp.replayed('evt_wait_c', 'لا صاحب له');
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = 'سُوّي باليد' WHERE provider_event_id = 'evt_wait_c';
  IF pg_temp.waiting() <> '' THEN RAISE EXCEPTION 'FAIL — ما سوّاه مديرٌ يُعاد: %', pg_temp.waiting(); END IF;
  IF has_function_privilege('authenticated', 'public.payment_events_waiting(integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.payment_event_replayed(uuid,text,numeric,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — إعادة الأخبار للخادم وحده';
  END IF;
  RAISE NOTICE 'PASS — ما سُجّل ولم يُطبَّق يُعاد، وما لا يُطبَّق بندٌ واحد لمدير';
END $$;
ROLLBACK;
