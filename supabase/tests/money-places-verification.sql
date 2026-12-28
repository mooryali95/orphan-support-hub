-- ═══════════════════════════════════════════════════════════════
-- أين كلُّ سنتٍ الآن: جوابٌ واحد (`payment_places`) يقرؤه التحويل وسجلّ الدعم والردّ والتنبيه والتغطية (MP-01 إلى MP-37)
-- ═══════════════════════════════════════════════════════════════
-- حالاتٌ مسمّاة لما وجده الهجوم الثاني. والتتابعات العشوائية في `money-conservation-verification.sql`.
\set ON_ERROR_STOP on
\pset pager off
SET client_min_messages = notice;
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: جاء % وأُريد %', _label, COALESCE(_got, 'لا شيء'), COALESCE(_want, 'لا شيء'); END IF; END $$;
CREATE FUNCTION pg_temp.month(_back INTEGER) RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('month', public.transfer_today()) - make_interval(months => _back))::date $$;
CREATE FUNCTION pg_temp.month_of(_on DATE) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT date_trunc('month', _on)::date $$;
CREATE FUNCTION pg_temp.at(_on DATE) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT LEAST((_on::timestamp + interval '9 hours') AT TIME ZONE 'Asia/Riyadh', now()) $$;
CREATE FUNCTION pg_temp.org_c() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT 'aa000000-0000-4000-8000-00000000000c'::uuid $$;
-- إعدادٌ يقترحه مديرٌ ويقرّره آخر، لأيّ الجهتين. واليوم يومُ القرار.
CREATE FUNCTION pg_temp.setting(_org UUID, _start DATE) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_user('decider', format('admin_transfer_setting_decide(%L, true, %L, true)', pg_temp.as_user('proposer', format(
    'admin_transfer_setting_propose(%L, %L, %L, %L, %L, %L, %L, %L, 35, %L)', 'LK', _org, 'wamy_bears', 'مستفيد 9900', _start,
    ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')], 'إعدادٌ لاختبار الأماكن'))->>'id', 'راجعت الأسماء والحساب')) $$;
-- كفالةٌ قائمة: بالبطاقة، أو بحوالةٍ أكّدها مديران.
CREATE FUNCTION pg_temp.sponsor(_child INTEGER, _amount NUMERIC, _on DATE, _road TEXT DEFAULT 'fake', _sponsor TEXT DEFAULT 'sponsor', _cur TEXT DEFAULT 'USD') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID := gen_random_uuid(); _call TEXT;
BEGIN
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, created_at)
  VALUES (_s, pg_temp.who(_sponsor), pg_temp.child(_child), _amount, _cur, 'pending_payment', _road, pg_temp.at(_on));
  IF _road = 'fake' THEN PERFORM public.record_provider_charge(_s, 'fake', 'ev-' || _s, 'pay-' || _s, NULL, 'sub-' || _s, _amount, _cur, pg_temp.at(_on), pg_temp.at(_on));
  ELSE
    _call := format('confirm_manual_transfer(%L, %L, %L, %L, %L)', _s, _amount, _cur, _on, 'IN-' || _s);
    PERFORM pg_temp.as_user('plain', _call); PERFORM pg_temp.as_user('finance', _call);
  END IF;
  PERFORM pg_temp.is('كفالةٌ قائمة', (SELECT status::text FROM public.sponsorships WHERE id = _s), 'active');
  RETURN _s;
END $$;
CREATE FUNCTION pg_temp.renew(_s UUID, _amount NUMERIC, _on DATE) RETURNS uuid LANGUAGE sql AS $$
  SELECT (public.record_provider_charge(_s, 'fake', 'ev2-' || _s, 'pay2-' || _s, NULL, 'sub-' || _s, _amount, 'USD', pg_temp.at(_on), pg_temp.at(_on))->>'payment_id')::uuid $$;
CREATE FUNCTION pg_temp.first_of(_s UUID) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM public.sponsorship_payments WHERE sponsorship_id = _s ORDER BY paid_at LIMIT 1 $$;
CREATE FUNCTION pg_temp.verdict(_source UUID) RETURNS text LANGUAGE sql STABLE AS $$ SELECT verdict FROM public.transfer_candidates(NULL, NULL, NULL, NULL) WHERE source_id = _source $$;
CREATE FUNCTION pg_temp.waits(_source UUID) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.transfer_unbatched() WHERE source_id = _source) $$;
CREATE FUNCTION pg_temp.fund(_kind TEXT, _id UUID, _amount NUMERIC) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)', _kind, _id, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', _amount, 'USD', public.transfer_today()) $$;
CREATE FUNCTION pg_temp.approve(_allocation TEXT) RETURNS text LANGUAGE sql STABLE AS $$ SELECT format('admin_fund_allocation_approve(%L, %L)', _allocation, 'رأيت كشف المكتب') $$;
-- الطفل المكفول ينتقل ويخرج من طريقه الحقيقي: مديرٌ يطلب، واثنان يوافقان.
CREATE FUNCTION pg_temp.unlocked(_child INTEGER, _op TEXT, _patch JSONB) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _r UUID := (pg_temp.as_user('plain', format('admin_request_unlock(%L, %L, %L, %L)', pg_temp.child(_child), _op, _patch, 'قرارٌ مكتوب في ملف الطفل')) #>> '{}')::uuid;
BEGIN
  PERFORM pg_temp.as_user('proposer', format('admin_approve_unlock(%L)', _r)); PERFORM pg_temp.as_user('decider', format('admin_approve_unlock(%L)', _r));
  PERFORM pg_temp.want('فتحُ الملف', 'plain', format('admin_apply_unlock(%L)', _r), 'ok');
END $$;
CREATE FUNCTION pg_temp.move(_child INTEGER, _org UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _n INTEGER; _c UUID := pg_temp.child(_child);
BEGIN
  IF public.orphan_is_locked(_c) THEN PERFORM pg_temp.unlocked(_child, 'unlock', '{}'); END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated; UPDATE public.orphans SET org_id = _org WHERE id = _c; GET DIAGNOSTICS _n = ROW_COUNT;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true); PERFORM pg_temp.is('انتقل الطفل', _n::text, '1');
END $$;
-- جُمّد ملفّه ومضى شهر، ثم مرّ الدور.
CREATE FUNCTION pg_temp.month_held(_child INTEGER) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('تجميد', 'officer', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(_child), 'أوراقٌ ناقصة', 'documents'), 'ok');
  UPDATE public.orphan_freezes SET frozen_at = now() - interval '32 days' WHERE orphan_id = pg_temp.child(_child);
  PERFORM public.transfer_charge_stop_tick(); PERFORM public.charge_held_month_tick();
END $$;
CREATE FUNCTION pg_temp.issue(_s UUID, _kind TEXT) RETURNS public.money_issues LANGUAGE sql STABLE AS $$
  SELECT * FROM public.money_issues WHERE sponsorship_id = _s AND kind = _kind AND status = 'open' $$;
CREATE FUNCTION pg_temp.prepare(_org UUID) RETURNS text LANGUAGE sql STABLE AS $$ SELECT format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', _org, 'USD', pg_temp.month(0)) $$;
CREATE FUNCTION pg_temp.cover(_org UUID, _what TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT (x->_what->>'count') || ' ' || (x->_what->>'sum') FROM jsonb_array_elements(pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'coverage') x WHERE x->>'org_id' = _org::text $$;
INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code) VALUES (pg_temp.org_c(), pg_temp.who('stranger'), 'دار ثانية', 'approved', 'LK');
-- الأشهر التي يُسأل عنها بعد انتقال طفل، وقولُ مديرٍ فيها.
CREATE FUNCTION pg_temp.moved(_child INTEGER) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(' ', x->>'from', '←', x->>'org', COALESCE(x->>'decision', '؟'),
           (SELECT string_agg((m->>'amount'), '+' ORDER BY m->>'month') FROM jsonb_array_elements(x->'months') m)), ' | ' ORDER BY x->>'decision')
    FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_transfer_exclusions(''LK'')')->'moved') x WHERE x->>'child_id' = pg_temp.child(_child)::text $$;
CREATE FUNCTION pg_temp.say(_child INTEGER, _sources UUID[], _send BOOLEAN, _why TEXT DEFAULT 'راجعت كشف الجهة الأولى') RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_transfer_moved_decide(%L, %L, %L, %L)', pg_temp.child(_child), _sources, _send, _why) $$;
-- المبلغ الذي يقول سطرُ خروج الطفل إنه لم يُرسل.
CREATE FUNCTION pg_temp.exit_line(_n INTEGER) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(m[1], ' ' ORDER BY m[1] DESC) FROM regexp_matches(x->>'subtitle', '(\d+\.\d+) USD', 'g') m), '-')
    FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_decision_inbox()')) x
   WHERE x->>'kind' = 'money_issue' AND x->>'subtitle' LIKE '%خروج طفل%'
     AND x->>'title' = (SELECT o.display_name FROM public.orphans o WHERE o.id = pg_temp.child(_n)) $$;
-- ما يراه المدير في صندوق القرارات عن طفل، وقرارُ «ننتظر أم نردّ» عن كفالة.
CREATE FUNCTION pg_temp.inbox_of(_kind TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(' ', x->>'title', x->>'subtitle'), ' | ') FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_decision_inbox()')) x WHERE x->>'kind' = _kind $$;
CREATE FUNCTION pg_temp.decide(_s UUID, _what TEXT) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT pg_temp.tf_decide((pg_temp.issue(_s, 'charge_held_month')).id, _what, 'قرارٌ مكتوب بسببه') $$;
-- ما في القرار المفتوح: ما يُردّ، وما لم يُقل فيه شيء.
CREATE FUNCTION pg_temp.asked(_s UUID) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT concat_ws(' ', COALESCE(i.amount::text, '-'), COALESCE((SELECT string_agg(x->>'amount', '+') FROM jsonb_array_elements(i.detail->'months') x), '-'), '؟',
           COALESCE((SELECT string_agg(x->>'amount', '+') FROM jsonb_array_elements(i.detail->'undecided') x), '-'))
    FROM public.money_issues i WHERE i.id = (pg_temp.issue(_s, 'charge_held_month')).id $$;
CREATE FUNCTION pg_temp.leaves(_child INTEGER) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _c UUID := pg_temp.child(_child); _n INTEGER;
BEGIN
  IF public.orphan_is_locked(_c) THEN PERFORM pg_temp.unlocked(_child, 'archive', '{"exit_reason":"returned_to_family"}'); RETURN; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated; UPDATE public.orphans SET status = 'archived', exit_reason = 'returned_to_family' WHERE id = _c; GET DIAGNOSTICS _n = ROW_COUNT;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true); PERFORM pg_temp.is('غادر الطفل', _n::text, '1');
END $$;
-- كلّ بندِ ردٍّ مفتوح على الكفالة: عددها ومجموعها.
CREATE FUNCTION pg_temp.promises(_s UUID) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT count(*) || ' ' || COALESCE(sum(amount), 0) FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due' AND status = 'open' $$;
SAVEPOINT mp;

-- MP-01 طفلٌ انتقل إلى جهةٍ بدأ إعدادها بعد شهره المدفوع: يُنبَّه عليه، وتُرسله الجهة الجديدة. وما عاد من جهةٍ كذلك.
DO $$
DECLARE _s UUID; _p UUID; _j JSONB; _b UUID; _d UUID;
BEGIN
  PERFORM pg_temp.is('إعداد الأولى', pg_temp.setting(pg_temp.org_a(), pg_temp.month(3))->>'ok', 'true');
  PERFORM pg_temp.is('إعداد الثانية', pg_temp.setting(pg_temp.org_c(), pg_temp.month(0))->>'ok', 'true');
  _s := pg_temp.sponsor(1, 100, public.transfer_today() - 45); _p := pg_temp.first_of(_s); PERFORM pg_temp.settle(_p);
  PERFORM pg_temp.is('قبل الانتقال', pg_temp.verdict(_p) || ' ' || pg_temp.waits(_p), 'ok true');
  PERFORM pg_temp.move(1, pg_temp.org_c());
  PERFORM pg_temp.is('بعد الانتقال: يُرسل ويُنبَّه عليه', pg_temp.verdict(_p) || ' ' || pg_temp.waits(_p), 'ok true');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_c()));
  PERFORM pg_temp.is('جهّزته الجهة الجديدة', _j->>'total', '100.00');
  PERFORM pg_temp.want('يُلغى', 'preparer', format('transfer_batch_cancel(%L, %L)', _j->>'batch', 'للاختبار وحده'), 'ok');
  -- عاد إلى الأولى، فأُرسل، فأعاده البنك، ثم انتقل من جديد.
  PERFORM pg_temp.move(1, pg_temp.org_a()); _b := pg_temp.send('REF-MP1'); _d := pg_temp.row_for(_b, 1);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', _d, public.transfer_today(), 'BACK-MP1', 'أعاده البنك'));
  PERFORM pg_temp.want('تأكيد العائد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الكشف'), 'ok');
  PERFORM pg_temp.move(1, pg_temp.org_c());
  PERFORM pg_temp.is('ما عاد من جهةٍ لا يصير خارج النظام', pg_temp.verdict(_p) || ' ' || (SELECT resent::text FROM public.transfer_candidates(NULL, NULL, NULL, NULL) WHERE source_id = _p), 'ok true');
  RAISE NOTICE 'PASS MP-01 انتقالُ الطفل لا يُخفي مالاً كان يُرسل';
END $$;
ROLLBACK TO mp;

