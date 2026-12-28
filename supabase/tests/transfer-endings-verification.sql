-- كلّ تحويلٍ خرج ماله له نهايةٌ صادقة. تقع الأشياء في العالم أوّلاً: يصل المال برسمٍ لا يعرفه أحد، بالدولار أو الروبية أو الدينار،
-- مرّةً أو مرّتين، وتُسلَّم الأسر بأيّ ترتيب، بعضُها قبل أن يصل المال من جيب الجهة. ثم تُكتب بأيّ ترتيب، ويخطئ الناس ويصحّحون، ويتأخّر المدير.
-- وفي الآخر، في كلّ بذرة:
--   E1 التحويل مُغلق، ولم يُعمل فيه إلا ما دُعي إليه صاحبُه: على شاشة الجهة، أو في دور المؤكِّد والمعتمِد والمدير.
--   E2 كلّ مبلغٍ ويومٍ مكتوب هو الذي وقع، وما وصل هو الذي وصل. وما زادته الجهة من جيبها لا يُكتب من مال التحويل، ويُقال لها كم تكتب.
--   E3 لا صفّ بلا نهاية: سُلّم وأُكّد، أو ينتظر أسرته، أو عاد وتُرسل دفعته من جديد. ومن أخذت بعض نصيبها ثم غابت: ما أخذته مُسلَّم، وباقيه عاد
--      أو قُرّر نقصُه أو يُنتظر.
--   E4 ما يقوله `payment_places` و`sponsorship_balance` والكافل هو ما في الجداول.
-- بذرةٌ واحدة: psql -v seed=17 -f …  ومدىً غيره: -v first=5000 -v seeds=600
\set ON_ERROR_STOP on
\pset pager off
SET client_min_messages = notice;
\if :{?seed}
\else
  \set seed 0
\endif
\if :{?seeds}
\else
  \set seeds 40
\endif
\if :{?first}
\else
  \set first 1
\endif
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
SELECT set_config('te.from', CASE WHEN :seed > 0 THEN :seed ELSE :first END::text, true) AS a,
       set_config('te.to', CASE WHEN :seed > 0 THEN :seed ELSE :first + :seeds - 1 END::text, true) AS b \gset te_
SET LOCAL jit = off;
CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS 'SELECT _country IS NOT NULL';
SELECT pg_temp.open_a() IS NOT NULL AS ready;
SELECT pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, %L, %L, %L)', 'USD', q.cur, q.rate, LEAST(public.transfer_today(), current_date), 'نشرة البنك المركزي'))->>'ok' AS rate
  FROM (VALUES ('LKR', 300), ('KWD', 0.307)) q(cur, rate);

-- ما وقع: لكلّ تسليمٍ يومُه ومبلغُه. `here`: ما خرج منه من مال هذا التحويل، حين تزيد الجهة من جيبها. `part`: ترتيبُه كما كُتب.
CREATE TEMP TABLE te_real (id SERIAL PRIMARY KEY, child INT, row UUID, on_day DATE, amount NUMERIC, here NUMERIC, part INT);
CREATE FUNCTION pg_temp.rnd(_n INTEGER) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _k INTEGER := current_setting('te.k')::int + 1;
BEGIN
  PERFORM set_config('te.k', _k::text, true);
  RETURN ((hashtextextended(current_setting('te.seed') || ':' || _k, 7) & 9223372036854775807) % _n)::int;
