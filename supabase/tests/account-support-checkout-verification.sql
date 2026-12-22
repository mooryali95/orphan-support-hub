-- =====================================================================
-- دفع الدعم من حسابٍ مسجَّل (20261229100000) — إثبات:
--   يُربط بمن بدأه لحظة الدفع ولو دفع ببريدٍ آخر، بإيصالٍ واحد بلا دعوة مطالبة؛ لا يراه غيره؛
--   مسار الضيف وحدّه كما هما؛ مبلغٌ مخالف إلى المراجعة بلا ربط؛ الإعادة مرّةً واحدة؛ الردّ
--   والمنازعة بعد الربط، وخبر الردّ لصاحب الحساب؛ حسابٌ حُذف أو ربطٌ تعذّر يبقى مدفوعاً
--   صالحاً للمطالبة؛ لا عميل يكتب `started_by` ولا يستدعي الدوالّ الداخلية؛ والمال الواحد
--   مصدرٌ واحد، والمكتب يسلّم ما بقي منه.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('ac100000-0000-4000-8000-000000000001', 'ac-donor@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000002', 'ac-other@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000003', 'ac-gone@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000004', 'ac-soft@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000005', 'ac-office@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000006', 'ac-guest@example.test', '{}'::jsonb, now()),
  ('ac100000-0000-4000-8000-000000000007', 'ac-admin@example.test', '{}'::jsonb, now());
INSERT INTO public.user_roles (user_id, role) VALUES ('ac100000-0000-4000-8000-000000000007', 'admin');
INSERT INTO public.offices (id, name, country_code, active) VALUES
  ('ac500000-0000-4000-8000-000000000001', 'مكتب الاختبار', 'LK', true);
INSERT INTO public.office_members (office_id, user_id, role)
VALUES ('ac500000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000005', 'manager');

CREATE FUNCTION pg_temp.as_user(_n INT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"ac100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"aal2"}', _n), true);
$$;
-- دفعةٌ مؤكَّدة على دعمٍ جديد: `_n` رقم الحساب الذي بدأه (NULL: ضيف).
CREATE FUNCTION pg_temp.pay(_key TEXT, _n INT, _amount NUMERIC, _paid NUMERIC, _email TEXT)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE _g UUID; _cur TEXT := public.unified_currency();
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', _amount, _cur, 'LK',
          encode(sha256(convert_to(_key, 'UTF8')), 'hex'), NULL, NULL, NULL,
          CASE WHEN _n IS NOT NULL THEN format('ac100000-0000-4000-8000-00000000000%s', _n)::uuid END);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_' || _key);
  IF _paid IS NOT NULL THEN
    PERFORM public.record_guest_payment(_g, 'creem', 'ch_' || _key, 'ord_' || _key, 'cus_' || _key, NULL,
                                        _email, _paid, _cur, now());
  END IF;
  RETURN _g;