-- MP-09 دُفع له شهورٌ عند جهةٍ لم يُفتح تحويلها، وسُوّيت باليد أو لم تُسوَّ، ثم انتقل إلى جهةٍ تُرسل: لا يخرج منها سنتٌ ولا يُوعد
-- بردّه حتى يقول مديرٌ أيّهما، ويبقى في التنبيه حتى يقول. وقولُه يُصحَّح ما لم يدخل تحويلاً.
DO $$
DECLARE _s UUID; _s2 UUID; _s3 UUID; _p1 UUID; _p2 UUID; _q UUID; _new UUID; _j JSONB; _b UUID; _a TEXT := (SELECT name FROM public.care_organizations WHERE id = pg_temp.org_a());
BEGIN
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 80); _p1 := pg_temp.first_of(_s); _p2 := pg_temp.renew(_s, 50, public.transfer_today() - 45);
  _s2 := pg_temp.sponsor(2, 30, public.transfer_today()); _q := pg_temp.first_of(_s2);
  PERFORM pg_temp.settle(_p1), pg_temp.settle(_p2), pg_temp.settle(_q);
  PERFORM pg_temp.is('إعداد الثانية وحدها', pg_temp.setting(pg_temp.org_c(), pg_temp.month(0))->>'ok', 'true');
  PERFORM pg_temp.move(1, pg_temp.org_c()); PERFORM pg_temp.move(2, pg_temp.org_c());
  -- وطفلٌ انتقل قبل أن يكفله أحد: ما دُفع له عند الثانية لا سؤال فيه.
  PERFORM pg_temp.move(3, pg_temp.org_c()); _s3 := pg_temp.sponsor(3, 30, public.transfer_today()); _new := pg_temp.first_of(_s3); PERFORM pg_temp.settle(_new);
  PERFORM pg_temp.is('لا يُرسل ويُنبَّه عليه', concat_ws(' ', pg_temp.verdict(_p1), pg_temp.waits(_p1), pg_temp.verdict(_p2), pg_temp.waits(_p2)), 'moved_unsettled t moved_unsettled t');
  PERFORM pg_temp.is('وشهرُ البدء نفسه يُسأل عنه كغيره: لا يعرف شهرُ بدء الثانية ما فعلته الأولى باليد', pg_temp.verdict(_q) || ' ' || pg_temp.verdict(_new), 'moved_unsettled ok');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_c()));
  PERFORM pg_temp.is('التجهيز بلا أشهره القديمة', _j->>'total', '30.00');
  PERFORM pg_temp.want('يُلغى', 'preparer', format('transfer_batch_cancel(%L, %L)', _j->>'batch', 'للاختبار وحده'), 'ok');
  PERFORM pg_temp.is('والمدير يراه برمزه في الشاشة', (SELECT x->'out_by_code'->>'moved_unsettled' FROM jsonb_array_elements(pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'coverage') x WHERE x->>'org_id' = pg_temp.org_c()::text), '3');
  PERFORM pg_temp.is('ويُسأل عنه بأشهره وجهتيه', pg_temp.moved(1) || ' | ' || pg_temp.moved(2), _a || ' ← دار ثانية ؟ 50.00+50.00 | ' || _a || ' ← دار ثانية ؟ 30.00');
  PERFORM pg_temp.is('ولا يُسأل عمّا يُرسل', pg_temp.moved(3), NULL);
  -- ولو طال حجزُه أو غادر الرعاية قبل أن يُقال: لا يُوعد بردّ ما قد يكون سُلّم باليد، ويبقى مذكوراً بأنه لم يُقل فيه شيء (MP-11).
  PERFORM pg_temp.is('لا يُوعد بردّه', (SELECT count(*) FILTER (WHERE NOT undecided) || ' ' || count(*) FILTER (WHERE undecided) FROM public.sponsorship_unsent(_s)), '0 2');
  -- وإعدادٌ جديد للجهة الثانية لا يمنعه ما ينتظر قولاً.
  PERFORM pg_temp.is('إعدادٌ جديد', pg_temp.setting(pg_temp.org_c(), pg_temp.month(0))->>'ok', 'true');
  PERFORM pg_temp.is('وما زال ينتظر', pg_temp.verdict(_p1), 'moved_unsettled');

  -- من يقول: مديرٌ بسبب، لا صاحب أيٍّ من الجهتين، وعن أشهر هذا الطفل وحدها.
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin'), (pg_temp.who('stranger'), 'admin') ON CONFLICT DO NOTHING;
  PERFORM pg_temp.want('صاحب الجهة الأولى', 'owner', pg_temp.say(1, ARRAY[_p1], true), 'person_is_org');
  PERFORM pg_temp.want('صاحب الثانية', 'stranger', pg_temp.say(1, ARRAY[_p1], true), 'person_is_org');
  PERFORM pg_temp.want('بلا سبب', 'plain', pg_temp.say(1, ARRAY[_p1], true, 'لا'), 'reason_required');
  PERFORM pg_temp.want('وشهرُ طفلٍ آخر', 'plain', pg_temp.say(1, ARRAY[_p1, _q], true), 'stale_view');
  PERFORM pg_temp.want('ولا شيء', 'plain', pg_temp.say(1, '{}', true), 'not_found');
  -- الأوّل سُوّي باليد، والثاني لم يُسوَّ.
  PERFORM pg_temp.want('سُوّي', 'plain', pg_temp.say(1, ARRAY[_p1], false), 'ok');
  PERFORM pg_temp.want('ويُرسل', 'plain', pg_temp.say(1, ARRAY[_p2], true), 'ok');
  PERFORM pg_temp.is('كلٌّ بحكمه', concat_ws(' ', pg_temp.verdict(_p1), pg_temp.waits(_p1), pg_temp.verdict(_p2), pg_temp.waits(_p2)), 'before_start f ok t');
  PERFORM pg_temp.is('وفي السجلّ بمن قاله وسببه', (SELECT string_agg(action || ' ' || reason, ' | ' ORDER BY id) FROM public.transfer_audit WHERE entity = 'child' AND entity_id = pg_temp.child(1) AND actor = pg_temp.who('plain')),
    'moved_outside راجعت كشف الجهة الأولى | moved_send راجعت كشف الجهة الأولى');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_c())); _b := (_j->>'batch')::uuid;
  PERFORM pg_temp.is('جُهّز ما لم يُسوَّ', _j->>'total', '80.00');
  PERFORM pg_temp.is('ومن يعتمد يرى أنه جاء من جهةٍ أخرى، وأنّ مديراً قال فيه', (SELECT string_agg((x->>'sent') || ' ' || COALESCE(x->>'moved', '-') || ' ' || (x->>'moved_said'), ' | ' ORDER BY x->>'sent') FROM jsonb_array_elements(pg_temp.as_user('approver', format('transfer_batch_screen(%L)', _b))->'lines') x),
    '30.00 - false | 50.00 ' || _a || ' true');
  PERFORM pg_temp.want('في تحويل: لا يُبدَّل قولٌ فيه', 'plain', pg_temp.say(1, ARRAY[_p2], false), 'moved_in_batch');
  -- وأخطأ في الأوّل فصحّحه.
  PERFORM pg_temp.is('ما قيل يُعرض ليُصحَّح', pg_temp.moved(1), _a || ' ← دار ثانية outside 50.00');
  PERFORM pg_temp.want('تصحيح', 'plain', pg_temp.say(1, ARRAY[_p1], true, 'لم يكن في كشفها'), 'ok');
  PERFORM pg_temp.is('ويُرسل', pg_temp.verdict(_p1), 'ok');
  PERFORM pg_temp.want('يُلغى', 'preparer', format('transfer_batch_cancel(%L, %L)', _b, 'للاختبار وحده'), 'ok');
  -- وما لم يُقل فيه شيء يبقى يُسأل عنه بعد انتقالٍ ثانٍ، ولو إلى جهته الأولى بعد أن فُتح تحويلها: لا يصير جواباً بانتقاله.
  PERFORM pg_temp.move(2, pg_temp.org_a()); PERFORM pg_temp.move(3, pg_temp.org_a());
  PERFORM pg_temp.is('إعداد الأولى من الشهر القادم', pg_temp.setting(pg_temp.org_a(), pg_temp.month(-1))->>'ok', 'true');
  PERFORM pg_temp.is('ما زال يُسأل عنه، وما صلُح للإرسال عند الثانية يُرسل مهما كان شهر البدء', pg_temp.verdict(_q) || ' ' || pg_temp.verdict(_new), 'moved_unsettled ok');
  PERFORM pg_temp.want('يُرسل', 'plain', pg_temp.say(2, ARRAY[_q], true), 'ok');
  PERFORM pg_temp.is('وبقول مديرٍ وحده يُرسل', pg_temp.verdict(_q), 'ok');
  -- ومن يعتمد يرى كلّ شهرٍ دُفع والطفل عند جهةٍ أخرى، ولو كان من شهر البدء أو بعده. وما دُفع عند الجهة نفسها ثم عاد إليها طفلُه ليس منه.
  PERFORM pg_temp.is('إعداد الأولى من هذا الشهر', pg_temp.setting(pg_temp.org_a(), pg_temp.month(0))->>'ok', 'true');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a()));
  -- والذي أرسله إعدادُ جهته الأولى لم يقل فيه أحدٌ شيئاً، فلا يُقال لمن يعتمد إنّ مديراً راجعه.
  PERFORM pg_temp.is('ومن أين جاء كلٌّ منهما', (SELECT string_agg((x->>'child' = (SELECT display_name FROM public.orphans WHERE id = pg_temp.child(3)))::text || ' ' || COALESCE(x->>'moved' || ' ' || (x->>'moved_said'), '-'), ' | ' ORDER BY x->>'moved' NULLS FIRST)
    FROM jsonb_array_elements(pg_temp.as_user('approver', format('transfer_batch_screen(%L)', _j->>'batch'))->'lines') x), 'false - | true دار ثانية false');
  RAISE NOTICE 'PASS MP-09 أشهرُ من انتقل من جهةٍ بلا إعداد لا تُرسل حتى يقول مديرٌ أسُوّيت أم لا';
END $$;
ROLLBACK TO mp;

-- MP-02 بعد أن سُجّل ردٌّ بحوالةٍ من البنك لا يُرفع الحجز حتى يحكم المدير الثاني.
DO $$
DECLARE _s UUID; _p UUID; _e UUID; _r UUID;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 100, public.transfer_today() - 45, 'manual'); _p := pg_temp.first_of(_s);
  PERFORM pg_temp.month_held(1);
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.tf_decide((pg_temp.issue(_s, 'charge_held_month')).id, 'refund', 'طال الانتظار فنردّ'), 'ok');
  _r := (pg_temp.issue(_s, 'refund_due')).id; SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL;
  PERFORM pg_temp.want('خرجت الحوالة', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _r, public.transfer_today(), 'OUT-MP2', 'رُدّ من حساب الندوة', pg_temp.tf_due(_r)), 'ok');
  PERFORM pg_temp.want('ورُفع التجميد', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
  PERFORM pg_temp.want('لا يُرفع الحجز', 'approver2', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'عاد الطفل إلى ملفه'), 'refund_recorded');
  PERFORM pg_temp.want('ولا يُرسل', 'preparer', pg_temp.prepare(pg_temp.org_a()), 'nothing_ready');
  BEGIN
    PERFORM pg_temp.want('لم تخرج الحوالة', 'finance', format('admin_bank_refund_decide(%L, false, %L, %L)', _r, 'ليست في الكشف', pg_temp.tf_out(_r)), 'ok');
    PERFORM pg_temp.want('وقد قيل لصاحبه يُردّ: لا يكفي رفعٌ واحد', 'approver2', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'عاد الطفل إلى ملفه'), 'refund_told');
    PERFORM pg_temp.want('فيُسأل القرار ثانيةً', 'approver2', format('admin_refund_ask_again(%L, %L)', _e, 'عاد الطفل إلى ملفه'), 'ok');
    PERFORM pg_temp.want('ويجيب غيرُ من وعد', 'approver2', pg_temp.decide(_s, 'send'), 'ok');
    PERFORM pg_temp.is('ويُرسل', pg_temp.verdict(_p), 'ok');
    RAISE EXCEPTION 'undo' USING ERRCODE = 'MP009';
  EXCEPTION WHEN SQLSTATE 'MP009' THEN NULL; END;
  PERFORM pg_temp.want('رآها المدير الثاني', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _r, 'رأيتها في الكشف', pg_temp.tf_out(_r)), 'ok');
  PERFORM pg_temp.is('رُدّ كلّه ولم يُرسل منه شيء', (SELECT status || ' ' || refunded_amount FROM public.sponsorship_payments WHERE id = _p) || ' ' || COALESCE(pg_temp.verdict(_p), 'refunded'), 'refunded 100.00 refunded');
  RAISE NOTICE 'PASS MP-02 الردّ المسجَّل من البنك لا يُرفع حجزُه قبل حكم الثاني';
END $$;
ROLLBACK TO mp;

-- MP-03 الردّ وسجلّ الدعم يرى أحدهما الآخر: ما اعتُمد لا يُوعد به، وما وُعد به لا يُخصَّص ولا يُعتمد، والمسوّدة لا تُخفي شهراً.
DO $$
DECLARE _s UUID; _j JSONB; _d TEXT; _q UUID; _draft TEXT;
BEGIN
  -- 60 من 100 اعتُمدت، ومن كفالةٍ أخرى مسوّدةُ سنتٍ، ثم انتقلا إلى جهةٍ تُرسل وقال مديرٌ إن شهريهما لم يُسوَّيا باليد، ثم حُجز
  -- الطفل شهراً: القرار على الأربعين الباقية وحدها.
  _s := pg_temp.sponsor(1, 100, public.transfer_today() - 45);
  _d := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 60))->>'id'; PERFORM pg_temp.want('اعتماد 60', 'plain', pg_temp.approve(_d), 'ok');
  _q := pg_temp.sponsor(2, 50, public.transfer_today() - 45, 'fake', 'sponsor2'); _draft := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _q, 0.01))->>'id';
  PERFORM pg_temp.setting(pg_temp.org_c(), pg_temp.month(0)); PERFORM pg_temp.move(1, pg_temp.org_c()); PERFORM pg_temp.move(2, pg_temp.org_c());
  PERFORM pg_temp.want('لم يُسوَّ', 'plain', pg_temp.say(1, ARRAY[pg_temp.first_of(_s)], true), 'ok'); PERFORM pg_temp.want('لم يُسوَّ', 'plain', pg_temp.say(2, ARRAY[pg_temp.first_of(_q)], true), 'ok');
  PERFORM pg_temp.month_held(1);
  PERFORM pg_temp.is('المبلغ المحتجز', (pg_temp.issue(_s, 'charge_held_month')).amount::text, '40.00');
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.tf_decide((pg_temp.issue(_s, 'charge_held_month')).id, 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.is('وُعد بما بقي وحده', (pg_temp.issue(_s, 'refund_due')).amount::text, '40.00');
  PERFORM pg_temp.want('والموعود لا يُخصَّص', 'finance', pg_temp.fund('sponsorship', _s, 1), 'refund_promised');
  -- مسوّدةٌ من سنتٍ لا تُخفي شهراً محتجزاً، ولا تُعتمد بعد الوعد.
  _d := _draft; PERFORM pg_temp.month_held(2);
  PERFORM pg_temp.is('المسوّدة لا تُنقص المحتجز', (pg_temp.issue(_q, 'charge_held_month')).amount::text, '50.00');
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.tf_decide((pg_temp.issue(_q, 'charge_held_month')).id, 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.want('ولا تُعتمد بعد الوعد', 'plain', pg_temp.approve(_d), 'refund_promised');
  PERFORM pg_temp.want('وتُلغى', 'plain', format('admin_fund_allocation_void(%L, %L)', _d, 'وُعد صاحبها بالردّ'), 'ok');
  RAISE NOTICE 'PASS MP-03 لا يُردّ ما أُنفق ولا يُنفق ما وُعد بردّه';
END $$;
ROLLBACK TO mp;

-- MP-04 وصل بعملته ناقصاً: قبل القبول لا شيء يتغيّر، وبعده لكلّ أسرةٍ نصيبها، ويُغلق التحويل، ويُسمّى باقي التقريب.
DO $$
DECLARE _s UUID; _b UUID; _d UUID; _x RECORD; _t DATE := public.transfer_today(); _j JSONB;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  FOR _i IN 1 .. 3 LOOP _s := pg_temp.sponsor(_i, 33.33, _t - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s)); END LOOP;
  _b := pg_temp.send('REF-MP4'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.want('وصل 95 من 99.99', 'owner', format('org_batch_received(%L, %L, 95, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('يُسلَّم ناقصاً', 'owner', pg_temp.hand(_d, 31.66, pg_temp.upload(_d)), 'ok');
  PERFORM pg_temp.want('ولا يُؤكَّد قبل القبول', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'received_unverified');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'أخذ البنك المراسل رسمه وإشعاره عندي'), 'ok');
  PERFORM pg_temp.want('لا يُسلَّم أكثرُ ممّا وصل', 'owner', pg_temp.hand(_d, 95.01, pg_temp.upload(_d)), 'over_received');
  FOR _x IN SELECT id FROM public.disbursements WHERE batch_id = _b ORDER BY id LOOP
    PERFORM pg_temp.is('النصيب', public.transfer_row_due(_x.id)::text, '31.66');
    PERFORM pg_temp.want('تسليم النصيب', 'owner', pg_temp.hand(_x.id, 31.66, pg_temp.upload(_x.id)), 'ok');
    PERFORM pg_temp.seen(_x.id); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _x.id), 'ok');
  END LOOP;
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('أُغلق', (SELECT (closed_at IS NOT NULL)::text FROM public.transfer_batches WHERE id = _b), 'true');
  PERFORM pg_temp.is('باقي التقريب مسمّى', _j->'account'->>'remainder', '0.02');
  -- بابُ عرض التحويل للمتبرّع مغلقٌ في كلّ دولةٍ حتى تكتمل بروفتها: يُفتح في هذا الاختبار وحده.
  CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS 'SELECT _country IS NOT NULL';
  PERFORM pg_temp.is('والمتبرّع يقرأ ما سُلّم فعلاً', (SELECT p.state || ' ' || p.handed_amount || ' ' || p.handed_currency FROM public.payment_transfer(pg_temp.first_of(_s), NULL) p), 'delivered 31.66 USD');
  RAISE NOTICE 'PASS MP-04 ما وصل ناقصاً يُقسم ويُغلق';
END $$;
ROLLBACK TO mp;

-- MP-05 بعد تفعيل الإعداد يبقى ما قبل بدئه، وما بدأ تخصيصه، مع سجلّ الدعم: تسجيلاً واعتماداً، وتعدّه التغطية.
DO $$
DECLARE _s UUID; _d TEXT; _q UUID; _e TEXT;
BEGIN
  _s := pg_temp.sponsor(1, 60, pg_temp.month(2) + 4); _d := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 20))->>'id';
  _q := pg_temp.renew(_s, 60, public.transfer_today());
  PERFORM pg_temp.is('إعدادٌ من هذا الشهر', pg_temp.setting(pg_temp.org_a(), pg_temp.month(0))->>'ok', 'true');
  PERFORM pg_temp.want('المسوّدة تُعتمد', 'plain', pg_temp.approve(_d), 'ok');
  _e := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 40))->>'id'; PERFORM pg_temp.want('والباقي يُسجَّل ويُعتمد', 'plain', pg_temp.approve(_e), 'ok');
  PERFORM pg_temp.want('وشهرُ التحويل لا يُنفق منه', 'finance', pg_temp.fund('sponsorship', _s, 0.01), 'source_in_transfer');
  PERFORM pg_temp.settle(_q); PERFORM pg_temp.is('بل يُرسل', pg_temp.verdict(_q), 'ok');
  -- شهرٌ آخر قبل البدء لم يُمسّ: يُعرض بعدده ومجموعه، ويُخصَّص.
  _s := pg_temp.sponsor(2, 45.50, pg_temp.month(1) + 3, 'fake', 'sponsor2');
  PERFORM pg_temp.is('التغطية تعدّ ما قبل البدء', pg_temp.cover(pg_temp.org_a(), 'before'), '1 45.50');
  PERFORM pg_temp.want('ويُخصَّص', 'finance', pg_temp.fund('sponsorship', _s, 45.50), 'ok');
  RAISE NOTICE 'PASS MP-05 تفعيل الإعداد لا يُغلق سجلّ الدعم على ما قبله';
END $$;
ROLLBACK TO mp;

-- MP-06 خرج الطفل وله شهرٌ لم يُرسل: القرار مفتوحٌ في لحظته بشهره ومبلغه، بالبطاقة والبنك معاً، وفي بند الخروج مبلغه.
DO $$
DECLARE _s UUID; _q UUID; _i public.money_issues; _x JSONB;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(6, 80, public.transfer_today() - 45, 'manual'); _q := pg_temp.sponsor(6, 30, public.transfer_today() - 5, 'fake', 'sponsor2');
  PERFORM pg_temp.settle(pg_temp.first_of(_q));
  PERFORM pg_temp.unlocked(6, 'archive', '{"exit_reason":"returned_to_family"}');
  _i := pg_temp.issue(_s, 'charge_held_month');
  PERFORM pg_temp.is('قرار البنك', _i.amount || ' ' || (_i.detail->>'cause') || ' ' || (_i.detail->'months'->0->>'month'), '80.00 left ' || to_char(public.transfer_today() - 45, 'YYYY-MM'));
  PERFORM pg_temp.is('وقرار البطاقة', (pg_temp.issue(_q, 'charge_held_month')).amount::text, '30.00');
  SELECT i.detail->'unsent' INTO _x FROM public.money_issues i WHERE i.orphan_id = pg_temp.child(6) AND i.kind = 'child_exit' AND i.status = 'open';
  PERFORM pg_temp.is('وبند الخروج يسمّي المبلغين', (SELECT string_agg(m->>'amount', ' ' ORDER BY m->>'amount') FROM jsonb_array_elements(_x) m), '30.00 80.00');
  PERFORM pg_temp.is('وسطره يجمعهما', pg_temp.exit_line(6), '110.00');
  PERFORM pg_temp.want('ويُردّ', 'decider', pg_temp.tf_decide(_i.id, 'refund', 'غادر الطفل فنردّ'), 'ok');
  -- وما قُرّر ردّه لا يبقى في سطر الخروج «لم يُرسل»: يبقى فيه ما لم يُقرَّر.
  PERFORM pg_temp.is('وسطره بعد القرار', pg_temp.exit_line(6), '30.00');
  PERFORM pg_temp.want('بحوالةٍ من البنك', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', (pg_temp.issue(_s, 'refund_due')).id, public.transfer_today(), 'OUT-MP6', 'رُدّ من حساب الندوة', pg_temp.tf_due((pg_temp.issue(_s, 'refund_due')).id)), 'ok');
  -- وكفالةٌ أنهاها صاحبها والطفل باقٍ: شهرها يُرسل كالمعتاد ولا قرار.
  _s := pg_temp.sponsor(3, 25, public.transfer_today() - 5); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  PERFORM pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L, %L)', _s, 'financial')); PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('أنهاها صاحبها', pg_temp.verdict(pg_temp.first_of(_s)) || ' ' || ((pg_temp.issue(_s, 'charge_held_month')).id IS NULL), 'ok true');
  RAISE NOTICE 'PASS MP-06 خروج الطفل يفتح قرار ماله في لحظته';
