-- =====================================================================
-- ما لا يُقال لأحد، وضيفٌ يحفظ طفله — إثبات (20261230430000)
-- =====================================================================
-- SL-1 ضيفٌ دفع أوّل شهر، على ملفّ طفله مانعٌ ساعةَ الربط أو لا شيء: جوابٌ واحد، والكفالة جاريةٌ كغيرها. ومن ربط بعد مهلته
--      تنتظره كفالته إلى نهاية الحجز، ويتابعها باشتراكٍ جديد. وحياتُها كلّها بخطواتٍ عشوائيةٍ مبذورة: ما يراه وما يُكتب له وما
--      لدى المزوّد وما دُفع يتّفق بعد كلّ خطوة. وحدها: `SET sl.first = 17; SET sl.lives = 1;` ثم `\i` هذا الملفّ.
-- SL-2 طفلٌ عليه إيقافُ حماية لا يخرج بلا مسؤول حماية، ولا يعرف صاحب الجهة لماذا رُفض طلبه.
-- SL-3 من جمّد لا يُستخرج من بصمة سطره.
-- SL-4 مفتاحٌ خارجي لا يعرف أن ملفّاً مجمَّد، وما أرسله يُقيَّم بعد رفع التجميد.
-- SL-5 لا أحد يقدّر عدد البلاغات ولا الملفّات المجمَّدة.
-- SL-6 مواعيد التذاكر لوقتٍ لا يُحسب، والدولة برمزها في المقاييس والتحليلات.
-- SL-7 قائمةٌ تُقرأ مرّتين بترتيبٍ واحد.
-- SL-8 من كتب من /contact وحده يُعثر عليه ويُعرض، والعنوان الواحد معلَّم بلا دمج، والبلاغ وحده لا يُعثر عليه.
-- SL-9 كلُّ حالٍ لكفالة، وما تقبله القاعدة من صاحبها فيها: الجدول الذي تُفحص به صفحة إدارتها.
-- SL-10 صفحةُ دفعٍ أغلقناها أو انقضت ليست دفعاً تعذّر، والرفضُ رفض، وإيصالٌ صدر لا تتغيّر بصمته.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: أُريد % وجاء %', _label, _want, _got; END IF; END $$;
SAVEPOINT sl;

-- ---------------------------------------------------------------- SL-1
CREATE TEMP TABLE sl_causes (name TEXT PRIMARY KEY, put TEXT NOT NULL, lift TEXT NOT NULL);
INSERT INTO sl_causes VALUES
  ('تجميد مراجعة', $q$ INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) VALUES (pg_temp.child(1), 'سبب', 'review', pg_temp.who('officer')) $q$,
   'DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1)'),
  ('تجميد وثائق', $q$ INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) VALUES (pg_temp.child(1), 'سبب', 'documents', pg_temp.who('officer')) $q$,
   'DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1)'),
  ('تجميد حماية', $q$ INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) VALUES (pg_temp.child(1), 'سبب', 'safeguarding', pg_temp.who('officer')) $q$,
   'DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1)'),
  ('تعارض مفتوح', $q$ INSERT INTO public.data_conflicts (orphan_id, field, kind, risk) VALUES (pg_temp.child(1), 'birth_date', 'disagreement', 'critical') $q$,
   $q$ UPDATE public.data_conflicts SET status = 'resolved', resolution = 'kept', resolved_at = now() WHERE orphan_id = pg_temp.child(1) $q$),
  ('تنبيه حرج', $q$ INSERT INTO public.data_alerts (orphan_id, field, code, severity) VALUES (pg_temp.child(1), 'birth_date', 'age_shift', 'critical') $q$,
   $q$ UPDATE public.data_alerts SET status = 'false_positive', resolved_at = now() WHERE orphan_id = pg_temp.child(1) $q$),
  ('حجز على الطفل', $q$ INSERT INTO public.transfer_exclusions (orphan_id, reason, note, created_by) VALUES (pg_temp.child(1), 'amount', 'نراجع سطراً', pg_temp.who('approver')) $q$,
   $q$ UPDATE public.transfer_exclusions SET lifted_at = now(), lifted_by = pg_temp.who('decider'), lift_reason = 'الكشف سليم' WHERE orphan_id = pg_temp.child(1) AND lifted_at IS NULL $q$),
  ('حجز على الجهة', $q$ INSERT INTO public.transfer_exclusions (org_id, reason, note, created_by) VALUES (pg_temp.org_a(), 'amount', 'نراجع سطراً', pg_temp.who('approver')) $q$,
   $q$ UPDATE public.transfer_exclusions SET lifted_at = now(), lifted_by = pg_temp.who('decider'), lift_reason = 'الكشف سليم' WHERE org_id = pg_temp.org_a() AND lifted_at IS NULL $q$),
  ('ملفٌّ أُعيد إلى المراجعة', $q$ UPDATE public.orphans SET status = 'submitted' WHERE id = pg_temp.child(1) $q$,
   $q$ UPDATE public.orphans SET status = 'approved' WHERE id = pg_temp.child(1) $q$),
  ('طوارئ في بلده', $q$ UPDATE public.countries SET status = 'emergency' WHERE code = 'LK' $q$,
   $q$ UPDATE public.countries SET status = 'active' WHERE code = 'LK' $q$),
  ('لا شيء', 'SELECT 1', 'SELECT 1');

-- ما يراه صاحب الحساب بعد خطوة، بلا معرّفاتٍ ولا أوقات: جوابُ الربط وحالُ كفالته وكلّ إشعارٍ وصله.
CREATE FUNCTION pg_temp.seen_by(_user UUID, _answer JSONB) RETURNS text LANGUAGE sql AS $$
  SELECT regexp_replace(concat_ws(' | ', _answer->>'ok', _answer->>'code',
    (SELECT string_agg(concat_ws('/', s.type, s.status, s.end_reason, s.provider_subscription_id, s.amount, s.currency), ',' ORDER BY s.type, s.status)
       FROM public.sponsorships s WHERE s.sponsor_id = _user),
    (SELECT concat_ws('/', g.status, g.sub_stop_state, g.reserved_until > now(), g.pledge_id IS NULL) FROM public.guest_supports g WHERE g.claimed_by = _user),
    (SELECT string_agg(concat_ws('/', n.kind, n.entity, n.title, n.body), ',' ORDER BY n.kind, n.entity, n.title) FROM public.notifications n WHERE n.user_id = _user),
    pg_temp.as_user('sponsor', 'my_giving_state()')::text),
    '[0-9a-f]{8}-[0-9a-f-]{27}', 'م', 'g') $$;

-- ما يقع لخصم كفالةٍ على طفلٍ عليه `_cause`، ساعةً بعد ساعة: قبل موعده بيومين، ثم رُفع المانع، ثم ضغط صاحبها «تابع الكفالة».
CREATE FUNCTION pg_temp.charge_story(_cause sl_causes, _sp UUID) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _out TEXT[] := '{}'; _r RECORD; _i INTEGER; _j JSONB;
BEGIN
  UPDATE public.sponsorship_billing SET next_charge_on = now() + interval '2 days' WHERE sponsorship_id = _sp;
  FOR _i IN 1..2 LOOP
    PERFORM public.transfer_charge_stop_tick();
    FOR _r IN SELECT * FROM public.charge_pauses_due() LOOP PERFORM public.mark_charge_pause_result(_r.stop_id, _r.action, 'ok'); END LOOP;
    PERFORM public.charge_held_month_tick();
    _out := _out || concat_ws('/', (SELECT s.status || ' ' || COALESCE(s.provider_subscription_id, 'بلا اشتراك') FROM public.sponsorships s WHERE s.id = _sp),
      (SELECT x->>'charge' FROM jsonb_array_elements(pg_temp.as_user('sponsor', 'my_giving_state()')->'sponsorships') x WHERE x->>'id' = _sp::text));
    IF _i = 1 THEN EXECUTE _cause.lift; END IF;
  END LOOP;
  _j := public.charge_resume_begin(_sp, pg_temp.who('sponsor'));
  IF (_j->>'ok')::boolean THEN PERFORM public.mark_charge_pause_result((_j->>'stop')::uuid, 'resume', 'ok'); END IF;
  RETURN array_to_string(_out || (SELECT s.status::text FROM public.sponsorships s WHERE s.id = _sp), ' ثم ');
END $$;

-- كافلٌ سجّل قبل أن يدفع: الطفل نفسه والمانع نفسه والساعات نفسها.
CREATE FUNCTION pg_temp.registered_story(_cause sl_causes) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _p UUID; _sp UUID;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  _p := pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', public.transfer_today(), pg_temp.who('sponsor'), 'fake');
  UPDATE public.sponsorships s SET status = 'active', ended_at = NULL, provider = 'fake', provider_subscription_id = 'sub-sl'
    FROM public.sponsorship_payments p WHERE p.id = _p AND s.id = p.sponsorship_id RETURNING s.id INTO _sp;
  PERFORM set_config('session_replication_role', 'origin', true);
  EXECUTE _cause.put;
  PERFORM public.billing_state_apply(_sp, 'fake', 'cus', 'active', NULL, now() - interval '40 minutes', 'sub-sl');
  RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = pg_temp.charge_story(_cause, _sp);
EXCEPTION WHEN SQLSTATE 'ZZ002' THEN RETURN SQLERRM;
END $$;