END $$;
CREATE FUNCTION pg_temp.tok(_key TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT encode(sha256(convert_to(_key, 'UTF8')), 'hex') $$;

DO $$
DECLARE
  _cur TEXT := public.unified_currency();
  _donor UUID := 'ac100000-0000-4000-8000-000000000001';
  _g UUID; _p UUID; _row public.guest_supports; _pl public.support_pledges; _r JSONB; _j JSONB; _n INTEGER;
BEGIN
  -- الربط لحظة الدفع، ببريد دافعٍ مختلف عن بريد الحساب
  _g := public.create_guest_support('in_kind', 'country', 'LK', 50, _cur, 'LK', pg_temp.tok('a'), NULL,
                                    'LK', 'account', _donor);
  UPDATE public.guest_supports
     SET fund_level = 'office', fund_office_id = 'ac500000-0000-4000-8000-000000000001',
         display_currency = 'LKR', display_amount = 15000, display_rate = 300, display_as_of = current_date
   WHERE id = _g;
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_a');
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'pending_payment'
     OR EXISTS (SELECT 1 FROM public.support_pledges WHERE supporter_id = _donor) THEN
    RAISE EXCEPTION 'FAIL — رُبط قبل الدفع';
  END IF;
  _r := public.record_guest_payment(_g, 'creem', 'ch_a', 'ord_a', 'cus_a', NULL, 'Wife@Example.test', 50, _cur, now());
  IF _r->>'outcome' <> 'recorded' THEN RAISE EXCEPTION 'FAIL — نتيجة الدفع: %', _r; END IF;
  SELECT * INTO _row FROM public.guest_supports WHERE id = _g;
  SELECT * INTO _pl FROM public.support_pledges WHERE id = _row.pledge_id;
  IF _row.status <> 'claimed' OR _row.claimed_by IS DISTINCT FROM _donor OR _row.claim_channel <> 'account'
     OR _row.payer_email <> 'wife@example.test' OR _row.display_amount <> 15000 THEN
    RAISE EXCEPTION 'FAIL — لم يُربط بمن بدأه: %', to_jsonb(_row);
  END IF;
  IF _pl.supporter_id <> _donor OR _pl.status <> 'fulfilled' OR _pl.amount <> 50 OR _pl.currency <> _cur
     OR _pl.payer_country <> 'LK' OR _pl.fund_level <> 'office'
     OR _pl.fund_office_id <> 'ac500000-0000-4000-8000-000000000001' OR _pl.note LIKE '%بلا حساب%'
     OR to_jsonb(_pl)::text ILIKE '%wife@%' THEN
    RAISE EXCEPTION 'FAIL — التعهّد المربوط: %', to_jsonb(_pl);
  END IF;
  IF EXISTS (SELECT 1 FROM public.guest_claim_tokens WHERE guest_support_id = _g AND used_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL — رمزٌ مفتوح بعد الربط';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _donor AND role <> 'sponsor')
     OR EXISTS (SELECT 1 FROM public.country_staff WHERE user_id = _donor) THEN
    RAISE EXCEPTION 'FAIL — الربط منح دوراً';
  END IF;
  -- مركز التواصل: الدعم في جهة صاحب الحساب لا في جهة بريد الدافع
  IF (SELECT contact_id FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text)
     IS DISTINCT FROM public.cc_member_contact(_donor) THEN
    RAISE EXCEPTION 'FAIL — الدعم في جهةٍ غير صاحبه';
  END IF;
  RAISE NOTICE 'PASS — الدفع من حسابٍ يُربط به في معاملته، ببريد دافعٍ مختلف، وبمستواه وبلد دافعه';

  -- إيصالٌ واحد إلى الحساب، بلا دعوة مطالبة ولا رمز ولا بريد الدافع
  SELECT count(*) INTO _n FROM public.notifications WHERE entity = 'guest_support' AND entity_id = _g;
  IF _n <> 1 OR NOT EXISTS (
       SELECT 1 FROM public.notifications
        WHERE entity_id = _g AND user_id = _donor AND kind = 'payment_succeeded' AND purpose = 'transactional'
          AND recipient_email IS NULL AND link = '/dashboard' AND email_state = 'pending'
          AND body LIKE '%50.00%' AND body LIKE '%' || _row.receipt_no || '%'
          AND body !~ '[—–-] ' AND body NOT ILIKE '%@%' AND body NOT LIKE '%تربطه%') THEN
    RAISE EXCEPTION 'FAIL — رسائل الدفع المربوط: % %', _n,
      (SELECT jsonb_agg(to_jsonb(n)) FROM public.notifications n WHERE n.entity_id = _g);
  END IF;
  UPDATE public.notifications SET email_claimed_at = now() WHERE entity_id = _g;
  IF public.guest_receipt_mail_token((SELECT id FROM public.notifications WHERE entity_id = _g), repeat('9', 64)) THEN
    RAISE EXCEPTION 'FAIL — صُكّ رمز مطالبةٍ لدعمٍ مربوط';
  END IF;
  _j := public.public_guest_receipt(_g, pg_temp.tok('a'));
  IF _j->>'status' <> 'claimed' OR NOT (_j->>'by_account')::boolean OR (_j->>'claimable')::boolean
     OR _j->>'email_hint' IS NOT NULL OR _j->>'receipt_no' <> _row.receipt_no
     OR (_j->>'amount')::numeric <> 50 OR NOT (_j->>'receipt_emailed')::boolean THEN
    RAISE EXCEPTION 'FAIL — إيصال صفحة الشكر: %', _j;
  END IF;
  RAISE NOTICE 'PASS — إيصالٌ واحد في الحساب، وصفحة الشكر تعرفه بلا مطالبة ولا بريد الدافع';

  -- إعادة الحدث (بالمرجع نفسه أو غيره) لا تربط ثانيةً ولا تراسل
  IF public.record_guest_payment(_g, 'creem', 'ch_a', 'ord_a', 'cus_a', NULL, 'wife@example.test', 50, _cur, now())
       ->>'outcome' <> 'replay'
     OR (SELECT count(*) FROM public.support_pledges WHERE supporter_id = _donor) <> 1
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _g) <> 1 THEN
    RAISE EXCEPTION 'FAIL — إعادة الحدث ربطت أو راسلت ثانيةً';
  END IF;
  -- لا تذكير ضيفٍ لما رُبط
  UPDATE public.guest_supports SET paid_at = paid_at - interval '8 days' WHERE id = _g;
  PERFORM public.guest_enqueue_reminders();
  UPDATE public.guest_supports SET paid_at = _row.paid_at WHERE id = _g;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND user_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL — تذكير ضيفٍ لدعمٍ مربوط';
  END IF;
  RAISE NOTICE 'PASS — الإعادة بلا أثر، ولا تذكير لما رُبط';

  -- صاحبه يراه «مرّةً واحدة» بتاريخه، وغيره لا يرى شيئاً
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.my_pledges();
  PERFORM pg_temp.as_user(2);
  _r := public.my_pledges();
  SELECT count(*) INTO _n FROM public.support_pledges;
  RESET ROLE;
  IF jsonb_array_length(_j) <> 1 OR NOT (_j->0->>'once')::boolean
     OR (_j->0->>'paid_at')::timestamptz IS DISTINCT FROM _row.paid_at OR _j::text ILIKE '%wife@%' THEN
    RAISE EXCEPTION 'FAIL — تعهّدات صاحبه: %', _j;
  END IF;
  IF jsonb_array_length(_r) <> 0 OR _n <> 0 THEN RAISE EXCEPTION 'FAIL — حسابٌ آخر رأى الدعم'; END IF;
  RAISE NOTICE 'PASS — my_pledges يقول مرّةً واحدة وتاريخ الدفع، لصاحبه وحده';

  -- مصدرٌ ماليّ واحد: سجلّ الدفع لا التعهّد المرآة، ومرجعُ أيّهما يعود إليه
  _p := _row.pledge_id;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(7);
  _j := public.admin_fund_sources('LK');
  _r := public.fund_allocation_report('LK');
  RESET ROLE;
  IF (SELECT count(*) FROM jsonb_array_elements(_j->'items') x WHERE x->>'id' IN (_g::text, _p::text)) <> 1
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') x
                     WHERE x->>'id' = _g::text AND x->>'kind' = 'guest_support' AND x->>'level' = 'office')
     OR (SELECT sum((x->>'received')::numeric) FROM jsonb_array_elements(_r->'items') x
          WHERE x->>'office' = 'مكتب الاختبار') <> 50 THEN
    RAISE EXCEPTION 'FAIL — المال الواحد حُسب مرّتين: % %', _j, _r;
  END IF;
  IF (public.fund_source_scope('pledge', _p)->>'live')::boolean
     OR public.fund_import_resolve(left(_p::text, 8)) <> jsonb_build_object('kind', 'guest_support', 'id', _g)
     OR public.fund_import_resolve(_row.receipt_no) <> jsonb_build_object('kind', 'guest_support', 'id', _g) THEN
    RAISE EXCEPTION 'FAIL — التعهّد المرآة مصدرٌ ثانٍ';
  END IF;
  RAISE NOTICE 'PASS — المال الواحد مصدرٌ واحد في المصادر والتقرير والاستيراد';

  -- المكتب يراه في طابوره ويسلّمه بمستنده، ثم يخرج من الطابور
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(5);
  _j := public.office_open_pledges('ac500000-0000-4000-8000-000000000001');
  PERFORM public.record_pledge_delivery(_p, 'ac500000-0000-4000-8000-000000000001', 'preparing');
  PERFORM public.record_pledge_delivery(_p, 'ac500000-0000-4000-8000-000000000001', 'delivered',
                                        'ac500000-0000-4000-8000-000000000001/x.jpg');
  _r := public.office_open_pledges('ac500000-0000-4000-8000-000000000001');
  BEGIN
    PERFORM public.record_pledge_delivery(_p, 'ac500000-0000-4000-8000-000000000001', 'preparing');
    RAISE EXCEPTION 'FAIL — سُجّل تجهيزٌ بعد التسليم';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'pledge_not_open' THEN RAISE; END IF;
  END;
  PERFORM pg_temp.as_user(1);
  _j := jsonb_build_object('open', _j, 'mine', public.my_pledges());
  RESET ROLE;
  IF jsonb_array_length(_j->'open') <> 1 OR _j->'open'->0->>'id' <> _p::text OR jsonb_array_length(_r) <> 0
     OR jsonb_array_length(_j->'mine'->0->'deliveries') <> 2 THEN
    RAISE EXCEPTION 'FAIL — تسليم الدعم المدفوع: % %', _j, _r;
  END IF;
  RAISE NOTICE 'PASS — المكتب يرى المدفوع الذي ينتظر التجهيز ويسلّمه بمستنده مرّةً واحدة';

  -- ردٌّ جزئيّ يُبقي الدعم، ومنازعةٌ تُكسب تعيده، وردٌّ كامل ينهيه
  PERFORM public.mark_guest_payment(_g, 'refunded', 20);
  IF (SELECT g.status || '/' || p.status FROM public.guest_supports g
        JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'claimed/fulfilled'
     OR (public.fund_source_scope('guest_support', _g)->>'available')::numeric <> 30 THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ بعد الربط';
  END IF;
  -- خبر الردّ لصاحب الحساب وحده: لا بريد إلى بطاقةٍ قد تكون لغيره، و«أثري» يقول ما رُدّ
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND kind = 'other';
  IF _n <> 1 OR NOT EXISTS (
       SELECT 1 FROM public.notifications
        WHERE entity_id = _g AND kind = 'other' AND user_id = _donor AND recipient_email IS NULL
          AND link = '/dashboard' AND email_state = 'pending' AND body LIKE '%20.00%' AND body LIKE '%30.00%'
          AND body LIKE '%' || _row.receipt_no || '%' AND body !~ '[—–-] ' AND body NOT ILIKE '%@%') THEN
    RAISE EXCEPTION 'FAIL — إشعار الردّ الجزئيّ: %',
      (SELECT jsonb_agg(to_jsonb(n)) FROM public.notifications n WHERE n.entity_id = _g);
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.my_pledges();
  RESET ROLE;
  IF (_j->0->>'refunded_amount')::numeric <> 20 OR (_j->0->>'amount')::numeric <> 50 THEN
    RAISE EXCEPTION 'FAIL — my_pledges لا يقول ما رُدّ: %', _j;
  END IF;
  PERFORM public.mark_guest_payment(_g, 'disputed', NULL);
  IF (SELECT g.status || '/' || p.status FROM public.guest_supports g
        JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'disputed/cancelled' THEN
    RAISE EXCEPTION 'FAIL — المنازعة بعد الربط';
  END IF;
  PERFORM public.mark_guest_payment(_g, 'dispute_won', NULL);
  IF (SELECT g.status || '/' || p.status FROM public.guest_supports g
        JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'claimed/fulfilled' THEN
    RAISE EXCEPTION 'FAIL — كسب المنازعة لم يُعد الدعم';
  END IF;
  -- الردّ الكامل والبريد معلّق: يبقى الإشعار في المنصّة، ومرّةً واحدة
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL);
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL);
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  _j := public.public_guest_receipt(_g, pg_temp.tok('a'));
  IF (SELECT g.status || '/' || p.status FROM public.guest_supports g
        JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g) <> 'refunded/cancelled'
     OR _j->>'refund_state' <> 'full' OR (_j->>'refunded_amount')::numeric <> 50 THEN
    RAISE EXCEPTION 'FAIL — الردّ الكامل بعد الربط: %', _j;
  END IF;
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND kind = 'other';
  IF _n <> 2 OR EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND user_id IS DISTINCT FROM _donor)
     OR (SELECT count(*) FROM public.notifications
          WHERE entity_id = _g AND kind = 'other' AND email_state = 'skipped' AND body LIKE '%50.00%') <> 1 THEN
    RAISE EXCEPTION 'FAIL — إشعار الردّ الكامل: %',
      (SELECT jsonb_agg(to_jsonb(n)) FROM public.notifications n WHERE n.entity_id = _g);
  END IF;
  RAISE NOTICE 'PASS — الردّ الجزئيّ والمنازعة والردّ الكامل بعد الربط كما لدعمٍ رُبط بمطالبة';
  RAISE NOTICE 'PASS — كلّ ردٍّ إشعارٌ واحد لصاحب الحساب، ولو البريد معلّق، ولا شيء إلى بريد البطاقة';
