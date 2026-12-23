-- البطاقة المتعثّرة وحال الاشتراك (20261230100000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('b1a00000-0000-4000-8000-000000000001', 'bill-1@example.test', now(), '{}'),
  ('b1a00000-0000-4000-8000-000000000002', 'bill-2@example.test', now(), '{}'),
  ('b1a00000-0000-4000-8000-000000000003', 'bill-org@example.test', now(), '{"role":"care_org"}'),
  ('b1a00000-0000-4000-8000-000000000004', 'bill-guardian@example.test', now(), '{}'),
  ('b1a00000-0000-4000-8000-00000000000a', 'l1-old@example.test', now(), '{}');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('b1b00000-0000-4000-8000-000000000001', 'b1a00000-0000-4000-8000-000000000003', 'جهة الاختبار', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code, org_id, guardian_id)
SELECT ('b1c00000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'BIL-' || n, 'اسمٌ سرّيّ ' || n, 300, 'EUR',
       'approved', now(), 'SN', 'SN', 'b1b00000-0000-4000-8000-000000000001', 'b1a00000-0000-4000-8000-000000000004'
  FROM generate_series(1, 20) n;
-- المال الجديد لا يُؤخذ إلا حيث يمكن إرساله: لجهة الاختبار إعدادٌ معتمد.
SELECT pg_temp.tf_setting('b1b00000-0000-4000-8000-000000000001', 'SN');

-- دفعةٌ قديمة في الساعات الثلاث الأخيرة من الشهر (UTC)، أوّل فاتورةٍ في سنتها: رقم إيصالها ثابت.
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at)
VALUES ('b1c00000-0000-4000-8000-00000000000a', 'L1-OLD', 'اسمٌ سرّيّ قديم', 300, 'EUR', 'approved', '2026-01-01');
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, started_at)
VALUES ('b1d00000-0000-4000-8000-00000000000a', 'b1a00000-0000-4000-8000-00000000000a', 'b1c00000-0000-4000-8000-00000000000a',
        60, 'EUR', 'active', 'creem', 'sub_l1_old', '2026-10-01 09:00+00');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
VALUES ('b1d00000-0000-4000-8000-00000000000a', 'b1a00000-0000-4000-8000-00000000000a', 60, 'EUR', 'paid', 'creem', 'ord_l1_old', '2026-10-31 22:00+00');

-- كفالةٌ جارية: حاجتها 60 يورو، ويُخصم من الكافل 70 دولاراً. دُفع شهرها الأوّل في ديسمبر.
CREATE FUNCTION pg_temp.live(_n INT, _paid TIMESTAMPTZ DEFAULT '2027-12-05 10:00+00') RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _x TEXT := lpad(_n::text, 2, '0'); _id UUID := ('b1d00000-0000-4000-8000-0000000000' || _x)::uuid;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider,
         charge_amount, charge_currency, fx_pair, fx_rate, fx_as_of, fx_source)
  VALUES (_id, 'b1a00000-0000-4000-8000-000000000001', ('b1c00000-0000-4000-8000-0000000000' || _x)::uuid,
          60, 'EUR', 'pending_payment', 'creem', 70, 'USD', 'EUR/USD', 1.1666667, now(), 'اختبار');
  PERFORM public.record_provider_charge(_id, 'creem', 'evt_first_' || _x, 'tran_first_' || _x, NULL, 'sub_' || _x, 70, 'USD', _paid);
  DELETE FROM public.notifications WHERE entity_id = _id;
  RETURN _id;