-- من الدفع إلى الربط على طفلٍ عليه `_cause`، ثم يُتراجع عن كلّ شيء. يعيد ما رآه الكافل. `_late`: ربط بعد أن أُلغي اشتراكه عند المهلة.
CREATE FUNCTION pg_temp.guest_story(_cause sl_causes, _road TEXT, _late BOOLEAN, _lifted BOOLEAN) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _g UUID; _j JSONB; _b JSONB; _out TEXT; _me UUID := pg_temp.who('sponsor'); _h TEXT := repeat('a', 64); _sp UUID; _mine TEXT; _own TEXT := pg_temp.registered_story(_cause);
BEGIN
  UPDATE auth.users SET email = CASE _road WHEN 'cross' THEN 'tw-home@example.test' ELSE 'tw-sponsor@example.test' END WHERE id = _me;
  _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', _h, NULL, 'SA', 'explicit');
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
  IF _late THEN
    UPDATE public.guest_supports SET claim_deadline = now() - interval '1 minute' WHERE id = _g;
    IF NOT EXISTS (SELECT 1 FROM public.guest_subscription_stops_due(50) d WHERE d.guest_support_id = _g) THEN RAISE EXCEPTION 'FAIL — لم يُطلب إيقافه عند المهلة'; END IF;
    PERFORM public.mark_guest_subscription_stop(_g, true, NULL);
  END IF;
  EXECUTE _cause.put;
  IF _cause.name NOT IN ('طوارئ في بلده', 'لا شيء') AND _cause.name NOT LIKE 'ملفٌّ%' AND public.golden_accepts_new_support(pg_temp.child(1)) THEN
    RAISE EXCEPTION 'FAIL — «%» لا يمنع مالاً جديداً، فلا يفحص شيئاً', _cause.name; END IF;
  IF _road = 'cross' THEN
    _b := public.guest_claim_proof_begin(_h, _me);
    _j := pg_temp.as_user('sponsor', format('claim_guest_support_cross(%L, %L, true)', _h, _b->>'pin'));
  ELSE
    _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _h));
  END IF;
  _sp := (_j->>'sponsorship_id')::uuid;
  PERFORM pg_temp.is(_cause.name || ' / ' || _road || ': الجواب', _j->>'code', CASE WHEN _late THEN 'resume_needed' ELSE 'claimed_child' END);
  _out := pg_temp.seen_by(_me, _j);
  -- الاستثناء لهذا الربط وحده: لا مال جديد بعده.
  IF NULLIF(current_setting('kahatayn.claim_under_hold', true), '') IS NOT NULL THEN RAISE EXCEPTION 'FAIL — الاستثناء بقي بعد الربط'; END IF;
  IF public.guest_child_free(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — «%»: الطفل متاحٌ لغيره وهو له', _cause.name; END IF;
  IF NOT _late THEN
    -- اشتراكه نفسه، ولا أحد يطلب إيقافه لدى المزوّد.
    PERFORM pg_temp.is(_cause.name || ': الاشتراك', (SELECT concat_ws('/', s.status, s.provider_subscription_id, g.sub_stop_state, g.reserved_until, b.provider_status)
      FROM public.sponsorships s JOIN public.guest_supports g ON g.sponsorship_id = s.id JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id WHERE s.id = _sp), 'active/sub-sl/active');
    -- ومن هنا يقع له ما يقع لكافلٍ سجّل من أوّل يوم على الطفل نفسه.
    _mine := pg_temp.charge_story(_cause, _sp);
    PERFORM pg_temp.is(_cause.name || ': خصمُه كخصم من سجّل من أوّل يوم', _mine, _own);
    PERFORM pg_temp.is(_cause.name || ': وما يُوقف الخصم', _mine, CASE WHEN _cause.name ~ '^(تجميد|حجز)'
      THEN 'paused sub-sl/stopped ثم paused sub-sl/released ثم active' ELSE 'active sub-sl/on ثم active sub-sl/on ثم active' END);
  ELSE
    IF _lifted THEN EXECUTE _cause.lift; END IF;
    IF public.guest_child_free(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — «%»: الطفل متاحٌ لغيره وهو محفوظ', _cause.name; END IF;
    PERFORM public.guest_release_lapsed_resumes(50);
    _out := _out || E'\n' || pg_temp.seen_by(_me, _j);
    UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g;
    PERFORM public.guest_release_lapsed_resumes(50);
    PERFORM pg_temp.is(_cause.name || ': انتهت المدّة', (SELECT status || '/' || end_reason FROM public.sponsorships WHERE id = _sp), 'cancelled/not_resumed');
    _out := _out || E'\n' || pg_temp.seen_by(_me, _j);
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = _out;
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM;
END $$;

DO $$
DECLARE _c sl_causes; _road TEXT; _late BOOLEAN; _lift BOOLEAN; _first TEXT; _now TEXT; _n INTEGER := 0;
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  FOREACH _road IN ARRAY ARRAY['same', 'cross'] LOOP
    FOREACH _late IN ARRAY ARRAY[false, true] LOOP
      _first := NULL;
      FOR _c IN SELECT * FROM sl_causes ORDER BY name LOOP
        FOREACH _lift IN ARRAY CASE WHEN _late THEN ARRAY[true, false] ELSE ARRAY[true] END LOOP
          _now := pg_temp.guest_story(_c, _road, _late, _lift);
          _first := COALESCE(_first, _now); _n := _n + 1;
          IF _now IS DISTINCT FROM _first THEN
            RAISE EXCEPTION 'FAIL — ما يقرؤه الكافل يفرّق بين الموانع، «%» (%، متأخّر %، رُفع %): %  ||  %', _c.name, _road, _late, _lift, _now, _first; END IF;
        END LOOP;
      END LOOP;
      -- المتأخّر يُقال له الموعد نفسه في الجواب والحرف وحال عطائه. ومن ربط في مهلته لا يُطلب منه شيء.
      IF _late <> (split_part(_first, E'\n', 1) ~ 'continue_by' AND split_part(_first, E'\n', 1) LIKE '%حتى ' || public.notice_day(public.cc_local_day(now() - interval '40 minutes' + interval '39 days')) || '%') THEN
        RAISE EXCEPTION 'FAIL — موعدُ المتابعة: %', _first; END IF;
      IF _first ~ 'متاح|يبقى دعماً' THEN RAISE EXCEPTION 'FAIL — نهاية المدّة تقول عن الطفل ما قد لا يصحّ: %', _first; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: % ربطاً تحت تسعة موانع وبلا مانع، والجواب والحروف واحدة: جاريةٌ في مهلتها كغيرها، ومحفوظةٌ بعدها إلى موعدٍ يُقال', _n;
END $$;

-- من ربط بعد مهلته يتابع كفالته باشتراكٍ جديد: صفحةُ دفعٍ مفتوحة، ثم خصمٌ يعيدها جارية، والاشتراك القديم لا يصفها.
DO $$
DECLARE _g UUID; _j JSONB; _sp UUID; _p UUID; _me UUID := pg_temp.who('sponsor'); _h TEXT := repeat('a', 64); _case TEXT; _by TEXT;
  _late CONSTANT TEXT := $q$ (SELECT x->>'continue_by' FROM jsonb_array_elements(pg_temp.as_user('sponsor', 'my_giving_state()')->'sponsorships') x) $q$;
BEGIN
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOREACH _case IN ARRAY ARRAY['تابعها', 'فتح الصفحة ولم يدفع'] LOOP
    BEGIN
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', _h, NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '26 days');
      PERFORM public.guest_subscription_stops_due(50); PERFORM public.mark_guest_subscription_stop(_g, true, NULL);
      _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _h)); _sp := (_j->>'sponsorship_id')::uuid;
      PERFORM pg_temp.is('ربطٌ متأخّر', _j->>'code', 'resume_needed');
      EXECUTE 'SELECT' || _late INTO _by;
      PERFORM pg_temp.is('موعدها في حال عطائه', _by, public.cc_local_day((SELECT reserved_until FROM public.guest_supports WHERE id = _g))::text);
      -- صفحةُ الدفع كما يكتبها `startCheckout`، قبل نهاية المدّة بدقائق. وما دامت تقبل منه لا تنتهي كفالته من تحته.
      INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id, checkout_url)
      VALUES (_sp, _me, 50, 'USD', 'pending', 'fake', 'co-again', 'https://pay.test/c') RETURNING id INTO _p;
      UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g;
      IF _case = 'تابعها' THEN
        -- بطاقةٌ رُفضت في الصفحة: ليست شهراً متعثّراً لكفالةٍ جارية.
        UPDATE public.guest_supports SET reserved_until = now() + interval '1 hour' WHERE id = _g;
        PERFORM pg_temp.is('رفضُ البطاقة', public.record_provider_failure(_sp, 'fake', 'ev-f', NULL, 'co-again', 50, 'USD', 'declined', now(), 'sub-new')->>'outcome', 'ignored');
        UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g;
        PERFORM public.guest_release_lapsed_resumes(50);
        PERFORM public.record_provider_charge(_sp, 'fake', 'ev-n', 'pay-new', 'co-again', 'sub-new', 50, 'USD', now(), now());
        PERFORM public.guest_release_lapsed_resumes(50);
        PERFORM pg_temp.is('عادت جاريةً باشتراكها الجديد', (SELECT concat_ws('/', s.status, s.provider_subscription_id, b.provider_status, b.past_due_month, p.status)
          FROM public.sponsorships s JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id JOIN public.sponsorship_payments p ON p.id = _p WHERE s.id = _sp), 'active/sub-new/active/paid');
        EXECUTE 'SELECT' || _late INTO _by; PERFORM pg_temp.is('ولا موعد بعدها', _by, NULL);
        IF public.guest_child_free(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — كفالةٌ عادت وطفلها متاحٌ لغيره'; END IF;
        PERFORM pg_temp.is('والاشتراك القديم لا يصفها', public.guest_event_route(_g)::text, NULL);
      ELSE
        PERFORM public.guest_release_lapsed_resumes(50);
        PERFORM pg_temp.is('الصفحة مفتوحة', (SELECT status::text FROM public.sponsorships WHERE id = _sp), 'paused');
        UPDATE public.sponsorship_payments SET created_at = now() - interval '25 hours' WHERE id = _p;
        PERFORM public.guest_release_lapsed_resumes(50);
        PERFORM pg_temp.is('ثم انتهت مدّتها', (SELECT concat_ws('/', status, end_reason) FROM public.sponsorships WHERE id = _sp), 'cancelled/not_resumed');
      END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: من ربط بعد مهلته يعيد كفالته باشتراكٍ جديد، ولا تنتهي وهو على صفحة الدفع';
END $$;

-- خصمٌ ثانٍ على بطاقته بعد أن ربط: يُقال له السطر الذي يُقال لكلّ خصمٍ بالخطأ، مرّةً واحدة، وله كفالةٌ أو صار شهرُه دعماً عامّاً.
DO $$
DECLARE _g UUID; _sp UUID; _me UUID := pg_temp.who('sponsor'); _h TEXT := repeat('a', 64); _case TEXT; _told TEXT;
BEGIN
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOREACH _case IN ARRAY ARRAY['كفالةٌ تنتظر متابعته', 'كفالةٌ تابعها باشتراكٍ جديد', 'صار دعماً عامّاً', 'رُدّ قبل أن يصل خبره', 'لم يربطه أحد'] LOOP
    BEGIN
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', _h, NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '26 days');
      PERFORM public.guest_subscription_stops_due(50);
      IF _case = 'صار دعماً عامّاً' THEN UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g; END IF;
      IF _case <> 'لم يربطه أحد' THEN _sp := (pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _h))->>'sponsorship_id')::uuid; END IF;
      IF _case = 'كفالةٌ تابعها باشتراكٍ جديد' THEN PERFORM public.record_provider_charge(_sp, 'fake', 'ev-n', 'pay-new', NULL, 'sub-new', 50, 'USD', now() - interval '1 hour', now()); END IF;
      IF _case = 'رُدّ قبل أن يصل خبره' THEN PERFORM public.mark_guest_payment(_g, 'refunded', 50, 'pay-two', 'ev-r', 'rf-1', 'USD', now()); END IF;
      FOR _i IN 1..2 LOOP PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-two', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now()); END LOOP;
      PERFORM pg_temp.is(_case || ': بندُه', (SELECT string_agg(detail->>'reason', ',') FROM public.money_issues WHERE kind = 'guest_extra_charge'),
        CASE WHEN _case = 'لم يربطه أحد' THEN 'charge_before_claim' ELSE 'charge_after_claim' END);
      SELECT string_agg(concat_ws(' ', title, body, link), ' | ') INTO _told FROM public.notifications
       WHERE user_id = _me AND entity IN ('sponsorship_charge_mistake', 'guest_charge_mistake');
      PERFORM pg_temp.is(_case || ': وما قيل له', _told, CASE _case WHEN 'رُدّ قبل أن يصل خبره' THEN NULL WHEN 'لم يربطه أحد' THEN NULL
        WHEN 'صار دعماً عامّاً' THEN 'خُصم من بطاقتك بالخطأ خُصم 50 $ من بطاقتك، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك. /dashboard'
        ELSE 'خُصم من بطاقتك بالخطأ خُصم 50 $ من بطاقتك لكفالتك، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك. /sponsorships/' || _sp END);
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: خصمٌ ثانٍ بعد الربط يُقال لصاحبه مرّةً واحدة أنه بالخطأ وسيُردّ';
END $$;

-- والمانع يُكتب في اللحظة نفسها، بعد أن بدأ الربط وقبل أن تُدرج كفالته: لا يسقط الربط به.
CREATE FUNCTION pg_temp.meanwhile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN EXECUTE (SELECT put FROM sl_causes WHERE name = TG_ARGV[0]); RETURN NEW; END $$;
DO $$
DECLARE _c sl_causes; _g UUID; _seen TEXT; _me UUID := pg_temp.who('sponsor'); _n INTEGER := 0;
BEGIN
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOR _c IN SELECT * FROM sl_causes ORDER BY name LOOP
    BEGIN
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', repeat('a', 64), NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
      EXECUTE format('CREATE TRIGGER aaa_meanwhile BEFORE INSERT ON public.sponsorships FOR EACH ROW EXECUTE FUNCTION %s.meanwhile(%L)', pg_my_temp_schema()::regnamespace, _c.name);
      BEGIN _seen := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)))->>'code';
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE; WHEN OTHERS THEN RESET ROLE; _seen := SQLERRM; END;
      PERFORM pg_temp.is(_c.name || ' في لحظة الربط', _seen, 'claimed_child');
      _n := _n + 1;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: % موانع كُتبت في لحظة الربط، ولم يسقط بها', _n;
END $$;

-- شهرُه دعمٌ عامّ حين انقضى الحجز أو غادر الطفل أو كفله غيره وحده، ولو كان الملفّ مجمّداً.
DO $$
DECLARE _g UUID; _j JSONB; _x TEXT; _me UUID := pg_temp.who('sponsor');
BEGIN
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOREACH _x IN ARRAY ARRAY['انقضى', 'غادر', 'كفله غيره'] LOOP
    BEGIN
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', repeat('a', 64), NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
      IF _x = 'انقضى' THEN UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g;
      ELSIF _x = 'غادر' THEN UPDATE public.orphans SET status = 'archived', exit_reason = 'other' WHERE id = pg_temp.child(1);
      ELSE
        PERFORM set_config('kahatayn.paid_guest_claim', _g::text, true);
        INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status) VALUES (pg_temp.who('sponsor2'), pg_temp.child(1), 50, 'USD', 'active');
        PERFORM set_config('kahatayn.paid_guest_claim', '', true);
      END IF;
      IF _x <> 'غادر' THEN INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(1), 'سبب', pg_temp.who('officer')); END IF;
      _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)));
      PERFORM pg_temp.is(_x, _j->>'code', 'claimed_general');
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: دعمٌ عامّ حين انقضى الحجز أو سُبق وحده';
END $$;