END $$;

-- ما بعد الردّ والصرف السابق: المكتب والمؤسّسة يجهّزان ما بقي، والمال الواحد لا يُصرف مرّتين.
DO $$
DECLARE
  _cur TEXT := public.unified_currency(); _donor UUID := 'ac100000-0000-4000-8000-000000000001';
  _office UUID := 'ac500000-0000-4000-8000-000000000001'; _org UUID := 'ac200000-0000-4000-8000-000000000001';
  _g UUID; _o UUID; _p UUID; _j JSONB; _r JSONB; _a UUID;
BEGIN
  INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
  VALUES (_org, 'ac100000-0000-4000-8000-000000000006', 'مؤسّسة الاختبار', 'approved', 'LK');
  _g := pg_temp.pay('net', 1, 50, 50, 'ac-donor@example.test');
  _o := public.create_guest_support('in_kind', 'institution', _org::text, 40, _cur, 'LK', pg_temp.tok('org'),
                                    NULL, NULL, NULL, _donor);
  PERFORM public.attach_guest_checkout(_o, 'creem', 'ch_org');
  PERFORM public.record_guest_payment(_o, 'creem', 'ch_org', 'ord_org', 'cus', NULL, 'ac-donor@example.test', 40, _cur, now());
  PERFORM public.mark_guest_payment(_g, 'refunded', 20);
  PERFORM public.mark_guest_payment(_o, 'refunded', 15);
  _p := (SELECT pledge_id FROM public.guest_supports WHERE id = _g);
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(5);
  _j := public.office_open_pledges(_office);
  _r := public.office_dashboard(_office);
  PERFORM pg_temp.as_user(6);
  _j := jsonb_build_object('office', _j, 'org', public.org_incoming_pledges(_org));
  RESET ROLE;
  IF (SELECT (x->>'amount')::numeric FROM jsonb_array_elements(_j->'office') x WHERE x->>'id' = _p::text) <> 30
     OR (_r->'pledges'->'in_kind'->>'amount')::numeric <> 55
     OR (_j->'org'->0->>'amount')::numeric <> 25 THEN
    RAISE EXCEPTION 'FAIL — الجهة تجهّز أكثر ممّا بقي: % %', _j, _r->'pledges';
  END IF;
  RAISE NOTICE 'PASS — طابور المكتب ولوحته والمؤسّسة بما بقي بعد الردّ';

  -- مصروفٌ سُجّل على التعهّد المرآة قبل هذه الهجرة: يُطرح من سجلّ دفعه، وإبطاله يعيده
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, place_label, method,
    description, amount, currency, spent_on, recorded_by)
  VALUES ('pledge', _p, 'country', 'LK', 'كولومبو', 'in_kind', 'مصروفٌ سابق', 25, _cur, current_date, _donor)
  RETURNING id INTO _a;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(7);
  _j := public.admin_fund_sources('LK');
  _r := public.admin_fund_allocation_record('guest_support', _g, 'LK', NULL, NULL, NULL, 'كولومبو', 'in_kind',
                                            'مصروفٌ ثانٍ', 6, _cur, current_date);
  IF (SELECT (x->>'remaining')::numeric FROM jsonb_array_elements(_j->'items') x WHERE x->>'id' = _g::text) <> 5
     OR _r->>'code' IS DISTINCT FROM 'over_allocated' THEN
    RAISE EXCEPTION 'FAIL — المال الواحد صُرف مرّتين: % %', _j, _r;
  END IF;
  PERFORM public.admin_fund_allocation_void(_a, 'يُعاد على سجلّ الدفع');
  _r := public.admin_fund_allocation_record('guest_support', _g, 'LK', NULL, NULL, NULL, 'كولومبو', 'in_kind',
                                            'مصروفٌ ثانٍ', 30, _cur, current_date);
  RESET ROLE;
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — إبطال المصروف السابق لم يُعد المتاح: %', _r; END IF;
  RAISE NOTICE 'PASS — ما صُرف من التعهّد المرآة محسوبٌ على سجلّ دفعه';

  -- دولةٌ لم يُفتح تحصيلها: الكتالوج يقول ذلك، والدفع يُرفض، والتعهّد باقٍ كما كان
  _j := public.support_catalog();
  IF NOT (SELECT (x->>'payable')::boolean FROM jsonb_array_elements(_j->'countries') x WHERE x->>'code' = 'LK')
     OR (SELECT (x->>'payable')::boolean FROM jsonb_array_elements(_j->'countries') x WHERE x->>'code' = 'EG') THEN
    RAISE EXCEPTION 'FAIL — الكتالوج لا يفرّق ما يُحصَّل له';
  END IF;
  BEGIN
    PERFORM public.create_guest_support('in_kind', 'country', 'EG', 50, _cur, 'EG', pg_temp.tok('eg'),
                                        NULL, NULL, NULL, _donor);
    RAISE EXCEPTION 'FAIL — دفعٌ لدولةٍ لم تُفتح';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'country_not_active' THEN RAISE; END IF;
  END;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  PERFORM public.create_support_pledge('in_kind', 'country', 'EG', 50, 'EG', NULL, _cur);
  RESET ROLE;
  RAISE NOTICE 'PASS — دولةٌ مخطّطة: تعهّدٌ لا دفع، والكتالوج يقول ذلك قبل الضغط';
