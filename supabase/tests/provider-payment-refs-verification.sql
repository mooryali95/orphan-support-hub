-- مرجعٌ واحد لكلّ دفعة (20261230100000) — إثبات
-- المزوّد يخبر عن الخصم الأوّل مرّتين، ويسمّي الردَّ والمنازعة بالمعاملة وبالطلب معاً.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('b2a00000-0000-4000-8000-000000000001', 'refs-1@example.test', now()),
  ('b2a00000-0000-4000-8000-000000000002', 'refs-2@example.test', now()),
  ('b2a00000-0000-4000-8000-000000000009', 'refs-admin@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('b2a00000-0000-4000-8000-000000000009', 'admin');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
SELECT ('b2c00000-0000-4000-8000-00000000000' || n)::uuid, 'REF-' || n, 'اسمٌ سرّيّ ' || n, 300, 'USD', 'approved', now(), 'SN', 'SN'
  FROM generate_series(1, 6) n;
-- المال الجديد لا يُؤخذ إلا حيث يمكن إرساله: للبلد جهةٌ وإعدادٌ معتمد.
SELECT pg_temp.tf_open('SN');

-- كفالةٌ تنتظر دفعتها الأولى، بسطرها المعلّق كما يكتبه بدء الدفع.
CREATE FUNCTION pg_temp.pending(_n INT) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _id UUID := ('b2d00000-0000-4000-8000-00000000000' || _n)::uuid;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES (_id, 'b2a00000-0000-4000-8000-000000000001', ('b2c00000-0000-4000-8000-00000000000' || _n)::uuid,
          50, 'USD', 'pending_payment', 'creem');
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref, provider_checkout_id)
  VALUES (_id, 'b2a00000-0000-4000-8000-000000000001', 50, 'USD', 'pending', 'creem', 'ch_ref_' || _n, 'ch_ref_' || _n);
  RETURN _id;
END $$;
-- كما يناديها الويبهوك: المرجع يُحلّ أوّلاً، ثم يُقيَّد.
CREATE FUNCTION pg_temp.charge(_s UUID, _event TEXT, _ref TEXT, _alias TEXT, _checkout TEXT, _sub TEXT, _at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.record_provider_charge(_s, 'creem', _event, public.provider_payment_ref('creem', _ref, _alias),
                                       _checkout, _sub, 50, 'USD', _at);
$$;

-- ١) الدالّة وحدها
DO $$
DECLARE _s UUID := pg_temp.pending(1); _t TIMESTAMPTZ := '2027-01-05 10:00+00'; _n INT; _r JSONB;
BEGIN
  IF public.provider_payment_ref('creem', 'tran_x', 'ord_x') <> 'tran_x'
     OR public.provider_payment_ref('creem', '', 'ord_x') <> 'ord_x'
     OR public.provider_payment_ref('creem', NULL, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — مرجعٌ جديد لا يُسمّى بالمعاملة';
  END IF;

  -- ٢) الخصم الأوّل بحدثيه: إتمام الدفع ثم التجديد
  PERFORM pg_temp.charge(_s, 'evt_1a', 'tran_1', 'ord_1', 'ch_ref_1', 'sub_1', _t);
  _r := pg_temp.charge(_s, 'evt_1b', 'tran_1', NULL, NULL, 'sub_1', _t + interval '4 seconds');
  SELECT count(*) INTO _n FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  IF _n <> 1 OR _r->>'outcome' <> 'replay' THEN RAISE EXCEPTION 'FAIL — خصمٌ واحد صار % صفوف: %', _n, _r; END IF;
  IF (SELECT count(*) FROM public.sponsorship_payments WHERE sponsorship_id = _s AND invoice_no IS NOT NULL) <> 1
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _s) <> 1 THEN
    RAISE EXCEPTION 'FAIL — فاتورتان أو إشعاران لخصمٍ واحد';
  END IF;
  RAISE NOTICE 'PASS — الخصم الأوّل بحدثيه: سطرٌ وفاتورةٌ وإشعارٌ واحد';
END $$;