-- من كفل الطفل نفسه بدفعةٍ واحدة ثم دفع أوّل شهرٍ ضيفاً: عطاؤه الأوّل كما هو ومالُه حيث هو، ويجد طفله. وطلبُه الشهريّ الذي
-- لم يُدفع يحلّ محلّه ما دُفع، بسببه.
DO $$
DECLARE _g UUID; _j JSONB; _one UUID; _pay UUID; _ask UUID; _me UUID := pg_temp.who('sponsor'); _held BOOLEAN; _before TEXT;
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOREACH _held IN ARRAY ARRAY[false, true] LOOP
    BEGIN
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', repeat('a', 64), NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
      PERFORM set_config('kahatayn.paid_guest_claim', _g::text, true);
      INSERT INTO public.sponsorships (sponsor_id, orphan_id, type, amount, currency, status, started_at)
      VALUES (_me, pg_temp.child(1), 'one_time', 30, 'USD', 'active', now() - interval '3 days') RETURNING id INTO _one;
      INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at)
      VALUES (_one, _me, 30, 'USD', 'paid', 'fake', 'pay-one', now() - interval '3 days') RETURNING id INTO _pay;
      -- وطلبٌ شهريٌّ له فتح صفحة دفعه ولم يدفع: أوّل ما كتبه، قبل أن يدفع ضيفاً.
      PERFORM set_config('session_replication_role', 'replica', true);
      INSERT INTO public.sponsorships (sponsor_id, orphan_id, type, amount, currency, status) VALUES (_me, pg_temp.child(1), 'monthly', 50, 'USD', 'pending_payment') RETURNING id INTO _ask;
      INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider) VALUES (_ask, _me, 50, 'USD', 'pending', 'fake');
      PERFORM set_config('session_replication_role', 'origin', true);
      PERFORM set_config('kahatayn.paid_guest_claim', '', true);
      _before := (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay);
      IF _held THEN INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(1), 'سبب', pg_temp.who('officer'));
        _before := (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay); END IF;
      _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)));
      PERFORM pg_temp.is('دفعةٌ واحدة ثم شهريّ', _j->>'code', 'claimed_child');
      PERFORM pg_temp.is('عطاؤه الأوّل كما هو', (SELECT concat_ws('/', status, end_reason, ended_at) FROM public.sponsorships WHERE id = _one), 'active');
      PERFORM pg_temp.is('وطلبُه الذي لم يُدفع', (SELECT concat_ws('/', s.status, s.end_reason, p.status, p.failure_reason) FROM public.sponsorships s
        JOIN public.sponsorship_payments p ON p.sponsorship_id = s.id WHERE s.id = _ask), 'cancelled/replaced/failed/replaced');
      PERFORM pg_temp.is('ومالُها حيث كان', (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay), _before);
      PERFORM public.charge_held_month_tick();
      IF NOT _held AND EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _one) THEN RAISE EXCEPTION 'FAIL — عطاءٌ قائم فتح سؤالاً لمدير'; END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: الربط لا يمسّ عطاء صاحبه بدفعةٍ واحدة، ويحلّ محلّ طلبه الذي لم يُدفع';
END $$;

-- حياةُ من ربط بعد مهلته كلُّها، بخطواتٍ عشوائيةٍ مبذورة: يطلب إنهاءها، ويفتح صفحة دفعها كما تفتحها `startCheckout`، ويدفعها، وتُرفض
-- بطاقته، ويمضي الوقت ويمرّ المُطابِق، ويُكتب على الملفّ شيءٌ ويُرفع، ويغيّر المبلغ. وبعد كلّ خطوةٍ تتّفق الشاشات والحروف والمزوّد والمال.
CREATE TEMP TABLE sl_pages (co TEXT PRIMARY KEY, amount NUMERIC, opened TIMESTAMPTZ, used BOOLEAN NOT NULL DEFAULT false);
CREATE TEMP TABLE sl_subs (sub TEXT PRIMARY KEY, live BOOLEAN NOT NULL, after_ask BOOLEAN NOT NULL);
CREATE TEMP TABLE sl_taken (ref TEXT PRIMARY KEY, amount NUMERIC);
CREATE TEMP TABLE sl_read (id UUID PRIMARY KEY);
CREATE TEMP TABLE sl_did (what TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TEMP TABLE sl_clock AS
  SELECT c.table_name AS t, string_agg(format('%1$I = %1$I - $2', c.column_name), ', ') AS cols,
         CASE c.table_name WHEN 'sponsorships' THEN 'id' ELSE 'sponsorship_id' END AS k
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.data_type = 'timestamp with time zone'
     AND c.table_name IN ('sponsorships', 'guest_supports', 'sponsorship_payments', 'sponsorship_billing', 'transfer_charge_stops')
   GROUP BY c.table_name;
CREATE FUNCTION pg_temp.did(_what TEXT) RETURNS void LANGUAGE sql AS $$
  INSERT INTO sl_did VALUES (_what, 1) ON CONFLICT (what) DO UPDATE SET n = sl_did.n + 1 $$;
-- `now()` ثابتٌ في المعاملة: الوقت يمضي بأن تتأخّر أوقات الكفالة كلّها.
CREATE FUNCTION pg_temp.sl_pass(_sp UUID, _by INTERVAL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _c RECORD;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  FOR _c IN SELECT * FROM sl_clock LOOP EXECUTE format('UPDATE public.%I SET %s WHERE %I = $1', _c.t, _c.cols, _c.k) USING _sp, _by; END LOOP;
  PERFORM set_config('session_replication_role', 'origin', true);
  UPDATE sl_pages SET opened = opened - _by;
END $$;
-- حالُ عطائه تُقرأ مع كلّ عودةٍ إلى الصفحة. وحين يُسجَّل جدولٌ فارغاً ثم يمتلئ (التنظيف التلقائي) يقدّر المخطّط لها آلاف الصفوف
-- فيترجم استعلامها، والترجمة ثلثُ ثانيةٍ لكفالةٍ واحدة: قراءتُها لا تُترجَم مهما قُدّر لها.
CREATE FUNCTION pg_temp.sl_prompt() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _at TIMESTAMPTZ; _j JSONB; _took INTERVAL;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('sponsor'), 'role', 'authenticated')::text, true);
  PERFORM set_config(x, '0', true) FROM unnest(ARRAY['jit_above_cost', 'jit_inline_above_cost', 'jit_optimize_above_cost']) x;
  _j := public.my_giving_state(); _at := clock_timestamp();
  FOR _i IN 1..5 LOOP _j := public.my_giving_state(); END LOOP;
  _took := clock_timestamp() - _at;
  IF _took > interval '0.5 seconds' THEN RAISE EXCEPTION 'FAIL — خمسُ قراءاتٍ لحال عطائه أخذت %', _took; END IF;
  RAISE EXCEPTION USING ERRCODE = 'ZZ003';
EXCEPTION WHEN SQLSTATE 'ZZ003' THEN NULL;
END $$;
CREATE FUNCTION pg_temp.sl_pick(VARIADIC _of TEXT[]) RETURNS text LANGUAGE sql VOLATILE AS $$ SELECT _of[1 + floor(random() * cardinality(_of))::int] $$;

-- إلى متى يُحفظ له الطفل، وهل وصل مالٌ بغير عملته وما زلنا نراجعه: من الجداول نفسها.
CREATE FUNCTION pg_temp.sl_until(_sp UUID) RETURNS timestamptz LANGUAGE sql AS $$
  SELECT GREATEST(g.reserved_until, (SELECT max(p.created_at) + interval '24 hours' FROM public.sponsorship_payments p WHERE p.sponsorship_id = _sp AND p.status = 'pending'))
    FROM public.guest_supports g WHERE g.sponsorship_id = _sp $$;
CREATE FUNCTION pg_temp.sl_review(_sp UUID) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _sp AND kind = 'currency_mismatch' AND status = 'open') $$;

