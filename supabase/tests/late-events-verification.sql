-- خبرٌ من المزوّد انتظر أيّاماً أو أشهراً ثم طُبّق (20261230100000) — إثبات
-- أوّل تشغيلٍ بعد الإصدار على قاعدةٍ قديمة يعيد تطبيق كلّ ما انتظر: كلّ خبرٍ يتكلّم عن وقته هو، فلا يغيّر حالاً أحدث منه،
-- ولا يُقال قديمُه كأنه وقع اليوم، ولا يُقال مرّتين، ولا يعود به ما مُحي.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('b4a00000-0000-4000-8000-000000000001', 'late-1@example.test', now()),
  ('b4a00000-0000-4000-8000-000000000002', 'late-2@example.test', now());
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
SELECT ('b4c00000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'LATE-' || n, 'اسمٌ سرّيّ ' || n, 300, 'USD',
       'approved', now(), 'SN', 'SN' FROM generate_series(1, 50) n;
SELECT pg_temp.tf_open('SN');

-- كفالةٌ جارية دفع صاحبها شهرها الأوّل قبل `_ago`.
CREATE FUNCTION pg_temp.live(_n INT, _ago INTERVAL) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _x TEXT := lpad(_n::text, 2, '0'); _id UUID := ('b4d00000-0000-4000-8000-0000000000' || _x)::uuid;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES (_id, 'b4a00000-0000-4000-8000-000000000001', ('b4c00000-0000-4000-8000-0000000000' || _x)::uuid, 50, 'USD', 'pending_payment', 'creem');
  PERFORM public.record_provider_charge(_id, 'creem', 'evt_l1_' || _x, 'tran_l1_' || _x, NULL, 'sub_l' || _x, 50, 'USD', now() - _ago, now() - _ago);
  DELETE FROM public.notifications WHERE entity_id = _id;
  RETURN _id;
END $$;
CREATE FUNCTION pg_temp.pay(_s UUID, _ref TEXT, _ago INTERVAL, _sub TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.record_provider_charge(_s, 'creem', 'evt_' || _ref, _ref, NULL,
    COALESCE(_sub, (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s)), 50, 'USD', now() - _ago, now() - _ago);
$$;
CREATE FUNCTION pg_temp.state(_s UUID, _state TEXT, _ago INTERVAL, _sub TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.record_provider_subscription_state(_s, _state,
    COALESCE(_sub, (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s)), now() - _ago, NULL);
$$;
CREATE FUNCTION pg_temp.status(_s UUID) RETURNS TEXT LANGUAGE sql AS $$ SELECT status::text FROM public.sponsorships WHERE id = _s; $$;
CREATE FUNCTION pg_temp.titles(_id UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(title, ' | ' ORDER BY created_at, title), '') FROM public.notifications
   WHERE entity_id = _id OR entity_id IN (SELECT id FROM public.sponsorship_payments WHERE sponsorship_id = _id);
$$;
CREATE FUNCTION pg_temp.bodies(_id UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(body, ' | ' ORDER BY created_at, title), '') FROM public.notifications
   WHERE entity_id = _id OR entity_id IN (SELECT id FROM public.sponsorship_payments WHERE sponsorship_id = _id);
$$;
-- شهرُ دفعةٍ بمرجعها كما يقرؤه صاحبها.
CREATE FUNCTION pg_temp.month_ar(_day DATE) RETURNS TEXT LANGUAGE sql AS $$
  SELECT split_part('يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر', ' ', extract(month FROM _day)::int) || ' ' || extract(year FROM _day)::int;
$$;
CREATE FUNCTION pg_temp.month_of(_ref TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT pg_temp.month_ar(period_start) FROM public.sponsorship_payments WHERE provider_payment_id = _ref;
$$;
-- حالُ الكفالة قبل الإصدار: لا سجلّ بطاقةٍ يعرف وقتاً.
CREATE FUNCTION pg_temp.legacy(_s UUID) RETURNS VOID LANGUAGE sql AS $$
  UPDATE public.sponsorship_billing SET provider_status = NULL, provider_status_at = NULL, provider_status_since = NULL WHERE sponsorship_id = _s;
$$;
CREATE FUNCTION pg_temp.guest(_n INT, _user UUID DEFAULT NULL, _child BOOLEAN DEFAULT false) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _g UUID; _h TEXT := repeat(to_hex(10 + _n % 6), 62) || lpad(_n::text, 2, '0');
BEGIN
  IF _child THEN
    RETURN public.create_guest_child_support(('b4c00000-0000-4000-8000-0000000000' || _n)::uuid, 50, 'USD', _h, 'ip', 'SN', 'explicit');
  END IF;
  INSERT INTO public.guest_supports (support_kind, target_type, country_code, amount, currency, provider, started_by)
  VALUES ('qualification', 'country', 'SN', 50, 'USD', 'creem', _user) RETURNING id INTO _g;
  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at, purpose) VALUES (_h, _g, now() + interval '1 hour', 'browser');
  RETURN _g;
END $$;

-- ١) إيقافٌ أو إلغاءٌ قديم انتظر، والكفالة تُدفع منذئذٍ: لا يوقفها ولا يُنهيها، ولا يُقال لصاحبها شيء.
DO $$
DECLARE _s UUID; _r JSONB; _n INT := 0; _state TEXT;
BEGIN
  FOREACH _state IN ARRAY ARRAY['paused', 'ending', 'cancelled'] LOOP
    _n := _n + 1;
    _s := pg_temp.live(_n, interval '70 days');
    PERFORM pg_temp.pay(_s, 'tran_l2_' || _n, interval '40 days');
    PERFORM pg_temp.pay(_s, 'tran_l3_' || _n, interval '10 days');
    DELETE FROM public.notifications WHERE entity_id = _s;
    PERFORM pg_temp.legacy(_s);
    PERFORM public.sponsorship_billing_backfill();
    _r := pg_temp.state(_s, _state, interval '50 days');
    IF pg_temp.status(_s) <> 'active' OR pg_temp.titles(_s) <> '' OR _r->>'reason' IS DISTINCT FROM 'stale'
       OR (SELECT cancel_effective_at IS NOT NULL OR provider_cancel_state IS NOT NULL FROM public.sponsorships WHERE id = _s) THEN
      RAISE EXCEPTION 'FAIL — «%» قديمٌ غيّر كفالةً دُفعت بعده: % | % | %', _state, pg_temp.status(_s), pg_temp.titles(_s), _r;
    END IF;
    -- وحال البطاقة من الحدث نفسه لا تتغيّر كذلك.
    PERFORM public.billing_state_apply(_s, 'creem', 'cus_l' || _n, 'paused', NULL, now() - interval '50 days', 'sub_l0' || _n);
    IF (SELECT provider_status || ' ' || customer_id FROM public.sponsorship_billing WHERE sponsorship_id = _s) IS DISTINCT FROM 'active cus_l' || _n THEN
      RAISE EXCEPTION 'FAIL — حال البطاقة من خبرٍ قديم: %', (SELECT to_jsonb(b) FROM public.sponsorship_billing b WHERE sponsorship_id = _s);
    END IF;
  END LOOP;
  -- وما وقع بعد آخر خصمٍ يُطبَّق، ويُقال مرّةً واحدة.
  _r := pg_temp.state(_s, 'cancelled', interval '1 day');
  PERFORM pg_temp.state(_s, 'cancelled', interval '1 day');
  IF pg_temp.status(_s) <> 'cancelled' OR pg_temp.titles(_s) <> 'انتهت كفالتك' THEN RAISE EXCEPTION 'FAIL — إلغاءٌ جديد: % | %', _r, pg_temp.titles(_s); END IF;
  RAISE NOTICE 'PASS — خبرٌ أقدم من آخر خصمٍ لا يوقف ولا يُنهي ولا يُقال';
END $$;

-- ٢) ما يُعرف قبل الإصدار ومتى: من الأخبار التي طُبّقت والخصوم، لا ممّا ينتظر. وحمولةٌ معطوبة لا توقفه.
DO $$
DECLARE _s UUID := pg_temp.live(4, interval '40 days'); _q UUID := pg_temp.live(5, interval '40 days'); _row public.sponsorship_billing;
BEGIN
  PERFORM pg_temp.legacy(_s); PERFORM pg_temp.legacy(_q);
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, signature_verified, processed_at, payload)
  SELECT 'creem', 'evt_bf_' || e.k, 'x', e.s, true, e.done, jsonb_build_object('eventType', 'subscription.' || e.t, 'created_at', e.at,
           'object', jsonb_build_object('id', e.sub, 'current_period_start_date', e.start, 'current_period_end_date', e.start))
    FROM (VALUES ('paused', _s, 'sub_l04', 'paused', now(), to_jsonb(extract(epoch FROM now() - interval '20 days') * 1000), to_char(now() - interval '40 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
                 ('waits', _s, 'sub_l04', 'past_due', NULL, to_jsonb(extract(epoch FROM now() - interval '8 days') * 1000), to_char(now() - interval '9 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
                 ('broken', _q, 'sub_l05', 'active', now(), '"soon"'::jsonb, 'soon')) e(k, s, sub, t, done, at, start);
  IF public.sponsorship_billing_backfill() <> 0 THEN RAISE EXCEPTION 'FAIL — خبرٌ لم يُطبَّق قُرئ كأنه عُرف'; END IF;
  SELECT * INTO _row FROM public.sponsorship_billing WHERE sponsorship_id = _s;
  IF _row.provider_status <> 'paused' OR _row.provider_status_at <> now() - interval '20 days' OR _row.past_due_month IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — ما عُرف قبل الإصدار: %', to_jsonb(_row);
  END IF;
  IF (SELECT provider_status_at FROM public.sponsorship_billing WHERE sponsorship_id = _q) IS NULL THEN RAISE EXCEPTION 'FAIL — حمولةٌ معطوبة أسقطت ما يُعرف'; END IF;
  -- والخبر المنتظر حين يُطبَّق: شهرٌ يُكتب، ويُقال مرّةً واحدة كأنه وصل في وقته، ويُطلب من صاحبه.
  PERFORM public.record_provider_failure(_s, 'creem', 'evt_bf_waits', NULL, NULL, NULL, NULL, 'past_due', now() - interval '8 days', 'sub_l04', now() - interval '9 days');
  PERFORM public.record_provider_failure(_s, 'creem', 'evt_bf_waits2', NULL, NULL, NULL, NULL, 'past_due', now() - interval '6 days', 'sub_l04', now() - interval '9 days');
  IF (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed') <> 1
     OR pg_temp.titles(_s) <> 'لم يكتمل دفع شهرٍ من كفالتك'
     OR pg_temp.bodies(_s) NOT LIKE '%عن شهر ' || (SELECT pg_temp.month_ar(period_start) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'failed') || '%'
     OR (SELECT past_due_count FROM public.sponsorship_billing WHERE sponsorship_id = _s) <> 2 THEN
    RAISE EXCEPTION 'FAIL — بطاقةٌ تعثّرت وخبرها ينتظر: % | % | %', pg_temp.titles(_s), pg_temp.bodies(_s), (SELECT to_jsonb(b) FROM public.sponsorship_billing b WHERE sponsorship_id = _s);
  END IF;
  -- وتعثّرٌ عاد الاشتراك بعده جارياً: يُكتب شهرُه ولا يُطلب من صاحبه شيء.
  PERFORM public.billing_state_apply(_q, 'creem', NULL, 'active', NULL, now() - interval '1 day', 'sub_l05');
  PERFORM public.record_provider_failure(_q, 'creem', 'evt_bf_over', NULL, NULL, NULL, NULL, 'past_due', now() - interval '8 days', 'sub_l05', now() - interval '9 days');
  IF pg_temp.titles(_q) <> '' OR (SELECT past_due_month FROM public.sponsorship_billing WHERE sponsorship_id = _q) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — تعثّرٌ مضى يُطلب اليوم: %', pg_temp.titles(_q);
  END IF;
  RAISE NOTICE 'PASS — ما عُرف قبل الإصدار بوقته، وما انتظر يُقيَّد ويُقال مرّةً حين يُطبَّق';
END $$;

-- ٣) خصمٌ أقدم من آخر ما نعرف: شهرُه وحده. لا يُحيي كفالةً أُوقفت بعده، ولا يعيد اشتراكاً سابقاً.
DO $$
DECLARE _s UUID := pg_temp.live(6, interval '70 days'); _p UUID;
BEGIN
  PERFORM pg_temp.state(_s, 'paused', interval '20 days');
  PERFORM pg_temp.pay(_s, 'tran_old_pause', interval '40 days');
  IF pg_temp.status(_s) <> 'paused' OR (SELECT provider_status FROM public.sponsorship_billing WHERE sponsorship_id = _s) <> 'paused'
     OR (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'paid') <> 2 THEN
    RAISE EXCEPTION 'FAIL — خصمٌ سبق الإيقاف أحيا الكفالة: %', pg_temp.status(_s);
  END IF;
  -- وخصمٌ بعد الإيقاف يقول إن الاشتراك عاد جارياً.
  PERFORM pg_temp.pay(_s, 'tran_new_pause', interval '10 days');
  IF pg_temp.status(_s) <> 'active' THEN RAISE EXCEPTION 'FAIL — خصمٌ بعد الإيقاف: %', pg_temp.status(_s); END IF;
  -- وخصمُها الأوّل يصل بعد خبر إيقافها: تبدأ موقوفة.
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES ('b4d00000-0000-4000-8000-000000000007', 'b4a00000-0000-4000-8000-000000000001', 'b4c00000-0000-4000-8000-000000000007', 50, 'USD', 'pending_payment', 'creem') RETURNING id INTO _p;
  PERFORM pg_temp.state(_p, 'paused', interval '5 days', 'sub_l07');
  PERFORM pg_temp.pay(_p, 'tran_first_late', interval '6 days', 'sub_l07');
  IF pg_temp.status(_p) <> 'paused' OR (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _p) <> 'sub_l07' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ أوّل سبق الإيقاف ووصل بعده: %', pg_temp.status(_p);
  END IF;
  RAISE NOTICE 'PASS — خصمٌ قديم يُقيَّد شهرُه ولا يعيد حالاً مضت';
END $$;

-- ٤) ما يُقال: القديم بشهره، والردّ يسمّي شهر دفعته، وما رُدّ قبل أن يصل خبر خصمه يُقال مرّةً واحدة.
DO $$
DECLARE _s UUID := pg_temp.live(8, interval '70 days'); _q UUID; _new UUID; _body TEXT;
BEGIN
  PERFORM pg_temp.pay(_s, 'tran_say_old', interval '40 days');
  IF pg_temp.titles(_s) <> 'قُيّدت دفعةٌ سابقة من كفالتك' OR position('عن شهر ' || pg_temp.month_of('tran_say_old') IN pg_temp.bodies(_s)) = 0 THEN
    RAISE EXCEPTION 'FAIL — خصمٌ مضى عليه أربعون يوماً يُقال كأنه اليوم: % | %', pg_temp.titles(_s), pg_temp.bodies(_s);
  END IF;
  DELETE FROM public.notifications WHERE entity_id = _s;
  PERFORM pg_temp.pay(_s, 'tran_say_now', interval '1 hour');
  IF pg_temp.titles(_s) <> 'وصلت دفعتك الشهرية' OR pg_temp.bodies(_s) LIKE '%عن شهر%' THEN RAISE EXCEPTION 'FAIL — خصمُ اليوم: % | %', pg_temp.titles(_s), pg_temp.bodies(_s); END IF;
  DELETE FROM public.notifications WHERE entity_id = _s;

  -- الردّ لدفعةٍ قديمة يسمّي شهرها.
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_say_old', NULL, 'refunded', 20, 'evt_say_r', 'ref_say', 'USD');
  IF pg_temp.titles(_s) <> 'رُدّ جزءٌ من دفعتك' OR position('من دفعة شهر ' || pg_temp.month_of('tran_say_old') IN pg_temp.bodies(_s)) = 0 THEN
    RAISE EXCEPTION 'FAIL — ردٌّ لا يقول أيّ دفعة: %', pg_temp.bodies(_s);
  END IF;

  -- والردّ عُرف قبل خصمه: رسالةٌ واحدة، بمبلغ الردّ وشهره.
  _q := pg_temp.live(9, interval '70 days');
  PERFORM public.mark_provider_payment(_q, 'creem', 'tran_say_back', NULL, 'refunded', 50, 'evt_say_b', 'ref_say_b', 'USD');
  PERFORM pg_temp.pay(_q, 'tran_say_back', interval '40 days');
  IF pg_temp.titles(_q) <> 'رُدّت دفعتك كاملة' OR position('من دفعة شهر ' || pg_temp.month_of('tran_say_back') IN pg_temp.bodies(_q)) = 0 THEN
    RAISE EXCEPTION 'FAIL — «وصلت» ثم «رُدّت» لدفعةٍ واحدة: % | %', pg_temp.titles(_q), pg_temp.bodies(_q);
  END IF;
  -- وإن كانت دفعتها الأولى: لا بشرى، وتبدأ الكفالة في سجلّ الطفل.
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES ('b4d00000-0000-4000-8000-000000000010', 'b4a00000-0000-4000-8000-000000000001', 'b4c00000-0000-4000-8000-000000000010', 50, 'USD', 'pending_payment', 'creem') RETURNING id INTO _new;
  PERFORM public.mark_provider_payment(_new, 'creem', 'tran_say_first', NULL, 'refunded', 20, 'evt_say_f', 'ref_say_f', 'USD');
  PERFORM pg_temp.pay(_new, 'tran_say_first', interval '10 days', 'sub_l10');
  IF pg_temp.titles(_new) <> 'رُدّ جزءٌ من دفعتك'
     OR (SELECT count(*) FROM public.timeline_events WHERE orphan_id = 'b4c00000-0000-4000-8000-000000000010' AND event_type = 'sponsorship.started') <> 1 THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ أولى رُدّ بعضها قبل أن يصل خبرُها: %', pg_temp.titles(_new);
  END IF;
  SELECT string_agg(title || body, ' ') INTO _body FROM public.notifications;
  IF _body LIKE '%سرّيّ%' OR _body ~ '[—–;]' THEN RAISE EXCEPTION 'FAIL — اسمُ طفلٍ أو شرطةٌ في إشعار: %', _body; END IF;
  RAISE NOTICE 'PASS — القديم يُقال بشهره، ودفعةٌ واحدة لا يصل عنها خبران';
END $$;

-- ٥) دفعةٌ بلا حساب طُبّقت بعد خمسةٍ وأربعين يوماً: رابطها يعمل المدّة التي تقولها رسالتها، والرسالة تسمّي شهرها.
DO $$
DECLARE _g UUID := pg_temp.guest(1); _part UUID := pg_temp.guest(2); _full UUID := pg_temp.guest(3); _new UUID := pg_temp.guest(4);
        _mine UUID := pg_temp.guest(5, 'b4a00000-0000-4000-8000-000000000002'); _kid UUID := pg_temp.guest(20, NULL, true);
        _at CONSTANT TIMESTAMPTZ := now() - interval '45 days'; _mon CONSTANT TEXT := pg_temp.month_ar(public.cc_local_day(now() - interval '45 days'));
        _n UUID; _body TEXT;
BEGIN
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_lg', 'tran_lg', 'cus_lg', NULL, 'g-late@example.test', 50, 'USD', _at);
  SELECT id, body INTO _n, _body FROM public.notifications WHERE entity_id = _g;
  IF position('دُفع في ' || _mon IN _body) = 0 OR position('paid in ' || to_char(public.cc_local_day(_at), 'FMMonth YYYY') IN _body) = 0 THEN
    RAISE EXCEPTION 'FAIL — إيصالٌ متأخّر لا يسمّي شهره: %', _body;
  END IF;
  UPDATE public.notifications SET email_state = 'pending', email_claimed_at = now() WHERE id = _n;
  IF NOT public.guest_receipt_mail_token(_n, repeat('c', 64)) OR _body NOT LIKE '%30 يوماً%'
     OR EXISTS (SELECT 1 FROM public.guest_claim_tokens WHERE guest_support_id = _g AND expires_at < now() + interval '30 days') THEN
    RAISE EXCEPTION 'FAIL — رابطٌ يموت قبل المدّة المكتوبة: %', (SELECT jsonb_agg(expires_at) FROM public.guest_claim_tokens WHERE guest_support_id = _g);
  END IF;
  -- وكفالةُ طفلٍ شهرية كذلك.
  PERFORM public.record_guest_payment(_kid, 'creem', 'ch_lk', 'tran_lk', 'cus_lk', 'sub_lk', 'k-late@example.test', 50, 'USD', _at);
  IF EXISTS (SELECT 1 FROM public.guest_claim_tokens WHERE guest_support_id = _kid AND expires_at < now() + interval '30 days') THEN RAISE EXCEPTION 'FAIL — رابطُ كفالة الطفل المتأخّرة ميّت'; END IF;
  -- وفي وقتها: كما كانت.
  PERFORM public.record_guest_payment(_new, 'creem', 'ch_ln', 'tran_ln', NULL, NULL, 'n-late@example.test', 50, 'USD', now());
  IF (SELECT body ~ 'دُفع في|paid in' FROM public.notifications WHERE entity_id = _new) THEN RAISE EXCEPTION 'FAIL — إيصالُ اليوم يسمّي شهراً'; END IF;

  -- رُدّ بعضها أو كلّها قبل أن يصل خبرُها: رسالةٌ واحدة تقول ما جرى.
  PERFORM public.mark_guest_payment(_part, 'refunded', 10, NULL, 'evt_lp', 'ref_lp', 'USD');
  PERFORM public.record_guest_payment(_part, 'creem', 'ch_lp', 'tran_lp', NULL, NULL, 'p-late@example.test', 50, 'USD', _at);
  PERFORM public.mark_guest_payment(_full, 'refunded', 50, NULL, 'evt_lf', 'ref_lf', 'USD');
  PERFORM public.record_guest_payment(_full, 'creem', 'ch_lf', 'tran_lf', NULL, NULL, 'f-late@example.test', 50, 'USD', _at);
  IF pg_temp.bodies(_part) NOT LIKE '%رُدّ منه 10.00 USD%of which 10.00 USD was refunded%' OR (SELECT count(*) FROM public.notifications WHERE entity_id = _part) <> 1
     OR pg_temp.titles(_full) NOT LIKE 'رُدّت دفعتك%' OR position(_mon IN pg_temp.bodies(_full)) = 0
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _full) <> 1 THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ رُدّت قبل أن يصل خبرها: % || %', pg_temp.bodies(_part), pg_temp.bodies(_full);
  END IF;
  -- ومن دفع من حسابه يقرأ الشهر كذلك.
  PERFORM public.record_guest_payment(_mine, 'creem', 'ch_lm', 'tran_lm', NULL, NULL, 'card@example.test', 50, 'USD', _at);
  PERFORM public.mark_guest_payment(_mine, 'refunded', 10, 'tran_lm', 'evt_lm', 'ref_lm', 'USD');
  IF position('دُفع في ' || _mon IN pg_temp.bodies(_mine)) = 0 OR position('من دفعة شهر ' || _mon IN pg_temp.bodies(_mine)) = 0 THEN
    RAISE EXCEPTION 'FAIL — إشعار الحساب بلا شهر: %', pg_temp.bodies(_mine);
  END IF;
  RAISE NOTICE 'PASS — دفعةٌ متأخّرة بلا حساب: رابطٌ يعمل، وشهرٌ مكتوب، ورسالةٌ واحدة';
END $$;

-- ٦) اشتراكُ من دفع بلا حساب: خبرٌ أحدث وصل قبل الدفعة يبقى هو الحال، وإلغاءٌ أقدم منها لا يفكّ حجزها.
DO $$
DECLARE _a UUID := pg_temp.guest(21, NULL, true); _b UUID := pg_temp.guest(22, NULL, true);
BEGIN
  PERFORM public.guest_subscription_event(_a, 'canceled', 'sub_ga', now() - interval '1 day');
  PERFORM public.record_guest_payment(_a, 'creem', 'ch_ga', 'tran_ga', 'cus_ga', 'sub_ga', 'ga@example.test', 50, 'USD', now() - interval '2 days');
  IF (SELECT subscription_status || ' ' || status || ' ' || (reserved_until IS NULL)::text FROM public.guest_supports WHERE id = _a) <> 'canceled paid true' THEN
    RAISE EXCEPTION 'FAIL — اشتراكٌ أُلغي بعد الدفع ووصل خبره قبله: %', (SELECT to_jsonb(g) FROM public.guest_supports g WHERE id = _a);
  END IF;
  PERFORM public.record_guest_payment(_b, 'creem', 'ch_gb', 'tran_gb', 'cus_gb', 'sub_gb', 'gb@example.test', 50, 'USD', now() - interval '2 days');
  PERFORM public.guest_subscription_event(_b, 'canceled', 'sub_gb', now() - interval '3 days');
  IF (SELECT subscription_status || ' ' || (reserved_until IS NOT NULL)::text FROM public.guest_supports WHERE id = _b) <> 'active true' THEN
    RAISE EXCEPTION 'FAIL — إلغاءٌ أقدم من الدفعة فكّ حجزها';
  END IF;
  RAISE NOTICE 'PASS — اشتراك من دفع بلا حساب: الأحدث وقتاً هو الحال';
