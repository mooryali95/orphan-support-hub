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
  -- وخبرُه باسمه، فيقرؤه من اختار الإنجليزية بلغته لا «إشعارٌ جديد».
  IF (SELECT count(*) FROM public.notifications WHERE entity = 'sponsorship_not_resumed' AND entity_id = _s.id) <> 1 THEN
    RAISE EXCEPTION 'FAIL — خبر من لم يستأنف بلا اسمه';
  END IF;
  -- وقيل له إن شهره يبقى دعماً للطفل: لا يُفتح بعدها سؤالٌ «أيُردّ أم يُرسل». فإن غادر الطفل فُتح.
  PERFORM public.charge_held_month_tick();
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s.id AND kind = 'charge_held_month') THEN
    RAISE EXCEPTION 'FAIL — وُعد بأن شهره يبقى للطفل ثم سُئل مديرٌ أيُردّ';
  END IF;
  BEGIN
    UPDATE public.orphans SET status = 'archived', exit_reason = 'other' WHERE id = _o1;
    IF NOT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s.id AND kind = 'charge_held_month' AND status = 'open') THEN
      RAISE EXCEPTION 'FAIL — غادر الطفل ولا أحد يُسأل عن شهره';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'ZZ001';
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
  END;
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
  -- إشعار الربط يفتح «أثري» حيث كفالته، و«بواباتي» تعدّها.
  IF (SELECT link FROM public.notifications WHERE entity_id = _gx AND title LIKE 'رُبطت كفالتك%') IS DISTINCT FROM '/dashboard'
     OR (public.my_workspaces()->>'sponsorships')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — بعد الربط: % / %', (SELECT link FROM public.notifications WHERE entity_id = _gx AND title LIKE 'رُبطت كفالتك%'), public.my_workspaces()->'sponsorships';
  END IF;
  -- وردُّ جزءٍ من شهره الأوّل يُقال له في حسابه، وإن ربطه برمز البريد لا بدخوله قبل الدفع.
  PERFORM public.mark_guest_payment(_gx, 'refunded', 5, 'pay_y1', 'evt_y_part', 'rf_y_part', 'USD');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _gx AND user_id = 'a8a00000-0000-4000-8000-000000000007'
                    AND title = 'رُدّ جزءٌ من دفعتك' AND body LIKE '%5.00 USD%' AND link = '/dashboard') THEN
    RAISE EXCEPTION 'FAIL — رُدّ جزءٌ من شهره الأوّل ولم يُخبر به';
  END IF;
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
-- خصمٌ زائد على بطاقة من دفع بلا حساب: بندٌ باسمه، يُعدّ مرّةً بمرجعه، ويُردّ وحده، ويبقى الشهر الأوّل لصاحبه.
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a8a00000-0000-4000-8000-000000000021', 'x1@example.test', now()), ('a8a00000-0000-4000-8000-000000000022', 'x2@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000023', 'x3@example.test', now()), ('a8a00000-0000-4000-8000-000000000029', 'x-admin@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('a8a00000-0000-4000-8000-000000000029', 'admin');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
SELECT ('a8c00000-0000-4000-8000-0000000000' || n)::uuid, 'GX-' || n, 'اسمٌ سرّيّ ' || n, 100, 'USD', 'approved', now(), 'SN', 'SN' FROM generate_series(21, 24) n;
SELECT pg_temp.tf_open('SN');
CREATE FUNCTION pg_temp.queue(_g UUID) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _r JSONB;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"a8a00000-0000-4000-8000-000000000029","role":"authenticated","aal":"aal2"}', true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO _r FROM jsonb_array_elements(public.admin_guest_review_queue()) x WHERE x->>'id' = _g::text;
  RESET ROLE;
  RETURN _r;
END $$;
CREATE FUNCTION pg_temp.inbox() RETURNS text LANGUAGE plpgsql AS $$
DECLARE _r TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"a8a00000-0000-4000-8000-000000000029","role":"authenticated","aal":"aal2"}', true);
  SET LOCAL ROLE authenticated;
  SELECT string_agg((x->>'title') || ' ' || (x->>'subtitle'), '|') INTO _r FROM jsonb_array_elements(public.admin_decision_inbox()) x WHERE x->>'kind' = 'money_issue' AND x->>'subtitle' LIKE 'خصمٌ زائد%';
  RESET ROLE;
  RETURN COALESCE(_r, '');