-- خطوةٌ واحدة. تعيد اسم ما وقع، أو NULL إن لم يكن لها موضعٌ الآن.
CREATE FUNCTION pg_temp.sl_step(_what TEXT, _sp UUID, _n INTEGER, _cause sl_causes) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _s public.sponsorships; _l RECORD; _r RECORD; _j JSONB; _ok BOOLEAN; _at TIMESTAMPTZ; _me UUID := pg_temp.who('sponsor'); _charge NUMERIC;
        _may BOOLEAN; _said TEXT; _until TIMESTAMPTZ; _review BOOLEAN; _cur TEXT := CASE _what WHEN 'foreign' THEN 'EUR' ELSE 'USD' END;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sp;
  _until := pg_temp.sl_until(_sp); _review := pg_temp.sl_review(_sp);
  IF _what = 'end' THEN
    BEGIN PERFORM pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L)', _sp));
    EXCEPTION WHEN SQLSTATE '55000' THEN RESET ROLE; RETURN NULL; END;
    RETURN 'طُلب إنهاؤها';
  ELSIF _what = 'open' THEN
    -- متأخّرةٌ لم يُطلب إنهاؤها، ولا مالَ لها نراجعه، وحجزُها قائمٌ أو لها صفحةٌ مفتوحة منذ أقلّ من يوم.
    _may := COALESCE(_s.status = 'paused' AND _s.provider_subscription_id IS NULL AND _s.cancel_requested_at IS NULL AND NOT _review AND _until > now(), false);
    SELECT * INTO _l FROM public.claimed_late(_sp);
    PERFORM pg_temp.is('هل تُفتح لها صفحة', (_l.continue_by IS NOT NULL)::text, _may::text);
    IF _l.continue_by IS NULL OR NOT public.transfer_support_open(pg_temp.child(1)) THEN RETURN NULL; END IF;
    _said := CASE WHEN _l.agreed THEN 'ok' ELSE public.sponsorship_amount_check('LK', _s.currency, _s.amount) END;
    -- نُشر 55 بعد أن دفع 50: ما اتُّفق عليه يبقى، وما غيّره صاحبُه يُسأل عنه.
    PERFORM pg_temp.is('والمبلغ ' || _s.amount, _said, CASE WHEN _s.amount = 50 OR _s.amount >= 55 THEN 'ok' ELSE 'below' END);
    IF _said <> 'ok' THEN RETURN 'رُفض مبلغٌ أقلّ من المنشور'; END IF;
    -- المفتوحة تُعاد كما هي في شهرها. ومن عاد وقد دخل شهرٌ جديد فُتحت له ثانية (`idempotency_key`).
    IF EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _sp AND status = 'pending') AND random() < 0.5 THEN RETURN NULL; END IF;
    INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id, checkout_url)
    VALUES (_sp, _me, _s.amount, _s.currency, 'pending', 'fake', 'co-' || _n, 'https://pay.test/' || _n);
    INSERT INTO sl_pages VALUES ('co-' || _n, _s.amount, now());
    RETURN CASE WHEN _s.amount = 50 THEN 'فُتحت الصفحة' ELSE 'فُتحت الصفحة بمبلغٍ آخر' END;
  ELSIF _what IN ('pay', 'decline', 'foreign') THEN
    -- صفحة المزوّد تبقى يوماً، ولو أغلقناها عندنا.
    SELECT * INTO _r FROM sl_pages WHERE NOT used AND opened > now() - interval '24 hours' ORDER BY random() LIMIT 1;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF _what = 'decline' THEN
      _said := public.record_provider_failure(_sp, 'fake', 'ev-f' || _n, NULL, _r.co, _r.amount, 'USD', 'declined', now(), 'sub-' || _r.co)->>'outcome';
      IF _s.provider_subscription_id IS NULL THEN PERFORM pg_temp.is('رفضُ بطاقته', _said, 'ignored'); END IF;
      RETURN CASE WHEN _s.cancel_requested_at IS NOT NULL THEN 'رُفضت بطاقته بعد أن طلب إنهاءها' ELSE 'رُفضت بطاقته' END;
    END IF;
    IF _what = 'foreign' AND _s.provider_subscription_id IS NOT NULL THEN RETURN NULL; END IF;
    UPDATE sl_pages SET used = true WHERE co = _r.co;
    _at := CASE WHEN random() < 0.5 THEN now() ELSE GREATEST(_r.opened, now() - random() * interval '6 hours') END;
    -- وما وصل بغير عملتها يسوّيه المدير ومعه اشتراكه: لا نتتبّعه هنا.
    IF _what = 'pay' THEN INSERT INTO sl_subs VALUES ('sub-' || _r.co, true, _s.cancel_requested_at IS NOT NULL OR _s.status IN ('cancelled', 'completed')); END IF;
    INSERT INTO sl_taken VALUES ('pay-' || _r.co, _r.amount);
    -- خبرُ الاشتراك قد يسبق خبر خصمه، ووقتُه بعده.
    IF _what = 'pay' AND random() < 0.5 THEN PERFORM public.record_provider_subscription_state(_sp, 'resumed', 'sub-' || _r.co, now()); PERFORM public.billing_state_apply(_sp, 'fake', 'cus', 'active', NULL, now(), 'sub-' || _r.co); END IF;
    -- وخبرُ الخصم الأوّل قد لا يذكر صفحته.
    _said := CASE WHEN random() < 0.3 THEN _r.co END;
    _j := public.record_provider_charge(_sp, 'fake', 'ev-' || _n, 'pay-' || _r.co, NULLIF(_r.co, _said), 'sub-' || _r.co, _r.amount, _cur, _at, _at);
    IF _s.provider_subscription_id IS NOT NULL THEN RETURN 'دفع صفحةً ثانية'; END IF;
    -- صفحةُ العودة تقرأ هذين: حالَ صفّ صفحتها (`CLOSED` في payment-return.ts)، ومالاً وصل ولم يُقيَّد.
    IF _j->>'outcome' = 'refused' THEN
      SELECT string_agg(state, ',') INTO _said FROM public.refused_money(_sp) m WHERE currency = _cur AND amount >= _r.amount;
      IF _j->>'reason' = 'currency_mismatch' THEN
        PERFORM pg_temp.is('ما تقرؤه صفحةُ العودة ومالُه يُراجع', _said, 'checking');
        RETURN 'وصل ماله بغير عملته';
      END IF;
      PERFORM pg_temp.is('ما تقرؤه صفحةُ العودة بعد خصمٍ رُدّ', concat_ws(' ',
        (SELECT status = 'failed' AND failure_reason IN ('sponsorship_cancelled', 'amount_changed', 'checkout_expired') FROM public.sponsorship_payments WHERE sponsorship_id = _sp ORDER BY created_at DESC LIMIT 1),
        _said), 't returning');
      IF _s.status = 'paused' AND _s.cancel_effective_at <= now() THEN RETURN 'دفع بعد موعد إنهائها وقبل المُطابِق'; END IF;
    ELSE
      -- مبلغُها ما رآه في الصفحة ودفعه، وما يُخصم كلّ شهر. ولا بندَ يسأل عن فرقٍ اختاره بنفسه.
      PERFORM pg_temp.is('ومبلغُها ما دُفع', (SELECT amount FROM public.sponsorships WHERE id = _sp)::text, _r.amount::numeric(12,2)::text);
      IF EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _sp AND kind = 'amount_mismatch') THEN RAISE EXCEPTION 'FAIL — بندُ مبلغٍ مخالف لما دُفع كما طُلب'; END IF;
      IF _r.amount <> _s.amount THEN PERFORM pg_temp.did('دفع صفحةً فتحها قبل أن يغيّر المبلغ'); END IF;
    END IF;
    RETURN CASE WHEN _j->>'outcome' = 'refused' THEN 'دفع بعد أن انتهت' WHEN _s.status = 'cancelled' THEN 'وصل خبرُ دفعه بعد أن انتهت'
                WHEN _s.cancel_requested_at IS NOT NULL THEN 'دفع بعد أن طلب إنهاءها' ELSE 'دفع فعادت جارية' END;
  ELSIF _what = 'amount' THEN
    BEGIN PERFORM pg_temp.as_user('sponsor', format('sponsor_change_amount(%L, %s)', _sp, pg_temp.sl_pick('45', '50', '60')));
    EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '0A000' THEN RESET ROLE;
      IF _s.cancel_requested_at IS NULL AND _s.provider_subscription_id IS NULL AND _s.status = 'paused' THEN PERFORM pg_temp.did('رُدّ تغييرُ المبلغ في يومها الأخير'); END IF;
      RETURN NULL; END;
    IF pg_temp.sl_until(_sp) < _until THEN RAISE EXCEPTION 'FAIL — غيّر المبلغ فقَرُب موعدُه: كان % وصار %', _until, pg_temp.sl_until(_sp); END IF;
    RETURN 'تغيّر المبلغ';
  ELSIF _what = 'put' THEN
    -- ملفٌّ عليه كفالةٌ جارية لا يعود إلى المراجعة.
    BEGIN EXECUTE _cause.put; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'orphan_locked' THEN RAISE; END IF; RETURN NULL; END;
    RETURN 'وُضع المانع';
  ELSIF _what = 'lift' THEN EXECUTE _cause.lift; RETURN 'رُفع المانع';
  ELSIF _what = 'settle' THEN
    IF NOT _review THEN RETURN NULL; END IF;
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now() WHERE sponsorship_id = _sp AND kind = 'currency_mismatch';
    RETURN 'أُغلق بندُ العملة';
  ELSIF _what = 'wait' THEN
    -- يحلّ موعدٌ والمُطابِق لم يمرّ بعد.
    PERFORM pg_temp.sl_pass(_sp, pg_temp.sl_pick('1 hour', '7 hours', '12 hours')::interval);
    RETURN 'مضى وقتٌ ولم يمرّ المُطابِق';
  END IF;
  -- يمضي وقتٌ ثم يمرّ المُطابِق بترتيبه، والمزوّد يجيب أكثر المرّات.
  PERFORM pg_temp.sl_pass(_sp, pg_temp.sl_pick('1 hour', '5 hours', '12 hours', '20 hours', '4 days')::interval);
  PERFORM public.apply_due_sponsorship_transitions(), public.expire_stale_checkouts(), public.transfer_charge_stop_tick();
  FOR _r IN SELECT * FROM public.charge_pauses_due() LOOP PERFORM public.mark_charge_pause_result(_r.stop_id, _r.action, 'ok'); END LOOP;
  PERFORM public.charge_held_month_tick();
  FOR _r IN SELECT * FROM public.provider_cancellations_due() LOOP
    _ok := random() < 0.6;
    PERFORM public.mark_provider_cancel_result(_r.sponsorship_id, _ok, CASE WHEN NOT _ok THEN 'timeout' END, _r.provider_subscription_id);
    IF _ok THEN
      UPDATE sl_subs SET live = false WHERE sub = _r.provider_subscription_id;
      IF _r.mode = 'immediate' THEN PERFORM public.record_provider_subscription_state(_sp, 'cancelled', _r.provider_subscription_id, now()); END IF;
      PERFORM pg_temp.did('أُلغي اشتراكٌ لدى المزوّد');
    ELSE PERFORM pg_temp.did('لم يجب المزوّد'); END IF;
  END LOOP;
  SELECT EXISTS (SELECT 1 FROM public.sponsorship_payments p JOIN public.guest_supports g ON g.sponsorship_id = _sp
                  WHERE p.sponsorship_id = _sp AND p.status = 'pending' AND p.created_at > now() - interval '24 hours') INTO _may;
  _until := pg_temp.sl_until(_sp);
  IF public.guest_release_lapsed_resumes(50) > 0 THEN
    IF _review THEN RAISE EXCEPTION 'FAIL — انتهت مدّتها وماله عندنا نراجعه'; END IF;
    IF _may THEN RAISE EXCEPTION 'FAIL — انتهت مدّتها وصفحةُ دفعها مفتوحة'; END IF;
    PERFORM pg_temp.did('انتهت مدّتها');
  ELSIF _review AND _until <= now() AND _s.status = 'paused' THEN PERFORM pg_temp.did('مضت مدّتها وماله عندنا نراجعه');
  END IF;
  RETURN 'مضى وقت';
END $$;

