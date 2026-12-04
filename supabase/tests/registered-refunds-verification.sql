-- الردّ والمنازعة على الكفالات المسجّلة (20261228100000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c8a00000-0000-4000-8000-000000000001', 'c8-admin@example.test', '{}'::jsonb),
  ('c8a00000-0000-4000-8000-000000000002', 'c8-sponsor@example.test', '{}'::jsonb),
  ('c8a00000-0000-4000-8000-000000000004', 'c8-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('c8a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('c8b00000-0000-4000-8000-00000000000a', 'c8a00000-0000-4000-8000-000000000004', 'جهة الردّ', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status, approved_at)
VALUES ('c8c00000-0000-4000-8000-000000000001', 'C8R-1', 'ملف الردّ', 300, 'EUR',
        'c8b00000-0000-4000-8000-00000000000a', 'c8a00000-0000-4000-8000-000000000004', 'approved', now());
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, started_at)
VALUES ('c8d00000-0000-4000-8000-000000000001', 'c8a00000-0000-4000-8000-000000000002',
        'c8c00000-0000-4000-8000-000000000001', 60, 'EUR', 'active', 'creem', 'sub_c8', now() - interval '40 days');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
VALUES ('c8d00000-0000-4000-8000-000000000001', 'c8a00000-0000-4000-8000-000000000002', 60, 'EUR', 'paid', 'creem', 'ord_c8_1', now() - interval '40 days'),
       ('c8d00000-0000-4000-8000-000000000001', 'c8a00000-0000-4000-8000-000000000002', 60, 'EUR', 'paid', 'creem', 'ord_c8_2', now() - interval '9 days');
INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id)
VALUES ('currency_mismatch', 'c8d00000-0000-4000-8000-000000000001', 60, 'EUR', 'creem', 'ord_c8_1');

DO $$
DECLARE _sp UUID := 'c8d00000-0000-4000-8000-000000000001'; _r JSONB; _p RECORD; _id UUID;
BEGIN
  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_1', NULL, 'refunded', 20);
  RESET ROLE;
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'ord_c8_1';
  IF _p.status <> 'paid' OR _p.refunded_amount <> 20 OR _r->>'outcome' <> 'partial' THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ: % %', _p.status, _r;
  END IF;
  IF (SELECT status FROM public.money_issues WHERE provider_payment_id = 'ord_c8_1' AND kind = 'currency_mismatch') <> 'open' THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ أغلق بند المال';
  END IF;
  IF (SELECT status FROM public.sponsorships WHERE id = _sp) <> 'active' THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ غيّر الكفالة';
  END IF;
  RAISE NOTICE 'PASS — ردٌّ جزئيّ يُسجَّل بمبلغه ولا يُغلق البند ولا يمسّ الكفالة';

  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_1', NULL, 'refunded', 40);
  RESET ROLE;
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'ord_c8_1';
  IF _p.status <> 'refunded' OR _p.refunded_amount <> 60 THEN
    RAISE EXCEPTION 'FAIL — الردّ المكمِّل لم يجعلها مردودة: %', _p.status;
  END IF;
  IF (SELECT status FROM public.money_issues WHERE provider_payment_id = 'ord_c8_1' AND kind = 'currency_mismatch') <> 'resolved' THEN
    RAISE EXCEPTION 'FAIL — الردّ الكامل لم يُغلق البند';
  END IF;
  RAISE NOTICE 'PASS — اكتمال الردّ وحده يجعل الدفعة مردودة ويُغلق البند';

  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_x', NULL, 'refunded', 5);
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_x', NULL, 'refunded', 5);
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_y', NULL, 'disputed');
  RESET ROLE;
  IF (SELECT count(*) FROM public.money_issues WHERE provider_payment_id = 'ord_c8_x' AND kind = 'refund_unmatched' AND status = 'open') <> 1
     OR (SELECT count(*) FROM public.money_issues WHERE provider_payment_id = 'ord_c8_y' AND kind = 'dispute_unmatched') <> 1 THEN
    RAISE EXCEPTION 'FAIL — ردٌّ أو منازعةٌ بلا دفعة لم تفتح بنداً واحداً';
  END IF;
  RAISE NOTICE 'PASS — ردٌّ أو منازعةٌ لا تطابق دفعةً تفتح بنداً للإدارة';

  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c8_2', NULL, 'disputed');
  RESET ROLE;
  SELECT id INTO _id FROM public.sponsorship_payments WHERE provider_payment_id = 'ord_c8_2';
  IF (SELECT status FROM public.sponsorship_payments WHERE id = _id) <> 'disputed' THEN
    RAISE EXCEPTION 'FAIL — المنازعة لم تُسجَّل';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c8a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  BEGIN
    PERFORM public.admin_sponsorship_dispute_won(_id, 'كسبنا');
    RAISE EXCEPTION 'FAIL — الكافل سجّل كسب منازعة';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"c8a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _r := public.admin_sponsorship_dispute_won(_id, 'كسبنا المنازعة لدى المزوّد');
  RESET ROLE;
  IF (SELECT status FROM public.sponsorship_payments WHERE id = _id) <> 'paid' THEN
    RAISE EXCEPTION 'FAIL — كسب المنازعة لم يُعد الدفعة: %', _r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.audit_log WHERE action = 'sponsorship_payment.dispute_won' AND entity_id = _id) THEN
    RAISE EXCEPTION 'FAIL — كسب المنازعة بلا تدقيق';
  END IF;
  RAISE NOTICE 'PASS — مشرفٌ يسجّل كسب المنازعة بملاحظة فتعود الدفعة إلى حالها، والكافل لا يستطيع';
END $$;
ROLLBACK;