END $$;

-- ٧) ما مُحي بطلب صاحبه لا يعود من حمولةٍ انتظرت.
DO $$
DECLARE _g UUID := pg_temp.guest(6); _kid UUID := pg_temp.guest(23, NULL, true); _x UUID; _before BIGINT;
BEGIN
  INSERT INTO public.cc_suppressions (address_hash, scope, reason, source) SELECT public.cc_email_hash(m), 'all', 'erasure', 'admin' FROM unnest(ARRAY['gone@example.test', 'gone2@example.test']) m;
  SELECT count(*) INTO _before FROM public.cc_contacts;
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_er', 'tran_er', 'cus_er', NULL, ' Gone@example.test', 50, 'USD', now() - interval '10 days');
  PERFORM public.record_guest_payment(_kid, 'creem', 'ch_ek', 'tran_ek', 'cus_ek', 'sub_ek', 'gone2@example.test', 50, 'USD', now() - interval '10 days');
  FOREACH _x IN ARRAY ARRAY[_g, _kid] LOOP
    IF (SELECT payer_email IS NOT NULL OR provider_customer_id IS NOT NULL OR paid_amount <> 50 OR receipt_no IS NULL FROM public.guest_supports WHERE id = _x)
       OR EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _x) THEN
      RAISE EXCEPTION 'FAIL — بريدٌ مُحي عاد مع دفعةٍ قديمة: %', (SELECT to_jsonb(g) FROM public.guest_supports g WHERE id = _x);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE recipient_email LIKE 'gone%')
     OR EXISTS (SELECT 1 FROM public.cc_contacts WHERE email_hash IN (public.cc_email_hash('gone@example.test'), public.cc_email_hash('gone2@example.test'))) THEN
    RAISE EXCEPTION 'FAIL — عنوانٌ مُحي عاد إلى الجهات أو البريد';
  END IF;
  RAISE NOTICE 'PASS — ما مُحي لا يعود، والمال مقيَّد';