-- ما يجب أن يصحّ بعد كلّ خطوة. يُسأل عنه من الجداول ومن جواب الشاشة، لا من الدالّة التي تحكم.
CREATE FUNCTION pg_temp.sl_agree(_sp UUID, _what TEXT, _before JSONB) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _s public.sponsorships; _g public.guest_supports; _state JSONB; _mine JSONB; _r RECORD; _day DATE; _until TIMESTAMPTZ := pg_temp.sl_until(_sp); _n INTEGER;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sp;
  SELECT * INTO _g FROM public.guest_supports WHERE sponsorship_id = _sp;
  _state := pg_temp.as_user('sponsor', 'my_giving_state()');
  SELECT x INTO _mine FROM jsonb_array_elements(_state->'sponsorships') x WHERE x->>'id' = _sp::text;
  -- الشاشة: يُطلب منه أن يتابع ما دام يستطيع، وإلى متى، ولا يُطلب ممّن أنهاها أو عادت جارية.
  _day := CASE WHEN _s.status = 'paused' AND _s.provider_subscription_id IS NULL AND _s.cancel_requested_at IS NULL AND _until > now() AND NOT pg_temp.sl_review(_sp) THEN public.cc_local_day(_until) END;
  IF _day IS NOT NULL AND _g.reserved_until <= now() THEN PERFORM pg_temp.did('مضى الحجز وصفحته مفتوحة'); END IF;
  PERFORM pg_temp.is('موعدُ المتابعة على الشاشة', _mine->>'continue_by', _day::text);
  PERFORM pg_temp.is('ولا شهرَ متعثّراً لبطاقةٍ رُفضت في صفحة المتابعة', _mine->>'past_due_month', NULL);
  PERFORM pg_temp.is('ويومُها الأخير', COALESCE(_mine ? 'last_day', false)::text, (_s.status = 'paused' AND _s.provider_subscription_id IS NULL AND (_g.reserved_until <= now() OR _until > _g.reserved_until))::text);
  IF _what = 'amount' AND (_before->'sponsorships'->0) ? 'continue_by' AND _day IS NULL THEN RAISE EXCEPTION 'FAIL — غيّر المبلغ فذهب ما كان له أن يتابعه'; END IF;
  -- المانع لا يغيّر شيئاً يقرؤه صاحبها.
  IF _what IN ('put', 'lift') AND _s.provider_subscription_id IS NULL THEN PERFORM pg_temp.is('ما يراه بعد المانع', _state::text, _before::text); END IF;
  -- المزوّد: لا اشتراكَ حيّاً على كفالةٍ انتهت أو طُلب إنهاؤها إلا وهو في دور الإلغاء، ولا يُوعد صاحبُه أن الخصم انتهى وهو حيّ.
  IF _s.status IN ('cancelled', 'completed') OR _s.cancel_requested_at IS NOT NULL THEN
    FOR _r IN SELECT * FROM sl_subs WHERE live LOOP
      IF NOT EXISTS (SELECT 1 FROM public.provider_cancellations_due(200) d WHERE d.provider_subscription_id = _r.sub) THEN
        RAISE EXCEPTION 'FAIL — اشتراكٌ حيٌّ على كفالةٍ أُنهيت ولا أحد يطلب إلغاءه: %', _r; END IF;
      IF _r.after_ask AND NOT COALESCE(_state->'second' ? _sp::text, false) THEN RAISE EXCEPTION 'FAIL — تقول الشاشة إن الخصم انتهى واشتراكُه حيّ: % %', _r, _state; END IF;
    END LOOP;
  ELSIF _s.provider_subscription_id IS NOT NULL AND _s.status = 'paused' AND NOT EXISTS (SELECT 1 FROM public.transfer_charge_stops t WHERE t.sponsorship_id = _sp AND t.state NOT IN ('ended', 'restarted')) THEN
    RAISE EXCEPTION 'FAIL — كفالةٌ يُخصم لها وتقول إنها موقوفة'; END IF;
  -- الحروف.
  FOR _r IN SELECT n.* FROM public.notifications n WHERE n.user_id = _s.sponsor_id AND n.id NOT IN (SELECT id FROM sl_read) LOOP
    INSERT INTO sl_read VALUES (_r.id);
    IF _r.body ~ 'حدّث بطاقتك' THEN RAISE EXCEPTION 'FAIL — يُطلب منه تحديث بطاقةٍ لا اشتراك لها: %', _r.body; END IF;
    IF _r.body ~ 'يُخصم منك شيء' AND EXISTS (SELECT 1 FROM sl_subs WHERE live AND (_what <> 'end' OR after_ask)) THEN
      RAISE EXCEPTION 'FAIL — حرفٌ يعد ألا يُخصم شيء، والاشتراك حيّ: %', _r.body; END IF;
    IF _r.entity = 'sponsorship_not_resumed' THEN
      PERFORM pg_temp.is('حرفُ نهاية المدّة لمن انتهت مدّته وحده', concat_ws('/', _s.status, _s.end_reason, _s.cancel_requested_at), 'cancelled/not_resumed');
      IF _r.body ~ 'تُستأنف|تتابع|جديدة' OR _r.body !~ 'فراسلنا' THEN RAISE EXCEPTION 'FAIL — حرفُ النهاية يلومه، أو يسمّيها جديدة، أو لا يدلّه على أحد: %', _r.body; END IF;
      PERFORM pg_temp.did('قيل له إن مدّتها انتهت');
    END IF;
  END LOOP;
  SELECT count(*) INTO _n FROM public.notifications WHERE user_id = _s.sponsor_id AND entity = 'sponsorship_not_resumed';
  PERFORM pg_temp.is('ومن انتهت مدّته عرف مرّةً واحدة', _n::text, (_s.end_reason IS NOT DISTINCT FROM 'not_resumed')::int::text);
  -- المال: كلّ خصمٍ شهرٌ مدفوع أو بندٌ يُردّ، مرّةً واحدة، ومجموع أماكنه ما دُفع.
  FOR _r IN SELECT t.*, (SELECT count(*) FROM public.sponsorship_payments p WHERE p.sponsorship_id = _sp AND p.provider_payment_id = t.ref AND p.status = 'paid' AND p.amount = t.amount)
                      + (SELECT count(*) FROM public.money_issues m WHERE m.sponsorship_id = _sp AND m.provider_payment_id = t.ref AND m.kind IN ('charge_after_end', 'currency_mismatch') AND m.amount = t.amount) AS seen FROM sl_taken t LOOP
    IF _r.seen <> 1 THEN RAISE EXCEPTION 'FAIL — خصمٌ سُجّل % مرّة: %', _r.seen, _r; END IF;
  END LOOP;
  IF _what IN ('pay', 'time') THEN PERFORM pg_temp.is('مجموعُ ما دُفع', (SELECT sum(p.paid)::numeric(12,2)::text FROM public.payment_places(NULL, NULL, ARRAY[_sp]) p),
    (50 + COALESCE((SELECT sum(amount) FROM public.sponsorship_payments WHERE sponsorship_id = _sp AND status = 'paid'), 0))::numeric(12,2)::text); END IF;
  -- وشهرُه في صفحة الطفل: صفحةٌ أغلقناها أو انقضت ليست دفعاً تعذّر.
  IF NOT EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _sp AND failure_reason = 'declined')
     AND pg_temp.as_user('sponsor', format('sponsorship_ledger(%L)', _sp))->'months' @? '$[*] ? (@.payment_status == "failed")' THEN
    RAISE EXCEPTION 'FAIL — تقول صفحة الطفل تعذّر الدفع، ولا بطاقةَ رُفضت'; END IF;
  -- والطفل له ما دامت قائمة.
  IF _s.status IN ('active', 'paused') AND public.guest_child_free(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — كفالةٌ قائمة وطفلها متاحٌ لغيره'; END IF;
  RETURN _state;
END $$;

DO $$
DECLARE _g UUID; _sp UUID; _me UUID := pg_temp.who('sponsor'); _h TEXT := repeat('a', 64); _c sl_causes; _put BOOLEAN; _what TEXT; _did TEXT; _seen JSONB; _road TEXT[]; _all TEXT[]; _n INTEGER;
        _lives INTEGER := COALESCE(NULLIF(current_setting('sl.lives', true), '')::int, 60); _first INTEGER := COALESCE(NULLIF(current_setting('sl.first', true), '')::int, 1);
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = _me;
  FOR _life IN _first.._first + _lives - 1 LOOP
    PERFORM setseed(((_life * 7919) % 100000) / 100000.0);
    BEGIN
      _road := '{}'; _put := false;
      SELECT * INTO _c FROM sl_causes ORDER BY random() LIMIT 1;
      _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', _h, NULL, 'SA', 'explicit');
      UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
      PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - COALESCE((ARRAY['38 days 12 hours', '26 days', '36 days', '26 days', '1 month -6 hours', '38 days 12 hours', '26 days'])[1 + _life % 9], pg_temp.sl_pick('26 days', '30 days 20 hours', '36 days'))::interval);
      PERFORM public.guest_subscription_stops_due(50), public.mark_guest_subscription_stop(_g, true, NULL);
      _sp := (pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _h))->>'sponsorship_id')::uuid;
      INSERT INTO public.sponsorship_amounts (scope, currency, monthly_amount, status, version, created_by, approved_by, published_at, effective_from)
      VALUES ('LK', 'USD', 55, 'published', 1, pg_temp.who('proposer'), pg_temp.who('decider'), now(), '2020-01-01');
      _seen := pg_temp.sl_agree(_sp, 'claim', NULL);
      IF _life = _first THEN PERFORM pg_temp.sl_prompt(); END IF;
      FOR _n IN 1..12 LOOP
        PERFORM pg_temp.sl_pass(_sp, interval '1 minute');
        _seen := pg_temp.as_user('sponsor', 'my_giving_state()');
        _what := pg_temp.sl_pick('open', 'open', 'open', 'pay', 'pay', 'decline', 'decline', 'wait', 'foreign', 'settle', 'time', 'time', 'time', 'end', 'amount', 'amount', CASE WHEN _put THEN 'lift' ELSE 'put' END);
        -- ثمانٍ من كلّ تسعٍ تبدأ بما يندر: يمضي الحجز وصفحته مفتوحة، ويطلب إنهاءها ثم يدفع صفحةً فتحها قبله، وتنتهي في لحظتها ثم يدفع، ويدفع
        -- صفحتين، ويحلّ موعدُ إنهائها ولم يمرّ المُطابِق، ويصل مالُه بغير عملته ثم تمضي مدّتها، ويدفع صفحةً فتحها قبل أن يغيّر
        -- المبلغ، ويغيّره قبل أن يفتحها.
        _what := COALESCE((CASE _life % 9 WHEN 0 THEN ARRAY['open', 'time', 'decline'] WHEN 1 THEN ARRAY['open', 'end', 'decline', 'pay']
          WHEN 2 THEN ARRAY['open', 'end', 'pay'] WHEN 3 THEN ARRAY['open', 'open', 'open', 'pay', 'pay']
          WHEN 4 THEN ARRAY['open', 'end', 'wait', 'pay'] WHEN 5 THEN ARRAY['open', 'foreign', 'time', 'time', 'time'] WHEN 6 THEN ARRAY['open', 'amount', 'pay'] WHEN 7 THEN ARRAY['amount', 'open'] END)[_n], _what);
        _did := pg_temp.sl_step(_what, _sp, _n, _c);
        CONTINUE WHEN _did IS NULL;
        IF _what IN ('put', 'lift') THEN _put := NOT _put; END IF;
        _road := _road || _did; PERFORM pg_temp.did(_did);
        _seen := pg_temp.sl_agree(_sp, _what, _seen);
      END LOOP;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = (SELECT jsonb_object_agg(what, n)::text FROM sl_did);
    EXCEPTION
      WHEN SQLSTATE 'ZZ001' THEN
        INSERT INTO sl_did SELECT key, value::int FROM jsonb_each_text(SQLERRM::jsonb) ON CONFLICT (what) DO UPDATE SET n = EXCLUDED.n;
      WHEN OTHERS THEN RAISE EXCEPTION '% || الحياة %، المانع «%»، الخطوات: %، ثم «%»', SQLERRM, _life, _c.name, array_to_string(_road, '، '), _what;
    END;
  END LOOP;
  IF _lives >= 60 THEN
    SELECT array_agg(x) INTO _all FROM unnest(ARRAY['طُلب إنهاؤها', 'فُتحت الصفحة', 'فُتحت الصفحة بمبلغٍ آخر', 'رُفض مبلغٌ أقلّ من المنشور', 'رُفضت بطاقته', 'رُفضت بطاقته بعد أن طلب إنهاءها', 'مضى الحجز وصفحته مفتوحة', 'دفع فعادت جارية', 'دفع بعد أن طلب إنهاءها',
      'دفع بعد أن انتهت', 'وصل خبرُ دفعه بعد أن انتهت', 'دفع صفحةً ثانية', 'مضى وقت', 'وُضع المانع', 'رُفع المانع', 'تغيّر المبلغ', 'رُدّ تغييرُ المبلغ في يومها الأخير', 'أُلغي اشتراكٌ لدى المزوّد', 'لم يجب المزوّد', 'انتهت مدّتها', 'قيل له إن مدّتها انتهت',
      'دفع بعد موعد إنهائها وقبل المُطابِق', 'وصل ماله بغير عملته', 'أُغلق بندُ العملة', 'مضى وقتٌ ولم يمرّ المُطابِق', 'مضت مدّتها وماله عندنا نراجعه', 'دفع صفحةً فتحها قبل أن يغيّر المبلغ']) x
     WHERE NOT EXISTS (SELECT 1 FROM sl_did d WHERE d.what = x);
    IF _all IS NOT NULL THEN RAISE EXCEPTION 'FAIL — خطواتٌ لم تقع مرّة، فلا تفحص شيئاً: %', _all; END IF;
  END IF;
  RAISE NOTICE 'PASS — SL-1: % حياةً لكفالةٍ رُبطت بعد مهلتها، وبعد كلّ خطوةٍ اتّفقت الشاشات والحروف والمزوّد والمال: %', _lives, (SELECT jsonb_object_agg(what, n) FROM sl_did);
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-2
-- كتابةٌ مباشرة على الجدول بصفة شخص. تعيد «ok» أو نصّ الرفض، ولا تترك أثراً إلا إذا نجحت.
CREATE FUNCTION pg_temp.direct(_name TEXT, _sql TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _t TEXT := 'ok'; _n INTEGER;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who(_name), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE _sql; GET DIAGNOSTICS _n = ROW_COUNT;
    IF _n = 0 THEN _t := 'لا صفّ'; END IF;
  EXCEPTION WHEN OTHERS THEN _t := SQLSTATE || ' ' || SQLERRM; END;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
  RETURN _t;
END $$;
CREATE FUNCTION pg_temp.freeze(_code TEXT) RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1);
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by)
  SELECT pg_temp.child(1), 'سبب', _code, pg_temp.who('officer') WHERE _code IS NOT NULL $$;
