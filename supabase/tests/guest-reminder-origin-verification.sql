-- تذكيرٌ واحد لكل دعم ضيفٍ في التشغيل الواحد، والتحصيلات اللاحقة تحمل أصل الكفالة — إثبات
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a9a00000-0000-4000-8000-000000000001', 'sp1@example.test', now()),
  ('a9a00000-0000-4000-8000-000000000002', 'sp2@example.test', now()),
  ('a9a00000-0000-4000-8000-000000000009', 'author@example.test', now());
UPDATE public.countries SET status = 'active' WHERE code IN ('SN', 'LK');
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO public.offices (id, name, country_code) VALUES
  ('a9b00000-0000-4000-8000-0000000000f1', 'مكتب تجريبي', 'LK');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code) VALUES
  ('a9c00000-0000-4000-8000-000000000001', 'RO-1', 'طفل أوّل', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a9c00000-0000-4000-8000-000000000002', 'RO-2', 'طفل ثانٍ', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a9c00000-0000-4000-8000-000000000003', 'RO-3', 'طفل ثالث', 100, 'USD', 'approved', now(), 'SN', 'SN');
SELECT pg_temp.tf_open('SN');

DO $$
DECLARE
  _cur TEXT := public.unified_currency();
  _g UUID; _gm UUID; _gs UUID; _r JSONB; _ok BOOLEAN; _n INTEGER;
  _s1 UUID; _s2 UUID; _p RECORD;
