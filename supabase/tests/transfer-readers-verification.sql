-- قرّاء التحويل (20261230201000) — إثبات: كلٌّ يقرأ صفّ كفالته ودفعته، ولا أحد يكتب الصرف من
-- العميل، وأوّل شهر الضيف محسوبٌ في سجلّه، وإيصالات الأشهر العادية لم تتغيّر بصمتها.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('d1a00000-0000-4000-8000-000000000001', 'tr-admin@example.test', '{}'::jsonb),
  ('d1a00000-0000-4000-8000-000000000002', 'tr-org@example.test', '{"role":"care_org"}'::jsonb),
  ('d1a00000-0000-4000-8000-000000000003', 'tr-one@example.test', '{}'::jsonb),
  ('d1a00000-0000-4000-8000-000000000004', 'tr-two@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('d1a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
VALUES ('d1b00000-0000-4000-8000-00000000000a', 'd1a00000-0000-4000-8000-000000000002', 'جهة القرّاء', 'approved', 'LK');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, country, country_code, monthly_need, currency, status, approved_at)
VALUES ('d1c00000-0000-4000-8000-000000000001', 'TR-1', 'طفل القرّاء', 'd1b00000-0000-4000-8000-00000000000a',
        'd1a00000-0000-4000-8000-000000000002', 'سريلانكا', 'LK', 300, 'EUR', 'approved', now());

-- ١) الأبواب القديمة أُزيلت، ولا دور عميلٍ يمسّ الجداول الجديدة ولا الصرف.
DO $$
DECLARE _t TEXT; _r TEXT; _p TEXT;
BEGIN
  FOREACH _t IN ARRAY ARRAY['org_pending_deliveries', 'admin_pending_deliveries', 'confirm_disbursement_delivery'] LOOP
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = _t AND pronamespace = 'public'::regnamespace) THEN
      RAISE EXCEPTION 'FAIL — بابٌ قديم باقٍ: %', _t; END IF;
  END LOOP;
  FOREACH _t IN ARRAY ARRAY['disbursements', 'transfer_settings', 'payment_settlements', 'transfer_batches',
      'transfer_batch_lines', 'transfer_returns', 'transfer_exclusions', 'transfer_slips', 'transfer_audit'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || _t)::regclass) THEN
      RAISE EXCEPTION 'FAIL — % بلا RLS', _t; END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = _t) THEN
      RAISE EXCEPTION 'FAIL — % عليه سياسة عميل', _t; END IF;
    FOREACH _r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH _p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        IF has_table_privilege(_r, 'public.' || _t, _p) THEN
          RAISE EXCEPTION 'FAIL — % يملك % على %', _r, _p, _t; END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  FOREACH _t IN ARRAY ARRAY['transfer_country_open(text)', 'pilot_country_ready(text)', 'transfer_sources(text,uuid,uuid)',
      'transfer_unbatched(text)', 'payment_transfer(uuid,uuid)', 'sponsorship_month_transfer(uuid,date)',
      'claimed_first_month(uuid)', 'transfer_today()', 'sponsorship_balance()'] LOOP
    IF has_function_privilege('authenticated', 'public.' || _t, 'EXECUTE')
       OR has_function_privilege('anon', 'public.' || _t, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL — دالّةٌ داخلية ينادِيها العميل: %', _t; END IF;
  END LOOP;
  IF public.transfer_country_open('LK') OR public.transfer_country_open(NULL) THEN
    RAISE EXCEPTION 'FAIL — دولةٌ فُتحت ولا إغلاق شهرٍ بعد'; END IF;
  RAISE NOTICE 'PASS — الأبواب القديمة أُزيلت والجداول مغلقةٌ على كلّ عميل';
END $$;

-- ٢) كافلان لطفلٍ واحد في شهرٍ واحد: الأوّل وصلت دفعته، والثاني ضيفٌ ربط أوّل شهره ولم يُرسل بعد.
SELECT pg_temp.tf_sent(pg_temp.tf_paid('d1c00000-0000-4000-8000-000000000001', 40, 'EUR',
         (date_trunc('month', current_date) - interval '1 month' + interval '4 days')::date, 'd1a00000-0000-4000-8000-000000000003'),
         'delivered', (date_trunc('month', current_date) - interval '1 month' + interval '9 days')::date,
         'd1d00000-0000-4000-8000-000000000001');