CREATE FUNCTION pg_temp.called(_name TEXT, _call TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN _j := pg_temp.as_user(_name, _call); RETURN COALESCE(_j->>'code', _j->>'ok', _j::text);
EXCEPTION WHEN OTHERS THEN RESET ROLE; PERFORM set_config('request.jwt.claims', '', true); RETURN SQLERRM; END $$;
CREATE FUNCTION pg_temp.out_sql() RETURNS text LANGUAGE sql AS $$ SELECT format('UPDATE public.orphans SET status = ''archived'', exit_reason = ''other'' WHERE id = %L', pg_temp.child(1)) $$;
-- يُجرَّب ثم يُتراجع عنه.
CREATE FUNCTION pg_temp.tried(_name TEXT, _call TEXT, _direct BOOLEAN DEFAULT false) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = CASE WHEN _direct THEN pg_temp.direct(_name, _call) ELSE pg_temp.called(_name, _call) END;
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM; END $$;

DO $$
DECLARE _code TEXT; _locked BOOLEAN; _who TEXT; _seen TEXT; _first JSONB := '{}'; _want TEXT; _c TEXT := format('admin_archive_child(%L, ''other'', NULL)', pg_temp.child(1)); _r UUID;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  FOREACH _locked IN ARRAY ARRAY[false, true] LOOP
    IF _locked THEN PERFORM public.lock_orphan(pg_temp.child(1), 'sponsored', NULL); END IF;
    FOREACH _code IN ARRAY ARRAY[NULL, 'documents', 'review', 'safeguarding'] LOOP
      PERFORM pg_temp.freeze(_code);
      -- صاحب الجهة والوليّ: الرفض نفسه جُمّد الملفّ أم لا، بالدالّة وبالجدول.
      FOREACH _who IN ARRAY ARRAY['owner', 'guardian', 'supervisor', 'stranger'] LOOP
        _seen := concat_ws(' | ', pg_temp.tried(_who, _c), pg_temp.tried(_who, pg_temp.out_sql(), true),
          pg_temp.tried(_who, format('admin_request_unlock(%L, ''archive'', ''{"exit_reason":"other"}'', ''سببٌ مكتوبٌ طويل'')', pg_temp.child(1))));
        _first := jsonb_build_object(_who || _locked, _seen) || _first;
        PERFORM pg_temp.is(_who || ' وتجميد ' || COALESCE(_code, 'لا شيء'), _seen, _first->>(_who || _locked));
      END LOOP;
      -- المدير العادي: المقفول مقفول كما كان، وغير المقفول يحتاج مسؤولاً إن كان الإيقاف له.
      _want := CASE WHEN _locked THEN 'orphan_locked' WHEN _code IN ('review', 'safeguarding') THEN 'exit_needs_officer' ELSE 'true' END;
      PERFORM pg_temp.is('مدير، ' || COALESCE(_code, 'لا شيء'), pg_temp.tried('plain', _c), _want);
      PERFORM pg_temp.is('مدير بالجدول، ' || COALESCE(_code, 'لا شيء'), pg_temp.tried('plain', pg_temp.out_sql(), true), CASE _want WHEN 'true' THEN 'ok' ELSE '42501 ' || _want END);
      PERFORM pg_temp.is('مسؤول الحماية', pg_temp.tried('officer', _c), CASE WHEN _locked THEN 'orphan_locked' ELSE 'true' END);
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-2: إخراج طفلٍ موقوف يحتاج مسؤول حماية، ومن لا يملك الإخراج يقرأ رفضه المعتاد';
END $$;

-- بالطلب: موافقتان بلا مسؤول لا تكفيان، ويُسأل ثانيةً لحظة التنفيذ.
DO $$
DECLARE _r UUID; _case TEXT; _ask TEXT := format('admin_request_unlock(%L, ''archive'', ''{"exit_reason":"other"}'', ''سببٌ مكتوبٌ طويل'')', pg_temp.child(1));
BEGIN
  FOREACH _case IN ARRAY ARRAY['بلا تجميد', 'تجميد وثائق', 'موقوفٌ من قبل', 'جُمّد بعد الاعتماد', 'انتهى تكليف من وافق', 'فكٌّ ثم إخراج'] LOOP
    BEGIN
      PERFORM pg_temp.freeze(CASE _case WHEN 'تجميد وثائق' THEN 'documents' END);
      IF _case IN ('موقوفٌ من قبل', 'انتهى تكليف من وافق', 'فكٌّ ثم إخراج') THEN PERFORM pg_temp.freeze('safeguarding'); END IF;
      IF _case = 'فكٌّ ثم إخراج' THEN
        _r := (pg_temp.as_user('plain', format('admin_request_unlock(%L, ''unlock'', ''{}'', ''سببٌ مكتوبٌ طويل'')', pg_temp.child(1)))#>>'{}')::uuid;
        PERFORM pg_temp.called('approver', format('admin_approve_unlock(%L)', _r)); PERFORM pg_temp.called('decider', format('admin_approve_unlock(%L)', _r));
        PERFORM pg_temp.is('رُفع القفل', pg_temp.called('plain', format('admin_apply_unlock(%L)', _r)), 'true');
        PERFORM pg_temp.is(_case, pg_temp.tried('plain', format('admin_archive_child(%L, ''other'', NULL)', pg_temp.child(1))), 'exit_needs_officer');
        PERFORM pg_temp.is(_case || ' بالمسؤول', pg_temp.tried('officer', format('admin_archive_child(%L, ''other'', NULL)', pg_temp.child(1))), 'true');
        RAISE EXCEPTION USING ERRCODE = 'ZZ001';
      END IF;
      _r := (pg_temp.as_user('plain', _ask)#>>'{}')::uuid;
      PERFORM pg_temp.called('approver', format('admin_approve_unlock(%L)', _r));
      PERFORM pg_temp.called(CASE _case WHEN 'انتهى تكليف من وافق' THEN 'officer' ELSE 'decider' END, format('admin_approve_unlock(%L)', _r));
      IF _case = 'جُمّد بعد الاعتماد' THEN PERFORM pg_temp.freeze('review'); END IF;
      IF _case = 'انتهى تكليف من وافق' THEN UPDATE public.cc_safeguarding_officers SET revoked_at = now() WHERE user_id = pg_temp.who('officer'); END IF;
      IF _case IN ('بلا تجميد', 'تجميد وثائق') THEN
        PERFORM pg_temp.is(_case, pg_temp.called('plain', format('admin_apply_unlock(%L)', _r)), 'true');
        RAISE EXCEPTION USING ERRCODE = 'ZZ001';
      END IF;
      IF _case = 'موقوفٌ من قبل' THEN PERFORM pg_temp.is(_case || ': ينتظر المسؤول', (SELECT status FROM public.unlock_requests WHERE id = _r), 'pending');
      ELSE PERFORM pg_temp.is(_case, pg_temp.called('plain', format('admin_apply_unlock(%L)', _r)), 'exit_needs_officer'); END IF;
      PERFORM pg_temp.is(_case || ': الطفل باقٍ', (SELECT status::text FROM public.orphans WHERE id = pg_temp.child(1)), 'approved');
      IF _case <> 'انتهى تكليف من وافق' THEN
        PERFORM pg_temp.is(_case || ': وافق المسؤول', pg_temp.called('officer', format('admin_approve_unlock(%L)', _r)), 'true');
        PERFORM pg_temp.is(_case || ': فيخرج', pg_temp.called('plain', format('admin_apply_unlock(%L)', _r)), 'true');
        PERFORM pg_temp.is(_case || ': خرج', (SELECT status::text FROM public.orphans WHERE id = pg_temp.child(1)), 'archived');
      END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-2: موافقةُ المسؤول تُسأل عند الاعتماد ولحظة الخروج، بالطلب وبفكّ القفل قبله';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-3
-- المدير العادي يجرّب كلّ مديرٍ على كلّ بصمةٍ تصله: لا يُستخرج من جمّد ولا من رفع ولا من حاول الرفع بلا عاملٍ ثانٍ.
DO $$
DECLARE _seen TEXT := ''; _x RECORD;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  PERFORM pg_temp.want('يجمّد', 'officer', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'سبب', 'safeguarding'), 'ok');
  -- مديرٌ لم يفعّل العامل الثاني بعد: محاولتُه سطرٌ يُحجب فاعله.
  INSERT INTO tw_people VALUES ('weak', pg_temp.tf_user('tw-weak@example.test', true, false));
  PERFORM pg_temp.want('محاولةٌ بلا عاملٍ ثانٍ', 'weak', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('يرفع', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
  PERFORM pg_temp.want('ومديرٌ عادي يجمّد لوثائق', 'plain', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'سبب', 'documents'), 'ok');
  PERFORM pg_temp.is('ثلاثة أسطرٍ محجوبة الفاعل', (SELECT count(*)::text FROM public.integrity_log l WHERE public.freeze_actor_hidden(l.kind, l.detail)), '3');
  -- كلّ ما يصل المدير العادي وفيه بصمة: القائمة والتحقّق وقراءة الجدول نفسه. وبصمةُ السطر الذي يلي المخفيَّ تكشفه كذلك:
  -- تُحسب من بصمته. فلا بصمة تصل، لا بصمة المخفيّ ولا بصمة ما بعده، ولو كُتب قبل هذه الهجرة.
  _seen := concat(pg_temp.as_user('plain', 'admin_integrity_queue()'), pg_temp.as_user('plain', 'integrity_verify()'));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN SELECT _seen || string_agg(to_jsonb(l)::text, ' ') INTO _seen FROM public.integrity_log l; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
  FOR _x IN SELECT * FROM public.integrity_log LOOP
    IF position(left(_x.hash, 12) IN _seen) > 0 THEN RAISE EXCEPTION 'FAIL — بصمة «%» تصل مديراً عادياً: يجرّب بها الأسماء فيعرف من جمّد', _x.kind; END IF;
  END LOOP;
  PERFORM pg_temp.is('والقائمة تصله بأسطرها', (SELECT count(*)::text FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_integrity_queue()')->'recent') e), (SELECT LEAST(count(*), 30)::text FROM public.integrity_log));
  IF has_function_privilege('authenticated', 'public.integrity_row_hash(text,timestamptz,uuid,text,uuid,text,jsonb)', 'execute') THEN RAISE EXCEPTION 'FAIL — حساب البصمة متاحٌ للعميل'; END IF;
  PERFORM pg_temp.is('والمسؤول يقرؤها', (SELECT count(*)::text FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_integrity_queue()')->'recent') e WHERE e->>'hash' IS NULL), '0');
  PERFORM pg_temp.is('والسلسلة سليمة', pg_temp.as_user('plain', 'integrity_verify()')->>'ok', 'true');
  RAISE NOTICE 'PASS — SL-3: لا بصمة تكشف من جمّد أو رفع، والسلسلة تُفحص كما كانت';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-4
-- جوابُ المفتاح الخارجي واحدٌ لملفٍّ سليم ولملفٍّ مجمَّد لأيّ سبب، في كلّ دالّةٍ يناديها مفتاح.
CREATE FUNCTION pg_temp.keys_say(_why TEXT, _unfreeze BOOLEAN) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _out TEXT := ''; _primary UUID; _verify UUID; _read UUID; _import UUID; _mirror UUID; _j JSONB; _ref TEXT; _n INTEGER;
  _own CONSTANT UUID := pg_temp.child(1);
BEGIN
  INSERT INTO public.operating_platforms (key, name, country_code, org_id, active) VALUES ('sl-office', 'منصّة المكتب', 'LK', pg_temp.org_a(), true);
  INSERT INTO public.country_data_sources (country_code, office_source, office_mode) VALUES ('LK', 'sl-office', 'active')
    ON CONFLICT (country_code) DO UPDATE SET office_source = 'sl-office', office_mode = 'active';
  INSERT INTO public.api_clients (name, client_key, secret_hash, scopes) VALUES ('ن', 'sl-primary', 'x', '{records:primary}') RETURNING id INTO _primary;
  INSERT INTO public.api_clients (name, client_key, secret_hash, scopes, source) VALUES ('م', 'sl-verify', 'x', '{records:verify}', 'sl-office') RETURNING id INTO _verify;
  INSERT INTO public.api_clients (name, client_key, secret_hash, scopes) VALUES ('ق', 'sl-read', 'x', '{orphans:read}') RETURNING id INTO _read;
  INSERT INTO public.api_clients (name, client_key, secret_hash, scopes, org_id) VALUES ('س', 'sl-import', 'x', '{orphans:import}', pg_temp.org_a()) RETURNING id INTO _import;
  INSERT INTO public.api_clients (name, client_key, secret_hash, scopes, source) VALUES ('ر', 'sl-mirror', 'x', '{mirror:write}', 'sl-office') RETURNING id INTO _mirror;
  INSERT INTO public.orphan_source_links (source, external_ref, orphan_id, role, method) VALUES ('wamy', 'W-1', _own, 'wamy', 'manual'), ('sl-office', 'O-1', _own, 'office', 'manual');
  UPDATE public.orphans SET external_source = 'sl-import', external_ref = 'I-1' WHERE id = _own;
  PERFORM public.golden_ingest(_primary, 'LK', '[{"external_ref":"W-1","observed_at":"2026-01-01T00:00:00Z","fields":{"gender":"male","birth_date":"2015-01-01"}}]');
  IF _why IS NOT NULL THEN PERFORM pg_temp.want('تجميد', 'officer', format('admin_orphan_freeze(%L, %L, %L)', _own, 'سبب', _why), 'ok'); END IF;
  -- تغييرٌ حرج، وآخر عادي، وحقلٌ مجهول، وقيمةٌ لا تصحّ، ثم الدفعة نفسها أقدم منها.
  _out := concat_ws(E'\n', public.golden_ingest(_primary, 'LK', '[{"external_ref":"W-1","observed_at":"2026-05-01T00:00:00Z","fields":{"gender":"female","display_name":"سالم","nope":1,"birth_date":"x"}}]')::text,
    public.golden_ingest(_primary, 'LK', '[{"external_ref":"W-1","observed_at":"2026-04-01T00:00:00Z","fields":{"gender":"male"}}]')::text,
    public.golden_ingest(_verify, 'LK', '[{"external_ref":"O-1","observed_at":"2026-05-01T00:00:00Z","fields":{"city":"كولمبو","guardian":"خال"}}]')::text,
    public.api_orphan_cards(_read, NULL, NULL, NULL, NULL, NULL, 50, 0)::text,
    public.import_orphan_record(_import, '{"external_ref":"I-1","story":"قصّة"}')::text);
  UPDATE public.orphans SET external_source = 'sl-office', external_ref = 'O-1' WHERE id = _own;
  _out := concat_ws(E'\n', _out, public.mirror_apply(_mirror, 'students', '[{"external_ref":"O-1"}]')::text,
    (public.mirror_reconcile(_mirror, 'students', ARRAY['O-1']) #- '{drift,checked_at}')::text);
  PERFORM pg_temp.is('لا يصل الملفَّ المجمَّد شيء', (SELECT city FROM public.orphans WHERE id = _own), CASE WHEN _why IS NULL THEN 'كولمبو' END);
  -- المدير يُقال له، والمشرف يقرأ جواب أيّ ملف.
  _n := (pg_temp.as_user('plain', format('admin_golden_import(%L, %L, NULL, %L)', 'wamy', 'LK', '[{"external_ref":"W-1","observed_at":"2026-05-02T00:00:00Z","fields":{"display_name":"سالم"}}]'))->>'held')::int;
  PERFORM pg_temp.is('المدير يعرف أن ملفّاً ينتظر', _n::text, CASE WHEN _why IS NULL THEN '0' ELSE '1' END);
  IF _unfreeze THEN
    IF _why IS NOT NULL THEN PERFORM pg_temp.want('رفع', 'officer', format('admin_orphan_unfreeze(%L)', _own), 'ok'); END IF;
    SELECT concat_ws(' ', o.city, o.gender, o.display_name,
             (SELECT string_agg(d.field || ':' || d.kind || ':' || d.status, ',' ORDER BY d.field, d.kind) FROM public.data_conflicts d WHERE d.orphan_id = _own)) INTO _out FROM public.orphans o WHERE o.id = _own;
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = _out;
EXCEPTION WHEN SQLSTATE 'P0099' THEN RETURN SQLERRM;
END $$;
DO $$
DECLARE _why TEXT; _a TEXT := pg_temp.keys_say(NULL, false); _b TEXT := pg_temp.keys_say(NULL, true);
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  IF _a !~ '"observed": 2' THEN RAISE EXCEPTION 'FAIL — الدفعة لم تُقرأ، فلا مقارنة: %', _a; END IF;
  FOREACH _why IN ARRAY ARRAY['review', 'documents', 'safeguarding'] LOOP
    PERFORM pg_temp.is('جواب المفتاح، ' || _why, pg_temp.keys_say(_why, false), _a);
    PERFORM pg_temp.is('ما وصل يُقيَّم بعد الرفع، ' || _why, pg_temp.keys_say(_why, true), _b);
  END LOOP;
  RAISE NOTICE 'PASS — SL-4: المفتاح الخارجي لا يعرف أن الملف مجمَّد، وما أرسله يُقيَّم بعد الرفع';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-5
-- العدد المقدَّر (count=planned) يقرؤه من له SELECT ولو حُجبت الصفوف: لا أحد يسأل عن هذين الجدولين مباشرةً.
DO $$
DECLARE _who TEXT; _t TEXT; _plan TEXT;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  FOREACH _who IN ARRAY ARRAY['sponsor', 'plain', 'officer'] LOOP
    FOREACH _t IN ARRAY ARRAY['safeguarding_reports', 'orphan_freezes'] LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who(_who), 'role', 'authenticated', 'aal', 'aal2')::text, true);
      SET LOCAL ROLE authenticated;
      _plan := NULL;
      BEGIN EXECUTE 'EXPLAIN SELECT 1 FROM public.' || _t INTO _plan; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      RESET ROLE;
      IF _plan IS NOT NULL THEN RAISE EXCEPTION 'FAIL — % يقرأ عدد صفوف % مقدَّراً: %', _who, _t, _plan; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-5: لا أحد يقدّر عدد البلاغات ولا الملفّات المجمَّدة';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-6
-- كان وقتٌ فارغ يدور بلا نهاية: الحدّ هنا ليسقط الفحص لا ليعلق.
SET LOCAL statement_timeout = '20s';
DO $$
DECLARE _t TIMESTAMPTZ; _d TIMESTAMPTZ[]; _j JSONB; _more TEXT; _s UUID;
BEGIN
  FOREACH _t IN ARRAY ARRAY[NULL, 'infinity', '-infinity']::timestamptz[] LOOP
    IF public.cc_business_add(_t, 4) IS NOT NULL OR public.cc_sla_due(_t, 'complaint', 'normal') IS NOT NULL OR public.cc_sla_due(_t, 'safeguarding', 'urgent') IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL — موعدٌ لوقتٍ لا يُحسب: %', _t; END IF;
  END LOOP;
  IF public.cc_business_add(now(), NULL) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — موعدٌ بلا ساعات'; END IF;
  SELECT string_agg(r || ' ' || f, ', ') INTO _more FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['public.cc_business_add(timestamptz,integer)', 'public.cc_sla_due(timestamptz,text,text)']) f WHERE has_function_privilege(r, f, 'execute');
  IF _more IS NOT NULL THEN RAISE EXCEPTION 'FAIL — حسابُ المواعيد ينفّذه من لا يناديه: %', _more; END IF;

  -- يومٌ فيه كفالةٌ ودفعة: يُجمَع باسم رمز الدولة، والمشرف يقرأ بلده.
  _s := pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', public.transfer_today());
  UPDATE public.sponsorships SET started_at = now() WHERE orphan_id = pg_temp.child(1);
  PERFORM public.cc_metrics_rollup(public.cc_local_day(now()));
  PERFORM pg_temp.is('كفالات اليوم برمز الدولة', (SELECT string_agg(country || ':' || metric || ':' || value, ' ' ORDER BY metric) FROM public.cc_daily_metrics WHERE metric IN ('sponsorships_started', 'gifts_count')),
    'LK:gifts_count:1.00 LK:sponsorships_started:1.00');
  _j := pg_temp.as_user('plain', 'cc_analytics(''LK'')');
  PERFORM pg_temp.is('تحليلات البلد', concat_ws(' ', _j->'cohorts'->0->>'size', _j->'ltv'->0->>'donors', _j->'totals'->>'sponsorships_started'), '1 1 1');
  _j := pg_temp.as_user('plain', 'cc_analytics(''PK'')');
  PERFORM pg_temp.is('وبلدٌ آخر', concat_ws(' ', _j->'cohorts', _j->'ltv', (_j->'totals') - 'first_response_avg_minutes'), '[] [] {}');

  -- من يقرأ الاسم المكتوب على ملفّ الطفل يعرضه أو يجمع به؛ ومن أراد الدولة قرأ رمزها. دالّةٌ جديدة هنا تُصنَّف أوّلاً.
  SELECT string_agg(DISTINCT p.proname, ', ') INTO _more
    FROM pg_proc p, regexp_matches(p.prosrc, 'public\.orphans\s+(?:AS\s+)?([a-z_0-9]+)|([a-z_0-9]+)\s+public\.orphans', 'gi') m
   WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ ('\m' || COALESCE(m[1], m[2]) || '\.country\M')
     AND p.proname <> ALL (ARRAY['admin_find_persons', 'cc_dsr_export', 'cohort_is_safe', 'cohort_safety', 'data_entry_check_person', 'geo_stats', 'golden_write_column',
       'guardian_orphans', 'import_orphan_record', 'list_orphan_cards', 'org_orphans', 'orphan_filter_options', 'orphan_view_core', 'sponsorship_ledger',
       'suggest_orphans_for_amount', 'suggest_orphans_for_sponsor']);
  IF _more IS NOT NULL THEN RAISE EXCEPTION 'FAIL — تقرأ اسم الدولة، والمقصود رمزها أو لم تُصنَّف: %', _more; END IF;
  RAISE NOTICE 'PASS — SL-6: موعدٌ بلا وقتٍ فارغٌ في الحال، والدولة رمزٌ في المقاييس والتحليلات';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-7
-- قائمةٌ لا تتبدّل بين قراءتين: مديرون بلا اسمٍ وبريدٍ يُقنَّع سواءً كانوا يأتون بترتيبٍ مختلف كلّ مرّة، فيبدو
-- لمن يقارن قراءتين (ولمجموعة quiet-holds) أنّ شيئاً تغيّر.
DO $$
DECLARE _ids TEXT; _n INTEGER;
BEGIN
  SELECT string_agg(x->>'user_id', ' ' ORDER BY i), count(*) INTO _ids, _n FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_safeguarding_candidates()')->'people') WITH ORDINALITY e(x, i);
  IF _n < 5 THEN RAISE EXCEPTION 'FAIL — لا مرشّحين يكفون للمقارنة: %', _n; END IF;
  PERFORM pg_temp.is('ترتيب المرشّحين', _ids, (SELECT string_agg(v, ' ' ORDER BY v) FROM regexp_split_to_table(_ids, ' ') v));
  RAISE NOTICE 'PASS — SL-7: قائمة مرشّحي الحماية بترتيبٍ واحد في كلّ قراءة';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-8
-- من كتب من /contact وحده يُعثر عليه ببريده ويُعرض مقنّعاً، ومن فتح حساباً بعدها صفّان يدلّ كلٌّ على الآخر ولا يُدمجان.
-- ومن كان بلاغه أوّل ما كتب: لا يُعثر عليه، ولا يقول صفّ صاحب الحساب إنّ له صفّاً آخر، إلا للمسؤول.
CREATE FUNCTION pg_temp.look(_who TEXT, _mail TEXT) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.as_user(_who, format('cc_contact_search(%L)', _mail)) $$;
DO $$
DECLARE _j JSONB; _lead UUID; _member UUID; _hidden UUID; _u UUID; _w TEXT;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  PERFORM public.public_contact_submit('sl-asks@example.test', 'payment', 'LK', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('a1', 32));
  SELECT contact_id INTO _lead FROM public.lead_addresses WHERE email = 'sl-asks@example.test';
  _j := pg_temp.look('plain', ' SL-Asks@example.test ');
  PERFORM pg_temp.is('من كتب من النموذج يُعثر عليه', concat_ws(' ', jsonb_array_length(_j), _j->0->>'id', _j->0->>'email_masked'), concat_ws(' ', 1, _lead, public.mask_email('sl-asks@example.test')));
  PERFORM pg_temp.is('ولا صفّ آخر بعد', _j->0->>'same_address', '[]');
  PERFORM pg_temp.is('والبطاقة نفسها', pg_temp.as_user('plain', format('cc_contact_get(%L)', _lead))->>'email_masked', public.mask_email('sl-asks@example.test'));

  -- ثم فتح حساباً بالبريد نفسه: صفّان، كلٌّ يسمّي الآخر، ولا دمج.
  _u := pg_temp.tf_user('sl-asks@example.test', false, false);
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = _u;
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = _u;
  _j := pg_temp.look('plain', 'sl-asks@example.test');
  PERFORM pg_temp.is('صفّان للعنوان الواحد', (SELECT string_agg(x->>'id' || '=' || (x->'same_address')::text, ' ' ORDER BY x->>'id') FROM jsonb_array_elements(_j) x),
    (SELECT string_agg(format('%s=["%s"]', a, b), ' ' ORDER BY a::text) FROM (VALUES (_lead, _member), (_member, _lead)) v(a, b)));
  PERFORM pg_temp.is('ولا دمج', (SELECT count(*)::text FROM public.cc_contacts WHERE id IN (_lead, _member) AND merged_into IS NOT NULL), '0');
  -- فريق الدولة لا يرى صفّاً بلا بلد، فلا يُقال له إن له أخاً.
  UPDATE public.cc_contacts SET country = 'LK' WHERE id = _member;
  _j := pg_temp.look('viewer', 'sl-asks@example.test');
  PERFORM pg_temp.is('فريق الدولة', concat_ws(' ', jsonb_array_length(_j), _j->0->>'id', _j->0->>'same_address'), concat_ws(' ', 1, _member, '[]'));

  -- بلاغٌ من عنوانٍ لا يُعرف بغيره، ثم حسابٌ به.
  PERFORM public.public_contact_submit('sl-reports@example.test', 'safeguarding', 'LK', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'ar', repeat('b2', 32));
  SELECT contact_id INTO _hidden FROM public.lead_addresses WHERE email = 'sl-reports@example.test';
  PERFORM pg_temp.is('البلاغ وحده لا يُعثر عليه', pg_temp.look('plain', 'sl-reports@example.test')::text, pg_temp.look('plain', 'sl-nobody@example.test')::text);
  PERFORM pg_temp.is('والمسؤول يجده', pg_temp.look('officer', 'sl-reports@example.test')->0->>'id', _hidden::text);
  _u := pg_temp.tf_user('sl-reports@example.test', false, false);
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = _u;
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = _u;
  _j := pg_temp.look('plain', 'sl-reports@example.test');
  PERFORM pg_temp.is('صاحب الحساب لا يدلّ على بلاغه', concat_ws(' ', jsonb_array_length(_j), _j->0->>'id', _j->0->>'same_address'), concat_ws(' ', 1, _member, '[]'));
  FOREACH _w IN ARRAY ARRAY['cc_contact_get(%L)', 'cc_contact_timeline(%L)'] LOOP
    IF pg_temp.as_user('plain', format(_w, _member))::text LIKE '%' || _hidden || '%' THEN RAISE EXCEPTION 'FAIL — % تدلّ على البلاغ', _w; END IF;
  END LOOP;
  PERFORM pg_temp.is('والمسؤول يرى الصفّين', jsonb_array_length(pg_temp.look('officer', 'sl-reports@example.test'))::text, '2');
  -- وحدُّ الرسائل لا يدلّ عليه: من كتب بلاغاتٍ من عنوانه تُقبل أوّلُ رسالةٍ عاديّة بعدها كما لو لم يكتب، من شبكته ومن غيرها، والبلاغ
  -- لا يُردّ بعدد ما وصل من عنوانه.
  FOR _i IN 1..4 LOOP
    PERFORM public.public_contact_submit('sl-limit@example.test', 'safeguarding', 'LK', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'ar', repeat('c3', 32));
  END LOOP;
  FOREACH _w IN ARRAY ARRAY['sl-limit@example.test', 'sl-quiet@example.test'] LOOP
    FOR _i IN 1..4 LOOP
      BEGIN
        PERFORM public.public_contact_submit(_w, 'payment', 'LK', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', CASE _w WHEN 'sl-limit@example.test' THEN repeat('c3', 32) ELSE repeat('d4', 32) END);
        IF _i = 4 THEN RAISE EXCEPTION 'FAIL — %: رسالةٌ رابعة في ساعةٍ قُبلت', _w; END IF;
      EXCEPTION WHEN program_limit_exceeded THEN IF _i < 4 THEN RAISE EXCEPTION 'FAIL — %: رسالته % رُدّت، فعُرف أنّه كتب قبلها', _w, _i; END IF;
      END;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-8: من كتب من النموذج يُعثر عليه مقنّعاً، والعنوان الواحد معلَّم بلا دمج، والبلاغ لا يُعثر عليه';
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-9
-- كلُّ حالٍ تعيدها القاعدة لصاحب كفالة، وما تقبله منه دوالُّها فيها. الجدول في fixtures/manage-actions.json: هنا يُقارَن بما
-- تفعله القاعدة، وفي manage-actions.render.test.ts بما تعرضه صفحة إدارة الكفالة. فلا يُعرض زرٌّ تردّه القاعدة.
\set manage `cat supabase/tests/fixtures/manage-actions.json`
SELECT set_config('sl.manage', :'manage', true) \g /dev/null
CREATE FUNCTION pg_temp.mg_scene(_state TEXT) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _me UUID := pg_temp.who('sponsor'); _child UUID := pg_temp.child(1); _sp UUID; _g UUID; _r RECORD; _base TEXT := split_part(_state, '، ثم ', 1);
BEGIN
  IF _base LIKE 'رُبطت بعد مهلتها%' THEN
    _g := public.create_guest_child_support(_child, 50, 'USD', repeat('a', 64), NULL, 'SA', 'explicit');
    UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
    PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '26 days');
    PERFORM public.guest_subscription_stops_due(50), public.mark_guest_subscription_stop(_g, true, NULL);
    _sp := (pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)))->>'sponsorship_id')::uuid;
    IF _base LIKE '%انقضى حجزها%' THEN UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g; END IF;
    IF _base LIKE '%بغير عملتها%' THEN
      PERFORM pg_temp.is('وصل ماله بغير عملتها', public.record_provider_charge(_sp, 'fake', 'ev-eur', 'pay-eur', 'co-again', NULL, 50, 'EUR', now(), now())->>'reason', 'currency_mismatch');
    END IF;
    IF _base LIKE '%صفحتها مفتوحة%' THEN
      INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id, checkout_url)
      VALUES (_sp, _me, 50, 'USD', 'pending', 'fake', 'co-again', 'https://pay.test/c');
    END IF;
  ELSE
    PERFORM set_config('session_replication_role', 'replica', true);
    IF _base LIKE 'طلبٌ%' THEN
      INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status) VALUES (_me, _child, 50, 'USD', 'pending_payment') RETURNING id INTO _sp;
    ELSE
      _g := pg_temp.tf_paid(_child, 50, 'USD', CASE WHEN _base LIKE '%لم يُدفع شهرها%' THEN pg_temp.last_month() ELSE public.transfer_today() END, _me, CASE WHEN _base LIKE '%بالبطاقة%' THEN 'fake' ELSE 'manual' END);
      UPDATE public.sponsorships s SET status = 'active' FROM public.sponsorship_payments p WHERE p.id = _g AND s.id = p.sponsorship_id RETURNING s.id INTO _sp;
    END IF;
    IF _base LIKE '%بالبطاقة%' THEN UPDATE public.sponsorships SET provider = 'fake', provider_subscription_id = 'sub-sl' WHERE id = _sp; END IF;
    PERFORM set_config('session_replication_role', 'origin', true);
    IF _base LIKE '%بالبطاقة%' THEN PERFORM public.billing_state_apply(_sp, 'fake', 'cus', 'active', NULL, now() - interval '40 minutes', 'sub-sl'); END IF;
    IF _base LIKE '%أوقفها صاحبها%' THEN PERFORM pg_temp.as_user('sponsor', format('sponsor_pause_sponsorship(%L, 1)', _sp)); END IF;
    IF _base LIKE '%أُوقفت عند المزوّد%' THEN PERFORM public.record_provider_subscription_state(_sp, 'paused', 'sub-sl', now()); END IF;
    IF _base LIKE '%أوقفنا خصمها%' OR _base LIKE '%زال ما أوقفه%' THEN
      UPDATE public.sponsorship_billing SET next_charge_on = now() + interval '2 days' WHERE sponsorship_id = _sp;
      INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (_child, 'سبب', pg_temp.who('officer'));
      PERFORM public.transfer_charge_stop_tick();
      FOR _r IN SELECT * FROM public.charge_pauses_due() LOOP PERFORM public.mark_charge_pause_result(_r.stop_id, _r.action, 'ok'); END LOOP;
      IF _base LIKE '%زال ما أوقفه%' THEN DELETE FROM public.orphan_freezes WHERE orphan_id = _child; PERFORM public.transfer_charge_stop_tick(); END IF;
    END IF;
    IF _base LIKE '%لم يُدفع شهرها%' THEN PERFORM public.record_provider_failure(_sp, 'fake', 'evt-sl', NULL, NULL, NULL, NULL, 'past_due', now(), 'sub-sl', now()); END IF;
    IF _base LIKE '%ولها اشتراكٌ ثانٍ%' THEN INSERT INTO public.money_issues (kind, sponsorship_id, status, provider, detail) VALUES ('second_subscription', _sp, 'open', 'fake', '{}'); END IF;
  END IF;
  IF _base LIKE '%بعملةٍ أخرى%' THEN
    PERFORM set_config('session_replication_role', 'replica', true);
    UPDATE public.sponsorships SET (charge_currency, charge_amount, fx_pair, fx_rate, fx_as_of, fx_source) = ROW ('EUR', 45, 'EUR/USD', 1.1111, current_date, 'test') WHERE id = _sp;
    PERFORM set_config('session_replication_role', 'origin', true);
  END IF;
  IF _state LIKE '%، ثم انتهت مدّتها' THEN PERFORM public.guest_release_lapsed_resumes(); END IF;
  IF _state LIKE '%، ثم أنهاها' THEN PERFORM pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L)', _sp)); END IF;
  RETURN _sp;