END $$;

-- ٨) اشتراكان حيّان لكفالةٍ واحدة: بندٌ واحد يسمّي الثاني، واشتراكُ الكفالة وحالُها على حالهما.
DO $$
DECLARE _s UUID := pg_temp.live(11, interval '40 days'); _open TEXT;
BEGIN
  PERFORM pg_temp.pay(_s, 'tran_two_a', interval '39 days', 'sub_two');
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'second_subscription') THEN RAISE EXCEPTION 'FAIL — خصمٌ مضى شهرُه لا يقول إن اشتراكه حيّ'; END IF;
  PERFORM pg_temp.pay(_s, 'tran_two_b', interval '9 days');
  PERFORM pg_temp.pay(_s, 'tran_two_c', interval '8 days', 'sub_two');
  PERFORM pg_temp.pay(_s, 'tran_two_d', interval '1 hour', 'sub_two');
  SELECT string_agg(concat_ws(' ', provider_payment_id, detail->>'first_subscription', status, amount::float8, currency), ',') INTO _open
    FROM public.money_issues WHERE sponsorship_id = _s;
  IF _open IS DISTINCT FROM 'sub_two sub_l11 open 50 USD' OR (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s) <> 'sub_l11'
     OR (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND status = 'paid') <> 5 THEN
    RAISE EXCEPTION 'FAIL — اشتراكان لكفالةٍ واحدة: % | %', _open, (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s);
  END IF;
  -- أُغلق بيد مدير ولم يُلغَ: خصمٌ بعده يعيده. وإلغاؤه لدى المزوّد يُغلقه وحده، والكفالة باقية.
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now() - interval '30 minutes' WHERE sponsorship_id = _s;
  PERFORM pg_temp.pay(_s, 'tran_two_e', interval '45 minutes', 'sub_two');
  IF (SELECT status FROM public.money_issues WHERE sponsorship_id = _s) <> 'resolved' THEN RAISE EXCEPTION 'FAIL — خصمٌ سبق إغلاقه أعاده'; END IF;
  PERFORM pg_temp.pay(_s, 'tran_two_f', interval '10 minutes', 'sub_two');
  IF (SELECT status FROM public.money_issues WHERE sponsorship_id = _s) <> 'open' THEN RAISE EXCEPTION 'FAIL — ما زال يخصم وبندُه مغلق'; END IF;
  PERFORM pg_temp.state(_s, 'cancelled', interval '1 minute', 'sub_two');
  IF (SELECT status FROM public.money_issues WHERE sponsorship_id = _s) <> 'resolved' OR pg_temp.status(_s) <> 'active' THEN RAISE EXCEPTION 'FAIL — إلغاء الثاني'; END IF;
  RAISE NOTICE 'PASS — اشتراكان لكفالةٍ واحدة: بندٌ واحد يسمّي الثاني ويُغلق بإلغائه';
END $$;

-- ٩) منازعةٌ انتظرت ودفع صاحبها بعدها: لا تُنهي كفالته. وفي وقتها تُنهيها، ويُقال له ذلك مرّةً.
DO $$
DECLARE _s UUID := pg_temp.live(12, interval '100 days'); _q UUID := pg_temp.live(13, interval '40 days'); _line TEXT;
BEGIN
  PERFORM pg_temp.pay(_s, 'tran_dis_now', interval '10 days');
  DELETE FROM public.notifications WHERE entity_id = _s;
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_l1_12', NULL, 'disputed', NULL, 'evt_dis_old', 'dis_old', NULL, now() - interval '90 days');
  IF pg_temp.status(_s) <> 'active' OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _s) IS NOT NULL OR pg_temp.titles(_s) <> ''
     OR (SELECT status FROM public.sponsorship_payments WHERE provider_payment_id = 'tran_l1_12') <> 'disputed'
     OR (SELECT detail->>'paid_since' || ' ' || (detail->>'sponsorship_ended') FROM public.money_issues WHERE provider_payment_id = 'tran_l1_12' AND kind = 'payment_disputed') IS DISTINCT FROM 'true false' THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ قديمة أنهت كفالةً دُفعت بعدها: % %', pg_temp.status(_s), (SELECT jsonb_agg(detail) FROM public.money_issues WHERE sponsorship_id = _s);
  END IF;
  PERFORM public.mark_provider_payment(_q, 'creem', 'tran_l1_13', NULL, 'disputed', NULL, 'evt_dis_new', 'dis_new', NULL, now() - interval '1 day');
  PERFORM public.mark_provider_payment(_q, 'creem', 'tran_l1_13', NULL, 'disputed', NULL, 'evt_dis_again', 'dis_new', NULL, now());
  IF pg_temp.status(_q) <> 'cancelled' OR pg_temp.titles(_q) <> 'انتهت كفالتك' OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _q) <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — منازعةٌ في وقتها: % | %', pg_temp.status(_q), pg_temp.titles(_q);
  END IF;
  -- وعنوانُ البند يقول أيّهما وقع.
  INSERT INTO auth.users (id, email) VALUES ('b4a00000-0000-4000-8000-0000000000ad', 'late-admin@example.test');
  INSERT INTO public.user_roles (user_id, role) VALUES ('b4a00000-0000-4000-8000-0000000000ad', 'admin') ON CONFLICT DO NOTHING;
  PERFORM set_config('request.jwt.claims', '{"sub":"b4a00000-0000-4000-8000-0000000000ad","role":"authenticated","aal":"aal2"}', true);
  SELECT string_agg(x->>'subtitle', ' | ' ORDER BY x->>'subtitle') INTO _line FROM jsonb_array_elements(public.admin_decision_inbox()) x WHERE x->>'subtitle' LIKE 'منازعةٌ على دفعة%';
  IF _line NOT LIKE '%أُنهيت الكفالة وأُوقف التحصيل%|%دفع صاحبها بعدها، فلم تُنهها المنازعة%' THEN RAISE EXCEPTION 'FAIL — سطرُ المنازعة: %', _line; END IF;
  RAISE NOTICE 'PASS — المنازعة تُحكم بوقتها، ومن انتهت كفالته بها يُقال له';
END $$;