END $$;

DO $$
DECLARE
  _cur TEXT := public.unified_currency(); _g UUID; _r JSONB; _n INTEGER;
  _over NUMERIC := public.guest_amount_cap(public.unified_currency()) + 1;
BEGIN
  -- الضيف كما كان: لا ربط من نفسه، وبريدٌ واحد فيه دعوة المطالبة، ثم المطالبة بالرمز
  _g := pg_temp.pay('guest', NULL, 25, 25, 'ac-guest@example.test');
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g;
  IF (SELECT status || '/' || COALESCE(claimed_by::text, '') FROM public.guest_supports WHERE id = _g) <> 'paid/'
     OR _n <> 1 OR NOT EXISTS (SELECT 1 FROM public.notifications
          WHERE entity_id = _g AND user_id IS NULL AND recipient_email = 'ac-guest@example.test'
            AND link = '/support/thanks?g=' || _g::text) THEN
    RAISE EXCEPTION 'FAIL — مسار الضيف تغيّر';
  END IF;
  _r := public.public_guest_receipt(_g, pg_temp.tok('guest'));
  IF (_r->>'by_account')::boolean OR NOT (_r->>'claimable')::boolean OR _r->>'email_hint' IS NULL THEN
    RAISE EXCEPTION 'FAIL — إيصال الضيف: %', _r;
  END IF;
  PERFORM pg_temp.as_user(6);
  _r := public.claim_guest_support(pg_temp.tok('guest'));
  IF NOT (_r->>'ok')::boolean OR _r->>'code' <> 'claimed'
     OR (SELECT g.claim_channel || '/' || p.status || '/' || p.note FROM public.guest_supports g
           JOIN public.support_pledges p ON p.id = g.pledge_id WHERE g.id = _g)
        <> 'email_otp/fulfilled/دفعةٌ إلكترونية بلا حساب، إيصال ' || (_r->>'receipt_no') THEN
    RAISE EXCEPTION 'FAIL — مطالبة الضيف: %', _r;
  END IF;
  IF (public.public_guest_receipt(_g, pg_temp.tok('guest'))->>'by_account')::boolean THEN
    RAISE EXCEPTION 'FAIL — مطالبة الضيف حُسبت دفعاً من حساب';
  END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded', 5);
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _g AND guest_mail = 'refund'
         AND recipient_email = 'ac-guest@example.test' AND user_id IS NULL) <> 1 THEN
    RAISE EXCEPTION 'FAIL — بريد ردّ الضيف تغيّر';
  END IF;
  RAISE NOTICE 'PASS — مسار الضيف ومطالبته كما هما';

  -- مكتبٌ أُغلق بين الدفع والمطالبة لا يمنع الربط
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', pg_temp.tok('closed'), NULL);
  UPDATE public.guest_supports SET fund_level = 'office', fund_office_id = 'ac500000-0000-4000-8000-000000000001'
   WHERE id = _g;
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_closed');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_closed', 'ord_closed', 'cus', NULL, 'ac-guest@example.test', 25, _cur, now());
  UPDATE public.offices SET active = false WHERE id = 'ac500000-0000-4000-8000-000000000001';
  _r := public.claim_guest_support(pg_temp.tok('closed'));
  IF NOT (_r->>'ok')::boolean OR (SELECT p.fund_level FROM public.support_pledges p
                                   WHERE p.id = (_r->>'pledge_id')::uuid) <> 'country' THEN
    RAISE EXCEPTION 'FAIL — مكتبٌ مغلق منع الربط: %', _r;
  END IF;
  UPDATE public.offices SET active = true WHERE id = 'ac500000-0000-4000-8000-000000000001';

  -- حدّ الضيف باقٍ بلا حساب، ولصاحب الحساب حدّ التعهّد
  BEGIN
    PERFORM pg_temp.pay('over', NULL, _over, NULL, NULL);
    RAISE EXCEPTION 'FAIL — تجاوز ضيفٌ حدّه';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'guest_amount_cap' THEN RAISE; END IF;
  END;
  PERFORM pg_temp.pay('over', 1, _over, NULL, NULL);
  PERFORM pg_temp.pay('million', 1, 1000000, NULL, NULL);
  BEGIN
    PERFORM pg_temp.pay('toomuch', 1, 1000001, NULL, NULL);
    RAISE EXCEPTION 'FAIL — تجاوز الحساب حدّ التعهّد';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'amount_out_of_range' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS — حدّ الضيف للضيف وحده، وحدّ الحساب مليون';

  -- مبلغٌ مخالف: مراجعةٌ بلا ربطٍ ولا إيصال
  _g := pg_temp.pay('mismatch', 1, 40, 35, 'ac-donor@example.test');
  IF (SELECT status || '/' || review_reason FROM public.guest_supports WHERE id = _g) <> 'needs_review/amount_mismatch'
     OR (SELECT claimed_by IS NOT NULL OR pledge_id IS NOT NULL FROM public.guest_supports WHERE id = _g)
     OR EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g) THEN
    RAISE EXCEPTION 'FAIL — رُبطت دفعةٌ مخالفة';
  END IF;
  -- ردٌّ سبق النجاح: يُسجَّل ولا يُربط
  _g := pg_temp.pay('reversed', 1, 40, NULL, NULL);
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL);
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_reversed', 'ord_rev', 'cus', NULL, 'ac-donor@example.test', 40, _cur, now());
  IF (SELECT claimed_by IS NOT NULL OR status <> 'refunded' FROM public.guest_supports WHERE id = _g) THEN
    RAISE EXCEPTION 'FAIL — رُبطت دفعةٌ مردودة';
  END IF;
  -- إلغاءٌ سبق نجاحاً متأخّراً: مدفوعٌ مطابق، فيُربط
  _g := pg_temp.pay('late', 1, 40, NULL, NULL);
  PERFORM public.mark_guest_payment(_g, 'cancelled', NULL);
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_late', 'ord_late', 'cus', NULL, 'ac-donor@example.test', 40, _cur, now());
  IF (SELECT status || '/' || claim_channel FROM public.guest_supports WHERE id = _g) <> 'claimed/account' THEN
    RAISE EXCEPTION 'FAIL — نجاحٌ متأخّر لم يُربط';
  END IF;
  RAISE NOTICE 'PASS — المخالف والمردود لا يُربطان، والنجاح المتأخّر يُربط';