END $$;
-- هل تقبله القاعدة الآن؟ يُجرَّب ويُتراجع عنه. و«تابع الكفالة» لمن رُبطت بعد مهلتها صفحةُ دفعٍ تفتحها `startCheckout` بحكم `claimed_late`.
CREATE FUNCTION pg_temp.mg_accepts(_sp UUID, _what TEXT) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN
  IF _what = 'continue' THEN
    IF EXISTS (SELECT 1 FROM public.claimed_late(_sp) l WHERE l.continue_by IS NOT NULL) THEN RETURN true; END IF;
    _j := public.charge_resume_begin(_sp, pg_temp.who('sponsor'));
    IF _j->>'code' <> 'not_released' THEN RAISE EXCEPTION 'FAIL — رفضٌ لا يُعرف: %', _j; END IF;
  ELSE
    _j := pg_temp.as_user('sponsor', format((CASE _what WHEN 'pause' THEN 'sponsor_pause_sponsorship(%L, 1)' WHEN 'resume' THEN 'sponsor_resume_sponsorship(%L)'
                                               WHEN 'amount' THEN 'sponsor_change_amount(%L, 40)' ELSE 'sponsor_cancel_sponsorship(%L)' END), _sp));
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'ZZ004', MESSAGE = COALESCE((_j->>'ok')::boolean, true)::text;
EXCEPTION WHEN SQLSTATE 'ZZ004' THEN RETURN SQLERRM::boolean;
  WHEN SQLSTATE '55000' OR SQLSTATE '0A000' THEN RETURN false;