-- ١٠) حدثٌ معطوب يخسر نفسه وحده، والردود تُعاد قبل الخصوم.
DO $$
DECLARE _id UUID; _order TEXT;
BEGIN
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, payload, signature_verified, created_at) VALUES
    ('creem', 'evt_q_paused', 'subscription.paused', '{}', true, now() - interval '9 days'),
    ('creem', 'evt_q_charge', 'subscription.charged', '{}', true, now() - interval '8 days'),
    ('creem', 'evt_q_refund', 'payment.refunded', '{}', true, now() - interval '7 days'),
    ('creem', 'evt_q_dispute', 'payment.disputed', '{}', true, now() - interval '8 days 12 hours'),
    ('creem', 'evt_q_first', 'payment.succeeded', '{}', true, now() - interval '8 days 1 hour');
  SELECT string_agg(e.provider_event_id, ' ' ORDER BY w.n) INTO _order
    FROM jsonb_array_elements(public.payment_events_waiting(100)) WITH ORDINALITY w(x, n) JOIN public.payment_events e ON e.id = (w.x->>'id')::uuid WHERE e.provider_event_id LIKE 'evt\_q\_%';
  -- والمنازعة بعد الخصوم: شهرٌ دُفع بعدها وخبرُه ينتظر معها يُبقي الكفالة.
  IF _order <> 'evt_q_refund evt_q_first evt_q_charge evt_q_paused evt_q_dispute' THEN RAISE EXCEPTION 'FAIL — ترتيب الإعادة: %', _order; END IF;
  SELECT id INTO _id FROM public.payment_events WHERE provider_event_id = 'evt_q_refund';
  PERFORM public.payment_event_replayed(_id, 'لا يُقرأ', 123456789012345, 'USD', 'tran_huge');
  IF (SELECT status || ' ' || (amount IS NULL)::text FROM public.money_issues WHERE provider_event_id = 'evt_q_refund') IS DISTINCT FROM 'open true' THEN
    RAISE EXCEPTION 'FAIL — مبلغٌ لا يسعه العمود';
  END IF;
  RAISE NOTICE 'PASS — حدثٌ معطوب بندٌ بلا مبلغ، ولا يوقف غيره';
END $$;

-- كفالةٌ شهرية بدأها صاحبها بلا حساب قبل `_ago` ثم ربطها بحسابه (بريدُه `late-2`)، واشتراكُها `sub_c<n>`.
CREATE FUNCTION pg_temp.linked(_n INT, _ago INTERVAL, OUT g UUID, OUT s UUID) LANGUAGE plpgsql AS $$
DECLARE _r JSONB;
BEGIN
  g := pg_temp.guest(_n, NULL, true);
  PERFORM public.record_guest_payment(g, 'creem', 'ch_c' || _n, 'tran_c' || _n || '_1', 'cus_c' || _n, 'sub_c' || _n, 'late-2@example.test', 50, 'USD', now() - _ago);
  PERFORM set_config('request.jwt.claims', '{"sub":"b4a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
  _r := public.claim_guest_support(repeat(to_hex(10 + _n % 6), 62) || lpad(_n::text, 2, '0'));
  PERFORM set_config('request.jwt.claims', '', true);
  s := (_r->>'sponsorship_id')::uuid;
  IF s IS NULL OR pg_temp.status(s) <> 'active' THEN RAISE EXCEPTION 'العتاد: لم يُربط: %', _r; END IF;
  DELETE FROM public.notifications;
END $$;
-- ما يفعله المعالج بخصمٍ يحمل مرجع الدعم: يسأل الدعم أوّلاً، فيُحيله إلى الكفالة.
CREATE FUNCTION pg_temp.renew(_g UUID, _ref TEXT, _ago INTERVAL, _sub TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE _r JSONB := public.record_guest_payment(_g, 'creem', NULL, _ref, NULL, _sub, NULL, 50, 'USD', now() - _ago);
BEGIN
  IF _r->>'outcome' <> 'route_sponsorship' THEN RETURN _r->>'outcome'; END IF;
  RETURN public.record_provider_charge((_r->>'sponsorship_id')::uuid, 'creem', 'evt_' || _ref, _ref, NULL, _sub, 50, 'USD', now() - _ago, now() - _ago)->>'outcome';
END $$;

-- ١١) شهرٌ أوّل دُفع بلا حساب ثم رُدّ أو نوزع بعد أن دُفع شهرٌ بعده: الكفالة باقية، وكلُّ ما يأتي بعده لها: الخصم التالي،
-- وبطاقةٌ تعثّرت، والإيقاف، والإلغاء. وبلا شهرٍ بعده تنتهي كما كانت. ولا يُقال «انتهى» لما لم ينتهِ.
DO $$
DECLARE _c RECORD; _n INT := 23; _how TEXT; _ago INTERVAL; _r JSONB; _mail TEXT; _q JSONB; _row public.guest_supports;
BEGIN
  -- وقع قبل الشهر التالي ووصل خبرُه بعده، أو وقع بعده.
  FOR _how, _ago IN VALUES ('refunded', interval '10 days'), ('disputed', interval '10 days'), ('refunded', interval '1 day'), ('disputed', interval '1 day') LOOP
    _n := _n + 1;
    SELECT * INTO _c FROM pg_temp.linked(_n, interval '20 days');
    IF pg_temp.renew(_c.g, 'tran_c' || _n || '_2', interval '6 days', 'sub_c' || _n) <> 'recorded' THEN RAISE EXCEPTION 'العتاد: شهرٌ ثانٍ لم يُقيَّد'; END IF;
    DELETE FROM public.notifications;
    PERFORM public.mark_guest_payment(_c.g, _how, CASE _how WHEN 'refunded' THEN 50 END, 'tran_c' || _n || '_1', 'evt_c' || _n, 'mon_c' || _n, 'USD', now() - _ago);
    IF pg_temp.status(_c.s) <> 'active' OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _c.s) IS NOT NULL
       OR (SELECT status FROM public.guest_supports WHERE id = _c.g) <> _how THEN
      RAISE EXCEPTION 'FAIL — % الشهر الأوّل أنهى كفالةً دُفع بعده شهرٌ منها: %', _how, pg_temp.status(_c.s);
    END IF;
    -- ما يُقال: الردّ يُقال بشهره ومعه أن الكفالة باقية، والمنازعة لا يُقال عنها شيء، كما لمن بدأ من حسابه.
    SELECT string_agg(title || ' ' || body, ' ') INTO _mail FROM public.notifications;
    IF _how = 'refunded' AND (_mail IS NULL OR EXISTS (SELECT 1 FROM public.notifications WHERE body NOT LIKE '%كفالتك باقية%' OR (guest_mail IS NOT NULL AND body NOT LIKE '%Your sponsorship continues%')) OR position(pg_temp.month_ar(public.cc_local_day(now() - interval '20 days')) IN _mail) = 0) THEN
      RAISE EXCEPTION 'FAIL — رسالةُ ردٍّ لا تقول إن الكفالة باقية: %', _mail;
    ELSIF _mail LIKE '%انتهى%' OR _mail LIKE '%انتهت%' OR _mail LIKE '%has ended%' OR _mail LIKE '%nothing more will be charged%' OR (_how = 'disputed' AND _mail IS NOT NULL) THEN
      RAISE EXCEPTION 'FAIL — قيل «انتهى» وكفالتُه جارية: %', _mail;
    END IF;
    -- ومن ردُّه إشعارٌ في حسابه لا رسالةٌ إلى بريد الدفع يقرأ الجملة نفسها.
    IF _how = 'refunded' THEN
      SELECT * INTO _row FROM public.guest_supports WHERE id = _c.g; _row.claim_channel := 'account';
      PERFORM public.account_refund_notice(_row, 0);
      IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id IS NOT NULL AND entity = 'sponsorship_first_refunded' AND entity_id = _c.s
                      AND body LIKE '%وكفالتك باقية%' AND body NOT LIKE '%انتهى%') THEN RAISE EXCEPTION 'FAIL — إشعارُ الحساب لا يقول إنها باقية'; END IF;
    END IF;
    -- والمدير يراه، ويرى أن الكفالة باقية.
    PERFORM set_config('request.jwt.claims', '{"sub":"b4a00000-0000-4000-8000-0000000000ad","role":"authenticated","aal":"aal2"}', true);
    SELECT x INTO _q FROM jsonb_array_elements(public.admin_guest_review_queue()) x WHERE x->>'id' = _c.g::text;
    PERFORM set_config('request.jwt.claims', '', true);
    IF _q->>'review_reason' IS DISTINCT FROM 'first_payment_' || _how || '_after_claim' OR (_q->>'sponsorship_continues')::boolean IS NOT TRUE THEN
      RAISE EXCEPTION 'FAIL — المدير لا يرى أن الكفالة باقية: %', _q;
    END IF;
    DELETE FROM public.notifications;

    -- الخصم التالي شهرٌ عاديّ منها.
    _mail := pg_temp.renew(_c.g, 'tran_c' || _n || '_3', interval '1 hour', 'sub_c' || _n);
    IF _mail <> 'recorded' OR EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id = 'tran_c' || _n || '_3')
       OR (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _c.s AND status = 'paid') <> 2
       OR (SELECT sub_stop_state FROM public.guest_supports WHERE id = _c.g) IS NOT NULL OR pg_temp.titles(_c.s) <> 'وصلت دفعتك الشهرية' THEN
      RAISE EXCEPTION 'FAIL — % ثم خُصم الشهر التالي: % | % | %', _how, _mail, pg_temp.titles(_c.s), (SELECT jsonb_agg(row_to_json(m)) FROM public.money_issues m WHERE provider_payment_id = 'tran_c' || _n || '_3');
    END IF;
    -- وبطاقةٌ تعثّرت خبرُها لها.
    IF public.guest_event_route(_c.g) IS DISTINCT FROM _c.s THEN RAISE EXCEPTION 'FAIL — % ثم بطاقةٌ تعثّرت: الخبر لا يعرف كفالته', _how; END IF;
    -- والإيقاف والعودة والإلغاء كذلك.
    _r := public.guest_subscription_event(_c.g, 'paused', 'sub_c' || _n, now() - interval '50 minutes');
    IF _r->>'outcome' <> 'routed' OR pg_temp.status(_c.s) <> 'paused' THEN RAISE EXCEPTION 'FAIL — % ثم أُوقف الاشتراك: % %', _how, _r, pg_temp.status(_c.s); END IF;
    PERFORM public.guest_subscription_event(_c.g, 'active', 'sub_c' || _n, now() - interval '40 minutes');
    IF pg_temp.status(_c.s) <> 'active' THEN RAISE EXCEPTION 'FAIL — % ثم عاد الاشتراك: %', _how, pg_temp.status(_c.s); END IF;
    DELETE FROM public.notifications;
    PERFORM public.guest_subscription_event(_c.g, 'canceled', 'sub_c' || _n, now() - interval '30 minutes');
    PERFORM public.guest_subscription_event(_c.g, 'canceled', 'sub_c' || _n, now() - interval '30 minutes');
    IF pg_temp.status(_c.s) <> 'cancelled' OR pg_temp.titles(_c.s) <> 'انتهت كفالتك' THEN RAISE EXCEPTION 'FAIL — % ثم أُلغي الاشتراك: % %', _how, pg_temp.status(_c.s), pg_temp.titles(_c.s); END IF;
  END LOOP;

  -- ولا شهر مدفوعاً بعده، أو رُدّ ما بعده: تنتهي، ويُلغى اشتراكها، والخصم الذي يفلت بعدها يُردّ وحده.
  FOREACH _how IN ARRAY ARRAY['refunded', 'disputed'] LOOP
    _n := _n + 1;
    SELECT * INTO _c FROM pg_temp.linked(_n, interval '20 days');
    IF _how = 'refunded' THEN
      PERFORM pg_temp.renew(_c.g, 'tran_c' || _n || '_2', interval '6 days', 'sub_c' || _n);
      PERFORM public.mark_provider_payment(_c.s, 'creem', 'tran_c' || _n || '_2', NULL, 'refunded', NULL, 'evt_c' || _n || 'b', 'mon_c' || _n || 'b', NULL, now() - interval '2 days');
      DELETE FROM public.notifications;
    END IF;
    PERFORM public.mark_guest_payment(_c.g, _how, NULL, 'tran_c' || _n || '_1', 'evt_c' || _n, 'mon_c' || _n, NULL, now() - interval '1 day');
    SELECT string_agg(title || ' ' || body, ' ') INTO _mail FROM public.notifications;
    IF pg_temp.status(_c.s) <> 'cancelled' OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _c.s) <> 'pending'
       OR _mail NOT LIKE (CASE _how WHEN 'refunded' THEN '%انتهى هذا الدعم%' ELSE '%اعتُرض لدى مصرفك%' END) THEN
      RAISE EXCEPTION 'FAIL — % ولا شهر بعده: % | %', _how, pg_temp.status(_c.s), _mail;
    END IF;
    _mail := pg_temp.renew(_c.g, 'tran_c' || _n || '_9', interval '0', 'sub_c' || _n);
    IF _mail <> 'refused'
       OR (SELECT kind || ' ' || amount FROM public.money_issues WHERE provider_payment_id = 'tran_c' || _n || '_9') IS DISTINCT FROM 'charge_after_end 50.00' THEN
      RAISE EXCEPTION 'FAIL — خصمٌ بعد أن أنهاها %: %', _how, (SELECT jsonb_agg(row_to_json(m)) FROM public.money_issues m WHERE provider_payment_id = 'tran_c' || _n || '_9');
    END IF;
  END LOOP;

  -- وخبرُ ردٍّ أُعيد إرساله لا يحكم من جديد: رُدّ الأوّل وهي باقية بشهرٍ بعده، ثم رُدّ ذاك الشهر (ولا يُنهيها ردُّه)، ثم عاد خبرُ الأوّل.
  SELECT * INTO _c FROM pg_temp.linked(30, interval '20 days');
  PERFORM pg_temp.renew(_c.g, 'tran_c30_2', interval '6 days', 'sub_c30');
  PERFORM public.mark_guest_payment(_c.g, 'refunded', 50, 'tran_c30_1', 'evt_c30', 'mon_c30', 'USD', now() - interval '1 day');
  PERFORM public.mark_provider_payment(_c.s, 'creem', 'tran_c30_2', NULL, 'refunded', NULL, 'evt_c30b', 'mon_c30b', NULL, now() - interval '1 hour');
  PERFORM public.mark_guest_payment(_c.g, 'refunded', 50, 'tran_c30_1', 'evt_c30_again', 'mon_c30', 'USD', now() - interval '1 day');
  IF pg_temp.status(_c.s) <> 'active' THEN RAISE EXCEPTION 'FAIL — خبرٌ أُعيد إرساله أنهى الكفالة'; END IF;
  RAISE NOTICE 'PASS — بعد الربط الكفالةُ وحدها هي الحقيقة: ردُّ شهرها الأوّل أو منازعتُه لا يقطعها عن اشتراكها';
