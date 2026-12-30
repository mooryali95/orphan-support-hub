-- =====================================================================
-- سجلّ الكفالة وإصلاحات صفحة الطفل — إثبات
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'lg-admin@example.test', '{}'::jsonb),
  ('f1000000-0000-4000-8000-000000000002', 'lg-org@example.test', '{"role":"care_org"}'::jsonb),
  ('f1000000-0000-4000-8000-000000000003', 'lg-sponsor@example.test', '{}'::jsonb),
  ('f1000000-0000-4000-8000-000000000004', 'lg-stranger@example.test', '{}'::jsonb),
  ('f1000000-0000-4000-8000-000000000005', 'lg-viewer@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('f1000000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('f2000000-0000-4000-8000-00000000000a', 'f1000000-0000-4000-8000-000000000002', 'جهة السجلّ', 'approved');

-- طفلٌ وحيدٌ في حشده (نادر)، وستةٌ في حشدٍ واحد (آمن).
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, country, region, city, gender,
                            birth_date, education_stage, monthly_need, status, approved_at)
SELECT ('f3000000-0000-4000-8000-00000000000' || i)::uuid, 'LG-' || i, 'طفل ' || i,
       'f2000000-0000-4000-8000-00000000000a', 'f1000000-0000-4000-8000-000000000002',
       'ألبانيا', CASE WHEN i = 0 THEN 'منطقة نادرة' ELSE 'تيرانا' END, 'مدينة', 'male',
       (now() - interval '8 years')::date, 'ابتدائي', 100, 'approved', now()
  FROM generate_series(0, 6) i;
INSERT INTO public.orphan_private (orphan_id, full_name)
VALUES ('f3000000-0000-4000-8000-000000000001', 'الاسم الحقيقي');

DO $$
DECLARE _j JSONB; _r UUID;
BEGIN
  -- ٣) الحشد
  SET LOCAL ROLE anon;
  _j := public.orphan_view('f3000000-0000-4000-8000-000000000000');
  RESET ROLE;
  IF _j->>'region' IS NOT NULL OR _j->>'education_stage' IS NOT NULL OR NOT (_j->>'cohort_small')::boolean THEN
    RAISE EXCEPTION 'FAIL — الطفل النادر كُشفت منطقته: %', _j;
  END IF;
  SET LOCAL ROLE anon;
  _j := public.list_orphan_cards(_search := 'LG-0');
  RESET ROLE;
  IF _j->'rows'->0->>'region' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — بطاقة الدليل كشفت المنطقة النادرة';
  END IF;
  SET LOCAL ROLE anon;
  _j := public.list_orphan_cards(_region := 'منطقة نادرة');
  RESET ROLE;
  IF (_j->>'total')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — الفلترة بالمنطقة النادرة تُرجع الطفل';
  END IF;
  SET LOCAL ROLE anon;
  _j := public.orphan_view('f3000000-0000-4000-8000-000000000001');
  RESET ROLE;
  IF _j->>'region' IS DISTINCT FROM 'تيرانا' THEN
    RAISE EXCEPTION 'FAIL — حُجبت منطقةٌ في حشدٍ آمن';
  END IF;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}';
  _j := public.orphan_view('f3000000-0000-4000-8000-000000000000');
  RESET ROLE;
  IF _j->>'region' IS DISTINCT FROM 'منطقة نادرة' THEN
    RAISE EXCEPTION 'FAIL — دائرة الطفل لا ترى منطقته';
  END IF;
  RAISE NOTICE 'PASS — الصفات النادرة تُحجب عن العموم وتبقى للدائرة';

  -- ١) الهوية
  INSERT INTO public.orphan_access_requests (id, orphan_id, requester_id, reason)
  VALUES ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001',
          'f1000000-0000-4000-8000-000000000005', 'طلب اطّلاع لإثبات نطاق الهوية.');
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}';
  PERFORM public.decide_orphan_access('f4000000-0000-4000-8000-000000000001', 'approved', ARRAY['identity'], NULL, 30);
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000005","role":"authenticated"}';
  _j := public.orphan_view('f3000000-0000-4000-8000-000000000001');
  RESET ROLE;
  IF _j->'detail'->>'real_name' IS DISTINCT FROM 'الاسم الحقيقي' THEN
    RAISE EXCEPTION 'FAIL — نطاق الهوية لا يكشف الاسم الحقيقي: %', _j->'detail';
  END IF;
  RAISE NOTICE 'PASS — نطاق الهوية يكشف الاسم الحقيقي فعلاً';