-- ٣) الترتيب المعكوس: التجديد يصل قبل إتمام الدفع، ولا يذكر الجلسة
DO $$
DECLARE _s UUID := pg_temp.pending(2); _t TIMESTAMPTZ := '2027-01-05 10:00+00'; _p RECORD;
BEGIN
  PERFORM pg_temp.charge(_s, 'evt_2b', 'tran_2', NULL, NULL, 'sub_2', _t);
  PERFORM pg_temp.charge(_s, 'evt_2a', 'tran_2', 'ord_2', 'ch_ref_2', 'sub_2', _t);
  SELECT count(*) AS n, count(*) FILTER (WHERE status = 'paid') AS paid, max(provider_ref) AS ref,
         count(invoice_no) AS inv INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  IF _p.n <> 1 OR _p.paid <> 1 OR _p.inv <> 1 OR _p.ref <> 'ch_ref_2' THEN
    RAISE EXCEPTION 'FAIL — الترتيب المعكوس أبقى سطراً معلّقاً أو قيّد خصمين: %', to_jsonb(_p);
  END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _s) <> 1 THEN
    RAISE EXCEPTION 'FAIL — إشعاران لخصمٍ واحد بالترتيب المعكوس';
  END IF;
  RAISE NOTICE 'PASS — الترتيب المعكوس: السطر المعلّق نفسه يصير المدفوع';
END $$;

-- ٤) صفٌّ قديم قُيّد بالطلب: الردّ يسمّي المعاملة والطلب فيجده
DO $$
DECLARE _s UUID := pg_temp.pending(3); _r JSONB; _ref TEXT;
BEGIN
  UPDATE public.sponsorship_payments SET status = 'paid', provider_payment_id = 'ord_3', paid_at = '2026-11-03 10:00+00'
   WHERE sponsorship_id = _s;
  UPDATE public.sponsorships SET status = 'active', provider_subscription_id = 'sub_3', started_at = '2026-11-03 10:00+00' WHERE id = _s;
  _ref := public.provider_payment_ref('creem', 'tran_3', 'ord_3');
  IF _ref <> 'ord_3' THEN RAISE EXCEPTION 'FAIL — الصفّ القديم لم يُعرف بطلبه: %', _ref; END IF;
  -- مزوّدٌ آخر يحمل الاسم نفسه ليس هو.
  IF public.provider_payment_ref('fake', 'tran_3', 'ord_3') <> 'tran_3' THEN RAISE EXCEPTION 'FAIL — خلطٌ بين مزوّدين'; END IF;
  _r := public.mark_provider_payment(_s, 'creem', _ref, NULL, 'refunded', 10, 'evt_3r');
  IF _r->>'outcome' <> 'partial'
     OR (SELECT refunded_amount FROM public.sponsorship_payments WHERE sponsorship_id = _s) <> 10
     OR EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s) THEN
    RAISE EXCEPTION 'FAIL — ردّ صفٍّ قديم: %', _r;
  END IF;
  RAISE NOTICE 'PASS — صفٌّ قديم بمرجع الطلب يجده ردٌّ يسمّي المعاملة';
END $$;

-- ٥) ردُّ شهرٍ لا نعرفه لا يقع على الشهر الأوّل، ولو ذكر الجلسة نفسها
DO $$
DECLARE _s UUID := pg_temp.pending(4); _r JSONB; _t TIMESTAMPTZ := '2027-01-05 10:00+00';
BEGIN
  PERFORM pg_temp.charge(_s, 'evt_4a', 'tran_4', 'ord_4', 'ch_ref_4', 'sub_4', _t);
  _r := public.mark_provider_payment(_s, 'creem', 'tran_4_unknown', 'ch_ref_4', 'refunded', 50, 'evt_4r');
  IF _r->>'outcome' <> 'unmatched'
     OR (SELECT status FROM public.sponsorship_payments WHERE sponsorship_id = _s) <> 'paid'
     OR NOT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_unmatched' AND status = 'open') THEN
    RAISE EXCEPTION 'FAIL — ردُّ شهرٍ مجهول وقع على الشهر الأوّل: %', _r;
  END IF;
  RAISE NOTICE 'PASS — ردٌّ لا دفعة له يُرفع للإدارة ولا يمسّ الشهر الأوّل';
END $$;

-- ٦) من دفع بلا حساب: الحدثان خصمٌ واحد، لا يُوقف اشتراكه ولا يُرفع للمراجعة
DO $$
DECLARE
  _g UUID; _r JSONB; _row public.guest_supports; _h TEXT := repeat('6', 64); _t TIMESTAMPTZ := now() - interval '2 hours';