END $$;

-- ما تركه الإصدار السابق حين لم يجد دفعةَ الردّ أو المنازعة: الخبرُ معلَّمٌ مطبَّقاً، وبندُه بمعرّف الطلب بلا وقتٍ ولا عملة، ومعرّفُ
-- الردّ مكتوبٌ كأنه طُبّق (`provider_refund_keys` تُملأ من كلّ خبرٍ معلَّم).
CREATE FUNCTION pg_temp.old_issue(_s UUID, _x TEXT, _kind TEXT, _amount NUMERIC, _ago INTERVAL, _under TEXT DEFAULT NULL) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, signature_verified, processed_at, created_at, payload)
  VALUES ('creem', 'evt_old_' || _x, 'payment.' || CASE _kind WHEN 'refund' THEN 'refunded' ELSE 'disputed' END, _s, true, now() - _ago, now() - _ago,
          jsonb_build_object('created_at', floor(extract(epoch FROM now() - _ago) * 1000), 'object', jsonb_build_object('id', 'mon_old_' || _x, 'object', _kind,
            'refund_amount', _amount * 100, 'transaction', jsonb_build_object('id', 'tran_old_' || _x), 'order', jsonb_build_object('id', 'ord_old_' || _x))));
  INSERT INTO public.money_issues (kind, sponsorship_id, amount, provider, provider_payment_id, provider_event_id, created_at, detail)
  VALUES (_kind || '_unmatched', _s, _amount, 'creem', COALESCE(_under, 'ord_old_' || _x), 'evt_old_' || _x, now() - _ago,
          jsonb_build_object('payment_ref', 'ord_old_' || _x, 'checkout_id', 'ord_old_' || _x));
  INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id)
  VALUES ('creem', CASE _kind WHEN 'refund' THEN 'refunded' ELSE 'disputed' END, 'mon_old_' || _x, _s);
END $$;
-- وخصمُها لم يُطبَّق، وما زال ينتظر.
CREATE FUNCTION pg_temp.old_charge(_s UUID, _x TEXT, _ago INTERVAL) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, signature_verified, created_at, payload)
  VALUES ('creem', 'evt_old_c' || _x, 'subscription.charged', _s, true, now() - _ago, jsonb_build_object('created_at', floor(extract(epoch FROM now() - _ago) * 1000),
          'object', jsonb_build_object('transaction', jsonb_build_object('id', 'tran_old_' || _x), 'order', jsonb_build_object('id', 'ord_old_' || _x))));
$$;
-- دورُ المطابقة بما يفعله المعالج: كلُّ خبرٍ منتظر بترتيبه ووقته، ومرجعُه المعاملة وبديلُه الطلب. ويعيد كم طُبّق.
CREATE FUNCTION pg_temp.hourly() RETURNS INT LANGUAGE plpgsql AS $$
DECLARE _w JSONB; _e public.payment_events; _ref TEXT; _at TIMESTAMPTZ; _n INT := 0;
BEGIN
  FOR _w IN SELECT x FROM jsonb_array_elements(public.payment_events_waiting(500)) x LOOP
    SELECT * INTO _e FROM public.payment_events WHERE id = (_w->>'id')::uuid;
    CONTINUE WHEN _e.provider_event_id NOT LIKE 'evt\_old\_%';
    _at := to_timestamp((_e.payload->>'created_at')::numeric / 1000);
    _ref := public.provider_payment_ref('creem', _e.payload #>> '{object,transaction,id}', _e.payload #>> '{object,order,id}',
                                        CASE WHEN _e.event_type = 'subscription.charged' THEN _at END);
    IF _e.event_type = 'subscription.charged' THEN
      PERFORM public.record_provider_charge(_e.sponsorship_id, 'creem', _e.provider_event_id, _ref, NULL,
        (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _e.sponsorship_id), 50, 'USD', _at, _at);
    ELSE
      PERFORM public.mark_provider_payment(_e.sponsorship_id, 'creem', _ref, NULL, split_part(_e.event_type, '.', 2),
        CASE _e.event_type WHEN 'payment.refunded' THEN (_e.payload #>> '{object,refund_amount}')::numeric / 100 END,
        _e.provider_event_id, _e.payload #>> '{object,id}', CASE _e.event_type WHEN 'payment.refunded' THEN 'USD' END, _at);
    END IF;
    PERFORM public.payment_event_replayed(_e.id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
CREATE FUNCTION pg_temp.row_of(_ref TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT status || ' ' || refunded_amount FROM public.sponsorship_payments WHERE provider_payment_id = _ref;
$$;

-- ١٢) ردٌّ أو منازعةٌ حفظهما الإصدار السابق بنداً: يُطبَّقان في أوّل دورٍ بوقتهما على معاملتهما، ويُغلق البند، ويُقال الردّ لصاحبه.
DO $$
DECLARE _s UUID; _x TEXT; _n INT; _line TEXT;
BEGIN
  -- منازعةٌ خصمُها ينتظر، ودُفع بعدها شهران: لا تُنهي الكفالة. بأيّ مرجعٍ حُفظت، ومن أيّ بابٍ جاء خصمُها.
  FOR _n, _x IN VALUES (31, 'dsp_ord'), (32, 'dsp_tran') LOOP
    _s := pg_temp.live(_n, interval '93 days');
    PERFORM pg_temp.old_charge(_s, _x, interval '63 days');
    PERFORM pg_temp.old_issue(_s, _x, 'dispute', NULL, interval '55 days', CASE _x WHEN 'dsp_tran' THEN 'tran_old_dsp_tran' END);
    PERFORM pg_temp.pay(_s, 'tran_oldm3_' || _n, interval '33 days');
    PERFORM pg_temp.pay(_s, 'tran_oldm4_' || _n, interval '3 days');
    -- والثاني يعيد المزوّدُ خصمَه بنفسه قبل أوّل دور.
    IF _x = 'dsp_tran' THEN
      PERFORM public.record_provider_charge(_s, 'creem', 'evt_old_cdsp_tran', 'tran_old_dsp_tran', NULL, 'sub_l32', 50, 'USD', now() - interval '63 days', now() - interval '63 days');
    END IF;
    PERFORM pg_temp.hourly();
    IF pg_temp.status(_s) <> 'active' OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _s) IS NOT NULL
       OR pg_temp.row_of('tran_old_' || _x) IS DISTINCT FROM 'disputed 0.00' OR pg_temp.titles(_s) LIKE '%انتهت%' THEN
      RAISE EXCEPTION 'FAIL — منازعةٌ حُفظت بنداً (%) ودُفع بعدها شهران: % | % | %', _x, pg_temp.status(_s), pg_temp.row_of('tran_old_' || _x), pg_temp.titles(_s);
    END IF;
    IF EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'dispute_unmatched' AND status = 'open') THEN RAISE EXCEPTION 'FAIL — بندُ المنازعة % مفتوح', _x; END IF;
  END LOOP;

  -- ردٌّ كامل وردُّ جزءٍ: خصمُه ينتظر معه، أو قُيّد من زمنٍ بالمعاملة (التجديدُ يُقيَّد بها، وردُّه كان يُحفظ بالطلب فلا يجده).
  FOR _n, _x IN VALUES (33, 'full'), (34, 'part'), (35, 'full_paid'), (36, 'part_paid') LOOP
    _s := pg_temp.live(_n, interval '93 days');
    IF _x LIKE '%paid' THEN PERFORM pg_temp.pay(_s, 'tran_old_' || _x, interval '63 days'); ELSE PERFORM pg_temp.old_charge(_s, _x, interval '63 days'); END IF;
    PERFORM pg_temp.old_issue(_s, _x, 'refund', CASE WHEN _x LIKE 'full%' THEN 50 ELSE 20 END, interval '55 days');
    DELETE FROM public.notifications WHERE entity_id = _s;
    PERFORM pg_temp.hourly();
    PERFORM pg_temp.hourly();
    IF pg_temp.row_of('tran_old_' || _x) IS DISTINCT FROM (CASE WHEN _x LIKE 'full%' THEN 'refunded 50.00' ELSE 'paid 20.00' END)
       OR EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_unmatched' AND status = 'open')
       OR pg_temp.titles(_s) <> (CASE WHEN _x LIKE 'full%' THEN 'رُدّت دفعتك كاملة' ELSE 'رُدّ جزءٌ من دفعتك' END) THEN
      RAISE EXCEPTION 'FAIL — ردٌّ حُفظ بنداً بمعرّف الطلب (%): % | % | %', _x, pg_temp.row_of('tran_old_' || _x), pg_temp.titles(_s),
        (SELECT jsonb_agg(jsonb_build_object('k', kind, 's', status, 'r', provider_payment_id)) FROM public.money_issues WHERE sponsorship_id = _s);
    END IF;
  END LOOP;

  -- ولم تصل دفعتُه بعد: يبقى بندٌ مفتوح بمعاملته ووقته، ولا يعود كلّ ساعةٍ إلى الانتظار. ثم تصل فيُطبَّق.
  _s := pg_temp.live(37, interval '93 days');
  PERFORM pg_temp.old_issue(_s, 'none', 'refund', 20, interval '55 days');
  _n := pg_temp.hourly();
  IF _n <> 1 OR pg_temp.hourly() <> 0 OR (SELECT string_agg(provider_payment_id || ' ' || (detail->'events'->0->>'at' IS NOT NULL)::text, ',') FROM public.money_issues
       WHERE sponsorship_id = _s AND status = 'open') IS DISTINCT FROM 'tran_old_none true' THEN
    RAISE EXCEPTION 'FAIL — ردٌّ لم تصل دفعتُه: % | %', _n, (SELECT jsonb_agg(row_to_json(m)) FROM public.money_issues m WHERE sponsorship_id = _s);
  END IF;
  PERFORM pg_temp.pay(_s, 'tran_old_none', interval '1 hour');
  IF pg_temp.row_of('tran_old_none') <> 'paid 20.00' THEN RAISE EXCEPTION 'FAIL — وصلت دفعتُه ولم يُطبَّق: %', pg_temp.row_of('tran_old_none'); END IF;

  -- وردٌّ أعاد المزوّد إرساله فطُبّق قبل الإصدار بحدثٍ آخر لا يُطبَّق ثانيةً. وبندٌ أغلقه مديرٌ بيده لا يعود.
  _s := pg_temp.live(38, interval '93 days');
  PERFORM pg_temp.pay(_s, 'tran_old_twice', interval '63 days');
  PERFORM pg_temp.old_issue(_s, 'twice', 'refund', 20, interval '55 days');
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, signature_verified, processed_at, payload)
  SELECT provider, 'evt_old_twice_b', event_type, sponsorship_id, true, now(), payload FROM public.payment_events WHERE provider_event_id = 'evt_old_twice';
  PERFORM public.mark_provider_payment(_s, 'creem', 'tran_old_twice', NULL, 'refunded', 20, 'evt_old_twice_b');
  PERFORM pg_temp.old_issue(_s, 'closed', 'refund', 20, interval '55 days');
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now() WHERE provider_payment_id = 'ord_old_closed';
  PERFORM pg_temp.hourly();
  IF pg_temp.row_of('tran_old_twice') <> 'paid 20.00' OR (SELECT processed_at IS NULL FROM public.payment_events WHERE provider_event_id = 'evt_old_closed') THEN
    RAISE EXCEPTION 'FAIL — ردٌّ طُبّق مرّتين: %', pg_temp.row_of('tran_old_twice');
  END IF;
  RAISE NOTICE 'PASS — ما حفظه الإصدار السابق بنداً يُطبَّق بوقته ومعاملته ويُغلق بندُه';