END $$;

-- حسابٌ حُذف قبل الدفع (حذفاً تامّاً أو ليّناً)، أو ربطٌ تعذّر: المال مسجَّلٌ وصالحٌ للمطالبة.
DO $$
DECLARE _cur TEXT := public.unified_currency(); _hard UUID; _soft UUID; _g UUID; _r JSONB;
BEGIN
  _hard := pg_temp.pay('hard', 3, 30, NULL, NULL);
  _soft := pg_temp.pay('soft', 4, 30, NULL, NULL);
  DELETE FROM auth.users WHERE id = 'ac100000-0000-4000-8000-000000000003';
  UPDATE auth.users SET deleted_at = now() WHERE id = 'ac100000-0000-4000-8000-000000000004';
  IF (SELECT started_by FROM public.guest_supports WHERE id = _hard) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — حساب محذوف بقي في started_by';
  END IF;
  PERFORM public.record_guest_payment(_hard, 'creem', 'ch_hard', 'ord_hard', 'cus', NULL, 'ac-other@example.test', 30, _cur, now());
  PERFORM public.record_guest_payment(_soft, 'creem', 'ch_soft', 'ord_soft', 'cus', NULL, 'ac-other@example.test', 30, _cur, now());
  IF EXISTS (SELECT 1 FROM public.guest_supports WHERE id IN (_hard, _soft)
              AND (status <> 'paid' OR claimed_by IS NOT NULL))
     OR (SELECT count(*) FROM public.notifications WHERE entity_id IN (_hard, _soft) AND user_id IS NULL) <> 2 THEN
    RAISE EXCEPTION 'FAIL — حسابٌ محذوف: الدفع لم يبقَ مدفوعاً بإيصال ضيف';
  END IF;
  PERFORM pg_temp.as_user(2);
  IF public.claim_guest_support(pg_temp.tok('hard'))->>'code' <> 'claimed'
     OR public.claim_guest_support(pg_temp.tok('soft'))->>'code' <> 'claimed' THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ بلا حسابٍ باقٍ لا تُطالَب';
  END IF;
  RAISE NOTICE 'PASS — حسابٌ حُذف قبل الدفع: مدفوعٌ وصالحٌ للمطالبة بالرمز';

  -- وحسابٌ حُذف ليّناً بعد الربط: خبر الردّ إلى بريد الدافع، لا إلى حسابٍ لا يُدخَل إليه
  UPDATE auth.users SET deleted_at = NULL WHERE id = 'ac100000-0000-4000-8000-000000000004';
  _g := pg_temp.pay('softlinked', 4, 30, 30, 'ac-soft@example.test');
  UPDATE auth.users SET deleted_at = now() WHERE id = 'ac100000-0000-4000-8000-000000000004';
  PERFORM public.mark_guest_payment(_g, 'refunded', 10);
  IF (SELECT claim_channel FROM public.guest_supports WHERE id = _g) <> 'account'
     OR (SELECT string_agg(recipient_email, ',') FROM public.notifications WHERE entity_id = _g AND kind = 'other')
        IS DISTINCT FROM 'ac-soft@example.test' THEN
    RAISE EXCEPTION 'FAIL — ردٌّ لحسابٍ محذوف لم يُخبر أحداً';
  END IF;

  -- عطلٌ في الربط نفسه: كتلة الاستثناء تُبقي الدفع والرمز
  CREATE FUNCTION pg_temp.boom() RETURNS trigger LANGUAGE plpgsql AS $b$
    BEGIN RAISE EXCEPTION 'boom'; END $b$;
  CREATE TRIGGER zz_boom BEFORE INSERT ON public.support_pledges FOR EACH ROW EXECUTE FUNCTION pg_temp.boom();
  SET LOCAL client_min_messages = error;
  _g := pg_temp.pay('boom', 1, 30, 30, 'ac-donor@example.test');
  SET LOCAL client_min_messages = notice;
  DROP TRIGGER zz_boom ON public.support_pledges;
  IF (SELECT status || '/' || (claimed_by IS NULL)::text || '/' || (receipt_no IS NOT NULL)::text
        FROM public.guest_supports WHERE id = _g) <> 'paid/true/true'
     OR (SELECT count(*) FROM public.notifications WHERE entity_id = _g) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND user_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL — عطل الربط أضاع الدفع أو الإيصال';
  END IF;
  PERFORM pg_temp.as_user(1);
  _r := public.claim_guest_support(pg_temp.tok('boom'));
  IF _r->>'code' <> 'claimed' THEN RAISE EXCEPTION 'FAIL — بعد عطل الربط: %', _r; END IF;
  RAISE NOTICE 'PASS — ربطٌ تعذّر: الدفع مسجَّل والرمز صالح وإيصالٌ واحد';
