-- ═══════════════════════════════════════════════════════════════
-- طفلٌ واحد وكافلٌ واحد لكلّ جزء (20261230400000): تتابعاتٌ عشوائية مبذورة، والقاعدة تُفحص بعد كلّ خطوة
-- ═══════════════════════════════════════════════════════════════
-- أعضاءٌ وضيوفٌ على طفلٍ أو طفلين أو خمسة: طلبٌ شهريّ أو لجزءٍ أو لمرّةٍ وصفحةُ بطاقةٍ وتحويلٌ يُعلَن ويُسجَّل ويُسحب ويُؤكَّد، وضيفٌ يفتح ويدفع
-- ويربط، وخبرُ خصمٍ يتأخّر، وحاجةٌ تتغيّر، وإلغاءٌ وإنهاء، ووقتٌ يمضي، وصفحاتٌ فُتحت قبل القاعدة لا يُعرف ما رآه أصحابها. وبعد كلّ خطوة، من الجداول نفسها لا من الدالّة المفحوصة:
--   أ  لا تُكفل حاجة طفلٍ فوقها بصمت: كلّ زيادةٍ رآها صاحبها واختارها، أو نقصت الحاجة وكُتبت وقيلت.
--   ب  من قيل له «ادفع الآن» يُقبل ماله لو وصل الآن، ومن رُدّ عن الباب كان على الطفل غيرُه حقّاً.
--   ج  كلّ مالٍ وصل له مكانٌ واحد: شهرٌ مقيَّد، أو شهرٌ محجوز لضيف، أو بندٌ يُردّ. وما أُعلن يُسجَّل دائماً.
--   د  الحجز ينتهي في مدّته المعلنة ولا يمدّه تكرار، ولا يحجز أحدٌ بلا دفعٍ أكثر من ثلاثة أطفال، وما يُعرض هو ما بقي.
--   هـ ما يقرؤه الداعم عن طلبه هو حالُ ماله، ومن عاد إليه مالُه قيل له.
-- وفي آخر كلّ تتابع يأخذ كلّ أحدٍ خطوته: لا يبقى مالٌ ولا طلبٌ ولا طفلٌ عالقاً.
-- عند الفشل تُطبع البذرة والخطوات. وبذرةٌ واحدة تُعاد هكذا: psql -v seed=17 -f supabase/tests/child-places-verification.sql
\set ON_ERROR_STOP on
\set QUIET on
\pset pager off
SET client_min_messages = notice;
\if :{?seed}
\else
  \set seed 0
\endif
\if :{?seeds}
\else
  \set seeds 100
\endif
\if :{?first}
\else
  \set first 1
\endif
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
\ir fixtures/funders-fixture.sql
SELECT set_config('cp.from', CASE WHEN :seed > 0 THEN :seed ELSE :first END::text, true) AS a,
       set_config('cp.to', CASE WHEN :seed > 0 THEN :seed ELSE :first + :seeds - 1 END::text, true) AS b \gset cp_
SET LOCAL jit = off;
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
SELECT pg_temp.tf_open('SN') AS x \gset cp_

CREATE TEMP TABLE cp_who AS SELECT t.tag, pg_temp.tf_user('cp-' || t.tag || '@example.test', t.tag LIKE 'a%', t.tag LIKE 'a%') AS id FROM unnest(ARRAY['m1', 'm2', 'm3', 'a1', 'a2']) t(tag);
CREATE TEMP TABLE cp_kid (n INTEGER PRIMARY KEY, id UUID UNIQUE);
-- كلّ طلبٍ وما رآه صاحبه من زيادةٍ حين اختار مبلغه، وكلّ ضيف.
CREATE TEMP TABLE cp_req (n INTEGER PRIMARY KEY, s UUID UNIQUE, who TEXT, kid UUID, amount NUMERIC, chosen NUMERIC, once BOOLEAN);
CREATE TEMP TABLE cp_guest (n INTEGER PRIMARY KEY, g UUID UNIQUE, kid UUID, device TEXT, email TEXT);
-- كلّ بابٍ فُتح: لمن، ومتى، وكم يحجز. الشاهد على `held_until`، ويمضي معه الوقت.
CREATE TEMP TABLE cp_door (n INTEGER PRIMARY KEY, owner TEXT, kid UUID, src UUID, kind TEXT, at TIMESTAMPTZ, until TIMESTAMPTZ, need NUMERIC);
-- كلّ مالٍ وصل، وما قيل حين وصل: `kept` قُيّد شهراً، أو `back` يُردّ.
CREATE TEMP TABLE cp_money (ref TEXT PRIMARY KEY, src UUID, kid UUID, what TEXT);
CREATE TEMP TABLE cp_was (s UUID PRIMARY KEY);
CREATE TEMP TABLE cp_ok (op TEXT PRIMARY KEY, n INTEGER);
-- نوعُ كلّ طلبٍ خُصم عليه وحالُ صفحته يومها، ممّا وقع في هذا التتابع.
CREATE TEMP TABLE cp_shape (shape TEXT PRIMARY KEY);

-- عددٌ من البذرة وحدها. وفي `ORDER BY` يُؤخذ مرّةً واحدة بـ`(SELECT …)`: لكلّ صفٍّ عددٌ يجعل البذرة تختلف باختلاف خطّة القاعدة.
CREATE FUNCTION pg_temp.rnd(_n INTEGER) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _k INTEGER := current_setting('cp.k')::int + 1;
BEGIN
  PERFORM set_config('cp.k', _k::text, true);
  RETURN ((hashtextextended(current_setting('cp.seed') || ':' || _k, 11) & 9223372036854775807) % _n)::int;
END $$;
CREATE FUNCTION pg_temp.one(VARIADIC _of TEXT[]) RETURNS text LANGUAGE sql AS $$ SELECT _of[1 + pg_temp.rnd(cardinality(_of))] $$;
CREATE FUNCTION pg_temp.who(_tag TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.cp_who WHERE tag = _tag $$;
CREATE FUNCTION pg_temp.broken(_rule TEXT, _more TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% — % (%)', _rule, COALESCE(_more, '؟'), current_setting('cp.log') USING ERRCODE = 'CP001'; END $$;
CREATE FUNCTION pg_temp.is_id(_t TEXT) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT _t ~ '^[0-9a-f]{8}-' $$;
CREATE FUNCTION pg_temp.code(_j JSONB) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN (_j->>'ok')::boolean THEN 'ok' ELSE COALESCE(_j->>'code', _j->>'state', _j->>'outcome', '-') END $$;

-- الشاهد: ما على الطفل لغير صاحبه، من الجداول وحدها. `_guests`: صفحاتُ جهازه هو.
CREATE FUNCTION pg_temp.others(_kid UUID, _who UUID, _guests UUID[], _paid BOOLEAN DEFAULT false) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT sum(s.amount) FROM public.sponsorships s WHERE s.orphan_id = _kid AND s.type <> 'one_time' AND s.sponsor_id IS DISTINCT FROM _who
           AND (s.status IN ('active', 'paused') OR (NOT _paid AND s.status = 'pending_payment' AND (
                  EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = s.id)
               OR EXISTS (SELECT 1 FROM public.sponsorship_payments p JOIN pg_temp.cp_door d ON d.src = p.id WHERE p.sponsorship_id = s.id AND p.status = 'pending' AND d.until > now()))))), 0)
       + CASE WHEN EXISTS (SELECT 1 FROM public.guest_supports g LEFT JOIN pg_temp.cp_door d ON d.src = g.id WHERE g.orphan_id = _kid AND NOT g.id = ANY (COALESCE(_guests, '{}'))
                 AND (g.status = 'paid' AND g.reserved_until > now() OR (NOT _paid AND g.status = 'pending_payment' AND d.until > now()))) THEN 'Infinity'::numeric ELSE 0 END $$;
