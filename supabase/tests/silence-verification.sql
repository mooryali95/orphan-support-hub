-- =====================================================================
-- ما لا يُقال لأحد، وضيفٌ يحفظ طفله — إثبات (20261230430000)
-- =====================================================================
-- SL-1 ضيفٌ دفع أوّل شهر، وعلى ملفّ طفله مانعٌ ساعةَ الربط: جوابٌ واحد لكلّ مانع، والطفل له.
-- SL-2 طفلٌ عليه إيقافُ حماية لا يخرج بلا مسؤول حماية، ولا يعرف صاحب الجهة لماذا رُفض طلبه.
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

ROLLBACK;