SELECT pg_temp.tf_claimed_guest('d1c00000-0000-4000-8000-000000000001', 25, 'EUR',
         (date_trunc('month', current_date) - interval '1 month' + interval '6 days')::date, 'd1a00000-0000-4000-8000-000000000004');

CREATE FUNCTION pg_temp.ledger_of(_who UUID) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _s UUID := (SELECT id FROM public.sponsorships WHERE sponsor_id = _who); _j JSONB;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', _who), true);
  _j := public.sponsorship_ledger(_s);
  RESET ROLE;
  RETURN _j;
END $$;

-- نداءٌ بصفة صاحبه وجلسته.
CREATE FUNCTION pg_temp.call_as(_who UUID, _call TEXT) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _who), true);
  EXECUTE 'SELECT to_jsonb(public.' || _call || ')' INTO _j;
  RESET ROLE;
  RETURN _j;
END $$;
CREATE FUNCTION pg_temp.ledger_for(_who UUID, _s UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.call_as(_who, format('sponsorship_ledger(%L)', _s)) $$;
-- سطر اليورو كما يقرؤه المدير في النظرة العامّة.
CREATE FUNCTION pg_temp.eur() RETURNS jsonb LANGUAGE sql AS $$
  SELECT x FROM jsonb_array_elements(pg_temp.call_as('d1a00000-0000-4000-8000-000000000001', 'admin_overview()')->'money_by_currency') x WHERE x->>'currency' = 'EUR' $$;

DO $$
DECLARE _one CONSTANT UUID := 'd1a00000-0000-4000-8000-000000000003'; _two CONSTANT UUID := 'd1a00000-0000-4000-8000-000000000004';
        _month TEXT := to_char(current_date - interval '1 month', 'YYYY-MM'); _j JSONB; _m JSONB; _g public.guest_supports;
        _s1 UUID; _s2 UUID; _want TEXT; _p public.sponsorship_payments; _n INTEGER; _ok BOOLEAN; _money JSONB;
BEGIN
  SELECT id INTO _s1 FROM public.sponsorships WHERE sponsor_id = _one;
  SELECT id INTO _s2 FROM public.sponsorships WHERE sponsor_id = _two;
  SELECT * INTO _g FROM public.guest_supports WHERE sponsorship_id = _s2;

  -- أوّل شهر الضيف: مدفوعٌ في شهره، بإيصاله G، وفي المجموع.
  _j := pg_temp.ledger_of(_two);
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
  IF (_m->>'paid')::numeric <> 25 OR _m->>'payment_status' <> 'paid' OR jsonb_array_length(_m->'payments') <> 1
     OR _m->'payments'->0->>'invoice_no' <> _g.receipt_no OR _m->'payments'->0->>'transfer' <> 'none'
     OR (_j->'totals'->>'paid')::numeric <> 25 OR (_j->'totals'->>'months_paid')::int <> 1 OR _m->>'receipt' IS NULL
     OR (_j->>'country_open')::boolean THEN
    RAISE EXCEPTION 'FAIL — أوّل شهر الضيف ليس في سجلّ كفالته: % / %', _m, _j->'totals'; END IF;

  -- حتى لو فُتحت الدولة: كافلٌ لا يرى وصول دفعة الآخر للطفل نفسه.
  CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean
    LANGUAGE sql STABLE SET search_path = public AS 'SELECT true';
  _j := pg_temp.ledger_of(_two);
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
  IF _m->'delivery_status' <> 'null'::jsonb OR _m->'payments'->0->>'transfer' <> 'none' THEN
    RAISE EXCEPTION 'FAIL — كافلٌ قرأ وصول دفعة كافلٍ آخر: %', _m; END IF;
  _j := pg_temp.ledger_of(_one);
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
  IF _m->>'delivery_status' <> 'delivered' OR _m->'payments'->0->>'transfer' <> 'delivered'
     OR _m->'payments'->0->>'sent_on' IS NULL OR _m->'payments'->0->>'delivered_on' IS NULL THEN
    RAISE EXCEPTION 'FAIL — صاحب الدفعة لا يقرأ وصولها بعد الفتح: %', _m; END IF;

  -- إيصال الشهر العادي بصمته كما كانت: الحقائق نفسها بالترتيب نفسه.
  SELECT * INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s1;
  _want := concat_ws(':', _p.invoice_no, 'manual', '', '40.00', 'paid');
  IF public.month_payment_refs(_s1, _month) <> _want THEN
    RAISE EXCEPTION 'FAIL — مراجع الشهر العادي تغيّرت: % بدل %', public.month_payment_refs(_s1, _month), _want; END IF;
  IF _m->>'receipt' <> public.ledger_receipt_v2(_s1, _month, 40, 'paid', 'delivered',
       (_m->>'delivered_at')::timestamptz, _want) THEN
    RAISE EXCEPTION 'FAIL — بصمة الشهر لا تُشتقّ من حقائقه الستّ'; END IF;

  -- البحث بمرجع الدفعة يقرأ صفّها هي.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', _one), true);
  _j := public.lookup_payment(_p.invoice_no);
  RESET ROLE;
  IF NOT (_j->>'found')::boolean OR _j->>'delivery_status' IS DISTINCT FROM 'delivered' THEN
    RAISE EXCEPTION 'FAIL — البحث بالمرجع لا يقرأ وصول الدفعة: %', _j; END IF;
  CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean
    LANGUAGE sql STABLE SET search_path = public AS 'SELECT false';
  SET LOCAL ROLE authenticated;
  _j := public.lookup_payment(_p.invoice_no);
  RESET ROLE;
  IF _j->'delivery_status' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL — البحث بالمرجع أفصح قبل الفتح: %', _j; END IF;
  RAISE NOTICE 'PASS — الدفعة بصفّها، وأوّل شهر الضيف محسوب، ولا كلمة قبل الفتح، والبصمة ثابتة';

  -- ردّ أوّل شهر الضيف يخرجه من المدفوع ويُذكر.
  UPDATE public.guest_supports SET status = 'refunded', refunded_amount = paid_amount WHERE id = _g.id;
  _j := pg_temp.ledger_of(_two);
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
  IF (_m->>'paid')::numeric <> 0 OR _m->>'payment_status' <> 'refunded' OR (_j->'totals'->>'paid')::numeric <> 0 THEN
    RAISE EXCEPTION 'FAIL — المردود ما زال مدفوعاً: %', _m; END IF;
  UPDATE public.guest_supports SET status = 'claimed', refunded_amount = 0 WHERE id = _g.id;

  -- ٣) حدثٌ يخصّ كفالةً: يقرؤه صاحبها وحده، والعامّ يقرؤه الاثنان. والجهة والإدارة تقرآن الكلّ.
  INSERT INTO public.timeline_events (orphan_id, event_type, detail) VALUES
    ('d1c00000-0000-4000-8000-000000000001', 'disbursement_delivered', 'عامّ للطفل');
  INSERT INTO public.timeline_events (orphan_id, event_type, detail, sponsorship_id) VALUES
    ('d1c00000-0000-4000-8000-000000000001', 'disbursement_delivered', 'خبر الأوّل', _s1);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', _two), true);
  SELECT count(*) INTO _n FROM public.timeline_events WHERE detail = 'خبر الأوّل';
  _ok := public.my_journey_feed(40)::text LIKE '%خبر الأوّل%';
  RESET ROLE;
  IF _n <> 0 OR _ok THEN RAISE EXCEPTION 'FAIL — كافلٌ قرأ خبر كفالة غيره (خطّ: %، موجز: %)', _n, _ok; END IF;
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO _n FROM public.timeline_events WHERE detail = 'عامّ للطفل';
  _ok := public.my_journey_feed(40)::text LIKE '%عامّ للطفل%';
  RESET ROLE;
  IF _n <> 1 OR NOT _ok THEN RAISE EXCEPTION 'FAIL — خبر الطفل العامّ غاب عن كافله'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', _one), true);
  SELECT count(*) INTO _n FROM public.timeline_events WHERE detail = 'خبر الأوّل';
  _ok := public.my_journey_feed(40)::text LIKE '%خبر الأوّل%';
  RESET ROLE;
  IF _n <> 1 OR NOT _ok THEN RAISE EXCEPTION 'FAIL — صاحب الكفالة لا يقرأ خبرها'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d1a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  SELECT count(*) INTO _n FROM public.timeline_events WHERE detail IN ('خبر الأوّل', 'عامّ للطفل');
  RESET ROLE;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — الجهة لا ترى خطّ طفلها (%)', _n; END IF;
  RAISE NOTICE 'PASS — خبر الكفالة لصاحبها وحده في الخطّ والموجز';

  -- ٤) لوحة الإدارة: ما عاد لا يُعدّ مصروفاً، وأوّل شهر الضيف في طرفي الحساب: دُفع ولم يُرسل بعد.
  _money := pg_temp.eur();
  IF (_money->>'received')::numeric IS DISTINCT FROM 65 OR (_money->>'disbursed')::numeric IS DISTINCT FROM 40
     OR (_money->>'undisbursed')::numeric IS DISTINCT FROM 25 THEN
    RAISE EXCEPTION 'FAIL — المصروف أو ما لم يُصرف قبل الإعادة: %', _money; END IF;
  PERFORM pg_temp.tf_sent(pg_temp.tf_paid('d1c00000-0000-4000-8000-000000000001', 30, 'EUR', current_date), 'returned');
  _money := pg_temp.eur();
  IF (_money->>'disbursed')::numeric IS DISTINCT FROM 40 OR (_money->>'came_back')::numeric IS DISTINCT FROM 30
     OR (_money->>'undisbursed')::numeric IS DISTINCT FROM 55 THEN
    RAISE EXCEPTION 'FAIL — ما عاد من الجهة ما زال مصروفاً: %', _money; END IF;
  RAISE NOTICE 'PASS — المصروف ما أُرسل ولم يعد، وأوّل شهر الضيف في الطرفين';
