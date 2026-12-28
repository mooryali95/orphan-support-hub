-- =====================================================================
-- ما لا يُقال لأحد، وضيفٌ يحفظ طفله — إثبات (20261230430000)
-- =====================================================================
-- SL-1 ضيفٌ دفع أوّل شهر، وعلى ملفّ طفله مانعٌ ساعةَ الربط: جوابٌ واحد لكلّ مانع، والطفل له.
-- SL-2 طفلٌ عليه إيقافُ حماية لا يخرج بلا مسؤول حماية، ولا يعرف صاحب الجهة لماذا رُفض طلبه.
-- SL-3 من جمّد لا يُستخرج من بصمة سطره.
-- SL-4 مفتاحٌ خارجي لا يعرف أن ملفّاً مجمَّد، وما أرسله يُقيَّم بعد رفع التجميد.
-- SL-5 لا أحد يقدّر عدد البلاغات ولا الملفّات المجمَّدة.
-- SL-6 مواعيد التذاكر لوقتٍ لا يُحسب، والدولة برمزها في المقاييس والتحليلات.
-- SL-7 قائمةٌ تُقرأ مرّتين بترتيبٍ واحد.
-- SL-8 من كتب من /contact وحده يُعثر عليه ويُعرض، والعنوان الواحد معلَّم بلا دمج، والبلاغ وحده لا يُعثر عليه.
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
   $q$ UPDATE public.transfer_exclusions SET lifted_at = now(), lifted_by = pg_temp.who('decider'), lift_reason = 'الكشف سليم' WHERE orphan_id = pg_temp.child(1) $q$),
  ('حجز على الجهة', $q$ INSERT INTO public.transfer_exclusions (org_id, reason, note, created_by) VALUES (pg_temp.org_a(), 'amount', 'نراجع سطراً', pg_temp.who('approver')) $q$,
   $q$ UPDATE public.transfer_exclusions SET lifted_at = now(), lifted_by = pg_temp.who('decider'), lift_reason = 'الكشف سليم' WHERE org_id = pg_temp.org_a() $q$),
  ('ملفٌّ أُعيد إلى المراجعة', $q$ UPDATE public.orphans SET status = 'submitted' WHERE id = pg_temp.child(1) $q$,
   $q$ UPDATE public.orphans SET status = 'approved' WHERE id = pg_temp.child(1) $q$),
  ('طوارئ في بلده', $q$ UPDATE public.countries SET status = 'emergency' WHERE code = 'LK' $q$,
   $q$ UPDATE public.countries SET status = 'active' WHERE code = 'LK' $q$);

-- ما يراه صاحب الحساب بعد خطوة، بلا معرّفاتٍ ولا أوقات: جوابُ الربط وحالُ كفالته وكلّ إشعارٍ وصله.
CREATE FUNCTION pg_temp.seen_by(_user UUID, _answer JSONB) RETURNS text LANGUAGE sql AS $$
  SELECT regexp_replace(concat_ws(' | ', _answer->>'ok', _answer->>'code',
    (SELECT string_agg(concat_ws('/', s.type, s.status, s.end_reason, s.provider_subscription_id, s.amount, s.currency), ',' ORDER BY s.type, s.status)
       FROM public.sponsorships s WHERE s.sponsor_id = _user),
    (SELECT concat_ws('/', g.status, g.sub_stop_state, g.reserved_until > now(), g.pledge_id IS NULL) FROM public.guest_supports g WHERE g.claimed_by = _user),
    (SELECT string_agg(concat_ws('/', n.kind, n.entity, n.title, n.body), ',' ORDER BY n.kind, n.entity, n.title) FROM public.notifications n WHERE n.user_id = _user),
    pg_temp.as_user('sponsor', 'my_giving_state()')::text),
    '[0-9a-f]{8}-[0-9a-f-]{27}', 'م', 'g') $$;