END $$;
DO $$
DECLARE _g UUID; _r JSONB; _q JSONB; _h TEXT; _s UUID; _m public.money_issues; _x public.guest_supports; _at TIMESTAMPTZ := now() - interval '30 days';
BEGIN
  -- ١) قبل المطالبة: مرّتان بالمرجع نفسه، ثم خصمٌ ثالث، ثم يُردّان.
  _h := repeat('1a', 32);
  _g := public.create_guest_child_support('a8c00000-0000-4000-8000-000000000021', 20, 'USD', _h, 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_1', 'cus', 'sub_x1', 'x1@example.test', 20, 'USD', _at);
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_2', 'cus', 'sub_x1', 'x1@example.test', 20, 'USD', now());
  _r := public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_2', 'cus', 'sub_x1', NULL, 20, 'USD', now());
  IF _r->>'reason' <> 'charge_before_claim' OR (SELECT charges_count FROM public.guest_supports WHERE id = _g) <> 2 THEN
    RAISE EXCEPTION 'FAIL — إعادةُ الخبر عُدّت خصماً: % %', _r, (SELECT charges_count FROM public.guest_supports WHERE id = _g); END IF;
  SELECT * INTO _m FROM public.money_issues WHERE provider = 'fake' AND provider_payment_id = 'gx1_2';
  IF NOT FOUND OR _m.kind <> 'guest_extra_charge' OR _m.amount <> 20 OR _m.currency <> 'USD' OR _m.status <> 'open'
     OR _m.detail->>'guest_support_id' <> _g::text THEN RAISE EXCEPTION 'FAIL — الخصم الزائد بلا بندٍ يسمّيه: %', row_to_json(_m); END IF;
  _q := pg_temp.queue(_g);
  IF _q#>>'{extra_charges,0,provider_payment_id}' IS DISTINCT FROM 'gx1_2' OR (_q#>>'{extra_charges,0,amount}')::numeric <> 20 THEN
    RAISE EXCEPTION 'FAIL — الطابور لا يسمّي ما يُردّ: %', _q; END IF;
  IF pg_temp.inbox() NOT LIKE '%خصمٌ زائد%20.00 USD%gx1_2%' OR pg_temp.inbox() LIKE '%سرّيّ%' THEN
    RAISE EXCEPTION 'FAIL — صندوق القرارات: %', pg_temp.inbox(); END IF;
  IF pg_temp.claim_as('a8a00000-0000-4000-8000-000000000021', _h)->>'code' <> 'not_paid' THEN RAISE EXCEPTION 'FAIL — رُبط وهو تحت النظر'; END IF;
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_3', 'cus', 'sub_x1', 'x1@example.test', 21, 'USD', now());
  -- المزوّد يعرف صاحب الردّ من بنده ولو جاء بلا مرجعنا، والردّ يُغلق بنده وحده، مرّةً بعد مرّة.
  IF public.provider_event_target('fake', NULL, 'gx1_3')->>'guest_support_id' IS DISTINCT FROM _g::text
     OR public.provider_payment_ref('fake', 'gx1_3', NULL) <> 'gx1_3' THEN RAISE EXCEPTION 'FAIL — ردٌّ لا يعرف صاحبه'; END IF;
  -- والثالث بغير مبلغ الأوّل: يُردّ ما خُصم فيه هو.
  IF (SELECT amount FROM public.money_issues WHERE provider_payment_id = 'gx1_3') IS DISTINCT FROM 21 THEN RAISE EXCEPTION 'FAIL — مبلغ الخصم الزائد'; END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded', 5, 'gx1_2', 'gxe1', 'gxr1', 'USD');
  PERFORM public.mark_guest_payment(_g, 'refunded', 5, 'gx1_2', 'gxe1b', 'gxr1', 'USD');
  IF (pg_temp.queue(_g)#>>'{extra_charges,0,amount}')::numeric <> 15 THEN RAISE EXCEPTION 'FAIL — ما بقي على ردّه: %', pg_temp.queue(_g); END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded', 15, 'gx1_2', 'gxe2', 'gxr2', 'USD');
  SELECT * INTO _x FROM public.guest_supports WHERE id = _g;
  IF (SELECT status FROM public.money_issues WHERE id = _m.id) <> 'resolved' OR _x.status <> 'needs_review' OR _x.refunded_amount <> 0
     OR EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'refund_unmatched' AND provider_payment_id = 'gx1_2') THEN
    RAISE EXCEPTION 'FAIL — ردّ الخصم الزائد: % %', _x.status, _x.refunded_amount; END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded', 21, 'gx1_3', 'gxe3', 'gxr3', 'USD');
  SELECT * INTO _x FROM public.guest_supports WHERE id = _g;
  IF _x.status <> 'paid' OR _x.review_reason IS NOT NULL OR _x.reserved_until IS DISTINCT FROM _at + interval '39 days' OR _x.sub_stop_state <> 'pending' THEN
    RAISE EXCEPTION 'FAIL — الشهر الأوّل لم يعد لصاحبه: %', row_to_json(_x); END IF;
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-000000000021', _h);
  IF _r->>'code' <> 'resume_needed' THEN RAISE EXCEPTION 'FAIL — لا يُربط بعد ردّ الزائد: %', _r; END IF;
  RAISE NOTICE 'PASS — الخصم الزائد قبل المطالبة بندٌ باسمه، يُعدّ بمرجعه، ويُردّ وحده، ويبقى الشهر الأوّل لصاحبه';

  -- ٢) بعد المطالبة ولا اشتراك تحمله الكفالة. ردٌّ وصل قبل خصمه، ونزاعٌ يُغلق البند فلا يُردّ المال مرّتين.
  _s := (_r->>'sponsorship_id')::uuid;
  PERFORM public.mark_guest_payment(_g, 'refunded', 20, 'gx1_4', 'gxe4', 'gxr4', 'USD');
  _r := public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_4', 'cus', 'sub_x1', 'x1@example.test', 20, 'USD', now());
  IF _r->>'reason' <> 'charge_after_claim' OR EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id = 'gx1_4' AND status = 'open')
     OR (SELECT count(*) FROM public.money_issues WHERE provider_payment_id = 'gx1_4') <> 2 THEN
    RAISE EXCEPTION 'FAIL — ردٌّ سبق خصمه الزائد: % %', _r, (SELECT jsonb_agg(row_to_json(m)) FROM public.money_issues m WHERE provider_payment_id = 'gx1_4'); END IF;
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x1', 'gx1_5', 'cus', 'sub_x1', 'x1@example.test', 20, 'USD', now());
  PERFORM public.mark_guest_payment(_g, 'disputed', NULL, 'gx1_5', 'gxe5', 'gxd5');
  IF (SELECT status FROM public.money_issues WHERE provider_payment_id = 'gx1_5' AND kind = 'guest_extra_charge') <> 'resolved'
     OR (SELECT status FROM public.money_issues WHERE provider_payment_id = 'gx1_5' AND kind = 'dispute_unmatched') <> 'open'
     OR (SELECT status FROM public.sponsorships WHERE id = _s) <> 'paused' THEN RAISE EXCEPTION 'FAIL — نزاعٌ على خصمٍ زائد'; END IF;
  -- ثم ردّه المزوّد كلّه بعد المنازعة، على مرّتين: عاد المال إلى صاحبه، فلا يبقى بندٌ لأحد، لا «ردٌّ بلا دفعة» ولا منازعةٌ تنتظر.
  PERFORM public.mark_guest_payment(_g, 'refunded', 8, 'gx1_5', 'gxe5b', 'gxr5b', 'USD');
  IF (SELECT status FROM public.money_issues WHERE provider_payment_id = 'gx1_5' AND kind = 'dispute_unmatched') <> 'open' THEN RAISE EXCEPTION 'FAIL — ردُّ بعضه أغلق المنازعة'; END IF;
  PERFORM public.mark_guest_payment(_g, 'refunded', 12, 'gx1_5', 'gxe5c', 'gxr5c', 'USD'); PERFORM public.mark_guest_payment(_g, 'refunded', 12, 'gx1_5', 'gxe5c', 'gxr5c', 'USD');
  IF (SELECT string_agg(kind || ' ' || status, ', ' ORDER BY kind) FROM public.money_issues WHERE provider_payment_id = 'gx1_5') IS DISTINCT FROM 'dispute_unmatched resolved, guest_extra_charge resolved'
     OR (SELECT status || ' ' || refunded_amount FROM public.guest_supports WHERE id = _g) IS DISTINCT FROM 'claimed 0.00' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ زائدٌ نُوزع ثم رُدّ: % %', (SELECT string_agg(kind || ' ' || status, ', ' ORDER BY kind) FROM public.money_issues WHERE provider_payment_id = 'gx1_5'),
      (SELECT status || ' ' || refunded_amount FROM public.guest_supports WHERE id = _g); END IF;
  RAISE NOTICE 'PASS — بعد المطالبة: ردٌّ سبق خصمه يُطبَّق عليه، والنزاع يُغلق طلب الردّ، وردُّه بعد المنازعة يُغلقها، والكفالة كما هي';

  -- ٣) رُدّ شهره الأوّل ثم خُصم ثانٍ: لا يُجاب «إعادة»، بل له بندٌ كغيره. ومن أغلق بنده مديرٌ بيده ثم وصل خبر ردّه لا يفتح بنداً جديداً.
  _h := repeat('1b', 32);
  _g := public.create_guest_child_support('a8c00000-0000-4000-8000-000000000022', 20, 'USD', _h, 'ip', 'SN', 'explicit');
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x2', 'gx2_1', 'cus', 'sub_x2', 'x2@example.test', 20, 'USD', _at);
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL, 'gx2_1', 'gxe6', 'gxr6');
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x2', 'gx2_2', 'cus', 'sub_x2', 'x2@example.test', 20, 'USD', now());
  SELECT * INTO _m FROM public.money_issues WHERE provider_payment_id = 'gx2_2';
  IF _m.kind IS DISTINCT FROM 'guest_extra_charge' OR (SELECT status FROM public.guest_supports WHERE id = _g) <> 'refunded' THEN
    RAISE EXCEPTION 'FAIL — خصمٌ بعد ردّ الأوّل ضاع: %', row_to_json(_m); END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"a8a00000-0000-4000-8000-000000000029","role":"authenticated","aal":"aal2"}', true);
  SET LOCAL ROLE authenticated;
  PERFORM public.admin_resolve_money_issue(_m.id, 'رددتها من لوحة المزوّد');
  RESET ROLE;
  PERFORM public.mark_guest_payment(_g, 'refunded', 20, 'gx2_2', 'gxe7', 'gxr7', 'USD');
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE provider_payment_id = 'gx2_2' AND status = 'open') THEN
    RAISE EXCEPTION 'FAIL — خبرُ ردٍّ أُغلق بنده بيد مدير فتح بنداً آخر'; END IF;
  RAISE NOTICE 'PASS — خصمٌ بعد ردّ الشهر الأوّل له بندُه، وما أغلقه مديرٌ بيده لا يُفتح بوصول خبره';

  -- ٤) ألغى الضيف كفالته: ردُّ خصمٍ زائدٍ بعدها لا يحجز له الطفل من جديد، ألغى قبل وصول خبر الخصم أو وهو تحت النظر.
  FOR _r IN SELECT to_jsonb(x) FROM (VALUES (23, 'قبل الخبر'), (24, 'بعده')) x(n, how) LOOP
    _h := repeat('1' || right(_r->>'n', 1), 32);
    _g := public.create_guest_child_support(('a8c00000-0000-4000-8000-0000000000' || (_r->>'n'))::uuid, 20, 'USD', _h, 'ip', 'SN', 'explicit');
    PERFORM public.record_guest_payment(_g, 'fake', 'ch_c' || (_r->>'n'), 'gc_a' || (_r->>'n'), 'cus', 'sub_c' || (_r->>'n'), 'c' || (_r->>'n') || '@example.test', 20, 'USD', _at);
    IF _r->>'how' = 'قبل الخبر' AND public.guest_cancel_monthly(_g, _h)->>'code' <> 'cancelled' THEN RAISE EXCEPTION 'FAIL — لم يُلغَ'; END IF;
    PERFORM public.record_guest_payment(_g, 'fake', 'ch_c' || (_r->>'n'), 'gc_b' || (_r->>'n'), 'cus', 'sub_c' || (_r->>'n'), NULL, 20, 'USD', now());
    IF _r->>'how' = 'بعده' AND public.guest_cancel_monthly(_g, _h)->>'code' <> 'cancelled' THEN RAISE EXCEPTION 'FAIL — لم يُلغَ وهو تحت النظر'; END IF;
    PERFORM public.mark_guest_payment(_g, 'refunded', 20, 'gc_b' || (_r->>'n'), 'gce' || (_r->>'n'), 'gcr' || (_r->>'n'), 'USD');
    SELECT * INTO _x FROM public.guest_supports WHERE id = _g;
    IF _x.status <> 'paid' OR _x.reserved_until IS NOT NULL OR NOT public.guest_child_free(_x.orphan_id) THEN
      RAISE EXCEPTION 'FAIL — ألغى % فعاد الحجز: % %', _r->>'how', _x.status, _x.reserved_until; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — من ألغى لا يُحجز له الطفل من جديد حين يُردّ خصمُه الزائد';

  -- ٥) دعمٌ لمرّةٍ واحدة: مرجعٌ آخر عليه مالٌ آخر، لا إعادة.
  _g := public.create_guest_support('in_kind', 'country', 'SN', 25, 'USD', 'SN', repeat('1c', 32));
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x3', 'gx3_1', 'cus', NULL, 'x3@example.test', 25, 'USD', now());
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x3', 'gx3_1', 'cus', NULL, 'x3@example.test', 25, 'USD', now());
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE detail->>'guest_support_id' = _g::text) THEN RAISE EXCEPTION 'FAIL — إعادةٌ صارت بنداً'; END IF;
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_x3', 'gx3_2', 'cus', NULL, 'x3@example.test', 25, 'USD', now());
  IF (SELECT status FROM public.guest_supports WHERE id = _g) <> 'paid' OR pg_temp.queue(_g)#>>'{extra_charges,0,provider_payment_id}' IS DISTINCT FROM 'gx3_2' THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ ثانية على دعمٍ لمرّةٍ واحدة: %', pg_temp.queue(_g); END IF;
  RAISE NOTICE 'PASS — دفعةٌ ثانية على دعمٍ لمرّةٍ واحدة بندٌ يُردّ، والدعم الأوّل كما هو';