END $$;
CREATE FUNCTION pg_temp.coin(_cur TEXT) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN _cur = 'LKR' THEN 1 ELSE 0.01 END $$;
CREATE FUNCTION pg_temp.day(_ago INT) RETURNS date LANGUAGE sql STABLE AS $$ SELECT public.transfer_today() - _ago $$;
CREATE FUNCTION pg_temp.code(_j JSONB) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN (_j->>'ok')::boolean THEN 'ok' ELSE COALESCE(_j->>'code', '-') END $$;
CREATE FUNCTION pg_temp.note(_t TEXT) RETURNS void LANGUAGE sql AS $$ SELECT set_config('te.log', current_setting('te.log') || E'\n  ' || _t, true) $$;
CREATE FUNCTION pg_temp.broken(_what TEXT, _more TEXT DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION E'%\n%', _what || ': ' || COALESCE(_more, ''), current_setting('te.log') USING ERRCODE = 'TE001'; END $$;
CREATE FUNCTION pg_temp.does(_who TEXT, _what TEXT, _call TEXT, VARIADIC _fine TEXT[] DEFAULT '{}') RETURNS text LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user(_who, _call); _c TEXT := pg_temp.code(_j);
BEGIN
  PERFORM pg_temp.note(_what || ' ' || _c || CASE WHEN _j ? 'waits' AND _j->>'waits' IS NOT NULL THEN ' ' || (_j->>'waits') ELSE '' END);
  IF _c <> 'ok' AND NOT _c = ANY (_fine) THEN PERFORM pg_temp.broken('رُفض ما لا يُرفض', _who || ' ' || _what || ' ' || _j::text); END IF;
  PERFORM set_config('te.last', _j::text, true); RETURN _c;
END $$;
CREATE FUNCTION pg_temp.turn(_who TEXT, _b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT x->>'turn' FROM jsonb_array_elements(pg_temp.as_user(_who, 'transfer_turns()')->'turns') x WHERE x->>'id' = _b::text), '-') $$;
CREATE FUNCTION pg_temp.screen(_b UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT x FROM jsonb_array_elements(pg_temp.as_user('owner', 'org_transfer_batches()')->'batches') x WHERE x->>'id' = _b::text $$;
CREATE FUNCTION pg_temp.batch_now(_b UUID) RETURNS public.transfer_batches LANGUAGE sql AS $$ SELECT b FROM public.transfer_batches b WHERE b.id = _b $$;

-- كلّ قرارٍ على مبلغٍ يحمل ما على شاشة صاحبه كما تحسبه الشاشة: القبول ببصمته، والتأكيد بما سُلّم ويومه، والنقص والباقي بما يُطلب.
CREATE FUNCTION pg_temp.sees(_who TEXT, _b UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.as_user(_who, format('transfer_batch_screen(%L)', _b)) $$;
CREATE FUNCTION pg_temp.line(_j JSONB, _row UUID) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT q->'row' FROM jsonb_array_elements(_j->'lines') q WHERE q->'row'->>'id' = _row::text $$;
CREATE FUNCTION pg_temp.gap(_j JSONB) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN (_j->'account'->>'leftover')::numeric > 0 THEN (_j->'account'->>'leftover')::numeric ELSE (_j->'account'->>'before_gap')::numeric END $$;
CREATE FUNCTION pg_temp.accepts(_b UUID) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.does('plain', 'قُبل', format('transfer_received_accept(%L, %L, %L)', _b, 'رأيت إشعار البنك', pg_temp.sees('plain', _b)->'asks'->>'view')) $$;
-- E5 يُدعى المعتمِد حين لا ينتظر التحويل غيرَه: قُبل ما وصل، ولا شيء عند المؤكِّد، ولا أسرةَ يُسلَّم لها. إلا من لم يصل من نصيبه شيء ومن غادر: لا ينتظران بقيّةَ الأسر.
CREATE FUNCTION pg_temp.called(_b UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN
  IF pg_temp.turn('approver', _b) IS DISTINCT FROM 'gap' THEN RETURN; END IF;
  _j := pg_temp.sees('approver', _b);
  IF _j->'batch'->>'received_state' IN ('short', 'unverified') THEN PERFORM pg_temp.broken('E5 دُعي المعتمِد وما وصل ينتظر من يقبله', _j->'asks'->>'why'); END IF;
  IF pg_temp.turn('confirmer', _b) = 'confirm' THEN PERFORM pg_temp.broken('E5 دُعي المعتمِد والمؤكِّد معاً'); END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'lines') q WHERE (q->'row'->>'empty')::boolean
              OR q->'row'->>'problem' = 'child_left' AND q->'row'->>'status' <> 'waiting_family' AND q->'row'->>'rest' IS DISTINCT FROM 'waiting') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'lines') q CROSS JOIN LATERAL (SELECT q->'row' AS r) z
              WHERE ((r->>'more')::numeric > 0 AND r->>'rest' IS NULL) OR (r->>'status' = 'transferred' AND r->>'handed_on' IS NULL AND r->>'problem' IS NULL)) THEN
    PERFORM pg_temp.broken('E5 دُعي المعتمِد وأسرةٌ يُسلَّم لها', _j->>'account'); END IF;
END $$;
-- الجهة تكتب ما وصلها حقّاً حتى الآن.
CREATE FUNCTION pg_temp.receives(_b UUID, _amount NUMERIC, _cur TEXT, _on DATE) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.does('owner', 'وصل ' || _amount, format('org_batch_received(%L, %L, %L, %L)', _b, _on, _amount, _cur)) $$;
-- الجهة تكتب تسليماً وقع. فإن رُدّ فلأحد سببين: لم تكتب بعدُ كلَّ ما وصل، أو زادت من جيبها فتكتب ما يقوله الرفض. لا سبب ثالث.
CREATE FUNCTION pg_temp.writes(_b UUID, _id INT, _got NUMERIC, _cur TEXT, _on DATE) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _r pg_temp.te_real; _c TEXT; _a NUMERIC; _left NUMERIC; _again BOOLEAN; _x public.transfer_batches; _d public.disbursements;
BEGIN
  SELECT * INTO _r FROM pg_temp.te_real WHERE id = _id; _a := _r.amount;
  FOR _i IN 1 .. 5 LOOP
    SELECT * INTO _d FROM public.disbursements WHERE id = _r.row; _again := _d.handed_on IS NOT NULL;
    _c := pg_temp.does('owner', CASE WHEN _again THEN 'سُلّم ثانيةً ' ELSE 'سُلّم ' END || _r.child || ' ' || _a,
      -- ومن رُدّت صورة ثانيه قد يُكتب من باب التصحيح: هو الثاني نفسه.
      format(CASE WHEN _again AND NOT (_d.slip_refused_amount IS NOT NULL AND _id % 2 = 0) THEN 'org_add_handover(%L, %L, %L, %L, %L)' ELSE 'org_mark_handover(%L, %L, %L, %L, %L)' END, _r.row, _r.on_day, _a, _cur, pg_temp.upload(_r.row)),
      'received_first', 'over_received', 'bad_amount');
    IF _c = 'ok' THEN
      UPDATE pg_temp.te_real SET here = _a, part = (SELECT count(*) FROM public.transfer_handover_parts p WHERE p.disbursement_id = _r.row) + 1 WHERE id = _id; RETURN; END IF;
    SELECT * INTO _x FROM public.transfer_batches WHERE id = _b;
    IF _x.received_amount IS DISTINCT FROM _got THEN PERFORM pg_temp.receives(_b, _got, _cur, _on);
    ELSIF _c = 'over_received' THEN
      _left := (current_setting('te.last')::jsonb->>'left')::numeric;
      -- ما بقي ممّا وصل حقّاً: لا يُردّ تسليمٌ في حدوده. وما سُلّم لأسرةٍ أخرى ورُدّت صورته خرج من يد الجهة.
      IF _a <= _x.received_amount - COALESCE((SELECT sum(q.here) FROM pg_temp.te_real q), 0)
               - COALESCE((SELECT sum(d.slip_refused_amount - COALESCE(d.handed_amount, 0)) FROM public.disbursements d WHERE d.batch_id = _b AND d.id <> _r.row), 0) THEN PERFORM pg_temp.broken('رُدّ تسليمٌ في حدود ما وصل', _a || ' وبقي ' || _left); END IF;
      IF _left = 0 THEN UPDATE pg_temp.te_real SET here = 0 WHERE id = _id; RETURN; END IF; _a := _left;
    ELSIF _c = 'bad_amount' AND _cur = 'KWD' AND _a <> round(_a, 2) THEN _a := (current_setting('te.last')::jsonb->>'write')::numeric;
    ELSE PERFORM pg_temp.broken('رفضٌ لا يقول ما يُفعل', current_setting('te.last')); END IF;
  END LOOP;
  PERFORM pg_temp.broken('لم يُكتب ما وقع', _r.child || ' ' || _r.amount || ' ' || _c);