CREATE FUNCTION pg_temp.need_of(_kid UUID) RETURNS numeric LANGUAGE sql STABLE AS $$ SELECT monthly_need FROM public.orphans WHERE id = _kid $$;
CREATE FUNCTION pg_temp.of_device(_d TEXT) RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT array_agg(c.g) FROM pg_temp.cp_guest c JOIN public.guest_supports g ON g.id = c.g WHERE c.device = _d AND g.paid_at IS NULL $$;
-- ولماذا رُدّ عن الباب: السبب الحقّ، أو لا شيء.
CREATE FUNCTION pg_temp.true_cause(_r pg_temp.cp_req) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN NOT _r.once AND o = 'Infinity' THEN 'child_taken' WHEN _r.once OR x.amount - GREATEST(pg_temp.need_of(_r.kid) - o, 0) - x.excess_at_creation < 1 THEN 'ok'
              WHEN o >= pg_temp.need_of(_r.kid) AND o > 0 THEN 'child_taken' ELSE 'request_too_big' END
    FROM public.sponsorships x CROSS JOIN LATERAL (SELECT pg_temp.others(_r.kid, x.sponsor_id, NULL) AS o) y WHERE x.id = _r.s $$;

-- فُتح باب: إلى متى يحجز، محسوباً هنا من القاعدة المعلنة. ويُقارَن بما كُتب.
CREATE FUNCTION pg_temp.door(_owner TEXT, _kid UUID, _src UUID, _kind TEXT, _held TIMESTAMPTZ) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _until TIMESTAMPTZ := now() + CASE _kind WHEN 'card' THEN interval '24 hours' ELSE interval '14 days' END; _busy INTEGER;
BEGIN
  _until := LEAST(_until, (SELECT min(at) + interval '14 days' FROM pg_temp.cp_door WHERE owner = _owner AND kid = _kid AND until IS NOT NULL AND at > now() - interval '28 days'));
  SELECT count(DISTINCT d.kid) INTO _busy FROM pg_temp.cp_door d WHERE d.owner = _owner AND d.kid <> _kid AND d.until > now()
     AND (EXISTS (SELECT 1 FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id WHERE p.id = d.src AND p.status = 'pending' AND s.status = 'pending_payment'
                     AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = s.id))
          OR EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.id = d.src AND g.status = 'pending_payment'));
  IF _until <= now() OR _busy >= 3 THEN _until := NULL; END IF;
  IF _held IS DISTINCT FROM _until THEN PERFORM pg_temp.broken('د مدّةُ الحجز', _owner || ' كُتب ' || COALESCE(_held::text, 'لا يحجز') || ' والمعلن ' || COALESCE(_until::text, 'لا يحجز')); END IF;
  INSERT INTO pg_temp.cp_door SELECT count(*) + 1, _owner, _kid, _src, _kind, now(), _until, pg_temp.need_of(_kid) FROM pg_temp.cp_door;
END $$;
CREATE FUNCTION pg_temp.open_door(_r pg_temp.cp_req, _kind TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _true TEXT := pg_temp.true_cause(_r); _code TEXT; _p public.sponsorship_payments;
BEGIN
  _code := pg_temp.fo_open(_r.s, _kind);
  IF _code <> _true THEN PERFORM pg_temp.broken('ب جوابُ الباب', 'ر' || _r.n || ' قيل ' || _code || ' والحقّ ' || _true); END IF;
  IF _code = 'ok' THEN
    SELECT * INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _r.s AND status = 'pending' AND id NOT IN (SELECT src FROM pg_temp.cp_door) ORDER BY created_at DESC LIMIT 1;
    -- ومن يعطي مرّةً لا يحجز، وصفحتُه تُدفع كغيرها.
    IF _r.once THEN INSERT INTO pg_temp.cp_door SELECT count(*) + 1, _r.who, _r.kid, _p.id, _kind, now() FROM pg_temp.cp_door;
    ELSE PERFORM pg_temp.door(_r.who, _r.kid, _p.id, _kind, _p.held_until); END IF;
  END IF;
  RETURN _code;
END $$;

-- بدأت كفالةٌ الآن: أ.
CREATE FUNCTION pg_temp.started(_r pg_temp.cp_req) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _s public.sponsorships; _over NUMERIC; _o NUMERIC;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _r.s;
  IF _r.once THEN RETURN; END IF;
  _o := pg_temp.others(_r.kid, _s.sponsor_id, NULL, true);
  _over := _s.amount - GREATEST(pg_temp.need_of(_r.kid) - _o, 0);
  -- زيادةٌ رآها، أو نقصت الحاجة بعد أن فتح صفحته فقيل له: ويكون مكانُه حينها قد وسعه بالحاجة التي رآها، أو لا أحد غيره.
  IF _over >= 1 AND NOT (_s.exceeds_gap AND (_over - _r.chosen < 1 OR (EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _r.s AND entity = 'sponsorship_need_fell')
       AND (_o = 0 OR _s.amount - _r.chosen - ((SELECT max(d.need) FROM pg_temp.cp_door d JOIN public.sponsorship_payments p ON p.id = d.src WHERE p.sponsorship_id = _r.s) - _o) < 1)))) THEN
    PERFORM pg_temp.broken('أ كُفل فوق حاجته بصمت', 'ر' || _r.n || ' زاد ' || _over || ' واختار ' || _r.chosen); END IF;
END $$;