END $$;

-- ضيفٌ دفع بعملةٍ غير عملة حاجة الطفل: 500 جنيه لا تُقرأ 500 دولار.
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a8a00000-0000-4000-8000-000000000031', 'c1@example.test', now()), ('a8a00000-0000-4000-8000-000000000032', 'c2@example.test', now()),
  ('a8a00000-0000-4000-8000-000000000033', 'c3@example.test', now());
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
SELECT ('a8c00000-0000-4000-8000-0000000000' || n)::uuid, 'GY-' || n, 'اسمٌ سرّيّ ' || n, 50, 'USD', 'approved', now(), 'SN', 'SN' FROM generate_series(31, 33) n;
SELECT pg_temp.tf_open('SN');
INSERT INTO public.fx_rates (base, quote, rate, as_of, source) VALUES ('USD', 'EGP', 50, '2026-12-01', 'اختبار');
CREATE FUNCTION pg_temp.guest_in(_n INT, _amount NUMERIC, _cur TEXT) RETURNS public.sponsorships LANGUAGE plpgsql AS $$
DECLARE _g UUID; _s public.sponsorships; _r JSONB;
BEGIN
  _g := public.create_guest_child_support(('a8c00000-0000-4000-8000-0000000000' || _n)::uuid, 20, 'USD', repeat('dc' || _n, 16), 'ip', 'SN', 'explicit');
  UPDATE public.guest_supports SET amount = _amount, currency = _cur WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_c' || _n, 'cur_' || _n, 'cus', 'sub_c' || _n, 'c' || (_n - 30) || '@example.test', _amount, _cur, now());
  _r := pg_temp.claim_as('a8a00000-0000-4000-8000-0000000000' || _n, repeat('dc' || _n, 16));
  SELECT * INTO _s FROM public.sponsorships WHERE id = (_r->>'sponsorship_id')::uuid;
  IF _r->>'code' <> 'claimed_child' THEN RAISE EXCEPTION 'FAIL — مطالبة: %', _r; END IF;
  RETURN _s;