END $$;
-- المؤكِّد يفتح كلّ إيصالٍ لم يُؤكَّد ثم يؤكّد. وبعضُ الصور لا تُقرأ فيردّها، وتُصوَّر من جديد بالمبلغ واليوم نفسيهما.
CREATE FUNCTION pg_temp.checks(_row UUID, _blurry BOOLEAN) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _p UUID; _c TEXT; _r JSONB := pg_temp.line(pg_temp.sees('confirmer', (SELECT batch_id FROM public.disbursements WHERE id = _row)), _row);
BEGIN
  PERFORM pg_temp.seen(_row);
  FOR _p IN SELECT id FROM public.transfer_handover_parts WHERE disbursement_id = _row LOOP PERFORM pg_temp.does('confirmer', 'فتح', format('transfer_slip_open_part(%L)', _p)); END LOOP;
  IF _blurry THEN
    _c := pg_temp.does('confirmer', 'صورةٌ لا تُقرأ', format('transfer_slip_refuse(%L, %L)', _row, 'التوقيع لا يُقرأ'));
    UPDATE pg_temp.te_real SET here = NULL, part = NULL WHERE row = _row AND part = (SELECT max(q.part) FROM pg_temp.te_real q WHERE q.row = _row);
    -- والمال خرج من يد الجهة: لا يُكتب أنه عاد.
    IF pg_temp.does('approver', 'يُقال إنه عاد', format('transfer_return_propose(%L, %L, %L, %L, %L)', _row, pg_temp.day(0), 'GONE-' || left(_row::text, 8), _r->>'handed_amount', 'قيل إنه عاد'), 'handover_marked') = 'ok' THEN
      PERFORM pg_temp.broken('عاد مالٌ أخذته أسرته'); END IF;
    RETURN _c;
  END IF;
  RETURN pg_temp.does('confirmer', 'أُكّد', format('transfer_confirm_delivery(%L, NULL, %L, %L)', _row, _r->>'handed_amount', _r->>'handed_on'), 'received_unverified', 'short_handover');
END $$;

CREATE FUNCTION pg_temp.run() RETURNS void LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE _kids INT := 2 + pg_temp.rnd(4); _cur TEXT := (ARRAY['USD', 'USD', 'LKR', 'KWD'])[1 + pg_temp.rnd(4)]; _coin NUMERIC := pg_temp.coin(_cur);
  _b UUID; _sent NUMERIC; _rate NUMERIC; _all NUMERIC; _got NUMERIC; _first NUMERIC; _late INT := GREATEST(pg_temp.rnd(5) - 2, 0); _habit INT := pg_temp.rnd(5); _purse BOOLEAN := pg_temp.rnd(4) = 0;
  _on DATE := pg_temp.day(12); _on2 DATE := pg_temp.day(6); _have NUMERIC; _x RECORD; _a NUMERIC; _c TEXT; _bt public.transfer_batches; _s JSONB; _did BOOLEAN; _n INT; _j JSONB; _w TEXT; _bad TEXT; _gone NUMERIC; _back NUMERIC;