END $$;

-- رمزُ دعمٍ بدأ بلا حساب، ومن يطالب به.
CREATE FUNCTION pg_temp.token(_n INT) RETURNS TEXT LANGUAGE sql AS $$ SELECT repeat(to_hex(10 + _n % 6), 62) || lpad(_n::text, 2, '0'); $$;
CREATE FUNCTION pg_temp.as_who(_user TEXT, _aal TEXT DEFAULT 'aal1') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN _user IS NULL THEN '' ELSE format('{"sub":"%s","role":"authenticated","aal":"%s"}', _user, _aal) END, true);
$$;
CREATE FUNCTION pg_temp.claim(_n INT, _user TEXT) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE _r JSONB;
BEGIN
  PERFORM pg_temp.as_who(_user); _r := public.claim_guest_support(pg_temp.token(_n)); PERFORM pg_temp.as_who(NULL); RETURN _r;
END $$;
-- محوٌ بطلب صاحبه وقع قبل `_ago`.
CREATE FUNCTION pg_temp.erase(_user TEXT, _ago INTERVAL) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE _r JSONB; _c UUID := (SELECT id FROM public.cc_contacts WHERE user_id = _user::uuid);
BEGIN
  PERFORM pg_temp.as_who('b4a00000-0000-4000-8000-0000000000ad', 'aal2');
  _r := public.cc_dsr_erase(_c, 'طلب صاحب البيانات محوها', true);
  PERFORM pg_temp.as_who(NULL);
  SET LOCAL session_replication_role = replica;
  UPDATE public.cc_contacts SET erased_at = now() - _ago WHERE id = _c;
  UPDATE public.cc_suppressions SET at = now() - _ago
   WHERE reason = 'erasure' AND address_hash = (SELECT public.cc_email_hash(email) FROM auth.users WHERE id = _user::uuid);
  SET LOCAL session_replication_role = origin;
  RETURN _r;
END $$;

-- ١٣) من مُحيت بياناته ثم عاد ودفع باختياره: بريدُه الجديد يُحفظ، وإيصالُه وربطُه يعملان، والبريد إليه يبقى موقوفاً ويُقال ذلك.
DO $$
DECLARE _back TEXT := 'b4a00000-0000-4000-8000-000000000003'; _home TEXT := 'b4a00000-0000-4000-8000-000000000004';
        _g UUID; _r JSONB; _s UUID; _old UUID; _new UUID; _n INT;
BEGIN
  INSERT INTO public.cc_suppressions (address_hash, scope, reason, source, at)
  VALUES (public.cc_email_hash('back@example.test'), 'all', 'erasure', 'admin', now() - interval '60 days');
  FOR _n IN 14..15 LOOP
    _g := pg_temp.guest(CASE _n WHEN 14 THEN 44 ELSE 15 END, NULL, _n = 15);
    PERFORM public.record_guest_payment(_g, 'creem', 'ch_b' || _n, 'tran_b' || _n, 'cus_b' || _n, CASE _n WHEN 15 THEN 'sub_b15' END, 'back@example.test', 50, 'USD', now() - interval '1 hour');
    IF (SELECT payer_email || ' ' || provider_customer_id FROM public.guest_supports WHERE id = _g) IS DISTINCT FROM 'back@example.test cus_b' || _n THEN
      RAISE EXCEPTION 'FAIL — عاد ودفع فضاع بريدُه الذي يربط به دعمه: %', (SELECT to_jsonb(g) FROM public.guest_supports g WHERE id = _g);
    END IF;
    -- البريد إليه موقوف: قبل دور الإرسال وبعده يقول الإيصال ذلك، ولا يَعِد برسالة.
    FOR _i IN 1..2 LOOP
      _r := public.public_guest_receipt(_g, pg_temp.token(CASE _n WHEN 14 THEN 44 ELSE 15 END));
      IF (_r->>'mail_stopped')::boolean IS NOT TRUE OR (_r->>'receipt_emailed')::boolean OR NOT (_r->>'claimable')::boolean OR _r->>'email_hint' IS NULL THEN
        RAISE EXCEPTION 'FAIL — إيصالُ من أُوقف بريدُه: %', _r;
      END IF;
      PERFORM public.cc_gate_pending();
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND email_state <> 'skipped') THEN RAISE EXCEPTION 'FAIL — رسالةٌ إلى من طلب ألّا يُراسَل'; END IF;
  END LOOP;
  -- والرابطُ في يده يعمل: رمزُ الدخول، ثم الربط بحسابٍ بالبريد نفسه.
  _r := public.guest_claim_begin(pg_temp.token(44));
  IF _r->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — رمزُ الدخول: %', _r; END IF;
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (_back::uuid, 'back@example.test', now()), (_home::uuid, 'home@example.test', now());
  _r := pg_temp.claim(44, _back);
  IF (_r->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — لم يستطع ربط دعمه: %', _r; END IF;
  _r := pg_temp.claim(15, _back); _s := (_r->>'sponsorship_id')::uuid;
  IF pg_temp.status(_s) IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'FAIL — لم يستطع ربط كفالته: %', _r; END IF;
  IF public.billing_portal_ref(_s, _back::uuid)->>'customer_id' IS DISTINCT FROM 'cus_b15' THEN RAISE EXCEPTION 'FAIL — صفحةُ بطاقة كفالته الجديدة: %', public.billing_portal_ref(_s, _back::uuid); END IF;

  -- وصاحبُ حساب: كفالتُه التي سبقت المحو لا تعيد إليه شيئاً ولو جُدّدت بعده، وكفالتُه الجديدة تُفتح صفحةُ بطاقتها.
  _old := pg_temp.live(16, interval '90 days');
  UPDATE public.sponsorships SET sponsor_id = _home::uuid, created_at = now() - interval '91 days' WHERE id = _old;
  PERFORM public.billing_state_apply(_old, 'creem', 'cus_home', 'active', NULL, now() - interval '70 days', 'sub_l16', 'home@example.test');
  PERFORM pg_temp.erase(_home, interval '60 days');
  PERFORM pg_temp.pay(_old, 'tran_home_2', interval '30 days');
  PERFORM public.billing_state_apply(_old, 'creem', 'cus_home', 'active', NULL, now() - interval '30 days', 'sub_l16', 'home@example.test');
  IF EXISTS (SELECT 1 FROM public.sponsorship_billing WHERE sponsorship_id = _old AND (customer_id IS NOT NULL OR customer_email_hash IS NOT NULL)) THEN
    RAISE EXCEPTION 'FAIL — تجديدُ كفالةٍ سبقت المحو أعاد ما مُحي'; END IF;
  _new := pg_temp.live(17, interval '1 hour');
  UPDATE public.sponsorships SET sponsor_id = _home::uuid WHERE id = _new;
  PERFORM public.billing_state_apply(_new, 'creem', 'cus_home', 'active', NULL, now(), 'sub_l17', 'home@example.test');
  IF public.billing_portal_ref(_new, _home::uuid)->>'customer_id' IS DISTINCT FROM 'cus_home' THEN
    RAISE EXCEPTION 'FAIL — كفالةٌ بدأها بعد المحو بلا صفحة بطاقة: %', public.billing_portal_ref(_new, _home::uuid); END IF;
  -- ويطلب المحو ثانيةً: يزول ما عاد به، ولا يعيده خبرٌ وقع بين المحوين.
  _g := pg_temp.guest(45);
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_h1', 'tran_h1', 'cus_home', NULL, 'home@example.test', 50, 'USD', now() - interval '20 days');
  PERFORM pg_temp.erase(_home, interval '10 days');
  IF (SELECT payer_email FROM public.guest_supports WHERE id = _g) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — المحو الثاني لم يمحُ ما دفع به بعد الأوّل'; END IF;
  _r := public.public_guest_receipt(_g, pg_temp.token(45));
  IF (_r->>'claimable')::boolean OR (_r->>'mail_stopped')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — إيصالٌ مُحي بريدُه يعرض ربطاً لا يستطيعه أحد: %', _r; END IF;
  _g := pg_temp.guest(46);
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_h2', 'tran_h2', 'cus_home', NULL, 'home@example.test', 50, 'USD', now() - interval '15 days');
  IF (SELECT payer_email FROM public.guest_supports WHERE id = _g) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — خبرٌ بين محوين أعاد ما مُحي'; END IF;
  RAISE NOTICE 'PASS — من عاد بعد المحو يدفع ويربط ويُدير بطاقته، وما مُحي لا يعود';
END $$;

-- ١٤) والمحو يشمل حمولات أحداث الدفع، ما طُبّق منها وما ينتظر: لا اسم ولا بريد ولا عنوان، والمنتظر يُطبَّق بعده بمبلغه ووقته.
CREATE FUNCTION pg_temp.event(_x TEXT, _s UUID, _g UUID, _mail TEXT, _ago INTERVAL, _done BOOLEAN) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO public.payment_events (provider, provider_event_id, event_type, sponsorship_id, guest_support_id, signature_verified, processed_at, created_at, error, payload)
  VALUES ('creem', 'evt_er_' || _x, 'payment.succeeded', _s, _g, true, CASE WHEN _done THEN now() END, now() - _ago, CASE WHEN NOT _done THEN 'رُدّ بريدُ ' || _mail END,
    jsonb_build_object('id', 'evt_er_' || _x, 'created_at', floor(extract(epoch FROM now() - _ago) * 1000), 'eventType', 'checkout.completed', 'object', jsonb_build_object(
      'id', 'ch_er_' || _x, 'order', jsonb_build_object('id', 'ord_er_' || _x, 'amount', 5000, 'currency', 'USD', 'transaction', 'tran_er_' || _x, 'customer', 'cust_er_' || _x),
      'customer', jsonb_build_object('id', 'cust_er_' || _x, 'email', _mail, 'name', 'صاحب البطاقة ' || _x, 'country', 'SN'),
      'subscription', jsonb_build_object('id', 'sub_er_' || _x, 'customer', jsonb_build_object('id', 'cust_er_' || _x, 'email', _mail)),
      'product', jsonb_build_object('name', 'كفالة', 'price', 100), 'custom_fields', jsonb_build_array(jsonb_build_object('key', 'n', 'text', jsonb_build_object('value', 'صاحب البطاقة ' || _x))),
      'metadata', jsonb_strip_nulls(jsonb_build_object('sponsorship_id', _s, 'guest_support_id', _g)))));