BEGIN
  -- لا ينادي الدالّة الجامعة غير الخادم
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM public.guest_enqueue_guest_reminders(10);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مستخدمٌ نادى التذكيرات'; END IF;

  -- (أ) دعمٌ لمرّةٍ واحدة استحقّ «اليوم السابع» و«أوّل تقرير» معاً: تذكيرٌ واحد في التشغيل
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('a1', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_o1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_o1', 'ord_o1', 'cus_o1', NULL, 'one@example.test', 25, _cur, now());
  UPDATE public.guest_supports SET paid_at = now() - interval '8 days' WHERE id = _g;
  INSERT INTO public.office_reports (office_id, author_id, title, status, published_at)
  VALUES ('a9b00000-0000-4000-8000-0000000000f1', 'a9a00000-0000-4000-8000-000000000009', 'تقرير', 'published', now());
  _r := public.guest_enqueue_guest_reminders(50);
  IF (_r->>'reminders')::int <> 1 THEN RAISE EXCEPTION 'FAIL — التشغيل الواحد: %', _r; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _g AND guest_mail IS NOT NULL) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g AND guest_mail = 'first_report') THEN
    RAISE EXCEPTION 'FAIL — تذكيران لدعمٍ واحد في التشغيل';
  END IF;
  -- تشغيلٌ ثانٍ في المعاملة نفسها يُعدّ التشغيل نفسه: لا شيء
  IF (public.guest_enqueue_guest_reminders(50)->>'reminders')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — تذكيرٌ ثانٍ في التشغيل نفسه';
  END IF;
  -- والدالّة القديمة وحدها تختار تذكيراً واحداً في النداء أيضاً؛ الباقي لتشغيلٍ لاحق
  DELETE FROM public.notifications WHERE entity_id = _g AND guest_mail IS NOT NULL;
  IF public.guest_enqueue_reminders(50) <> 1 THEN RAISE EXCEPTION 'FAIL — نداءٌ واحد أرسل اثنين'; END IF;
  RAISE NOTICE 'PASS — أوّل تقرير واليوم السابع معاً: تذكيرٌ واحد في التشغيل';

  -- كفالة طفلٍ شهرية في نافذة ما قبل الشهر الثاني ولم يصلها «اليوم السابع»
  _gm := public.create_guest_child_support('a9c00000-0000-4000-8000-000000000001', 20, 'USD',
                                           repeat('b1', 32), 'ip', 'SN', 'explicit');
  _r := public.record_guest_payment(_gm, 'fake', 'ch_m1', 'pay_m1', 'cus_m1', 'sub_m1', 'mon@example.test', 20, 'USD', now());
  IF NOT COALESCE((_r->>'reserved')::boolean, false) THEN RAISE EXCEPTION 'FAIL — لم يُحجز: %', _r; END IF;
  UPDATE public.guest_supports SET paid_at = now() - interval '22 days',
         claim_deadline = now() + interval '3 days' WHERE id = _gm;
  _r := public.guest_enqueue_guest_reminders(50);
  IF (_r->>'monthly')::int <> 1 THEN RAISE EXCEPTION 'FAIL — تذكير ما قبل الشهر الثاني: %', _r; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _gm AND guest_mail IS NOT NULL) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _gm AND guest_mail = 'before_second') THEN
    RAISE EXCEPTION 'FAIL — اليوم السابع وما قبل الشهر الثاني معاً';
  END IF;
  RAISE NOTICE 'PASS — ما قبل الشهر الثاني يسبق اليوم السابع، ولا اثنان في التشغيل';

  -- (ب) كافلٌ مسجّل: الدفعة الأولى تحمل دولة الكافل والطريقة ولقطة العرض
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, type)
  VALUES ('a9a00000-0000-4000-8000-000000000001', 'a9c00000-0000-4000-8000-000000000002', 20, 'USD', 'pending_payment', 'monthly')
  RETURNING id INTO _s1;
  INSERT INTO public.sponsorship_payments
    (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id,
     route_method, route_version, payer_country, payer_country_source,
     display_currency, display_amount, display_rate, display_as_of)
  VALUES (_s1, 'a9a00000-0000-4000-8000-000000000001', 20, 'USD', 'pending', 'fake', 'ck_1',
          'card', 3, 'EG', 'explicit', 'EGP', 980, 49, CURRENT_DATE);
  PERFORM public.record_provider_charge(_s1, 'fake', 'ev_1', 'pay_1', 'ck_1', 'sub_1', 20, 'USD', now());
  _r := public.record_provider_charge(_s1, 'fake', 'ev_2', 'pay_2', NULL, 'sub_1', 20, 'USD', now() + interval '1 month');
  SELECT * INTO _p FROM public.sponsorship_payments WHERE id = (_r->>'payment_id')::uuid;
  IF _p.payer_country IS DISTINCT FROM 'EG' OR _p.payer_country_source IS DISTINCT FROM 'explicit'
     OR _p.route_method IS DISTINCT FROM 'card' OR _p.route_version IS DISTINCT FROM 3
     OR _p.display_currency IS DISTINCT FROM 'EGP' OR _p.display_amount IS DISTINCT FROM 980
     OR _p.display_rate IS DISTINCT FROM 49 THEN
    RAISE EXCEPTION 'FAIL — التحصيل اللاحق فقد أصله: %', row_to_json(_p);
  END IF;
  -- مبلغٌ غير مبلغ الأصل: الدولة والطريقة تبقيان، ولقطة العرض لا تُنسب إليه
  _r := public.record_provider_charge(_s1, 'fake', 'ev_3', 'pay_3', NULL, 'sub_1', 25, 'USD', now() + interval '2 months');
  SELECT * INTO _p FROM public.sponsorship_payments WHERE id = (_r->>'payment_id')::uuid;
  IF _p.payer_country IS DISTINCT FROM 'EG' OR _p.route_method IS DISTINCT FROM 'card' OR _p.display_currency IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — مبلغٌ آخر أخذ لقطة العرض: %', row_to_json(_p);
  END IF;
  RAISE NOTICE 'PASS — تحصيلات الكافل المسجّل اللاحقة تحمل الدولة والطريقة ولقطة العرض';

  -- كفالةٌ أصلها دعم ضيف: الأصل هو الدعم نفسه
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, type)
  VALUES ('a9a00000-0000-4000-8000-000000000002', 'a9c00000-0000-4000-8000-000000000003', 20, 'USD', 'pending_payment', 'monthly')
  RETURNING id INTO _s2;
  _gs := public.create_guest_support('in_kind', 'country', 'LK', 20, 'USD', 'LK', repeat('c1', 32), NULL);
  UPDATE public.guest_supports
     SET status = 'paid', paid_at = now(), paid_amount = 20, paid_currency = 'USD', sponsorship_id = _s2,
         payer_country = 'PK', payer_country_source = 'edge', route_method = 'wallet', route_version = 7,
         display_currency = 'PKR', display_amount = 5600, display_rate = 280, display_as_of = CURRENT_DATE
   WHERE id = _gs;
  _r := public.record_provider_charge(_s2, 'fake', 'ev_g2', 'pay_g2', NULL, 'sub_g', 20, 'USD', now());
  SELECT * INTO _p FROM public.sponsorship_payments WHERE id = (_r->>'payment_id')::uuid;
  IF _p.payer_country IS DISTINCT FROM 'PK' OR _p.payer_country_source IS DISTINCT FROM 'edge'
     OR _p.route_method IS DISTINCT FROM 'wallet' OR _p.display_currency IS DISTINCT FROM 'PKR'
     OR _p.display_amount IS DISTINCT FROM 5600 THEN
    RAISE EXCEPTION 'FAIL — تحصيل كفالة الضيف اللاحق فقد أصله: %', row_to_json(_p);
  END IF;
  -- دفعةٌ تحمل حقولها تبقى كما كُتبت
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, payer_country)
  VALUES (_s2, 'a9a00000-0000-4000-8000-000000000002', 20, 'USD', 'pending', 'fake', 'SA')
  RETURNING * INTO _p;
  IF _p.payer_country <> 'SA' OR _p.route_method IS NOT NULL THEN RAISE EXCEPTION 'FAIL — كُتب فوق حقول الدفعة'; END IF;
  RAISE NOTICE 'PASS — تحصيلات الكفالة من دعم ضيف تحمل دولته وطريقته ولقطته';
END $$;
DO $$ BEGIN RAISE NOTICE '── جميع فحوص تذكير التشغيل وأصل التحصيل اجتازت ──'; END $$;
ROLLBACK;