END $$;

-- لا عميل يكتب started_by ولا يستدعي ما هو داخليّ.
DO $$
DECLARE _role TEXT; _sql TEXT; _ok BOOLEAN;
BEGIN
  FOREACH _role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH _sql IN ARRAY ARRAY[
      $q$UPDATE public.guest_supports SET started_by = 'ac100000-0000-4000-8000-000000000002'$q$,
      $q$INSERT INTO public.guest_supports (support_kind, target_type, country_code, amount, currency, started_by)
         VALUES ('in_kind', 'country', 'LK', 5, 'USD', 'ac100000-0000-4000-8000-000000000002')$q$,
      $q$SELECT started_by FROM public.guest_supports$q$,
      $q$SELECT public.create_guest_support('in_kind', 'country', 'LK', 5, 'USD', 'LK', repeat('0', 64), NULL, NULL,
         NULL, 'ac100000-0000-4000-8000-000000000002')$q$,
      $q$SELECT public.guest_support_link(gen_random_uuid(), 'ac100000-0000-4000-8000-000000000002', 'account')$q$,
      $q$SELECT public.guest_link_started_account(gen_random_uuid())$q$,
      $q$SELECT public.pledge_paid_undelivered(gen_random_uuid())$q$,
      $q$SELECT public.pledge_refunded(gen_random_uuid())$q$,
      $q$SELECT public.account_refund_notice(NULL::public.guest_supports, 0)$q$] LOOP
      _ok := false;
      BEGIN
        EXECUTE format('SET LOCAL ROLE %I', _role);
        EXECUTE _sql;
      EXCEPTION WHEN insufficient_privilege THEN _ok := true;
      END;
      RESET ROLE;
      IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % نفّذ: %', _role, _sql; END IF;
    END LOOP;
  END LOOP;
  IF has_function_privilege('service_role', 'public.guest_support_link(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.guest_link_started_account(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.account_refund_notice(public.guest_supports,numeric)', 'EXECUTE')
     OR (SELECT count(*) FROM pg_proc WHERE proname = 'create_guest_support') <> 1 THEN
    RAISE EXCEPTION 'FAIL — صلاحيات الدوالّ الداخلية أو توقيعٌ مكرّر';
  END IF;
  RAISE NOTICE 'PASS — started_by والربط للقاعدة وحدها، وتوقيعٌ واحد للإنشاء';