END $$;
ROLLBACK TO mp;

-- MP-07 لا يعود من الجهة أكثرُ ممّا وصلها: عائدٌ اقتُرح بالمُرسل قبل أن يُقبل الوصول الناقص لا يُؤكَّد، فيُقترح بنصيبه ويُغلق.
DO $$
DECLARE _s UUID; _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3)); _s := pg_temp.sponsor(1, 100, _t - 45, 'manual');
  _b := pg_temp.send('REF-MP7'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.want('وصل 95', 'owner', format('org_batch_received(%L, %L, 95, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('مئةٌ لا يسعها الحساب', 'approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', _d, _t, 'BACK-MP7', 'أعادته الجهة'), 'bad_amount');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 95, %L)', _d, _t, 'BACK-MP7', 'أعادته الجهة'));
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك المراسل'), 'ok');
  PERFORM pg_temp.want('التأكيد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الكشف'), 'ok');
  PERFORM pg_temp.is('أُغلق وعادت دفعته', (SELECT (closed_at IS NOT NULL)::text FROM public.transfer_batches WHERE id = _b) || ' ' || pg_temp.verdict(pg_temp.first_of(_s)), 'true ok');
  RAISE NOTICE 'PASS MP-07 لا يعود من الجهة أكثرُ ممّا وصلها';
END $$;
ROLLBACK TO mp;

-- MP-10 طفلٌ غادر وليس له شهرٌ لم يُرسل: صندوق القرارات يفتح كما كان وفيه ما كان، وبندُ خروجه منه.
DO $$
DECLARE _s UUID; _b UUID; _n INTEGER;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 45);
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'disputed', NULL, 'dsp-1', 'dsp-1');
  -- لم يدفع أحدٌ شيئاً لهذا الطفل.
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status) VALUES (pg_temp.who('sponsor'), pg_temp.child(3), 50, 'USD', 'pending_payment');
  -- وهذا أُرسل كلّ ما دُفع له.
  _s := pg_temp.sponsor(2, 40, public.transfer_today() - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s)); _b := pg_temp.send('REF-MP10');
  _n := cardinality(string_to_array(pg_temp.inbox_of('money_issue'), ' | '));
  PERFORM pg_temp.leaves(3), pg_temp.leaves(2);
  PERFORM pg_temp.is('خرجا ولا مال لهما ينتظر', (SELECT string_agg(COALESCE(detail->>'unsent', '-') || COALESCE(detail->>'undecided', '-'), ' ') FROM public.money_issues WHERE kind = 'child_exit' AND status = 'open'), '-- --');
  PERFORM pg_temp.is('والصندوق يفتح بما كان فيه وبند كلّ خروج', (cardinality(string_to_array(pg_temp.inbox_of('money_issue'), ' | ')) - _n)::text, '2');
  PERFORM pg_temp.is('والنزاع ما زال فيه', (pg_temp.inbox_of('money_issue') LIKE '%50.00 USD%')::text, 'true');
  RAISE NOTICE 'PASS MP-10 خروج طفلٍ لا مال له ينتظر لا يُغلق صندوق القرارات';
END $$;
ROLLBACK TO mp;

-- MP-11 شهران لا يُعرف أسُوّيا باليد، وشهرٌ عند الجهة الجديدة، ثم غادر: القرار يسمّي الثلاثة، ولا يُردّ شيءٌ قبل أن يُقال في الأوّلين.
DO $$
DECLARE _s UUID; _p1 UUID; _p2 UUID; _p3 UUID; _j JSONB;
BEGIN
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 80); _p1 := pg_temp.first_of(_s); _p2 := pg_temp.renew(_s, 50, public.transfer_today() - 45);
  PERFORM pg_temp.settle(_p1), pg_temp.settle(_p2);
  PERFORM pg_temp.setting(pg_temp.org_c(), pg_temp.month(0)); PERFORM pg_temp.move(1, pg_temp.org_c());
  _p3 := (public.record_provider_charge(_s, 'fake', 'ev3-' || _s, 'pay3-' || _s, NULL, 'sub-' || _s, 60, 'USD', now(), now())->>'payment_id')::uuid; PERFORM pg_temp.settle(_p3);
  PERFORM pg_temp.leaves(1);
  PERFORM pg_temp.is('القرار بكلّ ما فيه', pg_temp.asked(_s), '60.00 60.00 ؟ 50.00+50.00');
  _j := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', (pg_temp.issue(_s, 'charge_held_month')).id));
  PERFORM pg_temp.is('وشاشته', jsonb_array_length(_j->'payments') || ' ' || jsonb_array_length(_j->'undecided'), '1 2');
  PERFORM pg_temp.is('وسطره في الصندوق وبند الخروج', (pg_temp.inbox_of('money_issue') LIKE '%60.00 USD%100.00 USD%60.00 USD%100.00 USD%')::text, 'true');
  PERFORM pg_temp.want('لا يُردّ بعضها', 'decider', pg_temp.decide(_s, 'refund'), 'moved_undecided');
  PERFORM pg_temp.is('ولم يُوعد أحد', pg_temp.promises(_s), '0 0');
  -- الأوّل سُوّي باليد فلا يُردّ، والثاني لم يُسوَّ فيدخل القرار في لحظته.
  PERFORM pg_temp.want('سُوّي', 'plain', pg_temp.say(1, ARRAY[_p1], false), 'ok');
  PERFORM pg_temp.want('وبقي واحد', 'decider', pg_temp.decide(_s, 'refund'), 'moved_undecided');
  PERFORM pg_temp.want('لم يُسوَّ', 'plain', pg_temp.say(1, ARRAY[_p2], true), 'ok');
  PERFORM pg_temp.is('القرار بما بقي', pg_temp.asked(_s), '110.00 50.00+60.00 ؟ -');
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  PERFORM pg_temp.is('وعدٌ بهما معاً', pg_temp.promises(_s), '2 110.00');
  -- وصحّح مديرٌ قوله في الأوّل بعد القرار: لم يُسوَّ. قيل لصاحبه «ما لم يُرسل سنرده»، فيُردّ ولا يُرسل.
  PERFORM pg_temp.want('تصحيح', 'plain', pg_temp.say(1, ARRAY[_p1], true, 'لم يكن في كشفها'), 'ok');
  PERFORM pg_temp.is('ودخل الردّ', pg_temp.promises(_s) || ' ' || pg_temp.verdict(_p1), '3 160.00 refund_due');
  RAISE NOTICE 'PASS MP-11 لا يُقرَّر الردّ حتى يُقال فيما دُفع قبل الانتقال';
END $$;
ROLLBACK TO mp;