-- خطوةٌ واحدة. جوابها كلمةٌ تُكتب في السجلّ، وما بدأ بـ`-` لم يفعل شيئاً.
CREATE FUNCTION pg_temp.act(_op TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _kid UUID; _r pg_temp.cp_req; _g pg_temp.cp_guest; _x RECORD; _t TEXT; _n NUMERIC; _seen NUMERIC; _j JSONB; _i INTEGER; _at TIMESTAMPTZ; _who TEXT; _back BOOLEAN; _ways TEXT[] := '{}'; _ns INTEGER[] := '{}';
BEGIN
  _kid := NULLIF(current_setting('cp.kid'), '')::uuid;
  IF _kid IS NULL THEN SELECT id INTO _kid FROM pg_temp.cp_kid ORDER BY n OFFSET pg_temp.rnd((SELECT count(*)::int FROM pg_temp.cp_kid)) LIMIT 1; END IF;
  CASE _op
  WHEN 'ask' THEN
    _who := COALESCE(NULLIF(current_setting('cp.who'), ''), pg_temp.one('m1', 'm2', 'm3')); _n := pg_temp.one('25', '50', '60', '100', '100', '130')::numeric;
    -- رأى الصفحة الآن، أو رآها قبل أن يتغيّر ما عليها.
    _seen := GREATEST(_n - GREATEST(pg_temp.need_of(_kid) - pg_temp.others(_kid, pg_temp.who(_who), NULL), 0), 0);
    IF pg_temp.rnd(4) = 0 THEN _seen := 0; END IF;
    _t := pg_temp.fo_ask(pg_temp.who(_who), _kid, _n, _seen, COALESCE(NULLIF(current_setting('cp.type'), ''), CASE pg_temp.rnd(5) WHEN 0 THEN 'one_time' WHEN 1 THEN 'partial' ELSE 'monthly' END));
    IF NOT pg_temp.is_id(_t) THEN
      IF _t LIKE '%uq_sponsorship%' THEN RETURN '-له طلب'; END IF;
      IF _t NOT IN ('child_reserved', 'request_too_big') OR pg_temp.others(_kid, pg_temp.who(_who), NULL) = 0 THEN PERFORM pg_temp.broken('ب رُدّ بلا سبب', _who || ' ' || _n || ' رأى ' || _seen || ': ' || _t); END IF;
      RETURN '-' || _t; END IF;
    -- ولا أحد غيره على الطفل: حاجتُه كلّها على الصفحة، وما زاد عنها رآه وإن لم يقله متصفّحه.
    IF pg_temp.others(_kid, pg_temp.who(_who), NULL) = 0 THEN _seen := GREATEST(_n - pg_temp.need_of(_kid), 0); END IF;
    INSERT INTO pg_temp.cp_req SELECT count(*) + 1, _t::uuid, _who, _kid, _n, _seen, (SELECT type = 'one_time' FROM public.sponsorships WHERE id = _t::uuid) FROM pg_temp.cp_req RETURNING * INTO _r;
    RETURN 'ر' || _r.n || ' ' || _who || ' ' || _n || ' رأى ' || _seen;
  WHEN 'card', 'bank' THEN
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status = 'pending_payment' ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    _t := pg_temp.open_door(_r, _op); RETURN CASE WHEN _t = 'ok' THEN '' ELSE '-' END || 'ر' || _r.n || ' ' || _t;
  WHEN 'charge', 'charge_late' THEN
    -- صفحةٌ فُتحت يوماً ودُفعت: الآن ولو انقضى حجزها، أو في يومها ولم يصل خبرُه إلا الآن.
    SELECT r.*, d.n AS d, d.at, d.src AS page, p.provider_checkout_id AS co,
           s.type || CASE WHEN s.status = 'cancelled' THEN ' closed' WHEN p.failure_reason LIKE '%amount%' THEN ' amount' WHEN p.failure_reason IS NOT NULL THEN CASE WHEN p.amount <> s.amount THEN ' expired amount' ELSE ' expired' END WHEN p.held_until IS NULL AND NOT r.once THEN ' old' ELSE ' open' END AS shape INTO _x FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s JOIN public.sponsorship_payments p ON p.sponsorship_id = r.s JOIN pg_temp.cp_door d ON d.src = p.id AND d.kind = 'card'
     WHERE p.status IN ('pending', 'failed') AND d.at > now() - interval '6 days' AND NOT EXISTS (SELECT 1 FROM pg_temp.cp_money m WHERE m.ref = 'ch' || d.n) ORDER BY r.n::text = current_setting('cp.want') DESC, (p.amount <> s.amount AND s.status = 'pending_payment') DESC, hashtextextended(d.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    SELECT * INTO _r FROM pg_temp.cp_req WHERE n = _x.n;
    -- يُخصم ما على الصفحة التي دفعها، وإن غيّر مبلغه بعد أن فتحها: وهو مبلغه من الآن، وما زاد عن حاجة الطفل يومها رآه. وما لا يُعرف ما رآه فحاجةُ اليوم.
    SELECT p.amount INTO _n FROM public.sponsorship_payments p WHERE p.id = _x.page;
    IF _n <> _r.amount AND (SELECT status = 'pending_payment' FROM public.sponsorships WHERE id = _r.s) THEN
      UPDATE pg_temp.cp_req SET amount = _n, chosen = GREATEST(_n - COALESCE((SELECT need FROM pg_temp.cp_door WHERE src = _x.page), pg_temp.need_of(_r.kid)), 0) WHERE n = _r.n RETURNING * INTO _r; END IF;
    _at := CASE _op WHEN 'charge' THEN now() ELSE LEAST(_x.at + make_interval(hours => pg_temp.rnd(24)), now()) END; _t := 'ch' || _x.d;
    _back := pg_temp.must_return(_r, _at);
    _j := pg_temp.fo_card(_r.s, _t, _at, _n, CASE pg_temp.rnd(2) WHEN 0 THEN _x.co END);
    INSERT INTO pg_temp.cp_shape VALUES (_x.shape) ON CONFLICT DO NOTHING;
    IF COALESCE(_j->>'reason', _j->>'outcome') <> (CASE WHEN _back THEN 'charge_after_end' ELSE 'recorded' END) THEN
      PERFORM pg_temp.broken('أ حكمُ الخصم', 'ر' || _r.n || ' دُفع ' || _at || ' وقيل ' || _j::text); END IF;
    INSERT INTO pg_temp.cp_money VALUES (_t, _r.s, _r.kid, CASE WHEN _back THEN 'back' ELSE 'kept' END);
    RETURN 'ر' || _r.n || ' ' || _t || CASE WHEN _back THEN ' يُردّ' ELSE ' قُيّد' END;
  WHEN 'record' THEN
    -- حوّل ثم سُجّل: لأيّ طلبٍ لم يبدأ، أُعلن له تحويلٌ أو لا.
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s WHERE s.started_at IS NULL AND NOT EXISTS (SELECT 1 FROM pg_temp.cp_money m WHERE m.ref = 'BK-' || r.n) ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    _j := pg_temp.fo_as(pg_temp.who('a1'), format('confirm_manual_transfer(%L, %s, %L, %L, %L)', _r.s, _r.amount, 'USD', public.transfer_today(), 'BK-' || _r.n));
    IF _j->>'state' IS DISTINCT FROM 'recorded' THEN
      IF EXISTS (SELECT 1 FROM public.manual_transfer_recordings WHERE sponsorship_id = _r.s) OR EXISTS (SELECT 1 FROM public.manual_transfer_reconciliations WHERE sponsorship_id = _r.s) THEN RETURN '-مسجَّل'; END IF;
      -- لا يُردّ مالٌ وصل إلا وصفحةُ البطاقة مفتوحةٌ وحدها: يُعاد حين تُغلق.
      IF EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _r.s AND status = 'pending' AND provider = 'fake')
         AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _r.s AND provider = 'manual' AND status IN ('pending', 'failed')) THEN RETURN '-صفحة'; END IF;
      PERFORM pg_temp.broken('ج تحويلٌ لا يُسجَّل', 'ر' || _r.n || ' ' || _j::text); END IF;
    RETURN 'ر' || _r.n;
  WHEN 'confirm', 'withdraw' THEN
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.manual_transfer_recordings m ON m.sponsorship_id = r.s ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    IF _op = 'withdraw' THEN
      _j := pg_temp.fo_as(pg_temp.who(pg_temp.one('a1', 'a2')), format('admin_transfer_recording_withdraw(%L, %L)', _r.s, 'سُجّل على غير صاحبه'));
      IF pg_temp.code(_j) <> 'ok' OR EXISTS (SELECT 1 FROM public.manual_transfer_recordings WHERE sponsorship_id = _r.s) THEN PERFORM pg_temp.broken('ج تسجيلٌ لا يُسحب', _j::text); END IF;
      RETURN 'ر' || _r.n; END IF;
    PERFORM pg_temp.confirm(_r); RETURN 'ر' || _r.n || ' ' || (SELECT what FROM pg_temp.cp_money WHERE ref = 'BK-' || _r.n);
  WHEN 'end' THEN
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status = 'pending_payment' ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    _t := pg_temp.code(pg_temp.fo_as(pg_temp.who('a2'), format('admin_request_end(%L, %L)', _r.s, 'لم يصل شيء')));
    IF _t = 'page_open' AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _r.s AND status = 'pending' AND provider = 'fake')
       OR _t = 'money_recorded' AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_recordings WHERE sponsorship_id = _r.s) OR _t NOT IN ('ok', 'page_open', 'money_recorded') THEN PERFORM pg_temp.broken('ج لا يُنهى', 'ر' || _r.n || ' ' || _t); END IF;
    RETURN CASE WHEN _t = 'ok' THEN '' ELSE '-' END || 'ر' || _r.n || ' ' || _t;
  WHEN 'cancel' THEN
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status IN ('pending_payment', 'active', 'paused') ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    _t := pg_temp.fo_as(pg_temp.who(_r.who), format('sponsor_cancel_sponsorship(%L)', _r.s))->>'status';
    RETURN CASE WHEN _t IS NULL THEN '-' ELSE '' END || 'ر' || _r.n || ' ' || COALESCE(_t, 'مجدوَل');
  WHEN 'need' THEN
    _n := pg_temp.one('50', '60', '100', '150')::numeric; UPDATE public.orphans SET monthly_need = _n WHERE id = _kid; RETURN 'حاجة ' || (SELECT n FROM pg_temp.cp_kid WHERE id = _kid) || ' ' || _n;
  WHEN 'amount' THEN
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status IN ('pending_payment', 'active') AND s.provider_subscription_id IS NULL ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    -- وكثيراً ما تكون صفحته مفتوحةً حين يغيّره، ثم يدفع منها.
    IF pg_temp.rnd(3) > 0 AND (SELECT status = 'pending_payment' FROM public.sponsorships WHERE id = _r.s) THEN PERFORM pg_temp.open_door(_r, 'card'); END IF;
    _n := pg_temp.one('30', '60', '100')::numeric; _seen := (SELECT amount FROM public.sponsorships WHERE id = _r.s);
    _back := NOT _r.once AND _n > _seen AND _n - GREATEST(pg_temp.need_of(_r.kid) - pg_temp.others(_r.kid, pg_temp.who(_r.who), NULL), 0) >= 1;
    _j := pg_temp.fo_as(pg_temp.who(_r.who), format('sponsor_change_amount(%L, %s)', _r.s, _n));
    IF _j->>'code' = 'request_too_big' IS DISTINCT FROM _back AND (_back OR _j ? 'code') AND _j->>'state' IS DISTINCT FROM '55000' THEN PERFORM pg_temp.broken('أ تغيير المبلغ', 'ر' || _r.n || ' إلى ' || _n || ' ' || _j::text); END IF;
    IF _j ? 'changed' THEN UPDATE pg_temp.cp_req SET amount = _n, chosen = GREATEST(chosen - GREATEST(_seen - _n, 0), 0) WHERE n = _r.n; END IF;
    RETURN CASE WHEN _j ? 'changed' THEN '' ELSE '-' END || 'ر' || _r.n || ' ' || _n;
  WHEN 'old' THEN
    -- ما فُتح قبل القاعدة: طلبٌ بكلّ صفحاته (وقد غيّر مبلغه يومها)، أو ضيف.
    SELECT r.* INTO _r FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status = 'pending_payment' ORDER BY r.n::text = current_setting('cp.want') DESC, hashtextextended(r.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    SELECT * INTO _g FROM pg_temp.cp_guest ORDER BY hashtextextended(n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _g.n IS NOT NULL AND (_r.n IS NULL OR pg_temp.rnd(3) = 0) THEN PERFORM pg_temp.fo_old(_g.g); UPDATE pg_temp.cp_door SET until = NULL, need = NULL WHERE src = _g.g; RETURN 'ض' || _g.n; END IF;
    IF _r.n IS NULL THEN RETURN '-'; END IF;
    IF pg_temp.rnd(2) = 0 AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_recordings WHERE sponsorship_id = _r.s) THEN _n := pg_temp.one('30', '60', '100')::numeric; UPDATE pg_temp.cp_req SET amount = _n WHERE n = _r.n; END IF;
    PERFORM pg_temp.fo_old(_r.s, _n);
    UPDATE pg_temp.cp_door SET until = NULL, need = NULL WHERE src IN (SELECT id FROM public.sponsorship_payments WHERE sponsorship_id = _r.s); RETURN 'ر' || _r.n || COALESCE(' ' || _n, '');
  WHEN 'guest' THEN
    _t := COALESCE(NULLIF(current_setting('cp.who'), ''), pg_temp.one('d1', 'd2', 'd3'));
    _back := pg_temp.others(_kid, NULL, pg_temp.of_device(_t)) > 0;
    _who := pg_temp.fo_guest(_kid, _t, LEAST(pg_temp.need_of(_kid), 100));
    IF pg_temp.is_id(_who) = _back OR (_back AND _who <> 'child_taken') THEN PERFORM pg_temp.broken('ب بابُ الضيف', _t || ' قيل ' || _who || ' وعلى الطفل ' || pg_temp.others(_kid, NULL, pg_temp.of_device(_t))); END IF;
    IF _back THEN RETURN '-محجوز'; END IF;
    INSERT INTO pg_temp.cp_guest SELECT count(*) + 1, _who::uuid, _kid, _t, 'cp-' || pg_temp.one('m1', 'm2', 'm3', 'm' || right(_t, 1), 'm' || right(_t, 1), 'm' || right(_t, 1), 'x' || count(*)) || '@example.test' FROM pg_temp.cp_guest RETURNING * INTO _g;
    PERFORM pg_temp.door(_t, _kid, _g.g, 'card', (SELECT held_until FROM public.guest_supports WHERE id = _g.g));
    RETURN 'ض' || _g.n || ' ' || _t;
  WHEN 'guest_pay', 'guest_late' THEN
    SELECT g.*, d.at INTO _x FROM pg_temp.cp_guest g JOIN public.guest_supports s ON s.id = g.g JOIN pg_temp.cp_door d ON d.src = g.g
     WHERE s.status IN ('pending_payment', 'cancelled') AND s.paid_at IS NULL AND d.at > now() - interval '6 days' ORDER BY g.n::text = current_setting('cp.want') DESC, hashtextextended(g.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    SELECT * INTO _g FROM pg_temp.cp_guest WHERE n = _x.n;
    _at := CASE _op WHEN 'guest_pay' THEN now() ELSE LEAST(_x.at + make_interval(hours => pg_temp.rnd(24)), now()) END;
    PERFORM pg_temp.guest_pay(_g, _at);
    RETURN 'ض' || _g.n || ' ' || (SELECT what FROM pg_temp.cp_money WHERE ref = 'gpay-' || _g.g);
  WHEN 'claim' THEN
    SELECT g.* INTO _g FROM pg_temp.cp_guest g JOIN public.guest_supports s ON s.id = g.g AND s.status = 'paid' JOIN pg_temp.cp_who w ON g.email = 'cp-' || w.tag || '@example.test' ORDER BY g.n::text = current_setting('cp.want') DESC, hashtextextended(g.n::text, (SELECT pg_temp.rnd(1000))) LIMIT 1;
    IF _g.n IS NULL THEN RETURN '-'; END IF;
    _j := pg_temp.fo_as((SELECT id FROM pg_temp.cp_who WHERE 'cp-' || tag || '@example.test' = _g.email), format('claim_guest_support(%L)', pg_temp.fo_token(_g.g)));
    IF COALESCE((_j->>'ok')::boolean, false) IS NOT TRUE THEN PERFORM pg_temp.broken('ج ضيفٌ دفع ولا يُربط', 'ض' || _g.n || ' ' || _j::text); END IF;
    -- أ) والضيف كالعضو: نقصت الحاجة عمّا رآه حين فتح صفحته فيُقال له مرّة، وتُكتب الزيادة. وما لم تنقص لا يُقال فيه شيء.
    FOR _x IN SELECT s.id, s.exceeds_gap, s.amount - pg_temp.need_of(_g.kid) AS over, COALESCE(LEAST(d.need, s.amount) - pg_temp.need_of(_g.kid) >= 1 AND d.need IS NOT NULL, false) AS fell, (SELECT count(*) FROM public.notifications n WHERE n.entity_id = s.id AND n.entity = 'sponsorship_need_fell') AS told
                FROM public.sponsorships s JOIN pg_temp.cp_door d ON d.src = _g.g WHERE s.id = (_j->>'sponsorship_id')::uuid LOOP
      IF _x.told <> _x.fell::int OR _x.exceeds_gap <> (_x.over >= 1) THEN PERFORM pg_temp.broken('أ كُفل فوق حاجته بصمت', 'ض' || _g.n || ' زاد ' || _x.over || ' وقيل له ' || _x.told); END IF;
    END LOOP;
    RETURN 'ض' || _g.n || ' ' || (_j->>'code');
  WHEN 'pass' THEN
    _t := pg_temp.one('2 hours', '20 hours', '25 hours', '25 hours', '3 days', '15 days');
    PERFORM pg_temp.pass(_t::interval); RETURN _t;
  WHEN 'race' THEN
    -- اثنان على طفلٍ واحد: انقضى حجزُ أوّلهما ففتح الثاني، ثم دفع كلاهما بأيّ ترتيب.
    PERFORM set_config('cp.kid', _kid::text, true); _t := '';
    FOR _i IN 1..2 LOOP
      _ways[_i] := pg_temp.one('m' || _i, 'm' || _i, 'd' || _i); PERFORM set_config('cp.who', _ways[_i], true), set_config('cp.want', '', true);
      IF _ways[_i] LIKE 'd%' THEN _who := pg_temp.act('guest'); _ns[_i] := (SELECT max(n) FROM pg_temp.cp_guest);
      ELSE
        _who := pg_temp.act('ask'); _ns[_i] := (SELECT max(n) FROM pg_temp.cp_req WHERE who = _ways[_i] AND kid = _kid);
        PERFORM set_config('cp.want', _ns[_i]::text, true); _who := _who || ' ' || pg_temp.act(pg_temp.one('card', 'card', 'bank'));
      END IF;
      _t := _t || _who || ' '; PERFORM set_config('cp.who', '', true);
      IF _i = 1 THEN _who := pg_temp.one('20 hours', '25 hours', '25 hours', '3 days', '14 days'); PERFORM pg_temp.pass(_who::interval); _t := _t || _who || ' '; END IF;
    END LOOP;
    -- وقد تنقص حاجته وصفحتاهما مفتوحتان.
    IF pg_temp.rnd(3) = 0 THEN UPDATE public.orphans SET monthly_need = 50 WHERE id = _kid; _t := _t || 'حاجته 50 '; END IF;
    _back := pg_temp.rnd(2) = 0;
    FOR _i IN 1..2 LOOP
      _n := CASE WHEN _back THEN 3 - _i ELSE _i END; PERFORM set_config('cp.want', _ns[_n]::text, true);
      _t := _t || pg_temp.act(CASE WHEN _ways[_n] LIKE 'd%' THEN pg_temp.one('guest_pay', 'guest_late') ELSE pg_temp.one('charge', 'charge_late', 'record') END) || ' ';
      PERFORM pg_temp.check_all();
    END LOOP;
    PERFORM set_config('cp.want', '', true), set_config('cp.kid', '', true); RETURN _t;
  WHEN 'story' THEN
    -- صفحةٌ واحدة من أوّلها حتى تُدفع: كلُّ نوعٍ من الطلبات بكلّ ما يجري لصفحته، والبذرة تختار.
    _i := current_setting('cp.seed')::int % 18; PERFORM set_config('cp.kid', _kid::text, true), set_config('cp.want', '', true), set_config('cp.type', (ARRAY['monthly', 'partial', 'one_time'])[1 + _i % 3], true);
    _t := pg_temp.act('ask'); PERFORM set_config('cp.type', '', true);
    IF _t NOT LIKE '-%' THEN
      PERFORM set_config('cp.want', (SELECT max(n) FROM pg_temp.cp_req)::text, true); _t := _t || ' ' || pg_temp.act('card');
      IF _i / 3 IN (1, 3) THEN PERFORM pg_temp.pass('25 hours'); _t := _t || ' 25 hours'; END IF;
      _t := _t || ' ' || COALESCE(pg_temp.act(CASE _i / 3 WHEN 2 THEN 'amount' WHEN 3 THEN 'amount' WHEN 4 THEN 'cancel' WHEN 5 THEN 'old' END), '') || ' ' || pg_temp.act(pg_temp.one('charge', 'charge_late')); END IF;
    PERFORM set_config('cp.want', '', true), set_config('cp.kid', '', true); RETURN _t;
  WHEN 'greedy' THEN
    -- واحدٌ يفتح على كلّ الأطفال ولا يدفع: ثلاثةٌ يُحجزون، وما بعدهم يُفتح ولا يُغلق على غيره.
    IF (SELECT count(*) FROM pg_temp.cp_kid) < 5 THEN RETURN '-'; END IF;
    _who := pg_temp.one('m1', 'm2', 'm3', 'd1'); PERFORM set_config('cp.who', _who, true); _t := _who || ':';
    FOR _x IN SELECT k.id FROM pg_temp.cp_kid k ORDER BY k.n LOOP
      PERFORM set_config('cp.kid', _x.id::text, true), set_config('cp.want', '', true);
      IF _who LIKE 'd%' THEN _t := _t || ' ' || pg_temp.act('guest');
      ELSE
        _t := _t || ' ' || pg_temp.act('ask'); PERFORM set_config('cp.want', (SELECT max(n) FROM pg_temp.cp_req WHERE who = _who AND kid = _x.id)::text, true);
        IF current_setting('cp.want') <> '' THEN _t := _t || ' ' || pg_temp.act('bank'); END IF; END IF;
    END LOOP;
    PERFORM set_config('cp.want', '', true), set_config('cp.kid', '', true), set_config('cp.who', '', true); RETURN _t;
  ELSE RETURN '-'; END CASE;
END $$;
-- وقتٌ يمضي على ما في القاعدة وعلى دفتر الشاهد، ثم تدور المهامّ التي تدور كلّ ساعة.
CREATE FUNCTION pg_temp.pass(_by INTERVAL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE pg_temp.cp_door SET at = at - _by, until = until - _by;
  PERFORM pg_temp.fo_pass(_by), public.guest_release_lapsed_resumes(), public.apply_due_sponsorship_transitions();
END $$;
-- مالٌ وصل لطلبٍ في وقت كذا: هل يعود؟ ما أُلغي قبل أن يبدأ يعود ماله دائماً. وداخل حجزه لا يسبقه إلا من دفع، وبالحاجة التي رآها. ولا يُردّ لأن الحاجة نقصت.
CREATE FUNCTION pg_temp.must_return(_r pg_temp.cp_req, _at TIMESTAMPTZ) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE _s public.sponsorships; _in BOOLEAN; _need NUMERIC; _o NUMERIC;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _r.s;
  IF _s.started_at IS NOT NULL THEN RETURN public.sponsorship_ended_at(_s, _at); END IF;
  IF _s.status = 'cancelled' THEN RETURN true; END IF;
  IF _r.once THEN RETURN false; END IF;
  SELECT count(*) > 0, max(d.need) INTO _in, _need FROM pg_temp.cp_door d JOIN public.sponsorship_payments p ON p.id = d.src AND p.sponsorship_id = _r.s WHERE d.until > _at AND d.at <= _at + interval '1 hour';
  _o := pg_temp.others(_r.kid, _s.sponsor_id, NULL, _in);
  RETURN _o = 'Infinity' OR _o > 0 AND _r.amount - GREATEST(GREATEST(pg_temp.need_of(_r.kid), _need) - _o, 0) - _r.chosen >= 1;
END $$;
-- دفعةٌ رُفع لمديرٍ أن مبلغها غيرُ المتّفق عليه.
CREATE FUNCTION pg_temp.mismatch(_payment UUID) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'amount_mismatch' AND detail->>'payment_id' = _payment::text) $$;
CREATE FUNCTION pg_temp.confirm(_r pg_temp.cp_req) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _back BOOLEAN; _m public.manual_transfer_recordings; _at TIMESTAMPTZ;
BEGIN
  SELECT * INTO _m FROM public.manual_transfer_recordings WHERE sponsorship_id = _r.s;
  _at := GREATEST(_m.value_date::timestamp AT TIME ZONE 'Asia/Riyadh', (SELECT min(created_at) FROM public.sponsorship_payments WHERE sponsorship_id = _r.s AND provider = 'manual'));
  _back := pg_temp.must_return(_r, _at) OR (SELECT status <> 'pending_payment' FROM public.sponsorships WHERE id = _r.s);
  _j := pg_temp.fo_as(pg_temp.who('a2'), format('confirm_manual_transfer(%L, %s, %L, %L, %L, true, %L)', _r.s, _m.received_amount, 'USD', _m.value_date, _m.bank_reference, 'غيّر صاحبه المبلغ بعد أن سُجّل'));
  IF _j->>'state' IS DISTINCT FROM 'confirmed' OR (_j ? 'returned') <> _back THEN PERFORM pg_temp.broken('ج تأكيد التحويل', 'ر' || _r.n || CASE WHEN _back THEN ' يُردّ ' ELSE ' يُقبل ' END || _j::text); END IF;
  INSERT INTO pg_temp.cp_money VALUES (_m.bank_reference, _r.s, _r.kid, CASE WHEN _back THEN 'back' ELSE 'kept' END);
END $$;
CREATE FUNCTION pg_temp.guest_pay(_g pg_temp.cp_guest, _at TIMESTAMPTZ) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _true TEXT; _mine UUID[] := pg_temp.of_device(_g.device); _in BOOLEAN := (SELECT COALESCE(until > _at, false) FROM pg_temp.cp_door WHERE src = _g.g);
BEGIN
  _true := CASE WHEN EXISTS (SELECT 1 FROM public.guest_supports x JOIN pg_temp.cp_guest c ON c.g = x.id WHERE x.orphan_id = _g.kid AND x.id <> _g.g AND c.email = _g.email
                       AND (x.status = 'paid' AND x.reserved_until > now() OR x.status = 'claimed' AND EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = x.sponsorship_id AND s.status IN ('active', 'paused')))) THEN 'paid_twice'
                -- من دفع على جهازه هو يسبق كذلك: شهرُ شخصين لا يكون لطفلٍ واحد.
                WHEN pg_temp.others(_g.kid, NULL, ARRAY[_g.g], true) > 0 OR (NOT _in AND pg_temp.others(_g.kid, NULL, _mine) > 0) THEN 'child_taken'
                WHEN EXISTS (SELECT 1 FROM public.guest_supports x JOIN pg_temp.cp_guest c ON c.g = x.id WHERE x.orphan_id <> _g.kid AND x.status = 'paid' AND x.reserved_until > now() AND c.email = _g.email) THEN 'email_reservation_limit' END;
  _j := pg_temp.fo_guest_paid(_g.g, _g.email, _at);
  IF COALESCE((_j->>'reserved')::boolean, false) <> (_true IS NULL) OR _j->>'reason' IS DISTINCT FROM _true THEN PERFORM pg_temp.broken('أ حكمُ دفعة الضيف', 'ض' || _g.n || ' ' || _g.email || ' الحقّ ' || COALESCE(_true, 'يُحجز') || ' وقيل ' || _j::text); END IF;
  INSERT INTO pg_temp.cp_money VALUES ('gpay-' || _g.g, _g.g, _g.kid, CASE WHEN _true IS NULL THEN 'kept' ELSE 'back' END);