END $$;
CREATE FUNCTION pg_temp.fail(_s UUID, _event TEXT, _at TIMESTAMPTZ, _amount NUMERIC DEFAULT NULL, _cur TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE sql AS $$
  SELECT public.record_provider_failure(_s, 'creem', _event, NULL, NULL, _amount, _cur, 'card_declined', _at,
           (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s))->>'outcome';
$$;
CREATE FUNCTION pg_temp.pay(_s UUID, _ref TEXT, _at TIMESTAMPTZ) RETURNS TEXT LANGUAGE sql AS $$
  SELECT public.record_provider_charge(_s, 'creem', 'evt_' || _ref, _ref, NULL,
           (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s), 70, 'USD', _at)->>'outcome';
$$;
CREATE FUNCTION pg_temp.state(_s UUID, _status TEXT, _at TIMESTAMPTZ, _next TIMESTAMPTZ DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT public.billing_state_apply(_s, 'creem', 'cus_1', _status, _next, _at);
$$;
CREATE FUNCTION pg_temp.month(_ref TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT to_char(period_start, 'YYYY-MM') FROM public.sponsorship_payments WHERE provider_payment_id = _ref;
$$;
CREATE FUNCTION pg_temp.told(_s UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(kind::text || ':' || entity, ',' ORDER BY created_at, kind::text, entity) FROM public.notifications WHERE entity_id = _s;
$$;

-- ١) التجديد المتعثّر ثم استرجاعه
DO $$
DECLARE _s UUID := pg_temp.live(1); _p public.sponsorship_payments; _b public.sponsorship_billing; _n public.notifications; _r TEXT;
BEGIN
  IF pg_temp.fail(_s, 'evt_f1', '2028-01-05 10:00+00') <> 'recorded'
     OR pg_temp.fail(_s, 'evt_f1', '2028-01-05 10:00+00') <> 'replay'
     OR pg_temp.fail(_s, 'evt_f2', '2028-01-08 10:00+00') <> 'repeated'
     OR pg_temp.fail(_s, 'evt_f3', '2028-01-15 10:00+00') <> 'repeated' THEN
    RAISE EXCEPTION 'FAIL — محاولات الشهر الواحد لا تُعرف محاولات';
  END IF;
  SELECT * INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed';
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s;
  IF (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed') <> 1
     OR pg_temp.told(_s) <> 'payment_failed:sponsorship' OR _b.past_due_count <> 3
     OR _b.past_due_month <> '2028-01-01' OR _b.provider_status <> 'past_due' THEN
    RAISE EXCEPTION 'FAIL — ثلاث محاولات صارت أكثر من سطرٍ أو إشعار: % / %', pg_temp.told(_s), to_jsonb(_b);
  END IF;
  -- عملة التحصيل ومبلغه، لا عملة الحاجة.
  IF _p.amount <> 70 OR _p.currency <> 'USD' OR _p.period_start <> '2028-01-01' THEN
    RAISE EXCEPTION 'FAIL — السطر المتعثّر بغير عملة التحصيل: % %', _p.amount, _p.currency;
  END IF;
  SELECT * INTO _n FROM public.notifications WHERE entity_id = _s;
  IF _n.title <> 'لم يكتمل دفع كفالتك هذا الشهر' OR _n.body NOT LIKE '%70 $%' OR _n.body NOT LIKE '%حدّث بطاقتك%'
     OR _n.link <> '/dashboard' THEN
    RAISE EXCEPTION 'FAIL — نصّ التعثّر: % / %', _n.title, _n.body;
  END IF;
  RAISE NOTICE 'PASS — ثلاث محاولات: سطرٌ واحد بعملة التحصيل وإشعارٌ واحد';

  -- نجحت المحاولة في الثالث من فبراير: شهر يناير هو الذي دُفع.
  IF pg_temp.pay(_s, 'tran_jan', '2028-02-03 10:00+00') <> 'recorded' OR pg_temp.month('tran_jan') <> '2028-01' THEN
    RAISE EXCEPTION 'FAIL — الاسترجاع لم يملأ الشهر المتعثّر: %', pg_temp.month('tran_jan');
  END IF;
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s;
  IF _b.past_due_since IS NOT NULL OR _b.past_due_month IS NOT NULL OR _b.past_due_count <> 0 OR _b.provider_status <> 'active' THEN
    RAISE EXCEPTION 'FAIL — بقي التعثّر بعد الاسترجاع: %', to_jsonb(_b);
  END IF;
  PERFORM pg_temp.pay(_s, 'tran_feb', '2028-02-05 10:00+00');
  IF pg_temp.month('tran_feb') <> '2028-02' THEN RAISE EXCEPTION 'FAIL — خصم فبراير لم يملأ فبراير: %', pg_temp.month('tran_feb'); END IF;
  -- فشلٌ قديم وصل بعد أن دُفع.
  _r := pg_temp.fail(_s, 'evt_late', '2028-01-20 10:00+00');
  IF _r <> 'stale'
     OR (SELECT past_due_since FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — فشلٌ أقدم من الدفعة فتح التعثّر من جديد';
  END IF;
  RAISE NOTICE 'PASS — ما استُرجع في فبراير يملأ يناير، والتالي يملأ فبراير، والفشل المتأخّر لا يُعاد';
END $$;

-- ٢) شهران متعثّران شهران، لا شهرٌ واحد
DO $$
DECLARE _s UUID := pg_temp.live(2); _r TEXT;
BEGIN
  PERFORM pg_temp.fail(_s, 'evt_2f1', '2028-01-05 10:00+00');
  _r := pg_temp.fail(_s, 'evt_2f2', '2028-02-05 10:00+00');
  IF _r <> 'recorded'
     OR (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed') <> 2
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _s) <> 2
     OR (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _s) <> '2028-02-01' THEN
    RAISE EXCEPTION 'FAIL — تعثّر الشهر التالي ابتلعه السابق';
  END IF;
  RAISE NOTICE 'PASS — تعثّرُ شهرٍ جديد له سطره وإشعاره';
END $$;

-- ٣) «جارٍ» قبل خصمه لا يمحو الشهر؛ و«جارٍ» منذ ثمانية أيّامٍ بلا خصم ليس استرجاعاً
DO $$
DECLARE _a UUID := pg_temp.live(3); _b UUID := pg_temp.live(4); _r JSONB; _uid TEXT := '{"sub":"b1a00000-0000-4000-8000-000000000001","role":"authenticated"}';
BEGIN
  PERFORM pg_temp.fail(_a, 'evt_3f', '2028-01-30 10:00+00');
  PERFORM pg_temp.fail(_b, 'evt_4f', '2028-01-05 10:00+00');
  PERFORM set_config('request.jwt.claims', _uid, true);
  SET LOCAL ROLE authenticated;
  _r := public.my_giving_state();
  RESET ROLE;
  IF NOT _r->'sponsorships' @> jsonb_build_array(jsonb_build_object('id', _a, 'past_due_month', '2028-01')) THEN
    RAISE EXCEPTION 'FAIL — الشهر المتعثّر لا يُعرض لصاحبه: %', _r;
  END IF;
  PERFORM pg_temp.state(_a, 'active', '2028-02-02 09:59+00');
  PERFORM pg_temp.state(_b, 'active', '2028-01-20 10:00+00');
  -- لا شيء مطلوب منه بعد أن عاد جارياً، ولو لم يصل خبر الخصم بعد.
  SET LOCAL ROLE authenticated;
  _r := public.my_giving_state();
  RESET ROLE;
  IF NOT _r->'sponsorships' @> jsonb_build_array(jsonb_build_object('id', _a, 'past_due_month', NULL),
                                                 jsonb_build_object('id', _b, 'past_due_month', NULL)) THEN
    RAISE EXCEPTION 'FAIL — تعثّرٌ يُعرض والاشتراك جارٍ: %', _r;
  END IF;
  PERFORM pg_temp.pay(_a, 'tran_a', '2028-02-02 10:00+00');
  PERFORM pg_temp.pay(_b, 'tran_b', '2028-01-28 10:00+00');
  IF pg_temp.month('tran_a') <> '2028-01' THEN RAISE EXCEPTION 'FAIL — «جارٍ» سبق خصمه فضاع الشهر'; END IF;
  IF pg_temp.month('tran_b') <> '2028-01' OR (SELECT past_due_since FROM public.sponsorship_billing WHERE sponsorship_id = _b) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — خصمٌ بعد ثمانية أيّام';
  END IF;
  RAISE NOTICE 'PASS — «جارٍ» قبل خصمه لا يُضيع الشهر المتعثّر، ولا يُطلب من صاحبه شيء';
END $$;
DO $$
DECLARE _s UUID := pg_temp.live(5);
BEGIN
  PERFORM pg_temp.fail(_s, 'evt_5f', '2028-01-25 10:00+00');
  PERFORM pg_temp.state(_s, 'active', '2028-01-27 10:00+00');
  PERFORM pg_temp.pay(_s, 'tran_5', '2028-02-04 10:00+00');
  IF pg_temp.month('tran_5') <> '2028-02' OR (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — «جارٍ» منذ ثمانية أيّام بلا خصم: خصمُ فبراير ملأ يناير';
  END IF;
  -- وفشلٌ بعد عودةٍ طالت أسبوعاً: مدّةٌ جديدة لا محاولةٌ في القديمة.
  PERFORM pg_temp.fail(_s, 'evt_5g', '2028-03-04 10:00+00');
  PERFORM pg_temp.state(_s, 'active', '2028-03-05 10:00+00');
  IF pg_temp.fail(_s, 'evt_5h', '2028-03-25 10:00+00') <> 'recorded' THEN RAISE EXCEPTION 'FAIL — مدّةٌ جديدة عُدّت محاولة'; END IF;
  RAISE NOTICE 'PASS — «جارٍ» منذ أكثر من أسبوع يفصل مدّةً عن مدّة';
END $$;

-- ٤) الأحداث بغير ترتيبها، والعميل لا يمحوه فراغ، واشتراكٌ سابق لا يصف الكفالة
DO $$
DECLARE _s UUID := pg_temp.live(6); _b public.sponsorship_billing;
BEGIN
  PERFORM pg_temp.state(_s, 'past_due', '2028-01-10 10:00+00');
  PERFORM pg_temp.state(_s, 'active', '2028-01-09 10:00+00', '2028-02-05 10:00+00');
  PERFORM public.billing_state_apply(_s, 'creem', '  ', NULL, NULL, '2028-01-11 10:00+00');
  PERFORM public.billing_state_apply(_s, 'creem', 'cus_other', 'canceled', NULL, '2028-01-12 10:00+00', 'sub_other');
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s;
  IF _b.provider_status <> 'past_due' OR _b.customer_id <> 'cus_1' OR _b.next_charge_on IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — حدثٌ أقدم أو فارغ أو لاشتراكٍ آخر غيّر الحال: %', to_jsonb(_b);
  END IF;
  -- اشتراكٌ ينتهي لا خصمَ تالياً له.
  PERFORM pg_temp.state(_s, 'active', '2028-01-13 10:00+00', '2028-02-05 10:00+00');
  IF public.sponsorship_next_charge(_s) <> '2028-02-05 10:00+00' THEN RAISE EXCEPTION 'FAIL — الخصم التالي كما يقوله المزوّد'; END IF;
  PERFORM pg_temp.state(_s, 'scheduled_cancel', '2028-01-14 10:00+00', '2028-02-05 10:00+00');
  IF (SELECT next_charge_on FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — خصمٌ تالٍ لاشتراكٍ ينتهي';
  END IF;
  RAISE NOTICE 'PASS — آخر حدثٍ وقتاً هو الحال، بأيّ ترتيبٍ وصل';
END $$;

-- ٥) إلغاءٌ مجدول من صفحة المزوّد ثم التراجع عنه
DO $$
DECLARE _s UUID := pg_temp.live(7, now() - interval '10 days'); _before JSONB; _after JSONB; _row public.sponsorships; _end TIMESTAMPTZ := now() + interval '20 days';
  _keys TEXT[] := ARRAY['status','cancel_requested_at','cancel_effective_at','provider_cancel_state','provider_cancel_mode','provider_cancel_error','provider_cancel_attempts','ended_at','end_reason'];
BEGIN
  SELECT jsonb_object_agg(k, to_jsonb(s)->k) INTO _before FROM public.sponsorships s, unnest(_keys) k WHERE s.id = _s;
  PERFORM public.record_provider_subscription_state(_s, 'ending', 'sub_07', now(), _end);
  PERFORM public.record_provider_subscription_state(_s, 'ending', 'sub_07', now(), _end);
  SELECT * INTO _row FROM public.sponsorships WHERE id = _s;
  IF _row.cancel_effective_at <> _end OR _row.cancel_requested_at IS NULL OR _row.provider_cancel_state <> 'done'
     OR _row.provider_cancel_mode <> 'scheduled' OR _row.status <> 'active'
     OR (SELECT provider_ending_at FROM public.sponsorship_billing WHERE sponsorship_id = _s) <> _end THEN
    RAISE EXCEPTION 'FAIL — الإلغاء المجدول عند المزوّد: %', to_jsonb(_row);
  END IF;
  IF EXISTS (SELECT 1 FROM public.provider_cancellations_due(100) d WHERE to_jsonb(d)::text LIKE '%sub_07%') THEN
    RAISE EXCEPTION 'FAIL — طلبنا من المزوّد إلغاء ما ألغاه';
  END IF;
  PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub_07', now());
  SELECT jsonb_object_agg(k, to_jsonb(s)->k) INTO _after FROM public.sponsorships s, unnest(_keys) k WHERE s.id = _s;
  IF _before <> _after OR (SELECT provider_ending_at FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — التراجع لم يُعد الحقول: % / %', _before, _after;
  END IF;
  RAISE NOTICE 'PASS — «ينتهي لاحقاً» ثم التراجع يعيدان كلّ حقلٍ كما كان';
END $$;

-- ٦) إنهاءٌ لا يصل من اشتراكٍ آخر، ويُخبَر به مرّةً من لم يطلبه من عندنا
DO $$
DECLARE _a UUID := pg_temp.live(8, now() - interval '10 days'); _b UUID := pg_temp.live(9, now() - interval '10 days');
        _c UUID := pg_temp.live(10, now() - interval '40 days'); _r JSONB; _body TEXT;
BEGIN
  _r := public.record_provider_subscription_state(_a, 'cancelled', 'sub_old', now());
  IF _r->>'reason' <> 'other_subscription' OR (SELECT status FROM public.sponsorships WHERE id = _a) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — إنهاء اشتراكٍ سابق أنهى كفالةً قائمة: %', _r;
  END IF;
  PERFORM public.record_provider_subscription_state(_a, 'cancelled', 'sub_08', now());
  PERFORM public.record_provider_subscription_state(_a, 'cancelled', 'sub_08', now());
  IF pg_temp.told(_a) <> 'other:sponsorship_provider_ended'
     OR (SELECT end_reason FROM public.sponsorships WHERE id = _a) <> 'provider_cancelled' THEN
    RAISE EXCEPTION 'FAIL — الإنهاء عند المزوّد: %', pg_temp.told(_a);
  END IF;
  -- أنهاها من عندنا: خبر المزوّد ليس خبراً جديداً.
  UPDATE public.sponsorships SET cancel_requested_at = now(), cancel_effective_at = now() + interval '20 days',
         provider_cancel_state = 'done', provider_cancel_mode = 'scheduled' WHERE id = _b;
  PERFORM public.record_provider_subscription_state(_b, 'cancelled', 'sub_09', now());
  IF pg_temp.told(_b) IS NOT NULL OR (SELECT end_reason FROM public.sponsorships WHERE id = _b) <> 'sponsor_cancelled' THEN
    RAISE EXCEPTION 'FAIL — أُخبر بإنهاءٍ طلبه هو: %', pg_temp.told(_b);
  END IF;
  -- انتهت لأن الدفع لم يكتمل: نصٌّ يقول ذلك.
  PERFORM pg_temp.fail(_c, 'evt_10', now() - interval '5 days');
  PERFORM public.record_provider_subscription_state(_c, 'cancelled', 'sub_10', now());
  SELECT body INTO _body FROM public.notifications WHERE entity_id = _c AND entity = 'sponsorship_ended';
  IF _body IS NULL OR _body NOT LIKE '%لن يُخصم منك شيء بعدها%'
     OR (SELECT past_due_since FROM public.sponsorship_billing WHERE sponsorship_id = _c) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — إنهاءٌ بعد تعثّر: %', pg_temp.told(_c);
  END IF;
  -- وفشلٌ يصل بعد الإنهاء ليس خبراً.
  IF pg_temp.fail(_c, 'evt_10b', now() + interval '1 minute') <> 'ignored' THEN RAISE EXCEPTION 'FAIL — فشلٌ بعد الإنهاء'; END IF;
  RAISE NOTICE 'PASS — الإنهاء عند المزوّد يُقال مرّةً، ومن طلبه من عندنا لا يُخبَر به';
END $$;

-- ٧) من أنهى من عندنا وعاد اشتراكه جارياً لدى المزوّد لا يُخصم منه: يُعاد طلب الإلغاء
DO $$
DECLARE _s UUID := pg_temp.live(11, now() - interval '10 days');
BEGIN
  UPDATE public.sponsorships SET cancel_requested_at = now() - interval '2 days', cancel_effective_at = now() + interval '20 days',
         provider_cancel_state = 'done', provider_cancel_mode = 'scheduled' WHERE id = _s;
  -- ما يصل قبل أن يؤكّد المزوّد الإلغاء ليس تراجعاً.
  PERFORM pg_temp.state(_s, 'active', now() - interval '3 days');
  PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub_11', now() - interval '3 days');
  IF (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _s) <> 'done' THEN RAISE EXCEPTION 'FAIL — «جارٍ» قديم أعاد الطلب'; END IF;
  PERFORM pg_temp.state(_s, 'scheduled_cancel', now() - interval '1 day');
  PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub_11', now());
  IF (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _s) <> 'pending'
     OR (SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s) IS NULL THEN
    RAISE EXCEPTION 'FAIL — من أنهى كفالته قد يُخصم منه';
  END IF;
  RAISE NOTICE 'PASS — من أنهى من عندنا يبقى إنهاؤه، ولو عاد اشتراكه جارياً لدى المزوّد';
END $$;

-- ٨) الإيقاف: ما أوقفه المزوّد يرفعه، وما أوقفه الكافل بأجلٍ لا
DO $$
DECLARE _a UUID := pg_temp.live(12, now() - interval '10 days'); _b UUID := pg_temp.live(13, now() - interval '10 days');
BEGIN
  PERFORM public.record_provider_subscription_state(_a, 'paused', 'sub_12', now());
  PERFORM public.record_provider_subscription_state(_a, 'resumed', 'sub_12', now());
  UPDATE public.sponsorships SET status = 'paused', paused_until = now() + interval '30 days' WHERE id = _b;
  PERFORM public.record_provider_subscription_state(_b, 'resumed', 'sub_13', now());
  IF (SELECT status FROM public.sponsorships WHERE id = _a) <> 'active' OR (SELECT status FROM public.sponsorships WHERE id = _b) <> 'paused' THEN
    RAISE EXCEPTION 'FAIL — رفع الإيقاف';
  END IF;
  RAISE NOTICE 'PASS — رفعُ إيقاف المزوّد لا يرفع إيقاف الكافل';
END $$;

-- ٩) قبل الدفعة الأولى: نصٌّ يدعو إلى المحاولة، ولا شهر متعثّراً ولا صفحة بطاقة
DO $$
DECLARE _s UUID := 'b1d00000-0000-4000-8000-000000000014'; _n public.notifications;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES (_s, 'b1a00000-0000-4000-8000-000000000001', 'b1c00000-0000-4000-8000-000000000014', 50, 'USD', 'pending_payment', 'creem');
  PERFORM public.record_provider_failure(_s, 'creem', 'evt_14', NULL, 'ch_14', NULL, NULL, 'card_declined');
  SELECT * INTO _n FROM public.notifications WHERE entity_id = _s;
  IF _n.entity <> 'sponsorship_unstarted' OR _n.body LIKE '%حدّث بطاقتك%' OR _n.body NOT LIKE '%50 $%'
     OR EXISTS (SELECT 1 FROM public.sponsorship_billing WHERE sponsorship_id = _s) 
     OR public.billing_portal_ref(_s, 'b1a00000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — تعثّر الدفعة الأولى: %', to_jsonb(_n);
  END IF;
  RAISE NOTICE 'PASS — من لم تبدأ كفالته يُدعى إلى المحاولة، لا إلى تحديث بطاقة';
END $$;

-- ١٠) الخصوصيّة: لا يقرأ الجدولَ أحدٌ من المتصفّح، ولا يُعطى مرجعُ البطاقة إلا لصاحبها
DO $$
DECLARE _s UUID := 'b1d00000-0000-4000-8000-000000000001'; _who TEXT; _role TEXT; _ok BOOLEAN; _ref JSONB; _state JSONB;
BEGIN
  PERFORM pg_temp.state(_s, 'active', '2028-02-06 10:00+00');
  FOREACH _who IN ARRAY ARRAY['01', '02', '03', '04', 'anon'] LOOP
    _role := CASE _who WHEN 'anon' THEN 'anon' ELSE 'authenticated' END;
    PERFORM set_config('request.jwt.claims', CASE _who WHEN 'anon' THEN '{"role":"anon"}'
      ELSE json_build_object('sub', 'b1a00000-0000-4000-8000-0000000000' || _who, 'role', 'authenticated', 'aal', 'aal2')::text END, true);
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _role);
      PERFORM 1 FROM public.sponsorship_billing;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % يقرأ sponsorship_billing', _who; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _role);
      PERFORM public.billing_portal_ref(_s, 'b1a00000-0000-4000-8000-000000000001');
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % ينادي billing_portal_ref', _who; END IF;
  END LOOP;
  -- الجهةُ ووليُّ الأمر يقرآن صفّ الكفالة: ليس فيه ما يفتح بطاقة الكافل.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'sponsorships'
              AND column_name ~ 'customer') THEN
    RAISE EXCEPTION 'FAIL — رقم العميل على صفٍّ تقرؤه الجهة';
  END IF;
  -- بريد العميل لم يُعرف بعد: لا يُعطى رقمه. وبعد أن يُعرف أنه بريد الحساب يُعطى لصاحبها وحده.
  _ref := public.billing_portal_ref(_s, 'b1a00000-0000-4000-8000-000000000001');
  IF _ref <> '{"provider":"creem","payer":"unknown","customer_id":null,"subscription_id":"sub_01"}'::jsonb THEN RAISE EXCEPTION 'FAIL — مرجعٌ قبل أن يُعرف الدافع: %', _ref; END IF;
  PERFORM public.billing_state_apply(_s, 'creem', 'cus_1', NULL, NULL, now(), 'sub_01', 'bill-1@example.test');
  _ref := public.billing_portal_ref(_s, 'b1a00000-0000-4000-8000-000000000001');
  IF _ref <> '{"provider":"creem","payer":"self","customer_id":"cus_1","subscription_id":"sub_01"}'::jsonb THEN RAISE EXCEPTION 'FAIL — مرجع صاحبها: %', _ref; END IF;
  IF public.billing_portal_ref(_s, 'b1a00000-0000-4000-8000-000000000002') IS NOT NULL
     OR public.billing_portal_ref(_s, NULL) IS NOT NULL
     OR public.billing_portal_ref('b1d00000-0000-4000-8000-000000000008', 'b1a00000-0000-4000-8000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — مرجع البطاقة لغير صاحبها أو لكفالةٍ انتهت';
  END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"b1a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;
  _state := public.my_giving_state();
  RESET ROLE;
  IF _state <> '{"sponsorships":[]}'::jsonb THEN RAISE EXCEPTION 'FAIL — حال عطاء غيره: %', _state; END IF;
  RAISE NOTICE 'PASS — رقم العميل لا يقرؤه متصفّحٌ ولا جهةٌ ولا وليّ أمر';
END $$;

-- ١١) شهر الرياض للدفعات الجديدة، والقديمة لا يُعاد تأريخها فيبقى رقم إيصالها
DO $$
DECLARE _s UUID := 'b1d00000-0000-4000-8000-00000000000a'; _hash TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"b1a00000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  -- الرقم كما طُبع قبل هذه الهجرة (حُسب على قاعدةٍ بلا هذا الملفّ).
  SELECT m->>'receipt' INTO _hash FROM jsonb_array_elements(public.sponsorship_ledger(_s)->'months') m WHERE m->>'month' = '2026-10';
  IF _hash IS DISTINCT FROM '63D1-7124-F780' THEN RAISE EXCEPTION 'FAIL — إيصالٌ صدر تغيّر رقمه: %', _hash; END IF;
  PERFORM public.record_provider_charge(_s, 'creem', 'evt_riyadh', 'tran_riyadh', NULL, 'sub_l1_old', 60, 'EUR', '2026-11-30 22:00+00');
  IF pg_temp.month('tran_riyadh') <> '2026-12' OR pg_temp.month('ord_l1_old') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — شهر الرياض: % / %', pg_temp.month('tran_riyadh'), pg_temp.month('ord_l1_old');
  END IF;
  -- بدأت في الساعات نفسها: شهرُ بدئها في الرياض نوفمبر، ودفعتُها الأولى بشهر أكتوبر. تبقى في السجلّ، ولو رُدّت كلّها.
  UPDATE public.sponsorships SET started_at = '2026-10-31 22:00+00' WHERE id = _s;
  PERFORM public.mark_provider_payment(_s, 'creem', 'ord_l1_old', NULL, 'refunded', 60, 'evt_old_back', 'ref_old_back', 'EUR');
  IF (SELECT m->>'payment_status' || ' ' || (m->>'refunded_amount') FROM jsonb_array_elements(public.sponsorship_ledger(_s)->'months') m WHERE m->>'month' = '2026-10') IS DISTINCT FROM 'refunded 60.00' THEN
    RAISE EXCEPTION 'FAIL — شهرٌ دُفع ثم رُدّ سقط من أوّل السجلّ: %', public.sponsorship_ledger(_s)->'months'; END IF;
  RAISE NOTICE 'PASS — الجديد بشهر الرياض، والإيصال القديم برقمه';