END $$;

-- ٢) الرسالة
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at, message)
VALUES ('f5000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003',
        'f3000000-0000-4000-8000-000000000001', 40, 'EUR', 'active', now() - interval '2 months',
        'أدعو لك بالتوفيق');

DO $$
DECLARE _j JSONB; _ok BOOLEAN;
BEGIN
  IF (SELECT message_status FROM public.sponsorships WHERE id = 'f5000000-0000-4000-8000-000000000001') <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — الرسالة لم تُعلَّق للمراجعة';
  END IF;
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}';
  UPDATE public.sponsorships SET message_status = 'approved' WHERE id = 'f5000000-0000-4000-8000-000000000001';
  RESET ROLE;
  IF (SELECT message_status FROM public.sponsorships WHERE id = 'f5000000-0000-4000-8000-000000000001') <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — الكافل اعتمد رسالته بنفسه';
  END IF;

  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}';
    PERFORM public.moderate_sponsor_message('f5000000-0000-4000-8000-000000000001', true);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غريبٌ راجع الرسالة'; END IF;

  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}';
  _j := public.sponsor_messages_for_review();
  IF jsonb_array_length(_j) <> 1 THEN RESET ROLE; RAISE EXCEPTION 'FAIL — الجهة لا ترى ما ينتظرها'; END IF;
  PERFORM public.moderate_sponsor_message('f5000000-0000-4000-8000-000000000001', true);
  _j := public.orphan_messages('f3000000-0000-4000-8000-000000000001');
  RESET ROLE;
  IF jsonb_array_length(_j) <> 1 OR _j::text LIKE '%lg-sponsor%' THEN
    RAISE EXCEPTION 'FAIL — الرسالة المعتمدة لم تصل أو كشفت الكافل: %', _j;
  END IF;
  RAISE NOTICE 'PASS — رسالة الكافل تمرّ على الدائرة وتصل بلا اسمه، ولا يعتمدها بنفسه';
END $$;

-- ٤) السجلّ
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, paid_at, period_start)
VALUES ('f5000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003', 40, 'EUR', 'paid',
        now() - interval '1 month', date_trunc('month', now() - interval '1 month')::date);
-- أُرسلت ووصلت. ولكافلٍ آخر للطفل نفسه دفعةٌ في الشهر نفسه لم تُرسل.
SELECT pg_temp.tf_sent(p.id, 'delivered', current_date - 3, 'f6000000-0000-4000-8000-000000000001')
  FROM public.sponsorship_payments p WHERE p.sponsorship_id = 'f5000000-0000-4000-8000-000000000001';