END $$;

-- بعد كلّ خطوة.
CREATE FUNCTION pg_temp.check_all() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _x RECORD; _t TEXT; _r pg_temp.cp_req; _j JSONB; _mine JSONB := '{}'; _k RECORD;
BEGIN
  -- أ) ما بدأ الآن.
  FOR _r IN SELECT r.* FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.status = 'active' WHERE r.s NOT IN (SELECT s FROM pg_temp.cp_was) LOOP
    PERFORM pg_temp.started(_r); INSERT INTO pg_temp.cp_was VALUES (_r.s); END LOOP;
  SELECT string_agg(k.n::text, ',') INTO _t FROM pg_temp.cp_kid k WHERE (SELECT count(*) FROM public.guest_supports g WHERE g.orphan_id = k.id AND g.status = 'paid' AND g.reserved_until > now())
     + (SELECT count(DISTINCT s.sponsor_id) FROM public.sponsorships s WHERE s.orphan_id = k.id AND s.type <> 'one_time' AND s.status IN ('active', 'paused')) > 1
     AND EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.orphan_id = k.id AND g.status = 'paid' AND g.reserved_until > now());
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('أ شهرُ ضيفٍ محجوز ومعه غيرُه', 'طفل ' || _t); END IF;
  SELECT string_agg(k.n || ' ' || o.funded_monthly, ',') INTO _t FROM pg_temp.cp_kid k JOIN public.orphans o ON o.id = k.id
   WHERE o.funded_monthly <> COALESCE((SELECT sum(s.amount) FROM public.sponsorships s WHERE s.orphan_id = k.id AND s.type <> 'one_time' AND s.status IN ('active', 'paused')), 0);
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('أ المموَّل غيرُ كفالاته', _t); END IF;
  -- وكفالةٌ بدأت بدفعةٍ بمبلغها ثم دُفعت لها صفحةٌ أخرى بغيره: بندٌ لمديرٍ باسم الدفعة، لا مبلغٌ يتبدّل.
  SELECT string_agg('ر' || r.n || ' ' || s.amount || ' ويُخصم ' || p.amount, ',') INTO _t FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s
    JOIN public.sponsorship_payments p ON p.sponsorship_id = s.id AND p.status = 'paid' AND p.provider = 'fake' WHERE p.amount <> s.amount
     AND NOT (pg_temp.mismatch(p.id) AND EXISTS (SELECT 1 FROM public.sponsorship_payments b WHERE b.sponsorship_id = s.id AND b.status = 'paid' AND NOT pg_temp.mismatch(b.id)));
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('أ كفالةٌ تقرأ غيرَ ما يُخصم منها', _t); END IF;
  -- ج) كلّ مالٍ وصل في مكانٍ واحد، وكما قيل حين وصل.
  SELECT string_agg(m.ref || ' ' || m.what || ' ' || paid || '/' || due || '/' || held, ',') INTO _t FROM pg_temp.cp_money m
   CROSS JOIN LATERAL (SELECT
     (SELECT count(*) FROM public.sponsorship_payments p WHERE p.sponsorship_id = m.src AND p.status = 'paid' AND m.ref IN (p.provider_payment_id, p.provider_ref)) AS paid,
     (SELECT count(*) FROM public.money_issues i WHERE i.sponsorship_id = m.src AND i.status = 'open' AND (i.kind = 'charge_after_end' AND i.provider_payment_id = m.ref OR i.kind = 'refund_due' AND m.ref LIKE 'BK-%')) AS due,
     (SELECT count(*) FROM public.guest_supports g WHERE g.id = m.src AND g.status = CASE m.what WHEN 'back' THEN 'needs_review' ELSE g.status END AND g.status IN ('paid', 'claimed', 'needs_review')) AS held) q
   WHERE NOT CASE WHEN m.ref LIKE 'gpay%' THEN held = 1 WHEN m.what = 'kept' THEN paid = 1 AND due = 0 WHEN m.ref LIKE 'ch%' THEN paid = 0 AND due = 1 ELSE paid = 1 AND due = 1 END;
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('ج مالٌ بلا مكان', _t); END IF;
  -- هـ) ما يقرؤه كلّ عضو عن طلباته.
  FOR _x IN SELECT w.tag FROM pg_temp.cp_who w WHERE w.tag LIKE 'm%' LOOP
    _mine := _mine || COALESCE((SELECT jsonb_object_agg(x->>'id', x) FROM jsonb_array_elements(pg_temp.fo_as(pg_temp.who(_x.tag), 'my_requests()')) x), '{}'); END LOOP;
  FOR _x IN SELECT r.*, s.status, s.started_at, s.type FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s ORDER BY r.n LOOP
    _j := _mine->_x.s::text; SELECT * INTO _r FROM pg_temp.cp_req WHERE n = _x.n;
    _t := CASE WHEN _x.started_at IS NOT NULL THEN NULL WHEN EXISTS (SELECT 1 FROM pg_temp.cp_money WHERE src = _x.s AND what = 'back') THEN 'returning'
               WHEN EXISTS (SELECT 1 FROM public.manual_transfer_recordings WHERE sponsorship_id = _x.s) THEN 'recorded' WHEN _x.status <> 'pending_payment' THEN 'ended'
               ELSE CASE pg_temp.true_cause(_r) WHEN 'ok' THEN 'may_pay' WHEN 'child_taken' THEN 'taken' ELSE 'too_big' END END;
    IF _j->>'state' IS DISTINCT FROM _t THEN PERFORM pg_temp.broken('هـ ما يُقرأ عن الطلب', 'ر' || _x.n || ' يقرأ ' || COALESCE(_j->>'state', 'لا شيء') || ' والحقّ ' || COALESCE(_t, 'بدأت')); END IF;
    IF _t = 'too_big' AND (_j->>'room')::numeric IS DISTINCT FROM GREATEST(pg_temp.need_of(_x.kid) - pg_temp.others(_x.kid, pg_temp.who(_x.who), NULL), 0) THEN PERFORM pg_temp.broken('هـ كم بقي', 'ر' || _x.n || ' ' || _j::text); END IF;
    IF _t = 'may_pay' AND (_j->>'held_until')::timestamptz IS DISTINCT FROM (SELECT max(d.until) FROM pg_temp.cp_door d JOIN public.sponsorship_payments p ON p.id = d.src AND p.status = 'pending' WHERE p.sponsorship_id = _x.s AND d.until > now()) THEN PERFORM pg_temp.broken('هـ إلى متى يُحجز', 'ر' || _x.n || ' ' || _j::text); END IF;
  END LOOP;
  SELECT string_agg('ر' || r.n, ',') INTO _t FROM pg_temp.cp_req r WHERE (SELECT count(*) FROM pg_temp.cp_money m WHERE m.src = r.s AND m.what = 'back')
     > (SELECT count(*) FROM public.notifications n WHERE n.entity_id = r.s AND n.entity IN ('sponsorship_charge_mistake', 'sponsorship_transfer_taken', 'sponsorship_transfer_back'));
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('هـ عاد مالُه ولم يُقل له', _t); END IF;
  -- ومن دفع لطلبٍ لم يبدأ دفع بيده: يُقال له لماذا يعود، لا «خُصم بالخطأ».
  SELECT string_agg('ر' || r.n, ',') INTO _t FROM pg_temp.cp_req r JOIN public.sponsorships s ON s.id = r.s AND s.started_at IS NULL JOIN public.notifications n ON n.entity_id = r.s AND n.entity = 'sponsorship_charge_mistake';
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('هـ قيل خُصم بالخطأ وهو من دفع', _t); END IF;
  -- د) ما يُعرض عن الطفل هو ما بقي.
  FOR _k IN SELECT k.*, public.child_offer(k.id) AS o, pg_temp.others(k.id, NULL, NULL) AS on_it, (SELECT COALESCE(sum(s.amount), 0) FROM public.sponsorships s WHERE s.orphan_id = k.id AND s.type <> 'one_time' AND s.status IN ('active', 'paused')) AS paid, pg_temp.need_of(k.id) AS need FROM pg_temp.cp_kid k ORDER BY k.n LOOP
    IF (_k.o->>'room')::numeric <> GREATEST(_k.need - _k.on_it, 0) OR (_k.o->>'guest')::boolean <> (_k.on_it = 0 AND (SELECT status = 'approved' FROM public.orphans WHERE id = _k.id))
       OR _k.o->>'state' <> (CASE WHEN _k.on_it = 0 THEN 'open' WHEN _k.on_it < _k.need THEN 'part' WHEN _k.paid < _k.need THEN 'reserved' ELSE 'full' END) THEN
      PERFORM pg_temp.broken('د ما تعرضه صفحة الطفل', 'طفل ' || _k.n || ' عليه ' || _k.on_it || ' من ' || _k.need || ' وتقول ' || _k.o::text); END IF;
  END LOOP;