BEGIN
  -- العالم: ما دُفع، وما خرج من البنك، وما أخذه الطريق، ومتى وصل.
  FOR _i IN 1 .. _kids LOOP
    PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 20 + pg_temp.rnd(70) + (CASE WHEN pg_temp.rnd(3) = 0 THEN pg_temp.rnd(100) ELSE 0 END)::numeric / 100, 'USD', pg_temp.last_month(), NULL, 'fake')); END LOOP;
  _b := pg_temp.send('WIRE-' || current_setting('te.seed'));
  UPDATE public.transfer_batches SET transferred_on = pg_temp.day(20) WHERE id = _b; UPDATE public.disbursements SET transferred_on = pg_temp.day(20) WHERE batch_id = _b;
  _sent := (SELECT total FROM public.transfer_batches WHERE id = _b);
  _rate := CASE _cur WHEN 'LKR' THEN 300 WHEN 'KWD' THEN 0.307 ELSE 1 END * CASE WHEN _cur = 'USD' THEN 1 ELSE 1 + (pg_temp.rnd(90) - 45)::numeric / 1000 END;
  _all := trunc((_sent - CASE pg_temp.rnd(4) WHEN 0 THEN 0 WHEN 1 THEN (1 + pg_temp.rnd(99))::numeric / 100 ELSE pg_temp.rnd(800)::numeric / 100 END) * _rate, CASE _cur WHEN 'KWD' THEN 3 ELSE 2 END);
  _first := CASE WHEN _late = 0 THEN _all ELSE trunc(_all * (40 + pg_temp.rnd(50)) / 100, 2) END;
  -- ما عند الجهة حتى تكتب: كلُّه، أو أوّله وباقيه بعد الإغلاق.
  _got := CASE _late WHEN 2 THEN _first ELSE _all END; _have := CASE _late WHEN 0 THEN _all ELSE _first END;
  PERFORM pg_temp.note(format('%s أطفال، أُرسل %s، وصل %s %s%s، عادة %s%s', _kids, _sent, _all, _cur, CASE _late WHEN 0 THEN '' WHEN 1 THEN ' على مرّتين أوّلها ' || _first ELSE ' وباقيه بعد الإغلاق، أوّله ' || _first END, _habit, CASE WHEN _purse THEN ' وتزيد من جيبها' ELSE '' END));
  -- الأسر: تنتظر الجهةُ الشاشة، أو تعطي كلَّ أسرةٍ ما أُرسل لها حتى ينفد ما عندها، أو تقسم بالتساوي، أو تعطي بعضَها، أو تقرّب إلى أكثر.
  FOR _x IN SELECT d.id, d.amount, right(d.orphan_id::text, 1)::int AS child, row_number() OVER (ORDER BY hashtextextended(right(d.orphan_id::text, 1), current_setting('te.seed')::int)) AS k
              FROM public.disbursements d WHERE d.batch_id = _b ORDER BY k LOOP
    CONTINUE WHEN _habit = 0 OR (_habit = 3 AND _x.k > 1 + _kids / 2);
    _a := CASE WHEN _habit = 2 THEN _have * _x.amount / _sent WHEN _habit = 4 THEN ceil(_x.amount * _rate / (5 * _coin * 100)) * 5 * _coin * 100 ELSE _x.amount * _rate END;
    _a := floor(_a / _coin) * _coin; IF _cur = 'KWD' AND pg_temp.rnd(6) = 0 THEN _a := _a + 0.005; END IF;
    IF NOT _purse OR _habit = 2 THEN _a := LEAST(_a, floor((_got - COALESCE((SELECT sum(amount) FROM pg_temp.te_real), 0)) / _coin) * _coin); END IF;
    CONTINUE WHEN _a < _coin;
    -- بعضُها قبل أن يصل المال، من جيب الجهة.
    INSERT INTO pg_temp.te_real (child, row, on_day, amount) VALUES (_x.child, _x.id, pg_temp.day(CASE pg_temp.rnd(4) WHEN 0 THEN 13 + pg_temp.rnd(6) ELSE 1 + pg_temp.rnd(11) END), _a);
    -- ثم وصل الباقي فأُعطيت ثانيةً.
    IF _late = 1 AND _habit = 2 AND pg_temp.rnd(3) > 0 THEN
      _a := floor((_all - _first) * _x.amount / _sent / _coin) * _coin;
      IF _a >= _coin THEN INSERT INTO pg_temp.te_real (child, row, on_day, amount) VALUES (_x.child, _x.id, pg_temp.day(pg_temp.rnd(6)), _a); END IF; END IF;
  END LOOP;

  -- ثم يُكتب ما وقع، كلٌّ في وقته: لا يرتّبهم أحد.
  FOR _i IN 1 .. 10 + pg_temp.rnd(3 * _kids + 1) LOOP
    _bt := pg_temp.batch_now(_b); EXIT WHEN _bt.closed_at IS NOT NULL;
    CASE pg_temp.rnd(9)
      WHEN 0, 1 THEN
        -- كُتب ما في القائمة لا ما في الحساب، أو أوّلُ ما وصل، أو كلُّه. ثم يُصحَّح.
        _a := CASE WHEN _bt.received_on IS NOT NULL THEN _got WHEN pg_temp.rnd(5) = 0 AND _cur = 'USD' THEN _sent WHEN pg_temp.rnd(4) = 0 THEN round(_got * 1.004, 2) WHEN _late = 1 AND pg_temp.rnd(2) = 0 THEN _first ELSE _got END;
        IF _cur = 'USD' THEN _a := LEAST(_a, _sent); END IF;
        IF _a IS DISTINCT FROM _bt.received_amount THEN PERFORM pg_temp.receives(_b, _a, _cur, _on); END IF;
      WHEN 2, 3, 4, 5 THEN
        SELECT * INTO _x FROM pg_temp.te_real WHERE here IS NULL ORDER BY hashtextextended(id::text, pg_temp.rnd(1000)) LIMIT 1;
        IF FOUND THEN PERFORM pg_temp.writes(_b, _x.id, _got, _cur, _on); END IF;
      WHEN 6 THEN
        -- المدير بطيء، ولا يقبل إلا ما في إشعار البنك.
        IF pg_temp.rnd(2) = 0 AND _bt.received_amount IN (_got, _first) AND pg_temp.turn('plain', _b) = 'accept' THEN PERFORM pg_temp.accepts(_b); END IF;
      WHEN 7 THEN
        -- كُتب تسليمٌ ثم سُحب، ويُكتب من جديد كما وقع.
        SELECT r.* INTO _x FROM pg_temp.te_real r JOIN public.disbursements d ON d.id = r.row WHERE r.here > 0 AND d.status IN ('transferred', 'waiting_family') AND r.part = (SELECT max(q.part) FROM pg_temp.te_real q WHERE q.row = r.row)
         ORDER BY hashtextextended(r.id::text, pg_temp.rnd(1000)) LIMIT 1;
        IF FOUND AND pg_temp.rnd(2) = 0 THEN PERFORM pg_temp.does('owner', 'سُحب ' || _x.child, format('org_undo_handover(%L)', _x.row)); UPDATE pg_temp.te_real SET here = NULL, part = NULL WHERE id = _x.id; END IF;
      ELSE
        SELECT d.id INTO _x FROM public.disbursements d WHERE d.batch_id = _b AND d.status IN ('transferred', 'waiting_family') AND d.handed_on IS NOT NULL ORDER BY hashtextextended(d.orphan_id::text, pg_temp.rnd(1000)) LIMIT 1;
        IF FOUND AND pg_temp.turn('confirmer', _b) = 'confirm' THEN PERFORM pg_temp.checks(_x.id, pg_temp.rnd(6) = 0); END IF;
    END CASE;
  END LOOP;

  -- ثم يعمل كلٌّ ما تدعوه إليه شاشتُه، ولا شيء غيره، حتى يُغلق.
  FOR _i IN 1 .. 14 LOOP
    _did := false; _bt := pg_temp.batch_now(_b);
    IF _bt.closed_at IS NOT NULL THEN
      EXIT WHEN _got = _all;
      -- وصل الباقي بعد أن أُغلق، وقد تكون فيه أسرةٌ تُنتظر بنصيبها أو بباقيه.
      IF EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _b AND (d.status = 'waiting_family' OR d.rest_state = 'waiting')) THEN PERFORM pg_temp.note('وأسرةٌ تُنتظر'); END IF;
      PERFORM pg_temp.does('owner', 'وصل الباقي ' || (_all - _got), format('org_batch_late(%L, %L, %L)', _b, _on2, _all - _got)); _got := _all; CONTINUE;
    END IF;
    IF _bt.received_amount IS DISTINCT FROM _got THEN PERFORM pg_temp.receives(_b, _got, _cur, _on); _did := true; END IF;
    FOR _x IN SELECT id FROM pg_temp.te_real WHERE here IS NULL ORDER BY id LOOP PERFORM pg_temp.writes(_b, _x.id, _got, _cur, _on); _did := true; END LOOP;
    PERFORM pg_temp.called(_b);
    IF pg_temp.turn('plain', _b) = 'accept' THEN PERFORM pg_temp.accepts(_b); _did := true; PERFORM pg_temp.called(_b); END IF;
    -- شاشةُ الجهة: ما لم يُسلَّم وله نصيب، وما زاد لأسرةٍ سُلّم لها، وما نقص عن نصيبها.
    _s := pg_temp.screen(_b);
    IF _s->>'waits' IS NOT NULL THEN PERFORM pg_temp.broken('قُبل وما زال ينتظر', _s->>'waits'); END IF;
    FOR _x IN SELECT (r->>'id')::uuid AS id, right(d.orphan_id::text, 1)::int AS child, (r->>'due')::numeric AS due, (r->>'more')::numeric AS more, (r->>'short')::boolean AS short, d.handed_amount AS handed, d.status::text AS status, d.handover_problem AS problem, r->>'rest' AS rest
                FROM jsonb_array_elements(_s->'rows') r JOIN public.disbursements d ON d.id = (r->>'id')::uuid ORDER BY 2 LOOP
      CONTINUE WHEN _x.status = 'returned';
      _a := CASE WHEN _x.handed IS NULL THEN _x.due WHEN _x.short THEN _x.due - _x.handed ELSE _x.more END;
      CONTINUE WHEN COALESCE(_a, 0) < _coin;
      -- أخذت بعض نصيبها ثم غابت: يُكتب ما أخذته، ويُقال إن الباقي تعذّر. ومن قيل عنها ذلك قد تعود، وإلا فلها نهايتها بعد أن يُؤكَّد ما أخذته.
      CONTINUE WHEN _x.rest = 'stuck' AND pg_temp.rnd(5) > 0 OR _x.rest = 'waiting' AND pg_temp.rnd(3) > 0;
      IF _x.rest IS NULL AND (_x.handed IS NOT NULL AND pg_temp.rnd(4) = 0 OR _x.handed IS NULL AND _x.problem IS NULL AND _a >= 2 * _coin AND pg_temp.rnd(CASE WHEN _got <> _all THEN 2 ELSE 6 END) = 0) THEN
        IF _x.handed IS NULL THEN
          INSERT INTO pg_temp.te_real (child, row, on_day, amount) VALUES (_x.child, _x.id, pg_temp.day(0), GREATEST(floor(_a * (20 + pg_temp.rnd(60)) / 100 / _coin) * _coin, _coin)) RETURNING id INTO _n;
          PERFORM pg_temp.writes(_b, _n, _got, _cur, _on); END IF;
        PERFORM pg_temp.does('owner', 'تعذّر باقي ' || _x.child, format('org_rest_problem(%L, %L)', _x.id, CASE pg_temp.rnd(3) WHEN 0 THEN 'child_left' ELSE 'family_unreachable' END)); _did := true;
        CONTINUE; END IF;
      -- لم يعد عند الجهة: لا تُنتظر أسرتُه، ويعود نصيبه حين يُدعى إليه المعتمِد.
      CONTINUE WHEN _x.handed IS NULL AND _x.problem = 'child_left';
      IF _x.handed IS NULL AND _x.problem IS NULL AND pg_temp.rnd(6) = 0 THEN
        PERFORM pg_temp.does('owner', 'غادر ' || _x.child, format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _x.id, 'child_left')); _did := true;
        CONTINUE; END IF;
      IF _x.handed IS NULL AND _x.problem IS NULL AND pg_temp.rnd(7) = 0 THEN
        -- لم تُوجد أسرتُه: ينتظرها نصيبُها، أو يعود إلى الندوة، ناقصاً رسمَ البنك أحياناً.
        PERFORM pg_temp.does('owner', 'تعذّر ' || _x.child, format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _x.id, 'family_unreachable')); _did := true;
        IF pg_temp.rnd(2) = 0 THEN
          _a := GREATEST(_x.due - CASE pg_temp.rnd(2) WHEN 0 THEN 0 ELSE _coin * 100 END, _coin);
          PERFORM pg_temp.does('approver', 'عاد ' || _a, format('transfer_return_propose(%L, %L, %L, %L, %L)', _x.id, pg_temp.day(0), 'BACK-' || _x.child || '-' || current_setting('te.seed'), _a, 'لم تُوجد الأسرة'));
          PERFORM pg_temp.does('confirmer', 'رأى ما عاد', format('transfer_return_decide(%L, true, %L)', current_setting('te.last')::jsonb->>'id', 'رأيته في الحساب'));
        ELSE PERFORM pg_temp.does('confirmer', 'تُنتظر', format('transfer_family_wait(%L, %L)', _x.id, 'سافرت الأسرة')); END IF;
        CONTINUE; END IF;
      CONTINUE WHEN _x.status = 'waiting_family' AND _x.handed IS NULL AND pg_temp.rnd(3) > 0;
      INSERT INTO pg_temp.te_real (child, row, on_day, amount) VALUES (_x.child, _x.id, pg_temp.day(0), _a) RETURNING id INTO _n;
      PERFORM pg_temp.writes(_b, _n, _got, _cur, _on); _did := true;
      IF (SELECT here FROM pg_temp.te_real WHERE id = _n) IS DISTINCT FROM _a THEN PERFORM pg_temp.broken('سُلّم ما على الشاشة ولم يُكتب كما هو', _x.child || ' ' || _a); END IF;
    END LOOP;
    PERFORM pg_temp.called(_b);
    IF pg_temp.turn('confirmer', _b) = 'confirm' THEN
      FOR _x IN SELECT d.id FROM public.disbursements d WHERE d.batch_id = _b AND d.status IN ('transferred', 'waiting_family') AND d.handed_on IS NOT NULL ORDER BY d.orphan_id LOOP
        _c := pg_temp.checks(_x.id, pg_temp.rnd(8) = 0); IF _c <> 'ok' THEN PERFORM pg_temp.broken('سُلّم كلُّ نصيبه ولا يُؤكَّد', _c); END IF; _did := true; END LOOP; END IF;
    -- وباقي من أُكّد له ما أخذه: يعود كلّه أو ناقصاً رسمَ البنك، أو يُقرَّر نقصُه، أو يُنتظر. لكلٍّ من يقرّره اليوم.
    FOR _x IN SELECT d.id, right(d.orphan_id::text, 1)::int AS child, CASE WHEN d.status = 'delivered' THEN public.transfer_row_rest(d.id) ELSE public.transfer_row_due(d.id) END AS rest, d.status::text AS status, d.handover_problem = 'child_left' AS gone
                FROM public.disbursements d WHERE d.batch_id = _b AND d.slip_refused_amount IS NULL AND (d.status = 'delivered' AND d.rest_state = 'stuck' OR d.status = 'transferred' AND d.handed_on IS NULL AND d.handover_problem = 'child_left'
                      AND NOT public.transfer_row_empty(d.id)) ORDER BY 5, 2 LOOP
      IF _x.gone THEN
        -- يُدعى إليه المعتمِد حين لا يبقى عند المؤكِّد شيء. ونصيبٌ كاملٌ يعود، كلّه أو ناقصاً رسمَ البنك؛ وباقٍ قد يُقرَّر نقصُه.
        CONTINUE WHEN pg_temp.turn('confirmer', _b) = 'confirm';
        IF pg_temp.turn('approver', _b) <> 'gap' THEN PERFORM pg_temp.broken('غادر ولا يُدعى إلى نصيبه أحد', _x.child::text); END IF;
      ELSIF pg_temp.turn('confirmer', _b) <> 'confirm' THEN PERFORM pg_temp.broken('باقٍ لا يُدعى إليه أحد', _x.child::text); END IF;
      -- وما دام باقي المال لم يصل تُنتظر: فيُغلق التحويل، ثم يصل الباقي وهي تُنتظر.
      _n := CASE WHEN _x.status = 'transferred' THEN 1 WHEN _x.gone THEN 1 + pg_temp.rnd(2) WHEN _got <> _all THEN 0 ELSE pg_temp.rnd(3) END; _did := true; PERFORM pg_temp.called(_b);
      IF _n = 0 THEN PERFORM pg_temp.does('confirmer', 'باقيها يُنتظر', format('transfer_family_wait(%L, %L)', _x.id, 'سافرت الأسرة'));
      ELSE
        IF _n = 1 THEN PERFORM pg_temp.does('approver', 'باقيها عاد', format('transfer_return_propose(%L, %L, %L, %L, %L)', _x.id, pg_temp.day(0), 'PART-' || _i || '-' || _x.child || '-' || current_setting('te.seed'), GREATEST(_x.rest - pg_temp.rnd(2) * _coin * 100, _coin), 'غابت الأسرة'));
        ELSE PERFORM pg_temp.does('approver', 'باقيها نقص', format('transfer_shortfall_propose(%L, %L, %L)', _x.id, 'أُنفق في الطريق', pg_temp.line(pg_temp.sees('approver', _b), _x.id)->>'more')); END IF;
        PERFORM pg_temp.does('confirmer', 'قُرّر الباقي', format('transfer_return_decide(%L, true, %L)', current_setting('te.last')::jsonb->>'id', 'رأيته')); END IF;
    END LOOP;
    IF pg_temp.turn('approver', _b) = 'gap' THEN
      _j := pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b));
      FOR _x IN SELECT (r->>'id')::uuid AS id FROM jsonb_array_elements(_j->'lines') q CROSS JOIN LATERAL (SELECT q->'row' AS r) z WHERE (r->>'empty')::boolean
                UNION SELECT d.id FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id AND l.released_at IS NULL WHERE d.batch_id = _b AND d.status = 'returned' LOOP
        _j := pg_temp.sees('approver', _b);
        _c := pg_temp.does('approver', 'نقص', format('transfer_shortfall_propose(%L, %L, %L)', _x.id, 'رسمٌ أخذه البنك', LEAST((pg_temp.line(_j, _x.id)->>'missing')::numeric, pg_temp.gap(_j))), 'nothing_left', 'bad_state');
        IF _c = 'ok' THEN PERFORM pg_temp.does('confirmer', 'قُرّر', format('transfer_return_decide(%L, true, %L)', current_setting('te.last')::jsonb->>'id', 'تتحمّله الندوة')); _did := true; END IF; END LOOP;
      IF pg_temp.turn('approver', _b) = 'gap' AND NOT (SELECT closed_at IS NOT NULL FROM pg_temp.batch_now(_b)) THEN
        _c := pg_temp.does('approver', 'باقٍ', format('transfer_remainder_propose(%L, %L, %L, %L, %L)', _b, pg_temp.day(0), 'REST-' || _i || '-' || current_setting('te.seed'), 'أعادت الجهة الباقي', pg_temp.gap(pg_temp.sees('approver', _b))), 'rows_open', 'nothing_left');
        IF _c = 'ok' THEN PERFORM pg_temp.does('confirmer', 'رأى الباقي', format('transfer_return_decide(%L, true, %L)', current_setting('te.last')::jsonb->>'id', 'رأيته في الحساب')); _did := true; END IF; END IF; END IF;
    IF NOT _did AND NOT (SELECT closed_at IS NOT NULL FROM pg_temp.batch_now(_b)) THEN
      PERFORM pg_temp.broken('E1 لا يستطيع أحدٌ أن ينهيه', (SELECT string_agg(right(d.orphan_id::text, 1) || ' ' || d.status || ' ' || COALESCE(d.handed_amount::text, '-') || ' من ' || COALESCE(u.due::text, '-'), '، ') FROM public.disbursements d LEFT JOIN public.transfer_batch_dues(_b) u ON u.id = d.id WHERE d.batch_id = _b)
        || ' ' || (SELECT x::text FROM public.transfer_batch_balance(_b) x)); END IF;
  END LOOP;
  _bt := pg_temp.batch_now(_b);
  IF _bt.closed_at IS NULL THEN PERFORM pg_temp.broken('E1 لم يُغلق'); END IF;

  -- E2
  IF _bt.received_amount <> _all OR _bt.received_currency <> _cur THEN PERFORM pg_temp.broken('E2 ما وصل غيرُ ما كُتب', _bt.received_amount || ' والصواب ' || _all); END IF;
  SELECT string_agg(q.t, '، ') INTO _bad FROM (
    (SELECT r.row || ' ' || r.on_day || ' ' || r.here::numeric(14,2) AS t FROM pg_temp.te_real r WHERE r.here > 0 EXCEPT ALL SELECT w.row || ' ' || w.on_day || ' ' || w.amount FROM (
       SELECT p.disbursement_id AS row, p.handed_on AS on_day, p.amount FROM public.transfer_handover_parts p JOIN public.disbursements d ON d.id = p.disbursement_id WHERE d.batch_id = _b
       UNION ALL SELECT d.id, d.handed_on, d.handed_amount - COALESCE((SELECT sum(p.amount) FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id), 0) FROM public.disbursements d WHERE d.batch_id = _b AND d.handed_on IS NOT NULL) w)
    UNION ALL SELECT 'زائد ' || d.id FROM public.disbursements d WHERE d.batch_id = _b AND d.handed_amount IS DISTINCT FROM (SELECT NULLIF(sum(r.here), 0) FROM pg_temp.te_real r WHERE r.row = d.id)) q;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('E2 كُتب غيرُ ما وقع', _bad); END IF;
  -- وما نقص عمّا وقع زادته الجهة من جيبها، أو كسرٌ لا يُكتب.
  SELECT sum(r.amount - r.here), sum(r.here) INTO _a, _gone FROM pg_temp.te_real r WHERE r.amount - r.here >= 0.01;
  IF _a > 0 AND NOT _purse THEN PERFORM pg_temp.broken('E2 نقص ما كُتب ولم تزد الجهة شيئاً', _a::text); END IF;
  -- E3 لكلّ صفٍّ نهاية، وما وصل خرج كلُّه: إلى الأسر، أو عاد، أو ينتظر أسرته، وما بقي أقلُّ من قطعةٍ لكلّ صفّ.
  SELECT string_agg(d.status::text, ' ') INTO _bad FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id
   WHERE d.batch_id = _b AND NOT ((d.status = 'delivered' AND d.rest_state IS DISTINCT FROM 'stuck') OR (d.status = 'waiting_family' AND d.handed_on IS NULL) OR (d.status = 'returned' AND l.released_at IS NOT NULL));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('E3 صفٌّ بلا نهاية', _bad); END IF;
  _gone := COALESCE((SELECT sum(handed_amount) FROM public.disbursements WHERE batch_id = _b), 0); _back := COALESCE((SELECT sum(amount) FROM public.transfer_returns WHERE batch_id = _b AND kind = 'return' AND state = 'confirmed'), 0);
  _a := _all - _gone - _back - COALESCE((SELECT sum(amount) FROM public.transfer_returns WHERE batch_id = _b AND kind = 'shortfall' AND state = 'confirmed'), 0) - COALESCE((SELECT sum(u.due) FROM public.transfer_batch_dues(_b) u JOIN public.disbursements d ON d.id = u.id WHERE d.status = 'waiting_family'), 0)
        - COALESCE((SELECT sum(public.transfer_row_rest(d.id)) FROM public.disbursements d WHERE d.batch_id = _b AND d.rest_state = 'waiting'), 0);
  IF _gone + _back > _all OR _a + COALESCE((SELECT sum(amount) FROM public.transfer_returns WHERE batch_id = _b AND kind = 'shortfall' AND state = 'confirmed'), 0) < 0 OR _a >= _kids * _coin THEN PERFORM pg_temp.broken('E3 مالٌ لا يُعرف أين هو', _gone || ' + ' || _back || ' من ' || _all || ' بقي ' || _a); END IF;

  -- E4 مكانُ كلّ سنت، والرصيد، وما يراه الكافل.
  SELECT string_agg(right(d.orphan_id::text, 1) || ' ' || d.status || ' ' || concat_ws('/', p.sent, p.received, p.handed, p.waiting, p.returned_short, p.lost, p.free), '، ') INTO _bad
    FROM public.disbursements d JOIN public.payment_places('LK') p ON p.source_id = d.payment_id
   WHERE d.batch_id = _b AND NOT (p.refunded + p.promised + p.disputed + p.in_fund + p.fee + p.in_batch + p.sent + p.received + p.handed + p.waiting + p.returned_short + p.lost + p.free = p.paid
     AND CASE d.status::text WHEN 'delivered' THEN p.handed + p.waiting + p.lost = d.amount -- وباقٍ يُنتظر ولا يبلغ سنتاً يُقرأ صفراً بعملة الدفعة.
            AND ((p.waiting > 0) = (d.rest_state IS NOT NULL) OR (_cur <> 'USD' AND p.waiting = 0 AND public.transfer_row_rest(d.id) * d.amount < 0.01 * public.transfer_row_due(d.id)))
            AND (_cur <> 'USD' OR abs(p.handed - LEAST(d.handed_amount, d.amount)) < _kids * _coin AND p.waiting = CASE WHEN d.rest_state IS NULL THEN 0 ELSE public.transfer_row_rest(d.id) END) WHEN 'waiting_family' THEN p.waiting + p.lost = d.amount ELSE p.free = p.paid END);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('E4 مكانُ المال غيرُ ما في الجداول', _bad); END IF;
  SELECT x.received || ' ' || x.sent || ' ' || x.came_back || ' ' || x.undisbursed INTO _bad FROM public.sponsorship_balance() x WHERE x.currency = 'USD'
     AND (x.received <> (SELECT sum(p.amount) FROM public.sponsorship_payments p) OR x.sent <> (SELECT sum(d.amount) FROM public.disbursements d) OR x.undisbursed <> x.received - x.sent + x.came_back
       OR (_cur = 'USD' AND x.came_back <> _back) OR (_cur <> 'USD' AND abs(x.came_back - _back / _all * _sent) > _kids * (0.02 + 2 * _coin * _sent / _all)));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('E4 الرصيد غيرُ ما في الجداول', _bad || ' وعاد ' || _back); END IF;
  SELECT string_agg(right(d.orphan_id::text, 1) || ' ' || concat_ws(' ', t.state, t.handed_amount, t.delivered_on), '، ') INTO _bad FROM public.disbursements d LEFT JOIN LATERAL public.payment_transfer(d.payment_id, NULL) t ON true
   WHERE d.batch_id = _b AND CASE WHEN d.status = 'delivered' THEN (t.state, t.handed_amount, t.delivered_on) IS DISTINCT FROM ('delivered', (SELECT sum(r.here) FROM pg_temp.te_real r WHERE r.row = d.id)::numeric(14, 2), (SELECT max(r.on_day) FROM pg_temp.te_real r WHERE r.row = d.id AND r.here > 0))
     WHEN d.status = 'returned' THEN t.state IS NOT NULL ELSE t.state IS DISTINCT FROM 'sent' END;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('E4 يُقال للكافل غيرُ ما وقع', _bad); END IF;