DO $$
DECLARE _j JSONB; _ok BOOLEAN; _m JSONB;
BEGIN
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}';
    PERFORM public.sponsorship_ledger('f5000000-0000-4000-8000-000000000001');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غريبٌ قرأ سجلّ كفالة'; END IF;

  -- الدولة لم تُفتح بعد: المدفوع مدفوع، ولا يُقال للكافل شيءٌ عن الإرسال ولا الوصول.
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}';
  _j := public.sponsorship_ledger('f5000000-0000-4000-8000-000000000001');
  RESET ROLE;
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x
   WHERE x->>'month' = to_char(now() - interval '1 month', 'YYYY-MM');
  IF (_m->>'paid')::numeric <> 40 OR _m->'delivery_status' <> 'null'::jsonb
     OR _m->'payments'->0->>'transfer' <> 'none' OR _m->'payments'->0->'sent_on' <> 'null'::jsonb
     OR (_j->>'country_open')::boolean OR (_j->'totals'->>'months_delivered')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — السجلّ قال شيئاً عن التحويل قبل فتح الدولة: %', _m;
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications
              WHERE user_id = 'f1000000-0000-4000-8000-000000000003' AND title = 'وصلت كفالة الشهر') THEN
    RAISE EXCEPTION 'FAIL — أُبلغ الكافل بوصولٍ قبل فتح الدولة';
  END IF;
  IF jsonb_array_length(_j->'months') <> 4 OR NOT (_j->'months'->0->>'upcoming')::boolean THEN
    RAISE EXCEPTION 'FAIL — الجدول لا يمتدّ من البدء إلى الشهر القادم: %', _j->'months';
  END IF;
  RAISE NOTICE 'PASS — قبل فتح الدولة: مدفوعٌ ولا كلمة عن إرسالٍ أو وصول، ولا إخطار';

  -- وحين تُفتح: يقرأ صفّ دفعته هو، بلا مسار الإيصال.
  CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean
    LANGUAGE sql STABLE SET search_path = public AS 'SELECT true';
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}';
  _j := public.sponsorship_ledger('f5000000-0000-4000-8000-000000000001');
  RESET ROLE;
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x
   WHERE x->>'month' = to_char(now() - interval '1 month', 'YYYY-MM');
  IF _m->>'delivery_status' <> 'delivered' OR _m->'payments'->0->>'transfer' <> 'delivered'
     OR (_m->>'delivered_at')::date <> current_date - 3 OR _j::text LIKE '%slip%' THEN
    RAISE EXCEPTION 'FAIL — الجدول لا يعكس وصول دفعته أو كشف إيصالها: %', _m;
  END IF;
  -- دفعةٌ ثانية في الشهر نفسه لم تُرسل: الشهر لم يصل كلّه، فلا يقول «وصل».
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, paid_at, period_start)
  VALUES ('f5000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003', 40, 'EUR', 'paid',
          now() - interval '1 month', date_trunc('month', now() - interval '1 month')::date);
  IF (SELECT t.status FROM public.sponsorship_month_transfer('f5000000-0000-4000-8000-000000000001',
        date_trunc('month', now() - interval '1 month')::date) t) <> 'transferred' THEN
    RAISE EXCEPTION 'FAIL — شهرٌ فيه دفعةٌ لم تُرسل قال «وصل»';
  END IF;
  -- وردّ الأولى كلّها بعد وصولها لا يجعل الثانية واصلة.
  UPDATE public.sponsorship_payments SET status = 'refunded', refunded_amount = amount
   WHERE id = (SELECT payment_id FROM public.disbursements WHERE id = 'f6000000-0000-4000-8000-000000000001');
  IF (SELECT t.status FROM public.sponsorship_month_transfer('f5000000-0000-4000-8000-000000000001',
        date_trunc('month', now() - interval '1 month')::date) t) <> 'transferred' THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ مردودة غطّت دفعةً لم تُرسل';
  END IF;
  -- كافلٌ آخر للطفل نفسه، دفعته لم تُرسل: لا يرى وصول دفعة غيره.
  PERFORM pg_temp.tf_paid('f3000000-0000-4000-8000-000000000001', 40, 'EUR',
                          (now() - interval '1 month')::date, 'f1000000-0000-4000-8000-000000000004');
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}';
  _j := public.sponsorship_ledger((SELECT id FROM public.sponsorships
                                    WHERE sponsor_id = 'f1000000-0000-4000-8000-000000000004' LIMIT 1));
  RESET ROLE;
  IF _j::text LIKE '%delivered"%' AND EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'months') x
                                               WHERE x->>'delivery_status' IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — كافلٌ رأى وصول دفعة كافلٍ آخر للطفل نفسه: %', _j->'months';
  END IF;
  RAISE NOTICE 'PASS — الجدول بعد الفتح: دفعةً دفعة، ولا يرى كافلٌ وصول غيره، ولا مستند';
END $$;

