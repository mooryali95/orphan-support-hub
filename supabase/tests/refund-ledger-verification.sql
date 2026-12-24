-- سجلّ الردود والمنازعات وإشعار الدائن (20261228106000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c9a00000-0000-4000-8000-000000000001', 'c9-admin@example.test', '{}'::jsonb),
  ('c9a00000-0000-4000-8000-000000000002', 'c9-sponsor@example.test', '{}'::jsonb),
  ('c9a00000-0000-4000-8000-000000000004', 'c9-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('c9a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('c9b00000-0000-4000-8000-00000000000a', 'c9a00000-0000-4000-8000-000000000004', 'جهة السجلّ', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status, approved_at)
VALUES ('c9c00000-0000-4000-8000-000000000001', 'C9L-1', 'ملف السجلّ', 300, 'EUR',
        'c9b00000-0000-4000-8000-00000000000a', 'c9a00000-0000-4000-8000-000000000004', 'approved', now());
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, started_at)
VALUES ('c9d00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002',
        'c9c00000-0000-4000-8000-000000000001', 60, 'EUR', 'active', 'creem', 'sub_c9l', now() - interval '40 days');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
VALUES ('c9d00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002', 60, 'EUR', 'paid', 'creem', 'ord_c9l_1', now() - interval '40 days'),
       ('c9d00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002', 60, 'EUR', 'paid', 'creem', 'ord_c9l_2', now() - interval '9 days');
INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id)
VALUES ('charge_after_end', 'c9d00000-0000-4000-8000-000000000001', 60, 'EUR', 'creem', 'ord_c9l_refused'),
       ('currency_mismatch', 'c9d00000-0000-4000-8000-000000000001', 50, 'USD', 'creem', 'ord_c9l_cur');

