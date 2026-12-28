-- إيقاف الخصم (20261230300000) — إثبات: كفالةٌ مالها محتجز لا يُخصم لها شهرٌ آخر، ولا يُقال لصاحبها
-- «أوقفناه» قبل أن يتوقّف، ولا يعود الخصم إلا بضغطته، وما خُصم بالخطأ يُردّ، وبعد شهرٍ يقرّر مدير.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

CREATE FUNCTION pg_temp.must(_ok BOOLEAN, _what TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — %', _what; END IF; END $$;

-- كفالةٌ شهرية ببطاقة لطفلٍ `_n`، دُفع شهرها الأوّل قبل `_ago` بحدث المزوّد نفسه.
CREATE FUNCTION pg_temp.sp(_n INTEGER, _ago INTERVAL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, provider)
  VALUES (pg_temp.who('sponsor'), pg_temp.child(_n), 50, 'USD', 'pending_payment', 'fake') RETURNING id INTO _s;
  PERFORM set_config('session_replication_role', 'origin', true);
  IF _ago IS NOT NULL THEN
    PERFORM pg_temp.must(public.record_provider_charge(_s, 'fake', 'ev-1-' || _n, 'pay-1-' || _n, NULL, 'sub-' || _n, 50, 'USD', now() - _ago)->>'outcome' = 'recorded', 'الدفعة الأولى');
  END IF;
  DELETE FROM public.notifications WHERE user_id = pg_temp.who('sponsor');
  RETURN _s;
END $$;
CREATE FUNCTION pg_temp.stop(_s UUID) RETURNS public.transfer_charge_stops LANGUAGE sql AS $$
  SELECT t.* FROM public.transfer_charge_stops t WHERE t.sponsorship_id = _s ORDER BY t.created_at DESC, t.id LIMIT 1 $$;
-- (هذه الأربع VOLATILE عمداً: تقرأ ما كتبه نداءٌ قبلها في الجملة نفسها.)
-- دور المطابقة: يحسب ثم يسأل المزوّد فيجيب بهذا الجواب. يعيد عدد من سُئل عنهم.
CREATE FUNCTION pg_temp.hour(_answer TEXT DEFAULT NULL, _error TEXT DEFAULT NULL) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _r RECORD; _n INTEGER := 0;
BEGIN
  PERFORM public.transfer_charge_stop_tick(); PERFORM public.charge_held_month_tick();
  IF _answer IS NULL THEN RETURN 0; END IF;
  FOR _r IN SELECT * FROM public.charge_pauses_due() LOOP
    PERFORM public.mark_charge_pause_result(_r.stop_id, 'pause', _answer, _error);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
CREATE FUNCTION pg_temp.freeze(_n INTEGER) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by)
  VALUES (pg_temp.child(_n), 'سببٌ لا يُعرض', 'documents', pg_temp.who('officer')) $$;
CREATE FUNCTION pg_temp.thaw(_n INTEGER) RETURNS void LANGUAGE sql AS $$ DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(_n) $$;
CREATE FUNCTION pg_temp.charge(_s UUID) RETURNS text LANGUAGE sql AS $$
  SELECT x->>'charge' FROM jsonb_array_elements(pg_temp.as_user('sponsor', 'my_giving_state()')->'sponsorships') x WHERE x->>'id' = _s::text $$;
CREATE FUNCTION pg_temp.status(_s UUID) RETURNS text LANGUAGE sql AS $$ SELECT status::text FROM public.sponsorships WHERE id = _s $$;
CREATE FUNCTION pg_temp.told(_s UUID) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(entity, ',' ORDER BY entity), '') FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _s $$;
CREATE FUNCTION pg_temp.issues(_s UUID, _kind TEXT, _status TEXT DEFAULT 'open') RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::integer FROM public.money_issues WHERE sponsorship_id = _s AND kind = _kind AND status = _status $$;
-- كفالةٌ أوقفها المزوّد لنا، وطفلها مجمَّد.
CREATE FUNCTION pg_temp.stopped(_n INTEGER) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID := pg_temp.sp(_n, interval '29 days');
BEGIN
  PERFORM pg_temp.freeze(_n);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 1 AND (pg_temp.stop(_s)).state = 'stopped', 'لم يُوقَف الخصم');
  RETURN _s;
END $$;

SELECT pg_temp.open_a();

-- CS-01 قبل الموعد بأكثر من ثلاثة أيام لا يُطلب شيء، وحجزٌ رُفع قبلها لا يترك أثراً.
SAVEPOINT t;
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '20 days');
BEGIN
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0 AND (pg_temp.stop(_s)).id IS NULL AND pg_temp.charge(_s) = 'on', 'سُئل المزوّد قبل الموعد بعشرة أيام');
  PERFORM pg_temp.thaw(1);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0 AND pg_temp.status(_s) = 'active', 'حجزٌ قصير أوقف شيئاً');
  RAISE NOTICE 'PASS — CS-01: حجزٌ رُفع قبل الخصم بأيام لا يوقف شيئاً';
END $$;
ROLLBACK TO t;

-- CS-02 قبل الموعد بيومين: طلبٌ واحد مهما تكرّر الدور، ولا يُقال شيء حتى يؤكّد المزوّد.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '29 days'); _free UUID := pg_temp.sp(2, interval '29 days');
BEGIN
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0, 'كفالةٌ لا حجز فيها أُوقفت');
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.hour(); PERFORM pg_temp.hour();
  PERFORM pg_temp.must((SELECT count(*) = 1 AND min(state) = 'stopping' FROM public.transfer_charge_stops), 'طلبان أو لا طلب');
  PERFORM pg_temp.must(pg_temp.charge(_s) = 'on' AND pg_temp.status(_s) = 'active', 'قيل للكافل قبل أن يتوقّف شيء');
  PERFORM pg_temp.must(pg_temp.hour('ok') = 1, 'لم يُسأل المزوّد');
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped' AND pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'stopped', 'التأكيد لم يُكتب');
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0 AND pg_temp.charge(_free) = 'on' AND pg_temp.told(_s) = '', 'سُئل ثانيةً، أو طالت غيرَها، أو أُخطر');
  RAISE NOTICE 'PASS — CS-02: طلبٌ واحد قبل ثلاثة أيام، وكلمةٌ بعد التأكيد وحده';
END $$;
ROLLBACK TO t;

-- CS-03 بطاقةٌ متعثّرة أو موعدٌ مجهول: الآن، ولا يُطلب من صاحبها تحديث بطاقته لشهرٍ لا نريده.
DO $$
DECLARE _late UUID := pg_temp.sp(1, interval '15 days'); _dark UUID := pg_temp.sp(2, NULL); _due UUID := pg_temp.sp(3, interval '29 days');
BEGIN
  PERFORM pg_temp.must(public.record_provider_failure(_late, 'fake', 'ev-f', 'pay-f', NULL, 50, 'USD', 'declined', now(), 'sub-1', now() + interval '16 days')->>'outcome' = 'recorded', 'العتاد: لم يُقيَّد التعثّر');
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorships SET status = 'active', provider_subscription_id = 'sub-2' WHERE id = _dark;
  SET LOCAL session_replication_role = origin;
  DELETE FROM public.notifications WHERE user_id = pg_temp.who('sponsor');
  PERFORM pg_temp.freeze(1); PERFORM pg_temp.freeze(2); PERFORM pg_temp.freeze(3);
  PERFORM pg_temp.must(public.sponsorship_next_charge(_dark) IS NULL, 'العتاد: للموعد المجهول تاريخ');
  PERFORM pg_temp.hour();
  PERFORM pg_temp.must((pg_temp.stop(_late)).state = 'stopping' AND (pg_temp.stop(_dark)).state = 'stopping', 'المتعثّرة أو المجهولة لم تُوقَف الآن');
  PERFORM pg_temp.must((pg_temp.stop(_due)).state = 'stopping', 'العتاد: لم يُطلب إيقافها');
  PERFORM pg_temp.must(public.record_provider_failure(_due, 'fake', 'ev-f2', 'pay-f2', NULL, 50, 'USD', 'declined', now() + interval '1 hour', 'sub-3', now() + interval '2 days')->>'outcome'
    = 'recorded', 'العتاد: لم يُقيَّد التعثّر');
  PERFORM pg_temp.must(pg_temp.told(_due) = '', 'طُلب منه تحديث بطاقته لخصمٍ نوقفه: ' || pg_temp.told(_due));
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.as_user('sponsor', 'my_giving_state()')->'sponsorships') x
                                    WHERE x->>'past_due_month' IS NOT NULL), 'شاشته تعرض شهراً متعثّراً نوقفه');
  RAISE NOTICE 'PASS — CS-03: المتعثّرة والمجهولة تُوقفان الآن، بلا طلب بطاقة';
END $$;
ROLLBACK TO t;

-- CS-04 ما يحجز الكفالة: الطفل وجهته ودفعتها وشهرُ ضيفها. ووعد الردّ لا يحجزها، ولا حجزُ غيرها.
DO $$
DECLARE _s UUID := pg_temp.sp(3, interval '29 days'); _p UUID; _g UUID; _e JSONB; _r RECORD;
BEGIN
  SELECT id INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  SET LOCAL session_replication_role = replica;
  _g := (SELECT pg_temp.tf_claimed_guest(pg_temp.child(3), 50, 'USD', current_date - 29, pg_temp.who('sponsor')));
  UPDATE public.guest_supports SET sponsorship_id = _s WHERE id = _g;
  SET LOCAL session_replication_role = origin;
  FOR _r IN SELECT * FROM (VALUES ('child', pg_temp.child(3)), ('org', pg_temp.org_a()), ('payment', _p), ('guest', _g)) v(scope, id) LOOP
    _e := pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', _r.scope, _r.id, 'amount', 'مبلغٌ يُراجع'));
    PERFORM pg_temp.must((_e->>'ok')::boolean AND public.sponsorship_money_held(_s), 'لا يحجزها حجزُ ' || _r.scope);
    PERFORM pg_temp.want('رفع الحجز', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _e->>'id', 'انتهت المراجعة'), 'ok');
    PERFORM pg_temp.must(NOT public.sponsorship_money_held(_s), 'بقيت محجوزة بعد رفع حجز ' || _r.scope);
  END LOOP;
  PERFORM pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(4), 'amount', 'مبلغٌ يُراجع'));
  INSERT INTO public.transfer_exclusions (payment_id, reason, note) VALUES (_p, 'refund_due', 'يُردّ هذا المبلغ');
  PERFORM pg_temp.must(NOT public.sponsorship_money_held(_s) AND pg_temp.hour('ok') = 0, 'حجزها وعدُ ردٍّ أو حجزُ طفلٍ آخر');
  PERFORM pg_temp.freeze(3);
  PERFORM pg_temp.must(public.sponsorship_money_held(_s) AND public.sponsorship_held_since(_s) = now(), 'لا يحجزها التجميد');
  RAISE NOTICE 'PASS — CS-04: الطفل وجهته ودفعاته تحجز، ووعد الردّ لا يحجز';
END $$;
ROLLBACK TO t;

-- CS-05 شهرٌ أوّل دُفع بلا حساب ثم جُمّد طفله: الموعد بعد شهرٍ من دفعه، ويُوقف قبله (A2.4، A3.7).
DO $$
DECLARE _g UUID; _s UUID;
BEGIN
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 50, 'USD', current_date - 20, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _s FROM public.guest_supports WHERE id = _g;
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorships SET status = 'active', provider = 'fake', provider_subscription_id = 'sub-g' WHERE id = _s;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0, 'أُوقفت قبل الموعد بعشرة أيام');
  UPDATE public.guest_supports SET paid_at = paid_at - interval '9 days', claimed_at = now() WHERE id = _g;
  PERFORM pg_temp.must(pg_temp.hour('ok') = 1 AND pg_temp.charge(_s) = 'stopped', 'شهر الضيف لا موعد له');
  RAISE NOTICE 'PASS — CS-05: من دفع بلا حساب يُوقف خصمه كغيره';
END $$;
ROLLBACK TO t;

-- CS-06 رفض المزوّد: بندٌ واحد عند الثالث، ولا إلغاء، ولا كلمة للكافل. ومن لا يوقف: بندٌ من أوّل مرّة.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '29 days');
BEGIN
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.hour('error', 'HTTP 503'); PERFORM pg_temp.hour('error', 'HTTP 503');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 0, 'بندٌ قبل الثالثة');
  PERFORM pg_temp.hour('error', 'HTTP 503'); PERFORM pg_temp.hour('error', repeat('x', 900));
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 1 AND (pg_temp.stop(_s)).attempts = 4, 'بندان أو لا بند بعد الثالثة');
  PERFORM pg_temp.must((SELECT status = 'active' AND provider_cancel_state IS NULL FROM public.sponsorships WHERE id = _s)
                       AND pg_temp.charge(_s) = 'on' AND pg_temp.told(_s) = '', 'أُلغي اشتراكٌ أو قيل للكافل وما توقّف شيء');
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 0 AND pg_temp.charge(_s) = 'stopped', 'لم يُغلق البند بالتأكيد');
  _s := pg_temp.sp(2, interval '29 days');
  PERFORM pg_temp.freeze(2);
  PERFORM pg_temp.hour('unsupported');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 1 AND pg_temp.charge(_s) = 'on', 'مزوّدٌ لا يوقف بلا بند');
  PERFORM pg_temp.thaw(2); PERFORM pg_temp.hour();
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 0 AND (pg_temp.stop(_s)).state = 'ended', 'بقي البند بعد رفع الحجز');
  RAISE NOTICE 'PASS — CS-06: ثلاث محاولات ثم بند، بلا إلغاء';
END $$;
ROLLBACK TO t;

-- CS-07 خصمٌ وصل والإيقاف قائم: قُيّد، ووُعد بردّه، وسطرٌ صادق واحد، وطُلب الإيقاف ثانيةً، والردّ يُغلق كلّ شيء.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _r JSONB; _p UUID; _m public.money_issues; _n public.notifications;
BEGIN
  _r := public.record_provider_charge(_s, 'fake', 'ev-2', 'pay-2', NULL, 'sub-1', 50, 'USD', now() + interval '1 day');
  _p := (_r->>'payment_id')::uuid;
  PERFORM pg_temp.must(_r->>'outcome' = 'recorded' AND (_r->>'held')::boolean
    AND (SELECT status = 'paid' FROM public.sponsorship_payments WHERE id = _p), 'الخصم لم يُقيَّد مدفوعاً: ' || _r::text);
  PERFORM pg_temp.must(pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'stopped' AND (pg_temp.stop(_s)).state = 'stopping', 'عادت الكفالة بخصمٍ خطأ');
  PERFORM pg_temp.must((SELECT count(*) = 1 FROM public.transfer_exclusions WHERE payment_id = _p AND reason = 'refund_due' AND lifted_at IS NULL), 'لا وعد بالردّ');
  PERFORM pg_temp.must((SELECT verdict = 'child_frozen' OR verdict = 'refund_due' FROM public.transfer_candidates('LK', NULL, NULL, NULL) WHERE source_id = _p), 'يدخل تحويلاً وهو موعودٌ بردّه');
  SELECT * INTO _m FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due';
  PERFORM pg_temp.must(_m.amount = 50 AND _m.currency = 'USD' AND _m.provider_payment_id = 'pay-2'
    AND _m.detail ?& ARRAY['source', 'source_id', 'month'] AND (SELECT count(*) = 3 FROM jsonb_object_keys(_m.detail)), 'بند الردّ ناقصٌ أو يقول أكثر: ' || _m::text);
  PERFORM pg_temp.must(pg_temp.told(_s) = 'sponsorship_charge_mistake', 'قيل له غير سطرٍ واحد: ' || pg_temp.told(_s));
  SELECT * INTO _n FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _s;
  PERFORM pg_temp.must(_n.body LIKE '%50 $%' AND _n.title || _n.body !~ 'طفل|تجميد|محتجز|مراجعة|سببٌ', 'السطر بلا مبلغه أو يلمّح إلى السبب: ' || _n.body);
  -- الإعادة لا تزيد شيئاً.
  PERFORM public.record_provider_charge(_s, 'fake', 'ev-2b', 'pay-2', NULL, 'sub-1', 50, 'USD', now() + interval '1 day');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 1 AND pg_temp.told(_s) = 'sponsorship_charge_mistake', 'إعادة الحدث كرّرت البند أو السطر');
  PERFORM pg_temp.must(pg_temp.hour('ok') = 1 AND (pg_temp.stop(_s)).state = 'stopped', 'لم يُطلب الإيقاف ثانيةً');
  -- لا يُغلق بضغطة: يُغلقه الردّ.
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
    PERFORM public.admin_resolve_money_issue(_m.id, 'رُدّ من اللوحة');
    RAISE EXCEPTION 'FAIL — أُغلق وعد الردّ بضغطة';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN PERFORM set_config('request.jwt.claims', '', true);
  END;
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-2', NULL, 'refunded', 20, 'ev-r1', 'rf-1', 'USD');
  PERFORM pg_temp.must((SELECT amount = 30 AND status = 'open' FROM public.money_issues WHERE id = _m.id), 'ردُّ بعضه لم يُنقص البند');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-2', NULL, 'refunded', 30, 'ev-r2', 'rf-2', 'USD');
  PERFORM pg_temp.must((SELECT status = 'resolved' FROM public.money_issues WHERE id = _m.id) AND pg_temp.issues(_s, 'payment_refunded') = 0
    AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL), 'الردّ لم يُغلق البند، أو سُئل المدير عن ردٍّ وعدنا به');
  RAISE NOTICE 'PASS — CS-07: ما خُصم بالخطأ يُقيَّد ويُردّ ويُقال';
END $$;
ROLLBACK TO t;

-- CS-08 أحداث المزوّد: حدثُه يؤكّد، والأقدم لا يغيّر شيئاً، وعودةٌ لم يطلبها الكافل تُوقف ثانيةً.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '29 days');
BEGIN
  PERFORM pg_temp.freeze(1); PERFORM pg_temp.hour(); PERFORM public.charge_pauses_due();
  PERFORM public.record_provider_subscription_state(_s, 'paused', 'sub-1', now() + interval '1 minute');
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped' AND pg_temp.charge(_s) = 'stopped', 'حدث الإيقاف لم يؤكّد');
  PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub-1', now() - interval '1 hour');
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped', 'حدثٌ أقدم غيّر الحال');
  PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub-1', now() + interval '2 minutes');
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping' AND pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'stopped', 'عادت بلا ضغطته');
  PERFORM pg_temp.thaw(1);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 1 AND (pg_temp.stop(_s)).state = 'stopped', 'رُفع الحجز فتُرك اشتراكٌ جارٍ قلنا إنّه موقوف');
  RAISE NOTICE 'PASS — CS-08: حدث المزوّد يؤكّد، ولا يُعيد الخصمَ غيرُ صاحبه';
END $$;
ROLLBACK TO t;

-- CS-09 رُفع الحجز: لا يعود الخصم وحده، ولا بيد غير صاحبه، ولا مرّتين. ثم يضغط فيعود.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _r JSONB;
BEGIN
  PERFORM pg_temp.must(public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'code' = 'not_released', 'عاد الخصم والمال محتجز');
  PERFORM pg_temp.thaw(1);
  PERFORM pg_temp.hour('ok'); PERFORM pg_temp.hour('ok'); PERFORM public.apply_due_sponsorship_transitions();
  PERFORM public.guest_release_lapsed_resumes();
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'released' AND pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'released', 'عادت وحدها أو لم تُعرض عليه');
  PERFORM pg_temp.must(public.charge_resume_begin(_s, pg_temp.who('sponsor2'))->>'code' = 'not_found', 'ضغط غيرُ صاحبها');
  -- حجزٌ عاد قبل دور الساعة: لا يُطلب من المزوّد شيء.
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.must(public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'code' = 'not_released', 'مرّ والحجز عاد');
  PERFORM pg_temp.hour();
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped' AND pg_temp.charge(_s) = 'stopped', 'عاد الحجز ولم تعد موقوفة');
  PERFORM pg_temp.thaw(1); PERFORM pg_temp.hour();
  _r := public.charge_resume_begin(_s, pg_temp.who('sponsor'));
  PERFORM pg_temp.must((_r->>'ok')::boolean AND _r->>'subscription_id' = 'sub-1' AND _r->>'provider' = 'fake', 'رُفضت ضغطته: ' || _r::text);
  PERFORM pg_temp.must(public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'code' = 'busy', 'ضغطتان طلبان');
  PERFORM pg_temp.must(pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'released', 'قيل إنّها عادت قبل جواب المزوّد');
  PERFORM pg_temp.must(public.mark_charge_pause_result((_r->>'stop')::uuid, 'resume', 'ok') = 'restarted', 'لم تعد بجواب المزوّد');
  PERFORM pg_temp.must(pg_temp.status(_s) = 'active' AND pg_temp.charge(_s) = 'on' AND NOT public.sponsorship_stop_live(_s), 'لم تعد جارية');
  _r := public.record_provider_charge(_s, 'fake', 'ev-3', 'pay-3', NULL, 'sub-1', 50, 'USD', now() + interval '1 hour');
  PERFORM pg_temp.must(NOT (_r->>'held')::boolean AND pg_temp.told(_s) = 'sponsorship' AND pg_temp.issues(_s, 'refund_due') = 0, 'خصمٌ وافق عليه عُدّ خطأ');
  RAISE NOTICE 'PASS — CS-09: لا يعود الخصم إلا بضغطة صاحبه';