$$;
CREATE FUNCTION pg_temp.names(_x TEXT) RETURNS BOOLEAN LANGUAGE sql AS $$
  SELECT payload::text LIKE '%صاحب البطاقة%' OR payload::text LIKE '%example.test%' OR payload::text LIKE '%cust\_er%' OR COALESCE(error, '') LIKE '%example.test%'
    FROM public.payment_events WHERE provider_event_id = 'evt_er_' || _x;
$$;
DO $$
DECLARE _who TEXT := 'b4a00000-0000-4000-8000-000000000005'; _s UUID; _new UUID; _g UUID := pg_temp.guest(47); _late UUID := pg_temp.guest(48); _r JSONB; _e JSONB; _x TEXT;
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (_who::uuid, 'wipe@example.test', now());
  _s := pg_temp.live(18, interval '90 days');
  UPDATE public.sponsorships SET sponsor_id = _who::uuid, created_at = now() - interval '91 days' WHERE id = _s;
  PERFORM pg_temp.event('mine', _s, NULL, 'wipe@example.test', interval '90 days', true);
  PERFORM pg_temp.event('card', _s, NULL, 'spouse@example.test', interval '70 days', true);
  PERFORM pg_temp.event('wait', NULL, _g, ' Wipe@example.test', interval '65 days', false);
  PERFORM pg_temp.event('else', 'b4d00000-0000-4000-8000-000000000001', NULL, 'else@example.test', interval '65 days', true);
  _r := pg_temp.erase(_who, interval '60 days');
  FOREACH _x IN ARRAY ARRAY['mine', 'card', 'wait'] LOOP
    IF pg_temp.names(_x) THEN RAISE EXCEPTION 'FAIL — محوٌ أبقى الدافع في حمولة حدثه (%): %', _x, (SELECT payload FROM public.payment_events WHERE provider_event_id = 'evt_er_' || _x); END IF;
  END LOOP;
  IF NOT pg_temp.names('else') OR (_r->>'payment_events')::int <> 3 THEN RAISE EXCEPTION 'FAIL — محوُه مسّ حدثَ غيره أو لم يُعدّ: %', _r; END IF;
  -- ما تُطابَق به الدفعة باقٍ: المبلغ والوقت والمعاملة والطلب والاشتراك والمرجع.
  SELECT payload INTO _e FROM public.payment_events WHERE provider_event_id = 'evt_er_mine';
  IF concat_ws(' ', _e #>> '{object,order,amount}', _e #>> '{object,order,transaction}', _e #>> '{object,order,id}', _e #>> '{object,subscription,id}', _e #>> '{object,metadata,sponsorship_id}',
               _e #>> '{object,product,name}', _e ? 'created_at') <> '5000 tran_er_mine ord_er_mine sub_er_mine ' || _s || ' كفالة t' THEN RAISE EXCEPTION 'FAIL — المحو أذهب ما تُطابَق به الدفعة: %', _e; END IF;

  -- والمنتظر يُطبَّق بلا بريد: المال مقيَّد بوقته، ولا يُراسَل أحد. وأوّلُ دفعةٍ بلا بريدٍ ولا محوٍ تُرفض كما كانت.
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_er_wait', 'tran_er_wait', NULL, NULL, NULL, 50, 'USD', now() - interval '65 days');
  IF (SELECT concat_ws(' ', status, paid_amount, provider_payment_id, payer_email, provider_customer_id) FROM public.guest_supports WHERE id = _g) <> 'paid 50.00 tran_er_wait'
     OR EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g) THEN RAISE EXCEPTION 'FAIL — المنتظر بعد المحو: %', (SELECT to_jsonb(g) FROM public.guest_supports g WHERE id = _g); END IF;
  BEGIN
    PERFORM public.record_guest_payment(_late, 'creem', 'ch_er_late', 'tran_er_late', NULL, NULL, NULL, 50, 'USD', now() - interval '65 days'); _x := 'none';
  EXCEPTION WHEN OTHERS THEN _x := SQLERRM; END;
  IF _x <> 'payer_email_missing' THEN RAISE EXCEPTION 'FAIL — أوّلُ دفعةٍ بلا بريد: %', _x; END IF;

  -- وما يصل بعد المحو عمّا سبقه، وتجديدُ كفالةٍ سبقته: يزول في أوّل دورٍ وقبل أن يُعاد. وكفالتُه الجديدة خبرُها كامل.
  PERFORM pg_temp.event('late', NULL, _late, 'wipe@example.test', interval '61 days', false);
  UPDATE public.payment_events SET created_at = now() - interval '1 hour' WHERE provider_event_id = 'evt_er_late';
  PERFORM pg_temp.event('renew', _s, NULL, 'wipe@example.test', interval '2 days', true);
  _new := pg_temp.live(19, interval '1 hour');
  UPDATE public.sponsorships SET sponsor_id = _who::uuid WHERE id = _new;
  PERFORM pg_temp.event('new', _new, NULL, 'wipe@example.test', interval '1 hour', true);
  _e := public.payment_events_waiting(500);
  IF _e::text LIKE '%wipe@%' OR _e::text NOT LIKE '%evt_er_late%' OR pg_temp.names('late') OR pg_temp.names('renew') OR NOT pg_temp.names('new') THEN
    RAISE EXCEPTION 'FAIL — ما وصل بعد المحو: % % % %', _e::text LIKE '%wipe@%', pg_temp.names('late'), pg_temp.names('renew'), pg_temp.names('new'); END IF;
  RAISE NOTICE 'PASS — المحو يشمل الحمولات، والمال يُطبَّق بعده بلا هوية';
END $$;

-- ١٥) خبرُ الاشتراك الثاني بلا مرجعنا (المزوّد لا يعيد metadata في كلّ حدث): صاحبه من سُمّي في بنده، مفتوحاً كان أو مغلقاً.
DO $$
DECLARE _s UUID := pg_temp.live(39, interval '40 days');
BEGIN
  IF public.provider_event_target('creem', 'sub_t39', 'tran_t39_new') IS NOT NULL THEN RAISE EXCEPTION 'FAIL — اشتراكٌ لا نعرفه وجد صاحباً'; END IF;
  PERFORM pg_temp.pay(_s, 'tran_t39_a', interval '8 days', 'sub_t39');
  IF public.provider_event_target('creem', 'sub_t39', 'tran_t39_new')->>'sponsorship_id' IS DISTINCT FROM _s::text THEN RAISE EXCEPTION 'FAIL — تجديدُ الثاني بلا مرجعٍ لا يجد كفالته'; END IF;
  PERFORM pg_temp.state(_s, 'cancelled', interval '1 day', 'sub_t39');
  IF public.provider_event_target('creem', 'sub_t39', NULL)->>'sponsorship_id' IS DISTINCT FROM _s::text
     OR public.provider_event_target('other', 'sub_t39', NULL) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — خبرُه بعد أن أُغلق بندُه'; END IF;
  RAISE NOTICE 'PASS — خبرُ الاشتراك الثاني بلا مرجعٍ يجد كفالته';
END $$;

-- ١٦) كفالةٌ انتهت بأيّ طريقٍ ولها اشتراكٌ ثانٍ حيّ: يُلغى هو أيضاً، ولا يُقال لصاحبها «لن يُخصم منك شيء» قبل أن يتأكّد إلغاؤه، وما
-- خُصم به بعدها يُقال له بالسطر نفسه ويُردّ.
-- وما تقرؤه شاشاتُ صاحبها: هل لهذه الكفالة ثانٍ لم يتأكّد إلغاؤه.
CREATE FUNCTION pg_temp.told_second(_s UUID) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
DECLARE _r JSONB;
BEGIN
  PERFORM pg_temp.as_who('b4a00000-0000-4000-8000-000000000001');
  _r := public.my_giving_state();
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN COALESCE(_r->'second' ? _s::text, false);
END $$;
CREATE FUNCTION pg_temp.due(_s UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(provider_subscription_id || ' ' || mode, ',' ORDER BY provider_subscription_id), '')
    FROM public.provider_cancellations_due(200) WHERE sponsorship_id = _s;