END $$;
DO $$
DECLARE _row JSONB; _got JSONB; _state TEXT; _sp UUID; _n INTEGER := 0; _bad TEXT := '';
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = pg_temp.who('sponsor');
  FOR _row IN SELECT * FROM jsonb_array_elements(current_setting('sl.manage')::jsonb) LOOP
    _state := _row->>'state'; _n := _n + 1;
    BEGIN
      _sp := pg_temp.mg_scene(_state);
      SELECT jsonb_build_object('state', _state, 'status', s.status, 'charge', COALESCE(m.x->>'charge', 'on'),
               'facts', (SELECT COALESCE(jsonb_agg(f ORDER BY i), '[]') FROM unnest(ARRAY['card', 'other_currency', 'paused_until', 'ending', 'continue_by', 'last_day', 'second_live', 'past_due'],
                 ARRAY[s.provider_subscription_id IS NOT NULL, s.charge_currency IS NOT NULL, s.paused_until IS NOT NULL, s.cancel_effective_at IS NOT NULL,
                       m.x ? 'continue_by', m.x ? 'last_day', g.j->'second' ? _sp::text, m.x->>'past_due_month' IS NOT NULL]) WITH ORDINALITY u(f, yes, i) WHERE yes),
               'accepts', (SELECT COALESCE(jsonb_agg(a ORDER BY i), '[]') FROM unnest(ARRAY['pause', 'resume', 'amount', 'cancel', 'continue']) WITH ORDINALITY u(a, i) WHERE pg_temp.mg_accepts(_sp, a)))
        INTO _got FROM public.sponsorships s CROSS JOIN LATERAL (SELECT pg_temp.as_user('sponsor', 'my_giving_state()') AS j) g
        LEFT JOIN LATERAL (SELECT x FROM jsonb_array_elements(g.j->'sponsorships') x WHERE x->>'id' = _sp::text) m ON true WHERE s.id = _sp;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = _got::text;
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN IF SQLERRM::jsonb <> _row THEN _bad := _bad || E'\n' || SQLERRM; END IF;
    END;
  END LOOP;
  IF _bad <> '' THEN RAISE EXCEPTION 'FAIL — حالٌ في manage-actions.json غيرُ ما تعيده القاعدة، وهذا ما تعيده: %', _bad; END IF;
  RAISE NOTICE 'PASS — SL-9: % حالاً لكفالة، وما تقبله القاعدة فيها هو ما في الجدول الذي تُفحص به صفحة إدارتها', _n;
END $$;
ROLLBACK TO sl;

-- ---------------------------------------------------------------- SL-10
\set closed `sed -n '/^const CLOSED = \[/,/\]/p' src/lib/payment-return.ts`
SELECT set_config('sl.closed', :'closed', true) \g /dev/null
CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT true';
DO $$
DECLARE _sp UUID; _pay UUID; _x TEXT; _m JSONB; _month TEXT := to_char(pg_temp.last_month(), 'YYYY-MM'); _n INTEGER := 0; _all TEXT[]; _row RECORD;
  _ledger TEXT := $q$ SELECT x FROM jsonb_array_elements(pg_temp.as_user('sponsor', format('sponsorship_ledger(%L)', $1))->'months') x WHERE x->>'month' = $2 $q$;
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  -- كلُّ سببٍ تكتبه دالّةٌ حين تغلق صفحة، من نصّ الدوالّ نفسها.
  SELECT array_agg(DISTINCT r[1]) INTO _all FROM pg_proc p
   CROSS JOIN LATERAL regexp_matches(p.prosrc, 'close_pending_payments\(([^;]*)\);|failure_reason = (''[a-z_]+'')', 'g') c
   CROSS JOIN LATERAL regexp_matches(COALESCE(c[1], c[2]), '''([a-z_]+)''', 'g') r WHERE p.pronamespace = 'public'::regnamespace;
  IF cardinality(_all) < 8 THEN RAISE EXCEPTION 'FAIL — لم تُقرأ أسبابُ الإغلاق: %', _all; END IF;
  PERFORM set_config('session_replication_role', 'replica', true);
  _pay := pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', pg_temp.last_month() + 2, pg_temp.who('sponsor'), 'fake');
  SELECT sponsorship_id INTO _sp FROM public.sponsorship_payments WHERE id = _pay;
  UPDATE public.sponsorships SET status = 'active', ended_at = NULL WHERE id = _sp;
  FOREACH _x IN ARRAY _all || 'card_declined'::text LOOP
    _n := _n + 1;
    IF _x <> 'card_declined' AND current_setting('sl.closed') NOT LIKE '%"' || _x || '"%' THEN RAISE EXCEPTION 'FAIL — «%» سببُ إغلاقٍ لا تعرفه صفحةُ العودة (CLOSED في payment-return.ts)', _x; END IF;
    INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, failure_reason, created_at)
    VALUES (_sp, pg_temp.who('sponsor'), 50, 'USD', 'failed', 'fake', _x, public.transfer_today() + _n * interval '1 minute');
    EXECUTE _ledger INTO _m USING _sp, to_char(public.transfer_today(), 'YYYY-MM');
    PERFORM pg_temp.is('شهرٌ فيه ' || _x, _m->>'payment_status', CASE _x WHEN 'card_declined' THEN 'failed' END);
  END LOOP;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, failure_reason, created_at)
  VALUES (_sp, pg_temp.who('sponsor'), 50, 'USD', 'failed', 'fake', 'amount_changed', public.transfer_today() + interval '1 hour');
  EXECUTE _ledger INTO _m USING _sp, to_char(public.transfer_today(), 'YYYY-MM');
  PERFORM pg_temp.is('ورُفضت بطاقته ثم أُغلقت صفحةٌ بعدها', _m->>'payment_status', 'failed');
  -- شهرٌ وصل ثم رُدّ، ثم أُغلقت فيه صفحة: بصمةُ إيصاله مما حُسبت منه دائماً، وحالُه «رُدّ».
  PERFORM pg_temp.tf_sent(_pay, 'delivered');
  UPDATE public.sponsorship_payments SET status = 'refunded', refunded_amount = amount, created_at = pg_temp.last_month() + 2 WHERE id = _pay;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, failure_reason, created_at)
  VALUES (_sp, pg_temp.who('sponsor'), 50, 'USD', 'failed', 'fake', 'checkout_expired', pg_temp.last_month() + 20);
  EXECUTE _ledger INTO _m USING _sp, _month;
  PERFORM pg_temp.is('شهرٌ رُدّ ثم أُغلقت فيه صفحة', _m->>'payment_status', 'refunded');
  PERFORM pg_temp.is('وبصمةُ إيصاله كما صدرت', _m->>'receipt',
    public.ledger_receipt_v2(_sp, _month, 0, 'failed', _m->>'delivery_status', (_m->>'delivered_at')::timestamptz, public.month_payment_refs(_sp, _month)));
  PERFORM pg_temp.is('وله إيصال', (_m->>'receipt' IS NOT NULL)::text, 'true');
  RAISE NOTICE 'PASS — SL-10: % أسبابٍ تُغلق بها صفحةُ دفع، ولا يقول سجلُّ الشهر ولا صفحةُ العودة إن الدفع تعذّر، والرفضُ رفض، وبصمةُ الإيصال كما صدرت', cardinality(_all);
END $$;
ROLLBACK TO sl;

ROLLBACK;