END $$;
-- ب) من يحجز مكاناً الآن ويقرأ «ادفع»: لو دفع الآن قُبل ماله. تُجرَّب ثم تُمحى.
CREATE FUNCTION pg_temp.try_paying() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _x RECORD; _j JSONB; _r pg_temp.cp_req; _why TEXT;
BEGIN
  FOR _x IN SELECT r.n, r.s, r.who, d.kind, d.n AS d, NULL::uuid AS g FROM pg_temp.cp_door d JOIN public.sponsorship_payments p ON p.id = d.src AND p.status = 'pending' JOIN pg_temp.cp_req r ON r.s = p.sponsorship_id
              JOIN public.sponsorships s ON s.id = r.s AND s.status = 'pending_payment' WHERE (d.until > now() OR r.once) AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_recordings m WHERE m.sponsorship_id = r.s)
            UNION ALL SELECT g.n, NULL, NULL, 'guest', d.n, g.g FROM pg_temp.cp_door d JOIN pg_temp.cp_guest g ON g.g = d.src JOIN public.guest_supports s ON s.id = g.g AND s.status = 'pending_payment' WHERE d.until > now() LOOP
    _why := NULL;
    BEGIN
      IF _x.g IS NOT NULL THEN
        IF pg_temp.others((SELECT kid FROM pg_temp.cp_guest WHERE g = _x.g), NULL, ARRAY[_x.g], true) = 0 THEN
          _j := pg_temp.fo_guest_paid(_x.g, 'cp-try@example.test');
          IF NOT COALESCE((_j->>'reserved')::boolean, false) THEN _why := 'ض' || _x.n || ' ' || _j::text; END IF; END IF;
      ELSE
        SELECT * INTO _r FROM pg_temp.cp_req WHERE n = _x.n;
        IF pg_temp.true_cause(_r) = 'ok' THEN
          IF _x.kind = 'card' THEN _j := pg_temp.fo_card(_r.s, 'try'); IF _j->>'outcome' <> 'recorded' THEN _why := 'ر' || _x.n || ' ' || _j::text; END IF;
          ELSE
            PERFORM pg_temp.fo_as(pg_temp.who('a1'), format('confirm_manual_transfer(%L, %s, %L, %L, %L)', _r.s, _r.amount, 'USD', public.transfer_today(), 'TRY-1'));
            _j := pg_temp.fo_as(pg_temp.who('a2'), format('confirm_manual_transfer(%L, %s, %L, %L, %L)', _r.s, _r.amount, 'USD', public.transfer_today(), 'TRY-1'));
            IF _j->>'state' IS DISTINCT FROM 'confirmed' OR _j ? 'returned' THEN _why := 'ر' || _x.n || ' ' || _j::text; END IF; END IF; END IF;
      END IF;
      RAISE EXCEPTION 'undo' USING ERRCODE = 'CP009';
    EXCEPTION WHEN SQLSTATE 'CP009' THEN NULL; END;
    IF _why IS NOT NULL THEN PERFORM pg_temp.broken('ب قيل له ادفع ورُدّ ماله', _why); END IF;
  END LOOP;