-- MP-12 خبرُ خصمٍ جرى قبل النهاية وصل بعد قرار الردّ: يُردّ كغيره من لحظته، ولا يُرسل ولو رُفع الحجز. و«ننتظر» لا تُسكت شهراً لم يكن فيها.
DO $$
DECLARE _s UUID; _p UUID; _q UUID;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s)); PERFORM pg_temp.month_held(1);
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  _p := (public.record_provider_charge(_s, 'fake', 'late-' || _s, 'late-' || _s, NULL, 'sub-' || _s, 45, 'USD', now() - interval '3 hours', now() - interval '3 hours')->>'payment_id')::uuid;
  PERFORM pg_temp.settle(_p);
  PERFORM pg_temp.is('موعودٌ في لحظته', pg_temp.promises(_s) || ' ' || pg_temp.verdict(_p), '2 95.00 refund_due');
  PERFORM pg_temp.want('ورُفع الحجز', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
  PERFORM pg_temp.want('ولا يُرسل', 'preparer', pg_temp.prepare(pg_temp.org_a()), 'nothing_ready');
  -- وكفالةٌ غادر طفلها وقيل فيها «ننتظر»: شهرها الجديد يُسأل عنه الآن لا بعد ثلاثين يوماً.
  _q := pg_temp.sponsor(2, 30, public.transfer_today() - 45, 'fake', 'sponsor2'); PERFORM pg_temp.leaves(2);
  PERFORM pg_temp.want('ننتظر', 'decider', pg_temp.decide(_q, 'wait'), 'ok');
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('سكت عمّا سُئل عنه', pg_temp.asked(_q), NULL);
  PERFORM public.record_provider_charge(_q, 'fake', 'late-' || _q, 'late-' || _q, NULL, 'sub-' || _q, 30, 'USD', now() - interval '3 hours', now() - interval '3 hours');
  PERFORM pg_temp.is('ويُسأل عن الجديد ومعه الأوّل', pg_temp.asked(_q), '60.00 30.00+30.00 ؟ -');
  PERFORM pg_temp.want('ننتظر ثانيةً', 'decider', pg_temp.decide(_q, 'wait'), 'ok');
  UPDATE public.money_issues SET resolved_at = resolved_at - interval '31 days' WHERE sponsorship_id = _q AND kind = 'charge_held_month';
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('وبعد ثلاثين يوماً يُسأل من جديد', pg_temp.asked(_q), '60.00 30.00+30.00 ؟ -');
  RAISE NOTICE 'PASS MP-12 ما وصل بعد قرار الردّ يُردّ، و«ننتظر» عمّا سُئل عنه وحده';
END $$;
ROLLBACK TO mp;

-- MP-13 شهرٌ لا يُعرف أسُوّي، واعتُمد بعضُه في سجلّ الدعم: باقيه يبقى في السؤال بمبلغه، وفي القرار إن غادر الطفل.
DO $$
DECLARE _s UUID; _p UUID; _d TEXT;
BEGIN
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 45, 'manual'); _p := pg_temp.first_of(_s);
  PERFORM pg_temp.setting(pg_temp.org_c(), pg_temp.month(0)); PERFORM pg_temp.move(1, pg_temp.org_c());
  _d := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 30))->>'id'; PERFORM pg_temp.want('اعتماد 30', 'plain', pg_temp.approve(_d), 'ok');
  PERFORM pg_temp.is('يُسأل عن باقيه', split_part(pg_temp.moved(1), '؟ ', 2), '20.00');
  PERFORM pg_temp.leaves(1);
  PERFORM pg_temp.is('وفي القرار', pg_temp.asked(_s), '- - ؟ 20.00');
  PERFORM pg_temp.want('لم يُسوَّ', 'plain', pg_temp.say(1, ARRAY[_p], true), 'ok');
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  PERFORM pg_temp.is('بحوالةٍ من البنك', pg_temp.promises(_s), '1 20.00');
  PERFORM pg_temp.want('سُجّلت', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', (pg_temp.issue(_s, 'refund_due')).id, public.transfer_today(), 'OUT-MP13', 'رُدّ من حساب الندوة', pg_temp.tf_due((pg_temp.issue(_s, 'refund_due')).id)), 'ok');
  RAISE NOTICE 'PASS MP-13 باقي شهرٍ اعتُمد بعضُه لا يضيع من السؤال ولا من الردّ';
END $$;
ROLLBACK TO mp;

-- MP-14 كفالةٌ لها عملةُ دفعٍ غير عملة حاجة الطفل، بحوالةٍ من البنك: كلّ شاشةٍ تقول ما وعد به صاحبها، ويُؤكَّد بما تقوله الشاشة.
DO $$
DECLARE _s UUID := gen_random_uuid(); _c JSONB; _call TEXT;
BEGIN
  UPDATE public.orphans SET currency = 'EUR' WHERE id = pg_temp.child(1);
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, charge_amount, charge_currency, fx_pair, fx_rate, fx_as_of, fx_source)
  VALUES (_s, pg_temp.who('sponsor'), pg_temp.child(1), 50, 'EUR', 'pending_payment', 'manual', 54, 'USD', 'USD/EUR', 0.925926, current_date, 'اختبار');
  _c := pg_temp.as_user('plain', format('admin_decision_context(''transfer'', %L)', _s));
  PERFORM pg_temp.is('شاشة التأكيد', concat_ws(' ', _c->>'amount', _c->>'currency'), '54.00 USD');
  PERFORM pg_temp.is('وسطر الصندوق', (pg_temp.inbox_of('transfer') LIKE '%54.00 USD%')::text, 'true');
  PERFORM pg_temp.is('والسجلّات والتصدير والقائمة', concat_ws(' ',
    (SELECT concat_ws('/', x->>'amount', x->>'currency') FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_records(''sponsorships'')')->'rows') x WHERE x->>'id' = _s::text),
    (SELECT string_agg(DISTINCT concat_ws('/', x->>'amount', x->>'currency'), ' ') FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_export(''sponsorships'')')) x)), '54.00/USD 54.00/USD');
  -- يومُ القيد يومُ الرياض في أيّ ساعة ومن أيّ منطقة: اليوم يُقبل، ووقتُه لا يسبق ساعتنا، والغد لا يُقبل.
  SET LOCAL timezone TO '<far>+48';
  BEGIN
    PERFORM pg_temp.as_user('plain', format('confirm_manual_transfer(%L, %L, %L, %L, %L)', _s, _c->>'amount', _c->>'currency', public.transfer_today() + 1, 'IN-MP14'));
    RAISE EXCEPTION 'FAIL — قُبل قيدٌ بتاريخ الغد';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  _call := format('confirm_manual_transfer(%L, %L, %L, %L, %L)', _s, _c->>'amount', _c->>'currency', public.transfer_today(), 'IN-MP14');
  PERFORM pg_temp.is('يسجّلها الأوّل بما في شاشته', pg_temp.as_user('plain', _call)::text, '{"state": "recorded", "mismatch": false}');
  -- وكلٌّ يعرف من شاشته أين هو: من سجّل ينتظر غيره، وغيرُه يؤكّد، ولا يُقال له ما سُجّل.
  PERFORM pg_temp.is('قبلها لا أحد، ثم من سجّل، ثم غيره', concat_ws(' ', COALESCE(_c->>'recorded', 'لا أحد'),
    pg_temp.as_user('plain', format('admin_decision_context(''transfer'', %L)', _s))->>'recorded',
    pg_temp.as_user('finance', format('admin_decision_context(''transfer'', %L)', _s))->>'recorded'), 'لا أحد mine other');
  PERFORM pg_temp.is('ولا يُقرأ للثاني مرجعُ الأوّل', (pg_temp.as_user('finance', format('admin_decision_context(''transfer'', %L)', _s))::text LIKE '%IN-MP14%')::text, 'false');
  PERFORM pg_temp.is('ويؤكّدها الثاني', pg_temp.as_user('finance', _call)->>'state', 'confirmed');
  SET LOCAL timezone TO 'UTC';
  PERFORM pg_temp.is('ويومُها يومُ قيدها', (SELECT (public.cc_local_day(p.paid_at) = public.transfer_today() AND p.paid_at <= now())::text FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s), 'true');
  PERFORM pg_temp.is('قائمةٌ بما دُفع', (SELECT s.status || ' ' || p.amount || ' ' || p.currency FROM public.sponsorships s JOIN public.sponsorship_payments p ON p.sponsorship_id = s.id WHERE s.id = _s), 'active 54.00 USD');
  PERFORM pg_temp.is('وقائمة الكفلاء', (SELECT x->>'monthly_by_currency' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_list(''sponsors'')')->'rows') x WHERE x->>'id' = pg_temp.who('sponsor')::text), '[{"amount": 54.00, "currency": "USD"}]');
  RAISE NOTICE 'PASS MP-14 ما وعد به الكافل بعملته هو ما يراه المدير ويؤكّده';
END $$;
ROLLBACK TO mp;

-- MP-15 كلّ رقمٍ في سجلّ الكافل يجده البحث: شهرُه الأوّل بلا حساب برقم إيصاله ورقم عمليّته، ولا يجده غيره.
DO $$
DECLARE _g UUID; _s UUID; _x RECORD; _n INTEGER := 0;
BEGIN
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 50, 'EUR', public.transfer_today() - 20, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _s FROM public.guest_supports WHERE id = _g;
  UPDATE public.sponsorships SET status = 'active', provider = 'fake', provider_subscription_id = 'sub-' || _s WHERE id = _s;
  PERFORM public.record_provider_charge(_s, 'fake', 'ev-' || _s, 'pay-' || _s, NULL, 'sub-' || _s, 50, 'EUR', now(), now());
  FOR _x IN SELECT ref FROM (SELECT p->>'invoice_no' AS ref FROM jsonb_array_elements(pg_temp.as_user('sponsor', format('sponsorship_ledger(%L)', _s))->'months') m, jsonb_array_elements(m->'payments') p
                             UNION ALL SELECT provider_payment_id FROM public.guest_supports WHERE id = _g UNION ALL SELECT provider_payment_id FROM public.sponsorship_payments WHERE sponsorship_id = _s) q LOOP
    _n := _n + 1;
    PERFORM pg_temp.is('يجده صاحبه والمدير ولا يجده غيرهما: ' || _x.ref, concat_ws(' ', pg_temp.as_user('sponsor', format('lookup_payment(%L)', _x.ref))->>'found',
      pg_temp.as_user('plain', format('lookup_payment(%L)', _x.ref))->>'found', pg_temp.as_user('sponsor2', format('lookup_payment(%L)', _x.ref))->>'found'), 'true true false');
  END LOOP;
  PERFORM pg_temp.is('شهران بأربعة أرقام', _n::text, '4');
  RAISE NOTICE 'PASS MP-15 رقمُ أيّ شهرٍ في سجلّ الكافل يجده البحث';
END $$;
ROLLBACK TO mp;

-- MP-16 وصل التحويل ناقصاً وقد سُلّم طفلٌ نصيبه كاملاً: ما بقي للآخرين هو ما بقي في اليد، لا أكثر.
DO $$
DECLARE _s UUID; _b UUID; _d UUID; _e UUID;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 100, public.transfer_today() - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _s := pg_temp.sponsor(2, 45, public.transfer_today() - 45, 'fake', 'sponsor2'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _b := pg_temp.send('REF-MP16'); _d := pg_temp.row_for(_b, 1); _e := pg_temp.row_for(_b, 2);
  PERFORM pg_temp.want('وصل 140', 'owner', format('org_batch_received(%L, %L, 140, %L)', _b, public.transfer_today(), 'USD'), 'ok');
  PERFORM pg_temp.want('سُلّمت الأولى كاملة', 'owner', pg_temp.hand(_d, 100, pg_temp.upload(_d)), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.is('للثانية ما بقي في اليد', public.transfer_row_due(_e)::text, '40.00');
  PERFORM pg_temp.want('لا تُسلَّم أكثر منه', 'owner', pg_temp.hand(_e, 45, pg_temp.upload(_e)), 'over_received');
  RAISE NOTICE 'PASS MP-16 لا يُسلَّم من تحويلٍ ناقص أكثرُ ممّا وصل';
END $$;
ROLLBACK TO mp;

-- MP-17 مصروفٌ واحد على شهرين، ثم رُدّ أحدهما: كلّ شهرٍ منه بقدر ما فيه، ولا يُعتمد أكثرُ ممّا بقي.
DO $$
DECLARE _s UUID; _p UUID; _q UUID; _d TEXT; _e TEXT;
BEGIN
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 80); _p := pg_temp.first_of(_s); _q := pg_temp.renew(_s, 50, public.transfer_today() - 45);
  _d := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 80))->>'id';
  PERFORM pg_temp.want('يُعتمد', 'plain', pg_temp.approve(_d), 'ok');
  PERFORM pg_temp.is('خمسون من الأوّل وثلاثون من الثاني', (SELECT string_agg(i.amount::text, ' ' ORDER BY i.payment_id = _q) FROM public.fund_allocation_parts i WHERE i.allocation_id = _d::uuid), '50.00 30.00');
  PERFORM pg_temp.is('وما بقي عشرون من الثاني', (SELECT string_agg(x.in_fund || '/' || x.free, ' ' ORDER BY x.month) FROM public.payment_places(NULL, NULL, ARRAY[_s]) x), '50.00/0.00 30.00/20.00');
  PERFORM pg_temp.want('لا يُسجَّل أكثر منها', 'finance', pg_temp.fund('sponsorship', _s, 20.01), 'over_allocated');
  RAISE NOTICE 'PASS MP-17 مصروفٌ على شهرين يأخذ من كلّ شهرٍ ما فيه';
END $$;
ROLLBACK TO mp;

-- MP-18 وصل ناقصاً، وعاد نصيبُ طفلٍ ناقصاً: نقصُه يُحسب من نصيبه ممّا وصل، ولا يُقال قبل أن يُقبل ما وصل. وإلا أخذ من
-- نصيب غيره ولم يستطع أحدٌ إغلاق التحويل.
DO $$
DECLARE _s UUID; _b UUID; _d UUID; _e UUID; _r UUID; _t DATE := public.transfer_today(); _short TEXT; _ok TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 100, _t - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _s := pg_temp.sponsor(2, 100, _t - 45, 'fake', 'sponsor2'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _b := pg_temp.send('REF-MP18'); _d := pg_temp.row_for(_b, 1); _e := pg_temp.row_for(_b, 2);
  _short := format('transfer_shortfall_propose(%L, %L)', _d, 'رسمٌ أخذه البنك'); _ok := format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك');
  PERFORM pg_temp.want('وصل 180', 'owner', format('org_batch_received(%L, %L, 180, %L)', _b, _t, 'USD'), 'ok');
  _r := (pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 80, %L)', _d, _t, 'BK-MP18', 'لم تُوجد الأسرة'))->>'id')::uuid;
  PERFORM pg_temp.want('عاد 80', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('لا نقصَ قبل أن يُقبل ما وصل', 'approver', _short, 'received_unverified');
  PERFORM pg_temp.want('القبول', 'approver2', _ok, 'ok');
  PERFORM pg_temp.is('نقصُه من تسعين لا من مئة', pg_temp.as_user('approver', _short)->>'amount', '10.00');
  SELECT id INTO _r FROM public.transfer_returns WHERE batch_id = _b AND kind = 'shortfall';
  -- وقولٌ سُجّل قبل القبول، أو بمبلغٍ لم يعد مبلغَه: لا يُؤكَّد.
  UPDATE public.transfer_returns SET amount = 20 WHERE id = _r;
  PERFORM pg_temp.want('أكثرُ ممّا ينقصه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'كشف البنك يُظهره'), 'gap_changed');
  UPDATE public.transfer_returns SET amount = 10 WHERE id = _r; UPDATE public.transfer_batches SET received_ok_at = NULL, received_ok_by = NULL, received_ok_reason = NULL WHERE id = _b;
  PERFORM pg_temp.want('وما وصل لم يُقبل', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'كشف البنك يُظهره'), 'received_unverified');
  PERFORM pg_temp.want('ثم قُبل', 'approver2', _ok, 'ok');
  PERFORM pg_temp.want('فيُؤكَّد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'كشف البنك يُظهره'), 'ok');
  PERFORM pg_temp.is('ونصيبُ الثاني كما هو', public.transfer_row_due(_e)::text, '90.00');
  PERFORM pg_temp.want('يُسلَّم له', 'owner', pg_temp.hand(_e, 90, pg_temp.upload(_e)), 'ok');
  PERFORM pg_temp.seen(_e); PERFORM pg_temp.is('ويُغلق التحويل', pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _e))->>'closed', 'true');
  RAISE NOTICE 'PASS MP-18 نقصُ طفلٍ لا يأخذ من نصيب غيره';
END $$;
ROLLBACK TO mp;

-- MP-19 وصل ناقصاً، وعاد نصيبُ طفلٍ ناقصاً، وسُلّم الآخر: قائمةُ الدور كانت تدعو المعتمِد إلى نقصٍ يُرفض قبل أن يُقبل
-- ما وصل. تدعو الآن من لم يشارك ليقبل، ثم المعتمِد.
CREATE FUNCTION pg_temp.turn(_who TEXT, _b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT x->>'turn' FROM jsonb_array_elements(pg_temp.as_user(_who, 'transfer_turns()')->'turns') x WHERE x->>'id' = _b::text $$;
DO $$
DECLARE _s UUID; _b UUID; _d UUID; _e UUID; _r UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 100, _t - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _s := pg_temp.sponsor(2, 100, _t - 45, 'fake', 'sponsor2'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _b := pg_temp.send('REF-MP19'); _d := pg_temp.row_for(_b, 1); _e := pg_temp.row_for(_b, 2);
  PERFORM pg_temp.want('وصل 180', 'owner', format('org_batch_received(%L, %L, 180, %L)', _b, _t, 'USD'), 'ok');
  _r := (pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 70, %L)', _d, _t, 'BK-MP19', 'لم تُوجد الأسرة'))->>'id')::uuid;
  PERFORM pg_temp.want('عاد 70', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('سُلّم الثاني', 'owner', pg_temp.hand(_e, 100, pg_temp.upload(_e)), 'ok');
  PERFORM pg_temp.seen(_e); PERFORM pg_temp.want('ولا يُؤكَّد قبل القبول', 'confirmer', format('transfer_confirm_delivery(%L)', _e), 'received_unverified');
  PERFORM pg_temp.is('بقي في الحساب عشرة', (SELECT x.undistributed::text FROM public.transfer_batch_balance(_b) x), '10.00');
  PERFORM pg_temp.is('لا يُدعى المعتمِد إلى خطوةٍ تُرفض', pg_temp.turn('approver', _b), NULL);
  PERFORM pg_temp.is('يُدعى من لم يشارك ليقبل', pg_temp.turn('approver2', _b), 'accept');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.want('ثم يُؤكَّد', 'confirmer', format('transfer_confirm_delivery(%L)', _e), 'ok');
  PERFORM pg_temp.is('ثم المعتمِد', pg_temp.turn('approver', _b), 'gap');
  PERFORM pg_temp.want('وخطوتُه تُقبل', 'approver', format('transfer_shortfall_propose(%L, %L)', _d, 'رسمٌ أخذه البنك'), 'ok');
  RAISE NOTICE 'PASS MP-19 لا يُدعى أحدٌ إلى نقصٍ لم يُقبل أصلُه';
END $$;
ROLLBACK TO mp;

-- MP-20 جهةٌ لم يُفتح تحويلها يوماً: ما دُفع عندها قد يكون سُلّم باليد، ولا يعرف أحدٌ هنا أيّهما. لا يُسأل مديرٌ أيُردّ، ولا يُوعد
-- كافلٌ بردّه، مهما طال حجز الطفل أو غادر أو انتهت الكفالة. ويبقى في التنبيه. وحين يُفتح إعدادها يُجيب عنه شهرُ بدئه.
DO $$
DECLARE _s UUID[]; _x UUID; _from DATE := date_trunc('month', public.transfer_today() - 45)::date; _a TEXT := (SELECT name FROM public.care_organizations WHERE id = pg_temp.org_a());
        _asked TEXT := 'SELECT count(*) FILTER (WHERE kind = ''charge_held_month'') || '' '' || count(*) FILTER (WHERE kind = ''refund_due'') FROM public.money_issues'; _n TEXT;
BEGIN
  _s := ARRAY[pg_temp.sponsor(1, 50, public.transfer_today() - 80), pg_temp.sponsor(2, 40, public.transfer_today() - 45), pg_temp.sponsor(3, 30, public.transfer_today() - 45, 'manual', 'sponsor2')];
  PERFORM pg_temp.renew(_s[1], 50, public.transfer_today() - 45);
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.leaves(2);
  UPDATE public.sponsorships SET status = 'completed', end_reason = 'admin', ended_at = now() WHERE id = _s[3];
  -- وانتقل طفلٌ رابع من جهةٍ لم يُفتح تحويلها إلى أخرى مثلها.
  _s := _s || pg_temp.sponsor(4, 20, public.transfer_today() - 45); _x := pg_temp.first_of(_s[4]); PERFORM pg_temp.settle(_x); PERFORM pg_temp.move(4, pg_temp.org_c());
  PERFORM public.charge_held_month_tick();
  EXECUTE _asked INTO _n; PERFORM pg_temp.is('محجوزةٌ شهراً، وغادر، وانتهت: لا سؤال ولا وعد', _n, '0 0');
  PERFORM pg_temp.is('ولا رسالة تعد بردّ', (SELECT count(*)::text FROM public.notifications WHERE entity = 'sponsorship_hold_refund'), '0');
  PERFORM pg_temp.is('ولا يقول بندُ خروجه إن له ما لم يُرسل', (SELECT concat_ws('/', COALESCE(detail->>'unsent', '-'), COALESCE(detail->>'undecided', '-')) FROM public.money_issues WHERE kind = 'child_exit' AND status = 'open'), '-/-');
  PERFORM pg_temp.is('وكلّه في التنبيه وفي سجلّ الدعم', (SELECT string_agg(DISTINCT concat_ws(' ', pg_temp.verdict(p.id), pg_temp.waits(p.id), x.road), ' | ') FROM public.sponsorship_payments p
    JOIN public.payment_places() x ON x.source_id = p.id), 'no_setting t fund');
  -- فُتح إعدادها من شهر الدفعات الأخيرة: ما قبله سُوّي باليد كما قال الإعداد، وما بعده يُسأل عنه الآن.
  PERFORM pg_temp.is('الإعداد', pg_temp.setting(pg_temp.org_a(), _from)->>'ok', 'true');
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('يُسأل عمّا لم يُرسل وحده', concat_ws(' | ', pg_temp.asked(_s[1]), pg_temp.asked(_s[2]), pg_temp.asked(_s[3])), '50.00 50.00 ؟ - | 40.00 40.00 ؟ - | 30.00 30.00 ؟ -');
  -- وجهةُ الرابع بدأت قبل شهره: كان سيُرسل بلا سؤالٍ وقد يكون سُلّم باليد عند الأولى.
  PERFORM pg_temp.is('قبل أن يُفتح لا يُسأل عنه أحد', COALESCE(pg_temp.moved(4), '-'), '-');
  PERFORM pg_temp.is('إعداد الثانية', pg_temp.setting(pg_temp.org_c(), _from)->>'ok', 'true');
  PERFORM pg_temp.is('يُسأل ولا يُرسل', pg_temp.verdict(_x) || ' ' || pg_temp.moved(4), 'moved_unsettled ' || _a || ' ← دار ثانية ؟ 20.00');
  -- وعودتُه إلى الأولى، وقد فُتح تحويلها، لا تجيب عنه.
  PERFORM pg_temp.move(4, pg_temp.org_a());
  PERFORM pg_temp.is('بعد انتقالٍ ثانٍ', pg_temp.verdict(_x), 'moved_unsettled');
  RAISE NOTICE 'PASS MP-20 ما دُفع عند جهةٍ لم يُفتح تحويلها لا يُسأل عن ردّه ولا يُوعد به قبل أن يُعرف';
END $$;
ROLLBACK TO mp;

-- MP-21 دفعةٌ واحدة رُدّ بعضُها من البنك وأُكّد، ثم أُلغي ما خُصّص منها وقُرّر ردُّ باقيها: يُردّ من البنك مرّةً ثانية. ولا
-- يُسجَّل ردّان مفتوحان معاً.
DO $$
DECLARE _s UUID; _p UUID; _f UUID; _i UUID; _t DATE := public.transfer_today();
BEGIN
  _s := pg_temp.sponsor(1, 100, _t - 45, 'manual'); _p := pg_temp.first_of(_s);
  _f := (pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 40))->>'id')::uuid; PERFORM pg_temp.want('أربعون من السجلّ', 'plain', pg_temp.approve(_f::text), 'ok');
  PERFORM pg_temp.setting(pg_temp.org_c(), pg_temp.month(3)); PERFORM pg_temp.move(1, pg_temp.org_c()); PERFORM pg_temp.want('لم يُسوَّ باليد', 'plain', pg_temp.say(1, ARRAY[_p], true), 'ok');
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('قرار الردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  _i := (pg_temp.issue(_s, 'refund_due')).id;
  PERFORM pg_temp.want('خرجت الحوالة الأولى', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t, 'OUT-1', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)), 'ok');
  PERFORM pg_temp.is('وهي وحدها المفتوحة', (pg_temp.as_user('finance', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t, 'OUT-1B', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)))->>'ok'), 'false');
  PERFORM pg_temp.want('ورآها الثاني', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'راجعت الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.is('رُدّ ستون وبقي أربعون في السجلّ', (SELECT refunded || ' ' || in_fund || ' ' || promised FROM public.payment_places(NULL, NULL, ARRAY[_s])), '60.00 40.00 0');
  PERFORM pg_temp.want('أُلغي التخصيص', 'plain', format('admin_fund_allocation_void(%L, %L)', _f, 'سُجّل خطأً'), 'ok');
  -- قيل لصاحبها إن ما دفعه ولم يُرسل يُردّ إليه، والقرار قائم: ما عاد حرّاً منها موعودٌ في لحظته، ولا يدخل تحويلاً قبل أن يُسأل.
  PERFORM pg_temp.is('والباقي موعودٌ في لحظته', pg_temp.promises(_s) || ' ' || COALESCE(pg_temp.asked(_s), '-') || ' ' || pg_temp.verdict(_p), '1 40.00 - refund_due');
  _i := (pg_temp.issue(_s, 'refund_due')).id;
  PERFORM pg_temp.want('حوالةٌ ثانية للدفعة نفسها', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t, 'OUT-2', 'رُدّ باقيها', pg_temp.tf_due(_i)), 'ok');
  PERFORM pg_temp.want('ورآها الثاني', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'راجعت الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.is('رُدّت كلّها ولا وعد', (SELECT status || ' ' || refunded_amount FROM public.sponsorship_payments WHERE id = _p) || ' ' || pg_temp.promises(_s), 'refunded 100.00 0 0');
  RAISE NOTICE 'PASS MP-21 دفعةٌ تُردّ من البنك مرّتين حين يُقرَّر ردُّ باقيها';
END $$;
ROLLBACK TO mp;

-- MP-22 قُرّر الردّ، ثم أُعيد سؤاله، أو عاد من الجهة شهرٌ كان أُرسل: يُسأل عنه في لحظته لا في الدور التالي، ولا يُقال
-- لصاحبها مرّتين إن ما لم يُرسل يُردّ إليه.
DO $$
DECLARE _s UUID; _e UUID; _b UUID; _r UUID; _t DATE := public.transfer_today(); _told TEXT := 'SELECT count(*) FROM public.notifications WHERE entity = ''sponsorship_hold_refund'' AND entity_id = %L'; _n TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  -- شهرٌ أُرسل، وشهرٌ بعده لم يُرسل.
  _s := pg_temp.sponsor(1, 50, _t - 80); PERFORM pg_temp.settle(pg_temp.first_of(_s)); _b := pg_temp.send('REF-MP22'); PERFORM pg_temp.renew(_s, 50, _t - 45);
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('قرار الردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  PERFORM pg_temp.is('موعودٌ ولا سؤال', pg_temp.promises(_s) || ' ' || COALESCE(pg_temp.asked(_s), '-'), '1 50.00 -');
  SELECT id INTO _e FROM public.transfer_exclusions WHERE reason = 'refund_due' AND lifted_at IS NULL;
  PERFORM pg_temp.want('لا يُرفع حجزه وحده', 'officer', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'لا يُردّ'), 'refund_told');
  PERFORM pg_temp.want('يُسأل ثانيةً', 'officer', format('admin_refund_ask_again(%L, %L)', _e, 'لا يُردّ'), 'ok');
  PERFORM pg_temp.is('يُسأل عنه الآن والوعد قائم', pg_temp.promises(_s) || ' ' || pg_temp.asked(_s), '1 50.00 50.00 50.00 ؟ -');
  PERFORM pg_temp.want('قرارٌ ثانٍ: الوعد باقٍ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  EXECUTE format(_told, _s) INTO _n; PERFORM pg_temp.is('قيل مرّةً واحدة', _n || ' ؛ ' || pg_temp.promises(_s), '1 ؛ 1 50.00');
  -- ثم عاد ما أُرسل.
  _r := (pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', pg_temp.row_for(_b, 1), _t, 'BK-MP22', 'أعاده البنك'))->>'id')::uuid;
  PERFORM pg_temp.want('عاد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('ولم يضع: موعودٌ معه أو يُسأل عنه', (SELECT string_agg(concat_ws(' ', x.month = pg_temp.month_of(_t - 80), x.promised, x.free), ' | ' ORDER BY x.month) FROM public.payment_places(NULL, NULL, ARRAY[_s]) x)
    || ' ؛ ' || COALESCE(pg_temp.asked(_s), '-'), 't 0 50.00 | f 50.00 0 ؛ 50.00 50.00 ؟ -');
  PERFORM pg_temp.want('وقرارُه', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  EXECUTE format(_told, _s) INTO _n; PERFORM pg_temp.is('وما زالت رسالةً واحدة', _n || ' ؛ ' || pg_temp.promises(_s), '1 ؛ 2 100.00');
  RAISE NOTICE 'PASS MP-22 مالٌ عاد حرّاً بعد قرار الردّ يُسأل عنه في لحظته، ولا تُعاد الرسالة';
END $$;
ROLLBACK TO mp;

-- MP-24 «سنرده إليك» وعد: لا يُحرّره رفعٌ ولو رفعه كلُّ مدير، ولا يدخل تحويلاً. طريقُه قرارُ الكفالة نفسه، يُسأل ثانيةً ويجيب
-- غيرُ من وعد، ويُقال لصاحبه سطرٌ واحد إن القرار تغيّر، ثم لا يُسأل عنه.
DO $$
DECLARE _s UUID; _e UUID[]; _x UUID; _j JSONB; _t DATE := public.transfer_today(); _said TEXT;
        _way TEXT := $q$SELECT string_agg(COALESCE(x->>'way', '-') || ' ' || (x->>'lift'), ' | ') FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') x WHERE x->>'reason' = 'refund_due'$q$;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  _s := pg_temp.sponsor(1, 50, _t - 80); PERFORM pg_temp.renew(_s, 50, _t - 45); PERFORM pg_temp.settle(id) FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('قرار الردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  PERFORM pg_temp.want('ثم زال سببُ التجميد', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
  _e := ARRAY(SELECT id FROM public.transfer_exclusions WHERE reason = 'refund_due' AND lifted_at IS NULL);
  PERFORM pg_temp.is('وعدان', cardinality(_e)::text, '2');
  FOREACH _x IN ARRAY _e LOOP
    PERFORM pg_temp.want('من وعد', 'decider', format('admin_transfer_exclusion_lift(%L, %L)', _x, 'زال سببه'), 'refund_told');
    PERFORM pg_temp.want('وغيره', 'officer', format('admin_transfer_exclusion_lift(%L, %L)', _x, 'زال سببه'), 'refund_told');
  END LOOP;
  PERFORM pg_temp.want('فلا يدخل تحويلاً', 'preparer', pg_temp.prepare(pg_temp.org_a()), 'nothing_ready');
  EXECUTE _way INTO _said; PERFORM pg_temp.is('والقائمة تدلّ على الطريق', _said, 'ask false | ask false');
  -- يُسأل ثانيةً: بسبب، ومرّةً واحدة، ولا يسأله غير مدير.
  PERFORM pg_temp.want('مشرف', 'supervisor', format('admin_refund_ask_again(%L, %L)', _e[1], 'عاد الطفل إلى ملفه'), 'not_authorised');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', format('admin_refund_ask_again(%L, %L)', _e[1], 'عاد الطفل إلى ملفه'), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('بلا سبب', 'plain', format('admin_refund_ask_again(%L, %L)', _e[1], 'لا'), 'reason_required');
  PERFORM pg_temp.want('حجزٌ مجهول', 'plain', format('admin_refund_ask_again(%L, %L)', _s, 'عاد الطفل إلى ملفه'), 'not_found');
  PERFORM pg_temp.want('يُسأل', 'plain', format('admin_refund_ask_again(%L, %L)', _e[1], 'عاد الطفل إلى ملفه'), 'ok');
  PERFORM pg_temp.want('وقد سُئل', 'plain', format('admin_refund_ask_again(%L, %L)', _e[2], 'عاد الطفل إلى ملفه'), 'already_asked');
  EXECUTE _way INTO _said; PERFORM pg_temp.is('والقائمة تقول إنه سُئل', _said, 'already_asked false | already_asked false');
  PERFORM pg_temp.is('في الصندوق بمبلغه', (SELECT btrim(m[1]) FROM regexp_matches(pg_temp.inbox_of('money_issue'), 'طفل 1 (وُعد بردّه[^|]*)') m), 'وُعد بردّه وأُعيد السؤال · يُجيب غيرُ من وعد · 100.00 USD · شهر '
    || to_char(_t - 80, 'YYYY-MM') || '، ' || to_char(_t - 45, 'YYYY-MM'));
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('الدور لا يُغلق السؤال ولا الوعد', pg_temp.promises(_s) || ' ' || pg_temp.asked(_s), '2 100.00 100.00 50.00+50.00 ؟ -');
  PERFORM pg_temp.want('ولا يدخل تحويلاً قبل الجواب', 'preparer', pg_temp.prepare(pg_temp.org_a()), 'nothing_ready');
  _j := pg_temp.as_user('decider', format('admin_charge_hold_context(%L)', (pg_temp.issue(_s, 'charge_held_month')).id));
  PERFORM pg_temp.is('من وعد يرى أن غيره يجيب', (_j->'again')::text || jsonb_array_length(_j->'payments'), '{"mine": true, "send": true, "recorded": false}2');
  PERFORM pg_temp.want('لا يغيّره من وعد', 'decider', pg_temp.decide(_s, 'send'), 'same_person');
  PERFORM pg_temp.want('ولا بالانتظار', 'decider', pg_temp.decide(_s, 'wait'), 'same_person');
  -- عاد التجميد: لا يُقال لصاحبها إنه لطفله وهو لا يُرسل.
  BEGIN
    PERFORM pg_temp.want('تجميد', 'officer', format('admin_orphan_freeze(%L, %L)', pg_temp.child(1), 'مراجعة'), 'ok');
    PERFORM pg_temp.want('محجوزٌ الآن', 'approver2', pg_temp.decide(_s, 'send'), 'cannot_send');
    PERFORM pg_temp.want('أمّا الانتظار فنعم', 'approver2', pg_temp.decide(_s, 'wait'), 'ok');
    PERFORM public.charge_held_month_tick();
    PERFORM pg_temp.is('سطرٌ صادق، ولا وعد ولا سؤال', (SELECT body FROM public.notifications WHERE entity = 'sponsorship_refund_waits' AND entity_id = _s) || ' ' || pg_temp.promises(_s) || ' ' || COALESCE(pg_temp.asked(_s), '-'),
      'قلنا إننا سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد إليك الآن، ويبقى محفوظاً لكفالتك. ولا شيء مطلوب منك. 0 0 -');
    -- وبعد شهرٍ يُسأل كغيره، والردّ عندها وعدٌ جديد يُقال.
    UPDATE public.money_issues SET resolved_at = now() - interval '31 days' WHERE sponsorship_id = _s AND status = 'resolved';
    PERFORM public.charge_held_month_tick(); PERFORM pg_temp.want('ثم رُدّ', 'approver2', pg_temp.decide(_s, 'refund'), 'ok');
    PERFORM pg_temp.is('قيل له من جديد', (SELECT count(*)::text FROM public.notifications WHERE entity = 'sponsorship_hold_refund' AND entity_id = _s) || ' ' || pg_temp.promises(_s), '2 2 100.00');
    RAISE EXCEPTION 'undo' USING ERRCODE = 'MP024';
  EXCEPTION WHEN SQLSTATE 'MP024' THEN NULL; END;
  PERFORM pg_temp.want('يُرسل', 'approver2', pg_temp.decide(_s, 'send'), 'ok');
  PERFORM pg_temp.is('قيل له مرّةً واحدة', (SELECT count(*) || ' ' || min(body) FROM public.notifications WHERE entity = 'sponsorship_refund_changed' AND entity_id = _s),
    '1 قلنا إننا سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد إليك، وهو لمن كفلته كما أردته حين دفعت. ولا شيء مطلوب منك.');
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('لا وعد ولا سؤال', pg_temp.promises(_s) || ' ' || COALESCE(pg_temp.asked(_s), '-') || ' ' || (SELECT count(*) FROM public.transfer_exclusions WHERE lifted_at IS NULL), '0 0 - 0');
  PERFORM pg_temp.is('ومن غيّره وبأيّ سبب', (SELECT string_agg(DISTINCT (e.lifted_by = pg_temp.who('approver2')) || ' ' || e.lift_reason, ',') FROM public.transfer_exclusions e WHERE e.id = ANY (_e)) || ' '
    || (SELECT count(*) FROM public.audit_log WHERE action IN ('charge_hold.ask_again', 'charge_hold.send')), 'true قرارٌ مكتوب بسببه 2');
  PERFORM pg_temp.is('ويدخل الآن', pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a()))->>'total', '100.00');
  RAISE NOTICE 'PASS MP-24 ما وُعد صاحبه بردّه لا يُحرّره رفعٌ واحد، بل قرارُ كفالته يُسأل ثانيةً ويُقال له';
END $$;
ROLLBACK TO mp;

-- MP-25 خصمٌ أخذناه بالخطأ لا قرار فيه: لا يُسأل ثانيةً ولا يُرسل ولا ينتظر، ولا يختلط بشهرٍ محتجزٍ بجانبه. يُقرَّر الشهر وحده بكلّ
-- جواب، ويُعاد سؤاله وحده، ويبقى وعدُ الخصم حتى يُردّ.
DO $$
DECLARE _s UUID; _a UUID; _p UUID; _e UUID; _held UUID; _j JSONB; _what TEXT; _t DATE := public.transfer_today();
        _way TEXT := $q$SELECT string_agg(COALESCE(x->>'way', '-') || ' ' || (x->>'lift'), ' | ') FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') x WHERE x->>'id' = %L$q$; _said TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  _s := pg_temp.sponsor(1, 50, _t - 80); _a := pg_temp.first_of(_s); _p := pg_temp.renew(_s, 50, _t - 10);
  PERFORM public.charge_stop_mistake(_s, _p); PERFORM pg_temp.settle(_a), pg_temp.settle(_p);
  SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL;
  EXECUTE format(_way, _e) INTO _said; PERFORM pg_temp.is('طريقٌ واحد: ردُّه', _said, 'refund_only false');
  PERFORM pg_temp.want('لا يُرفع', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'اختار أن يبقى لطفله'), 'refund_only');
  PERFORM pg_temp.want('ولا يُسأل ثانيةً', 'plain', format('admin_refund_ask_again(%L, %L)', _e, 'اختار أن يبقى لطفله'), 'refund_only');
  PERFORM pg_temp.month_held(1);
  _j := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', (pg_temp.issue(_s, 'charge_held_month')).id));
  PERFORM pg_temp.is('يُسأل عن الشهر وحده', pg_temp.asked(_s) || ' ' || (SELECT string_agg(x->>'month', ',') FROM jsonb_array_elements(_j->'payments') x) || ' ' || (_j->>'promised'), '50.00 50.00 ؟ - ' || to_char(_t - 80, 'YYYY-MM') || ' false');
  FOREACH _what IN ARRAY ARRAY['wait', 'again wait', 'again send', 'again refund'] LOOP
    BEGIN
      IF _what = 'wait' THEN PERFORM pg_temp.want('ننتظر', 'plain', pg_temp.decide(_s, 'wait'), 'ok');
      ELSE
        PERFORM pg_temp.want('نردّ الشهر', 'plain', pg_temp.decide(_s, 'refund'), 'ok');
        PERFORM pg_temp.is('وعدان', pg_temp.promises(_s), '2 100.00');
        IF _what = 'again send' THEN PERFORM pg_temp.want('زال السبب', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok'); END IF;
        SELECT id INTO _held FROM public.transfer_exclusions WHERE payment_id = _a AND lifted_at IS NULL;
        PERFORM pg_temp.want('والخصم لا يُسأل', 'officer', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه'), 'refund_only');
        PERFORM pg_temp.want('والشهر يُسأل', 'officer', format('admin_refund_ask_again(%L, %L)', _held, 'زال سببه'), 'ok');
        EXECUTE format(_way, _e) INTO _said; PERFORM pg_temp.is('وطريقُ الخصم كما هو', _said, 'refund_only false');
        PERFORM public.charge_held_month_tick();
        PERFORM pg_temp.is('يُسأل عن الشهر وحده ثانيةً', pg_temp.asked(_s), '50.00 50.00 ؟ -');
        PERFORM pg_temp.want('جوابُه', 'officer', pg_temp.decide(_s, split_part(_what, ' ', 2)), 'ok');
      END IF;
      PERFORM public.charge_held_month_tick();
      PERFORM pg_temp.is(_what || ': وعدُ الخصم كما هو', (SELECT string_agg(x.promised || '/' || x.free, ' ' ORDER BY x.month) FROM public.payment_places(NULL, NULL, ARRAY[_s]) x) || ' ' || pg_temp.promises(_s) || ' ' || pg_temp.verdict(_p),
        CASE _what WHEN 'again refund' THEN '50.00/0 50.00/0 2 100.00 refund_due' ELSE '0/50.00 50.00/0 1 50.00 refund_due' END);
      IF _what = 'again send' THEN PERFORM pg_temp.is('ويدخل الشهر وحده', pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a()))->>'total', '50.00'); END IF;
      PERFORM pg_temp.payment_now(_p, 'refunded', 50);
      PERFORM pg_temp.is(_what || ': ويُنهيه ردُّه', (SELECT count(*)::text FROM public.transfer_exclusions WHERE id = _e AND lifted_at IS NULL) || ' ' || pg_temp.promises(_s), CASE _what WHEN 'again refund' THEN '0 1 50.00' ELSE '0 0 0' END);
      RAISE EXCEPTION 'undo' USING ERRCODE = 'MP025';
    EXCEPTION WHEN SQLSTATE 'MP025' THEN NULL; END;
  END LOOP;
  -- ونازعه صاحبه عند بنكه: يُنتظر حكمُه، ثم يعود إلى طريقه.
  PERFORM pg_temp.payment_now(_p, 'disputed');
  EXECUTE format(_way, _e) INTO _said; PERFORM pg_temp.is('عند بنكه', _said, 'refund_disputed false');
  PERFORM pg_temp.payment_now(_p, 'paid');
  EXECUTE format(_way, _e) INTO _said; PERFORM pg_temp.is('وعاد', _said || ' ' || pg_temp.promises(_s), 'refund_only false 1 50.00');
  RAISE NOTICE 'PASS MP-25 خصمٌ بالخطأ لا يُنهيه إلا ردُّه، والشهر بجانبه يُقرَّر وحده';
END $$;
ROLLBACK TO mp;

-- MP-32 القرارُ على ما رآه من يقرّر: تغيّر شيءٌ منه والشاشة مفتوحة، دفعةٌ أو مبلغٌ أو وعدٌ أو نهايةُ الكفالة، فلا يُقرَّر ما لم يُرَ.
DO $$
DECLARE _s UUID; _a UUID; _e UUID; _i UUID; _seen TEXT; _k TEXT; _d TEXT; _t DATE := public.transfer_today(); _call TEXT := 'admin_charge_hold_decide(%L, %L, ''قرارٌ على ما رأيت'', %L)';
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4)); _s := pg_temp.sponsor(1, 50, _t - 80); _a := pg_temp.first_of(_s); PERFORM pg_temp.month_held(1);
  _i := (pg_temp.issue(_s, 'charge_held_month')).id;
  _seen := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _i))->>'view';
  PERFORM pg_temp.want('بلا ما رآه', 'plain', format(_call, _i, 'wait', NULL), 'stale_view');
  FOREACH _k IN ARRAY ARRAY['charge', 'part refund', 'ended'] LOOP
    BEGIN
      IF _k = 'charge' THEN PERFORM pg_temp.renew(_s, 50, _t - 45);
      ELSIF _k = 'part refund' THEN PERFORM pg_temp.payment_now(_a, 'paid', 20);
      ELSE UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'sponsor_cancelled' WHERE id = _s; END IF;
      FOREACH _d IN ARRAY ARRAY['wait', 'refund'] LOOP PERFORM pg_temp.want(_k || ' ثم ' || _d, 'plain', format(_call, _i, _d, _seen), 'stale_view'); END LOOP;
      PERFORM pg_temp.is('ولم يتغيّر شيء', ((pg_temp.issue(_s, 'charge_held_month')).id = _i) || ' ' || pg_temp.promises(_s), 'true 0 0');
      PERFORM pg_temp.want('ثم يقرّر على ما يرى', 'plain', format(_call, _i, 'refund', pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _i))->>'view'), 'ok');
      RAISE EXCEPTION 'undo' USING ERRCODE = 'MP032';
    EXCEPTION WHEN SQLSTATE 'MP032' THEN NULL; END;
  END LOOP;
  -- وعدٌ أُعيد سؤاله، ورُدّ شهرٌ منه والشاشة مفتوحة على الشهرين.
  _s := pg_temp.sponsor(2, 50, _t - 80); _a := pg_temp.first_of(_s); PERFORM pg_temp.renew(_s, 50, _t - 45); PERFORM pg_temp.month_held(2);
  PERFORM pg_temp.want('نردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _a AND lifted_at IS NULL;
  PERFORM pg_temp.want('يُسأل', 'officer', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه'), 'ok');
  _i := (pg_temp.issue(_s, 'charge_held_month')).id; _seen := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _i))->>'view';
  PERFORM pg_temp.payment_now(_a, 'refunded', 50);
  PERFORM pg_temp.want('رُدّ شهرٌ منه', 'plain', format(_call, _i, 'wait', _seen), 'stale_view');
  RAISE NOTICE 'PASS MP-32 لا يُقرَّر إلا ما رآه من يقرّر';