DO $$
DECLARE _sp UUID := 'c9d00000-0000-4000-8000-000000000001'; _r JSONB; _id UUID; _iss UUID;
BEGIN
  SET LOCAL ROLE service_role;
  -- ١) ردّ تحصيلٍ مرفوض بمبلغه الكامل (كما يرسل Creem) يُغلق البند ولا يفتح غيره.
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_refused', NULL, 'refunded', 60, 'evt_c9_a');
  -- والجزئيّ يبقي البند مفتوحاً حتى يكتمل.
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_cur', NULL, 'refunded', 20, 'evt_c9_b');
  IF _r->>'outcome' <> 'issue_partial' THEN RAISE EXCEPTION 'FAIL — جزء ردّ البند: %', _r; END IF;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_cur', NULL, 'refunded', 30, 'evt_c9_c');
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id IN ('ord_c9l_refused', 'ord_c9l_cur') AND status = 'open')
     OR EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id IN ('ord_c9l_refused', 'ord_c9l_cur') AND kind = 'refund_unmatched') THEN
    RAISE EXCEPTION 'FAIL — ردّ التحصيل المرفوض بمبلغه لم يُغلق بنده أو فتح بنداً مكرّراً';
  END IF;
  RAISE NOTICE 'PASS — ردّ التحصيل المرفوض يُقارن بمبلغ البند ولا يفتح refund_unmatched';

  -- ٢) إعادة حدث الردّ الجزئيّ نفسه لا تضيف المبلغ.
  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_1', NULL, 'refunded', 20, 'evt_c9_d');
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_1', NULL, 'refunded', 20, 'evt_c9_d');
  RESET ROLE;
  IF _r->>'outcome' <> 'replayed'
     OR (SELECT refunded_amount FROM public.sponsorship_payments WHERE provider_payment_id = 'ord_c9l_1') <> 20
     OR (SELECT count(*) FROM public.sponsorship_refund_events WHERE provider_event_id = 'evt_c9_d') <> 1 THEN
    RAISE EXCEPTION 'FAIL — الحدث المعاد أضاف المبلغ مرّتين: %', _r;
  END IF;
  RAISE NOTICE 'PASS — ردٌّ جزئيّ معاد بمعرّف حدثه لا يُحسب مرّتين';

  -- ٣) إشعار دائن برقمٍ لكلّ ردّ، والسجلّ إلحاقٌ فقط.
  IF (SELECT count(*) FROM public.sponsorship_refund_events
       WHERE kind = 'refund' AND credit_note_no ~ '^CN-[0-9]{4}-[0-9]{6}$' AND sponsorship_id = _sp) <> 4 THEN
    RAISE EXCEPTION 'FAIL — ردٌّ بلا إشعار دائن';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                  WHERE user_id = 'c9a00000-0000-4000-8000-000000000002' AND body LIKE '%رقم إشعار الدائن: CN-%') THEN
    RAISE EXCEPTION 'FAIL — إشعار الردّ لا يحمل رقم إشعار الدائن';
  END IF;
  BEGIN
    UPDATE public.sponsorship_refund_events SET amount = 0 WHERE provider_event_id = 'evt_c9_d';
    RAISE EXCEPTION 'FAIL — السجلّ قُبل تعديله';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'PASS — كلّ ردٍّ يصدر بإشعار دائن مرقّم في سجلٍّ لا يُعدَّل';

  -- وسجلّ الكافل يحمل يوم الردّ ورقم إشعاره بجوار دفعته: كشف السنة يكتبهما، لا يوم الدفع.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c9a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  SELECT p INTO _r FROM jsonb_array_elements(public.sponsorship_ledger(_sp)->'months') m, jsonb_array_elements(m->'payments') p
   WHERE p->>'provider_payment_id' = 'ord_c9l_1';
  RESET ROLE;
  IF _r->>'refunded_on' IS DISTINCT FROM public.transfer_today()::text OR COALESCE(_r->>'credit_note_no', '') !~ '^CN-' THEN
    RAISE EXCEPTION 'FAIL — سجلّ الكافل بلا يوم الردّ أو رقم إشعاره: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الردّ في سجلّ الكافل بيومه ورقم إشعاره';

  -- ٤) الردّ الكامل لا ينهي الكفالة، ويفتح بنداً للقرار.
  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_1', NULL, 'refunded', 40, 'evt_c9_e');
  RESET ROLE;
  IF (SELECT status FROM public.sponsorships WHERE id = _sp) <> 'active'
     OR NOT EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'payment_refunded' AND provider_payment_id = 'ord_c9l_1' AND status = 'open') THEN
    RAISE EXCEPTION 'FAIL — الردّ الكامل لم يفتح بند قرار';
  END IF;
  RAISE NOTICE 'PASS — الردّ الكامل يفتح بند payment_refunded والكفالة باقية';

  -- ٥) المنازعة تنهي الكفالة وتوقف الاشتراك وتفتح بنداً، والمشرف يكسبها من البند.
  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9l_2', NULL, 'disputed', NULL, 'evt_c9_f');
  RESET ROLE;
  IF (SELECT status FROM public.sponsorships WHERE id = _sp) <> 'cancelled'
     OR (SELECT provider_cancel_state FROM public.sponsorships WHERE id = _sp) <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — المنازعة لم توقف الكفالة: %', _r;
  END IF;
  SELECT id INTO _iss FROM public.money_issues WHERE kind = 'payment_disputed' AND provider_payment_id = 'ord_c9l_2' AND status = 'open';
  IF _iss IS NULL THEN RAISE EXCEPTION 'FAIL — المنازعة بلا بند'; END IF;
  RAISE NOTICE 'PASS — المنازعة تنهي الكفالة وتلغي الاشتراك وتظهر في صندوق القرارات';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c9a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  BEGIN
    PERFORM public.admin_money_issue_dispute_won(_iss, 'كسبنا');
    RAISE EXCEPTION 'FAIL — الكافل سجّل كسب منازعة';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"c9a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_decision_inbox()) e
                  WHERE e->>'id' = _iss::text AND e->>'subtitle' LIKE 'منازعةٌ على دفعة%') THEN
    RAISE EXCEPTION 'FAIL — بند المنازعة غائب عن صندوق القرارات';
  END IF;
  -- البند يحمل كفالته لا طفله: كان عنوانه «دفعة»، فلا يُعرف لمن هي.
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_decision_inbox()) e
                  WHERE e->>'id' = _iss::text AND e->>'title' = (SELECT o.display_name FROM public.orphans o
                          JOIN public.sponsorships x ON x.orphan_id = o.id WHERE x.id = _sp)) THEN
    RAISE EXCEPTION 'FAIL — بند المنازعة لا يسمّي طفل الكفالة';
  END IF;
  _r := public.admin_money_issue_dispute_won(_iss, 'كسبنا المنازعة لدى المزوّد');
  RESET ROLE;
  IF (SELECT status FROM public.sponsorship_payments WHERE provider_payment_id = 'ord_c9l_2') <> 'paid'
     OR (SELECT status FROM public.money_issues WHERE id = _iss) <> 'resolved'
     OR NOT EXISTS (SELECT 1 FROM public.sponsorship_refund_events WHERE kind = 'dispute_won' AND payment_ref = 'ord_c9l_2') THEN
    RAISE EXCEPTION 'FAIL — كسب المنازعة من البند: %', _r;
  END IF;
  RAISE NOTICE 'PASS — المشرف يكسب المنازعة من بندها فتعود الدفعة ويُغلق البند ويُسجَّل';
END $$;
ROLLBACK;