END $$;
-- في الآخر يأخذ كلّ أحدٍ خطوته: ما يُردّ رُدّ، وما سُجّل أُكّد، ومضت المدد. فلا يبقى على طفلٍ إلا من يكفله.
CREATE FUNCTION pg_temp.settle() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _r pg_temp.cp_req; _i RECORD; _j JSONB; _t TEXT;
BEGIN
  PERFORM set_config('cp.log', current_setting('cp.log') || ' | الختام', true);
  FOR _r IN SELECT r.* FROM pg_temp.cp_req r JOIN public.manual_transfer_recordings m ON m.sponsorship_id = r.s ORDER BY r.n LOOP
    PERFORM pg_temp.confirm(_r), pg_temp.check_all(); END LOOP;
  FOR _i IN SELECT i.*, r.n AS req FROM public.money_issues i JOIN pg_temp.cp_req r ON r.s = i.sponsorship_id WHERE i.status = 'open' AND i.kind IN ('refund_due', 'charge_after_end') ORDER BY r.n, i.kind LOOP
    IF _i.kind = 'charge_after_end' THEN PERFORM public.mark_provider_payment(_i.sponsorship_id, 'fake', _i.provider_payment_id, NULL, 'refunded', _i.amount, 'eb' || _i.provider_payment_id, 'rb' || _i.provider_payment_id, _i.currency);
    ELSE
      _j := pg_temp.fo_as(pg_temp.who('a1'), format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i.id, public.transfer_today(), 'RB-' || _i.req, 'رُدّ من حساب الندوة', _i.amount));
      IF pg_temp.code(_j) <> 'ok' THEN PERFORM pg_temp.broken('ج مالٌ يعود ولا يعيده أحد', 'ر' || _i.req || ' ' || _j::text); END IF;
      _j := pg_temp.fo_as(pg_temp.who('a2'), format('admin_bank_refund_decide(%L, true, %L, %L)', _i.id, 'راجعت الكشف', pg_temp.tf_out(_i.id)));
      IF pg_temp.code(_j) <> 'ok' THEN PERFORM pg_temp.broken('ج ردٌّ لا يُؤكَّد', 'ر' || _i.req || ' ' || _j::text); END IF; END IF;
    IF (SELECT status FROM public.money_issues WHERE id = _i.id) = 'open' THEN PERFORM pg_temp.broken('ج بندٌ لا يُغلق', 'ر' || _i.req || ' ' || _i.kind); END IF;
  END LOOP;
  PERFORM pg_temp.pass('45 days');
  FOR _r IN SELECT * FROM pg_temp.cp_req ORDER BY n LOOP
    _t := (SELECT x->>'state' FROM jsonb_array_elements(pg_temp.fo_as(pg_temp.who(_r.who), 'my_requests()')) x WHERE x->>'id' = _r.s::text);
    IF _t IN ('returning', 'recorded', 'checking', 'review', 'not_open') OR EXISTS (SELECT 1 FROM pg_temp.cp_money WHERE src = _r.s AND what = 'back') AND COALESCE(_t, 'returned') <> 'returned' THEN PERFORM pg_temp.broken('هـ حالٌ عالقة', 'ر' || _r.n || ' ' || _t); END IF;
  END LOOP;
  SELECT string_agg(k.n::text, ',') INTO _t FROM pg_temp.cp_kid k JOIN public.orphans o ON o.id = k.id WHERE public.guest_child_free(k.id) <> (o.funded_monthly = 0);
  IF _t IS NOT NULL THEN PERFORM pg_temp.broken('د طفلٌ مغلقٌ ولا أحد يكفله', _t); END IF;