END $$;
DO $$
DECLARE _s public.sponsorships; _o public.orphans; _r JSONB; _p RECORD;
BEGIN
  _s := pg_temp.guest_in(31, 500, 'EGP');
  SELECT * INTO _o FROM public.orphans WHERE id = _s.orphan_id;
  IF (_s.amount, _s.currency, _s.charge_amount, _s.charge_currency, _s.fx_rate) IS DISTINCT FROM (10.00::numeric, 'USD', 500::numeric, 'EGP', 50::numeric) THEN
    RAISE EXCEPTION 'FAIL — ما يُقيَّد لحاجة الطفل: %', row_to_json(_s); END IF;
  IF _o.funded_monthly <> 10 OR _o.status <> 'approved' THEN RAISE EXCEPTION 'FAIL — 500 جنيه مموَّلٌ % وحالته %', _o.funded_monthly, _o.status; END IF;
  -- والتجديد بما اتُّفق عليه لا بالمقيَّد: لا بند ولا رفض.
  _r := public.record_provider_charge(_s.id, 'fake', 'ev_c31', 'cur_31b', NULL, _s.provider_subscription_id, 500, 'EGP', now() + interval '1 month');
  SELECT * INTO _p FROM public.sponsorship_payments WHERE provider_payment_id = 'cur_31b';
  IF _r->>'outcome' <> 'recorded' OR _p.credited_amount <> 10 OR EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _s.id) THEN
    RAISE EXCEPTION 'FAIL — التجديد بعملته: % %', _r, row_to_json(_p); END IF;
  -- كفالةٌ كاملة بعد التحويل تُغطّي، فلا يُطلب كافلٌ ثانٍ.
  _s := pg_temp.guest_in(32, 2500, 'EGP');
  IF (SELECT status FROM public.orphans WHERE id = _s.orphan_id) <> 'fully_sponsored' THEN RAISE EXCEPTION 'FAIL — 2500 جنيه لم تُغطِّ 50 دولاراً'; END IF;
  -- لا سعر لها: تبقى بعملتها، ولا تدخل في المموَّل، وتقولها صفحة الطفل عند الإدارة بجانبه.
  _s := pg_temp.guest_in(33, 30000, 'XOF');
  SELECT * INTO _o FROM public.orphans WHERE id = _s.orphan_id;
  PERFORM set_config('request.jwt.claims', '{"sub":"a8a00000-0000-4000-8000-000000000029","role":"authenticated","aal":"aal2"}', true);
  SET LOCAL ROLE authenticated;
  _r := public.admin_child_overview(_o.id);
  RESET ROLE;
  IF (_s.amount, _s.currency, _s.charge_currency) IS DISTINCT FROM (30000::numeric, 'XOF', NULL) OR _o.funded_monthly <> 0 OR _o.status <> 'approved'
     OR _s.exceeds_gap OR _r->'funded_other' <> '[{"currency": "XOF", "amount": 30000}]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — ما لا سعر له: % % % %', row_to_json(_s), _o.funded_monthly, _o.status, _r->'funded_other'; END IF;
  -- وغيّر مديرٌ عملة الملف: ما موّلته العملة السابقة لا يُقرأ بالجديدة.
  UPDATE public.orphans SET currency = 'XOF', monthly_need = 30000 WHERE id = _o.id;
  SELECT * INTO _o FROM public.orphans WHERE id = _o.id;
  IF _o.funded_monthly <> 30000 OR _o.status <> 'fully_sponsored' THEN RAISE EXCEPTION 'FAIL — عملة الملف تغيّرت والمموَّل كما كان: % %', _o.funded_monthly, _o.status; END IF;
  RAISE NOTICE 'PASS — كفالة الضيف بعملةٍ أخرى تُقيَّد بعملة حاجة الطفل بسعرها، وما لا سعر له يُقال بجانب المموَّل لا فيه';
END $$;
ROLLBACK;