END $$;
ROLLBACK TO t;

-- CS-10 خصمٌ يصل قبل جواب المزوّد عن ضغطته ليس خطأ؛ والمزوّد إن تعثّر ثلاثاً فبند، ويُغلق حين تعود.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _r JSONB; _i INTEGER;
BEGIN
  PERFORM pg_temp.thaw(1); PERFORM pg_temp.hour();
  _r := public.charge_resume_begin(_s, pg_temp.who('sponsor'));
  FOR _i IN 1..3 LOOP PERFORM public.mark_charge_pause_result((_r->>'stop')::uuid, 'resume', 'error', 'HTTP 500'); END LOOP;
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_resume_failed') = 1 AND pg_temp.charge(_s) = 'released', 'تعثّرت العودة ثلاثاً بلا بند');
  _r := public.record_provider_charge(_s, 'fake', 'ev-3', 'pay-3', NULL, 'sub-1', 50, 'USD', now() + interval '1 hour');
  PERFORM pg_temp.must(NOT (_r->>'held')::boolean AND pg_temp.charge(_s) = 'on' AND pg_temp.status(_s) = 'active'
    AND pg_temp.issues(_s, 'charge_resume_failed') = 0 AND pg_temp.issues(_s, 'refund_due') = 0, 'خصمٌ بموافقته عُدّ خطأ: ' || _r::text);
  RAISE NOTICE 'PASS — CS-10: موافقته تكفي وإن تأخّر جواب المزوّد';
END $$;
ROLLBACK TO t;

-- CS-11 طلبٌ خرج ورُفع الحجز قبل جوابه: لا يُغلق صفّه حتى يُعرف أتوقّف أم لا، ولا يُطلب إيقافٌ ثانٍ. إن
-- توقّف عاد بضغطة صاحبه، وإن لم يتوقّف أُغلق، وما لا يُعرف بعد ثلاثٍ يصل الإدارة ويبقى مفتوحاً.
DO $$
DECLARE _s UUID; _n INTEGER; _d RECORD;
BEGIN
  FOR _n IN 1..3 LOOP
    _s := pg_temp.sp(_n, interval '29 days');
    PERFORM pg_temp.freeze(_n); PERFORM pg_temp.hour();
    SELECT * INTO _d FROM public.charge_pauses_due();
    PERFORM pg_temp.must(_d.action = 'pause', 'لم يُطلب إيقافه');
    PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'error', 'timeout');
    PERFORM pg_temp.thaw(_n); PERFORM pg_temp.hour(); PERFORM pg_temp.hour();
    PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping' AND pg_temp.charge(_s) = 'on', 'أُغلق طلبٌ لا نعرف أنُفّذ أم لا');
    SELECT * INTO _d FROM public.charge_pauses_due();
    PERFORM pg_temp.must(_d.action = 'check_pause', 'طُلب إيقافٌ والمال غير محتجز، أو لم يُسأل عنه: ' || COALESCE(_d.action, 'لا شيء'));
    IF _n = 1 THEN
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'ok');
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'released' AND pg_temp.charge(_s) = 'released' AND pg_temp.status(_s) = 'paused', 'اشتراكٌ أوقفناه لا يعرفه أحد');
    ELSIF _n = 2 THEN
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'unchanged');
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'ended' AND pg_temp.charge(_s) = 'on' AND pg_temp.status(_s) = 'active', 'بقي مفتوحاً وقد عُرف أنه لم يتوقّف');
      -- حدثٌ وصل بعد إغلاقه: توقّف فعلاً، فيعود بضغطته.
      PERFORM public.record_provider_subscription_state(_s, 'paused', 'sub-2', now() + interval '1 minute');
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'released' AND pg_temp.charge(_s) = 'released', 'حدثٌ متأخّر ترك اشتراكاً موقوفاً بلا باب');
    ELSE
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'error', 'HTTP 503');
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'error', 'HTTP 503');
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping' AND pg_temp.issues(_s, 'charge_stop_failed') = 1, 'المجهول أُغلق أو لم يصل الإدارة');
      -- مزوّدٌ غير مضبوط الآن لا يمحو ما لا نعرفه.
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'unsupported');
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping', 'أُغلق المجهول بتبدّل المزوّد');
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS — CS-11: طلبٌ لم يُعرف جوابه لا يُغلق ولا يُنسى';
END $$;
ROLLBACK TO t;

-- CS-12 من طلب الإنهاء: لا يُوقف خصمه. ومن أنهى وخصمه موقوف: يُلغى اشتراكه الآن، وتبقى له إلى موعدها (A3.9).
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '29 days'); _t UUID;
BEGIN
  PERFORM pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L)', _s));
  PERFORM pg_temp.freeze(1);
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0 AND (SELECT provider_cancel_mode = 'scheduled' FROM public.sponsorships WHERE id = _s), 'أُوقف خصمُ من ينهي كفالته');
  _t := pg_temp.stopped(2);
  PERFORM pg_temp.thaw(2); PERFORM pg_temp.hour();
  PERFORM pg_temp.must((pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L)', _t))->>'immediate')::boolean IS FALSE, 'أُنهيت قبل آخر ما دفع');
  PERFORM pg_temp.must((pg_temp.stop(_t)).state = 'ended' AND (SELECT provider_cancel_mode = 'immediate' AND provider_cancel_state = 'pending' FROM public.sponsorships WHERE id = _t), 'لم يُلغَ الموقوف الآن');
  PERFORM pg_temp.must(public.charge_resume_begin(_t, pg_temp.who('sponsor'))->>'code' = 'not_released', 'عاد خصمُ كفالةٍ تنتهي');
  PERFORM public.record_provider_subscription_state(_t, 'cancelled', 'sub-2', now());
  PERFORM pg_temp.must(pg_temp.status(_t) = 'paused' AND public.sponsorship_runs(_t) AND pg_temp.charge(_t) = 'on'
    AND (SELECT provider_cancel_state = 'done' FROM public.sponsorships WHERE id = _t), 'إلغاء الاشتراك أنهى الكفالة قبل موعدها');
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorships SET cancel_effective_at = now() - interval '1 minute' WHERE id = _t;
  SET LOCAL session_replication_role = origin;
  PERFORM public.apply_due_sponsorship_transitions();
  PERFORM pg_temp.must(pg_temp.status(_t) = 'cancelled' AND NOT public.sponsorship_runs(_t), 'لم تنتهِ في موعدها');
  RAISE NOTICE 'PASS — CS-12: من أنهى لا يُوقف ولا يُستأنف';
END $$;
ROLLBACK TO t;

-- CS-13 كلّ نهايةٍ تُنهي صفّ الإيقاف: خروج الطفل، ونزاعٌ على دفعة، وإلغاءٌ من المزوّد.
-- قفل الملفّ المكفول يُثبَت في مجموعته؛ هنا يُكتب الخروج مباشرةً.
ALTER TABLE public.orphans DISABLE TRIGGER guard_locked_orphan;
DO $$
DECLARE _a UUID := pg_temp.stopped(1); _b UUID := pg_temp.stopped(2); _c UUID := pg_temp.stopped(3);
BEGIN
  UPDATE public.orphans SET status = 'archived', exit_reason = 'other' WHERE id = pg_temp.child(1);
  PERFORM public.mark_provider_payment(_b, 'fake', 'pay-1-2', NULL, 'disputed', NULL, 'ev-d', 'dp-1', NULL);
  PERFORM public.record_provider_subscription_state(_c, 'cancelled', 'sub-3', now());
  PERFORM pg_temp.must((SELECT count(*) = 3 AND bool_and(t.state = 'ended' AND s.status IN ('cancelled', 'completed'))
    FROM public.transfer_charge_stops t JOIN public.sponsorships s ON s.id = t.sponsorship_id WHERE s.id IN (_a, _b, _c)), 'كفالةٌ انتهت وصفّ إيقافها حيّ');
  PERFORM pg_temp.must(pg_temp.hour('ok') = 0, 'سُئل المزوّد عن كفالةٍ انتهت');
  RAISE NOTICE 'PASS — CS-13: النهاية تُنهي الإيقاف';
END $$;
ROLLBACK TO t;

-- CS-14 بعد شهر: بندٌ واحد لا يقول لماذا، ورفضٌ بترتيبه، ثم «ننتظر» ثلاثين يوماً، ثم «نردّ وننهي».
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _i UUID; _again UUID; _p UUID; _j JSONB; _batch UUID; _hash TEXT; _call TEXT; _n public.notifications;
BEGIN
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 0, 'بندٌ قبل الشهر');
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '32 days' WHERE orphan_id = pg_temp.child(1);
  PERFORM pg_temp.hour(); PERFORM pg_temp.hour();
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 1, 'لا بند بعد شهر، أو بندان');
  SELECT id INTO _i FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month';
  _j := pg_temp.as_user('plain', 'admin_decision_inbox()');
  PERFORM pg_temp.must(_j::text LIKE '%كفالة محتجزة منذ أكثر من شهر%' AND _j::text !~ 'سببٌ لا يُعرض|review|تجميد', 'الصندوق يقول السبب أو لا يعرض البند');
  _call := format('admin_charge_hold_context(%L)', _i);
  PERFORM pg_temp.want('غير مدير', 'supervisor', _call, 'not_authorised');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _call, 'mfa_required', 'aal1');
  _j := pg_temp.as_user('plain', _call);
  PERFORM pg_temp.must(_j->'payments'->0->>'amount' = '50.00' AND _j->'payments'->0->>'currency' = 'USD' AND jsonb_array_length(_j->'payments') = 1
    AND _j->>'country' = 'LK' AND _j::text !~ 'سببٌ|review|sponsor', 'ما يقرّر به ناقصٌ أو يقول أكثر: ' || _j::text);
  -- الرفض بترتيبه
  PERFORM pg_temp.want('زائر', 'anon', pg_temp.tf_decide(_i, 'wait', 'ننتظر الجهة'), 'no_grant');
  PERFORM pg_temp.want('الكافل', 'sponsor', pg_temp.tf_decide(_i, 'x', ''), 'not_authorised');
  PERFORM pg_temp.want('مديرٌ بجلسةٍ ضعيفة', 'plain', pg_temp.tf_decide(_i, 'x', ''), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('بندٌ آخر', 'plain', pg_temp.tf_decide(gen_random_uuid(), 'x', ''), 'not_found');
  PERFORM pg_temp.want('بلا ملاحظة', 'plain', pg_temp.tf_decide(_i, 'x', 'لا'), 'note_required');
  PERFORM pg_temp.want('قرارٌ مجهول', 'plain', pg_temp.tf_decide(_i, 'cancel', 'ملاحظةٌ كافية'), 'bad_decision');
  PERFORM pg_temp.want('ننتظر', 'plain', pg_temp.tf_decide(_i, 'wait', 'ننتظر جواب الجهة'), 'ok');
  PERFORM pg_temp.want('مرّةً ثانية', 'plain', pg_temp.tf_decide(_i, 'wait', 'ننتظر جواب الجهة'), 'not_found');
  PERFORM pg_temp.hour();
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 0 AND pg_temp.charge(_s) = 'stopped' AND pg_temp.told(_s) = '', 'الانتظار لم يُنتظر');
  UPDATE public.money_issues SET resolved_at = now() - interval '31 days' WHERE id = _i;
  PERFORM pg_temp.hour();
  SELECT id INTO _again FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month' AND status = 'open';
  PERFORM pg_temp.must(_again IS NOT NULL AND _again <> _i, 'لم يُرفع ثانيةً بعد ثلاثين يوماً');

  -- دفعةٌ في تحويلٍ مفتوح تمنع الردّ حتى يُلغى.
  PERFORM pg_temp.thaw(1);
  SELECT id INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  PERFORM pg_temp.settle(_p);
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', date_trunc('month', public.transfer_today())::date));
  _batch := (_j->>'batch')::uuid;
  PERFORM pg_temp.must(_batch IS NOT NULL, 'العتاد: لم يُجهَّز تحويل: ' || _j::text);
  PERFORM pg_temp.freeze(1);
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '32 days' WHERE orphan_id = pg_temp.child(1);
  _call := pg_temp.tf_decide(_again, 'refund', 'طال الانتظار فنردّ');
  PERFORM pg_temp.must(pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _again))->'payments'->0->>'in_open_batch' = 'true', 'لا يعرف أنّ المبلغ في تحويلٍ مفتوح');
  PERFORM pg_temp.want('في تحويلٍ مفتوح', 'plain', _call, 'in_open_batch');
  PERFORM pg_temp.must(pg_temp.status(_s) = 'paused' AND pg_temp.issues(_s, 'charge_held_month') = 1, 'الرفض غيّر شيئاً');
  PERFORM pg_temp.want('إلغاء التحويل', 'preparer', format('transfer_batch_cancel(%L, %L)', _batch, 'نردّ دفعةً منه'), 'ok');
  PERFORM pg_temp.want('نردّ وننهي', 'plain', _call, 'ok');
  PERFORM pg_temp.must((SELECT status = 'completed' AND end_reason = 'admin' AND provider_cancel_state = 'pending' AND provider_cancel_mode = 'immediate'
    FROM public.sponsorships WHERE id = _s) AND (pg_temp.stop(_s)).state = 'ended', 'لم تنتهِ أو لم يُطلب إلغاء اشتراكها');
  PERFORM pg_temp.must((SELECT count(*) = 1 FROM public.transfer_exclusions WHERE payment_id = _p AND reason = 'refund_due' AND lifted_at IS NULL)
    AND pg_temp.issues(_s, 'refund_due') = 1, 'لا وعد بالردّ في المعاملة نفسها');
  PERFORM pg_temp.must(pg_temp.told(_s) = 'sponsorship_hold_refund', 'قيل له غير سطرٍ واحد: ' || pg_temp.told(_s));
  SELECT * INTO _n FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _s;
  PERFORM pg_temp.must(_n.title || _n.body !~ 'طفل|تجميد|محتجز|مراجعة|سببٌ|[0-9]', 'السطر يلمّح إلى السبب: ' || _n.body);
  PERFORM pg_temp.thaw(1);
  PERFORM pg_temp.must((SELECT verdict = 'refund_due' FROM public.transfer_candidates('LK', NULL, NULL, NULL) WHERE source_id = _p), 'رُفع التجميد فصار المردود يُرسل');
  PERFORM pg_temp.must((SELECT count(*) = 2 FROM public.audit_log WHERE action IN ('charge_hold.wait', 'charge_hold.refund')), 'القراران بلا أثر');
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 0, 'رُفع ثانيةً بعد القرار');
  RAISE NOTICE 'PASS — CS-14: قرارٌ بعد شهر بلا سببٍ مذكور، والردّ يحجز الدفعة في لحظته';
END $$;
ROLLBACK TO t;

-- CS-15 ما أُرسل لا يُردّ، وما قبل البدء سُوّي خارج النظام: لا بند إن لم يبقَ ما يُقرَّر فيه.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '40 days'); _p UUID;
BEGIN
  SELECT id INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  PERFORM pg_temp.freeze(1);
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days';
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 1, 'العتاد: لا بند');
  PERFORM pg_temp.tf_sent(_p);
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 0 AND NOT EXISTS (SELECT 1 FROM public.sponsorship_unsent(_s)), 'يُسأل عن ردّ ما أُرسل');
  _s := pg_temp.sp(2, interval '40 days');
  UPDATE public.transfer_settings SET status = 'retired' WHERE org_id = pg_temp.org_a();
  PERFORM pg_temp.open_a('wamy_bears', date_trunc('month', now())::date);
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.sponsorship_unsent(_s)), 'يُعدّ غيرَ مرسلٍ ما سُوّي قبل البدء');
  RAISE NOTICE 'PASS — CS-15: لا يُردّ ما خرج';
END $$;
ROLLBACK TO t;

-- CS-16 كافلٌ أوقفنا خصمه يبقى له ما كان يراه ولو بعد أشهر؛ ومن أوقفها هو تسري عليه المهلة.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _j JSONB;
BEGIN
  INSERT INTO public.child_updates (orphan_id, country_code, kind, caption_ar, status, reviewed_at)
  VALUES (pg_temp.child(1), 'LK', 'note', 'خبرٌ معتمد', 'approved', now());
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorships SET status_changed_at = now() - interval '90 days' WHERE id = _s;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.must(pg_temp.as_user('sponsor', format('sponsors_orphan(%L)', pg_temp.child(1))) = 'true', 'أُغلق عليه ملفّ طفله وخصمُه أوقفناه نحن');
  _j := pg_temp.as_user('sponsor', format('my_child_updates(%L)', pg_temp.child(1)));
  PERFORM pg_temp.must(jsonb_array_length(_j->'items') = 1, 'انقطع عنه خبر الطفل');
  PERFORM pg_temp.must(pg_temp.as_user('sponsor2', format('sponsors_orphan(%L)', pg_temp.child(1))) = 'false', 'فُتح لغير كافله');
  DELETE FROM public.transfer_charge_stops;
  PERFORM pg_temp.must(pg_temp.as_user('sponsor', format('sponsors_orphan(%L)', pg_temp.child(1))) = 'false', 'كفالةٌ موقوفة بغير إيقافنا بقيت مفتوحة');
  RAISE NOTICE 'PASS — CS-16: إيقافنا لا يُنقص ما يراه الكافل';
END $$;
ROLLBACK TO t;

-- CS-17 لا يقرأ الجدولَ ولا ينادي دوالّه أحدٌ من العملاء، ولا يُكتب السبب في سجلّ التحويل.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _r TEXT;
BEGIN
  PERFORM pg_temp.must(NOT has_table_privilege('authenticated', 'public.transfer_charge_stops', 'SELECT') AND NOT has_table_privilege('anon', 'public.transfer_charge_stops', 'SELECT')
    AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.transfer_charge_stops'::regclass), 'الجدول مفتوح');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'plain'] LOOP
    PERFORM pg_temp.want('نداءٌ من العميل', _r, 'transfer_charge_stop_tick()', 'no_grant');
    PERFORM pg_temp.want('نداءٌ من العميل', _r, format('charge_resume_begin(%L, %L)', _s, pg_temp.who('sponsor')), 'no_grant');
    PERFORM pg_temp.want('نداءٌ من العميل', _r, format('mark_charge_pause_result(%L, %L, %L)', (pg_temp.stop(_s)).id, 'resume', 'ok'), 'no_grant');
    PERFORM pg_temp.want('نداءٌ من العميل', _r, format('sponsorship_money_held(%L)', _s), 'no_grant');
  END LOOP;
  PERFORM pg_temp.must((SELECT string_agg(action, ',' ORDER BY id) = 'charge_stopping,charge_stopped' AND bool_and(reason IS NULL)
    FROM public.transfer_audit WHERE entity = 'charge_stop'), 'السجلّ ناقصٌ أو يقول السبب');
  RAISE NOTICE 'PASS — CS-17: الإيقاف خلف الخادم وحده';
END $$;
ROLLBACK TO t;

-- CS-18 خصمٌ وقع قبل أن نطلب الإيقاف ووصل خبره بعده: شهرٌ عاديّ يُقيَّد ويُقال كغيره، ولا يُعاد مالٌ ولا
-- يُعتذر عن خطأ، ولا يتغيّر حال الإيقاف في أيّ طورٍ كان.
DO $$
DECLARE _s UUID; _r JSONB; _n INTEGER; _want TEXT; _st TEXT;
BEGIN
  FOR _n IN 1..4 LOOP
    _s := pg_temp.sp(_n, interval '29 days');
    PERFORM pg_temp.freeze(_n);
    PERFORM pg_temp.hour(CASE WHEN _n > 1 THEN 'ok' END);
    IF _n > 2 THEN PERFORM pg_temp.thaw(_n); PERFORM pg_temp.hour(); END IF;
    IF _n = 4 THEN PERFORM public.charge_resume_begin(_s, pg_temp.who('sponsor')); END IF;
    _want := (ARRAY['stopping', 'stopped', 'released', 'released'])[_n]; _st := pg_temp.status(_s);
    PERFORM pg_temp.must((pg_temp.stop(_s)).state = _want, 'العتاد: ' || (pg_temp.stop(_s)).state);
    _r := public.record_provider_charge(_s, 'fake', 'ev-old-' || _n, 'pay-old-' || _n, NULL, 'sub-' || _n, 50, 'USD', now() - interval '1 hour');
    PERFORM pg_temp.must(_r->>'outcome' = 'recorded' AND NOT (_r->>'held')::boolean, 'خصمٌ سبق الإيقاف عُدّ خطأ: ' || _r::text);
    PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 0 AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = (_r->>'payment_id')::uuid),
      'وُعد بردّ شهرٍ عاديّ');
    PERFORM pg_temp.must(pg_temp.told(_s) = 'sponsorship', 'قيل له غيرُ ما يُقال لكلّ شهر: ' || pg_temp.told(_s));
    PERFORM pg_temp.must((pg_temp.stop(_s)).state = _want AND pg_temp.status(_s) = _st, _want || ' صار ' || (pg_temp.stop(_s)).state || ' والكفالة ' || pg_temp.status(_s));
  END LOOP;
  RAISE NOTICE 'PASS — CS-18: يُحكم بوقت الخصم لا بوقت خبره';
END $$;
ROLLBACK TO t;