END $$;

DO $run$
DECLARE _seed INTEGER; _i INTEGER; _n INTEGER; _op TEXT; _r TEXT; _bad INTEGER := 0; _said TEXT; _state TEXT; _ops TEXT[]; _o TEXT;
        _t0 TIMESTAMPTZ := clock_timestamp(); _steps INTEGER := 0; _from INTEGER := current_setting('cp.from')::int; _to INTEGER := current_setting('cp.to')::int;
        _org UUID := (SELECT org_id FROM public.transfer_settings WHERE status = 'active' AND country_code = 'SN' LIMIT 1);
BEGIN
  FOR _seed IN _from.._to LOOP
    PERFORM set_config('cp.seed', _seed::text, true), set_config('cp.k', '0', true), set_config('cp.log', '', true), set_config('cp.want', '', true), set_config('cp.kid', '', true), set_config('cp.who', '', true), set_config('cp.type', '', true);
    _ops := '{}';
    BEGIN
      WITH k AS (INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code, org_id)
        SELECT gen_random_uuid(), 'CP-' || n, 'طفل ' || n, 100, 'USD', 'approved', now(), 'SN', 'SN', _org FROM generate_series(1, (ARRAY[1, 2, 2, 5])[1 + _seed % 4]) n RETURNING id, code)
      INSERT INTO pg_temp.cp_kid SELECT split_part(code, '-', 2)::int, id FROM k;
      _i := 0; _n := 10 + pg_temp.rnd(12);
      FOR _tries IN 1..90 LOOP
        EXIT WHEN _i >= _n;
        _op := CASE WHEN _tries = 3 THEN 'story' ELSE pg_temp.one('ask', 'ask', 'ask', 'ask', 'card', 'card', 'card', 'card', 'bank', 'bank', 'charge', 'charge', 'charge', 'charge', 'charge_late', 'charge_late', 'record', 'record', 'confirm', 'confirm', 'withdraw', 'end', 'cancel', 'need', 'amount', 'old', 'old',
                             'guest', 'guest', 'guest_pay', 'guest_pay', 'guest_late', 'claim', 'claim', 'pass', 'pass', 'race', 'race', 'race', 'greedy') END;
        -- نصفُ الخطوات على آخر طلبٍ أو ضيف: ما يقع للواحد مرّتين يقع كثيراً.
        PERFORM set_config('cp.want', CASE pg_temp.rnd(2) WHEN 0 THEN (SELECT max(n) FROM pg_temp.cp_req)::text END, true);
        _r := pg_temp.act(_op);
        CONTINUE WHEN _r LIKE '-%';
        _i := _i + 1; _steps := _steps + 1; _ops := _ops || _op; PERFORM set_config('cp.log', current_setting('cp.log') || ' ؛ ' || _op || ' ' || _r, true);
        PERFORM pg_temp.check_all(); IF _i % 3 = 0 THEN PERFORM pg_temp.try_paying(); END IF;
      END LOOP;
      _ops := _ops || ARRAY(SELECT CASE WHEN ref LIKE 'ch%' THEN 'charge_back' WHEN ref LIKE 'BK%' THEN 'bank_back' ELSE 'guest_back' END FROM pg_temp.cp_money WHERE what = 'back')
                   || ARRAY(SELECT 'need_fell' FROM public.notifications n JOIN pg_temp.cp_req r ON r.s = n.entity_id WHERE n.entity = 'sponsorship_need_fell')
                   || ARRAY(SELECT 'old_page' FROM public.sponsorship_payments p JOIN pg_temp.cp_door d ON d.src = p.id JOIN pg_temp.cp_money m ON m.ref = 'ch' || d.n WHERE p.failure_reason LIKE 'amount_changed%')
                   || ARRAY(SELECT shape FROM pg_temp.cp_shape)
                   || ARRAY(SELECT 'need_fell_guest' FROM public.notifications n JOIN public.guest_supports g ON g.sponsorship_id = n.entity_id WHERE n.entity = 'sponsorship_need_fell');
      PERFORM pg_temp.settle();
      RAISE EXCEPTION 'undo' USING ERRCODE = 'CP008';
    EXCEPTION WHEN SQLSTATE 'CP008' THEN NULL;
      WHEN OTHERS THEN GET STACKED DIAGNOSTICS _said = MESSAGE_TEXT, _state = RETURNED_SQLSTATE; _bad := _bad + 1;
        RAISE WARNING 'البذرة %: % % %', _seed, CASE WHEN _state <> 'CP001' THEN _state ELSE '' END, _said, CASE WHEN _state <> 'CP001' THEN current_setting('cp.log') || ' ؛ ' || _op ELSE '' END;
    END;
    -- وما وقع من أثرٍ نادر يُعدّ كذلك: مالٌ عاد من كلّ طريق، وحاجةٌ نقصت فقيل.
    FOREACH _o IN ARRAY _ops LOOP INSERT INTO pg_temp.cp_ok AS k VALUES (_o, 1) ON CONFLICT (op) DO UPDATE SET n = k.n + 1; END LOOP;
    EXIT WHEN _bad >= 5;
  END LOOP;
  IF _bad > 0 THEN RAISE EXCEPTION 'FAIL — % من بذور % إلى % خالفت القاعدة', _bad, _from, _to; END IF;
  SELECT string_agg(o, ' ') INTO _said FROM unnest(ARRAY['ask', 'card', 'bank', 'charge', 'charge_late', 'record', 'confirm', 'withdraw', 'end', 'cancel', 'need', 'amount', 'guest', 'guest_pay', 'guest_late', 'claim', 'pass', 'race']
    || CASE WHEN _from = 1 THEN ARRAY['charge_back', 'bank_back', 'guest_back', 'need_fell', 'need_fell_guest', 'old_page', 'old']
      -- وكلُّ نوعٍ من الطلبات خُصم عليه وصفحتُه في كلّ حال.
      || ARRAY(SELECT t || ' ' || h FROM unnest(ARRAY['monthly', 'partial', 'one_time']) t, unnest(ARRAY['open', 'expired', 'amount', 'expired amount', 'closed', 'old']) h WHERE t <> 'one_time' OR h <> 'old') END) o WHERE NOT EXISTS (SELECT 1 FROM pg_temp.cp_ok WHERE op = o);
  IF _said IS NOT NULL AND _to - _from >= 99 THEN RAISE EXCEPTION 'FAIL — عمليةٌ لا تنجح أبداً لا تفحص شيئاً: %', _said; END IF;
  RAISE NOTICE 'PASS — البذور % إلى %: % خطوة في % ثانية، والقاعدة قائمة بعد كلّ خطوة (%)', _from, _to, _steps, round(extract(epoch FROM clock_timestamp() - _t0)), (SELECT string_agg(op || ' ' || n, '، ' ORDER BY op) FROM pg_temp.cp_ok);
END $run$;
ROLLBACK;
