-- المرحلة ٤: كفالة طفلٍ شهرية للضيف، الدفع أولاً — إثبات
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a8a00000-0000-4000-8000-000000000001', 'g1@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000002', 'g2@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000003', 'sponsor@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000004', 'g4@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000005', 'g5@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000006', 'g6@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000007', 'g7@example.test', now());
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code) VALUES
  ('a8c00000-0000-4000-8000-000000000001', 'GM-1', 'اسمٌ سرّيّ أوّل', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000002', 'GM-2', 'اسمٌ سرّيّ ثانٍ', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000003', 'GM-3', 'اسمٌ سرّيّ ثالث', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000004', 'GM-4', 'اسمٌ سرّيّ رابع', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000005', 'GM-5', 'اسمٌ سرّيّ خامس', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000006', 'GM-6', 'اسمٌ سرّيّ سادس', 100, 'USD', 'approved', now(), 'SN', 'SN'),
  ('a8c00000-0000-4000-8000-000000000007', 'GM-7', 'اسمٌ سرّيّ سابع', 100, 'USD', 'approved', now(), 'SN', 'SN');
SELECT pg_temp.tf_open('SN');

CREATE OR REPLACE FUNCTION pg_temp.claim_as(_uid TEXT, _h TEXT) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE _r JSONB;
BEGIN
  EXECUTE format('SET LOCAL request.jwt.claims = %L',
                 json_build_object('sub', _uid, 'role', 'authenticated')::text);
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  RETURN _r;
END $$;

DO $$
DECLARE
  _o1 UUID := 'a8c00000-0000-4000-8000-000000000001';
  _o2 UUID := 'a8c00000-0000-4000-8000-000000000002';
  _o3 UUID := 'a8c00000-0000-4000-8000-000000000003';
  _o4 UUID := 'a8c00000-0000-4000-8000-000000000004';
  _o5 UUID := 'a8c00000-0000-4000-8000-000000000005';
  _o6 UUID := 'a8c00000-0000-4000-8000-000000000006';
  _o7 UUID := 'a8c00000-0000-4000-8000-000000000007';
  _gx UUID;
  _ga UUID; _gb UUID; _gc UUID; _gd UUID; _r JSONB; _ok BOOLEAN; _n INTEGER; _s RECORD;
  _ha TEXT := repeat('1', 64); _hb TEXT := repeat('2', 64); _hc TEXT := repeat('3', 64);
  _hd TEXT := repeat('4', 64); _he TEXT := repeat('5', 64);
BEGIN
  -- لا ينادي البدءَ غيرُ الخادم
  _ok := false;
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM public.create_guest_child_support(_o1, 20, 'USD', repeat('9', 64));
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مجهولٌ بدأ كفالة ضيف'; END IF;

  -- ١) السباق: ضيفان على طفلٍ واحد. البدء لا يحجز، والأوّل دفعاً يحجز.
  _ga := public.create_guest_child_support(_o1, 20, 'USD', _ha, 'ip', 'SN', 'explicit');
  _gb := public.create_guest_child_support(_o1, 20, 'USD', _hb, 'ip', 'SN', 'explicit');
  _r := public.record_guest_payment(_ga, 'fake', 'ch_a', 'pay_a1', 'cus_a', 'sub_a', 'g1@example.test', 20, 'USD', now());
  IF NOT COALESCE((_r->>'reserved')::boolean, false) THEN RAISE EXCEPTION 'FAIL — لم يُحجز الطفل: %', _r; END IF;
  _r := public.record_guest_payment(_gb, 'fake', 'ch_b', 'pay_b1', 'cus_b', 'sub_b', 'g2@example.test', 20, 'USD', now());
  IF _r->>'outcome' <> 'needs_review' OR _r->>'reason' <> 'child_taken' THEN
    RAISE EXCEPTION 'FAIL — الضيف الثاني لم يُرفع للمراجعة: %', _r;
  END IF;
  SELECT * INTO _s FROM public.guest_supports WHERE id = _gb;
  IF _s.sub_stop_state <> 'pending' OR _s.reserved_until IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — اشتراك الثاني لم يُطلب إيقافه';
  END IF;
  -- والكافل المسجّل لا يتجاوز الحجز
  _ok := false;
  BEGIN
    INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status)
    VALUES ('a8a00000-0000-4000-8000-000000000003', _o1, 20, 'USD', 'pending_payment');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'child_reserved';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كفالةٌ على طفلٍ محجوز'; END IF;
  -- ولا يبدأ ضيفٌ ثالث عليه
  _ok := false;
  BEGIN PERFORM public.create_guest_child_support(_o1, 20, 'USD', repeat('8', 64));
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'child_taken';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — بدءٌ على طفلٍ محجوز'; END IF;
  RAISE NOTICE 'PASS — السباق: الأوّل دفعاً يحجز، والثاني للمراجعة بلا نقلٍ صامت، والمسجّل لا يتجاوز';

  -- ٢) ملفٌّ صار موسوماً بين البدء والدفع
  _gc := public.create_guest_child_support(_o2, 20, 'USD', _hc, 'ip', 'SN', 'explicit');
  INSERT INTO public.orphan_freezes (orphan_id, reason) VALUES (_o2, 'تحقّق');
  _r := public.record_guest_payment(_gc, 'fake', 'ch_c', 'pay_c1', 'cus_c', 'sub_c', 'g4@example.test', 20, 'USD', now());
  IF _r->>'reason' <> 'child_flagged' THEN RAISE EXCEPTION 'FAIL — ملفٌّ موسوم حُجز: %', _r; END IF;
  DELETE FROM public.orphan_freezes WHERE orphan_id = _o2;
  RAISE NOTICE 'PASS — ملفٌّ موسوم بين البدء والدفع لا يُحجز';

  -- ٥) الإيصال بلا اسمٍ ولا معرّف طفل، والرسائل بلا اسم
  _r := public.public_guest_receipt(_ga, _ha);
  IF _r ? 'orphan_id' OR _r::text LIKE '%' || _o1::text || '%' OR _r::text LIKE '%سرّيّ%'
     OR NOT (_r->>'reserved')::boolean OR _r->>'country' <> 'SN' THEN
    RAISE EXCEPTION 'FAIL — الإيصال يكشف الطفل أو لا يذكر الحجز: %', _r;
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications n
              WHERE n.entity = 'guest_support' AND n.user_id IS NULL
                AND (n.body LIKE '%سرّيّ%' OR n.title LIKE '%سرّيّ%' OR n.link LIKE '%' || _o1::text || '%')) THEN
    RAISE EXCEPTION 'FAIL — رسالةٌ تحمل الطفل';
  END IF;
  RAISE NOTICE 'PASS — لا اسم ولا معرّف طفل في الإيصال والرسائل';

  -- حجزٌ مدفوعٌ واحد لكلّ بريد
  _gd := public.create_guest_child_support(_o3, 20, 'USD', _hd, 'ip', 'SN', 'explicit');
  _r := public.record_guest_payment(_gd, 'fake', 'ch_d', 'pay_d1', 'cus_d', 'sub_d', 'g1@example.test', 20, 'USD', now());
  IF _r->>'reason' <> 'email_reservation_limit' THEN RAISE EXCEPTION 'FAIL — حجزان لبريدٍ واحد: %', _r; END IF;
  RAISE NOTICE 'PASS — حجزٌ واحد غير مطالَبٍ به لكلّ بريد';

  -- ٣) لا تحصيل ثانٍ بلا مطالبة: التذكير قبل المهلة، ثم الإيقاف عندها
  UPDATE public.guest_supports SET paid_at = now() - interval '22 days',
         claim_deadline = now() + interval '3 days' WHERE id = _ga;
  _n := public.guest_enqueue_monthly_reminders(50);
  IF _n <> 1 OR public.guest_enqueue_monthly_reminders(50) <> 0 THEN RAISE EXCEPTION 'FAIL — تذكير ما قبل الشهر الثاني: %', _n; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity_id = _ga AND user_id IS NULL) > public.guest_mail_cap() THEN
    RAISE EXCEPTION 'FAIL — تجاوز حدّ الرسائل';
  END IF;
  UPDATE public.guest_supports SET claim_deadline = now() - interval '1 minute' WHERE id = _ga;
  SELECT count(*) INTO _n FROM public.guest_subscription_stops_due(50) d WHERE d.guest_support_id = _ga;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — الاشتراك لم يُطلب إيقافه عند المهلة'; END IF;
  PERFORM public.mark_guest_subscription_stop(_ga, true, NULL);
  IF (SELECT subscription_status FROM public.guest_supports WHERE id = _ga) <> 'canceled' THEN
    RAISE EXCEPTION 'FAIL — حالة الاشتراك بعد الإيقاف';
  END IF;
  -- تحصيلٌ ثانٍ يصل رغم ذلك: إلى المراجعة لا إلى الكفالة
  _r := public.record_guest_payment(_gb, 'fake', 'ch_b', 'pay_b2', 'cus_b', 'sub_b', 'g2@example.test', 20, 'USD', now());
  IF _r->>'reason' IS DISTINCT FROM 'charge_before_claim'
     OR (SELECT status FROM public.guest_supports WHERE id = _gb) <> 'needs_review' THEN
    RAISE EXCEPTION 'FAIL — تحصيلٌ ثانٍ بلا مطالبة لم يُرفع: %', _r;
  END IF;
  RAISE NOTICE 'PASS — تذكيرٌ واحد قبل المهلة، والاشتراك يُوقف عندها، ولا تحصيل ثانٍ بلا صاحب';

  -- ٤) المطالبة بعد الإيقاف وقبل فكّ الحجز: كفالةٌ موقوفة تنتظر موافقة الاستئناف
  IF pg_temp.claim_as('a8a00000-0000-4000-8000-000000000002', _ha)->>'code' <> 'email_mismatch' THEN
    RAISE EXCEPTION 'FAIL — مطالبةٌ ببريدٍ آخر';
  END IF;
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000001', _ha);
  IF _r->>'code' <> 'resume_needed' THEN RAISE EXCEPTION 'FAIL — المطالبة قبل فكّ الحجز: %', _r; END IF;
  SELECT * INTO _s FROM public.sponsorships WHERE id = (_r->>'sponsorship_id')::uuid;
  IF _s.sponsor_id <> 'a8a00000-0000-4000-8000-000000000001' OR _s.orphan_id <> _o1
     OR _s.status <> 'paused' OR _s.amount <> 20 OR _s.currency <> 'USD' THEN
    RAISE EXCEPTION 'FAIL — الكفالة لا تطابق ما دُفع';
  END IF;
  -- الموقوفة لا تحمل الاشتراك ولا تستقبل تحصيلاً: لا شيء يُحصَّل دون موافقة.
  IF _s.provider_subscription_id IS NOT NULL OR _s.paused_until IS NOT NULL
     OR public.guest_event_route(_ga, 'pay_a2') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — كفالةٌ موقوفة تحمل اشتراكاً أو تستقبل تحصيلاً';
  END IF;
  _r := public.record_guest_payment(_ga, 'fake', 'ch_a', 'pay_a2', 'cus_a', 'sub_a', 'g1@example.test', 20, 'USD', now());
  IF _r->>'outcome' <> 'needs_review' OR _r->>'reason' <> 'charge_after_claim'
     OR EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _s.id) THEN
    RAISE EXCEPTION 'FAIL — تحصيلٌ على كفالةٍ موقوفة: %', _r;
  END IF;
  -- الاستئناف الذاتي ممنوع (ليس إيقافاً من الكافل)
  _ok := false;
  BEGIN
    EXECUTE format('SET LOCAL request.jwt.claims = %L',
                   json_build_object('sub', 'a8a00000-0000-4000-8000-000000000001', 'role', 'authenticated')::text);
    SET LOCAL ROLE authenticated;
    PERFORM public.sponsor_resume_sponsorship(_s.id);
  EXCEPTION WHEN OTHERS THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — استئنافٌ بلا اشتراكٍ جديد'; END IF;
  -- الطفل محفوظٌ حتى نهاية الحجز ثم يُفكّ، فلا يُحبس بلا نهاية
  IF public.guest_child_free(_o1) THEN RAISE EXCEPTION 'FAIL — فُكّ الطفل قبل نهاية الحجز'; END IF;
  IF public.guest_release_lapsed_resumes(50) <> 0 THEN RAISE EXCEPTION 'FAIL — فكٌّ مبكّر'; END IF;
  UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _ga;
  _n := public.guest_release_lapsed_resumes(50);
  IF _n <> 1 OR NOT public.guest_child_free(_o1)
     OR (SELECT status FROM public.sponsorships WHERE id = _s.id) <> 'cancelled' THEN
    RAISE EXCEPTION 'FAIL — الكفالة الموقوفة لم تُفكّ بعد الحجز';
  END IF;
  IF pg_temp.claim_as('a8a00000-0000-4000-8000-000000000001', _ha)->>'code' <> 'used' THEN
    RAISE EXCEPTION 'FAIL — مطالبةٌ مكرّرة';
  END IF;

  -- وبعد فكّ الحجز: دعمٌ عامّ لبلد الطفل، والطفل يعود متاحاً
  _gd := public.create_guest_child_support(_o4, 20, 'USD', _he, 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gd, 'fake', 'ch_e', 'pay_e1', 'cus_e', 'sub_e', 'g4@example.test', 20, 'USD', now());
  UPDATE public.guest_supports SET claim_deadline = now() - interval '20 days',
         reserved_until = now() - interval '1 minute' WHERE id = _gd;
  IF NOT public.guest_child_free(_o4) THEN RAISE EXCEPTION 'FAIL — الطفل لم يعد متاحاً بعد الحجز'; END IF;
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000004', _he);
  IF _r->>'code' <> 'claimed_general' THEN RAISE EXCEPTION 'FAIL — المطالبة بعد فكّ الحجز: %', _r; END IF;
  IF EXISTS (SELECT 1 FROM public.sponsorships WHERE orphan_id = _o4) THEN
    RAISE EXCEPTION 'FAIL — كفالةٌ بعد فكّ الحجز';
  END IF;
  IF (SELECT sub_stop_state FROM public.guest_supports WHERE id = _gd) <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — اشتراكٌ قائم بعد ربطٍ عامّ';
  END IF;
  -- وماله يُصرف لبلد الطفل كما قيل لصاحبه، لا لذلك الطفل، ومن مصدرٍ واحد
  _r := public.fund_source_scope('guest_support', _gd);
  IF _r->>'level' <> 'country' OR _r->>'orphan' IS NOT NULL OR NOT (_r->>'live')::boolean
     OR (public.fund_source_scope('pledge', (SELECT pledge_id FROM public.guest_supports WHERE id = _gd))
           ->>'live')::boolean THEN
    RAISE EXCEPTION 'FAIL — نطاق صرف الدعم العامّ بعد فكّ الحجز: %', _r;
  END IF;
  -- و«أين ذهب دعمك» يضعه تحت نوع تعهّده (تأهيل)، لا تحت الكفالة المادية
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, place_label, method,
    description, amount, currency, spent_on, recorded_by, status, approved_by, approved_at)
  SELECT 'guest_support', _gd, 'country', g.country_code, 'مكان الصرف', 'training', 'صرفٌ للاختبار', 5, 'USD',
         current_date, 'a8a00000-0000-4000-8000-000000000001', 'approved', 'a8a00000-0000-4000-8000-000000000002', now()
    FROM public.guest_supports g WHERE g.id = _gd;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', 'a8a00000-0000-4000-8000-000000000004', 'role', 'authenticated')::text, true);
  _r := jsonb_build_object('spent', public.my_fund_allocations()->'items', 'mine', public.my_pledges());
  PERFORM set_config('request.jwt.claims', '', true);
  IF jsonb_array_length(_r->'spent') <> 1
     OR _r->'spent'->0->>'support_kind' IS DISTINCT FROM _r->'mine'->0->>'kind'
     OR _r->'spent'->0->>'support_kind' <> 'qualification' THEN
    RAISE EXCEPTION 'FAIL — الصرف تحت غير نوع الدعم: %', _r;
  END IF;
  -- المطالبة سبقت المطابقة: الإيقاف المعلّق يُنفَّذ رغم المطالبة
  IF NOT EXISTS (SELECT 1 FROM public.guest_subscription_stops_due(50) d WHERE d.guest_support_id = _gd) THEN
    RAISE EXCEPTION 'FAIL — إيقافٌ معلّق سقط بعد المطالبة';
  END IF;
  -- وتحصيلٌ يصل قبل الإيقاف لا يضيع صامتاً
  _r := public.record_guest_payment(_gd, 'fake', 'ch_e', 'pay_e2', 'cus_e', 'sub_e', 'g4@example.test', 20, 'USD', now());
  IF _r->>'outcome' <> 'needs_review'
     OR (SELECT review_reason FROM public.guest_supports WHERE id = _gd) <> 'charge_after_claim' THEN
    RAISE EXCEPTION 'FAIL — تحصيلٌ بعد ربطٍ عامّ سُجّل إعادة: %', _r;
  END IF;
  PERFORM public.mark_guest_subscription_stop(_gd, true, NULL);
  RAISE NOTICE 'PASS — المطالبة قبل فكّ الحجز كفالةٌ موقوفة، وبعده دعمٌ عامّ لبلد الطفل';

  -- الإلغاء بلا حساب بالرمز: يفكّ الحجز ويوقف الاشتراك
  _gc := public.create_guest_child_support(_o3, 20, 'USD', repeat('6', 64), 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gc, 'fake', 'ch_f', 'pay_f1', 'cus_f', 'sub_f', 'g2b@example.test', 20, 'USD', now());
  IF public.guest_child_free(_o3) THEN RAISE EXCEPTION 'FAIL — لم يُحجز'; END IF;
  IF public.guest_cancel_monthly(_gc, repeat('7', 64))->>'code' <> 'invalid' THEN RAISE EXCEPTION 'FAIL — إلغاءٌ برمزٍ خاطئ'; END IF;
  _r := public.guest_cancel_monthly(_gc, repeat('6', 64));
  IF _r->>'code' <> 'cancelled' OR NOT public.guest_child_free(_o3)
     OR (SELECT sub_stop_state FROM public.guest_supports WHERE id = _gc) <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — الإلغاء بلا حساب: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الإلغاء بنقرةٍ بلا حساب يفكّ الحجز ويوقف المال';

  -- مطالبةٌ في المهلة والاشتراك قائم: كفالةٌ فعّالة بموعد التحصيل التالي
  _gc := public.create_guest_child_support(_o2, 30, 'USD', repeat('a', 64), 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gc, 'fake', 'ch_g', 'pay_g1', 'cus_g', 'sub_g', 'g5@example.test', 30, 'USD', now());
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000005', repeat('a', 64));
  SELECT * INTO _s FROM public.sponsorships WHERE id = (_r->>'sponsorship_id')::uuid;
  IF _r->>'code' <> 'claimed_child' OR _s.status <> 'active' OR _s.next_charge_at IS NULL
     OR _s.provider_subscription_id <> 'sub_g' OR _s.amount <> 30 THEN
    RAISE EXCEPTION 'FAIL — المطالبة في المهلة: %', _r;
  END IF;
  -- بعد المطالبة: التحصيل الجديد وحالة الاشتراك للكفالة، والدفعة الأولى للإيصال
  _r := public.record_guest_payment(_gc, 'fake', 'ch_g', 'pay_g2', 'cus_g', 'sub_g', 'g5@example.test', 30, 'USD', now());
  IF _r->>'outcome' <> 'route_sponsorship' OR (_r->>'sponsorship_id')::uuid <> _s.id THEN
    RAISE EXCEPTION 'FAIL — التحصيل بعد المطالبة لم يُوجَّه للكفالة: %', _r;
  END IF;
  IF public.record_guest_payment(_gc, 'fake', 'ch_g', 'pay_g1', 'cus_g', 'sub_g', 'g5@example.test', 30, 'USD', now())->>'outcome' <> 'replay' THEN
    RAISE EXCEPTION 'FAIL — إعادة الدفعة الأولى';
  END IF;
  _r := public.guest_subscription_event(_gc, 'canceled', 'sub_g');
  IF _r->>'outcome' <> 'routed' THEN RAISE EXCEPTION 'FAIL — إلغاء الاشتراك بعد المطالبة: %', _r; END IF;
  RAISE NOTICE 'PASS — المطالبة في المهلة تنشئ كفالةً فعّالة بما دُفع، وما بعدها يتبع الكفالة';

  -- مطالبةٌ بعد المهلة وقبل تشغيل المطابقة: كفالةٌ موقوفة بلا اشتراك، والإيقاف ينفَّذ
  _gx := public.create_guest_child_support(_o5, 20, 'USD', repeat('b', 64), 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gx, 'fake', 'ch_x', 'pay_x1', 'cus_x', 'sub_x', 'g6@example.test', 20, 'USD', now());
  UPDATE public.guest_supports SET claim_deadline = now() - interval '1 minute' WHERE id = _gx;
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000006', repeat('b', 64));
  SELECT * INTO _s FROM public.sponsorships WHERE id = (_r->>'sponsorship_id')::uuid;
  IF _r->>'code' <> 'resume_needed' OR _s.status <> 'paused' OR _s.provider_subscription_id IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM public.guest_subscription_stops_due(50) d WHERE d.guest_support_id = _gx) THEN
    RAISE EXCEPTION 'FAIL — مطالبةٌ بعد المهلة تُبقي الاشتراك حيّاً: %', _r;
  END IF;
  -- إلغاء المزوّد (أثر إيقافنا) لا يُنهي الكفالة الموقوفة قبل نهاية الحجز
  _r := public.guest_subscription_event(_gx, 'canceled', 'sub_x');
  IF (SELECT status FROM public.sponsorships WHERE id = _s.id) <> 'paused'
     OR (SELECT sub_stop_state FROM public.guest_supports WHERE id = _gx) <> 'done' THEN
    RAISE EXCEPTION 'FAIL — حدث الإلغاء على الكفالة الموقوفة: %', _r;
  END IF;
  RAISE NOTICE 'PASS — المطالبة قبل المطابقة لا تُسقط الإيقاف، والموقوفة لا تُحصَّل';

  -- ردٌّ كامل للدفعة الأولى بعد المطالبة: تنتهي الكفالة ويُلغى اشتراكها لدى المزوّد
  _gx := public.create_guest_child_support(_o6, 25, 'USD', repeat('c', 64), 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gx, 'fake', 'ch_y', 'pay_y1', 'cus_y', 'sub_y', 'g7@example.test', 25, 'USD', now());
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000007', repeat('c', 64));
  IF _r->>'code' <> 'claimed_child' THEN RAISE EXCEPTION 'FAIL — مطالبة: %', _r; END IF;
  PERFORM public.mark_guest_payment(_gx, 'refunded', NULL, 'pay_y1');
  SELECT * INTO _s FROM public.sponsorships WHERE id = (_r->>'sponsorship_id')::uuid;
  IF _s.status <> 'cancelled' OR _s.provider_cancel_state <> 'pending' OR _s.provider_cancel_mode <> 'immediate'
     OR NOT public.guest_child_free(_o6)
     OR (SELECT reviewed_at FROM public.guest_supports WHERE id = _gx) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — ردّ الدفعة الأولى بعد المطالبة أبقى الكفالة: %', row_to_json(_s);
  END IF;
  RAISE NOTICE 'PASS — ردّ الدفعة الأولى بعد المطالبة يُنهي الكفالة ويوقف الاشتراك';

  -- إلغاءٌ من المزوّد قبل المطالبة يفكّ الحجز
  _gx := public.create_guest_child_support(_o7, 20, 'USD', repeat('e', 64), 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_gx, 'fake', 'ch_z', 'pay_z1', 'cus_z', 'sub_z', 'g8@example.test', 20, 'USD', now());
  IF public.guest_child_free(_o7) THEN RAISE EXCEPTION 'FAIL — لم يُحجز'; END IF;
  PERFORM public.guest_subscription_event(_gx, 'canceled', 'sub_z');
  IF NOT public.guest_child_free(_o7) THEN RAISE EXCEPTION 'FAIL — إلغاء المزوّد لم يفكّ الحجز'; END IF;
  -- وتذكير ما قبل التحصيل لا يُرسل بعد اليوم ٢٣
  UPDATE public.guest_supports SET paid_at = now() - interval '24 days', reserved_until = now() + interval '5 days',
         claim_deadline = now() + interval '1 day' WHERE id = _gx;
  IF public.guest_enqueue_monthly_reminders(50) <> 0 THEN RAISE EXCEPTION 'FAIL — تذكيرٌ بعد اليوم ٢٣'; END IF;
  RAISE NOTICE 'PASS — إلغاء المزوّد يفكّ الحجز، ولا تذكير بعد اليوم ٢٣';

  -- السباق مع كافلٍ مسجّل: الفحص يقفل صفّ الطفل كما يقفله الحجز، وأوّل تقريرٍ لا يزاحم التذكير
  IF pg_get_functiondef('public.block_sponsorship_guest_reserved()'::regprocedure)
       !~ 'FROM public\.orphans WHERE id = NEW\.orphan_id FOR UPDATE' THEN
    RAISE EXCEPTION 'FAIL — إضافة كفالةٍ لا تقفل صفّ الطفل';
  END IF;
  IF pg_get_functiondef('public.guest_enqueue_reminders(integer)'::regprocedure) !~ 'child_monthly' THEN
    RAISE EXCEPTION 'FAIL — أوّل تقريرٍ يزاحم تذكير ما قبل التحصيل';
  END IF;
  RAISE NOTICE 'PASS — الكافل المسجّل يتسلسل مع الحجز، والتذكير قبل المال محفوظ';

  -- القديم باقٍ: create_guest_support لا يكفل طفلاً
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'orphan', _o3::text, 10, 'USD', 'SN', repeat('d', 64), NULL);
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'guest_child_not_supported'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المسار العامّ صار يكفل طفلاً'; END IF;
  RAISE NOTICE 'PASS — المسار العامّ للضيف لم يتغيّر';
END $$;
ROLLBACK;