-- CS-19 حدث الإيقاف يؤكّد ولو سبق طلبنا. وصفٌّ يقول المزوّد إنّه موقوف يُعرض على صاحبه حين يُرفع الحجز،
-- لا يبقى يطلب إيقافاً تمّ.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '29 days'); _r JSONB;
BEGIN
  PERFORM pg_temp.freeze(1); PERFORM pg_temp.hour();
  PERFORM pg_temp.must((pg_temp.stop(_s)).asked_at IS NULL, 'العتاد: طُلب');
  PERFORM public.record_provider_subscription_state(_s, 'paused', 'sub-1', now());
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped' AND pg_temp.charge(_s) = 'stopped', 'حدث المزوّد ضاع لأننا لم نطلب بعد');
  -- خُصم بعد الطلب وقبل أن يتوقّف لدى المزوّد، ووصل خبره آخراً: خطأٌ يُردّ، وصفُّه يقول «يُطلب» والمزوّد موقوف.
  PERFORM public.record_provider_subscription_state(_s, 'paused', 'sub-1', now() + interval '1 minute');
  _r := public.record_provider_charge(_s, 'fake', 'ev-2', 'pay-2', NULL, 'sub-1', 50, 'USD', now());
  PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping', 'العتاد: ' || (pg_temp.stop(_s)).state);
  PERFORM pg_temp.thaw(1); PERFORM pg_temp.hour();
  PERFORM pg_temp.must((_r->>'held')::boolean AND (pg_temp.stop(_s)).state = 'released' AND pg_temp.charge(_s) = 'released'
    AND NOT EXISTS (SELECT 1 FROM public.charge_pauses_due()), 'موقوفٌ لدى المزوّد ولا يستطيع صاحبه أن يتابع: ' || (pg_temp.stop(_s)).state);
  PERFORM pg_temp.must((public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'ok')::boolean, 'رُفضت ضغطته');
  RAISE NOTICE 'PASS — CS-19: ما أوقفه المزوّد لا يبقى بلا باب';
END $$;
ROLLBACK TO t;

-- CS-20 ضغط «تابع» وضاع الجواب. عاد الحجز: يُطلب الإيقاف من جديد، ولا يُفترض أنّه موقوف. ولم يعد: يُسأل
-- المزوّد حتى يُعرف.
DO $$
DECLARE _s UUID; _r JSONB; _d RECORD; _n INTEGER;
BEGIN
  FOR _n IN 1..3 LOOP
    _s := pg_temp.stopped(_n);
    PERFORM pg_temp.thaw(_n); PERFORM pg_temp.hour();
    _r := public.charge_resume_begin(_s, pg_temp.who('sponsor'));
    PERFORM public.mark_charge_pause_result((_r->>'stop')::uuid, 'resume', 'error', 'timeout');
    -- لا يُسبق جوابٌ ما زال منتظراً.
    PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.charge_pauses_due()), 'سُئل المزوّد وضغطته في الطريق');
    UPDATE public.transfer_charge_stops SET resume_asked_at = now() - interval '5 minutes' WHERE id = (_r->>'stop')::uuid;
    IF _n = 1 THEN
      PERFORM pg_temp.freeze(_n); PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping' AND (pg_temp.stop(_s)).resume_asked_at IS NULL, 'قيل موقوفٌ وقد يكون عاد: ' || (pg_temp.stop(_s)).state);
      -- ما خُصم بموافقته قبل الطلب الجديد شهرٌ عاديّ، وما بعده خطأ.
      PERFORM pg_temp.must(public.charge_stop_verdict(_s, now()) = 'before', 'خصمٌ وافق عليه عُدّ خطأ');
      SELECT * INTO _d FROM public.charge_pauses_due();
      PERFORM pg_temp.must(_d.action = 'pause' AND public.charge_stop_verdict(_s, now()) = 'mistake', 'لم يُطلب إيقافه من جديد');
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'pause', 'ok');
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopped' AND pg_temp.charge(_s) = 'stopped', 'لم يُؤكَّد');
    ELSE
      SELECT * INTO _d FROM public.charge_pauses_due();
      PERFORM pg_temp.must(_d.action = 'check_resume', 'ضغطةٌ ضاع جوابها لا يُسأل عنها');
      PERFORM public.mark_charge_pause_result(_d.stop_id, 'resume', CASE _n WHEN 2 THEN 'ok' ELSE 'unchanged' END);
      IF _n = 2 THEN
        PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'restarted' AND pg_temp.status(_s) = 'active' AND pg_temp.charge(_s) = 'on', 'عاد لدى المزوّد ولم تعد عندنا');
      ELSE
        PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'released' AND NOT EXISTS (SELECT 1 FROM public.charge_pauses_due()), 'سُئل ثانيةً عن أمرٍ عُرف');
        PERFORM pg_temp.must((public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'ok')::boolean, 'لا يستطيع أن يضغط من جديد');
      END IF;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS — CS-20: ضغطةٌ ضاع جوابها لا تترك بطاقةً تُخصم وصاحبها يقرأ «موقوف»';
END $$;
ROLLBACK TO t;

-- CS-21 الأقرب خصماً أوّلاً، والمجهول موعدُه قبله، وما له بندٌ عند الإدارة آخراً، ولا يُسأل عن صفٍّ مرّتين في دور.
DO $$
DECLARE _far UUID := pg_temp.sp(1, interval '28 days'); _near UUID := pg_temp.sp(2, interval '30 days'); _mid UUID := pg_temp.sp(3, interval '29 days'); _seen UUID[]; _one UUID;
BEGIN
  PERFORM pg_temp.freeze(1); PERFORM pg_temp.freeze(2); PERFORM pg_temp.freeze(3);
  PERFORM public.transfer_charge_stop_tick(1);
  PERFORM pg_temp.must((pg_temp.stop(_near)).state = 'stopping' AND (SELECT count(*) = 1 FROM public.transfer_charge_stops), 'لم يبدأ بالأقرب خصماً');
  PERFORM pg_temp.hour();
  SELECT array_agg(d.stop_id) INTO _seen FROM public.charge_pauses_due(1) d;
  SELECT d.stop_id INTO _one FROM public.charge_pauses_due(1, _seen) d;
  _seen := _seen || _one;
  SELECT d.stop_id INTO _one FROM public.charge_pauses_due(1, _seen) d;
  _seen := _seen || _one;
  PERFORM pg_temp.must((SELECT array_agg(t.sponsorship_id ORDER BY array_position(_seen, t.id)) FROM public.transfer_charge_stops t) = ARRAY[_near, _mid, _far], 'الترتيب ليس بموعد الخصم');
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.charge_pauses_due(50, _seen)), 'سُئل عن صفٍّ مرّتين في الدور');
  PERFORM public.mark_charge_pause_result((pg_temp.stop(_near)).id, 'pause', 'unsupported', 'المزوّد غير مضبوط');
  SELECT d.stop_id INTO _one FROM public.charge_pauses_due(1) d;
  PERFORM pg_temp.must(_one = (pg_temp.stop(_mid)).id AND pg_temp.issues(_near, 'charge_stop_failed') = 1, 'ما وصل الإدارة يسبق غيره');
  RAISE NOTICE 'PASS — CS-21: الأقرب خصماً أوّلاً';
END $$;
ROLLBACK TO t;

-- CS-22 عشرة آلاف كفالة وثلاثمئةٌ محتجزة: كلّ نداءٍ من نداءَي الدور دون ثانيتين.
DO $$
DECLARE _org UUID := pg_temp.org_a(); _t TIMESTAMPTZ; _r JSONB;
BEGIN
  SET LOCAL session_replication_role = replica;
  INSERT INTO auth.users (id, email) SELECT md5('u' || i)::uuid, 'many' || i || '@example.test' FROM generate_series(1, 10000) i;
  INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
  SELECT md5('o' || i)::uuid, 'MANY-' || i, 'طفل', _org, 'LK', 'LK', 200, 'USD', 'approved', now() FROM generate_series(1, 10000) i;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id)
  SELECT md5('s' || i)::uuid, md5('u' || i)::uuid, md5('o' || i)::uuid, 50, 'USD', 'active', 'fake', 'sub-many-' || i FROM generate_series(1, 10000) i;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, period_start, invoice_no)
  SELECT md5('s' || i)::uuid, md5('u' || i)::uuid, 50, 'USD', 'paid', 'fake', 'many-' || i || '-' || m, now() - make_interval(months => m),
         date_trunc('month', now() - make_interval(months => m))::date, 'MANY-' || i || '-' || m FROM generate_series(1, 10000) i, generate_series(1, 4) m;
  INSERT INTO public.sponsorship_billing (sponsorship_id, provider, provider_status, provider_status_at, next_charge_on)
  SELECT md5('s' || i)::uuid, 'fake', 'active', now(), now() + make_interval(days => i % 30, hours => 1) FROM generate_series(1, 10000) i;
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by, frozen_at)
  SELECT md5('o' || i)::uuid, 'سببٌ لا يُعرض', 'review', pg_temp.who('officer'), now() - interval '40 days' FROM generate_series(1, 300) i;
  SET LOCAL session_replication_role = origin;
  ANALYZE public.sponsorships; ANALYZE public.sponsorship_payments; ANALYZE public.orphans; ANALYZE public.sponsorship_billing; ANALYZE public.orphan_freezes;
  _t := clock_timestamp(); _r := public.transfer_charge_stop_tick();
  PERFORM pg_temp.must((_r->>'asked')::int = 30 AND clock_timestamp() - _t < interval '2 seconds', 'دور الإيقاف: ' || _r::text || ' في ' || (clock_timestamp() - _t));
  _t := clock_timestamp(); _r := public.charge_held_month_tick();
  PERFORM pg_temp.must((_r->>'raised')::int = 300 AND clock_timestamp() - _t < interval '2 seconds', 'دور الشهر: ' || _r::text || ' في ' || (clock_timestamp() - _t));
  RAISE NOTICE 'PASS — CS-22: الدور دون ثانيتين بعشرة آلاف كفالة';
END $$;
ROLLBACK TO t;
-- كفالةٌ محتجزة منذ `_held` ولها بندٌ مفتوح. `_bank` بتحويلٍ بنكي أكّدته الإدارة: لا اشتراك لدى مزوّد.
CREATE FUNCTION pg_temp.month_held(_n INTEGER, _bank BOOLEAN DEFAULT false, _held INTERVAL DEFAULT '35 days') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID;
BEGIN
  IF _bank THEN
    SET LOCAL session_replication_role = replica;
    INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, provider, started_at)
    VALUES (pg_temp.who('sponsor'), pg_temp.child(_n), 50, 'USD', 'active', 'manual', now() - interval '40 days') RETURNING id INTO _s;
    INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref, paid_at, period_start, invoice_no)
    VALUES (_s, pg_temp.who('sponsor'), 50, 'USD', 'paid', 'manual', 'BANK-IN-' || _n, now() - interval '40 days',
            date_trunc('month', now() - interval '40 days')::date, 'BANK-' || _n);
    SET LOCAL session_replication_role = origin;
  ELSE
    _s := pg_temp.sp(_n, interval '40 days');
  END IF;
  PERFORM pg_temp.freeze(_n);
  UPDATE public.orphan_freezes SET frozen_at = now() - _held WHERE orphan_id = pg_temp.child(_n);
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 1, 'العتاد: لا بند');
  RETURN _s;
END $$;
CREATE FUNCTION pg_temp.issue(_s UUID, _kind TEXT) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.money_issues WHERE sponsorship_id = _s AND kind = _kind ORDER BY (status = 'open') DESC, created_at DESC LIMIT 1 $$;
CREATE FUNCTION pg_temp.paid_sp(_n INTEGER) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM public.sponsorships WHERE orphan_id = pg_temp.child(_n) ORDER BY created_at DESC LIMIT 1 $$;
CREATE FUNCTION pg_temp.inbox_has(_issue UUID) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_decision_inbox()')) x WHERE x->>'kind' = 'money_issue' AND x->>'id' = _issue::text) $$;
-- يغلقه مدير: بما رآه من فتحه إن قيل، وبلا ذلك كما يفعل الكودُ المنشور اليوم.
CREATE FUNCTION pg_temp.hand_close(_i UUID, _view TEXT DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user('plain', format('admin_resolve_money_issue(%L, %L', _i, 'نظرتُ في لوحة المزوّد') || CASE WHEN _view IS NULL THEN ')' ELSE format(', %L)', _view) END);
  RETURN 'closed';
EXCEPTION WHEN OTHERS THEN RETURN CASE SQLERRM WHEN 'stale_view' THEN SQLERRM ELSE SQLSTATE END; END $$;
-- بصمةُ ما على الشاشة الآن: بندُ الصندوق، أو صفُّ مراجعة الضيف.
CREATE FUNCTION pg_temp.view_of(_id UUID) RETURNS text LANGUAGE sql AS $$
  SELECT x->>'view' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_decision_inbox()') || pg_temp.as_user('plain', 'admin_guest_review_queue()')) x WHERE x->>'id' = _id::text $$;
-- ما يقوله الصندوق عن إغلاقٍ سبق.
CREATE FUNCTION pg_temp.closed_before(_id UUID) RETURNS jsonb LANGUAGE sql AS $$
  SELECT x->'closed' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_decision_inbox()')) x WHERE x->>'id' = _id::text $$;
CREATE FUNCTION pg_temp.tried(_call TEXT) RETURNS text LANGUAGE plpgsql AS $$
BEGIN PERFORM pg_temp.as_user('plain', _call); RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;
-- نوع البند كما تعرضه الشاشة.
CREATE FUNCTION pg_temp.shown(_i UUID) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.as_user('plain', format('admin_money_issue_kind(%L)', _i)) #>> '{}' $$;
CREATE FUNCTION pg_temp.twice(_src UUID) RETURNS numeric LANGUAGE sql AS $$
  SELECT COALESCE(sum(amount), 0) FROM public.money_issues WHERE kind = 'refund_twice' AND status = 'open' AND detail->>'source_id' = _src::text $$;
-- أين يُسجَّل كسبُ منازعة هذه الدفعة: البنودُ التي تعرض زرّه في الصندوق كما تسمّيها الشاشة، وصفُّ مراجعة الضيف وهو منازَع.
CREATE FUNCTION pg_temp.places_to_win(_src UUID) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p, ',' ORDER BY p), '') FROM (
    SELECT pg_temp.shown(m.id) AS p FROM public.money_issues m WHERE m.status = 'open' AND _src::text IN (m.detail->>'payment_id', m.detail->>'source_id')
    UNION ALL SELECT 'guest' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_guest_review_queue()')) x WHERE x->>'id' = _src::text AND x->>'status' = 'disputed') q
   WHERE p IN ('payment_disputed', 'refund_twice_disputed', 'guest') $$;
CREATE FUNCTION pg_temp.bank_out(_i UUID, _amount NUMERIC, _confirm BOOLEAN DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('خرج من البنك', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %s)', _i, public.transfer_today() - 1, 'BANK-' || gen_random_uuid(), 'لا يردّه المزوّد', _amount), 'ok');
  IF _confirm THEN PERFORM pg_temp.want('رآه آخر', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok'); END IF;
END $$;
CREATE FUNCTION pg_temp.paid_of(_s UUID) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM public.sponsorship_payments WHERE sponsorship_id = _s $$;
SAVEPOINT t;

-- CS-23 رُفع الحجز، أو خرج المال، أو بدأ حجزٌ جديد، والبند ما زال مفتوحاً حتى الدور التالي: لا قرار، ولا تنتهي
-- كفالةٌ سليمة ولا يُوعد صاحبها بردٍّ، ويُغلق البند.
DO $$
DECLARE _r RECORD; _s UUID; _i UUID;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
      (1, 'hold_lifted', $q$SELECT pg_temp.thaw(1)$q$),
      (2, 'nothing_held', $q$SELECT pg_temp.tf_sent(pg_temp.paid_of(%L))$q$),
      (3, 'held_less', $q$SELECT pg_temp.thaw(3), pg_temp.freeze(3)$q$)) v(n, code, run) LOOP
    _s := pg_temp.month_held(_r.n); _i := pg_temp.issue(_s, 'charge_held_month');
    EXECUTE CASE WHEN _r.n = 2 THEN format(_r.run, _s) ELSE _r.run END;
    PERFORM pg_temp.want('سياق ' || _r.code, 'plain', format('admin_charge_hold_context(%L)', _i), _r.code);
    PERFORM pg_temp.want('ردٌّ والحال ' || _r.code, 'plain', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), _r.code);
    PERFORM pg_temp.must((SELECT end_reason IS NULL AND ended_at IS NULL AND provider_cancel_state IS NULL FROM public.sponsorships WHERE id = _s),
      'أُنهيت كفالةٌ والحال ' || _r.code);
    PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 0 AND pg_temp.issues(_s, 'charge_held_month') = 0
      AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = pg_temp.paid_of(_s)), 'وعدٌ بردٍّ أو بندٌ باقٍ والحال ' || _r.code);
    PERFORM pg_temp.must(pg_temp.told(_s) NOT LIKE '%sponsorship_hold_refund%', 'قيل له إنّها انتهت');
  END LOOP;
  RAISE NOTICE 'PASS — CS-23: قرارٌ على حجزٍ لم يعد قائماً يُرفض ولا يُنهي شيئاً';
END $$;
ROLLBACK TO t;

-- CS-24 كفالةٌ بتحويلٍ بنكي: لا إلغاء يُطلب من مزوّد، والردّ باليد يسجّله مديرٌ ويؤكّده آخر، ثم يقع ما يقع بعد
-- حدث المزوّد: دفعةٌ مردودة، وإشعار دائنٍ واحد، وخبرٌ لصاحبها، والبند والوعد يُغلقان.
DO $$
DECLARE _s UUID := pg_temp.month_held(1, true); _i UUID := pg_temp.issue(_s, 'charge_held_month'); _p UUID := pg_temp.paid_of(_s);
        _j JSONB; _rec TEXT; _dec TEXT; _day DATE := public.transfer_today() - 1; _card UUID;