END $$;

-- ١٢) من دفع شهره الأوّل بلا حساب
CREATE TEMP TABLE guest_case (n INT PRIMARY KEY, g UUID, s UUID, paid TIMESTAMPTZ);
CREATE FUNCTION pg_temp.guest(_n INT, _mail TEXT, _uid UUID, _paid TIMESTAMPTZ, _claim BOOLEAN DEFAULT true) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _g UUID; _r JSONB; _h TEXT := repeat(to_hex(10 + _n % 6), 62) || lpad(_n::text, 2, '0');
BEGIN
  _g := public.create_guest_child_support(('b1c00000-0000-4000-8000-0000000000' || _n)::uuid, 50, 'USD', _h, 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_g' || _n, 'tran_g' || _n || '_1', 'cus_g' || _n, 'sub_g' || _n, _mail, 50, 'USD', _paid);
  IF _claim THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    _r := public.claim_guest_support(_h);
    RESET ROLE;
    IF _r->>'outcome' <> 'claimed' THEN RAISE EXCEPTION 'FAIL — المطالبة: %', _r; END IF;
  END IF;
  INSERT INTO guest_case SELECT _n, _g, g.sponsorship_id, _paid FROM public.guest_supports g WHERE g.id = _g;
  RETURN _g;
END $$;

DO $$
DECLARE _g UUID; _s UUID; _paid TIMESTAMPTZ := date_trunc('day', now() - interval '6 days'); _r JSONB; _b public.sponsorship_billing;
BEGIN
  _g := pg_temp.guest(15, 'bill-2@example.test', 'b1a00000-0000-4000-8000-000000000002', _paid);
  SELECT s INTO _s FROM guest_case WHERE n = 15;
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s;
  IF _b.customer_id <> 'cus_g15' OR _b.next_charge_on <> _paid + interval '1 month'
     OR public.sponsorship_next_charge(_s) <> _paid + interval '1 month'
     OR public.sponsorship_paid_through(_s) <> _paid + interval '1 month' THEN
    RAISE EXCEPTION 'FAIL — شهر الضيف المدفوع أو خصمه التالي: % / %', to_jsonb(_b), public.sponsorship_paid_through(_s);
  END IF;
  -- يُنهيها من عندنا في شهره الأوّل: تنتهي آخر ما دفع، لا اليوم.
  PERFORM set_config('request.jwt.claims', '{"sub":"b1a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;
  _r := public.sponsor_cancel_sponsorship(_s, 'other', NULL);
  RESET ROLE;
  IF (SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s) <> _paid + interval '1 month'
     OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — إنهاء الضيف قطع شهراً مدفوعاً: %', _r;
  END IF;
  RAISE NOTICE 'PASS — شهر الضيف الأوّل مدفوع: خصمه التالي معروف من يوم الربط، وإنهاؤه آخر ما دفع';
END $$;

-- الأحداث كلّها تتبع الكفالة بعد المطالبة
DO $$
DECLARE _g UUID; _s UUID; _r JSONB; _end TIMESTAMPTZ := now() + interval '15 days';
BEGIN
  _g := pg_temp.guest(16, 'bill-2@example.test', 'b1a00000-0000-4000-8000-000000000002', now() - interval '3 days');
  SELECT s INTO _s FROM guest_case WHERE n = 16;
  IF (SELECT count(*) FROM public.timeline_events WHERE orphan_id = 'b1c00000-0000-4000-8000-000000000016' AND event_type = 'sponsorship.started') <> 1 THEN
    RAISE EXCEPTION 'FAIL — بداية كفالة الضيف لم تُكتب مرّةً في السجلّ';
  END IF;
  _r := public.guest_subscription_event(_g, 'active', 'sub_g16', now());
  IF _r <> jsonb_build_object('outcome', 'routed', 'sponsorship_id', _s) THEN RAISE EXCEPTION 'FAIL — «جارٍ» بعد المطالبة: %', _r; END IF;
  _r := public.guest_subscription_event(_g, 'scheduled_cancel', 'sub_g16', now(), _end);
  IF (SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s) <> _end THEN RAISE EXCEPTION 'FAIL — إلغاء الضيف المجدول لم يصل كفالته: %', _r; END IF;
  PERFORM public.guest_subscription_event(_g, 'active', 'sub_g16', now());
  IF (SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — تراجعه لم يصل كفالته'; END IF;
  -- خصم الشهر الثاني ليس «بدأت كفالتك»: بدأت يوم ربطها.
  DELETE FROM public.notifications WHERE entity_id = _s;
  PERFORM public.record_provider_charge(_s, 'creem', 'evt_g16_2', 'tran_g16_2', NULL, 'sub_g16', 50, 'USD', now());
  IF pg_temp.told(_s) <> 'payment_succeeded:sponsorship'
     OR (SELECT count(*) FROM public.timeline_events WHERE orphan_id = 'b1c00000-0000-4000-8000-000000000016' AND event_type = 'sponsorship.started') <> 1 THEN
    RAISE EXCEPTION 'FAIL — الشهر الثاني قيل عنه بداية: %', pg_temp.told(_s);
  END IF;
  PERFORM public.guest_subscription_event(_g, 'canceled', 'sub_g16', now());
  IF (SELECT status FROM public.sponsorships WHERE id = _s) <> 'cancelled'
     OR pg_temp.told(_s) NOT LIKE '%other:sponsorship_provider_ended%' THEN
    RAISE EXCEPTION 'FAIL — إلغاء الضيف عند المزوّد: %', pg_temp.told(_s);
  END IF;
  RAISE NOTICE 'PASS — من ربط دعمه: كلّ حدثٍ لاشتراكه يتبع كفالته';
END $$;

-- وقبل المطالبة: تُسجَّل الحال ولا يُرمى خطأ
DO $$
DECLARE _g UUID; _r public.guest_supports;
BEGIN
  _g := pg_temp.guest(17, 'bill-unclaimed@example.test', NULL, now() - interval '3 days', false);
  PERFORM public.guest_subscription_event(_g, 'active', 'sub_g17', now());
  PERFORM public.guest_subscription_event(_g, 'scheduled_cancel', 'sub_g17', now(), now() + interval '20 days');
  SELECT * INTO _r FROM public.guest_supports WHERE id = _g;
  IF _r.subscription_status <> 'scheduled_cancel' OR _r.status <> 'paid' OR _r.reserved_until IS NULL THEN
    RAISE EXCEPTION 'FAIL — «ينتهي لاحقاً» قبل المطالبة: % % %', _r.subscription_status, _r.status, _r.reserved_until;
  END IF;
  PERFORM public.guest_subscription_event(_g, 'canceled', 'sub_g17', now());
  PERFORM public.guest_subscription_event(_g, 'active', 'sub_g17', now());
  IF (SELECT subscription_status FROM public.guest_supports WHERE id = _g) <> 'canceled' THEN RAISE EXCEPTION 'FAIL — «جارٍ» أحيا اشتراكاً انتهى'; END IF;
  RAISE NOTICE 'PASS — قبل المطالبة تُسجَّل الحال بلا خطأ، والحجز باقٍ حتى يُلغى';
END $$;

-- ١٣) اشتراكٌ جديد ثم ردُّ شهرٍ من القديم: يقع على شهره وحده (A3.8)
DO $$
DECLARE _g UUID; _s UUID; _r JSONB; _first public.guest_supports;
BEGIN
  _g := pg_temp.guest(18, 'bill-2@example.test', 'b1a00000-0000-4000-8000-000000000002', now() - interval '5 days');
  SELECT s INTO _s FROM guest_case WHERE n = 18;
  PERFORM public.record_provider_charge(_s, 'creem', 'evt_g18_2', 'tran_g18_2', NULL, 'sub_g18', 50, 'USD', now() - interval '1 day');
  UPDATE public.sponsorships SET provider_subscription_id = 'sub_g18_new' WHERE id = _s;
  _r := public.mark_guest_payment(_g, 'refunded', 50, 'tran_g18_2', 'evt_g18_r');
  SELECT * INTO _first FROM public.guest_supports WHERE id = _g;
  IF _first.status <> 'claimed' OR COALESCE(_first.refunded_amount, 0) <> 0
     OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active'
     OR (SELECT status FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_g18_2') <> 'refunded' THEN
    RAISE EXCEPTION 'FAIL — ردُّ الشهر الثاني وقع على الأوّل أو أنهى الكفالة: %', _r;
  END IF;
  -- ومرجعٌ لا نعرفه: بندٌ للإدارة، لا تخمين.
  _r := public.mark_guest_payment(_g, 'disputed', NULL, 'tran_g18_x', 'evt_g18_x');
  IF _r->>'outcome' <> 'unmatched' OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'claimed'
     OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active'
     OR NOT EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id = 'tran_g18_x' AND kind = 'dispute_unmatched'
                      AND detail->>'guest_support_id' = _g::text) THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ بلا دفعة: %', _r;
  END IF;
  -- وحدثُ الاشتراك القديم لا يُنهي الجديد.
  PERFORM public.guest_subscription_event(_g, 'canceled', 'sub_g18', now());
  IF (SELECT status FROM public.sponsorships WHERE id = _s) <> 'active' THEN RAISE EXCEPTION 'FAIL — نهاية القديم أنهت الجديد'; END IF;
  -- أمّا ردّ الشهر الأوّل نفسه فيُنهيها كما كان.
  _r := public.mark_guest_payment(_g, 'refunded', 50, 'tran_g18_1', 'evt_g18_1r');
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'refunded' OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'cancelled' THEN
    RAISE EXCEPTION 'FAIL — ردُّ الشهر الأوّل: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الردّ والمنازعة يقعان على دفعتهما، والمجهول يُرفع للإدارة';
END $$;

-- فتحُ صفحة البطاقة يُكتب في السجلّ بلا رابطٍ ولا رقم عميل؛ والبريد يعرف لأيّ حدثٍ هو
DO $$
DECLARE _m JSONB; _e TEXT;
BEGIN
  SET LOCAL ROLE service_role;
  PERFORM public.billing_portal_opened('b1d00000-0000-4000-8000-000000000001', 'b1a00000-0000-4000-8000-000000000001');
  SELECT entity INTO _e FROM public.claim_email_batch(500) WHERE title = 'توقّفت كفالتك لأن الدفع لم يكتمل';
  RESET ROLE;
  SELECT meta INTO _m FROM public.audit_log WHERE action = 'billing.portal_opened';
  IF _m <> '{"user_id":"b1a00000-0000-4000-8000-000000000001"}'::jsonb THEN RAISE EXCEPTION 'FAIL — أثر فتح الصفحة: %', _m; END IF;
  IF _e IS DISTINCT FROM 'sponsorship_ended' THEN RAISE EXCEPTION 'FAIL — البريد لا يعرف حدثه: %', _e; END IF;
  RAISE NOTICE 'PASS — كلّ رابطٍ سُلّم له أثر، والبريد يحمل حدثه';
END $$;

-- ١٤) لا اسم طفلٍ في أيّ إشعارٍ كُتب هنا، ولا رقم عميلٍ في سجلّ التدقيق
DO $$
BEGIN
  -- إشعارا الإنهاء من عندنا (حالة 15) لدالّة الإنهاء، لا للمزوّد.
  IF EXISTS (SELECT 1 FROM public.notifications WHERE (title LIKE '%سرّيّ%' OR body LIKE '%سرّيّ%')
              AND entity_id <> (SELECT s FROM guest_case WHERE n = 15)) THEN
    RAISE EXCEPTION 'FAIL — إشعارٌ يحمل اسم الطفل';
  END IF;
  IF EXISTS (SELECT 1 FROM public.audit_log a WHERE to_jsonb(a)::text ~ 'cus_') THEN RAISE EXCEPTION 'FAIL — رقم العميل في سجلّ التدقيق'; END IF;
  RAISE NOTICE 'PASS — لا اسم طفلٍ في الإشعارات ولا رقم عميلٍ في السجلّ';
END $$;
ROLLBACK;