END $$;

-- التعهّد البديل يُقبل بعملة طريقةٍ منشورة لدولة الداعم التي رآها، ولدولته وحدها.
DO $$
DECLARE _set UUID; _id UUID; _p TEXT; _ok BOOLEAN; _cur TEXT := public.unified_currency();
BEGIN
  INSERT INTO auth.users (id, email) VALUES ('ac100000-0000-4000-8000-000000000008', 'ac-admin2@example.test');
  INSERT INTO public.user_roles (user_id, role) VALUES ('ac100000-0000-4000-8000-000000000008', 'admin');
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(7);
  _set := public.admin_payment_draft_open();
  PERFORM public.admin_payment_routes_save(_set, 'EG', '[
    {"provider":"creem","method":"card_egp","label_ar":"بطاقة بالجنيه","label_en":"Card in EGP","currency":"EGP","recurring":false,"enabled":true,"env":"live"}
  ]'::jsonb);
  PERFORM public.admin_payment_draft_submit(_set);
  PERFORM pg_temp.as_user(8);
  PERFORM public.admin_payment_publish(_set, 'اعتماد للاختبار');
  PERFORM pg_temp.as_user(1);
  _id := public.create_support_pledge('in_kind', 'country', 'LK', 500, 'LK', NULL, 'EGP', NULL, 'eg');
  FOREACH _p IN ARRAY ARRAY['PK', 'nonsense', NULL] LOOP
    _ok := false;
    BEGIN PERFORM public.create_support_pledge('in_kind', 'country', 'LK', 500, 'LK', NULL, 'EGP', NULL, _p);
    EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
    END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ بالجنيه قُبل لدولة [%]', _p; END IF;
  END LOOP;
  -- النداء القديم بلا دولة يبقى كما هو
  PERFORM public.create_support_pledge('in_kind', 'country', 'LK', 5, 'LK', NULL, _cur);
  RESET ROLE;
  IF (SELECT payer_country || '/' || currency || '/' || status FROM public.support_pledges WHERE id = _id)
       IS DISTINCT FROM 'EG/EGP/pending'
     OR (SELECT count(*) FROM pg_proc WHERE proname = 'create_support_pledge') <> 1 THEN
    RAISE EXCEPTION 'FAIL — دولة الداعم لم تُحفظ على تعهّده أو توقيعٌ مكرّر';
  END IF;
  RAISE NOTICE 'PASS — التعهّد البديل بعملة طريقة دولته وحدها، والنداء القديم كما هو';
END $$;

DO $$ BEGIN RAISE NOTICE '── جميع فحوص دفع الدعم من حساب اجتازت ──'; END $$;
ROLLBACK;