END $$;
ROLLBACK TO mp;

-- MP-33 «تغيّر القرار» يقول ما حدث: «ما بقي منه» متى رُدّ من الوعد شيءٌ بعد أن قيل، دفعةٌ كاملة أو بعضها، و«إليك» إن لم يُردّ منه شيء
-- ولو رُدّ بعضُ الدفعة من قبل. وما نازعه صاحبه يراه من يقرّر، ويجيب عنه الجواب نفسه.
DO $$
DECLARE _s UUID; _a UUID; _b UUID; _e UUID; _i UUID; _k TEXT; _d TEXT; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  FOREACH _k IN ARRAY ARRAY['nothing', 'full', 'part', 'before', 'disputed'] LOOP FOREACH _d IN ARRAY ARRAY['wait', 'send'] LOOP
    BEGIN
      _s := pg_temp.sponsor(1, 50, _t - 80); _a := pg_temp.first_of(_s); _b := pg_temp.renew(_s, 50, _t - 45);
      IF _k = 'before' THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'refunded', 10, 'rb-' || _s, 'rb-' || _s, 'USD');
        SET LOCAL session_replication_role = replica; UPDATE public.sponsorship_refund_events SET created_at = now() - interval '9 days' WHERE sponsorship_id = _s; SET LOCAL session_replication_role = origin; END IF;
      PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('نردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
      PERFORM pg_temp.want('زال السبب', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
      IF _k IN ('full', 'part') THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'refunded', CASE _k WHEN 'full' THEN 50 ELSE 20 END, 'r-' || _s, 'r-' || _s, 'USD');
      ELSIF _k = 'disputed' THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'disputed', NULL, 'd-' || _s, 'd-' || _s, 'USD'); END IF;
      SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _b AND lifted_at IS NULL;
      PERFORM pg_temp.want('يُسأل', 'officer', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه'), 'ok');
      _i := (pg_temp.issue(_s, 'charge_held_month')).id; _j := pg_temp.as_user('plain', format('admin_charge_hold_context(%L)', _i));
      PERFORM pg_temp.is(_k || ': ما يراه', (SELECT string_agg((x->>'amount') || CASE WHEN (x->>'disputed')::boolean THEN '/disputed' ELSE '' END, ' ' ORDER BY x->>'month') FROM jsonb_array_elements(_j->'payments') x),
        CASE _k WHEN 'nothing' THEN '50.00 50.00' WHEN 'full' THEN '50.00' WHEN 'part' THEN '30.00 50.00' WHEN 'before' THEN '40.00 50.00' ELSE '50.00/disputed 50.00' END);
      PERFORM pg_temp.want(_k || ' ' || _d, 'plain', pg_temp.decide(_s, _d), 'ok');
      PERFORM pg_temp.is(_k || ' ' || _d, (SELECT string_agg(entity || ': ' || body, ' | ') FROM public.notifications WHERE entity IN ('sponsorship_refund_changed', 'sponsorship_refund_waits') AND entity_id = _s),
        CASE _d WHEN 'send' THEN 'sponsorship_refund_changed' ELSE 'sponsorship_refund_waits' END || ': قلنا إننا سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد '
          || CASE WHEN _k IN ('nothing', 'before') THEN 'إليك' ELSE 'ما بقي منه' END
          || CASE _d WHEN 'send' THEN '، وهو لمن كفلته كما أردته حين دفعت.' ELSE ' الآن، ويبقى محفوظاً لكفالتك.' END || ' ولا شيء مطلوب منك.');
      PERFORM pg_temp.is(_k || ': ولا وعد بعده', pg_temp.promises(_s) || ' ' || (SELECT count(*) FROM public.transfer_exclusions WHERE lifted_at IS NULL), '0 0 0');
      RAISE EXCEPTION 'undo' USING ERRCODE = 'MP033';
    EXCEPTION WHEN SQLSTATE 'MP033' THEN NULL; END;
  END LOOP; END LOOP;
  RAISE NOTICE 'PASS MP-33 «ما بقي منه» متى رُدّ من الوعد شيء، و«إليك» إن لم يُردّ';
END $$;
ROLLBACK TO mp;

-- MP-34 ما تعرضه القائمة طريقاً هو ما يُجاب به: نازعه صاحبه، أو صار شهرُه قبل شهر البدء، أو انتقل طفلُه ولا يُعرف أسُوّي أم لا.
-- لكلٍّ جوابٌ مكتوب، لا خطأٌ خام.
DO $$
DECLARE _s UUID; _p UUID; _e UUID; _t DATE := public.transfer_today(); _said TEXT;
        _way TEXT := $q$SELECT string_agg(x->>'way', ' | ') FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') x$q$;
BEGIN
  -- دفعةٌ واحدة وُعد بردّها ثم نازعها صاحبها: كان السؤال ثانيةً يسقط بخطأٍ خام.
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4)); _s := pg_temp.sponsor(1, 50, _t - 80); _p := pg_temp.first_of(_s);
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('نردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL;
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'disputed', NULL, 'd-' || _s, 'd-' || _s, 'USD');
  EXECUTE _way INTO _said; PERFORM pg_temp.is('عند بنكه', _said, 'refund_disputed');
  PERFORM pg_temp.want('ولا يُسأل', 'plain', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه'), 'refund_disputed');
  PERFORM pg_temp.payment_now(_p, 'paid');
  EXECUTE _way INTO _said; PERFORM pg_temp.is('كسبناها: عاد الوعد وعاد طريقه', _said || ' ' || pg_temp.promises(_s), 'ask 1 50.00');
  -- خصمٌ بالخطأ وجهةُ طفله بلا إعداد، ثم فُتح إعدادها بشهرٍ بعده، أو انتقل الطفل ولا يُعرف أسُوّي شهرُه الأوّل: طريقُ الخصم واحدٌ لا يتغيّر.
  _s := pg_temp.sponsor(4, 50, _t - 45); _p := pg_temp.renew(_s, 50, _t - 10); PERFORM pg_temp.move(4, pg_temp.org_c()); PERFORM public.charge_stop_mistake(_s, _p);
  SELECT id INTO _e FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL;
  FOREACH _said IN ARRAY ARRAY['بلا إعداد', 'قبل شهر البدء', 'انتقل ولا يُعرف'] LOOP
    IF _said = 'قبل شهر البدء' THEN PERFORM pg_temp.is('إعداد الثانية', pg_temp.setting(pg_temp.org_c(), pg_temp.month(-1))->>'ok', 'true');
    ELSIF _said = 'انتقل ولا يُعرف' THEN PERFORM pg_temp.move(4, pg_temp.org_a()); END IF;
    PERFORM pg_temp.is(_said, (SELECT x->>'way' FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') x WHERE x->>'id' = _e::text) || ' ' || pg_temp.promises(_s), 'refund_only 1 50.00');
    PERFORM pg_temp.want(_said || ': ولا يُسأل', 'plain', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه'), 'refund_only');
    PERFORM pg_temp.want(_said || ': ولا يُرفع', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'زال سببه'), 'refund_only');
  END LOOP;
  RAISE NOTICE 'PASS MP-34 كلُّ طريقٍ تعرضه القائمة له جوابٌ مكتوب';
END $$;
ROLLBACK TO mp;

-- MP-35 ردُّ المزوّد يصل وقد جُهّز تحويلٌ من الدفعة نفسها: تبقى في المسوّدة، ولا تخرج منها. لا تُرسل للاعتماد حتى تُبنى من جديد،
-- ولا يُعتمد ما أُرسل قبله. وما لم يبقَ فيه شيءٌ جاهز يُلغى.
DO $$
DECLARE _s UUID; _p1 UUID; _p2 UUID; _t DATE := public.transfer_today(); _b UUID; _h TEXT; _j JSONB;
        _in TEXT := $q$SELECT string_agg(l.sent_amount::text, '+' ORDER BY l.sent_amount) FROM public.transfer_batch_lines l WHERE l.batch_id = $1$q$; _said TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  _s := pg_temp.sponsor(1, 50, _t - 80); _p1 := pg_temp.first_of(_s); _p2 := pg_temp.renew(_s, 40, _t - 45); PERFORM pg_temp.settle(_p1), pg_temp.settle(_p2);
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('نردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  DELETE FROM public.orphan_freezes;
  PERFORM pg_temp.want('يُسأل ثانيةً', 'plain', format('admin_refund_ask_again(%L, %L)', (SELECT id FROM public.transfer_exclusions WHERE payment_id = _p1 AND lifted_at IS NULL), 'زال سببه'), 'ok');
  PERFORM pg_temp.want('يُرسل', 'finance', pg_temp.decide(_s, 'send'), 'ok');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a())); _b := _j->>'batch'; _h := _j->>'hash';
  EXECUTE _in INTO _said USING _b; PERFORM pg_temp.is('الشهران في المسوّدة', _said, '40.00+50.00');
  -- كان المزوّد قد بدأ ردّ أحدهما قبل أن يتغيّر القرار: خبرُه يصل الآن.
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'refunded', 50, 'er-' || _s, 'rr-' || _s, 'USD');
  PERFORM pg_temp.want('ما رُدّ لا يُرسل للاعتماد', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _h), 'stale_view');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a())); _h := _j->>'hash';
  EXECUTE _in INTO _said USING _b; PERFORM pg_temp.is('والبناءُ من جديد يُخرجه', (_j->>'batch' = _b::text) || ' ' || _said, 'true 40.00');
  PERFORM pg_temp.want('فيُرسل', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _h), 'ok');
  -- وبعد الإرسال للاعتماد: ردُّ جزءٍ يكفي.
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay2-' || _s, NULL, 'refunded', 15, 'er2-' || _s, 'rr2-' || _s, 'USD');
  PERFORM pg_temp.want('ما نقص لا يُعتمد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _h), 'line_changed');
  PERFORM pg_temp.want('يُعاد', 'approver', format('transfer_batch_return(%L, %L)', _b, 'رُدّ جزءٌ من دفعة'), 'ok');
  _j := pg_temp.as_user('preparer', pg_temp.prepare(pg_temp.org_a()));
  EXECUTE _in INTO _said USING _b; PERFORM pg_temp.is('ويُبنى بما بقي', _said, '25.00');
  -- ثم رُدّ الباقي والمسوّدة وحدها: لا جاهز، ولا تُرسل، وتُلغى.
  PERFORM public.mark_provider_payment(_s, 'fake', 'pay2-' || _s, NULL, 'refunded', 25, 'er3-' || _s, 'rr3-' || _s, 'USD');
  PERFORM pg_temp.want('لا جاهز', 'preparer', pg_temp.prepare(pg_temp.org_a()), 'nothing_ready');
  PERFORM pg_temp.want('ولا تُرسل', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'stale_view');
  PERFORM pg_temp.want('وتُلغى', 'preparer', format('transfer_batch_cancel(%L, %L)', _b, 'رُدّ ما فيها كلّه'), 'ok');
  RAISE NOTICE 'PASS MP-35 ما رُدّ بعد التجهيز لا يخرج في تحويل';
END $$;
ROLLBACK TO mp;

-- MP-26 ما خرج من البنك يُقيَّد كما خرج: يكتبه من سجّل، أقلَّ ممّا بقي أو مثله ولا أكثر، ويؤكَّد ما رآه من يؤكّد، ويبقى الباقي وعداً.
DO $$
DECLARE _s UUID; _p UUID; _f UUID; _i UUID; _o UUID; _j JSONB; _t DATE := public.transfer_today(); _rec TEXT := $q$admin_bank_refund_record(%L, %L, %L, 'رُدّ من حساب الندوة', %L)$q$;
BEGIN
  _s := pg_temp.sponsor(1, 100, _t - 45, 'manual'); _p := pg_temp.first_of(_s);
  _f := (pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 40))->>'id')::uuid; PERFORM pg_temp.want('أربعون من السجلّ', 'plain', pg_temp.approve(_f::text), 'ok');
  PERFORM pg_temp.setting(pg_temp.org_c(), pg_temp.month(3)); PERFORM pg_temp.move(1, pg_temp.org_c()); PERFORM pg_temp.want('لم يُسوَّ باليد', 'plain', pg_temp.say(1, ARRAY[_p], true), 'ok');
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('قرار الردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  _i := (pg_temp.issue(_s, 'refund_due')).id;
  PERFORM pg_temp.want('أكثر ممّا بقي', 'plain', format(_rec, _i, _t, 'OUT-1', 60.01), 'over_due');
  PERFORM pg_temp.want('بلا مبلغ', 'plain', format(_rec, _i, _t, 'OUT-1', NULL), 'bad_amount');
  PERFORM pg_temp.want('ثلاثة كسور', 'plain', format(_rec, _i, _t, 'OUT-1', 10.005), 'bad_amount');
  PERFORM pg_temp.want('ستون', 'plain', format(_rec, _i, _t, 'OUT-1', 60), 'ok'); _o := pg_temp.tf_out(_i);
  -- أُلغي التخصيص والمسجَّل ستون: من يؤكّد يرى الستين، وبجانبها ما بقي على ردّه الآن.
  PERFORM pg_temp.want('أُلغي التخصيص', 'plain', format('admin_fund_allocation_void(%L, %L)', _f, 'سُجّل خطأً'), 'ok');
  _j := pg_temp.as_user('finance', format('admin_bank_refund_context(%L)', _i));
  PERFORM pg_temp.is('المسجَّل كما خرج، وما بقي الآن', concat_ws(' ', _j->'recorded'->>'amount', _j->>'amount', (_j->'recorded'->>'id')::uuid = _o), '60.00 100.00 t');
  PERFORM pg_temp.is('والصندوق يقول ما سُجّل', (SELECT m[1] FROM regexp_matches(pg_temp.inbox_of('money_issue'), 'ينتظر تأكيد مديرٍ آخر · ([0-9.]+ USD)') m), '60.00 USD');
  -- حُسم وسُجّل غيرُه والشاشة مفتوحة: لا يُؤكَّد ما لم يره.
  PERFORM pg_temp.want('ليست في الكشف', 'finance', format('admin_bank_refund_decide(%L, false, %L, %L)', _i, 'ليست في الكشف', _o), 'ok');
  PERFORM pg_temp.want('شاشةٌ قديمة تُسجّل ما كتبه صاحبها لا ما بقي', 'plain', format(_rec, _i, _t, 'OUT-2', 60), 'ok');
  PERFORM pg_temp.want('والأولى لا تؤكّد الثانية', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيتها في الكشف', _o), 'stale_view');
  PERFORM pg_temp.want('يؤكّد ما رآه', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيتها في الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.is('رُدّت الستون وحدها، والأربعون وعد', (SELECT refunded || ' ' || promised || ' ' || free FROM public.payment_places(NULL, NULL, ARRAY[_s])) || ' ' || pg_temp.promises(_s)
    || ' ' || (SELECT string_agg(amount::text, ',') FROM public.sponsorship_refund_events WHERE payment_id = _p), '60.00 40.00 0 1 40.00 60.00');
  PERFORM pg_temp.want('ثم حوالةٌ ثانية بالباقي', 'plain', format(_rec, _i, _t, 'OUT-3', 40), 'ok');
  PERFORM pg_temp.want('ورآها', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيتها في الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.is('رُدّت كلّها', (SELECT status || ' ' || refunded_amount FROM public.sponsorship_payments WHERE id = _p) || ' ' || pg_temp.promises(_s), 'refunded 100.00 0 0');
  RAISE NOTICE 'PASS MP-26 ما خرج من البنك يُقيَّد بمبلغه كما خرج، ويؤكَّد ما رآه من يؤكّد';
END $$;
ROLLBACK TO mp;

-- MP-36 وعدٌ على بطاقةٍ أو على شهر ضيفٍ ربطه بحسابه يُردّ من البنك: مكانُ كلّ سنتٍ في كلّ خطوة، ومجموعُها المدفوع. وما خرج مرّتين
-- يُقال في بنده ولا يزيد به المردود على ما دُفع.
DO $$
DECLARE _n INTEGER; _s UUID; _p UUID; _i UUID; _ref TEXT; _t DATE := public.transfer_today(); _k TEXT;
        _at TEXT := $q$SELECT concat_ws(' ', refunded, promised, disputed, free, refunded + promised + disputed + in_fund + fee + in_batch + sent + received + handed + waiting + returned_short + lost + free - correction = paid) FROM public.payment_places(NULL, NULL, ARRAY[$1])$q$;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  FOR _n IN 1..2 LOOP
    _k := CASE _n WHEN 1 THEN 'بطاقة: ' ELSE 'شهر ضيف: ' END;
    IF _n = 1 THEN _s := pg_temp.sponsor(1, 50, _t - 45); _p := pg_temp.first_of(_s); _ref := 'pay-' || _s;
    ELSE _p := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', _t - 45, pg_temp.who('sponsor')); SELECT sponsorship_id, provider_payment_id INTO _s, _ref FROM public.guest_supports WHERE id = _p; END IF;
    PERFORM pg_temp.month_held(_n); PERFORM pg_temp.want(_k || 'نردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
    _i := (pg_temp.issue(_s, 'refund_due')).id;
    EXECUTE _at INTO _ref USING _s; PERFORM pg_temp.is(_k || 'كلُّها وعد', _ref, '0.00 50.00 0 0 t');
    PERFORM pg_temp.want(_k || 'خرج بعضُها', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t, 'OUT-36-' || _n, 'رُدّ من حساب الندوة', 30), 'ok');
    EXECUTE _at INTO _ref USING _s; PERFORM pg_temp.is(_k || 'سُجّل ولم يؤكَّد', _ref, '0.00 50.00 0 0 t');
    PERFORM pg_temp.want(_k || 'رآها', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيتها في الكشف', pg_temp.tf_out(_i)), 'ok');
    EXECUTE _at INTO _ref USING _s; PERFORM pg_temp.is(_k || 'والباقي وعد', _ref, '30.00 20.00 0 0 t');
    -- ثم ردّ المزوّد أربعين: عشرون لما بقي، وعشرون خرجت مرّتين.
    IF _n = 1 THEN PERFORM public.mark_provider_payment(_s, 'fake', 'pay-' || _s, NULL, 'refunded', 40, 'e36-1', 'r36-1', 'USD');
    ELSE PERFORM public.mark_guest_payment(_p, 'refunded', 40, (SELECT provider_payment_id FROM public.guest_supports WHERE id = _p), 'e36-2', 'r36-2', 'USD'); END IF;
    EXECUTE _at INTO _ref USING _s; PERFORM pg_temp.is(_k || 'رُدّت كلّها، ولا سنت فوقها', _ref, '50.00 0 0 0 t');
    PERFORM pg_temp.is(_k || 'وما خرج مرّتين في بنده', (pg_temp.issue(_s, 'refund_twice')).amount::text || ' ' || pg_temp.promises(_s), '20.00 0 0');
  END LOOP;
  PERFORM pg_temp.is('وحسابُ ما لم يُصرف لا يعدّه مرّتين', (SELECT concat_ws(' ', received, refunded, undisbursed) FROM public.sponsorship_balance() WHERE currency = 'USD'), '100.00 100.00 0.00');
  RAISE NOTICE 'PASS MP-36 وعدٌ على بطاقةٍ أو شهر ضيفٍ يُردّ من البنك، ومكانُ كلّ سنتٍ معروف';
END $$;
ROLLBACK TO mp;

-- MP-37 سؤالُ «ننتظر أم نردّ» عن مالٍ خرج في تحويلٍ يُغلق لحظة خروجه، وما بقي من الشهور يُسأل عنه بمبلغه.
DO $$
DECLARE _s UUID; _o UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4));
  _s := pg_temp.sponsor(1, 50, _t - 80); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _o := pg_temp.sponsor(2, 40, _t - 80); PERFORM pg_temp.settle(pg_temp.first_of(_o)); PERFORM pg_temp.renew(_o, 30, _t - 45);
  PERFORM pg_temp.month_held(1), pg_temp.month_held(2);
  PERFORM pg_temp.is('يُسأل عنهما', (pg_temp.issue(_s, 'charge_held_month')).amount || ' ' || (pg_temp.issue(_o, 'charge_held_month')).amount, '50.00 70.00');
  DELETE FROM public.orphan_freezes;
  PERFORM pg_temp.send('REF-MP37');
  PERFORM pg_temp.is('خرج كلُّه فأُغلق، وبقي شهرٌ لم يصل حسابنا', COALESCE((pg_temp.issue(_s, 'charge_held_month')).amount::text, 'أُغلق') || ' ' || (pg_temp.issue(_o, 'charge_held_month')).amount, 'أُغلق 30.00');
  RAISE NOTICE 'PASS MP-37 ما خرج في تحويلٍ لا يبقى يُسأل عنه';
END $$;
ROLLBACK TO mp;

-- MP-27 بندُ ردٍّ اختلف مبلغه عمّا بقي على ردّه، أيّاً كان ما أخلّ به: يصحّحه الدور.
DO $$
DECLARE _s UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(4)); _s := pg_temp.sponsor(1, 50, _t - 45);
  PERFORM pg_temp.month_held(1); PERFORM pg_temp.want('قرار الردّ', 'decider', pg_temp.decide(_s, 'refund'), 'ok');
  UPDATE public.money_issues SET amount = 80 WHERE sponsorship_id = _s AND kind = 'refund_due';
  PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('كما يقوله payment_places', pg_temp.promises(_s), '1 50.00');
  RAISE NOTICE 'PASS MP-27 مبلغُ ما يُردّ يصحّحه الدور كلّ ساعة';
END $$;
ROLLBACK TO mp;

-- MP-08 عشرة آلاف كفالةٍ بأربعين ألف دفعة، أُرسل أكثرها: نداءات الدور كلّ ساعةٍ لا تكبر بما أُرسل. تُقاس بعشرات
-- الملّي ثانية، والحدُّ هنا واسعٌ لأن جهاز الفحص مشترك.
DO $$
DECLARE _org UUID := pg_temp.org_a(); _t TIMESTAMPTZ; _r RECORD; _n TEXT; _ms NUMERIC; _all TEXT := '';
BEGIN
  PERFORM pg_temp.setting(_org, pg_temp.month(2));
  SET LOCAL session_replication_role = replica;
  INSERT INTO auth.users (id, email) SELECT md5('u' || i)::uuid, 'many' || i || '@example.test' FROM generate_series(1, 10000) i;
  INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
  SELECT md5('o' || i)::uuid, 'MANY-' || i, 'طفل', _org, 'LK', 'LK', 200, 'USD', 'approved', now() FROM generate_series(1, 10000) i;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id)
  SELECT md5('s' || i)::uuid, md5('u' || i)::uuid, md5('o' || i)::uuid, 50, 'USD', 'active', 'fake', 'sub-many-' || i FROM generate_series(1, 10000) i;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, period_start, invoice_no)
  SELECT md5('s' || i)::uuid, md5('u' || i)::uuid, 50, 'USD', 'paid', 'fake', 'many-' || i || '-' || m, now() - make_interval(months => m),
         pg_temp.month(m), 'MANY-' || i || '-' || m FROM generate_series(1, 10000) i, generate_series(1, 4) m;
  INSERT INTO public.sponsorship_billing (sponsorship_id, provider, provider_status, provider_status_at, next_charge_on)
  SELECT md5('s' || i)::uuid, 'fake', 'active', now(), now() + make_interval(days => i % 30, hours => 1) FROM generate_series(1, 10000) i;
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by, frozen_at)
  SELECT md5('o' || i)::uuid, 'سببٌ لا يُعرض', 'review', pg_temp.who('officer'), now() - interval '40 days' FROM generate_series(1, 300) i;
  INSERT INTO public.payment_settlements (payment_id, evidence, currency, gross, fee, settled_on, payout_ref, file_hash, recorded_by)
  SELECT p.id, 'provider', p.currency, p.amount, 0, p.paid_at::date, 'PO-1', repeat('b',64), pg_temp.who('finance') FROM public.sponsorship_payments p WHERE p.provider_payment_id LIKE 'many-%';
  INSERT INTO public.transfer_batches (id, setting_id, country_code, org_id, currency, month, prepared_by, editors, created_at, status, submitted_by, submitted_at, lines_hash, total, fee_total, authorised_by, authorised_at, bank_ref, bank_amount, transferred_on, recorded_at, received_on, received_amount, received_currency, received_by, closed_at, received_at)
  SELECT md5('b'||m)::uuid, t.id, 'LK', _org, 'USD', pg_temp.month(m), t.preparers[1], t.preparers, now(), 'recorded', t.preparers[1], now(), repeat('0',64), 500000, 0, t.approvers[1], now(), 'PB-'||m, 500000, current_date, now(), current_date, 500000, 'USD', pg_temp.who('owner'), now(), now()
    FROM public.transfer_settings t, generate_series(2,4) m WHERE t.org_id = _org AND t.status = 'active';
  ANALYZE public.sponsorship_payments;
  INSERT INTO public.disbursements (id, batch_id, org_id, orphan_id, sponsorship_id, payment_id, amount, currency, period_start, period_end, reference, created_by, created_at, transferred_on, status)
  SELECT md5('d'||i||'-'||m)::uuid, md5('b'||m)::uuid, _org, md5('o'||i)::uuid, md5('s'||i)::uuid, p.id, 50, 'USD', p.period_start, p.period_start, 'PB-'||m, pg_temp.who('approver'), now(), current_date, 'transferred'
    FROM generate_series(301,10000) i CROSS JOIN generate_series(2,4) m JOIN public.sponsorship_payments p ON p.provider_payment_id = 'many-'||i||'-'||m;
  ANALYZE public.disbursements;
  INSERT INTO public.transfer_batch_lines (batch_id, line_no, payment_id, settlement_id, sponsorship_id, orphan_id, month, paid, refunded, fee, sent_amount, currency, disbursement_id)
  SELECT d.batch_id, row_number() OVER (PARTITION BY d.batch_id ORDER BY d.id), d.payment_id, z.id, d.sponsorship_id, d.orphan_id, d.period_start, 50, 0, 0, 50, 'USD', d.id FROM public.disbursements d JOIN public.payment_settlements z ON z.payment_id = d.payment_id;
  SET LOCAL session_replication_role = origin;
  ANALYZE public.sponsorships; ANALYZE public.sponsorship_payments; ANALYZE public.orphans; ANALYZE public.orphan_freezes; ANALYZE public.transfer_batch_lines;
  ANALYZE public.payment_settlements; ANALYZE public.transfer_batches;
  FOR _r IN SELECT * FROM (VALUES
      ('ما مضت مهلته', 'SELECT count(*) FROM public.transfer_unbatched()', '300', 1000),
      ('تنبيهه', 'SELECT public.transfer_unbatched_alerts_tick()', '1', 1000),
      ('قرار المحتجز', 'SELECT public.charge_held_month_tick()->>''raised''', '300', 1500),
      ('أماكن كفالةٍ واحدة', format('SELECT count(*) FROM public.payment_places(NULL, NULL, ARRAY[%L::uuid])', md5('s77')), '4', 300),
      ('مرشّحو الجهة', format('SELECT count(*) FROM public.transfer_candidates(%L, %L, %L, %L)', 'LK', _org, 'USD', pg_temp.month(0)), '10900', 3000)) v(what, q, want, ms) LOOP
    _t := clock_timestamp(); EXECUTE _r.q INTO _n; _ms := round(extract(epoch FROM clock_timestamp() - _t) * 1000);
    PERFORM pg_temp.is(_r.what, _n, _r.want); _all := _all || ' ' || _r.what || ' ' || _ms || ' م.ث،';
    IF _ms > _r.ms THEN RAISE EXCEPTION 'FAIL — MP-08: % في % ملّي ثانية، والحدّ %', _r.what, _ms, _r.ms; END IF;
  END LOOP;
  RAISE NOTICE 'PASS MP-08 الدور سريعٌ بعشرة آلاف كفالة:%', rtrim(_all, '،');