BEGIN
  PERFORM pg_temp.want('نردّ وننهي', 'plain', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.must((SELECT status = 'completed' AND provider_cancel_state IS NULL AND provider_cancel_mode IS NULL FROM public.sponsorships WHERE id = _s),
    'طُلب إلغاء اشتراكٍ لا وجود له');
  _i := pg_temp.issue(_s, 'refund_due');
  PERFORM pg_temp.must((SELECT provider = 'manual' AND amount = 50 FROM public.money_issues WHERE id = _i), 'لا بندَ ردٍّ بنكيّ');
  PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_decision_inbox()')::text LIKE '%مبلغ يجب رده بتحويل بنكي%', 'البند لا يقول إنّه تحويلٌ بنكي');
  _rec := 'admin_bank_refund_record(%L, %L, %L, %L, 50)'; _dec := 'admin_bank_refund_decide(%L, %L, %L, %L)';
  PERFORM pg_temp.want('زائر', 'anon', format('admin_bank_refund_context(%L)', _i), 'no_grant');
  PERFORM pg_temp.want('مشرف', 'supervisor', format(_rec, _i, _day, 'OUT-1', 'رُدّ من حساب الندوة'), 'not_authorised');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('بندٌ آخر', 'plain', format(_rec, gen_random_uuid(), _day, 'OUT-1', 'رُدّ من حساب الندوة'), 'not_found');
  PERFORM pg_temp.want('بلا سبب', 'plain', format(_rec, _i, _day, 'OUT-1', ''), 'note_required');
  PERFORM pg_temp.want('بلا مرجع', 'plain', format(_rec, _i, _day, ' ', 'رُدّ من حساب الندوة'), 'bad_reference');
  PERFORM pg_temp.want('غداً', 'plain', format(_rec, _i, public.transfer_today() + 1, 'OUT-1', 'رُدّ من حساب الندوة'), 'bad_date');
  PERFORM pg_temp.want('قبل أن يُدفع', 'plain', format(_rec, _i, _day - 90, 'OUT-1', 'رُدّ من حساب الندوة'), 'bad_date');
  PERFORM pg_temp.want('مرجع ما وصل', 'plain', format(_rec, _i, _day, 'bank-in-1', 'رُدّ من حساب الندوة'), 'reference_used');
  PERFORM pg_temp.want('تأكيدُ ما لم يُسجَّل', 'finance', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'not_recorded');
  PERFORM pg_temp.want('يُسجَّل', 'plain', format(_rec, _i, _day, 'OUT-1', 'رُدّ من حساب الندوة'), 'ok');
  PERFORM pg_temp.want('يُسجَّل ثانيةً', 'finance', format(_rec, _i, _day, 'OUT-2', 'رُدّ من حساب الندوة'), 'already_recorded');
  PERFORM pg_temp.must((SELECT status = 'paid' FROM public.sponsorship_payments WHERE id = _p) AND pg_temp.told(_p) = '', 'التسجيل وحده غيّر الدفعة');
  PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_decision_inbox()')::text LIKE '%ينتظر تأكيد مديرٍ آخر%', 'الصندوق لا يقول إنّه ينتظر مديراً آخر');
  _j := pg_temp.as_user('plain', format('admin_bank_refund_context(%L)', _i));
  PERFORM pg_temp.must((_j->>'amount')::numeric = 50 AND _j->'recorded'->>'reference' = 'OUT-1' AND (_j->'recorded'->>'mine')::boolean, 'السياق: ' || _j::text);
  PERFORM pg_temp.want('من سجّله يؤكّده', 'plain', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'same_person');
  PERFORM pg_temp.want('ليس في الكشف', 'finance', format(_dec, _i, false, 'ليس في كشف الحساب', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 1 AND (SELECT status = 'paid' FROM public.sponsorship_payments WHERE id = _p), 'الرفض أغلق البند');
  PERFORM pg_temp.want('يُسجَّل بمرجعه بعد الرفض', 'plain', format(_rec, _i, _day, 'OUT-1', 'رُدّ من حساب الندوة'), 'ok');
  PERFORM pg_temp.want('مديرٌ آخر يؤكّد', 'finance', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.must((SELECT status = 'refunded' AND refunded_amount = 50 FROM public.sponsorship_payments WHERE id = _p)
    AND (SELECT count(*) = 1 AND min(credit_note_no) LIKE 'CN-%' AND min(payment_ref) = 'OUT-1' FROM public.sponsorship_refund_events WHERE payment_id = _p),
    'الدفعة ليست مردودةً بإشعار دائنٍ واحد');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 0 AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL), 'البند أو الوعد باقٍ');
  PERFORM pg_temp.must(pg_temp.told(_p) = 'sponsorship_payment' AND (SELECT count(*) = 4 FROM public.audit_log WHERE action LIKE 'bank_refund.%'), 'الخبر أو الأثر ناقص');
  PERFORM pg_temp.want('بعد إغلاقه', 'finance', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'not_found');
  _card := pg_temp.month_held(3);
  PERFORM pg_temp.want('نردّ البطاقة', 'plain', pg_temp.tf_decide(pg_temp.issue(_card, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.must((SELECT provider_cancel_state = 'pending' FROM public.sponsorships WHERE id = _card), 'اشتراك البطاقة لا يُلغى');
  RAISE NOTICE 'PASS — CS-24: التحويل البنكي يُردّ باليد بمديرين، ويُقيَّد كأيّ ردّ';
END $$;
ROLLBACK TO t;

-- CS-25 مديرٌ يملك الجهة لا يقرّر في مالها: لا القرار بعد شهر، ولا الردّ البنكي تسجيلاً وتأكيداً.
DO $$
DECLARE _s UUID := pg_temp.month_held(1, true); _i UUID := pg_temp.issue(_s, 'charge_held_month');
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin') ON CONFLICT DO NOTHING;
  PERFORM pg_temp.want('سياق', 'owner', format('admin_charge_hold_context(%L)', _i), 'person_is_org');
  PERFORM pg_temp.want('ننتظر', 'owner', pg_temp.tf_decide(_i, 'wait', 'ننتظر جواب الجهة'), 'person_is_org');
  PERFORM pg_temp.want('نردّ', 'owner', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'person_is_org');
  PERFORM pg_temp.want('غيره', 'plain', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'ok');
  _i := pg_temp.issue(_s, 'refund_due');
  PERFORM pg_temp.want('يسجّل', 'owner', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, public.transfer_today(), 'OUT-9', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)), 'person_is_org');
  PERFORM pg_temp.want('يسجّل غيره', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, public.transfer_today(), 'OUT-9', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)), 'ok');
  PERFORM pg_temp.want('يؤكّد', 'owner', format('admin_bank_refund_decide(%L, %L, %L, %L)', _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'person_is_org');
  RAISE NOTICE 'PASS — CS-25: صاحب الجهة لا يقرّر في مالها';
END $$;
ROLLBACK TO t;

-- CS-26 وعدٌ بردٍّ نازعه صاحبه لدى بنكه: لا يُطلب من الإدارة ردّه ثانيةً، ولا يُرسل، ويعود البند بما بقي إن كسبناها.
DO $$
DECLARE _s UUID := pg_temp.month_held(1); _p UUID := pg_temp.paid_of(_s); _g UUID; _r RECORD;
BEGIN
  SET LOCAL session_replication_role = replica;
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  UPDATE public.guest_supports SET sponsorship_id = _s WHERE id = _g;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('نردّ وننهي', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 2, 'العتاد: ليس بندين');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-1', NULL, 'refunded', 20, 'evt-part', 'ref-part', 'USD');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-1', NULL, 'disputed', NULL, 'evt-d', NULL, 'USD');
  PERFORM public.mark_guest_payment(_g, 'disputed', NULL, (SELECT provider_payment_id FROM public.guest_supports WHERE id = _g), 'evt-g', NULL, 'USD');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 0, 'يُطلب ردُّ ما استعاده صاحبه من بنكه');
  PERFORM pg_temp.must((SELECT count(*) = 2 FROM public.transfer_exclusions WHERE reason = 'refund_due' AND lifted_at IS NULL
    AND (payment_id = _p OR guest_support_id = _g)), 'زال الحجز مع النزاع');
  PERFORM pg_temp.want('كسبناها', 'finance', format('admin_sponsorship_dispute_won(%L, %L)', _p, 'حُسمت المنازعة لنا'), 'ok');
  PERFORM pg_temp.want('وكسبنا الضيف', 'finance', format('admin_guest_review_resolve(%L, %L, %L)', _g, 'dispute_won', 'حُسمت المنازعة لنا'), 'ok');
  PERFORM pg_temp.must((SELECT array_agg(amount ORDER BY amount) = ARRAY[30.00, 50.00] FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due' AND status = 'open'),
    'لم يعد البند بما بقي: ' || (SELECT COALESCE(string_agg(kind || ' ' || status || ' ' || amount, ', '), 'لا شيء') FROM public.money_issues WHERE sponsorship_id = _s));
  RAISE NOTICE 'PASS — CS-26: النزاع يُغلق بند الردّ ويحفظ الوعد';
END $$;
ROLLBACK TO t;

-- CS-27 ردُّ شهر الضيف الذي وعدنا به لا يعود إلى صفّ المراجعة: قراره سابق. وما لم نَعِد به يعود.
DO $$
DECLARE _r RECORD; _g UUID; _s UUID;
BEGIN
  FOR _r IN SELECT * FROM (VALUES (1, true, false), (2, false, false), (3, true, true)) v(n, promised, queued) LOOP
    _g := pg_temp.tf_claimed_guest(pg_temp.child(_r.n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
    SELECT sponsorship_id INTO _s FROM public.guest_supports WHERE id = _g;
    SET LOCAL session_replication_role = replica;
    UPDATE public.guest_supports SET reviewed_at = CASE WHEN NOT _r.queued THEN now() END, review_reason = CASE WHEN _r.queued THEN 'amount_mismatch' END WHERE id = _g;
    SET LOCAL session_replication_role = origin;
    IF _r.promised THEN
      INSERT INTO public.transfer_exclusions (guest_support_id, reason, note, created_by) VALUES (_g, 'refund_due', 'يُردّ هذا المبلغ إلى صاحبه', pg_temp.who('plain'));
    END IF;
    PERFORM public.mark_guest_payment(_g, 'refunded', 50, (SELECT provider_payment_id FROM public.guest_supports WHERE id = _g), 'evt-' || _r.n, NULL, 'USD');
    PERFORM pg_temp.must((SELECT status = 'refunded' FROM public.guest_supports WHERE id = _g), 'العتاد: لم يُردّ');
    PERFORM pg_temp.must((pg_temp.as_user('plain', 'admin_guest_review_queue()')::text LIKE '%' || _g || '%') = (NOT _r.promised OR _r.queued),
      CASE WHEN _r.queued THEN 'ضاع ما كان ينتظر المراجعة' WHEN _r.promised THEN 'ردٌّ وعدنا به عاد إلى المراجعة' ELSE 'ردٌّ لم نَعِد به لا يُراجع' END);
  END LOOP;
  PERFORM pg_temp.must((SELECT count(*) = 3 FROM public.guest_refund_events), 'ضاع سجلّ الردّ');
  RAISE NOTICE 'PASS — CS-27: ردٌّ قرّرناه لا يُسأل عنه مرّتين';
END $$;
ROLLBACK TO t;

-- CS-28 تعديل سبب التجميد لا يعيد عدّ الشهر.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '40 days'); _j JSONB; _since TIMESTAMPTZ := now() - interval '29 days';
BEGIN
  PERFORM pg_temp.want('يُجمَّد', 'officer', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'مراجعةٌ للأوراق', 'documents'), 'ok');
  UPDATE public.orphan_freezes SET frozen_at = _since;
  PERFORM pg_temp.want('يُعدَّل سببه', 'officer', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'مراجعةٌ أوسع للأوراق', 'documents'), 'ok');
  PERFORM pg_temp.must((SELECT reason = 'مراجعةٌ أوسع للأوراق' AND frozen_at = _since FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1))
    AND public.sponsorship_held_since(_s) = _since, 'عاد العدّ من اليوم');
  RAISE NOTICE 'PASS — CS-28: بدء التجميد لا يتغيّر بتعديل سببه';
END $$;
ROLLBACK TO t;

-- CS-29 من أوقفنا خصمه تصله أخبار طفله في الرحلات كما كانت. ومن أوقفها هو أو انتهت كفالته لا.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _own UUID := pg_temp.sp(2, interval '20 days');
BEGIN
  PERFORM pg_temp.must(pg_temp.status(_s) = 'paused' AND public.cc_journey_sponsorship_live(_s), 'أوقفنا خصمه فانقطعت عنه أخبار طفله');
  PERFORM pg_temp.must(public.cc_journey_sponsorship_live(_own), 'العتاد: الجارية لا تُعدّ');
  UPDATE public.sponsorships SET status = 'paused' WHERE id = _own;
  PERFORM pg_temp.must(NOT public.cc_journey_sponsorship_live(_own), 'من أوقفها بنفسه يُكتب إليه');
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now() WHERE id = _s;
  PERFORM pg_temp.must(NOT public.cc_journey_sponsorship_live(_s), 'يُكتب إلى من انتهت كفالته');
  RAISE NOTICE 'PASS — CS-29: إيقافنا نحن لا يقطع أخبار الطفل';
END $$;
ROLLBACK TO t;

-- CS-30 قرارُ الردّ قائم، ثم وصل خبر خصمٍ سبق نهايتها: موعودٌ بردّه، ويُقال له ذلك. وبلا قرارٍ لا يوعد بشيء.
DO $$
DECLARE _s UUID := pg_temp.month_held(1); _body TEXT;
BEGIN
  PERFORM pg_temp.want('نردّ وننهي', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  DELETE FROM public.notifications WHERE user_id = pg_temp.who('sponsor');
  PERFORM pg_temp.must(public.record_provider_charge(_s, 'fake', 'ev-late', 'pay-late', NULL, NULL, 50, 'USD', now() - interval '1 hour')->>'outcome' = 'recorded', 'خصمٌ سبق نهايتها لم يُقيَّد');
  SELECT body INTO _body FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _s;
  PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 2, 'لم يُفتح بند ردّه');
  PERFORM pg_temp.must(pg_temp.told(_s) = 'sponsorship_late_refund' AND _body LIKE '%سنرده إليك، ولا شيء مطلوب منك.%', 'قيل له إنه وصل ولم يُقل إنه يُردّ: ' || COALESCE(_body, 'لا شيء'));

  _s := pg_temp.sp(2, interval '20 days');
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), cancel_requested_at = now(), end_reason = 'sponsor_cancelled' WHERE id = _s;
  PERFORM pg_temp.must(public.record_provider_charge(_s, 'fake', 'ev-late-2', 'pay-late-2', NULL, NULL, 50, 'USD', now() - interval '1 hour')->>'outcome' = 'recorded', 'خصمٌ سبق إنهاءه لم يُقيَّد');
  SELECT body INTO _body FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _s;
  PERFORM pg_temp.must(pg_temp.told(_s) = 'sponsorship_late_end' AND _body NOT LIKE '%سنرد%', 'وُعد بردّ شهرٍ يصل إلى الطفل: ' || COALESCE(_body, 'لا شيء'));
  RAISE NOTICE 'PASS — CS-30: خصمٌ متأخّر بعد قرار الردّ يقول إنه يُردّ، ولا يوعد به غيره';
END $$;
ROLLBACK TO t;

-- CS-31 طفلٌ مجمّد للمراجعة أو الحماية: المدير ينتظر ولا ينهي كفالته بالردّ، والجواب واحدٌ في الحالين، والمسؤول يردّ.
-- ونقصُ الأوراق للمديرين كلّهم. وما انتهت كفالته أو غادر طفلها لا يسأل المدير فيه عن تجميد.
DO $$
DECLARE _s UUID; _i UUID; _code TEXT; _n INT := 0; _j JSONB; _ctx JSONB := '[]';
BEGIN
  FOREACH _code IN ARRAY ARRAY['review', 'safeguarding'] LOOP
    _n := _n + 1; _s := pg_temp.month_held(_n); _i := pg_temp.issue(_s, 'charge_held_month');
    UPDATE public.orphan_freezes SET reason_code = _code WHERE orphan_id = pg_temp.child(_n);
    _j := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _i));
    _ctx := _ctx || jsonb_build_array(_j - 'payments' - 'view');
    PERFORM pg_temp.must((_j->>'officer_decides')::boolean, 'الشاشة لا تعرف أنّ الردّ للمسؤول: ' || _j::text);
    PERFORM pg_temp.want('يردّ مديرٌ ' || _code, 'plain', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'officer_decides');
    PERFORM pg_temp.must((SELECT status = 'active' FROM public.sponsorships WHERE id = _s) OR (SELECT status = 'paused' FROM public.sponsorships WHERE id = _s), 'انتهت كفالة طفلٍ مجمّد');
    PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = 0, 'وُعد بردٍّ بلا مسؤول');
  END LOOP;
  PERFORM pg_temp.must(_ctx->0 = _ctx->1, 'الشاشة تفرّق بين المراجعة والحماية: ' || _ctx::text);
  -- وينتظر المدير فيها كغيرها
  PERFORM pg_temp.want('ينتظر', 'plain', pg_temp.tf_decide(pg_temp.issue(pg_temp.paid_sp(1), 'charge_held_month'), 'wait', 'ننتظر المراجعة'), 'ok');
  -- والمسؤول يردّ
  _j := pg_temp.as_user('officer', format('admin_charge_hold_context(%L)', _i));
  PERFORM pg_temp.must(NOT (_j->>'officer_decides')::boolean, 'المسؤول يُردّ إلى نفسه');
  PERFORM pg_temp.want('يردّ المسؤول', 'officer', pg_temp.tf_decide(_i, 'refund', 'أُغلقت المراجعة فنردّ'), 'ok');
  RAISE NOTICE 'PASS — CS-31: لا تنتهي كفالة طفلٍ مجمّدٍ للمراجعة أو الحماية بلا مسؤول الحماية';
END $$;
ROLLBACK TO t;

-- CS-32 طلبنا الإيقاف، ثم خُصم، ثم انتهت الكفالة قبل أن يصل خبر الخصم: خصمٌ أخذناه بالخطأ كما لو وصل خبره في وقته، يُردّ ولا يُسأل
-- عنه. وما خُصم قبل طلب الإيقاف، أو بعد أن ضغط صاحبها «تابع»، شهرٌ عاديّ.
DO $$
DECLARE _s UUID := pg_temp.stopped(1); _j JSONB; _k TEXT; _p UUID;
BEGIN
  UPDATE public.transfer_charge_stops SET wrong_from = now() - interval '2 hours' WHERE sponsorship_id = _s;
  FOREACH _k IN ARRAY ARRAY['after', 'before', 'consented'] LOOP
    BEGIN
      IF _k = 'consented' THEN UPDATE public.transfer_charge_stops SET resume_asked_at = now() - interval '90 minutes' WHERE sponsorship_id = _s; END IF;
      UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), cancel_requested_at = now(), end_reason = 'sponsor_cancelled' WHERE id = _s;
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'ended', 'العتاد: لم يُغلق الإيقاف بنهايتها');
      _j := public.record_provider_charge(_s, 'fake', 'ev-32', 'pay-32', NULL, 'sub-1', 50, 'USD', now() - CASE _k WHEN 'before' THEN interval '3 hours' ELSE interval '1 hour' END);
      _p := (_j->>'payment_id')::uuid;
      PERFORM pg_temp.must(_j->>'outcome' = 'recorded', 'لم يُقيَّد: ' || _j::text);
      PERFORM pg_temp.must((SELECT count(*) FROM public.transfer_exclusions WHERE payment_id = _p AND mistake AND lifted_at IS NULL) = CASE _k WHEN 'after' THEN 1 ELSE 0 END
        AND pg_temp.issues(_s, 'refund_due') = CASE _k WHEN 'after' THEN 1 ELSE 0 END, _k || ': وعدُ الردّ ليس كما وقع الخصم');
      PERFORM pg_temp.must((pg_temp.told(_s) LIKE '%sponsorship_charge_mistake%') = (_k = 'after'), _k || ': قيل له غير ما وقع: ' || pg_temp.told(_s));
      RAISE EXCEPTION 'undo' USING ERRCODE = 'CS032';
    EXCEPTION WHEN SQLSTATE 'CS032' THEN NULL; END;
  END LOOP;
  RAISE NOTICE 'PASS — CS-32: خصمٌ بعد طلب الإيقاف يُردّ ولو وصل خبره بعد نهايتها';
END $$;
ROLLBACK TO t;
-- CS-33 رُدّ بعضُ ما يُسأل عنه، أو نُوزع، أو كُسبت منازعته، بالبطاقة وفي شهر الضيف: سطر «اليوم» يقول ما تقوله ورقته من المعاملة
-- نفسها، لا بعد دور الساعة. وما لم يبقَ فيه شيءٌ لا يبقى سطرُه.
CREATE FUNCTION pg_temp.row_is_sheet(_s UUID, _when TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _row NUMERIC := (SELECT amount FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month' AND status = 'open');
        _sheet NUMERIC := (SELECT sum(u.amount) FROM public.sponsorship_unsent(_s) u WHERE NOT u.undecided);
BEGIN
  PERFORM pg_temp.must(_row IS NOT DISTINCT FROM _sheet, _when || ': السطر ' || COALESCE(_row::text, 'لا سطر') || ' والورقة ' || COALESCE(_sheet::text, 'لا شيء'));
END $$;
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '40 days'); _g UUID; _gs UUID; _ref TEXT;
BEGIN
  PERFORM pg_temp.must(public.record_provider_charge(_s, 'fake', 'ev-b', 'pay-b', NULL, 'sub-1', 50, 'USD', now() - interval '9 days')->>'outcome' = 'recorded', 'العتاد: لا شهر ثانٍ');
  SET LOCAL session_replication_role = replica;
  _g := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  SELECT sponsorship_id, provider_payment_id INTO _gs, _ref FROM public.guest_supports WHERE id = _g;
  UPDATE public.sponsorships SET status = 'active', provider = 'fake', provider_subscription_id = 'sub-g' WHERE id = _gs;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.must(public.record_provider_charge(_gs, 'fake', 'ev-g2', 'pay-g2', NULL, 'sub-g', 50, 'USD', now() - interval '9 days')->>'outcome' = 'recorded', 'العتاد: لا شهر ثانٍ للضيف');
  PERFORM pg_temp.freeze(1); PERFORM pg_temp.freeze(2);
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days';
  PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_held_month') = 1 AND pg_temp.issues(_gs, 'charge_held_month') = 1, 'العتاد: لا سؤال');
  PERFORM pg_temp.row_is_sheet(_s, 'في أوّله'), pg_temp.row_is_sheet(_gs, 'في أوّله للضيف');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-1', NULL, 'refunded', 20, 'r33a', 'k33a', 'USD'); PERFORM pg_temp.row_is_sheet(_s, 'رُدّ بعضها');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-1', NULL, 'disputed', NULL, 'd33a', 'k33b', 'USD'); PERFORM pg_temp.row_is_sheet(_s, 'نُوزعت');
  PERFORM pg_temp.want('كسبناها', 'finance', format('admin_sponsorship_dispute_won(%L, %L)', (SELECT id FROM public.sponsorship_payments WHERE provider_payment_id = 'pay-1-1'), 'حُسمت لنا'), 'ok');
  PERFORM pg_temp.row_is_sheet(_s, 'كُسبت منازعتها');
  PERFORM public.mark_guest_payment(_g, 'refunded', 20, _ref, 'r33g', 'k33g', 'USD'); PERFORM pg_temp.row_is_sheet(_gs, 'رُدّ بعض شهر الضيف');
  PERFORM public.mark_guest_payment(_g, 'disputed', NULL, _ref, 'd33g', 'k33h', 'USD'); PERFORM pg_temp.row_is_sheet(_gs, 'نُوزع شهر الضيف');
  PERFORM pg_temp.want('وكسبنا الضيف', 'finance', format('admin_guest_review_resolve(%L, %L, %L)', _g, 'dispute_won', 'حُسمت لنا'), 'ok');
  PERFORM pg_temp.row_is_sheet(_gs, 'كُسبت منازعة الضيف');
  PERFORM public.mark_guest_payment(_g, 'refunded', 30, _ref, 'r33i', 'k33i', 'USD'); PERFORM pg_temp.row_is_sheet(_gs, 'رُدّ باقي شهر الضيف');
  PERFORM public.mark_provider_payment(_gs, 'fake', 'pay-g2', NULL, 'refunded', 50, 'r33j', 'k33j', 'USD'); PERFORM pg_temp.row_is_sheet(_gs, 'رُدّ كلّ ما فيها');
  RAISE NOTICE 'PASS — CS-33: سطر «اليوم» وورقته رقمٌ واحد من لحظة الردّ والنزاع';
END $$;
ROLLBACK TO t;