END $$;

DO $$
DECLARE _from INT := current_setting('te.from')::int; _to INT := current_setting('te.to')::int; _err TEXT; _state TEXT; _ctx TEXT; _t0 TIMESTAMPTZ := clock_timestamp(); _fails INT := 0; _none TEXT;
        -- ما يجب أن تقع كلُّ واحدةٍ منه في المدى: اختبارٌ لا تقع فيه لا يفحصها.
        _must TEXT[] := ARRAY['سُلّم ثانيةً \d', 'ok short\M', 'ok over\M', 'ok lowered\M', 'ok rate\M', 'ok late\M', 'over_received', 'نقص ok', 'باقٍ ok', 'عاد [0-9.]+ ok', 'تُنتظر ok', 'لا تُقرأ ok', 'سُحب \d ok',
          'تعذّر باقي \d ok', 'غادر \d ok', 'باقيها يُنتظر ok', 'باقيها عاد ok', 'باقيها نقص ok', 'وأسرةٌ تُنتظر']; _seen INT[] := array_fill(0, ARRAY[cardinality(_must)]);
BEGIN
  FOR _seed IN _from .. _to LOOP
    BEGIN
      PERFORM set_config('te.seed', _seed::text, true), set_config('te.k', '0', true), set_config('te.log', '', true), set_config('te.last', '{}', true);
      -- الترتيب من البذرة وحدها، لا ممّا سبقها في المدى: فالبذرة التي تسقط تسقط وحدها أيضاً.
      PERFORM setval(pg_get_serial_sequence('pg_temp.te_real', 'id'), 1, false);
      PERFORM pg_temp.run(); RAISE EXCEPTION '%', current_setting('te.log') USING ERRCODE = 'TE009';
    EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS _err = MESSAGE_TEXT, _state = RETURNED_SQLSTATE, _ctx = PG_EXCEPTION_CONTEXT;
    END;
    IF _state <> 'TE009' THEN
      IF _from = _to OR COALESCE(current_setting('te.all', true), '') <> 'on' THEN RAISE EXCEPTION E'FAIL — البذرة %: %\n%', _seed, _err, CASE WHEN _state <> 'TE001' THEN _state || ' ' || left(_ctx, 1200) ELSE '' END; END IF;
      _fails := _fails + 1; RAISE NOTICE 'سقطت %: % %', _seed, left(split_part(_err, E'\n', 1), 300), CASE WHEN _state <> 'TE001' THEN _state || left(_ctx, 300) ELSE '' END; END IF;
    FOR _i IN 1 .. cardinality(_must) LOOP _seen[_i] := _seen[_i] + (_err ~ _must[_i])::int; END LOOP;
    IF _from = _to THEN RAISE NOTICE 'البذرة % %', _seed, _err; END IF;
  END LOOP;
  IF _fails > 0 THEN RAISE EXCEPTION 'FAIL — % من %', _fails, _to - _from + 1; END IF;
  SELECT string_agg(_must[i], '، ') INTO _none FROM generate_subscripts(_must, 1) i WHERE _seen[i] = 0;
  IF _to - _from >= 39 AND _none IS NOT NULL THEN RAISE EXCEPTION 'FAIL — لم يقع في المدى: %', _none; END IF;
  RAISE NOTICE 'PASS TE-01 نهاياتٌ صادقة: % بذرة في % ثانية، ووقع فيها: %', _to - _from + 1, round(extract(epoch FROM clock_timestamp() - _t0)::numeric, 1), (SELECT string_agg(_must[i] || ' ' || _seen[i], '، ') FROM generate_subscripts(_must, 1) i);
END $$;
ROLLBACK;