-- من الدفع إلى نهاية المدّة على طفلٍ عليه `_cause`، ثم يُتراجع عن كلّ شيء. يعيد ما رآه الكافل في كلّ خطوة.
CREATE FUNCTION pg_temp.guest_story(_cause sl_causes, _road TEXT, _lifted BOOLEAN) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _g UUID; _j JSONB; _b JSONB; _out TEXT; _me UUID := pg_temp.who('sponsor'); _h TEXT := repeat('a', 64); _sp UUID;
BEGIN
  UPDATE auth.users SET email = CASE _road WHEN 'cross' THEN 'tw-home@example.test' ELSE 'tw-sponsor@example.test' END WHERE id = _me;
  _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', _h, NULL, 'SA', 'explicit');
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sl' WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'co-sl', 'pay-sl', 'cus', 'sub-sl', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
  EXECUTE _cause.put;
  IF _cause.name <> 'طوارئ في بلده' AND _cause.name NOT LIKE 'ملفٌّ%' AND public.golden_accepts_new_support(pg_temp.child(1)) THEN
    RAISE EXCEPTION 'FAIL — «%» لا يمنع مالاً جديداً، فلا يفحص شيئاً', _cause.name; END IF;
  IF _road = 'cross' THEN
    _b := public.guest_claim_proof_begin(_h, _me);
    _j := pg_temp.as_user('sponsor', format('claim_guest_support_cross(%L, %L, true)', _h, _b->>'pin'));
  ELSE
    _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _h));
  END IF;
  _sp := (_j->>'sponsorship_id')::uuid;
  PERFORM pg_temp.is(_cause.name || ' / ' || _road || ': الجواب', _j->>'code', 'resume_needed');
  _out := pg_temp.seen_by(_me, _j);
  -- الاستثناء لهذا الربط وحده: لا مال جديد بعده.
  IF NULLIF(current_setting('kahatayn.claim_under_hold', true), '') IS NOT NULL THEN RAISE EXCEPTION 'FAIL — الاستثناء بقي بعد الربط'; END IF;
  IF _lifted THEN EXECUTE _cause.lift; END IF;
  -- الطفل محفوظٌ له حتى نهاية المدّة: لا يأخذه غيره ولو رُفع المانع.
  IF public.guest_child_free(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — «%»: الطفل متاحٌ لغيره وهو محفوظ', _cause.name; END IF;
  PERFORM public.guest_release_lapsed_resumes(50);
  _out := _out || E'\n' || pg_temp.seen_by(_me, _j);
  UPDATE public.guest_supports SET reserved_until = now() - interval '1 minute' WHERE id = _g;
  PERFORM public.guest_release_lapsed_resumes(50);
  PERFORM pg_temp.is(_cause.name || ': انتهت المدّة', (SELECT status || '/' || end_reason FROM public.sponsorships WHERE id = _sp), 'cancelled/not_resumed');
  _out := _out || E'\n' || pg_temp.seen_by(_me, _j);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = _out;
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM;
END $$;

DO $$
DECLARE _c sl_causes; _road TEXT; _lift BOOLEAN; _first TEXT; _now TEXT; _n INTEGER := 0;
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  FOREACH _road IN ARRAY ARRAY['same', 'cross'] LOOP
    _first := NULL;
    FOR _c IN SELECT * FROM sl_causes ORDER BY name LOOP
      FOREACH _lift IN ARRAY ARRAY[true, false] LOOP
        _now := pg_temp.guest_story(_c, _road, _lift);
        _first := COALESCE(_first, _now); _n := _n + 1;
        IF _now IS DISTINCT FROM _first THEN
          RAISE EXCEPTION 'FAIL — ما يقرؤه الكافل يفرّق بين الموانع، «%» (%، رُفع %): %  ||  %', _c.name, _road, _lift, _now, _first; END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  IF _first ~ 'متاح|يبقى دعماً' THEN RAISE EXCEPTION 'FAIL — نهاية المدّة تقول عن الطفل ما قد لا يصحّ: %', _first; END IF;
  RAISE NOTICE 'PASS — SL-1: % ربطاً تحت تسعة موانع، والجواب والحروف واحدة، والطفل محفوظٌ حتى نهاية المدّة', _n;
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

-- من كفل الطفل نفسه بدفعةٍ واحدة ثم دفع أوّل شهرٍ ضيفاً: تكتمل كفالته الأولى ويبقى مالُها حيث هو، ويجد طفله.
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
      PERFORM set_config('kahatayn.paid_guest_claim', '', true);
      _before := (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay);
      IF _held THEN INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(1), 'سبب', pg_temp.who('officer'));
        _before := (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay); END IF;
      _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)));
      PERFORM pg_temp.is('دفعةٌ واحدة ثم شهريّ', _j->>'code', CASE WHEN _held THEN 'resume_needed' ELSE 'claimed_child' END);
      PERFORM pg_temp.is('كفالتُه الأولى تمّت', (SELECT status || '/' || COALESCE(end_reason, 'بلا سبب') FROM public.sponsorships WHERE id = _one), 'completed/بلا سبب');
      PERFORM pg_temp.is('ومالُها حيث كان', (SELECT concat_ws('/', p.paid, p.free, p.sent, p.promised, p.place, p.reason) FROM public.payment_places(NULL, NULL, ARRAY[_one]) p WHERE p.source_id = _pay), _before);
      PERFORM public.charge_held_month_tick();
      IF EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _one) THEN RAISE EXCEPTION 'FAIL — كفالةٌ اكتملت فتحت سؤالاً لمدير'; END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END LOOP;
  RAISE NOTICE 'PASS — SL-1: الربط يُتمّ كفالة صاحبه بدفعةٍ واحدة ولا يتعثّر بها';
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
DECLARE _j JSONB; _seen TEXT := ''; _k INTEGER; _x RECORD; _sql TEXT;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  PERFORM pg_temp.want('يجمّد', 'officer', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'سبب', 'safeguarding'), 'ok');
  -- مديرٌ لم يفعّل العامل الثاني بعد: محاولتُه سطرٌ يُحجب فاعله.
  INSERT INTO tw_people VALUES ('weak', pg_temp.tf_user('tw-weak@example.test', true, false));
  PERFORM pg_temp.want('محاولةٌ بلا عاملٍ ثانٍ', 'weak', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('يرفع', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok');
  PERFORM pg_temp.want('ومديرٌ عادي يجمّد لوثائق', 'plain', format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'سبب', 'documents'), 'ok');
  -- كلّ ما يصل المدير العادي وفيه بصمة: القائمة والتحقّق وقراءة الجدول نفسه.
  _seen := concat(pg_temp.as_user('plain', 'admin_integrity_queue()'), pg_temp.as_user('plain', 'integrity_verify()'));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated;
  FOREACH _sql IN ARRAY ARRAY['SELECT string_agg(to_jsonb(l)::text, '' '') FROM public.integrity_log l', 'SELECT string_agg(hash, '' '') FROM public.integrity_log',
                              'SELECT string_agg(prev_hash, '' '') FROM public.integrity_log'] LOOP
    BEGIN EXECUTE _sql INTO _sql; _seen := _seen || COALESCE(_sql, ''); EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
  SELECT count(*) INTO _k FROM public.integrity_log l WHERE public.freeze_actor_hidden(l.kind, l.detail);
  PERFORM pg_temp.is('ثلاثة أسطرٍ محجوبة الفاعل', _k::text, '3');
  FOR _x IN SELECT l.*, u.user_id AS guess, public.integrity_row_hash(l.prev_hash, l.at, u.user_id, l.kind, l.orphan_id, l.source, l.detail - 'salt') AS try
              FROM public.integrity_log l CROSS JOIN public.user_roles u WHERE u.role = 'admin' AND public.freeze_actor_hidden(l.kind, l.detail) LOOP
    IF position(left(_x.try, 12) IN _seen) > 0 THEN RAISE EXCEPTION 'FAIL — بصمة «%» تكشف فاعلها لمديرٍ يجرّب الأسماء', _x.kind; END IF;
    IF position(left(_x.hash, 12) IN _seen) > 0 THEN RAISE EXCEPTION 'FAIL — بصمة «%» تصل مديراً عادياً', _x.kind; END IF;
    IF position(COALESCE(_x.detail->>'salt', 'لا قيمة') IN _seen) > 0 OR _x.detail->>'salt' IS NULL THEN RAISE EXCEPTION 'FAIL — «%» بلا قيمةٍ عشوائية، أو قيمتُه تصل', _x.kind; END IF;
  END LOOP;
  IF has_function_privilege('authenticated', 'public.integrity_row_hash(text,timestamptz,uuid,text,uuid,text,jsonb)', 'execute') THEN RAISE EXCEPTION 'FAIL — حساب البصمة متاحٌ للعميل'; END IF;
  -- وما ليس مخفيّاً بصمتُه كما كانت، والمسؤول يقرؤها كلّها، والسلسلة سليمة.
  PERFORM pg_temp.is('بصمةٌ لا تُعرض: المخفيّة وحدها', (SELECT string_agg(e->>'kind', ',' ORDER BY (e->>'id')::bigint) FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_integrity_queue()')->'recent') e WHERE e->>'hash' IS NULL),
    'sec_orphan_frozen,sec_mfa_required,sec_orphan_unfrozen');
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
  RAISE NOTICE 'PASS — SL-8: من كتب من النموذج يُعثر عليه مقنّعاً، والعنوان الواحد معلَّم بلا دمج، والبلاغ لا يُعثر عليه';
END $$;
ROLLBACK TO sl;

ROLLBACK;