BEGIN
  _g := public.create_guest_child_support('b2c00000-0000-4000-8000-000000000005', 50, 'USD', _h, 'ip', 'SN', 'explicit');
  _r := public.record_guest_payment(_g, 'creem', 'ch_g', public.provider_payment_ref('creem', 'tran_g', 'ord_g'),
                                    'cus_g', 'sub_g', 'refs-2@example.test', 50, 'USD', _t);
  IF _r->>'outcome' <> 'recorded' THEN RAISE EXCEPTION 'FAIL — دفع الضيف: %', _r; END IF;
  _r := public.record_guest_payment(_g, 'creem', NULL, public.provider_payment_ref('creem', 'tran_g', NULL),
                                    'cus_g', 'sub_g', 'refs-2@example.test', 50, 'USD', _t);
  SELECT * INTO _row FROM public.guest_supports WHERE id = _g;
  IF _r->>'outcome' <> 'replay' OR _row.status <> 'paid' OR _row.sub_stop_state IS NOT NULL OR _row.charges_count > 1 THEN
    RAISE EXCEPTION 'FAIL — خصمُ ضيفٍ واحد عُدّ خصمين: % (% / % / %)', _r, _row.status, _row.sub_stop_state, _row.charges_count;
  END IF;
  IF public.provider_payment_ref('creem', 'tran_other', 'tran_g') <> 'tran_g' THEN
    RAISE EXCEPTION 'FAIL — مرجع دعم الضيف لا يُعرف';
  END IF;
  RAISE NOTICE 'PASS — حدثا الضيف: خصمٌ واحد واشتراكٌ باقٍ';

  -- ٧) صاحب حدثٍ بلا مرجعنا
  IF public.provider_event_target('creem', 'sub_g', NULL) <> jsonb_build_object('sponsorship_id', NULL, 'guest_support_id', _g)
     OR public.provider_event_target('creem', 'sub_1', NULL)->>'sponsorship_id' <> 'b2d00000-0000-4000-8000-000000000001'
     OR public.provider_event_target('creem', NULL, 'tran_1')->>'sponsorship_id' <> 'b2d00000-0000-4000-8000-000000000001'
     OR public.provider_event_target('creem', NULL, 'tran_zz', 'ord_3')->>'sponsorship_id' <> 'b2d00000-0000-4000-8000-000000000003'
     OR public.provider_event_target('fake', 'sub_1', 'tran_1') IS NOT NULL
     OR public.provider_event_target('creem', NULL, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — صاحب الحدث بلا مرجع';
  END IF;
  RAISE NOTICE 'PASS — حدثٌ بلا مرجعنا يُعرف بدفعته أو باشتراكه';
END $$;

-- ٨) الخصم الذي قُيّد مرّتين قبل هذا الإصدار: للمشرف بعاملٍ ثانٍ وحده
DO $$
DECLARE _s UUID := pg_temp.pending(6); _r JSONB; _ok BOOLEAN;
BEGIN
  UPDATE public.sponsorship_payments SET status = 'paid', provider_payment_id = 'ord_6', paid_at = '2026-11-03 10:00+00' WHERE sponsorship_id = _s;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
  VALUES (_s, 'b2a00000-0000-4000-8000-000000000001', 50, 'USD', 'paid', 'creem', 'tran_6', '2026-11-03 10:00:05+00'),
         -- شهرٌ لاحق بالمبلغ نفسه ليس تكراراً.
         (_s, 'b2a00000-0000-4000-8000-000000000001', 50, 'USD', 'paid', 'creem', 'tran_6b', '2026-12-03 10:00+00');
  FOREACH _r IN ARRAY ARRAY[
    '{"sub":"b2a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}'::jsonb,
    '{"sub":"b2a00000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal1"}'::jsonb] LOOP
    _ok := false;
    PERFORM set_config('request.jwt.claims', _r::text, true);
    BEGIN
      SET LOCAL ROLE authenticated;
      PERFORM public.admin_doubled_first_charges();
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قرأ القائمةَ من ليس له: %', _r; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '{"sub":"b2a00000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal2"}', true);
  SET LOCAL ROLE authenticated;
  _r := public.admin_doubled_first_charges();
  RESET ROLE;
  IF jsonb_array_length(_r) <> 1 OR _r->0->>'order_ref' <> 'ord_6' OR _r->0->>'transaction_ref' <> 'tran_6' THEN
    RAISE EXCEPTION 'FAIL — قائمة الخصم المكرّر: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الخصم المكرّر قبل الإصدار يُعرض للمشرف وحده، ولا يُصحَّح من تلقاء نفسه';
END $$;
ROLLBACK;