END $$;

-- ٥) الردّ الجزئيّ: يُقرأ بجوار ما دُفع في الشهر والفاتورة والبحث، والمجموع صافيه. والإيصال الصادر لا يتغيّر رقمه ولا بصمته.
DO $$
DECLARE _one CONSTANT UUID := 'd1a00000-0000-4000-8000-000000000003'; _two CONSTANT UUID := 'd1a00000-0000-4000-8000-000000000004';
        _month TEXT := to_char(current_date - interval '1 month', 'YYYY-MM'); _who UUID; _j JSONB; _m JSONB; _l JSONB; _old JSONB; _gross NUMERIC; _was NUMERIC;
        _s UUID; _p public.sponsorship_payments;
BEGIN
  SELECT p.* INTO _p FROM public.sponsorship_payments p WHERE p.sponsor_id = _one ORDER BY p.paid_at LIMIT 1;
  FOREACH _who IN ARRAY ARRAY[_one, _two] LOOP
    _gross := CASE _who WHEN _one THEN 40 ELSE 25 END;
    _s := CASE _who WHEN _one THEN _p.sponsorship_id ELSE (SELECT id FROM public.sponsorships WHERE sponsor_id = _two) END;
    _j := pg_temp.ledger_for(_who, _s); _was := (_j->'totals'->>'paid')::numeric;
    SELECT x INTO _old FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
    IF (_old->>'refunded_amount')::numeric IS DISTINCT FROM 0 OR (_old->>'net')::numeric IS DISTINCT FROM _gross
       OR (_j->'totals'->>'refunded_amount')::numeric IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'FAIL — شهرٌ لم يُردّ منه شيء: % / %', _old, _j->'totals'; END IF;
    UPDATE public.sponsorship_payments SET refunded_amount = 10 WHERE id = _p.id AND _who = _one;
    UPDATE public.guest_supports SET refunded_amount = 10 WHERE sponsorship_id = _s AND _who = _two;
    _j := pg_temp.ledger_for(_who, _s);
    SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
    IF (_m->>'paid')::numeric IS DISTINCT FROM _gross OR (_m->>'refunded_amount')::numeric IS DISTINCT FROM 10
       OR (_m->>'net')::numeric IS DISTINCT FROM _gross - 10 OR _m->>'payment_status' IS DISTINCT FROM 'paid'
       OR (_m->'payments'->0->>'amount')::numeric IS DISTINCT FROM _gross OR (_m->'payments'->0->>'refunded_amount')::numeric IS DISTINCT FROM 10
       OR (_j->'totals'->>'paid')::numeric IS DISTINCT FROM _was - 10 OR (_j->'totals'->>'refunded_amount')::numeric IS DISTINCT FROM 10 THEN
      RAISE EXCEPTION 'FAIL — الردّ الجزئيّ غائبٌ عن السجلّ: % / %', _m, _j->'totals'; END IF;
    -- ما صدر يبقى: رقم الفاتورة، وبصمة الشهر، والتحقّق من إيصالٍ حفظه قبل الردّ.
    IF _m->'payments'->0->>'invoice_no' IS DISTINCT FROM _old->'payments'->0->>'invoice_no' OR _old->>'receipt' IS NULL
       OR _m->>'receipt' IS DISTINCT FROM _old->>'receipt'
       OR NOT pg_temp.call_as(_who, format('verify_ledger_receipt(%L, %L, %L)', _s, _month, _old->>'receipt')) @> '{"match": true}' THEN
      RAISE EXCEPTION 'FAIL — ردٌّ جزئيّ أسقط إيصالاً صدر: % بعد %', _m->>'receipt', _old->>'receipt'; END IF;
  END LOOP;
  -- البحث بالمرجع يقول ما رُدّ، والردّ الكلّيّ كلّه.
  _l := pg_temp.call_as(_one, format('lookup_payment(%L)', _p.invoice_no));
  IF (_l->>'amount')::numeric IS DISTINCT FROM 40 OR (_l->>'refunded_amount')::numeric IS DISTINCT FROM 10 OR _l->>'status' IS DISTINCT FROM 'paid' THEN
    RAISE EXCEPTION 'FAIL — البحث لا يقول ما رُدّ: %', _l; END IF;
  UPDATE public.sponsorship_payments SET status = 'refunded', refunded_amount = 0 WHERE id = _p.id;
  _l := pg_temp.call_as(_one, format('lookup_payment(%L)', _p.invoice_no)); _j := pg_temp.ledger_for(_one, _p.sponsorship_id);
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _month;
  IF (_l->>'refunded_amount')::numeric IS DISTINCT FROM 40 OR (_m->'payments'->0->>'refunded_amount')::numeric IS DISTINCT FROM 40
     OR (_m->>'paid')::numeric IS DISTINCT FROM 0 OR (_m->>'refunded_amount')::numeric IS DISTINCT FROM 40
     OR (_j->'totals'->>'paid')::numeric IS DISTINCT FROM 0 OR (_j->'totals'->>'refunded_amount')::numeric IS DISTINCT FROM 40 THEN
    RAISE EXCEPTION 'FAIL — الردّ الكلّيّ: % / % / %', _l, _m, _j->'totals'; END IF;
  RAISE NOTICE 'PASS — ما رُدّ بجوار ما دُفع في السجلّ والبحث، والإيصال الصادر ثابت';
END $$;
ROLLBACK;