END $$;
ROLLBACK TO mp;

-- MP-28 ما يُسلَّم لأسرةٍ لا يأكل نصيب أخرى، حيثما عُرفت الأنصبة: وصل كاملاً، أو بعملةٍ أخرى. وتحويلٌ فيه صفٌّ أخذ أكثر من
-- نصيبه قبل أن تُعرف له طريقٌ يُغلق بها: يقتسم الباقون ما بقي، ولا يُكتب إلا ما سُلّم.
DO $$
DECLARE _b UUID; _d UUID; _e UUID; _s UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 50, _t - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _s := pg_temp.sponsor(2, 50, _t - 45, 'fake', 'sponsor2'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _b := pg_temp.send('REF-MP28'); _d := pg_temp.row_for(_b, 1); _e := pg_temp.row_for(_b, 2);
  BEGIN
    PERFORM pg_temp.want('وصل كاملاً', 'owner', format('org_batch_received(%L, %L, 100, %L)', _b, _t, 'USD'), 'ok');
    PERFORM pg_temp.want('أكثرُ ممّا وصل', 'owner', pg_temp.hand(_d, 100.01, pg_temp.upload(_d)), 'over_received');
    PERFORM pg_temp.want('نصيبها', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d)), 'ok');
    PERFORM pg_temp.want('ونصيب الأخرى', 'owner', pg_temp.hand(_e, 50, pg_temp.upload(_e)), 'ok');
    PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
    PERFORM pg_temp.seen(_e); PERFORM pg_temp.is('فأُغلق', pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _e))->>'closed', 'true');
    RAISE EXCEPTION 'undo' USING ERRCODE = 'MP028';
  EXCEPTION WHEN SQLSTATE 'MP028' THEN NULL; END;
  -- وصل بعملةٍ لا سعر لها عندنا، وسُلّم لأسرةٍ قبل أن يُقبل أكثرُ من نصيبها. قُبل: للثانية ما بقي.
  BEGIN
    PERFORM pg_temp.want('وصل بعملةٍ أخرى', 'owner', format('org_batch_received(%L, %L, 31001, %L)', _b, _t, 'LKR'), 'ok');
    PERFORM pg_temp.want('16000 لأسرة', 'owner', pg_temp.hand(_d, 16000, pg_temp.upload(_d), 'LKR'), 'ok');
    PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
    PERFORM pg_temp.is('للثانية ما بقي', (SELECT string_agg(public.transfer_row_due(x)::text, ' ') FROM unnest(ARRAY[_d, _e]) x), '15500.00 15001.00');
    PERFORM pg_temp.want('ولا أكثر منه', 'owner', pg_temp.hand(_e, 15002, pg_temp.upload(_e), 'LKR'), 'over_received');
    PERFORM pg_temp.want('ما بقي', 'owner', pg_temp.hand(_e, 15001, pg_temp.upload(_e), 'LKR'), 'ok');
    PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
    PERFORM pg_temp.seen(_e); PERFORM pg_temp.is('فأُغلق', pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _e))->>'closed', 'true');
    RAISE EXCEPTION 'undo' USING ERRCODE = 'MP028';
  EXCEPTION WHEN SQLSTATE 'MP028' THEN NULL; END;
  -- وعُرفت الأنصبة قبل التسليم: باقي التقريب وحده يزيد لأسرة، ونصيبُ الأخرى كما هو.
  PERFORM pg_temp.want('وصل بعملةٍ أخرى', 'owner', format('org_batch_received(%L, %L, 31001, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.is('أكثر من نصيبها والباقي يُكتب ويُسأل عنه', pg_temp.as_user('owner', pg_temp.hand(_d, 15502, pg_temp.upload(_d), 'LKR'))->>'waits', 'over');
  PERFORM pg_temp.want('نصيبها والروبية الباقية', 'owner', pg_temp.hand(_d, 15501, pg_temp.upload(_d), 'LKR'), 'ok');
  PERFORM pg_temp.is('ونصيب الأخرى كما هو', public.transfer_row_due(_e)::text, '15500.00');
  RAISE NOTICE 'PASS MP-28 ما يُسلَّم لأسرةٍ لا يأكل نصيب أخرى، ولمن سبق طريقٌ يُغلق بها';
END $$;
ROLLBACK TO mp;

-- MP-29 ما عاد يُكتب كما في كشف البنك بكسره، ويتّفق عليه كلّ قارئ. والباقي رقمٌ واحد عند الجهة وعند المدير وفي ما يُسجَّل.
DO $$
DECLARE _b UUID; _d UUID; _e UUID; _s UUID; _j JSONB; _t DATE := public.transfer_today();
        _back TEXT := 'transfer_return_propose(%L, %L, %L, %s, ''لم تُوجد الأسرة'')';
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  _s := pg_temp.sponsor(1, 15072.33, _t - 45, 'fake', 'sponsor', 'LKR'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _s := pg_temp.sponsor(2, 9000.50, _t - 45, 'fake', 'sponsor2', 'LKR'); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  _b := pg_temp.send('REF-MP29', 'LKR'); _d := pg_temp.row_for(_b, 1); _e := pg_temp.row_for(_b, 2);
  PERFORM pg_temp.want('وصل كاملاً', 'owner', format('org_batch_received(%L, %L, 24072.83, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.is('يُسلَّم في اليد', public.transfer_row_due(_d) || ' ' || public.transfer_row_due(_e), '15072.00 9000.00');
  PERFORM pg_temp.want('أكثر ممّا أُرسل له', 'approver', format(_back, _d, _t, 'BK-29', 15072.34), 'bad_amount');
  PERFORM pg_temp.want('وثلاثة كسورٍ ليست لروبية', 'approver', format(_back, _d, _t, 'BK-29', 15072.325), 'bad_amount');
  _j := pg_temp.as_user('approver', format(_back, _d, _t, 'BK-29', 15072.33)); PERFORM pg_temp.is('كما في الكشف', _j->>'ok', 'true');
  PERFORM pg_temp.want('ولا يأخذ غيرُه كسرَه', 'owner', pg_temp.hand(_e, 9000.51, pg_temp.upload(_e), 'LKR'), 'over_received');
  PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('ويتّفق القارئان', (SELECT x.came_back::text FROM public.sponsorship_balance() x WHERE x.currency = 'LKR') || ' '
    || (SELECT x.free::text FROM public.payment_places('LK') x WHERE x.orphan_id = pg_temp.child(1)), '15072.33 15072.33');
  -- ودينارٌ مقسومٌ إلى ألف: يُكتب بثلاثة كسوره، ونصيبُ الأسرة بعشرة مليمات.
  PERFORM pg_temp.is('وحدةُ النقد', (SELECT string_agg(c || ' ' || public.cash_unit(c) || ' ' || public.money_scale(c), '، ' ORDER BY o)
     FROM unnest(ARRAY['TND', 'LYD', 'MAD', 'JOD', 'USD', 'LKR', 'XOF', 'XYZ']) WITH ORDINALITY q(c, o)), 'TND 0.01 3، LYD 0.05 3، MAD 0.10 2، JOD 0.01 3، USD 0.01 2، LKR 1 2، XOF 1 2، XYZ 1 2');
  RAISE NOTICE 'PASS MP-29 ما عاد يُكتب كما في كشف البنك، ويتّفق عليه القارئون';
END $$;
ROLLBACK TO mp;

-- MP-30 باقي الجهة رقمٌ واحد: ما تطلبه شاشتها هو ما تقوله شاشة المدير وما يُسجَّل باسمه، وليس فيه باقي التقريب.
DO $$
DECLARE _b UUID; _r UUID[]; _s UUID; _j JSONB; _t DATE := public.transfer_today(); _n INTEGER; _said TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  FOR _n IN 1..3 LOOP _s := pg_temp.sponsor(_n, (ARRAY[50, 50, 33.33])[_n], _t - 45, 'fake', CASE _n WHEN 2 THEN 'sponsor2' ELSE 'sponsor' END); PERFORM pg_temp.settle(pg_temp.first_of(_s)); END LOOP;
  _b := pg_temp.send('REF-MP30'); _r := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2), pg_temp.row_for(_b, 3)];
  PERFORM pg_temp.want('وصل مئة', 'owner', format('org_batch_received(%L, %L, 100, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 37.50, %L)', _r[1], _t, 'BK-MP30', 'لم تُوجد الأسرة'));
  PERFORM pg_temp.want('عاد نصيبُ الأوّل', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('ثم وصل عشرون', 'owner', format('org_batch_received(%L, %L, 120, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  FOR _n IN 2..3 LOOP
    PERFORM pg_temp.want('نصيبها', 'owner', pg_temp.hand(_r[_n], public.transfer_row_due(_r[_n]), pg_temp.upload(_r[_n])), 'ok');
    PERFORM pg_temp.seen(_r[_n]); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _r[_n]), 'ok');
  END LOOP;
  SELECT concat_ws(' ', x->>'undistributed', x->>'leftover', pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'account'->>'leftover') INTO _said
    FROM jsonb_array_elements(pg_temp.as_user('owner', 'org_transfer_batches()')->'batches') x WHERE x->>'id' = _b::text;
  PERFORM pg_temp.is('عند الجهة، وما يُطلب، وما يراه المدير', _said, '7.51 7.50 7.50');
  PERFORM pg_temp.is('والسنتُ مسمّىً قبل أن يعود الباقي', (SELECT x.remainder::text FROM public.transfer_batch_balance(_b) x), '0.01');
  _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BK-MP30B', 'أعادت الجهة ما بقي'));
  PERFORM pg_temp.is('وما يُسجَّل', _j->>'amount', '7.50');
  PERFORM pg_temp.is('فأُغلق', pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'))->>'closed', 'true');
  PERFORM pg_temp.is('والسنتُ باقي التقريب، مسمّىً', (SELECT x.remainder || ' ' || x.leftover FROM public.transfer_batch_balance(_b) x), '0.01 0.00');
  RAISE NOTICE 'PASS MP-30 باقي الجهة رقمٌ واحد على الشاشتين وفي السجلّ';
END $$;
ROLLBACK TO mp;
-- ومن لم يُسلَّم له، ومن سُلّم له أقلُّ من نصيبه، ومن تنتظر أسرتُه: نصيبُه ليس باقياً. و62,000 على ثلاثة: 20,666 لكلٍّ، والاثنتان لا تُطلبان.
DO $$
DECLARE _b UUID; _r UUID[]; _s UUID; _t DATE := public.transfer_today(); _n INTEGER; _left TEXT := 'SELECT x.undistributed || '' '' || x.leftover || '' '' || x.remainder FROM public.transfer_batch_balance($1) x'; _said TEXT;
BEGIN
  PERFORM pg_temp.setting(pg_temp.org_a(), pg_temp.month(3));
  FOR _n IN 1..3 LOOP _s := pg_temp.sponsor(_n, 68.90, _t - 45, 'fake', CASE _n WHEN 2 THEN 'sponsor2' ELSE 'sponsor' END); PERFORM pg_temp.settle(pg_temp.first_of(_s)); END LOOP;
  _b := pg_temp.send('REF-MP30C'); _r := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2), pg_temp.row_for(_b, 3)];
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 62000, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  EXECUTE _left INTO _said USING _b; PERFORM pg_temp.is('لم يُسلَّم شيء: لا يُطلب شيء', _said, '62000.00 0.00 0');
  PERFORM pg_temp.want('الأوّل', 'owner', pg_temp.hand(_r[1], 20666, pg_temp.upload(_r[1]), 'LKR'), 'ok');
  PERFORM pg_temp.want('الثاني أقلّ من نصيبه', 'owner', pg_temp.hand(_r[2], 20000, pg_temp.upload(_r[2]), 'LKR'), 'ok');
  EXECUTE _left INTO _said USING _b; PERFORM pg_temp.is('ستّمئةٍ وستٌّ وستون لأسرتها لا تُطلب', _said, '21334.00 0.00 0');
  PERFORM pg_temp.want('ثم كاملاً', 'owner', pg_temp.hand(_r[2], 20666, pg_temp.upload(_r[2]), 'LKR'), 'ok');
  FOR _n IN 1..2 LOOP PERFORM pg_temp.seen(_r[_n]); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _r[_n]), 'ok'); END LOOP;
  PERFORM pg_temp.want('الثالث لم يُوصل إليه', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _r[3], 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('يُحفظ له', 'confirmer', format('transfer_family_wait(%L, %L)', _r[3], 'لم يُوصل إلى أسرته'), 'ok');
  EXECUTE _left INTO _said USING _b; PERFORM pg_temp.is('ونصيبُه محفوظ، والاثنتان باقي التقريب', _said, '20668.00 0.00 2.00');
  RAISE NOTICE 'PASS MP-30ب نصيبُ من لم يكتمل تسليمُه وباقي التقريب لا يُطلبان من الجهة';
END $$;
ROLLBACK TO mp;

-- MP-31 شهران دُفعا ثم انتقل الطفل، ونُبّه على تأخّرهما، ثم فُعّل إعدادُ جهته الجديدة فصار السؤال لمديرٍ: كان يُقال لا أحد. الآن
-- خطوةٌ على «اليوم» لمن يستطيع أن يجيب، وإشعارٌ مرّةً واحدة لكلّ شهر، وتغيب الخطوة حين يُقال فيه.
DO $$
DECLARE _s UUID; _p1 UUID; _p2 UUID; _n TEXT := $q$SELECT count(DISTINCT user_id) || ' ' || count(*) || ' ' || bool_or(body LIKE '%طفل الاختبار%' OR body ~ '100|50') FROM public.notifications WHERE entity = 'transfer_moved'$q$; _t TEXT;
  _turn TEXT := $q$(SELECT string_agg(concat_ws(' ', x->>'org', x->>'country', x->>'currency', x->>'total', x->>'count'), ' | ') FROM jsonb_array_elements(pg_temp.as_user(%L, 'transfer_turns()')->'turns') x WHERE x->>'turn' = 'moved')$q$;
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin'), (pg_temp.who('stranger'), 'admin') ON CONFLICT DO NOTHING;
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 80); _p1 := pg_temp.first_of(_s); _p2 := pg_temp.renew(_s, 50, public.transfer_today() - 45);
  PERFORM pg_temp.settle(_p1), pg_temp.settle(_p2);
  PERFORM pg_temp.move(1, pg_temp.org_c());
  PERFORM public.transfer_unbatched_alerts_tick(50);
  EXECUTE 'SELECT ' || format(_turn, 'plain') INTO _t; PERFORM pg_temp.is('جهته بلا إعداد: لا سؤال بعد', _t, NULL);
  PERFORM pg_temp.is('إعداد الثانية', pg_temp.setting(pg_temp.org_c(), pg_temp.month(0))->>'ok', 'true');
  EXECUTE 'SELECT ' || format(_turn, 'plain') INTO _t; PERFORM pg_temp.is('خطوةٌ تنتظر المدير', _t, 'دار ثانية LK USD 100.00 2');
  EXECUTE 'SELECT ' || format(_turn, 'owner') INTO _t; PERFORM pg_temp.is('لا صاحبَ الجهة الأولى', _t, NULL);
  EXECUTE 'SELECT ' || format(_turn, 'stranger') INTO _t; PERFORM pg_temp.is('ولا صاحبَ الثانية', _t, NULL);
  EXECUTE 'SELECT ' || format(_turn, 'preparer') INTO _t; PERFORM pg_temp.is('ولا فريقَ الدولة: لا يجيب إلا مدير', _t, NULL);
  PERFORM pg_temp.is('يُقال مرّةً لدولةٍ واحدة', public.transfer_unbatched_alerts_tick(50)::text, '1');
  EXECUTE _n INTO _t;
  PERFORM pg_temp.is('لكلّ مديرٍ يستطيع أن يجيب، بلا مبلغٍ ولا اسم', _t, (SELECT count(DISTINCT r.user_id) FROM public.user_roles r WHERE r.role = 'admin' AND r.user_id NOT IN (pg_temp.who('owner'), pg_temp.who('stranger')))
    || ' ' || (SELECT count(DISTINCT r.user_id) FROM public.user_roles r WHERE r.role = 'admin' AND r.user_id NOT IN (pg_temp.who('owner'), pg_temp.who('stranger'))) || ' false');
  PERFORM pg_temp.is('ولا يتكرّر', public.transfer_unbatched_alerts_tick(50)::text, '0');
  PERFORM pg_temp.want('قيل فيهما', 'plain', pg_temp.say(1, ARRAY[_p1, _p2], true), 'ok');
  EXECUTE 'SELECT ' || format(_turn, 'plain') INTO _t; PERFORM pg_temp.is('فغابت الخطوة', _t, NULL);
  PERFORM pg_temp.is('ولا تنبيه', public.transfer_unbatched_alerts_tick(50)::text, '0');
  RAISE NOTICE 'PASS MP-31 أشهرُ من انتقل خطوةٌ تنتظر من يجيب، ويُقال مرّة';
END $$;
ROLLBACK TO mp;

-- MP-31ب كلُّ مديرٍ يملك إحدى الجهتين، فلا أحد يستطيع أن يجيب: كان يُختم «نُبّه عليها» ولم يُنبَّه أحد، ولا خطوةَ عند أحد. الآن
-- يُقال لهم كلّهم، والخطوة تقول إنّ مديراً جديداً يلزم. فإن جاء مديرٌ لا يملك أيّهما صارت خطوتَه وحده.
DO $$
DECLARE _s UUID; _t TEXT; _who TEXT;
  _turn TEXT := $q$(SELECT string_agg(concat_ws(' ', x->>'turn', x->>'org', x->>'currency', x->>'total', x->>'count'), ' | ') FROM jsonb_array_elements(pg_temp.as_user(%L, 'transfer_turns()')->'turns') x WHERE x->>'turn' LIKE 'moved%%')$q$;
BEGIN
  _s := pg_temp.sponsor(1, 50, public.transfer_today() - 45); PERFORM pg_temp.settle(pg_temp.first_of(_s));
  PERFORM pg_temp.move(1, pg_temp.org_c());
  PERFORM public.transfer_unbatched_alerts_tick(50);
  PERFORM pg_temp.is('إعداد الثانية', pg_temp.setting(pg_temp.org_c(), pg_temp.month(0))->>'ok', 'true');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin'), (pg_temp.who('stranger'), 'admin') ON CONFLICT DO NOTHING;
  DELETE FROM public.user_roles WHERE role = 'admin' AND user_id NOT IN (pg_temp.who('owner'), pg_temp.who('stranger'));
  DELETE FROM public.notifications;
  FOREACH _who IN ARRAY ARRAY['owner', 'stranger'] LOOP
    EXECUTE 'SELECT ' || format(_turn, _who) INTO _t; PERFORM pg_temp.is('الخطوة تقول إنه لا أحد يجيب', _t, 'moved_nobody دار ثانية USD 50.00 1');
    PERFORM pg_temp.want('وجوابُه مرفوض', _who, pg_temp.say(1, ARRAY[pg_temp.first_of(_s)], true), 'person_is_org');
  END LOOP;
  PERFORM pg_temp.is('التنبيه', public.transfer_unbatched_alerts_tick(50)::text, '1');
  PERFORM pg_temp.is('وصل المديرين كلّهم', (SELECT count(DISTINCT user_id) || ' ' || count(*) FROM public.notifications WHERE entity = 'transfer_moved'), '2 2');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('plain'), 'admin');
  EXECUTE 'SELECT ' || format(_turn, 'plain') INTO _t; PERFORM pg_temp.is('مديرٌ جديد: خطوتُه', _t, 'moved دار ثانية USD 50.00 1');
  EXECUTE 'SELECT ' || format(_turn, 'owner') INTO _t; PERFORM pg_temp.is('ولا خطوة لصاحب الجهة', _t, NULL);
  PERFORM pg_temp.want('ويجيب', 'plain', pg_temp.say(1, ARRAY[pg_temp.first_of(_s)], true), 'ok');
  RAISE NOTICE 'PASS MP-31ب لا أحد يستطيع أن يجيب: يُقال للمديرين كلّهم، والخطوة تطلب مديراً جديداً';