-- CS-34 وعدٌ بالردّ أُعيد السؤال عنه: «رُدّ هذا المبلغ» لا يقف بجانب سؤاله في الصندوق، ويعود حين يُجاب «يُردّ». ويبقى ما لا يُسأل
-- عنه: خصمٌ أخذناه بالخطأ، وما خرج من البنك وينتظر من يؤكّده.
DO $$
DECLARE _bank UUID := pg_temp.month_held(1, true); _s UUID := pg_temp.sp(2, interval '45 days'); _x UUID := pg_temp.child(3); _g UUID; _gs UUID; _due UUID; _wrong UUID; _gdue UUID; _i UUID;
BEGIN
  PERFORM public.record_provider_charge(_s, 'fake', 'ev-w', 'pay-w', NULL, 'sub-2', 50, 'USD', now() - interval '15 days');
  _g := pg_temp.tf_claimed_guest(_x, 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _gs FROM public.guest_supports WHERE id = _g;
  PERFORM pg_temp.freeze(2); PERFORM pg_temp.freeze(3);
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
  FOR _i IN SELECT id FROM public.money_issues WHERE kind = 'charge_held_month' AND status = 'open' LOOP
    PERFORM pg_temp.want('نردّ وننهي', 'plain', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'ok');
  END LOOP;
  SELECT id INTO _due FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due' AND provider_payment_id = 'pay-1-2';
  SELECT id INTO _wrong FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due' AND provider_payment_id = 'pay-w';
  _gdue := pg_temp.issue(_gs, 'refund_due');
  SET LOCAL session_replication_role = replica;
  UPDATE public.transfer_exclusions SET mistake = true WHERE payment_id = (SELECT id FROM public.sponsorship_payments WHERE provider_payment_id = 'pay-w');
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.must(pg_temp.inbox_has(_due) AND pg_temp.inbox_has(_wrong) AND pg_temp.inbox_has(_gdue), 'العتاد: وعدٌ لا يُرى');
  PERFORM pg_temp.want('يُعاد السؤال', 'finance', format('admin_refund_ask_again(%L, %L)', e.id, 'زال السبب'), 'ok') FROM public.transfer_exclusions e
    WHERE e.reason = 'refund_due' AND NOT e.mistake;
  PERFORM pg_temp.must(pg_temp.inbox_has(pg_temp.issue(_s, 'charge_held_month')) AND pg_temp.inbox_has(pg_temp.issue(_gs, 'charge_held_month')), 'السؤال المُعاد لا يُرى');
  PERFORM pg_temp.must(NOT pg_temp.inbox_has(_due) AND NOT pg_temp.inbox_has(_gdue) AND NOT pg_temp.inbox_has(pg_temp.issue(_bank, 'refund_due')), 'يُطلب الردّ وسؤالُه مفتوحٌ بجانبه');
  PERFORM pg_temp.must(pg_temp.inbox_has(_wrong), 'اختفى ردُّ خصمٍ أخذناه بالخطأ');
  PERFORM pg_temp.want('خرج من البنك قبل أن يُجاب', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, 50)', pg_temp.issue(_bank, 'refund_due'), public.transfer_today() - 1, 'OUT-34', 'رُدّ من حساب الندوة'), 'ok');
  PERFORM pg_temp.must(pg_temp.inbox_has(pg_temp.issue(_bank, 'refund_due')), 'اختفى ردٌّ خرج وينتظر من يؤكّده');
  PERFORM pg_temp.want('يُردّ كما وُعد', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'نردّه كما وعدنا'), 'ok');
  PERFORM pg_temp.must(pg_temp.inbox_has(_due) AND pg_temp.issues(_s, 'charge_held_month') = 0, 'أُجيب السؤال ولم يعد طلبُ الردّ');
  RAISE NOTICE 'PASS — CS-34: لا أمران متعاكسان في وعدٍ أُعيد السؤال عنه';
END $$;
ROLLBACK TO t;

-- CS-35 «يُغلق البند وحده» لا تُقال إلا لما ترفض القاعدة إغلاقه باليد: قائمةٌ واحدة، وخصمٌ لم يؤكّد المزوّد إيقافه وزال سببه يُغلقه
-- من نظر في لوحة المزوّد، أأكّد إيقافه مرّةً من قبل أم لم يؤكّده قطّ، ثم لا يعود البند، ولا يعود خصمٌ قيل لصاحبه إنه توقّف إلا بضغطته.
DO $$
DECLARE _k TEXT; _i UUID; _s UUID; _n INTEGER; _no TEXT[] := '{}'; _yes TEXT[] := '{}'; _x INTEGER;
BEGIN
  _s := pg_temp.sp(9, NULL);
  FOR _k IN SELECT (regexp_matches(pg_get_constraintdef(oid), '''([a-z_]+)''', 'g'))[1] FROM pg_constraint WHERE conname = 'money_issues_kind_check' LOOP
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency) VALUES (_k, _s, 50, 'USD') RETURNING id INTO _i;
    IF pg_temp.hand_close(_i) = '55000' THEN _no := _no || _k; ELSE _yes := _yes || _k; END IF;
  END LOOP;
  PERFORM pg_temp.must((SELECT array_agg(k ORDER BY k) FROM unnest(_no) k) = (SELECT array_agg(k ORDER BY k) FROM unnest(public.money_issue_closes_itself()) k),
    'ما ترفضه القاعدة غير ما في قائمتها: ' || _no::text);
  PERFORM pg_temp.must(_no @> ARRAY['refund_due', 'charge_held_month', 'second_subscription', 'charge_stop_failed'] AND _yes @> ARRAY['charge_after_end', 'provider_cancel_failed'],
    'اشتراكٌ ثانٍ أو خصمٌ لم يتوقّف يُغلق بملاحظة: ' || _yes::text);
  FOR _n IN 1..2 LOOP
    IF _n = 1 THEN _s := pg_temp.sp(1, interval '29 days'); PERFORM pg_temp.freeze(1);
    ELSE _s := pg_temp.stopped(2); PERFORM public.record_provider_subscription_state(_s, 'resumed', 'sub-2', now() + interval '1 minute'); END IF;
    FOR _x IN 1..4 LOOP PERFORM pg_temp.hour('error', 'HTTP 503'); END LOOP;
    _i := pg_temp.issue(_s, 'charge_stop_failed');
    PERFORM pg_temp.must(pg_temp.hand_close(_i) = '55000' AND pg_temp.shown(_i) = 'charge_stop_failed', _n || ': أُغلق والمال محتجز');
    -- من لحظة رفع الحجز، لا من الساعة التالية.
    PERFORM pg_temp.thaw(_n);
    FOR _x IN 1..2 LOOP
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = 'stopping' AND (SELECT status = 'open' FROM public.money_issues WHERE id = _i)
        AND pg_temp.shown(_i) = 'charge_stop_lifted_' || CASE _n WHEN 1 THEN 'quiet' ELSE 'told' END, _n || '/' || _x || ': زال سببه ولم يُقل: ' || pg_temp.shown(_i));
      PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_decision_inbox()')::text LIKE '%وقد زال سببه · تأكّد من لوحته أنه ' || CASE _n WHEN 1 THEN 'جارٍ' ELSE 'موقوف' END || '%', _n || '/' || _x || ': الصندوق يطلب إيقافه وقد زال سببه');
      IF _x = 1 THEN PERFORM pg_temp.hour('error', 'HTTP 503'); END IF;
    END LOOP;
    -- عاد الحجز: لا يُغلق باليد. ثم رُفع: يُغلق في حينه.
    PERFORM pg_temp.freeze(_n);
    PERFORM pg_temp.must(pg_temp.hand_close(_i) = '55000' AND pg_temp.shown(_i) = 'charge_stop_failed', _n || ': أُغلق وقد عاد الحجز');
    PERFORM pg_temp.hour('error', 'HTTP 503');
    PERFORM pg_temp.thaw(_n);
    PERFORM pg_temp.must(pg_temp.hand_close(_i) = 'closed', _n || ': لا يُغلقه أحد قبل الساعة التالية');
    PERFORM pg_temp.hour('error', 'HTTP 503'); PERFORM pg_temp.hour('error', 'HTTP 503');
    -- من لم يُقل له شيء يكمل كما كان، ومن قيل له إنه توقّف يعود بضغطته وحدها.
    PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_stop_failed') = 0 AND pg_temp.charge(_s) = CASE _n WHEN 1 THEN 'on' ELSE 'released' END
      AND pg_temp.status(_s) = CASE _n WHEN 1 THEN 'active' ELSE 'paused' END, _n || ': عاد البند، أو يُقال للكافل غير حاله: ' || pg_temp.charge(_s) || ' ' || pg_temp.status(_s));
    PERFORM pg_temp.freeze(_n); PERFORM pg_temp.hour('ok');
    PERFORM pg_temp.must(pg_temp.status(_s) = 'paused' AND pg_temp.charge(_s) = 'stopped', _n || ': حجزٌ جديد لا يوقف الخصم');
  END LOOP;
  -- عودةٌ تعثّرت: من أغلقها بملاحظة لا يجدها بعد ساعة.
  _s := pg_temp.stopped(3); PERFORM pg_temp.thaw(3); PERFORM pg_temp.hour();
  _i := (public.charge_resume_begin(_s, pg_temp.who('sponsor'))->>'stop')::uuid;
  FOR _x IN 1..3 LOOP PERFORM public.mark_charge_pause_result(_i, 'resume', 'error', 'HTTP 500'); END LOOP;
  UPDATE public.transfer_charge_stops SET resume_asked_at = now() - interval '5 minutes' WHERE id = _i;
  PERFORM pg_temp.must(pg_temp.hand_close(pg_temp.issue(_s, 'charge_resume_failed')) = 'closed', 'عودةٌ تعثّرت لا تُغلق');
  FOR _k IN SELECT p.action FROM public.charge_pauses_due() p WHERE p.stop_id = _i LOOP PERFORM public.mark_charge_pause_result(_i, 'resume', 'error', 'HTTP 500'); END LOOP;
  PERFORM pg_temp.must(pg_temp.issues(_s, 'charge_resume_failed') = 0 AND pg_temp.charge(_s) = 'released', 'أُغلق فعاد بعد ساعة');
  RAISE NOTICE 'PASS — CS-35: ما يُغلق وحده هو ما لا يُغلق باليد';
END $$;
ROLLBACK TO t;

-- CS-36 وعدٌ بالردّ لا يردّه المزوّد يُردّ من البنك، بطاقةً كان أو شهر ضيفٍ ربطه بحسابه: كاملاً أو على مرّتين، بمديرين، ولا
-- يُعاد السؤال عنه وقد خرج، ويصل صاحبَه خبرُه مرّةً.
DO $$
DECLARE _card UUID := pg_temp.month_held(1); _g UUID := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
        _gs UUID; _p UUID; _i UUID; _s UUID; _src UUID; _rec TEXT := 'admin_bank_refund_record(%L, %L, %L, %L, %s)'; _dec TEXT := 'admin_bank_refund_decide(%L, %L, %L, %L)';
        _day DATE := public.transfer_today() - 1; _n INTEGER := 0; _j JSONB; _x UUID;
BEGIN
  SELECT sponsorship_id INTO _gs FROM public.guest_supports WHERE id = _g;
  PERFORM pg_temp.freeze(2); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
  _p := pg_temp.paid_of(_card);
  FOREACH _s IN ARRAY ARRAY[_card, _gs] LOOP
    _n := _n + 1; _src := CASE _n WHEN 1 THEN _p ELSE _g END;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    DELETE FROM public.notifications WHERE user_id = pg_temp.who('sponsor');
    _i := pg_temp.issue(_s, 'refund_due');
    _j := pg_temp.as_user('plain', format('admin_bank_refund_context(%L)', _i));
    PERFORM pg_temp.must((_j->>'amount')::numeric = 50 AND (_j->>'by_provider')::boolean, _n || ': السياق لا يقول إن المزوّد أوّلاً: ' || _j::text);
    PERFORM pg_temp.want(_n || ' أكثر من الموعود', 'plain', format(_rec, _i, _day, 'BANK-36-' || _n, 'لا يردّه المزوّد', 50.01), 'over_due');
    PERFORM pg_temp.want(_n || ' بعضه', 'plain', format(_rec, _i, _day, 'BANK-36-' || _n, 'لا يردّه المزوّد', 20), 'ok');
    _x := (SELECT id FROM public.transfer_exclusions WHERE reason = 'refund_due' AND lifted_at IS NULL AND _src IN (payment_id, guest_support_id));
    PERFORM pg_temp.want(_n || ' يُعاد السؤال وقد خرج', 'finance', format('admin_refund_ask_again(%L, %L)', _x, 'زال السبب'), 'refund_recorded');
    PERFORM pg_temp.want(_n || ' من سجّله يؤكّده', 'plain', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'same_person');
    PERFORM pg_temp.want(_n || ' ليس في الكشف', 'finance', format(_dec, _i, false, 'ليس في كشف الحساب', pg_temp.tf_out(_i)), 'ok');
    PERFORM pg_temp.must((SELECT refunded = 0 FROM public.paid_sums WHERE source_id = _src) AND pg_temp.told(_src) = '', _n || ': الرفض غيّر المال أو أخبر صاحبه');
    PERFORM pg_temp.want(_n || ' بعضه ثانيةً', 'plain', format(_rec, _i, _day, 'BANK-36-' || _n, 'لا يردّه المزوّد', 20), 'ok');
    PERFORM pg_temp.want(_n || ' يؤكّده آخر', 'finance', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
    PERFORM pg_temp.must((SELECT refunded = 20 AND state = 'paid' FROM public.paid_sums WHERE source_id = _src) AND pg_temp.tf_due(_i) = 30 AND pg_temp.issues(_s, 'refund_due') = 1,
      _n || ': ما رُدّ بعضه ليس كذلك');
    PERFORM pg_temp.want(_n || ' يُعاد السؤال عمّا بقي', 'finance', format('admin_refund_ask_again(%L, %L)', _x, 'زال السبب'), 'ok');
    PERFORM pg_temp.want(_n || ' يُردّ ما بقي', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'نردّه كما وعدنا'), 'ok');
    PERFORM pg_temp.want(_n || ' الباقي', 'finance', format(_rec, _i, _day, 'BANK-36-' || _n || '-2', 'لا يردّه المزوّد', 30), 'ok');
    PERFORM pg_temp.want(_n || ' يؤكّد الباقي', 'plain', format(_dec, _i, true, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
    PERFORM pg_temp.must((SELECT refunded = 50 AND state = 'refunded' FROM public.paid_sums WHERE source_id = _src) AND pg_temp.issues(_s, 'refund_due') = 0
      AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE id = _x AND lifted_at IS NULL) AND pg_temp.issues(_s, 'refund_twice') = 0, _n || ': رُدّ كلُّه وبقي منه شيء');
    PERFORM pg_temp.must((SELECT count(*) = 2 FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND entity_id = _src), _n || ': خبران لردّين لم يصلا: ' || pg_temp.told(_src));
  END LOOP;
  PERFORM pg_temp.must((SELECT count(*) = 2 AND count(DISTINCT credit_note_no) = 2 FROM public.sponsorship_refund_events WHERE payment_id = _p), 'لا إشعار دائنٍ لكلّ ردّ');
  PERFORM pg_temp.must((SELECT array_agg(refunded_total ORDER BY id) = ARRAY[20.00, 50.00] FROM public.guest_refund_events WHERE guest_id = _g), 'سجلّ ردّ الضيف ناقص');
  PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_guest_review_queue()')::text NOT LIKE '%' || _g || '%', 'ردٌّ قرّرناه عاد إلى المراجعة');
  RAISE NOTICE 'PASS — CS-36: كلّ وعدٍ بالردّ له طريقٌ من البنك';
END $$;
ROLLBACK TO t;

-- CS-37 ما خرج مرّتين بندٌ واحد: مجموعُ ما عاد فوق المدفوع حدثاً حدثاً، ولا يزيد على ما خرج من البنك، والخبر المُعاد لا يضيف،
-- وكسبُ المنازعة يُنقصه، ويُسجَّل من بنده حين صارت الدفعة مردودةً كلُّها، ولا يدخل به شهرُ الضيف صفّ المراجعة.
DO $$
DECLARE _n INTEGER; _s UUID; _src UUID; _i UUID; _t UUID; _ref TEXT; _q TEXT;
BEGIN
  FOR _n IN 1..2 LOOP
    IF _n = 1 THEN _s := pg_temp.month_held(1); _src := pg_temp.paid_of(_s); _ref := 'pay-1-1';
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(2); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    _q := CASE _n WHEN 1 THEN format('public.mark_provider_payment(%L, %L, %L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', _ref, 'USD')
                  ELSE format('public.mark_guest_payment(%L, %%L, %%s, %L, %%L, %%L, %L)', _src, _ref, 'USD') END;
    PERFORM pg_temp.bank_out(_i, 30);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 0, _n || ': بندٌ ولم يخرج شيء مرّتين');
    -- بقي 20، فردّ المزوّد 35: خمسة عشر خرجت مرّتين. والحدث نفسه، والردّ نفسه بحدثٍ آخر، لا يضيفان.
    EXECUTE 'SELECT ' || format(_q, 'refunded', 35, 'evt-a' || _n, 'ref-a' || _n);
    EXECUTE 'SELECT ' || format(_q, 'refunded', 35, 'evt-a' || _n, 'ref-a' || _n);
    EXECUTE 'SELECT ' || format(_q, 'refunded', 35, 'evt-a2' || _n, 'ref-a' || _n);
    PERFORM pg_temp.must((SELECT state = 'refunded' AND refunded = 50 FROM public.paid_sums WHERE source_id = _src) AND pg_temp.twice(_src) = 15, _n || ': ردّ المزوّد ما رددناه: ' || pg_temp.twice(_src));
    EXECUTE 'SELECT ' || format(_q, 'refunded', 10, 'evt-b' || _n, 'ref-b' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 25, _n || ': ردٌّ ثانٍ لا يُضاف: ' || pg_temp.twice(_src));
    -- ونازع الدفعة كلَّها: لا يزيد على ما خرج من البنك.
    EXECUTE 'SELECT ' || format(_q, 'disputed', 'NULL', 'evt-d' || _n, 'dp-' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 30, _n || ': زاد على ما خرج من البنك: ' || pg_temp.twice(_src));
    PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_decision_inbox()')::text LIKE '%خرج المبلغ مرّتين: بمنازعةٍ وبتحويل بنكي · 30.00 USD%', _n || ': الصندوق لا يقولها');
    _t := pg_temp.issue(_s, 'refund_twice');
    PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed', _n || ': لا يُغلقه مدير');
    EXECUTE 'SELECT ' || format(_q, 'refunded', 10, 'evt-b' || _n, 'ref-b' || _n);
    EXECUTE 'SELECT ' || format(_q, 'disputed', 'NULL', 'evt-d' || _n, 'dp-' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 0, _n || ': خبرٌ مُعاد أعاد فتح ما أغلقه مدير');
    -- ثم كأنّ أحداً لم يُغلقه: كسبُها ينقصه ويبقى الباقي ينتظر.
    UPDATE public.money_issues SET resolved_by = NULL WHERE id = _t; UPDATE public.money_issues SET status = 'open' WHERE id = _t;
    PERFORM pg_temp.want(_n || ' كسبناها', 'finance', format('admin_money_issue_dispute_won(%L, %L)', _t, 'حُسمت المنازعة لنا'), 'ok');
    PERFORM pg_temp.must(pg_temp.twice(_src) = 25 AND (SELECT state = 'refunded' FROM public.paid_sums WHERE source_id = _src), _n || ': كسبناها ولم ينقص: ' || pg_temp.twice(_src));
    EXECUTE 'SELECT ' || format(_q, 'disputed', 'NULL', 'evt-d' || _n, 'dp-' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 25, _n || ': منازعةٌ كسبناها عادت بخبرها القديم');
    PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_guest_review_queue()')::text NOT LIKE '%' || _src || '%', _n || ': دخل صفّ المراجعة');
  END LOOP;
  -- منازعةٌ وحدها بعد ردّ البنك كلِّه، وكسبُها بخبر المزوّد يُغلق البند.
  FOR _n IN 3..4 LOOP
    IF _n = 3 THEN _s := pg_temp.month_held(3); _src := pg_temp.paid_of(_s); _ref := 'pay-1-3';
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(4), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(4); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    _q := CASE _n WHEN 3 THEN format('public.mark_provider_payment(%L, %L, %L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', _ref, 'USD')
                  ELSE format('public.mark_guest_payment(%L, %%L, %%s, %L, %%L, %%L, %L)', _src, _ref, 'USD') END;
    -- سُجّل خروجه ولم يؤكَّد، ثم نازعها صاحبها: يبقى يُرى لمن يؤكّده، ولا يصير «مرّتين» إلا بتأكيده.
    PERFORM pg_temp.bank_out(_i, 50, false);
    EXECUTE 'SELECT ' || format(_q, 'disputed', 'NULL', 'evt-e' || _n, 'dq-' || _n);
    PERFORM pg_temp.must(pg_temp.inbox_has(_i) AND pg_temp.twice(_src) = 0, _n || ': ما سُجّل خروجه غاب حين نازعها');
    PERFORM pg_temp.want(_n || ' رآه آخر', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
    PERFORM pg_temp.must(NOT pg_temp.inbox_has(_i) AND pg_temp.twice(_src) = 50 AND (SELECT state = 'refunded' FROM public.paid_sums WHERE source_id = _src), _n || ': نازعها وخرجت من البنك: ' || pg_temp.twice(_src));
    EXECUTE 'SELECT ' || format(_q, 'dispute_won', 'NULL', 'evt-w' || _n, 'dw-' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 0 AND (SELECT status = 'resolved' FROM public.money_issues WHERE kind = 'refund_twice' AND detail->>'source_id' = _src::text), _n || ': كسبُها لم يُغلقه');
    PERFORM pg_temp.must(pg_temp.issues(_s, 'payment_disputed') = 0, _n || ': بندان لمنازعةٍ واحدة');
  END LOOP;
  -- وردٌّ كامل من المزوّد سبق تأكيد ما خرج من البنك.
  _s := pg_temp.month_held(5); _src := pg_temp.paid_of(_s);
  PERFORM pg_temp.want('5 نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  _i := pg_temp.issue(_s, 'refund_due'); PERFORM pg_temp.bank_out(_i, 50, false);
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-5', NULL, 'refunded', NULL, 'evt-f', 'ref-f', 'USD');
  PERFORM pg_temp.must(pg_temp.inbox_has(_i) AND pg_temp.twice(_src) = 0, '5: ردّه المزوّد فغاب ما سُجّل خروجه من البنك');
  PERFORM pg_temp.want('5 رآه آخر', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.must(pg_temp.twice(_src) = 50 AND (SELECT count(*) = 1 AND sum(amount) = 50 FROM public.sponsorship_refund_events WHERE payment_id = _src AND kind = 'refund')
    AND (SELECT refunded_amount = 50 FROM public.sponsorship_payments WHERE id = _src), '5: خرج مرّتين ولم يُقَل، أو قُيّد مرّتين');
  -- رُدّ بعضها من البنك ثم نازعها كلَّها: أمران لا يُغلق أحدُهما الآخر. ما خرج مرّتين في بنده بلا زرّ كسب، والمنازعةُ في موضعها هي
  -- (بندها، أو صفُّ مراجعة الضيف) ما دامت لم تُحسم، ولو أُغلق ما خرج مرّتين باليد لأنه استُرد. وكسبُها يعيدها بما بقي من وعدها.
  FOR _n IN 7..8 LOOP
    IF _n = 7 THEN _s := pg_temp.month_held(7); _src := pg_temp.paid_of(_s); _ref := 'pay-1-7';
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(8), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(8); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due'); PERFORM pg_temp.bank_out(_i, 20);
    IF _n = 7 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'disputed', NULL, 'evt-7', 'dp-7', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'disputed', NULL, _ref, 'evt-8', 'dp-8', 'USD'); END IF;
    PERFORM pg_temp.must(pg_temp.twice(_src) = 20 AND NOT pg_temp.inbox_has(_i), _n || ': نازعها كلَّها وقد رددنا بعضها: ' || pg_temp.twice(_src));
    _t := pg_temp.issue(_s, 'refund_twice');
    -- وصفُّ الضيف يحمل غيرَ المنازعة: اشتراكٌ لم يتوقف لا يغيب بها.
    UPDATE public.guest_supports SET sub_stop_state = 'pending', sub_stop_attempts = 3 WHERE id = _src;
    PERFORM pg_temp.must(_n = 7 OR EXISTS (SELECT 1 FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_guest_review_queue()')) x WHERE x->>'id' = _src::text AND (x->>'stop_failed')::boolean), '8: اشتراكٌ لم يتوقف غاب عن المراجعة');
    PERFORM pg_temp.must(pg_temp.places_to_win(_src) = CASE _n WHEN 7 THEN 'payment_disputed' ELSE 'guest' END AND pg_temp.inbox_has(_t), _n || ': موضعُ كسبها: ' || pg_temp.places_to_win(_src));
    BEGIN PERFORM pg_temp.as_user('finance', format('admin_money_issue_dispute_won(%L, %L)', _t, 'حُسمت المنازعة لنا')); RAISE EXCEPTION 'FAIL — %: سُجّل كسبُها من غير موضعها', _n;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
    PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed', _n || ': لا يُغلقه مدير'); PERFORM pg_temp.hour();
    PERFORM pg_temp.must(NOT pg_temp.inbox_has(_t), _n || ': أغلقه مديرٌ فعاد');
    PERFORM pg_temp.must(pg_temp.places_to_win(_src) = CASE _n WHEN 7 THEN 'payment_disputed' ELSE 'guest' END, _n || ': أُغلق ما خرج مرّتين والمنازعةُ قائمة، فموضعُ كسبها: ' || pg_temp.places_to_win(_src));
    PERFORM pg_temp.want(_n || ' كسبناها', 'finance', CASE _n WHEN 7 THEN format('admin_money_issue_dispute_won(%L, %L)', pg_temp.issue(_s, 'payment_disputed'), 'حُسمت المنازعة لنا')
      ELSE format('admin_guest_review_resolve(%L, %L, %L)', _src, 'dispute_won', 'حُسمت المنازعة لنا') END, 'ok');
    PERFORM pg_temp.must(pg_temp.twice(_src) = 0 AND pg_temp.places_to_win(_src) = '' AND (SELECT state = 'paid' AND refunded = 20 FROM public.paid_sums WHERE source_id = _src)
      AND pg_temp.tf_due(_i) = 30 AND pg_temp.inbox_has(_i), _n || ': كسبناها ولم يعد ما بقي من وعدها');
    -- ونازعها ثانيةً، وأُغلق ما خرج مرّتين، ثم اكتمل ردُّها وهي منازَعة: لم يبقَ منها إلا ما خرج مرّتين، فيعود بندُه ومنه وحده يُسجَّل كسبُها.
    IF _n = 7 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'disputed', NULL, 'evt-7b', 'dp-7b', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'disputed', NULL, _ref, 'evt-8b', 'dp-8b', 'USD'); END IF;
    PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed' AND pg_temp.places_to_win(_src) = CASE _n WHEN 7 THEN 'payment_disputed' ELSE 'guest' END, _n || ': نازعها ثانيةً، فموضعُ كسبها: ' || pg_temp.places_to_win(_src));
    IF _n = 7 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'refunded', 30, 'evt-7c', 'ref-7c', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'refunded', 30, _ref, 'evt-8c', 'ref-8c', 'USD'); END IF;
    PERFORM pg_temp.must((SELECT state = 'refunded' FROM public.paid_sums WHERE source_id = _src) AND pg_temp.places_to_win(_src) = 'refund_twice_disputed', _n || ': اكتمل ردُّها، فموضعُ كسبها: ' || pg_temp.places_to_win(_src));
    PERFORM pg_temp.want(_n || ' كسبناها ثانية', 'finance', format('admin_money_issue_dispute_won(%L, %L)', _t, 'حُسمت المنازعة لنا'), 'ok');
    PERFORM pg_temp.must(pg_temp.twice(_src) = 0 AND pg_temp.places_to_win(_src) = '', _n || ': كسبناها وبقي بندُها');
    -- وردّ المزوّد فوقه ما أتمّها مرّتين، وأغلقه مديرٌ لأنه استُرد، ثم نازعها صاحبها: لا يزيد ما خرج من بنكنا، لكن المنازعة جديدة ولها موضع.
    IF _n = 7 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'refunded', 20, 'evt-7d', 'ref-7d', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'refunded', 20, _ref, 'evt-8d', 'ref-8d', 'USD'); END IF;
    PERFORM pg_temp.must(pg_temp.twice(_src) = 20 AND pg_temp.places_to_win(_src) = '' AND pg_temp.hand_close(_t) = 'closed', _n || ': ردّ المزوّد ما رددناه: ' || pg_temp.twice(_src));
    IF _n = 7 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'disputed', NULL, 'evt-7e', 'dp-7e', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'disputed', NULL, _ref, 'evt-8e', 'dp-8e', 'USD'); END IF;
    PERFORM pg_temp.must(pg_temp.twice(_src) = 20 AND pg_temp.places_to_win(_src) = 'refund_twice_disputed', _n || ': منازعةٌ بعد بندٍ أُغلق باليد بلا موضع: ' || pg_temp.places_to_win(_src));
  END LOOP;
  -- ونازعها ثم ردّها المزوّد كلَّها بلا تحويلٍ منّا: عادت إليه، فلا بندَ يعرض كسباً ترفضه القاعدة.
  _s := pg_temp.sp(9, interval '20 days'); _src := pg_temp.paid_of(_s);
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-9', NULL, 'disputed', NULL, 'evt-9', 'dp-9', 'USD');
  PERFORM pg_temp.must(pg_temp.places_to_win(_src) = 'payment_disputed', '9: منازعةٌ بلا موضع');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-9', NULL, 'refunded', NULL, 'evt-9b', 'ref-9b', 'USD');
  PERFORM pg_temp.must(pg_temp.places_to_win(_src) = '', '9: عادت كلُّها وبقي لها ' || pg_temp.places_to_win(_src));
  -- وردٌّ بلا تحويلٍ منّا لا يفتح شيئاً.
  _s := pg_temp.month_held(6); _src := pg_temp.paid_of(_s);
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-6', NULL, 'refunded', NULL, 'evt-g', 'ref-g', 'USD');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-6', NULL, 'refunded', 50, 'evt-h', 'ref-h', 'USD');
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-6', NULL, 'disputed', NULL, 'evt-i', 'dp-i', 'USD');
  PERFORM pg_temp.must(pg_temp.twice(_src) = 0, '6: بندٌ ولم نرسل من بنكنا شيئاً');
  RAISE NOTICE 'PASS — CS-37: ما خرج مرّتين يُقال مرّةً وبمبلغه';