$$;
-- قفل الملفّ المكفول يُثبَت في مجموعته؛ هنا يُكتب الخروج مباشرةً.
ALTER TABLE public.orphans DISABLE TRIGGER guard_locked_orphan;
DO $$
DECLARE _s UUID; _x TEXT; _r JSONB; _n INT := 39; _end TEXT; _first TEXT; _said TEXT;
BEGIN
  FOREACH _end IN ARRAY ARRAY['here', 'provider_page', 'failed_card', 'dispute_first', 'dispute_second', 'child_exit'] LOOP
    _n := _n + 1; _x := _n::text;
    _s := pg_temp.live(_n, interval '40 days');
    PERFORM pg_temp.pay(_s, 'tran_e' || _x || '_1', interval '9 days');
    PERFORM pg_temp.pay(_s, 'tran_e' || _x || '_2', interval '8 days', 'sub_e' || _x);
    IF pg_temp.due(_s) <> '' THEN RAISE EXCEPTION 'FAIL — اشتراكٌ ثانٍ أُلغي وكفالته جارية (%): %', _end, pg_temp.due(_s); END IF;
    DELETE FROM public.notifications WHERE entity_id = _s;
    CASE _end
      WHEN 'here' THEN
        PERFORM pg_temp.as_who('b4a00000-0000-4000-8000-000000000001');
        PERFORM public.sponsor_cancel_sponsorship(_s, NULL, NULL);
        PERFORM set_config('request.jwt.claims', '', true);
        IF pg_temp.due(_s) <> 'sub_e' || _x || ' immediate,sub_l' || _x || ' scheduled' THEN RAISE EXCEPTION 'FAIL — طلبَ إنهاءها فلم يُلغَ الثاني: %', pg_temp.due(_s); END IF;
        UPDATE public.sponsorships SET cancel_effective_at = now() WHERE id = _s;
        PERFORM public.apply_due_sponsorship_transitions();
      WHEN 'provider_page' THEN PERFORM pg_temp.state(_s, 'cancelled', interval '0');
      WHEN 'failed_card' THEN
        PERFORM public.record_provider_failure(_s, 'creem', 'evt_f' || _x, NULL, NULL, 50, 'USD', 'declined', now() - interval '1 hour', 'sub_l' || _x, now() + interval '25 days');
        DELETE FROM public.notifications WHERE entity_id = _s;
        PERFORM pg_temp.state(_s, 'cancelled', interval '0');
      WHEN 'dispute_first' THEN PERFORM public.mark_provider_payment(_s, 'creem', 'tran_e' || _x || '_1', NULL, 'disputed', NULL, 'evt_d' || _x, NULL, NULL, now());
      WHEN 'dispute_second' THEN PERFORM public.mark_provider_payment(_s, 'creem', 'tran_e' || _x || '_2', NULL, 'disputed', NULL, 'evt_d' || _x, NULL, NULL, now());
      WHEN 'child_exit' THEN UPDATE public.orphans SET status = 'archived', exit_reason = 'graduated' WHERE code = 'LATE-' || _x;
    END CASE;
    _said := (SELECT COALESCE(string_agg(body, ' | '), '') FROM public.notifications WHERE entity_id = _s AND user_id = 'b4a00000-0000-4000-8000-000000000001');
    IF pg_temp.status(_s) NOT IN ('cancelled', 'completed') OR _said = '' OR _said LIKE '%يُخصم منك شيء%' OR _said ~ '،\s*\.|\.\s*\.|،\s*$|\s\s|\s\.' THEN
      RAISE EXCEPTION 'FAIL — وُعد بألّا يُخصم منه شيء واشتراكُه الثاني حيّ (%): % | %', _end, pg_temp.status(_s), _said;
    END IF;
    IF pg_temp.due(_s) NOT LIKE '%sub_e' || _x || ' immediate%' OR NOT pg_temp.told_second(_s) THEN RAISE EXCEPTION 'FAIL — انتهت ولم يُلغَ الثاني (%): %', _end, pg_temp.due(_s); END IF;

    -- المزوّد لم يؤكّد: يبقى في الدور، ولا يُكتب ذلك على اشتراك الكفالة.
    _first := (SELECT concat_ws(' ', provider_subscription_id, provider_cancel_state, provider_cancel_attempts) FROM public.sponsorships WHERE id = _s);
    PERFORM public.mark_provider_cancel_result(_s, false, 'Creem 503', 'sub_e' || _x);
    IF pg_temp.due(_s) NOT LIKE '%sub_e' || _x || ' immediate%' OR (SELECT attempts FROM public.provider_cancellations_due(200) WHERE provider_subscription_id = 'sub_e' || _x) <> 1
       OR (SELECT concat_ws(' ', provider_subscription_id, provider_cancel_state, provider_cancel_attempts) FROM public.sponsorships WHERE id = _s) <> _first THEN
      RAISE EXCEPTION 'FAIL — إلغاءٌ لم يتأكّد (%): %', _end, pg_temp.due(_s); END IF;

    -- وخُصم به قبل أن يتأكّد: يُقال له مرّةً، ويُردّ، ولا يحلّ محلّ اشتراك الكفالة. وإعادةُ الخبر لا تقول شيئاً ثانياً.
    DELETE FROM public.notifications WHERE entity_id = _s;
    _r := pg_temp.pay(_s, 'tran_e' || _x || '_3', interval '0', 'sub_e' || _x);
    PERFORM pg_temp.pay(_s, 'tran_e' || _x || '_3', interval '0', 'sub_e' || _x);
    IF _r->>'reason' IS DISTINCT FROM 'charge_after_end' OR _r->>'cancel_subscription' IS DISTINCT FROM 'sub_e' || _x
       OR pg_temp.titles(_s) <> 'خُصم من بطاقتك بالخطأ' OR pg_temp.bodies(_s) NOT LIKE 'خُصم 50 $ من بطاقتك%سنرده إليك%'
       OR (SELECT concat_ws(' ', provider_subscription_id, provider_cancel_state, provider_cancel_attempts) FROM public.sponsorships WHERE id = _s) <> _first THEN
      RAISE EXCEPTION 'FAIL — خصمُ الثاني بعد النهاية (%): % | % | %', _end, _r, pg_temp.titles(_s), (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s); END IF;

    -- وتأكّد إلغاؤه: يُغلق بندُه ويخرج من الدور. ونتيجةٌ مكرّرة لا تفعل شيئاً، والمال ما زال ينتظر ردّه.
    PERFORM public.mark_provider_cancel_result(_s, true, NULL, 'sub_e' || _x);
    PERFORM public.mark_provider_cancel_result(_s, false, 'Creem 503', 'sub_e' || _x);
    IF pg_temp.due(_s) LIKE '%sub_e%' OR pg_temp.told_second(_s) OR (SELECT string_agg(kind || ' ' || status, ',' ORDER BY kind) FROM public.money_issues WHERE sponsorship_id = _s AND kind IN ('second_subscription', 'charge_after_end')) <> 'charge_after_end open,second_subscription resolved' THEN
      RAISE EXCEPTION 'FAIL — تأكّد إلغاء الثاني (%): %', _end, pg_temp.due(_s); END IF;
  END LOOP;

  -- اشتراكٌ لم نعرفه إلا بخصمٍ بعد النهاية: ثانٍ كغيره، يُلغى في الدور نفسه ولا يمحو اشتراك الكفالة. ومن أُلغي ثانيه قبل أن تنتهي يُقال له الوعد كاملاً.
  _s := pg_temp.live(46, interval '9 days');
  PERFORM pg_temp.pay(_s, 'tran_e46_2', interval '8 days', 'sub_e46');
  PERFORM pg_temp.state(_s, 'cancelled', interval '7 days', 'sub_e46');
  DELETE FROM public.notifications WHERE entity_id = _s;
  PERFORM pg_temp.state(_s, 'cancelled', interval '0');
  IF pg_temp.bodies(_s) NOT LIKE '%ولن يُخصم منك شيء بعدها.%' OR pg_temp.due(_s) <> '' THEN RAISE EXCEPTION 'FAIL — ثانيه أُلغي ولم يُقل له: % | %', pg_temp.bodies(_s), pg_temp.due(_s); END IF;
  PERFORM pg_temp.pay(_s, 'tran_e46_x', interval '0', 'sub_x46');
  IF pg_temp.due(_s) <> 'sub_x46 immediate' OR (SELECT provider_subscription_id FROM public.sponsorships WHERE id = _s) <> 'sub_l46' THEN RAISE EXCEPTION 'FAIL — اشتراكٌ جديد بعد النهاية: %', pg_temp.due(_s); END IF;

  -- كفالةٌ أوقفنا خصمها وثانيها يُخصم به: لا تقول الشاشة إننا أوقفناه حتى يتوقّف الثاني.
  _s := pg_temp.live(49, interval '9 days');
  PERFORM pg_temp.pay(_s, 'tran_e49_2', interval '8 days', 'sub_e49');
  INSERT INTO public.transfer_charge_stops (sponsorship_id, provider, provider_subscription_id, state, stopped_at) VALUES (_s, 'creem', 'sub_l49', 'stopped', now());
  PERFORM pg_temp.as_who('b4a00000-0000-4000-8000-000000000001');
  _said := (SELECT x->>'charge' FROM jsonb_array_elements(public.my_giving_state()->'sponsorships') x WHERE x->>'id' = _s::text);
  PERFORM public.record_provider_subscription_state(_s, 'cancelled', 'sub_e49', now(), NULL);
  IF _said || (SELECT x->>'charge' FROM jsonb_array_elements(public.my_giving_state()->'sponsorships') x WHERE x->>'id' = _s::text) IS DISTINCT FROM 'onstopped' THEN
    RAISE EXCEPTION 'FAIL — قيل إن الخصم أُوقف وثانيه يُخصم به: %', _said; END IF;
  PERFORM set_config('request.jwt.claims', '', true);

  -- خصمٌ بعملةٍ أخرى أُعيد خبرُه: الاشتراك جارٍ ولا يُلغى بإعادة خبر.
  _s := pg_temp.live(47, interval '9 days');
  _r := public.record_provider_charge(_s, 'creem', 'evt_c47', 'tran_c47', NULL, 'sub_l47', 50, 'EUR', now(), now());
  IF _r->>'reason' <> 'currency_mismatch' OR _r->>'cancel_subscription' IS NOT NULL
     OR public.record_provider_charge(_s, 'creem', 'evt_c47', 'tran_c47', NULL, 'sub_l47', 50, 'EUR', now(), now())->>'cancel_subscription' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — إعادةُ خبر خصمٍ بعملةٍ أخرى تُلغي اشتراكاً جارياً'; END IF;
  RAISE NOTICE 'PASS — الثاني يُلغى مع نهاية كفالته، ولا وعد قبل أن يتأكّد';
END $$;

-- ١٧) خصمٌ سبق نهاية الكفالة ووصل خبرُه بعدها: خبرٌ وحده بكيانٍ وحده، فلا يُقرأ بالإنجليزية كأنه خصمٌ جديد.
DO $$
DECLARE _s UUID := pg_temp.live(48, interval '70 days');
BEGIN
  PERFORM pg_temp.state(_s, 'cancelled', interval '30 days');
  DELETE FROM public.notifications WHERE entity_id = _s;
  PERFORM pg_temp.pay(_s, 'tran_z48', interval '40 days');
  IF (SELECT entity FROM public.notifications WHERE entity_id = _s) IS DISTINCT FROM 'sponsorship_late_end'
     OR pg_temp.bodies(_s) NOT LIKE '%عن شهر ' || pg_temp.month_of('tran_z48') || ' قبل أن تنتهي كفالتك، ولن يُخصم منك شيء بعدها.%' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ سبق النهاية: % | %', (SELECT entity FROM public.notifications WHERE entity_id = _s), pg_temp.bodies(_s); END IF;
  RAISE NOTICE 'PASS — خصمٌ سبق النهاية يُقال بكيانه';
END $$;

-- ١٨) وعدُ «لن يُخصم منك شيء» له بابٌ واحد: كلُّ نصٍّ يقوله يمرّ من `no_more_charges`، فلا يقوله نصٌّ جديد والاشتراك الثاني حيّ.
DO $$
DECLARE _bad TEXT; _all INT;
BEGIN
  SELECT string_agg(f.proname, ', ' ORDER BY f.proname) FILTER (WHERE f.said <> f.asked), sum(f.said) INTO _bad, _all FROM (
    SELECT p.proname, (SELECT count(*) FROM regexp_matches(c.src, 'يُخصم منك شيء|نحصّل عنه شيئاً|nothing more will be charged', 'g')) AS said,
           (SELECT count(*) FROM regexp_matches(c.src, 'no_more_charges\([^'';]*''[^'';]*(?:يُخصم منك شيء|نحصّل عنه شيئاً|nothing more will be charged)', 'g')) AS asked
      FROM pg_proc p CROSS JOIN LATERAL (SELECT regexp_replace(p.prosrc, '--[^\n]*', '', 'g') AS src) c
     WHERE p.pronamespace = 'public'::regnamespace) f WHERE f.said > 0;
  IF _bad IS NOT NULL OR _all < 12 THEN RAISE EXCEPTION 'FAIL — نصٌّ يعد بألّا يُخصم شيءٌ ولا يسأل عن اشتراكٍ ثانٍ: % (%)', _bad, _all; END IF;
  RAISE NOTICE 'PASS — الوعد بألّا يُخصم شيء من بابٍ واحد';
END $$;
ROLLBACK;