END $$;
ROLLBACK TO mp;

-- MP-23 سنةٌ من خمسة آلاف كفالةٍ لثلاثة آلاف كافل، فيها ما رُدّ وما نُوزع وما تعثّر، ولم يُفتح تحويلٌ بعد: ما تفتحه الإدارة
-- كلّ يومٍ لا يطول. كانت النظرة العامّة خمس ثوانٍ: خطّةٌ واحدة لكلّ سؤالٍ مرّت على الكفالات مع كلّ دفعة.
DO $$
DECLARE _org UUID := pg_temp.org_a(); _t TIMESTAMPTZ; _r RECORD; _j JSONB; _ms NUMERIC; _all TEXT := '';
BEGIN
  SET LOCAL session_replication_role = replica;
  INSERT INTO auth.users (id, email) SELECT md5('u' || i)::uuid, 'year' || i || '@example.test' FROM generate_series(1, 3000) i;
  INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
  SELECT md5('o' || i)::uuid, 'YEAR-' || i, 'طفل', _org, 'LK', 'LK', 200, 'USD', 'approved', now() FROM generate_series(1, 4500) i;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, end_reason, ended_at)
  SELECT md5('s' || i)::uuid, md5('u' || (1 + i % 3000))::uuid, md5('o' || (1 + (i * 7) % 4500))::uuid, 50, 'USD', CASE WHEN i % 10 = 1 THEN 'cancelled' ELSE 'active' END::public.sponsorship_status,
         'fake', 'sub-year-' || i, CASE WHEN i % 10 = 1 THEN 'sponsor_cancelled' END, CASE WHEN i % 10 = 1 THEN now() END FROM generate_series(1, 5000) i;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, period_start, invoice_no, refunded_amount)
  SELECT md5('s' || i)::uuid, md5('u' || (1 + i % 3000))::uuid, 50, 'USD', CASE (i * 13 + m) % 50 WHEN 0 THEN 'refunded' WHEN 1 THEN 'failed' WHEN 2 THEN 'disputed' ELSE 'paid' END::public.payment_status,
         'fake', 'year-' || i || '-' || m, now() - make_interval(months => m), pg_temp.month(m), 'YEAR-' || i || '-' || m, CASE (i * 13 + m) % 50 WHEN 0 THEN 50 WHEN 3 THEN 10 ELSE 0 END
    FROM generate_series(1, 5000) i, generate_series(1, 12) m;
  -- وغادر مئتان، ولكلٍّ بندُ خروجه: الصندوق يقول ما بقي من مال كلٍّ منهم.
  INSERT INTO public.money_issues (kind, orphan_id, detail) SELECT 'child_exit', md5('o' || i)::uuid, '{"reason":"other","ended":1}' FROM generate_series(1, 200) i;
  SET LOCAL session_replication_role = origin;
  ANALYZE public.sponsorships; ANALYZE public.sponsorship_payments; ANALYZE public.orphans;
  FOR _r IN SELECT * FROM (VALUES ('صندوق القرارات', 'admin_decision_inbox()', 2000), ('النظرة العامّة', 'admin_overview()', 3000), ('ملخّص الأسبوع', 'admin_weekly_summary()', 3000), ('قائمة الكفلاء', 'admin_list(''sponsors'', NULL, 100, 0)', 2000)) v(what, q, ms) LOOP
    _t := clock_timestamp(); _j := pg_temp.as_user('plain', _r.q); _ms := round(extract(epoch FROM clock_timestamp() - _t) * 1000);
    _all := _all || ' ' || _r.what || ' ' || _ms || ' م.ث،';
    IF _ms > _r.ms THEN RAISE EXCEPTION 'FAIL — MP-23: % في % ملّي ثانية، والحدّ %', _r.what, _ms, _r.ms; END IF;
  END LOOP;
  RAISE NOTICE 'PASS MP-23 ما تفتحه الإدارة سريعٌ بسنةٍ من خمسة آلاف كفالة:%', rtrim(_all, '،');
END $$;
ROLLBACK;