-- خصمُ آخر أيّام الشهر يُقيَّد للشهر الذي يليه، وقد تنتهي الكفالة قبل أن يدخل: شهرُه يظهر بمبلغه وما رُدّ منه،
-- ومجموعُ الشهور هو المجموع. تاريخُه مكتوبٌ لا يُحسب من اليوم، فيُفحص في كلّ يومٍ لا في آخر الشهر وحده.
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at, ended_at)
VALUES ('f5000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000003',
        'f3000000-0000-4000-8000-000000000002', 40, 'EUR', 'cancelled', now() - interval '1 month', now());
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, refunded_amount, currency, status, paid_at, period_start)
VALUES ('f5000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000003', 40, 0, 'EUR', 'paid',
        now() - interval '1 month', date_trunc('month', public.transfer_today() - interval '1 month')::date),
       ('f5000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000003', 40, 15, 'EUR', 'paid',
        now() - interval '1 hour', (date_trunc('month', public.transfer_today()) + interval '1 month')::date);
DO $$
DECLARE _j JSONB; _m JSONB; _next TEXT := to_char(date_trunc('month', public.transfer_today()) + interval '1 month', 'YYYY-MM');
BEGIN
  SET LOCAL ROLE authenticated;
  SET LOCAL request.jwt.claims = '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}';
  _j := public.sponsorship_ledger('f5000000-0000-4000-8000-000000000002');
  RESET ROLE;
  SELECT x INTO _m FROM jsonb_array_elements(_j->'months') x WHERE x->>'month' = _next;
  IF _m IS NULL THEN RAISE EXCEPTION 'FAIL — كفالةٌ انتهت سقط من سجلّها شهرٌ دُفع بعد شهر نهايتها: %', _j->'months'; END IF;
  IF (_m->>'paid')::numeric <> 40 OR (_m->>'net')::numeric <> 25 OR (_m->>'refunded_amount')::numeric <> 15
     OR jsonb_array_length(_m->'payments') <> 1 OR _m->>'receipt' IS NULL THEN
    RAISE EXCEPTION 'FAIL — الشهر المدفوع بعد النهاية بغير مبلغه أو بلا إيصال: %', _m;
  END IF;
  -- انتهت: لا «مستحَقّ قادم» فيها.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'months') x WHERE (x->>'upcoming')::boolean) THEN
    RAISE EXCEPTION 'FAIL — كفالةٌ انتهت تنتظر شهراً قادماً: %', _j->'months';
  END IF;
  IF (SELECT sum((x->>'net')::numeric) FROM jsonb_array_elements(_j->'months') x) IS DISTINCT FROM (_j->'totals'->>'paid')::numeric
     OR (_j->'totals'->>'paid')::numeric <> 65 OR (_j->'totals'->>'months_paid')::int <> 2 THEN
    RAISE EXCEPTION 'FAIL — مجموع الشهور غير المجموع: % %', _j->'totals', _j->'months';
  END IF;
  -- ولا يُزاد شهرٌ لم يُدفع فيه شيء: من النهاية إلى آخر شهرٍ دُفع وحده.
  IF _j->'months'->0->>'month' <> _next THEN RAISE EXCEPTION 'FAIL — السجلّ يمتدّ بعد آخر ما دُفع: %', _j->'months'; END IF;
  RAISE NOTICE 'PASS — شهرٌ دُفع قبل أن يدخل وانتهت كفالته: يظهر بمبلغه وإيصاله، ومجموع الشهور هو المجموع';
END $$;

-- الاسم من إعدادٍ واحد: تغييره يغيّر رسالة الترحيب.
UPDATE public.platform_settings SET brand_name = 'اسمٌ تجريبي' WHERE id;
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES ('f1000000-0000-4000-8000-000000000009', 'lg-new@example.test', '{}'::jsonb);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                  WHERE user_id = 'f1000000-0000-4000-8000-000000000009'
                    AND title = 'أهلاً بك في اسمٌ تجريبي') THEN
    RAISE EXCEPTION 'FAIL — الترحيب لا يتبع اسم المنصّة: %',
      (SELECT title FROM public.notifications WHERE user_id = 'f1000000-0000-4000-8000-000000000009');
  END IF;
  RAISE NOTICE 'PASS — رسالة الترحيب تتبع اسم المنصّة من الإعداد';
END $$;

DO $$ BEGIN RAISE NOTICE '── جميع فحوص السجلّ اجتازت ──'; END $$;
ROLLBACK;