END $$;
ROLLBACK TO t;

-- CS-38 تحويلٌ واحد يردّ دفعات كافلٍ واحد: مرجعُه ويومُه يُسجَّلان لكلّ دفعة. ولا يُسجَّل لغيره، ولا بيومٍ آخر، ولا للدفعة نفسها مرّتين.
DO $$
DECLARE _a UUID := pg_temp.month_held(1); _b UUID := pg_temp.month_held(2, true); _c UUID := pg_temp.month_held(3); _s UUID; _day DATE := public.transfer_today() - 1;
        _rec TEXT := 'admin_bank_refund_record(%L, %L, %L, %L, %s)'; _j JSONB;
BEGIN
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorships SET sponsor_id = pg_temp.who('sponsor2') WHERE id = _c; UPDATE public.sponsorship_payments SET sponsor_id = pg_temp.who('sponsor2') WHERE sponsorship_id = _c;
  SET LOCAL session_replication_role = origin;
  FOREACH _s IN ARRAY ARRAY[_a, _b, _c] LOOP
    PERFORM pg_temp.want('نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  END LOOP;
  PERFORM pg_temp.want('الأولى', 'plain', format(_rec, pg_temp.issue(_a, 'refund_due'), _day, 'OUT-38', 'تحويلٌ واحد لدفعتيه', 20), 'ok');
  PERFORM pg_temp.want('لغيره', 'plain', format(_rec, pg_temp.issue(_c, 'refund_due'), _day, 'out-38', 'تحويلٌ واحد لدفعتيه', 50), 'reference_used');
  PERFORM pg_temp.want('بيومٍ آخر', 'plain', format(_rec, pg_temp.issue(_b, 'refund_due'), _day - 1, 'OUT-38', 'تحويلٌ واحد لدفعتيه', 50), 'reference_used');
  PERFORM pg_temp.want('الثانية', 'plain', format(_rec, pg_temp.issue(_b, 'refund_due'), _day, ' out-38 ', 'تحويلٌ واحد لدفعتيه', 50), 'ok');
  _j := pg_temp.as_user('finance', format('admin_bank_refund_context(%L)', pg_temp.issue(_a, 'refund_due')));
  PERFORM pg_temp.must((_j->'recorded'->>'total')::numeric = 70 AND (_j->'recorded'->>'payments')::integer = 2, 'من يؤكّد لا يرى مبلغ التحويل كلّه: ' || _j::text);
  PERFORM pg_temp.want('يؤكّد الأولى', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', pg_temp.issue(_a, 'refund_due'), 'رأيته في الكشف', pg_temp.tf_out(pg_temp.issue(_a, 'refund_due'))), 'ok');
  PERFORM pg_temp.want('ما بقي منها بالمرجع نفسه', 'plain', format(_rec, pg_temp.issue(_a, 'refund_due'), _day, 'OUT-38', 'تحويلٌ واحد لدفعتيه', 30), 'reference_used');
  PERFORM pg_temp.want('يؤكّد الثانية', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', pg_temp.issue(_b, 'refund_due'), 'رأيته في الكشف', pg_temp.tf_out(pg_temp.issue(_b, 'refund_due'))), 'ok');
  RAISE NOTICE 'PASS — CS-38: مرجعٌ واحد لدفعات كافلٍ واحد';
END $$;
ROLLBACK TO t;

-- CS-39 ساعة المزوّد تسبق ساعتنا أو تتأخّر عنها قليلاً: ما أُرّخ بدقيقتين قبل ضغطته «تابع الكفالة» خُصم بموافقته، ويعود به خصمُها.
-- وما سبق ذلك وقد طلبنا الإيقاف خطأٌ يُردّ، وصل خبرُه قبل ضغطته أو بعدها، أو بعد أن عاد خصمها، أو أُوقف ثانيةً، أو انتهت. وما سبق طلبَنا
-- شهرٌ عاديّ.
DO $$
DECLARE _s UUID; _n INTEGER := 0; _r RECORD; _j JSONB; _again BOOLEAN; _press TIMESTAMPTZ := now() - interval '10 minutes';
BEGIN
  FOR _r IN SELECT * FROM (VALUES (interval '119 seconds', 'consented'), (interval '0', 'consented'), (interval '121 seconds', 'mistake'),
                                  (interval '3 hours', 'before')) v(early, want) LOOP
    _n := _n + 1; _s := pg_temp.stopped(_n);
    UPDATE public.transfer_charge_stops SET wrong_from = now() - interval '2 hours', released_at = now() - interval '1 hour', state = 'released', resume_asked_at = _press WHERE sponsorship_id = _s;
    UPDATE public.sponsorship_billing SET provider_status_at = now() - interval '4 hours' WHERE sponsorship_id = _s;
    _j := public.record_provider_charge(_s, 'fake', 'ev-39-' || _n, 'pay-39-' || _n, NULL, 'sub-' || _n, 50, 'USD', _press - _r.early);
    PERFORM pg_temp.must(_j->>'outcome' = 'recorded' AND (_j->>'held')::boolean = (_r.want = 'mistake'), _r.early || ': ' || _j::text);
    PERFORM pg_temp.must((pg_temp.stop(_s)).state = CASE _r.want WHEN 'consented' THEN 'restarted' ELSE 'released' END
      AND pg_temp.status(_s) = CASE _r.want WHEN 'consented' THEN 'active' ELSE 'paused' END, _r.early || ': حال الإيقاف ' || (pg_temp.stop(_s)).state || ' والكفالة ' || pg_temp.status(_s));
    PERFORM pg_temp.must(pg_temp.issues(_s, 'refund_due') = CASE _r.want WHEN 'mistake' THEN 1 ELSE 0 END, _r.early || ': وعدُ الردّ ليس كما وقع الخصم');
    -- والحكم نفسه إن انتهت قبل أن يصل خبرُه.
    UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), cancel_requested_at = now(), end_reason = 'sponsor_cancelled' WHERE id = _s;
    UPDATE public.transfer_charge_stops SET state = 'ended', updated_at = now() WHERE sponsorship_id = _s;
    PERFORM pg_temp.must((public.charge_stop_verdict(_s, _press - _r.early) = 'mistake') IS NOT DISTINCT FROM (CASE WHEN _r.want = 'mistake' THEN true WHEN _r.want = 'before' THEN NULL ELSE false END),
      _r.early || ': انتهت فتغيّر حكمُه: ' || COALESCE(public.charge_stop_verdict(_s, _press - _r.early), 'لا شيء'));
    -- وعاد خصمها وتأكّد، ثم أُوقف ثانيةً: الحكم نفسه، ولا يغيّر خبرٌ قديم حالها.
    FOREACH _again IN ARRAY CASE _r.want WHEN 'mistake' THEN ARRAY[false, true] ELSE ARRAY[false] END LOOP
      _n := _n + 1; _s := pg_temp.stopped(_n);
      UPDATE public.transfer_charge_stops SET wrong_from = now() - interval '2 hours', released_at = now() - interval '1 hour', state = 'released', resume_asked_at = _press, created_at = now() - interval '3 hours' WHERE sponsorship_id = _s;
      UPDATE public.sponsorship_billing SET provider_status_at = now() - interval '4 hours' WHERE sponsorship_id = _s;
      PERFORM public.charge_stop_resumed(_s);
      IF _again THEN
        INSERT INTO public.transfer_charge_stops (sponsorship_id, provider, provider_subscription_id, state, wrong_from, stopped_at)
        VALUES (_s, 'fake', 'sub-' || _n, 'stopped', now() - interval '1 minute', now() - interval '1 minute');
        UPDATE public.sponsorships SET status = 'paused' WHERE id = _s;
      END IF;
      _j := public.record_provider_charge(_s, 'fake', 'ev-39-' || _n, 'pay-39-' || _n, NULL, 'sub-' || _n, 50, 'USD', _press - _r.early);
      PERFORM pg_temp.must(_j->>'outcome' = 'recorded' AND (_j->>'held')::boolean = (_r.want = 'mistake') AND pg_temp.issues(_s, 'refund_due') = (_r.want = 'mistake')::int,
        _r.early || ': عاد خصمها' || CASE WHEN _again THEN ' وأُوقف ثانيةً' ELSE '' END || ' فتغيّر حكمُه: ' || _j::text);
      PERFORM pg_temp.must((pg_temp.stop(_s)).state = CASE WHEN _again THEN 'stopped' ELSE 'restarted' END AND pg_temp.status(_s) = CASE WHEN _again THEN 'paused' ELSE 'active' END,
        _r.early || '/' || _again || ': خبرٌ قديم غيّر حالها: ' || (pg_temp.stop(_s)).state || ' ' || pg_temp.status(_s));
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — CS-39: يُحكم بضغطته وبهامش دقيقتين للساعة';
END $$;
ROLLBACK TO t;

-- CS-40 رُدّ بعضُ شهر ضيفٍ ربطه بحسابه وبقيته موعودٌ بردّها: خبرُه يقول إن الباقي قيد الردّ، من البنك أو من المزوّد، لا إنه دعمٌ
-- قائم. وإن رُجع عن الوعد فما بقي دعمٌ قائم. ومن لم يربطه، والدفعة منازَعة، لا يُقال له عن الباقي شيء.
CREATE FUNCTION pg_temp.last_told(_src UUID) RETURNS text LANGUAGE sql AS $$
  SELECT body FROM public.notifications WHERE entity_id = _src ORDER BY created_at DESC, (body ~ 'المردود: 10.00|\(10.00') DESC LIMIT 1 $$;
DO $$
DECLARE _g UUID; _s UUID; _ref TEXT; _i UUID; _n INTEGER; _b TEXT;
BEGIN
  FOR _n IN 1..2 LOOP
    _g := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
    SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _g;
    PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    PERFORM pg_temp.want('نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    DELETE FROM public.notifications WHERE entity_id = _g;
    IF _n = 1 THEN PERFORM pg_temp.bank_out(_i, 20); ELSE PERFORM public.mark_guest_payment(_g, 'refunded', 20, _ref, 'evt-40', 'ref-40', 'USD'); END IF;
    _b := pg_temp.last_told(_g);
    PERFORM pg_temp.must(_b LIKE '%المردود: 20.00 USD%' AND _b LIKE '%وما زال 30.00 USD قيد الردّ إليك.%' AND _b NOT LIKE '%قائماً%' AND _b !~ 'غداً|أيام|خلال', _n || ': الباقي موعودٌ وقيل: ' || _b);
    INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at) VALUES (repeat(_n::text, 64), _g, now() + interval '1 day');
    PERFORM pg_temp.must((public.public_guest_receipt(_g, repeat(_n::text, 64))->>'returning_amount')::numeric = 30, _n || ': صفحة إيصاله لا تعرف ما وُعد به');
    PERFORM pg_temp.want('رجعنا عنه', 'finance', format('admin_refund_ask_again(%L, %L)', (SELECT id FROM public.transfer_exclusions WHERE guest_support_id = _g AND lifted_at IS NULL), 'زال السبب'), 'ok');
    PERFORM pg_temp.thaw(_n);
    PERFORM pg_temp.want('تُرسل', 'finance', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'send', 'زال السبب فتُرسل'), 'ok');
    PERFORM public.mark_guest_payment(_g, 'refunded', 10, _ref, 'evt-40b' || _n, 'ref-40b' || _n, 'USD');
    _b := pg_temp.last_told(_g);
    PERFORM pg_temp.must(_b LIKE '%المردود: 10.00 USD%' AND _b LIKE '%يبقى 20.00 USD دعماً قائماً.%' AND _b NOT LIKE '%قيد الردّ%', _n || ': لا وعد وقيل: ' || _b);
  END LOOP;
  RAISE NOTICE 'PASS — CS-40: ما بقي موعوداً لا يُسمّى دعماً قائماً';
END $$;
ROLLBACK TO t;

-- CS-41 بطاقة الوعد بالردّ في «المحجوز» تقول مبلغه الآن: كلَّه، ثم ما بقي بعد ردّ بعضه، ولا مبلغ لما نوزع.
DO $$
DECLARE _s UUID := pg_temp.month_held(1); _i UUID; _card JSONB; _n INTEGER;
BEGIN
  PERFORM pg_temp.want('نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  _i := pg_temp.issue(_s, 'refund_due');
  FOR _n IN 1..3 LOOP
    IF _n = 2 THEN PERFORM pg_temp.bank_out(_i, 20); END IF;
    IF _n = 3 THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-1', NULL, 'disputed', NULL, 'evt-41', 'dp-41', 'USD'); END IF;
    SELECT x INTO STRICT _card FROM jsonb_array_elements(pg_temp.as_user('finance', 'admin_transfer_exclusions(''LK'')')->'items') x WHERE x->>'scope' = 'payment';
    PERFORM pg_temp.must((_card->>'amount')::numeric IS NOT DISTINCT FROM (ARRAY[50, 30, NULL]::numeric[])[_n] AND _card->>'currency' = 'USD'
      AND _card->>'way' = (ARRAY['ask', 'ask', 'refund_disputed'])[_n], _n || ': بطاقةُ الوعد: ' || _card::text);
  END LOOP;
  RAISE NOTICE 'PASS — CS-41: المبلغ على بطاقة الوعد';
END $$;
ROLLBACK TO t;
-- CS-42 خبرُ الردّ يسمّي الطريق الذي خرج به: ما أرسلناه من بنكنا لا يُقال إنه يعود إلى بطاقته، وما ردّه المزوّد لا يُقال إننا حوّلناه،
-- وما خرج بعضُه من هنا وبعضُه من هناك يُقال كذلك. لشهر البطاقة، ولشهر الضيف، ولمن حُذف حسابُه فيصله بالبريد.
CREATE FUNCTION pg_temp.road(_body TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN _body ~ 'أرسلنا إليك [0-9.]+ USD بتحويلٍ بنكي، وما ردّه مزوّد الدفع يعود إلى الوسيلة' THEN 'both' WHEN _body LIKE '%أرسلناه إليك بتحويلٍ بنكي%' AND _body !~ 'الوسيلة|مزوّد' THEN 'bank'
              WHEN _body ~ 'مزوّد الدفع و' AND _body NOT LIKE '%تحويل%' THEN 'provider' ELSE '' END $$;
CREATE FUNCTION pg_temp.said(_src UUID, _amount TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(pg_temp.road(body) || CASE WHEN recipient_email IS NULL THEN '' ELSE '+' || (body LIKE '%by bank transfer%')::text END, ',') FROM public.notifications
   WHERE entity_id = _src AND body ~ ('(المردود: |\()' || _amount || ' USD') $$;
-- والطريق يلي المبلغَ الذي يصفه، قبل ما بقي وما صارت إليه، بلغتي البريد: «أرسلناه إليك» بعد «وما زال 30» يقول إن الثلاثين أُرسلت.
CREATE FUNCTION pg_temp.road_late(_src UUID) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(body, E'\n') FROM public.notifications WHERE entity_id = _src AND pg_temp.road(body) <> ''
     AND (body !~ 'من دفعة شهر [^.]+\. (أرسلنا|يعود المبلغ)|USD، إيصال [^)]+\)\. (أرسلنا|يعود المبلغ)'
          OR (recipient_email IS NOT NULL AND body !~ 'receipt [^)]+\)\. (We sent|When the money)')) $$;
DO $$
DECLARE _n INTEGER; _s UUID; _src UUID; _ref TEXT; _i UUID; _b TEXT;
BEGIN
  UPDATE public.platform_settings SET email_on_hold = false;
  FOR _n IN 1..4 LOOP
    IF _n = 1 THEN _s := pg_temp.month_held(1); _src := pg_temp.paid_of(_s); _ref := 'pay-1-1';
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    IF _n = 4 THEN
      UPDATE public.guest_supports SET payer_email = 'cs42@example.test' WHERE id = _src;
      UPDATE auth.users SET deleted_at = now() WHERE id = pg_temp.who('sponsor');
    END IF;
    PERFORM pg_temp.bank_out(_i, 20);
    PERFORM pg_temp.must(pg_temp.said(_src, '20.00') = CASE _n WHEN 4 THEN 'bank+true' ELSE 'bank' END, _n || ': بعضُه من بنكنا وقيل: ' || COALESCE(pg_temp.said(_src, '20.00'), 'لا شيء'));
    IF _n = 1 THEN PERFORM public.mark_provider_payment(_s, 'fake', _ref, NULL, 'refunded', 5, 'evt-42', 'ref-42', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'refunded', 5, _ref, 'evt-42-' || _n, 'ref-42-' || _n, 'USD'); END IF;
    PERFORM pg_temp.must(pg_temp.said(_src, '5.00') = (ARRAY['', 'provider', 'provider', 'provider+false'])[_n], _n || ': بعضُه من المزوّد وقيل: ' || COALESCE(pg_temp.said(_src, '5.00'), 'لا شيء'));
    PERFORM pg_temp.bank_out(_i, 25);
    -- خبرُ شهر البطاقة يسمّي ما رُدّ الآن، وخبرُ شهر الضيف يسمّي مجموعه.
    PERFORM pg_temp.must(pg_temp.said(_src, CASE _n WHEN 1 THEN '25.00' ELSE '50.00' END) = (ARRAY['bank', 'both', 'both', 'both+true'])[_n], _n || ': اكتمل ردُّه وقيل: '
      || COALESCE(pg_temp.said(_src, CASE _n WHEN 1 THEN '25.00' ELSE '50.00' END), 'لا شيء'));
    PERFORM pg_temp.must(pg_temp.road_late(_src) IS NULL, _n || ': الطريق ليس بعد مبلغه: ' || pg_temp.road_late(_src));
  END LOOP;
  -- وما خرج كلُّه من بنكنا، على مرّتين.
  UPDATE auth.users SET deleted_at = NULL WHERE id = pg_temp.who('sponsor');
  _src := pg_temp.tf_claimed_guest(pg_temp.child(5), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _s FROM public.guest_supports WHERE id = _src;
  PERFORM pg_temp.freeze(5); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
  PERFORM pg_temp.want('5 نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
  _i := pg_temp.issue(_s, 'refund_due'); PERFORM pg_temp.bank_out(_i, 48); PERFORM pg_temp.bank_out(_i, 2);
  PERFORM pg_temp.must(pg_temp.said(_src, '48.00') = 'bank' AND pg_temp.said(_src, '50.00') = 'bank', '5: خرج كلُّه من بنكنا وقيل: ' || COALESCE(pg_temp.said(_src, '50.00'), 'لا شيء'));
  -- وردّ المزوّد بعضَها بين التسجيل والتأكيد: قُيّد منها أقلُّ ممّا خرج، ويُسمّى ما خرج كما يراه في كشفه، لا أقلُّ منه.
  FOR _n IN 6..7 LOOP
    IF _n = 6 THEN _s := pg_temp.month_held(6); _src := pg_temp.paid_of(_s); ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(7), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(7); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due'); PERFORM pg_temp.bank_out(_i, 45, false);
    IF _n = 6 THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-1-6', NULL, 'refunded', 43.79, 'evt-42-6', 'ref-42-6', 'USD');
    ELSE PERFORM public.mark_guest_payment(_src, 'refunded', 43.79, _ref, 'evt-42-7', 'ref-42-7', 'USD'); END IF;
    PERFORM pg_temp.want(_n || ' رآه آخر', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
    SELECT body INTO _b FROM public.notifications WHERE entity_id = _src AND body LIKE '%بتحويلٍ بنكي%';
    PERFORM pg_temp.must(_b LIKE '%45.00 USD%' AND _b NOT LIKE '%6.21%' AND pg_temp.road(_b) = CASE _n WHEN 6 THEN 'bank' ELSE 'both' END
      AND pg_temp.road_late(_src) IS NULL AND pg_temp.twice(_src) = 38.79, _n || ': خرج من بنكنا 45 وقيل: ' || COALESCE(_b, 'لا شيء'));
  END LOOP;
  RAISE NOTICE 'PASS — CS-42: خبرُ الردّ يسمّي طريقه';
END $$;
ROLLBACK TO t;
-- CS-43 ما خرج مرّتين لا يتوقّف على ترتيب أخباره: سُجّل ردٌّ من البنك، وردّ المزوّد معظمها، ونازعها صاحبها، ثم أُكّد ما سُجّل أو أُكّد قبلهما.
-- في الحالين يبقى بندٌ بما زاد على المدفوع بعد كسب المنازعة، للبطاقة ولشهر الضيف.
DO $$
DECLARE _n INTEGER; _s UUID; _src UUID; _ref TEXT; _i UUID; _q TEXT; _early BOOLEAN; _ok TEXT;
BEGIN
  FOR _n IN 1..4 LOOP
    _early := _n IN (3, 4);
    IF _n % 2 = 1 THEN _s := pg_temp.month_held(_n); _src := pg_temp.paid_of(_s); _ref := 'pay-1-' || _n;
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    _q := CASE _n % 2 WHEN 1 THEN format('SELECT public.mark_provider_payment(%L, %L, %L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', _ref, 'USD')
                      ELSE format('SELECT public.mark_guest_payment(%L, %%L, %%s, %L, %%L, %%L, %L)', _src, _ref, 'USD') END;
    PERFORM pg_temp.bank_out(_i, 25, _early);
    EXECUTE format(_q, 'refunded', 43.79, 'evt-43-' || _n, 'ref-43-' || _n);
    EXECUTE format(_q, 'disputed', 'NULL', 'evt-43d-' || _n, 'dp-43-' || _n);
    IF NOT _early THEN
      _ok := format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i));
      PERFORM pg_temp.want(_n || ' رآه آخر', 'finance', _ok, 'ok');
    END IF;
    PERFORM pg_temp.must(pg_temp.twice(_src) = 25, _n || ': نازعها كلَّها وخرج من بنكنا 25: ' || pg_temp.twice(_src));
    EXECUTE format(_q, 'dispute_won', 'NULL', 'evt-43w-' || _n, 'dw-43-' || _n);
    PERFORM pg_temp.must(pg_temp.twice(_src) = 18.79, _n || ': كسبناها فغاب ما خرج مرّتين من المزوّد والبنك: ' || pg_temp.twice(_src));
    PERFORM pg_temp.hour();
    PERFORM pg_temp.must(pg_temp.twice(_src) = 18.79 AND pg_temp.inbox_has(pg_temp.issue(_s, 'refund_twice')) AND (SELECT refunded = 50 AND state = 'refunded' FROM public.paid_sums WHERE source_id = _src), _n || ': لا أحد يراه بعد دور الساعة');
  END LOOP;
  RAISE NOTICE 'PASS — CS-43: ما خرج مرّتين لا يتوقّف على ترتيب أخباره';
END $$;
ROLLBACK TO t;
-- CS-44 منازعةٌ ثانية على دفعةٍ كسبنا منازعتها الأولى تعود إلى الصندوق ببندها، ويُسجَّل كسبُها منه كما سُجّلت الأولى. وخبرُها المُعاد
-- لا يفتح شيئاً. وشهرُ الضيف يعود إلى صفّ مراجعته.
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '20 days'); _p UUID := pg_temp.paid_of(_s); _n INTEGER; _i UUID; _q TEXT;
        _g UUID := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
BEGIN
  _q := format('SELECT public.mark_provider_payment(%L, %L, %L, NULL, %%L, NULL, %%L, %%L)', _s, 'fake', 'pay-1-1');
  FOR _n IN 1..3 LOOP
    EXECUTE format(_q, 'disputed', 'evt-44-' || _n, 'dp-44-' || _n);
    _i := pg_temp.issue(_s, 'payment_disputed');
    PERFORM pg_temp.must((SELECT status = 'disputed' FROM public.sponsorship_payments WHERE id = _p) AND _i IS NOT NULL AND pg_temp.inbox_has(_i), _n || ': دفعةٌ منازَعة ولا بندَ لها');
    PERFORM pg_temp.must((SELECT resolved_at IS NULL AND resolved_by IS NULL AND resolution_note IS NULL AND provider_event_id = 'evt-44-' || _n FROM public.money_issues WHERE id = _i), _n || ': بقي في البند ما قيل عن المنازعة السابقة');
    IF _n = 1 THEN EXECUTE format(_q, 'dispute_won', 'evt-44w-1', 'dw-44-1');
    ELSE PERFORM pg_temp.want(_n || ' كسبناها', 'finance', format('admin_money_issue_dispute_won(%L, %L)', _i, 'حُسمت المنازعة لنا'), 'ok'); END IF;
    EXECUTE format(_q, 'disputed', 'evt-44-' || _n, 'dp-44-' || _n);
    PERFORM pg_temp.must(pg_temp.issues(_s, 'payment_disputed') = 0 AND (SELECT status = 'paid' FROM public.sponsorship_payments WHERE id = _p), _n || ': كسبناها وبقيت');
  END LOOP;
  _q := format('SELECT public.mark_guest_payment(%L, %%L, NULL, %L, %%L, %%L, %L)', _g, (SELECT provider_payment_id FROM public.guest_supports WHERE id = _g), 'USD');
  FOR _n IN 1..3 LOOP
    EXECUTE format(_q, 'disputed', 'evt-44g-' || _n, 'dp-44g-' || _n);
    PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_guest_review_queue()')::text LIKE '%' || _g || '%', _n || ': شهرُ ضيفٍ منازَع لا يراه أحد');
    PERFORM pg_temp.want(_n || ' كسبنا الضيف', 'finance', format('admin_guest_review_resolve(%L, %L, %L)', _g, 'dispute_won', 'حُسمت لنا'), 'ok');
    EXECUTE format(_q, 'disputed', 'evt-44g-' || _n, 'dp-44g-' || _n);
    PERFORM pg_temp.must(pg_temp.as_user('plain', 'admin_guest_review_queue()')::text NOT LIKE '%' || _g || '%' AND (SELECT status = 'claimed' FROM public.guest_supports WHERE id = _g), _n || ': كسبناه وبقي في الصفّ');
  END LOOP;
  RAISE NOTICE 'PASS — CS-44: منازعةٌ ثانية لها بندُها';
END $$;
ROLLBACK TO t;
-- CS-46 تغيّر البند والورقة مفتوحة: الإغلاق وكسبُ المنازعة وإقرارُ صفّ الضيف بما كان على الشاشة يُردّ، ويبقى موضعُ كسبها، وبما صار إليه
-- يُقبل. ومن لا يحمل ما رآه، وهو الكودُ المنشور، يعمل كما كان.
DO $$
DECLARE _n INTEGER; _s UUID; _src UUID; _ref TEXT; _i UUID; _t UUID; _q TEXT; _v TEXT; _w TEXT;
        _won TEXT := 'admin_money_issue_dispute_won(%L, ''قُبل اعتراضنا'', %L)'; _row TEXT := 'admin_guest_review_resolve(%L, %L, ''نظرتُ في لوحة المزوّد'', %L)';
BEGIN
  FOR _n IN 1..4 LOOP
    IF _n % 2 = 1 THEN _s := pg_temp.month_held(_n); _src := pg_temp.paid_of(_s); _ref := 'pay-1-' || _n;
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    _i := pg_temp.issue(_s, 'refund_due');
    _q := CASE _n % 2 WHEN 1 THEN format('SELECT public.mark_provider_payment(%L, %L, %L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', _ref, 'USD')
                      ELSE format('SELECT public.mark_guest_payment(%L, %%L, %%s, %L, %%L, %%L, %L)', _src, _ref, 'USD') END;
    IF _n <= 2 THEN
      -- خرج عشرون وسُجّلت ثلاثون ونازعها: «خرج مرّتين» بعشرين بلا زرّ كسب. ثم أُكّدت الثلاثون وورقتُه مفتوحة: صار خمسين، وفيه وحده يُسجَّل كسبُها.
      PERFORM pg_temp.bank_out(_i, 20); PERFORM pg_temp.bank_out(_i, 30, false);
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-46-' || _n, 'dp-46-' || _n);
      _t := pg_temp.issue(_s, 'refund_twice'); _v := pg_temp.view_of(_t); _w := pg_temp.view_of(_src);
      PERFORM pg_temp.must(pg_temp.twice(_src) = 20 AND pg_temp.shown(_t) = 'refund_twice', _n || ': بدءُ المشهد: ' || pg_temp.twice(_src));
      PERFORM pg_temp.want(_n || ' رآه آخر', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
      PERFORM pg_temp.must(pg_temp.hand_close(_t, _v) = 'stale_view', _n || ': أُغلق بعشرين وقد صار خمسين');
      PERFORM pg_temp.must(pg_temp.tried(format(_won, _t, _v)) = 'stale_view', _n || ': سُجّل كسبٌ من ورقةٍ بلا زرّه');
      IF _n = 2 THEN PERFORM pg_temp.must(pg_temp.tried(format(_row, _src, 'acknowledge', _w)) = 'stale_view' AND pg_temp.tried(format(_row, _src, 'dispute_won', _w)) = 'stale_view', '2: صفٌّ تغيّر وقُرّر بما كان'); END IF;
      PERFORM pg_temp.hour();
      PERFORM pg_temp.must(pg_temp.twice(_src) = 50 AND pg_temp.places_to_win(_src) = 'refund_twice_disputed', _n || ': لا موضعَ لكسبها: ' || pg_temp.places_to_win(_src));
      PERFORM pg_temp.must(pg_temp.tried(format(_won, _t, pg_temp.view_of(_t))) = 'ok' AND pg_temp.places_to_win(_src) = '', _n || ': رُدّ ما صار إليه');
    ELSE
      -- زاد مبلغُه بردٍّ آخر، ثم بمنازعةٍ لا تزيده: كلاهما غير ما رآه.
      PERFORM pg_temp.bank_out(_i, 50);
      EXECUTE format(_q, 'refunded', 20, 'evt-46-' || _n, 'ref-46-' || _n);
      _t := pg_temp.issue(_s, 'refund_twice'); _v := pg_temp.view_of(_t);
      EXECUTE format(_q, 'refunded', 30, 'evt-46b-' || _n, 'ref-46b-' || _n);
      PERFORM pg_temp.must(pg_temp.hand_close(_t, _v) = 'stale_view' AND pg_temp.twice(_src) = 50, _n || ': أُغلق بعشرين وقد صار خمسين');
      _v := pg_temp.view_of(_t);
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-46d-' || _n, 'dp-46-' || _n);
      PERFORM pg_temp.must(pg_temp.hand_close(_t, _v) = 'stale_view' AND pg_temp.places_to_win(_src) = 'refund_twice_disputed', _n || ': أُغلق موضعُ كسبها بورقةٍ لا تذكرها');
      _v := pg_temp.view_of(_t);
      PERFORM pg_temp.must(pg_temp.hand_close(_t, _v) = 'closed' AND pg_temp.hand_close(_t, _v) = 'P0002', _n || ': رُدّ ما على الشاشة، أو أُغلق مرّتين');
    END IF;
  END LOOP;
  -- وكلُّ بندٍ يُغلق باليد كذلك: منازعةٌ ثانية بمبلغ الأولى، وردٌّ لا دفعة له زاد عليه ردّ.
  _s := pg_temp.sp(5, interval '20 days'); _q := format('SELECT public.mark_provider_payment(%L, %L, %%L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', 'USD');
  EXECUTE format(_q, 'pay-1-5', 'disputed', 'NULL', 'evt-46-5', 'dp-46-5'); _t := pg_temp.issue(_s, 'payment_disputed'); _v := pg_temp.view_of(_t);
  EXECUTE format(_q, 'pay-1-5', 'dispute_won', 'NULL', 'evt-46w-5', 'dw-46-5'); EXECUTE format(_q, 'pay-1-5', 'disputed', 'NULL', 'evt-46b-5', 'dp-46b-5');
  PERFORM pg_temp.must(pg_temp.tried(format(_won, _t, _v)) = 'stale_view' AND pg_temp.hand_close(_t, _v) = 'stale_view', '5: حُكم في منازعةٍ بورقة التي قبلها');
  PERFORM pg_temp.must(pg_temp.tried(format('admin_money_issue_dispute_won(%L, %L)', _t, 'قُبل اعتراضنا')) = 'ok', '5: الكودُ المنشور لا يسجّل كسبها');
  EXECUTE format(_q, 'pay-46-none', 'refunded', 10, 'evt-46-6', 'ref-46-6'); _t := pg_temp.issue(_s, 'refund_unmatched'); _v := pg_temp.view_of(_t);
  EXECUTE format(_q, 'pay-46-none', 'refunded', 10, 'evt-46-7', 'ref-46-7');
  PERFORM pg_temp.must(_v IS NOT NULL AND pg_temp.hand_close(_t, _v) = 'stale_view' AND pg_temp.hand_close(_t) = 'closed', '6: أُغلق ردٌّ وقد صار ردّين، أو رُدّ الكودُ المنشور');
  -- وصفُّ ضيفٍ رُدّ بعضُه فتحه مديرٌ ليقرّه، ثم نازعها صاحبها: الإقرار خسارةٌ لم يقصدها.
  _src := pg_temp.tf_claimed_guest(pg_temp.child(6), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  _q := format('SELECT public.mark_guest_payment(%L, %%L, %%s, NULL, %%L, %%L, %L)', _src, 'USD');
  EXECUTE format(_q, 'refunded', 10, 'evt-46-8', 'ref-46-8'); _v := pg_temp.view_of(_src);
  EXECUTE format(_q, 'disputed', 'NULL', 'evt-46-9', 'dp-46-9');
  PERFORM pg_temp.must(_v IS NOT NULL AND pg_temp.tried(format(_row, _src, 'acknowledge', _v)) = 'stale_view' AND pg_temp.places_to_win(_src) = 'guest', '7: أُقرّ صفٌّ صار منازَعاً: ' || pg_temp.places_to_win(_src));
  _v := pg_temp.view_of(_src);
  PERFORM pg_temp.must(pg_temp.tried(format(_row, _src, 'dispute_won', _v)) = 'ok' AND pg_temp.tried(format(_row, _src, 'acknowledge', _v)) = 'stale_view', '7: رُدّ ما على الشاشة، أو قُرّر مرّتين');
  -- وأقرّ مديرٌ خسارة منازعة ضيفٍ وورقةُ آخر مفتوحة ليسجّل كسبها: يُسجَّل، فلا موضع بعده. وإقرارُه هو يُردّ.
  _src := pg_temp.tf_claimed_guest(pg_temp.child(7), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  PERFORM public.mark_guest_payment(_src, 'disputed', NULL, NULL, 'evt-46-10', 'dp-46-10', 'USD'); _v := pg_temp.view_of(_src);
  PERFORM pg_temp.must(pg_temp.tried(format(_row, _src, 'acknowledge', _v)) = 'ok' AND pg_temp.tried(format(_row, _src, 'acknowledge', _v)) = 'stale_view', '8: أُقرّ مرّتين');
  PERFORM pg_temp.must(pg_temp.tried(format(_row, _src, 'dispute_won', _v)) = 'ok', '8: رُدّ كسبُ منازعةٍ أقرّ آخر خسارتها');
  PERFORM pg_temp.must((SELECT status FROM public.guest_supports WHERE id = _src) = 'claimed', '8: ضاع كسبُ منازعةٍ أقرّ آخر خسارتها');
  RAISE NOTICE 'PASS — CS-46: لا يُغلق إلا ما كان على الشاشة';
END $$;
ROLLBACK TO t;
-- CS-47 ما أغلقه مديرٌ ثم عاد يحمل إغلاقَه الأوّل ويعرضه: مبلغَه وملاحظتَه ويومَه. وإن أعاده كسبُ منازعةٍ إلى ما سُوّي باليد أُغلق
-- كما كان، لا يُسأل عنه ثانيةً. وما لم يُسوَّ باليد يبقى مفتوحاً، ومنه ما خرج بعد أن عاد كلُّه إلينا.
DO $$
DECLARE _n INTEGER; _s UUID; _src UUID; _ref TEXT; _i UUID; _t UUID; _q TEXT; _x JSONB; _done TEXT := 'نظرتُ في لوحة المزوّد'; _won TEXT := 'admin_money_issue_dispute_won(%L, %L)';
BEGIN
  FOR _n IN 1..4 LOOP
    IF _n % 2 = 1 THEN _s := pg_temp.month_held(_n); _src := pg_temp.paid_of(_s); _ref := 'pay-1-' || _n;
    ELSE
      _src := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
      SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
      PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    END IF;
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    PERFORM pg_temp.bank_out(pg_temp.issue(_s, 'refund_due'), 50);
    _q := CASE _n % 2 WHEN 1 THEN format('SELECT public.mark_provider_payment(%L, %L, %L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', _ref, 'USD')
                      ELSE format('SELECT public.mark_guest_payment(%L, %%L, %%s, %L, %%L, %%L, %L)', _src, _ref, 'USD') END;
    IF _n <= 2 THEN
      EXECUTE format(_q, 'refunded', 20, 'evt-47-' || _n, 'ref-47-' || _n); _t := pg_temp.issue(_s, 'refund_twice');
      PERFORM pg_temp.must(pg_temp.closed_before(_t) IS NULL AND pg_temp.hand_close(_t) = 'closed', _n || ': بندٌ لم يُغلق يقول إنه أُغلق');
      UPDATE public.money_issues SET resolved_at = now() - interval '3 days' WHERE id = _t;
      -- نازعها صاحبها: عاد بخمسين، ومعه أنّ عشرين منها سُوّيت باليد.
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-47d-' || _n, 'dp-47-' || _n);
      _x := pg_temp.closed_before(_t);
      PERFORM pg_temp.must(pg_temp.twice(_src) = 50 AND _x @> jsonb_build_object('amount', 20, 'currency', 'USD', 'note', _done) AND (_x->>'at')::timestamptz = now() - interval '3 days' AND NOT _x ? 'by',
        _n || ': عاد بلا إغلاقه الأوّل: ' || COALESCE(_x::text, 'لا شيء'));
      PERFORM pg_temp.want(_n || ' كسبناها', 'finance', format(_won, _t, 'حُسمت المنازعة لنا'), 'ok');
      PERFORM pg_temp.must((SELECT status = 'resolved' AND amount = 20 AND resolution_note = _done AND resolved_by = pg_temp.who('plain') AND resolved_at = now() - interval '3 days' AND NOT detail ? 'closed'
                              FROM public.money_issues WHERE id = _t) AND NOT pg_temp.inbox_has(_t), _n || ': كسبناها فعاد يسأل عمّا سُوّي: ' || pg_temp.twice(_src));
      -- وزاد بعدها عشرة، ثم نازعها وكسبناها: عشرةٌ لم تُسوَّ، فيبقى، ويقول ما سُوّي منه.
      EXECUTE format(_q, 'refunded', 10, 'evt-47e-' || _n, 'ref-47e-' || _n);
      PERFORM pg_temp.must(pg_temp.twice(_src) = 30 AND (pg_temp.closed_before(_t)->>'amount')::numeric = 20, _n || ': زاد ولم يعد بإغلاقه الأوّل');
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-47f-' || _n, 'dp-47f-' || _n);
      PERFORM pg_temp.want(_n || ' كسبناها ثانية', 'finance', format(_won, _t, 'حُسمت المنازعة لنا'), 'ok');
      PERFORM pg_temp.must(pg_temp.twice(_src) = 30 AND (pg_temp.closed_before(_t)->>'amount')::numeric = 20, _n || ': أُغلق ما لم يُسوَّ، أو نُسي ما سُوّي: ' || pg_temp.twice(_src));
    ELSE
      -- أغلقه مديرٌ على المنازعة، ثم عادت كلُّها إلينا. فما خرج بعدها لم يُسوِّه أحد: لا يُغلقه كسبُ منازعةٍ ثالثة.
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-47g-' || _n, 'dp-47g-' || _n); _t := pg_temp.issue(_s, 'refund_twice');
      PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed', _n || ': لا يُغلقه مدير');
      IF _n = 3 THEN EXECUTE format(_q, 'dispute_won', 'NULL', 'evt-47h-' || _n, 'dw-47h-' || _n);
      ELSE EXECUTE format(_q, 'disputed', 'NULL', 'evt-47i-' || _n, 'dp-47i-' || _n); EXECUTE format(_q, 'dispute_won', 'NULL', 'evt-47h-' || _n, 'dw-47h-' || _n); END IF;
      EXECUTE format(_q, 'refunded', 20, 'evt-47j-' || _n, 'ref-47j-' || _n);
      PERFORM pg_temp.must(pg_temp.twice(_src) = 20 AND pg_temp.closed_before(_t)->>'note' = _done AND NOT pg_temp.closed_before(_t) ? 'amount', _n || ': إغلاقٌ عاد مالُه إلينا يُقال إنه سوّى: ' || COALESCE(pg_temp.closed_before(_t)::text, 'لا شيء'));
      EXECUTE format(_q, 'disputed', 'NULL', 'evt-47k-' || _n, 'dp-47k-' || _n); EXECUTE format(_q, 'dispute_won', 'NULL', 'evt-47l-' || _n, 'dw-47l-' || _n);
      PERFORM pg_temp.must(pg_temp.twice(_src) = 20, _n || ': أُغلق ما لم يُسوِّه أحد: ' || pg_temp.twice(_src));
    END IF;
  END LOOP;
  -- ومن سجّل الكسبَ بملاحظته، من بند المال أو من صفّ الضيف، يُنقل عنه ما كتبه هو حين يعود البند.
  FOR _n IN 7..8 LOOP
    _src := pg_temp.tf_claimed_guest(pg_temp.child(_n), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
    SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _src;
    PERFORM pg_temp.freeze(_n); UPDATE public.orphan_freezes SET frozen_at = now() - interval '35 days'; PERFORM pg_temp.hour('ok');
    PERFORM pg_temp.want(_n || ' نردّ', 'plain', pg_temp.tf_decide(pg_temp.issue(_s, 'charge_held_month'), 'refund', 'طال الانتظار فنردّ'), 'ok');
    PERFORM pg_temp.bank_out(pg_temp.issue(_s, 'refund_due'), CASE _n WHEN 7 THEN 50 ELSE 20 END);
    PERFORM public.mark_guest_payment(_src, 'disputed', NULL, _ref, 'evt-47n-' || _n, 'dp-47n-' || _n, 'USD'); _t := pg_temp.issue(_s, 'refund_twice');
    PERFORM pg_temp.must(pg_temp.tried(CASE _n WHEN 7 THEN format(_won, _t, 'كتبتُها بيدي') ELSE format('admin_guest_review_resolve(%L, %L, %L)', _src, 'dispute_won', 'كتبتُها بيدي') END) = 'ok', _n || ': لم يُسجَّل كسبُها');
    PERFORM public.mark_guest_payment(_src, 'refunded', 50, _ref, 'evt-47m-' || _n, 'ref-47m-' || _n, 'USD');
    PERFORM pg_temp.must(pg_temp.closed_before(_t)->>'note' = 'كتبتُها بيدي', _n || ': نُسب إلى المدير ما لم يكتبه: ' || COALESCE(pg_temp.closed_before(_t)::text, 'لا شيء'));
  END LOOP;
  -- وكلُّ بندٍ أُغلق باليد كذلك: ردٌّ لا دفعة له زاد عليه ردّ، ومنازعةٌ ثانية بعد أولى أُغلق بندُها.
  _s := pg_temp.sp(5, interval '20 days'); _q := format('SELECT public.mark_provider_payment(%L, %L, %%L, NULL, %%L, %%s, %%L, %%L, %L)', _s, 'fake', 'USD');
  EXECUTE format(_q, 'pay-47-none', 'refunded', 10, 'evt-47-5', 'ref-47-5'); _t := pg_temp.issue(_s, 'refund_unmatched');
  PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed', '5: لا يُغلقه مدير');
  EXECUTE format(_q, 'pay-47-none', 'refunded', 10, 'evt-47-6', 'ref-47-6');
  PERFORM pg_temp.must(pg_temp.closed_before(_t) @> jsonb_build_object('amount', 10, 'note', _done), '5: عاد بلا إغلاقه الأوّل: ' || COALESCE(pg_temp.closed_before(_t)::text, 'لا شيء'));
  EXECUTE format(_q, 'pay-1-5', 'disputed', 'NULL', 'evt-47-7', 'dp-47-7'); _t := pg_temp.issue(_s, 'payment_disputed');
  PERFORM pg_temp.must(pg_temp.hand_close(_t) = 'closed', '6: لا يُغلقه مدير');
  EXECUTE format(_q, 'pay-1-5', 'dispute_won', 'NULL', 'evt-47w-5', 'dw-47-5'); EXECUTE format(_q, 'pay-1-5', 'disputed', 'NULL', 'evt-47-8', 'dp-47-8');
  PERFORM pg_temp.must(pg_temp.closed_before(_t) @> jsonb_build_object('amount', 50, 'note', _done), '6: عاد بلا إغلاقه الأوّل: ' || COALESCE(pg_temp.closed_before(_t)::text, 'لا شيء'));
  RAISE NOTICE 'PASS — CS-47: ما أُغلق باليد لا يُنسى';
END $$;
ROLLBACK TO t;
-- CS-45 ضغط صاحبها «تابع» وضاع الجواب، فضغط ثانيةً، أو عاد الحجز قبل أن يُعرف: يُحكم بأوّل ضغطةٍ لم يُرفض طلبُها رفضاً صريحاً. ما خُصم
-- بعدها شهرٌ وافق عليه، ولو وصل خبرُه بعد الضغطة الثانية. وما خُصم قبلها وقد طلبنا الإيقاف خطأٌ يُردّ، ولو عاد الحجز بعدها مرّةً ومرّة.
-- ومضى وقتٌ على كلّ ما في صفّ الإيقاف، لا على الضغطة وحدها:
CREATE FUNCTION pg_temp.passes(_s UUID, _by INTERVAL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE (SELECT format('UPDATE public.transfer_charge_stops SET %s WHERE sponsorship_id = %L', string_agg(format('%1$I = %1$I - %2$L::interval', a.attname, _by), ', '), _s)
             FROM pg_attribute a WHERE a.attrelid = 'public.transfer_charge_stops'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = 'timestamptz'::regtype);
  UPDATE public.transfer_charge_stops SET wrong_before = (SELECT range_agg(tstzrange(lower(r) - _by, upper(r) - _by)) FROM unnest(wrong_before) r) WHERE sponsorship_id = _s AND NOT isempty(wrong_before);
  UPDATE public.sponsorship_billing SET provider_status_at = provider_status_at - _by WHERE sponsorship_id = _s;
END $$;
-- يضغط فيجيب المزوّد بهذا، ثم يمضي وقت.
CREATE FUNCTION pg_temp.press(_s UUID, _answer TEXT, _by INTERVAL DEFAULT '0') RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB := public.charge_resume_begin(_s, pg_temp.who('sponsor'));
BEGIN
  PERFORM pg_temp.must((_j->>'ok')::boolean, 'رُفضت ضغطته: ' || _j::text);
  PERFORM public.mark_charge_pause_result((_j->>'stop')::uuid, 'resume', _answer, 'timeout'); PERFORM pg_temp.passes(_s, _by);
END $$;
DO $$
DECLARE _r RECORD; _s UUID; _j JSONB; _a TEXT; _d RECORD; _ref TEXT;
BEGIN
  -- الأجوبة بترتيبها، وبين كلّ ضغطتين عشر دقائق. `check` سُئل المزوّد عنها فقال ما زال موقوفاً، و`hold` عاد الحجز
  -- بعدها فطُلب الإيقاف من جديد، و`lift` رُفع ومضت خمس.
  FOR _r IN SELECT * FROM (VALUES
    ('{error,ok}'::text[], interval '9 minutes', false), ('{error,error,ok}', interval '19 minutes', false), ('{error,unsupported,ok}', interval '19 minutes', false),
    ('{error,ok}', interval '13 minutes', true),
    ('{unsupported,ok}', interval '9 minutes', true), ('{error,check,ok}', interval '9 minutes', true), ('{error,check,unsupported,ok}', interval '9 minutes', true),
    ('{error,hold}', interval '15 minutes', true), ('{error,hold}', interval '9 minutes', false), ('{error,hold,lift,error,hold}', interval '29 minutes', true),
    ('{error,hold,lift,error,hold}', interval '20 minutes', false), ('{error,hold,lift,error,hold}', interval '13 minutes', true), ('{error,hold,lift,error,hold}', interval '9 minutes', false)) v(answers, ago, wrong) LOOP
    BEGIN
      _s := pg_temp.stopped(1); PERFORM pg_temp.passes(_s, '2 hours'); PERFORM pg_temp.thaw(1); PERFORM pg_temp.hour();
      FOREACH _a IN ARRAY _r.answers LOOP
        IF _a = 'check' THEN
          SELECT * INTO STRICT _d FROM public.charge_pauses_due(); PERFORM public.mark_charge_pause_result(_d.stop_id, 'resume', 'unchanged');
        ELSIF _a = 'hold' THEN
          PERFORM pg_temp.freeze(1); PERFORM pg_temp.must(pg_temp.hour('ok') = 1 AND (pg_temp.stop(_s)).state = 'stopped', _r.answers::text || ': عاد الحجز ولم يُطلب إيقافه');
        ELSIF _a = 'lift' THEN PERFORM pg_temp.thaw(1); PERFORM pg_temp.hour(); PERFORM pg_temp.passes(_s, '5 minutes');
        ELSE PERFORM pg_temp.press(_s, _a, CASE _a WHEN 'ok' THEN interval '0' ELSE interval '10 minutes' END); END IF;
      END LOOP;
      _j := public.record_provider_charge(_s, 'fake', 'ev-45', 'pay-45', NULL, 'sub-1', 50, 'USD', now() - _r.ago);
      PERFORM pg_temp.must(_j->>'outcome' = 'recorded' AND (_j->>'held')::boolean = _r.wrong AND pg_temp.issues(_s, 'refund_due') = _r.wrong::int
        AND (pg_temp.told(_s) LIKE '%sponsorship_charge_mistake%') = _r.wrong, _r.answers::text || ' قبل ' || _r.ago || ': ' || _j::text || ' وقيل: ' || pg_temp.told(_s));
      RAISE EXCEPTION 'undo' USING ERRCODE = 'CS045';
    EXCEPTION WHEN SQLSTATE 'CS045' THEN NULL; END;
  END LOOP;
  RAISE NOTICE 'PASS — CS-45: يُحكم بأوّل ضغطةٍ لم تُرفض، ولا يمحوها حجزٌ عاد';
END $$;
ROLLBACK TO t;
-- CS-48 شهرٌ صُرف بعضه من سجلّ الدعم قبل أن يبدأ التحويل، فبقي في السجلّ، ثم انتهت كفالته فسُئل عن باقيه. اعتُمد صرفُ بعض الباقي ثم كلِّه:
-- ما بقي في السؤال من لحظة الاعتماد لا بعد دور الساعة، ولا سؤال حين لا يبقى شيء. والمسوّدة وحدها لا تُنقص منه. وكذلك شهرُ الضيف الذي
-- رُبط بحساب صاحبه.
CREATE FUNCTION pg_temp.asked(_s UUID) RETURNS numeric LANGUAGE sql AS $$
  SELECT amount FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month' AND status = 'open' $$;
CREATE FUNCTION pg_temp.spend(_kind TEXT, _id UUID, _amount NUMERIC, _s UUID, _left NUMERIC) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _was NUMERIC := pg_temp.asked(_s);
BEGIN
  _j := pg_temp.as_user('finance', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)', _kind, _id,
          (SELECT o.country_code FROM public.orphans o JOIN public.sponsorships x ON x.orphan_id = o.id WHERE x.id = _s), 'كولومبو', 'other', 'وصفٌ للاختبار', _amount, 'USD', public.transfer_today()));
  PERFORM pg_temp.must((_j->>'ok')::boolean, 'العتاد: لا مسوّدة ' || _j::text);
  PERFORM pg_temp.must(pg_temp.asked(_s) IS NOT DISTINCT FROM _was, 'المسوّدة أنقصت السؤال');
  _j := pg_temp.as_user('plain', format('admin_fund_allocation_approve(%L, %L)', (SELECT id FROM public.fund_allocations WHERE source_id = _id AND status = 'draft'), 'رأيت كشف المكتب'));
  PERFORM pg_temp.must((_j->>'ok')::boolean, 'العتاد: لا اعتماد ' || _j::text);
  PERFORM pg_temp.must(pg_temp.asked(_s) IS NOT DISTINCT FROM _left,
    'اعتُمد صرف ' || _amount || ' والسؤال يقول ' || COALESCE(pg_temp.asked(_s)::text, 'لا شيء') || ' والصواب ' || COALESCE(_left::text, 'لا شيء'));
END $$;
DO $$
DECLARE _s UUID := pg_temp.sp(1, interval '40 days'); _g UUID; _gs UUID;
        _start DATE := (SELECT start_month FROM public.transfer_settings WHERE status = 'active');
BEGIN
  SET LOCAL session_replication_role = replica;
  _g := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', current_date - 45, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _gs FROM public.guest_supports WHERE id = _g;
  UPDATE public.sponsorships SET status = 'active', provider = 'fake', provider_subscription_id = 'sub-g' WHERE id = _gs;
  UPDATE public.transfer_settings SET start_month = (date_trunc('month', public.transfer_today()) + interval '1 month')::date WHERE status = 'active';
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.spend('sponsorship', _s, 5, _s, NULL), pg_temp.spend('guest_support', _g, 5, _gs, NULL);
  SET LOCAL session_replication_role = replica;
  UPDATE public.transfer_settings SET start_month = _start WHERE status = 'active';
  SET LOCAL session_replication_role = origin;
  UPDATE public.sponsorships SET status = 'cancelled', end_reason = 'admin', ended_at = now() WHERE id IN (_s, _gs);
  PERFORM pg_temp.must((SELECT array_agg(DISTINCT x.road) FROM public.payment_places(NULL, NULL, ARRAY[_s, _gs]) x) = '{fund}', 'العتاد: ليس في سجلّ الدعم');
  PERFORM pg_temp.must(pg_temp.asked(_s) = 45 AND pg_temp.asked(_gs) = 45, 'العتاد: لا سؤال');
  PERFORM pg_temp.spend('sponsorship', _s, 20, _s, 25), pg_temp.spend('sponsorship', _s, 25, _s, NULL);
  PERFORM pg_temp.spend('guest_support', _g, 20, _gs, 25), pg_temp.spend('guest_support', _g, 25, _gs, NULL);
  RAISE NOTICE 'PASS — CS-48: اعتمادُ الصرف يُنقص ما يُسأل عنه من لحظته';
END $$;
ROLLBACK TO t;
ROLLBACK;
