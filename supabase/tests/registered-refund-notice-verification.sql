-- إشعار الردّ للكافل المسجّل (20261228104000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c9a00000-0000-4000-8000-000000000002', 'c9-sponsor@example.test', '{}'::jsonb),
  ('c9a00000-0000-4000-8000-000000000004', 'c9-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('c9b00000-0000-4000-8000-00000000000a', 'c9a00000-0000-4000-8000-000000000004', 'جهة الإشعار', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status, approved_at)
VALUES ('c9c00000-0000-4000-8000-000000000001', 'C9N-1', 'ملف الإشعار', 300, 'EUR',
        'c9b00000-0000-4000-8000-00000000000a', 'c9a00000-0000-4000-8000-000000000004', 'approved', now());
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, started_at)
VALUES ('c9d00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002',
        'c9c00000-0000-4000-8000-000000000001', 60, 'EUR', 'active', 'creem', 'sub_c9', now() - interval '20 days');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
VALUES ('c9d00000-0000-4000-8000-000000000001', 'c9a00000-0000-4000-8000-000000000002', 60, 'EUR', 'paid', 'creem', 'ord_c9_1', now() - interval '20 days');

DO $$
DECLARE _sp UUID := 'c9d00000-0000-4000-8000-000000000001'; _r JSONB; _n INTEGER; _b TEXT;
BEGIN
  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9_1', NULL, 'refunded', 20);
  RESET ROLE;
  SELECT count(*), max(body) INTO _n, _b FROM public.notifications
   WHERE user_id = 'c9a00000-0000-4000-8000-000000000002' AND entity = 'sponsorship_payment';
  IF _n <> 1 OR _b NOT LIKE '%20.00 EUR%' OR _b LIKE '%ملف الإشعار%' THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ: % %', _n, _b;
  END IF;
  RAISE NOTICE 'PASS — ردٌّ جزئيّ يُصدر إشعاراً واحداً بالمبلغ بلا اسم الطفل';

  SET LOCAL ROLE service_role;
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9_1', NULL, 'refunded', 40);
  _r := public.mark_provider_payment(_sp, 'creem', 'ord_c9_1', NULL, 'refunded', 40);
  RESET ROLE;
  SELECT count(*) INTO _n FROM public.notifications
   WHERE user_id = 'c9a00000-0000-4000-8000-000000000002' AND entity = 'sponsorship_payment';
  IF _n <> 2 THEN
    RAISE EXCEPTION 'FAIL — الردّ المكمِّل وتكراره: % إشعارات', _n;
  END IF;
  RAISE NOTICE 'PASS — الردّ المكمِّل يُصدر إشعاراً واحداً، وتكرار الحدث لا يُكرّره';
END $$;
ROLLBACK;
