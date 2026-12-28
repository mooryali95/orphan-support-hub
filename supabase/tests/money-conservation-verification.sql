-- ═══════════════════════════════════════════════════════════════
-- حفظُ المال: كلّ سنتٍ دُفع لطفلٍ له مكانٌ واحد، يراه أحد، ويستطيع أحدٌ أن يخطو به
-- ═══════════════════════════════════════════════════════════════
-- مئاتُ التتابعات العشوائية المبذورة من العمليات الحقيقية بدوالّها وأشخاصها، وبعد كلّ خطوة:
--   C1 مجموع أماكن كلّ دفعةٍ هو المدفوع، ولا مكانَ سالب، والأماكن تطابق الجداول نفسها.
--   C2 لا سنت في مكانين: لا يُعتمد ولا يُرسل ولا يُوعد أكثرُ ممّا بقي.
--   C3 لا شيء لم يُرسل يغيب عن قوائم الإدارة كلّها، ولا يصير «خارج النظام» ما صلُح يوماً للإرسال، ولا يفوت التنبيه.
--   C4 لا طريق مسدود: لكلّ محجوبٍ دورٌ ودالّةٌ تنقله، ولكلّ تحويلٍ خرج ماله نهايةٌ يُغلق بها، وما دُفع بحوالةٍ ولم يُرسل يُردّ
--      كلّه ولو على مرّتين.
--   C5 قرارُ خروج الطفل أو انتهاء الكفالة مفتوحٌ في لحظته، بكلّ شهرٍ لم يُرسل وبسببه. و«ننتظر» عمّا سُئل عنه وحده، والردّ
--      يشمل ما ظهر بعده، ولا يُقرَّر وفيها شهرٌ لم يُقل أسُوّي أم لا. وما دُفع عند جهةٍ لم يُفتح تحويلها يوماً لا يُسأل عنه
--      ولا يُوعد بردّه: قد يكون سُلّم باليد. ولا يُقال للكافل «سنرده إليك» مرّتين، ولا يزول وعدٌ إلا بردّه أو بسطرٍ يقول له
--      إن القرار تغيّر.
--   C6 حسابُ ما لم يُصرف في النظرة العامّة هو الأماكن نفسها.
--   C7 ما يقرؤه الكافل عن كلّ دفعةٍ في سجلّه وفي البحث برقمها هو صفُّها، ومجموعُ سجلّه وملخّصُ شهره هو جداول الدفع.
--   C8 ما وصل ولا كفالةَ تأخذه (ضيفٌ لم يطالب، وخصمٌ ثانٍ عليه، وردٌّ لا يُعرف لأيّ دفعة) في قائمةٍ واحدة من قوائم الإدارة.
--   C9 ما خرج إلى صاحبه مرّتين بندٌ واحد بمبلغه. ومنازعةٌ لم تُحسم لها موضعٌ واحد يُقبل فيه تسجيلُ كسبها، ومهما أُغلق غيرُه باليد.
-- وكلّ عمليةٍ هنا تنجح مرّةً على الأقلّ في التشغيل الكامل، وإلا سقط: عمليةٌ لا تنجح أبداً لا تفحص شيئاً.
-- عند الفشل تُطبع البذرة والخطوات. وبذرةٌ واحدة تُعاد هكذا: psql -v seed=17 -f supabase/tests/money-conservation-verification.sql
\set ON_ERROR_STOP on
\pset pager off
SET client_min_messages = notice;
\if :{?seed}
\else
  \set seed 0
\endif
\if :{?seeds}
\else
  \set seeds 200
\endif
\if :{?first}
\else
  \set first 1
\endif
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
SELECT set_config('mc.from', CASE WHEN :seed > 0 THEN :seed ELSE :first END::text, true) AS a,
       set_config('mc.to', CASE WHEN :seed > 0 THEN :seed ELSE :first + :seeds - 1 END::text, true) AS b \gset mc_

-- ═══════════════════════════════════════════════════════════════
-- العالَم: جهتان في دولةٍ واحدة، وأربعة أطفال، وعشوائيةٌ من البذرة وحدها
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION pg_temp.org_c() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT 'aa000000-0000-4000-8000-00000000000c'::uuid $$;
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code) VALUES (pg_temp.org_c(), pg_temp.who('stranger'), 'دار ثانية', 'approved', 'LK');
INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
-- كلّ دفعةٍ نشأت في التتابع، بترتيبها: معرّفاتها عشوائية فلا يُختار بها.
CREATE TEMP TABLE mc_src (n INTEGER PRIMARY KEY, kind TEXT, source UUID UNIQUE, s UUID, road TEXT, ref TEXT);
-- ما صلُح يوماً للإرسال أو عاد، وما أُرسل واعتُمد حتى الخطوة السابقة، وما عُرف أن له مخرجاً.
CREATE TEMP TABLE mc_seen (source UUID PRIMARY KEY);
CREATE TEMP TABLE mc_was (id UUID PRIMARY KEY);
CREATE TEMP TABLE mc_exits (key TEXT PRIMARY KEY);
CREATE TEMP TABLE mc_ended (s UUID, what TEXT);
CREATE TEMP TABLE mc_late (s UUID);
-- دُفعت عند جهةٍ بلا إعداد ولم تصلُح للإرسال يوماً، ثم انتقل طفلها: لا يعرف أحدٌ أسُوّيت باليد أم لا.
CREATE TEMP TABLE mc_gap (source UUID PRIMARY KEY);
-- وما انتقل طفلُها مرّة: حكمُها حكمُ الجهة التي دُفعت عندها، ولا تغيّره جهةٌ مرّ بها بعدها.
CREATE TEMP TABLE mc_moved (source UUID PRIMARY KEY);
CREATE TEMP TABLE mc_now (n INTEGER, kind TEXT, source UUID, s UUID, road TEXT, org_id UUID, paid_on DATE, paid NUMERIC, refunded NUMERIC, state TEXT, net NUMERIC,
  line UUID, line_amount NUMERIC, batch TEXT, row_status TEXT, gone BOOLEAN, promised NUMERIC, bank_recorded NUMERIC, bank_confirmed NUMERIC,
  verdict TEXT, hold TEXT, outside BOOLEAN, resent BOOLEAN, approved NUMERIC, drafts NUMERIC, alerted BOOLEAN, unsaid BOOLEAN, mute BOOLEAN, cur TEXT, shut TEXT, spent NUMERIC,
  rest NUMERIC, was_promised BOOLEAN);
-- التحويلات المعتمدة حتى الخطوة السابقة، وما كان مردوداً من كلّ دفعةٍ يوم اعتُمد تحويلها، وما قُرئ لصاحبها آخر مرّة.
CREATE TEMP TABLE mc_sealed (id UUID PRIMARY KEY);
CREATE TEMP TABLE mc_left (line UUID PRIMARY KEY, refunded NUMERIC);
CREATE TEMP TABLE mc_told (s UUID PRIMARY KEY, what TEXT);
-- من دفع بلا حساب ولم يطالب، ومرجعُ كلّ خبرٍ لا دفعةَ له.
CREATE TEMP TABLE mc_wait (n INTEGER PRIMARY KEY, source UUID UNIQUE, token TEXT);
CREATE TEMP TABLE mc_stray (ref TEXT PRIMARY KEY, amount NUMERIC, cur TEXT, guest UUID);
-- وما رُدّ منها كلّه: لا يبقى له بندٌ مفتوح.
CREATE TEMP TABLE mc_gone (ref TEXT PRIMARY KEY);
-- من ألغى كفالته بلا حساب: لا يُحجز له طفلٌ بعدها.
CREATE TEMP TABLE mc_quit (guest UUID PRIMARY KEY);
-- خصمٌ أخذناه بعد أن طلبنا إيقافه: لا مخرجَ له إلا ردُّه.
CREATE TEMP TABLE mc_wrong (source UUID PRIMARY KEY);
-- ما قال المزوّد إنه ردّه من كلّ دفعة، خبراً خبراً.
CREATE TEMP TABLE mc_told_back (source UUID, amount NUMERIC);
-- ما وُعد به من كلّ دفعةٍ وما كان مردوداً منها في الخطوة السابقة.
CREATE TEMP TABLE mc_due (source UUID PRIMARY KEY, promised NUMERIC, refunded NUMERIC);
-- ونازعها صاحبها بعد أن عادت إليه كلُّها: تبقى مردودة، فلا تقول حالُها إنها متنازعٌ عليها.
CREATE TEMP TABLE mc_fought (source UUID PRIMARY KEY);
-- وما أُغلق باليد: منازعةٌ خسرناها من موضعها، وما خرج مرّتين عند مبلغه يومها.
CREATE TEMP TABLE mc_lost (source UUID PRIMARY KEY);
CREATE TEMP TABLE mc_closed (source UUID PRIMARY KEY, amount NUMERIC);
CREATE TEMP TABLE mc_twice (n INTEGER, source UUID, items BIGINT, said NUMERIC, want NUMERIC, shut NUMERIC);
-- الدولة مفتوحة: قبل فتحها لا يقرأ الكافل عن إرسالٍ شيئاً، ولذلك اختباره (transfer-readers).
CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS 'SELECT _country IS NOT NULL';
SELECT set_config('mc.places', EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'payment_places')::text, true) AS p \gset mc_
\if :mc_p
  CREATE TEMP TABLE mc_places AS SELECT 0 AS n, p.* FROM public.payment_places() p LIMIT 0;
\endif
-- الجداول صغيرة والنداءات بالآلاف: خطّةٌ واحدة لكلّ استعلامٍ في هذه الجلسة وحدها. لا يمسّ هذا جواباً، ويوفّر أربعة أخماس الوقت.
SET LOCAL plan_cache_mode = force_generic_plan;
SET LOCAL jit = off;
DO $$ DECLARE _f REGPROCEDURE; BEGIN
  FOR _f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND array_to_string(p.proconfig, ' ') ~ 'plan_cache_mode' LOOP
    EXECUTE format('ALTER FUNCTION %s RESET plan_cache_mode', _f); END LOOP;
END $$;

CREATE FUNCTION pg_temp.rnd(_n INTEGER) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _k INTEGER := current_setting('mc.k')::int + 1;
BEGIN
  PERFORM set_config('mc.k', _k::text, true);
  RETURN ((hashtextextended(current_setting('mc.seed') || ':' || _k, 7) & 9223372036854775807) % _n)::int;
END $$;
-- أصغر ما يُسلَّم نقداً: لا سنتَ لروبيةٍ ولا لفرنك. تُكتب هنا ولا تُقرأ من الدالّة: هي ما يُفحص.
CREATE FUNCTION pg_temp.coin(_cur TEXT) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN _cur IN ('LKR', 'XOF') THEN 1 ELSE 0.01 END $$;
CREATE FUNCTION pg_temp.one(VARIADIC _of TEXT[]) RETURNS text LANGUAGE sql AS $$ SELECT _of[1 + pg_temp.rnd(cardinality(_of))] $$;
CREATE FUNCTION pg_temp.day(_ago INTEGER) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT (public.transfer_today() - _ago)::timestamp AT TIME ZONE 'Asia/Riyadh' + interval '1 hour' $$;
CREATE FUNCTION pg_temp.month(_back INTEGER) RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('month', public.transfer_today()) - make_interval(months => _back))::date $$;
CREATE FUNCTION pg_temp.keep(_kind TEXT, _source UUID, _s UUID, _road TEXT, _ref TEXT) RETURNS text LANGUAGE sql AS $$
  INSERT INTO pg_temp.mc_src SELECT count(*) + 1, _kind, _source, _s, _road, _ref FROM pg_temp.mc_src RETURNING 'p' || n $$;
CREATE FUNCTION pg_temp.code(_j JSONB) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN (_j->>'ok')::boolean THEN 'ok' ELSE COALESCE(_j->>'code', _j->>'outcome', _j->>'state', _j::text, '-') END $$;
-- قرار المحتجز: مديرٌ أوّلاً، فإن كان الطفل مجمّداً للمراجعة أو الحماية ولم تنتهِ كفالته ردّه وتركه لمسؤول الحماية.
CREATE FUNCTION pg_temp.hold_decide(_issue UUID, _what TEXT, _why TEXT) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _frozen BOOLEAN; _call TEXT := pg_temp.tf_decide(_issue, _what, _why);
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.orphan_freezes z JOIN public.sponsorships s ON s.orphan_id = z.orphan_id WHERE s.id = i.sponsorship_id AND z.reason_code <> 'documents')
         AND NOT EXISTS (SELECT 1 FROM public.sponsorship_over v WHERE v.sponsorship_id = i.sponsorship_id)
    INTO _frozen FROM public.money_issues i WHERE i.id = _issue;
  _j := pg_temp.as_user('decider', _call);
  IF _j->>'code' = 'officer_decides' THEN
    IF NOT _frozen OR _what <> 'refund' THEN RAISE EXCEPTION 'FAIL — رُدّ القرار إلى المسؤول ولا تجميد يمنعه'; END IF;
    RETURN pg_temp.as_user('officer', _call);
  END IF;
  IF _frozen AND _what = 'refund' AND _j->>'ok' = 'true' THEN RAISE EXCEPTION 'FAIL — مديرٌ عاديّ أنهى كفالة طفلٍ مجمّدٍ للمراجعة'; END IF;
  RETURN _j;
END $$;
CREATE FUNCTION pg_temp.said(_j JSONB) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN _j->>'ok' = 'false' THEN 'رُفض ' ELSE '' END || pg_temp.code(_j) $$;
CREATE FUNCTION pg_temp.owner_of(_org UUID) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN _org = pg_temp.org_c() THEN 'stranger' ELSE 'owner' END $$;
CREATE FUNCTION pg_temp.fund(_kind TEXT, _id UUID, _amount NUMERIC) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)', _kind, _id, 'LK', 'كولومبو', 'other',
                'وصفٌ للاختبار', _amount, COALESCE((SELECT v.cur FROM pg_temp.mc_now v WHERE _id IN (v.s, v.source) LIMIT 1), 'USD'), public.transfer_today()) $$;
-- الجهة ترفع إيصالها وتسجّل ما سلّمته.
CREATE FUNCTION pg_temp.hand_row(_row UUID, _org UUID, _amount NUMERIC, _cur TEXT, _door TEXT DEFAULT 'org_mark_handover') RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _p TEXT := pg_temp.as_user(pg_temp.owner_of(_org), format('org_slip_upload_path(%L, %L)', _row, 'IMG_1.JPEG'))->>'path';
        _j JSONB; _was JSONB; _bad TEXT; _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _row);
BEGIN
  IF _p IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'no_path'); END IF;
  INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('transfer-slips', _p, jsonb_build_object('eTag', '"' || md5(_p) || '"', 'mimetype', 'image/jpeg'));
  IF public.transfer_received_state(_b) IN ('ok', 'accepted') THEN SELECT jsonb_object_agg(u.id, u.due) INTO _was FROM public.transfer_batch_dues(_b) u WHERE u.id <> _row; END IF;
  _j := pg_temp.as_user(pg_temp.owner_of(_org), format(_door || '(%L, %L, %L, %L, %L)', _row, public.transfer_today(), _amount, _cur, _p));
  -- عُرفت الأنصبة: ما سُلّم لأسرةٍ الآن لا يُنقص نصيبَ غيرها إلا وهو ينتظر من يقبله. وتسليمٌ في حدود ما بقي لا يُردّ لأنه جاوز نصيباً.
  SELECT string_agg((_was->>u.id::text) || ' صار ' || u.due, ' ؛ ') INTO _bad FROM public.transfer_batch_shares(_b, 'accepted') u WHERE u.due < (_was->>u.id::text)::numeric AND public.transfer_waits(_b) IS NULL;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 ما سُلّم لأسرةٍ أكل نصيب أخرى', _bad); END IF;
  RETURN _j;
END $$;
CREATE FUNCTION pg_temp.settle_all(_fee NUMERIC) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_user('finance', format('transfer_settlement_import(%L::jsonb, %L, false)', jsonb_agg(jsonb_build_object('payment_ref', q.ref, 'currency', q.cur,
           'gross', q.paid::text, 'fee', _fee::text, 'net', (q.paid - _fee)::text, 'settled_on', public.transfer_today(), 'payout_ref', 'PO-1')), md5(random()::text) || md5(random()::text)))
    FROM (SELECT m.ref, x.paid, x.cur FROM pg_temp.mc_src m JOIN pg_temp.mc_now x USING (n)
           WHERE m.road = 'card' AND x.state = 'paid' AND NOT EXISTS (SELECT 1 FROM public.payment_settlements z
                  WHERE z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = m.source) ORDER BY m.n) q $$;
-- الطفل المكفول ينتقل ويخرج من طريقه الحقيقي: فتحٌ بمديرين ثم تعديل.
CREATE FUNCTION pg_temp.unlocked(_child UUID, _op TEXT, _patch JSONB) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _r UUID := (pg_temp.as_user('plain', format('admin_request_unlock(%L, %L, %L, %L)', _child, _op, _patch, 'قرارٌ مكتوب في ملف الطفل')) #>> '{}')::uuid;
BEGIN
  PERFORM pg_temp.as_user('proposer', format('admin_approve_unlock(%L)', _r)); PERFORM pg_temp.as_user('decider', format('admin_approve_unlock(%L)', _r));
  RETURN pg_temp.as_user('plain', format('admin_apply_unlock(%L)', _r));
END $$;
CREATE FUNCTION pg_temp.admin_sql(_sql TEXT) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _n INTEGER;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated; EXECUTE _sql; GET DIAGNOSTICS _n = ROW_COUNT; RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
  RETURN _n;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- العمليات. كلّ رفضٍ جوابٌ مقبول: المقصود ما يبقى بعده.
-- ═══════════════════════════════════════════════════════════════
-- عمليةٌ لا محلّ لها يُهيَّأ لها محلُّها بعمليةٍ أخرى أوّلاً: خطوةٌ تمّت، ولو رُفض ما بعدها.
CREATE FUNCTION pg_temp.first(_op TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _t TEXT := pg_temp.act(_op);
BEGIN IF _t <> '-' THEN PERFORM set_config('mc.did', '1', true); END IF; RETURN _t || ' ؛ '; END $$;
-- ما بقي في كلّ دفعةٍ لم تُرسل من هذه الكفالة، من جداولها.
CREATE FUNCTION pg_temp.rest_of(_s UUID) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(q.id || ' ' || q.st || ' ' || q.rest, ',' ORDER BY q.id), '-') FROM (
    SELECT p.id, p.status::text AS st, p.amount - p.refunded_amount AS rest FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s AND p.status IN ('paid', 'refunded', 'disputed')
    UNION ALL SELECT g.id, g.status, g.paid_amount - g.refunded_amount FROM public.guest_supports g WHERE g.sponsorship_id = _s) q
   WHERE q.id NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_now v WHERE v.source = q.id AND (v.gone OR v.outside OR v.mute OR v.rest <= 0)) $$;
-- وقع في مالها شيءٌ والشاشة مفتوحة: لا يُقرَّر بما رآه من فتحها، أيّاً كان جوابه.
CREATE FUNCTION pg_temp.stale(_issue UUID, _s UUID) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _view TEXT := pg_temp.tf_view(_issue); _was TEXT; _what TEXT; _said TEXT; _code TEXT;
BEGIN
  -- الصورة قبلها من هذه اللحظة: محاولةٌ في الخطوة نفسها رُفض آخرُها قد غيّرت أوّلُها إعداد الجهة، فلا يُقاس على صورةٍ من قبلها.
  PERFORM pg_temp.check_all(); _was := pg_temp.rest_of(_s);
  PERFORM set_config('mc.first', _s::text, true);
  _said := 'والشاشة مفتوحة ' || COALESCE(pg_temp.act(pg_temp.one('renew', 'refund_part', 'refund_full', 'dispute')), '-');
  PERFORM set_config('mc.first', '', true); PERFORM pg_temp.check_all();
  IF pg_temp.rest_of(_s) = _was THEN RETURN _said; END IF;
  FOREACH _what IN ARRAY ARRAY['refund', 'wait', 'send'] LOOP
    _code := pg_temp.code(pg_temp.as_user('approver2', format('admin_charge_hold_decide(%L, %L, %L, %L)', _issue, _what, 'قرارٌ على ما رأيت', _view)));
    IF _code = 'ok' THEN PERFORM pg_temp.broken('C5 قُرّر ما لم يُرَ', _what || ' ' || _said); END IF;
  END LOOP;
  PERFORM set_config('mc.stale', (current_setting('mc.stale')::int + 1)::text, true);
  RETURN _said;
END $$;
-- أين يُسجَّل كسبُ كلّ منازعة كما تعرضه الشاشة: بندٌ في الصندوق بزرّ كسبه، أو صفُّ الضيف في المراجعة وهو منازَع (بلا بند).
CREATE FUNCTION pg_temp.places_to_win() RETURNS TABLE (source UUID, issue UUID) LANGUAGE sql AS $$
  SELECT COALESCE(m.detail->>'payment_id', m.detail->>'source_id')::uuid, m.id FROM public.money_issues m WHERE m.status = 'open' AND m.kind IN ('payment_disputed', 'refund_twice')
     AND pg_temp.as_user('plain', format('admin_money_issue_kind(%L)', m.id)) #>> '{}' IN ('payment_disputed', 'refund_twice_disputed')
  UNION ALL SELECT (x->>'id')::uuid, NULL FROM jsonb_array_elements(CASE WHEN EXISTS (SELECT 1 FROM public.guest_supports WHERE status = 'disputed') THEN pg_temp.as_user('plain', 'admin_guest_review_queue()') ELSE '[]' END) x WHERE x->>'status' = 'disputed' $$;
-- كسبناها: من موضعها كما يضغطه مدير. وإن كنّا أغلقناه خاسرين فبخبر المزوّد.
CREATE FUNCTION pg_temp.win(_source UUID) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _p RECORD; _m RECORD; _j JSONB;
BEGIN
  SELECT * INTO _m FROM pg_temp.mc_src m WHERE m.source = _source; SELECT * INTO _p FROM pg_temp.places_to_win() w WHERE w.source = _source LIMIT 1;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM pg_temp.mc_lost l WHERE l.source = _source) THEN PERFORM pg_temp.broken('C9 منازعةٌ لا موضعَ يُسجَّل فيه كسبُها', 'p' || _m.n); END IF;
    _j := CASE _m.kind WHEN 'payment' THEN public.mark_provider_payment(_m.s, 'fake', _m.ref, NULL, 'dispute_won') ELSE public.mark_guest_payment(_source, 'dispute_won') END;
  ELSE
    BEGIN _j := pg_temp.as_user('plain', CASE WHEN _p.issue IS NULL THEN format('admin_guest_review_resolve(%L, %L, %L)', _source, 'dispute_won', 'قُبل اعتراضنا') ELSE format('admin_money_issue_dispute_won(%L, %L)', _p.issue, 'قُبل اعتراضنا') END);
    EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.broken('C9 زرُّ كسبٍ يُرفض', 'p' || _m.n || ' ' || SQLERRM); END;
  END IF;
  DELETE FROM pg_temp.mc_fought f WHERE f.source = _source; DELETE FROM pg_temp.mc_lost l WHERE l.source = _source;
  RETURN pg_temp.said(_j);
END $$;
-- ما يراه المدير من بندٍ أو من صفّ ضيف، من جدوله لا من بصمته: نوعُه كما يُعرض، وحالُه ومبلغُه.
CREATE FUNCTION pg_temp.face(_issue UUID, _source UUID) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN _issue IS NULL THEN (SELECT concat_ws(' ', g.status, g.refunded_amount, g.reviewed_at IS NULL) FROM public.guest_supports g WHERE g.id = _source)
              ELSE (SELECT concat_ws(' ', pg_temp.as_user('plain', format('admin_money_issue_kind(%L)', m.id)) #>> '{}', m.status, m.amount) FROM public.money_issues m WHERE m.id = _issue) END $$;
CREATE FUNCTION pg_temp.view_of(_issue UUID, _source UUID) RETURNS text LANGUAGE sql AS $$
  SELECT x->>'view' FROM jsonb_array_elements(pg_temp.as_user('plain', CASE WHEN _issue IS NULL THEN 'admin_guest_review_queue()' ELSE 'admin_decision_inbox()' END)) x WHERE x->>'id' = COALESCE(_issue, _source)::text $$;
-- يغلقه مديرٌ بما كان على شاشته.
CREATE FUNCTION pg_temp.shut(_issue UUID, _source UUID, _view TEXT) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user('plain', CASE WHEN _issue IS NULL THEN format('admin_guest_review_resolve(%L, %L, %L, %L)', _source, 'acknowledge', 'نظرتُ في لوحة المزوّد', _view)
    ELSE format('admin_resolve_money_issue(%L, %L, %L)', _issue, 'نظرتُ في لوحة المزوّد', _view) END);
  RETURN 'ok';
EXCEPTION WHEN invalid_parameter_value OR no_data_found OR object_not_in_prerequisite_state THEN RETURN SQLERRM; END $$;
CREATE FUNCTION pg_temp.act(_op TEXT) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _x RECORD; _s UUID; _p UUID; _j JSONB; _t TEXT; _n INTEGER; _a NUMERIC; _at TIMESTAMPTZ; _org UUID; _child UUID; _cur TEXT; _pre TEXT; _log TEXT := ''; _r BIGINT := pg_temp.rnd(1000000);
BEGIN
  CASE _op
  WHEN 'card', 'bank' THEN
    _n := 1 + pg_temp.rnd(4); _child := pg_temp.child(_n); _at := pg_temp.day((ARRAY[80, 50, 40, 20, 2])[1 + pg_temp.rnd(5)]);
    _a := (ARRAY[100, 33.33, 45.5, 7.01])[1 + pg_temp.rnd(4)]; _t := pg_temp.one('sponsor', 'sponsor2');
    -- وكفالةٌ من كلّ ستٍّ بعملةٍ أخرى، منها ما لا سنتَ له في اليد: لا تُجمع إلى غيرها ولا يدخلان تحويلاً واحداً.
    _cur := pg_temp.one('USD', 'USD', 'USD', 'USD', 'USD', 'USD', 'USD', 'USD', 'USD', 'EUR', 'XOF', 'LKR');
    _a := CASE _cur WHEN 'XOF' THEN round(_a * 600) WHEN 'LKR' THEN round(_a * 301.37, 2) ELSE _a END;
    IF EXISTS (SELECT 1 FROM public.orphans WHERE id = _child AND status = 'archived') THEN RETURN 'خرج'; END IF;
    IF EXISTS (SELECT 1 FROM public.sponsorships x WHERE x.orphan_id = _child AND x.sponsor_id = pg_temp.who(_t) AND x.status IN ('active', 'paused', 'pending_payment')) THEN RETURN 'يكفله'; END IF;
    _s := gen_random_uuid();
    INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, created_at)
    VALUES (_s, pg_temp.who(_t), _child, _a, _cur, 'pending_payment', CASE _op WHEN 'card' THEN 'fake' ELSE 'manual' END, _at);
    -- وكفالةٌ من كلّ أربعٍ حاجتُها بعملة بلده ويُخصم مبلغُها بعملته: ما دُفع وما يُقرأ هو ما خُصم.
    IF pg_temp.rnd(4) = 0 AND _cur <> 'LKR' THEN
      UPDATE public.sponsorships SET amount = _a * 300, currency = 'LKR', charge_amount = _a, charge_currency = _cur, fx_pair = _cur || '/LKR', fx_rate = 300, fx_as_of = current_date, fx_source = 'اختبار' WHERE id = _s; END IF;
    IF _op = 'card' THEN
      _j := public.record_provider_charge(_s, 'fake', 'ev-' || _s, 'pay-' || _s, NULL, 'sub-' || _s, _a, _cur, _at, _at);
    ELSE
      _t := format('confirm_manual_transfer(%L, %L, %L, %L, %L)', _s, _a, _cur, public.cc_local_day(_at), 'IN-' || _s);
      PERFORM pg_temp.as_user('plain', _t); _j := pg_temp.as_user('finance', _t);
    END IF;
    _p := (_j->>'payment_id')::uuid;
    IF _p IS NULL THEN RETURN pg_temp.said(_j); END IF;
    -- تحويلٌ سبق صاحبَه غيرُه إلى الطفل: مالٌ لا طريق له إلا الردّ.
    IF _j ? 'returned' THEN INSERT INTO pg_temp.mc_wrong VALUES (_p); END IF;
    RETURN pg_temp.keep('payment', _p, _s, _op, CASE _op WHEN 'card' THEN 'pay-' || _s END) || ' ' || _a || ' ' || _cur || ' للطفل ' || _n || ' يوم ' || (_at AT TIME ZONE 'Asia/Riyadh')::date;
  WHEN 'guest' THEN
    _n := 1 + pg_temp.rnd(4); _child := pg_temp.child(_n); _at := pg_temp.day((ARRAY[24, 12, 2])[1 + pg_temp.rnd(3)]); _t := md5(random()::text) || md5(random()::text);
    _p := public.create_guest_child_support(_child, 45, 'USD', _t, 'ip', 'SN', 'explicit');
    PERFORM public.record_guest_payment(_p, 'fake', 'ch-' || _p, 'pay-' || _p, 'cus', 'sub-' || _p, 'tw-sponsor@example.test', 45, 'USD', _at);
    INSERT INTO pg_temp.mc_wait SELECT count(*) + 1, _p, _t FROM pg_temp.mc_wait;
    IF pg_temp.rnd(3) = 0 THEN PERFORM pg_temp.act('move'); END IF;
    -- وبعضهم لا يطالب اليوم.
    IF pg_temp.rnd(3) = 0 OR current_setting('mc.op') IN ('stray_back', 'quit') THEN RETURN '45 ضيفٌ لم يطالب بعدُ للطفل ' || _n; END IF;
    RETURN pg_temp.act('claim');
  WHEN 'claim' THEN
    SELECT w.*, g.orphan_id INTO _x FROM pg_temp.mc_wait w JOIN public.guest_supports g ON g.id = w.source AND g.claimed_by IS NULL ORDER BY w.n DESC LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', _x.token)); _s := (_j->>'sponsorship_id')::uuid;
    IF _s IS NULL THEN RETURN pg_temp.said(_j); END IF;
    DELETE FROM pg_temp.mc_wait WHERE source = _x.source;
    RETURN pg_temp.keep('guest_support', _x.source, _s, 'card', 'pay-' || _x.source) || ' 45 ضيفٌ للطفل ' || right(_x.orphan_id::text, 1);
  WHEN 'stray' THEN
    -- خبرٌ لا دفعةَ له هنا: خصمٌ ثانٍ على بطاقة من لم يطالب، أو ردٌّ لا يُعرف مرجعه.
    SELECT w.* INTO _x FROM pg_temp.mc_wait w JOIN public.guest_supports g ON g.id = w.source AND g.status = 'paid' ORDER BY w.n LIMIT 1;
    IF _x.n IS NOT NULL AND pg_temp.rnd(4) > 0 THEN
      _t := 'pay-2-' || pg_temp.rnd(1000000) || _x.source; _a := (ARRAY[45, 44.99, 60])[1 + pg_temp.rnd(3)];
      _j := public.record_guest_payment(_x.source, 'fake', NULL, _t, 'cus', 'sub-' || _x.source, 'tw-sponsor@example.test', _a, 'USD', now());
      INSERT INTO pg_temp.mc_stray VALUES (_t, _a, 'USD', _x.source);
      RETURN 'خصمٌ ثانٍ على ضيف ' || _a || ' ' || pg_temp.said(_j);
    END IF;
    SELECT m.*, v.cur INTO _x FROM pg_temp.mc_src m JOIN pg_temp.mc_now v USING (n) WHERE m.road = 'card' AND m.kind = 'payment' ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    _t := 'lost-' || pg_temp.rnd(1000000) || _x.ref;
    _j := public.mark_provider_payment(_x.s, 'fake', _t, NULL, 'refunded', 3.5, 'e' || _t, 'r' || _t, _x.cur);
    INSERT INTO pg_temp.mc_stray VALUES (_t, 3.5, _x.cur);
    RETURN 'ردٌّ بلا دفعة ' || pg_temp.said(_j);
  WHEN 'stray_back' THEN
    -- ردّ المزوّد خصماً ثانياً: يُغلق بندُه، ويعود شهرُ الضيف الأوّل كما كان. وإن لم يُخصم من أحدٍ مرّتين خُصم الآن.
    IF NOT EXISTS (SELECT 1 FROM pg_temp.mc_stray WHERE guest IS NOT NULL) THEN
      IF NOT EXISTS (SELECT 1 FROM pg_temp.mc_wait) THEN PERFORM pg_temp.first('guest'); END IF;
      PERFORM pg_temp.first('stray');
    END IF;
    SELECT q.* INTO _x FROM pg_temp.mc_stray q JOIN pg_temp.mc_wait w ON w.source = q.guest ORDER BY hashtextextended(w.n || '/' || q.amount, _r) LIMIT 1;
    IF _x.ref IS NULL THEN RETURN '-'; END IF;
    -- ونصفُهم نازعه لدى بنكه أوّلاً. وما رُدّ كلُّه لا يبقى له بندٌ مفتوح، نُوزع أو لم يُنازَع.
    IF pg_temp.rnd(2) = 0 THEN _t := 'نُوزع ثم '; PERFORM public.mark_guest_payment(_x.guest, 'disputed', _x.amount, _x.ref, 'd' || _x.ref, 'dr' || _x.ref, _x.cur); END IF;
    _j := public.mark_guest_payment(_x.guest, 'refunded', _x.amount, _x.ref, 'e' || _x.ref, 'r' || _x.ref, _x.cur);
    DELETE FROM pg_temp.mc_stray WHERE ref = _x.ref; INSERT INTO pg_temp.mc_gone VALUES (_x.ref);
    RETURN concat(_t, _x.amount, ' ', pg_temp.said(_j));
  WHEN 'quit' THEN
    -- ضيفٌ لم يطالب ألغى كفالته الشهرية برمزه.
    IF NOT EXISTS (SELECT 1 FROM pg_temp.mc_wait) THEN PERFORM pg_temp.first('guest'); END IF;
    SELECT w.* INTO _x FROM pg_temp.mc_wait w JOIN public.guest_supports g ON g.id = w.source AND g.claimed_by IS NULL ORDER BY w.n LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    IF pg_temp.rnd(2) = 0 THEN PERFORM pg_temp.first('stray'); END IF;
    INSERT INTO pg_temp.mc_quit VALUES (_x.source) ON CONFLICT DO NOTHING;
    RETURN 'ضيف ' || _x.n || ' ' || pg_temp.said(public.guest_cancel_monthly(_x.source, _x.token));
  WHEN 'early' THEN
    -- ردّان وصل خبرهما قبل الخصم الذي هما عليه.
    SELECT s.*, m.n INTO _x FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id WHERE m.road = 'card' AND s.status = 'active' ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _t := 'q' || pg_temp.rnd(1000000) || '-' || _x.id; _at := pg_temp.day(pg_temp.rnd(20));
    PERFORM public.mark_provider_payment(_x.id, 'fake', 'pay-' || _t, NULL, 'refunded', 2.25, 'e1' || _t, 'r1' || _t, COALESCE(_x.charge_currency, _x.currency)),
            public.mark_provider_payment(_x.id, 'fake', 'pay-' || _t, NULL, 'refunded', 1.5, 'e2' || _t, 'r2' || _t, COALESCE(_x.charge_currency, _x.currency));
    _j := public.record_provider_charge(_x.id, 'fake', 'ev-' || _t, 'pay-' || _t, NULL, _x.provider_subscription_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), _at, _at);
    IF _j->>'payment_id' IS NULL THEN RETURN pg_temp.said(_j); END IF;
    INSERT INTO pg_temp.mc_told_back VALUES ((_j->>'payment_id')::uuid, 2.25), ((_j->>'payment_id')::uuid, 1.5);
    RETURN pg_temp.keep('payment', (_j->>'payment_id')::uuid, _x.id, 'card', 'pay-' || _t) || ' ' || COALESCE(_x.charge_amount, _x.amount) || ' وردّاه قبله';
  WHEN 'late' THEN
    -- تجديدٌ خُصم قبل أن تنتهي الكفالة ووصل خبره بعدها.
    SELECT s.* INTO _x FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id WHERE m.road = 'card' AND s.status IN ('completed', 'cancelled') ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _t := 'l' || pg_temp.rnd(1000000) || '-' || _x.id; _at := pg_temp.day(1 + pg_temp.rnd(3));
    _j := public.record_provider_charge(_x.id, 'fake', 'ev-' || _t, 'pay-' || _t, NULL, _x.provider_subscription_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), _at, _at);
    IF _j->>'payment_id' IS NULL THEN RETURN pg_temp.said(_j); END IF;
    RETURN pg_temp.keep('payment', (_j->>'payment_id')::uuid, _x.id, 'card', 'pay-' || _t) || ' ' || COALESCE(_x.charge_amount, _x.amount) || ' وصل متأخّراً';
  WHEN 'unsettle' THEN
    SELECT z.*, m.n INTO _x FROM public.payment_settlements z JOIN pg_temp.mc_src m ON m.source = COALESCE(z.payment_id, z.guest_support_id) WHERE z.voided_at IS NULL ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    RETURN 'p' || _x.n || ' ' || pg_temp.said(pg_temp.as_user('plain', format('admin_transfer_settlement_void(%L, %L)', _x.id, 'سطرٌ خاطئ في الكشف')));
  WHEN 'pause' THEN
    -- المزوّد يجيب عن طلب الإيقاف، وصاحب البطاقة يعود بعد أن زال سببه.
    PERFORM public.transfer_charge_stop_tick();
    SELECT * INTO _x FROM public.charge_pauses_due(1);
    IF _x.stop_id IS NOT NULL THEN
      _t := pg_temp.one('ok', 'ok', 'error');
      _t := _x.action || ' ' || _t || ' ' || COALESCE(public.mark_charge_pause_result(_x.stop_id, CASE _x.action WHEN 'check_resume' THEN 'resume' ELSE 'pause' END, _t), '-');
      IF _t !~ 'stopped$' OR pg_temp.rnd(2) = 0 THEN RETURN _t; END IF;
    END IF;
    -- أُوقف خصمه وما زال ما أوقفه: يُرفع، ثم يمرّ الدور.
    IF EXISTS (SELECT 1 FROM public.transfer_charge_stops WHERE state = 'stopped') THEN
      PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', z.id, 'زال سببه')) FROM (SELECT id FROM public.transfer_exclusions WHERE lifted_at IS NULL) z;
      PERFORM pg_temp.as_user('officer', format('admin_orphan_unfreeze(%L)', z.orphan_id)) FROM (SELECT orphan_id FROM public.orphan_freezes) z;
      PERFORM public.transfer_charge_stop_tick();
    END IF;
    SELECT t.*, s.sponsor_id INTO _x FROM public.transfer_charge_stops t JOIN public.sponsorships s ON s.id = t.sponsorship_id JOIN pg_temp.mc_src m ON m.s = s.id WHERE t.state = 'released' ORDER BY m.n LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _j := public.charge_resume_begin(_x.sponsorship_id, _x.sponsor_id);
    IF NOT (_j->>'ok')::boolean THEN RETURN pg_temp.said(_j); END IF;
    PERFORM public.mark_charge_pause_result(_x.id, 'resume', 'ok');
    IF NOT EXISTS (SELECT 1 FROM public.sponsorships WHERE id = _x.sponsorship_id AND status = 'active') THEN
      PERFORM pg_temp.broken('C4 زال السبب ولم تعد الكفالة', _x.state); END IF;
    RETURN 'عادت كفالة';
  WHEN 'renew' THEN
    SELECT s.* INTO _x FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id WHERE m.road = 'card' AND s.status IN ('active', 'paused') ORDER BY m.s::text = current_setting('mc.first') DESC, hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _t := 'r' || pg_temp.rnd(1000000) || '-' || _x.id; _at := pg_temp.day(pg_temp.rnd(20));
    -- وما بدأه ضيفٌ يُسأل دعمُه أوّلاً كما يسأله المعالج: يُحيل الخصم إلى كفالته مهما صارت حالُ شهرها الأوّل، ولا يصير خصماً زائداً.
    SELECT id INTO _p FROM public.guest_supports WHERE sponsorship_id = _x.id;
    IF _p IS NOT NULL AND _x.provider_subscription_id IS NOT NULL THEN
      _j := public.record_guest_payment(_p, 'fake', NULL, 'pay-' || _t, NULL, _x.provider_subscription_id, NULL, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), _at);
      IF _j->>'sponsorship_id' IS DISTINCT FROM _x.id::text THEN PERFORM pg_temp.broken('C8 خصمٌ لكفالةٍ قائمة لم يصل إليها', pg_temp.code(_j)); END IF;
    END IF;
    _j := public.record_provider_charge(_x.id, 'fake', 'ev-' || _t, 'pay-' || _t, NULL, _x.provider_subscription_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), _at, _at);
    IF _j->>'payment_id' IS NULL THEN RETURN pg_temp.said(_j); END IF;
    RETURN pg_temp.keep('payment', (_j->>'payment_id')::uuid, _x.id, 'card', 'pay-' || _t) || ' ' || COALESCE(_x.charge_amount, _x.amount);
  WHEN 'mistake' THEN
    -- طُلب إيقافُ الخصم ثم خُصم. ونصفُه يصل خبره بعد أن أنهاها صاحبها.
    FOR _k IN 1 .. 2 LOOP
      SELECT s.*, t.id AS stop INTO _x FROM public.transfer_charge_stops t JOIN public.sponsorships s ON s.id = t.sponsorship_id JOIN pg_temp.mc_src m ON m.s = s.id
       WHERE t.state IN ('stopping', 'stopped') AND t.wrong_from IS NOT NULL AND s.status IN ('active', 'paused') AND current_setting('mc.first') IN ('', s.id::text) ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
      EXIT WHEN _x.id IS NOT NULL OR _k = 2;
      SELECT s.orphan_id INTO _child FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id WHERE m.road = 'card' AND s.status = 'active' AND s.provider_subscription_id IS NOT NULL AND current_setting('mc.first') IN ('', s.id::text) ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
      IF _child IS NULL THEN RETURN '-'; END IF;
      PERFORM pg_temp.as_user('officer', format('admin_orphan_freeze(%L, %L)', _child, 'مراجعة'));
      -- الشهر بشهره: يُطلب الإيقاف قبل موعد الخصم.
      INSERT INTO public.sponsorship_billing (sponsorship_id, provider, next_charge_on) SELECT s.id, s.provider, now() FROM public.sponsorships s WHERE s.orphan_id = _child AND s.status = 'active' AND s.provider = 'fake'
        ON CONFLICT (sponsorship_id) DO UPDATE SET next_charge_on = now();
      PERFORM public.transfer_charge_stop_tick(); PERFORM public.mark_charge_pause_result(d.stop_id, 'pause', 'ok') FROM public.charge_pauses_due() d WHERE d.action = 'pause';
    END LOOP;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    UPDATE public.transfer_charge_stops SET wrong_from = now() - interval '2 hours' WHERE id = _x.stop;
    _t := 'w' || pg_temp.rnd(1000000) || '-' || _x.id; _n := pg_temp.rnd(2);
    IF _n = 1 THEN PERFORM pg_temp.as_user((SELECT u.name FROM pg_temp.tw_people u WHERE u.id = _x.sponsor_id), format('sponsor_cancel_sponsorship(%L, %L)', _x.id, 'financial')); END IF;
    _j := public.record_provider_charge(_x.id, 'fake', 'ev-' || _t, 'pay-' || _t, NULL, _x.provider_subscription_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), now() - interval '1 hour', now() - interval '1 hour');
    IF _j->>'payment_id' IS NULL THEN RETURN pg_temp.said(_j); END IF;
    INSERT INTO pg_temp.mc_wrong VALUES ((_j->>'payment_id')::uuid);
    RETURN pg_temp.keep('payment', (_j->>'payment_id')::uuid, _x.id, 'card', 'pay-' || _t) || ' ' || COALESCE(_x.charge_amount, _x.amount) || CASE _n WHEN 1 THEN ' بالخطأ ووصل بعد نهايتها' ELSE ' بالخطأ' END;
  WHEN 'press' THEN
    -- أُوقف خصمه ثم زال سببه، فضغط صاحبها «تابع» وضاع الجواب أو رُفض، وضغط ثانيةً، أو عاد الحجز بينهما. ثم وصل خبرُ خصمٍ متأخّراً، من
    -- أيّ دقيقةٍ منذ طُلب إيقافه: يُحكم بأوّل ضغطةٍ لم تُرفض صريحاً، وإن رُفضت كلُّها فبآخرها. والشاهد ساعةُ الاختبار لا صفُّ الإيقاف.
    DECLARE _open TIMESTAMPTZ; _first TIMESTAMPTZ; _last TIMESTAMPTZ; _wrong BOOLEAN := false; _spent INTEGER := 0; _w TSTZRANGE[] := '{}'; _by INTEGER; _does TEXT;
    BEGIN
      FOR _k IN 1 .. 2 LOOP
        SELECT s.*, m.n INTO _x FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id WHERE m.road = 'card' AND s.status IN ('active', 'paused') AND s.provider_subscription_id IS NOT NULL AND s.cancel_requested_at IS NULL ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
        EXIT WHEN _x.id IS NOT NULL OR _k = 2; _pre := pg_temp.first('card');
      END LOOP;
      IF _x.id IS NULL THEN RETURN COALESCE(_pre, '') || '-'; END IF;
      _t := pg_temp.one('ok', 'error ok', 'error ok', 'error error ok', 'unsupported ok', 'error check ok', 'error unsupported ok', 'error', 'error hold', 'error hold', 'error check hold', 'error hold lift error ok');
      FOREACH _does IN ARRAY string_to_array('hold lift ' || _t, ' ') LOOP
        _by := 10;
        IF _does = 'hold' THEN
          IF NOT EXISTS (SELECT 1 FROM public.orphan_freezes WHERE orphan_id = _x.orphan_id) THEN PERFORM pg_temp.as_user('officer', format('admin_orphan_freeze(%L, %L)', _x.orphan_id, 'مراجعة')); END IF;
          INSERT INTO public.sponsorship_billing (sponsorship_id, provider, next_charge_on) VALUES (_x.id, _x.provider, now()) ON CONFLICT (sponsorship_id) DO UPDATE SET next_charge_on = now();
          PERFORM public.transfer_charge_stop_tick(); PERFORM public.mark_charge_pause_result(d.stop_id, 'pause', 'ok') FROM public.charge_pauses_due() d WHERE d.action = 'pause';
          IF _open IS NOT NULL THEN _w := _w || tstzrange(_open, GREATEST(_open, COALESCE(_first, _last, 'infinity') - interval '2 minutes')); END IF;
          SELECT t.id, t.wrong_from INTO _p, _open FROM public.transfer_charge_stops t WHERE t.sponsorship_id = _x.id AND t.state = 'stopped';
          IF _p IS NULL THEN RETURN COALESCE(_pre, '') || '-'; END IF;
          _open := COALESCE(_open, 'infinity'); _first := NULL; _last := NULL; _by := 60;
        ELSIF _does = 'lift' THEN
          PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', z.id, 'زال سببه')) FROM (SELECT id FROM public.transfer_exclusions WHERE lifted_at IS NULL AND reason <> 'refund_due') z;
          PERFORM pg_temp.as_user('officer', format('admin_orphan_unfreeze(%L)', z.orphan_id)) FROM (SELECT orphan_id FROM public.orphan_freezes) z; PERFORM public.transfer_charge_stop_tick();
        ELSIF _does = 'check' THEN
          PERFORM public.mark_charge_pause_result(d.stop_id, 'resume', 'unchanged') FROM public.charge_pauses_due() d WHERE d.action = 'check_resume' AND d.stop_id = _p; _first := NULL;
        ELSE
          _j := public.charge_resume_begin(_x.id, _x.sponsor_id);
          IF NOT (_j->>'ok')::boolean THEN RETURN concat(_pre, 'p', _x.n, ' رُفض ', pg_temp.said(_j)); END IF;
          PERFORM public.mark_charge_pause_result(_p, 'resume', _does, 'timeout');
          _last := now(); IF _does <> 'unsupported' THEN _first := COALESCE(_first, now()); END IF;
        END IF;
        -- ومضى وقتٌ على صفوف إيقافها كلِّها وعلى الشاهد معها.
        UPDATE public.transfer_charge_stops SET created_at = created_at - make_interval(mins => _by), asked_at = asked_at - make_interval(mins => _by), wrong_from = wrong_from - make_interval(mins => _by), stopped_at = stopped_at - make_interval(mins => _by),
               released_at = released_at - make_interval(mins => _by), resume_asked_at = resume_asked_at - make_interval(mins => _by), pressed_at = pressed_at - make_interval(mins => _by), updated_at = updated_at - make_interval(mins => _by),
               wrong_before = COALESCE((SELECT range_agg(tstzrange(lower(b) - make_interval(mins => _by), upper(b) - make_interval(mins => _by))) FROM unnest(wrong_before) b), '{}') WHERE sponsorship_id = _x.id;
        _open := _open - make_interval(mins => _by); _first := _first - make_interval(mins => _by); _last := _last - make_interval(mins => _by); _spent := _spent + _by;
        _w := ARRAY(SELECT tstzrange(lower(b) - make_interval(mins => _by), upper(b) - make_interval(mins => _by)) FROM unnest(_w) b);
      END LOOP;
      -- ونصفُها في الدقائق التي تلي أوّل ضغطةٍ لم تُرفض، قبل ما بعدها.
      _by := pg_temp.rnd(2) * (1 + pg_temp.rnd(8)); _at := now() - make_interval(mins => CASE WHEN _by > 0 AND _first IS NOT NULL THEN (extract(epoch FROM now() - _first) / 60)::int - _by ELSE pg_temp.rnd(_spent) END, secs => 30);
      _wrong := _at <@ ANY (_w || tstzrange(_open, GREATEST(_open, COALESCE(_first, _last, 'infinity') - interval '2 minutes')));
      _cur := 'k' || pg_temp.rnd(1000000) || '-' || _x.id;
      _j := public.record_provider_charge(_x.id, 'fake', 'ev-' || _cur, 'pay-' || _cur, NULL, _x.provider_subscription_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), _at, _at);
      IF _j->>'payment_id' IS NULL THEN RETURN concat(_pre, 'p', _x.n, ' ', pg_temp.said(_j)); END IF;
      IF EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.payment_id = (_j->>'payment_id')::uuid AND e.mistake) IS DISTINCT FROM _wrong THEN
        PERFORM pg_temp.broken('C5 خصمٌ حُكم عليه بغير ضغطته', concat('p', _x.n, ' ', _t, ' وخُصم قبل ', now() - _at, CASE WHEN _wrong THEN ' ولم يُعدّ خطأ' ELSE ' وعُدّ خطأ' END)); END IF;
      IF _wrong THEN INSERT INTO pg_temp.mc_wrong VALUES ((_j->>'payment_id')::uuid); END IF;
      RETURN concat(_pre, pg_temp.keep('payment', (_j->>'payment_id')::uuid, _x.id, 'card', 'pay-' || _cur), ' ', COALESCE(_x.charge_amount, _x.amount), ' بعد ', _t, CASE WHEN _wrong THEN ' بالخطأ' END);
    END;
  WHEN 'settle' THEN
    _a := (ARRAY[0, 1.62])[1 + pg_temp.rnd(2)]; _t := pg_temp.said(pg_temp.settle_all(_a)); RETURN CASE WHEN _t = 'bad_rows' THEN '-' ELSE _a || ' ' || _t END;
  WHEN 'refund_part', 'refund_full', 'dispute', 'dispute_won' THEN
    SELECT m.*, x.paid, x.refunded, x.state, x.cur INTO _x FROM pg_temp.mc_src m JOIN pg_temp.mc_now x USING (n)
     WHERE m.road = 'card' AND x.state = CASE _op WHEN 'dispute_won' THEN 'disputed' ELSE 'paid' END ORDER BY m.s::text = current_setting('mc.first') DESC, (_op = 'refund_part' AND x.refunded > 0) DESC, hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    _a := CASE _op WHEN 'refund_part' THEN round((_x.paid - _x.refunded) / 3, 2) WHEN 'refund_full' THEN _x.paid - _x.refunded END;
    IF _op = 'dispute_won' AND _x.kind = 'payment' THEN
      _j := pg_temp.as_user('plain', format('admin_sponsorship_dispute_won(%L, %L)', _x.source, 'قُبل اعتراضنا'));
    ELSIF _x.kind = 'payment' THEN
      _j := public.mark_provider_payment(_x.s, 'fake', _x.ref, NULL, CASE _op WHEN 'dispute' THEN 'disputed' ELSE 'refunded' END, _a, 'e' || pg_temp.rnd(1000000) || _x.ref, 'r' || pg_temp.rnd(1000000) || _x.ref, _x.cur);
    ELSE
      _n := (SELECT count(*) FROM public.sponsorships z JOIN public.sponsorship_payments y ON y.sponsorship_id = z.id AND y.status = 'paid' WHERE z.id = _x.s AND z.status IN ('active', 'paused'));
      _j := public.mark_guest_payment(_x.source, CASE _op WHEN 'dispute' THEN 'disputed' WHEN 'dispute_won' THEN 'dispute_won' ELSE 'refunded' END, _a, _x.ref, 'e' || pg_temp.rnd(1000000) || _x.ref, 'r' || pg_temp.rnd(1000000) || _x.ref, _x.cur);
      -- شهرٌ أوّل عاد وبعده شهرٌ مدفوع لا يُنهي كفالته.
      IF _n > 0 AND NOT EXISTS (SELECT 1 FROM public.sponsorships WHERE id = _x.s AND status IN ('active', 'paused')) THEN PERFORM pg_temp.broken('C8 انتهت كفالةٌ دُفع بعد شهرها الأوّل', _op); END IF;
    END IF;
    IF _a IS NOT NULL THEN INSERT INTO pg_temp.mc_told_back VALUES (_x.source, _a); END IF;
    -- نوزعت، ولو خرج ما سُجّل من بنكنا بعد منازعتها.
    IF _op = 'dispute' THEN INSERT INTO pg_temp.mc_fought VALUES (_x.source) ON CONFLICT DO NOTHING; ELSIF _op = 'dispute_won' THEN DELETE FROM pg_temp.mc_fought WHERE source = _x.source; DELETE FROM pg_temp.mc_lost WHERE source = _x.source; END IF;
    RETURN 'p' || _x.n || ' ' || COALESCE(_a::text, '') || ' ' || pg_temp.said(_j);
  WHEN 'hold' THEN
    SELECT m.*, s.orphan_id INTO _x FROM pg_temp.mc_src m JOIN public.sponsorships s ON s.id = m.s ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    _t := pg_temp.one('amount', 'family', 'review', 'safeguarding');
    _j := pg_temp.as_user('officer', CASE pg_temp.rnd(3)
      WHEN 0 THEN format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', _x.orphan_id, _t, 'حجزٌ للاختبار')
      WHEN 1 THEN format('admin_transfer_exclusion_set(%L, %L, %L, %L)', CASE _x.kind WHEN 'payment' THEN 'payment' ELSE 'guest' END, _x.source, _t, 'حجزٌ للاختبار')
      ELSE format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'org', pg_temp.org_a(), _t, 'حجزٌ للاختبار') END);
    RETURN 'p' || _x.n || ' ' || _t || ' ' || pg_temp.said(_j);
  WHEN 'lift' THEN
    -- موعودٌ خرج ردُّه من البنك ولم يؤكَّد أوّلاً: رفعُه وحده يعيد مالاً خرج.
    SELECT e.* INTO _x FROM public.transfer_exclusions e WHERE e.lifted_at IS NULL
     ORDER BY EXISTS (SELECT 1 FROM public.bank_refunds b WHERE COALESCE(b.payment_id, b.guest_support_id) = COALESCE(e.payment_id, e.guest_support_id) AND b.status = 'recorded' AND e.reason = 'refund_due') DESC, hashtextextended(concat_ws('/', e.reason, e.org_id, e.orphan_id, (SELECT n FROM pg_temp.mc_src WHERE source = COALESCE(e.payment_id, e.guest_support_id))), _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    IF _x.reason = 'refund_due' THEN
      _t := (SELECT z->>'way' FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') z WHERE z->>'id' = _x.id::text); END IF;
    _j := pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', _x.id, 'زال سببه'));
    -- قيل لصاحبه «سنرده إليك»: لا يُرفع وحده، ويُسأل قرارُ كفالته ثانيةً، ويجيب غيرُ من وعد (في `decide`). وما تقوله القائمة طريقاً
    -- هو ما يُجاب به، بلا خطأٍ خام. وخصمٌ بالخطأ لا طريقَ له إلا ردُّه.
    IF _x.reason = 'refund_due' THEN
      IF pg_temp.code(_j) NOT IN ('refund_told', 'refund_recorded', 'refund_only') THEN PERFORM pg_temp.broken('C5 رُفع وعدٌ وحده', pg_temp.code(_j)); END IF;
      BEGIN _j := pg_temp.as_user('officer', format('admin_refund_ask_again(%L, %L)', _x.id, 'زال سببه')); EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.broken('C5 جوابٌ خام لوعدٍ في القائمة', _t || ' ' || SQLERRM); END;
      IF pg_temp.code(_j) IS DISTINCT FROM (CASE _t WHEN 'ask' THEN 'ok' ELSE _t END) OR (_t IN ('ask', 'already_asked') AND EXISTS (SELECT 1 FROM pg_temp.mc_wrong w WHERE w.source = _x.payment_id)) THEN
        PERFORM pg_temp.broken('C5 القائمة تعرض طريقاً غيرَ ما يُجاب به', COALESCE(_t, 'لا شيء') || ' ' || pg_temp.code(_j)); END IF;
      RETURN 'وعدٌ يُسأل ' || pg_temp.said(_j);
    END IF;
    RETURN _x.reason || ' ' || pg_temp.said(_j);
  WHEN 'freeze' THEN
    _n := 1 + pg_temp.rnd(4);
    IF EXISTS (SELECT 1 FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(_n)) THEN
      RETURN 'رُفع ' || _n || ' ' || pg_temp.said(pg_temp.as_user('officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(_n)))); END IF;
    RETURN _n || ' ' || pg_temp.said(pg_temp.as_user('officer', format('admin_orphan_freeze(%L, %L)', pg_temp.child(_n), 'مراجعة')));
  WHEN 'leave_gap' THEN
    -- من دُفع له عند جهةٍ لم يُفتح تحويلها ينتقل إلى جهةٍ فُتح تحويلها، بعد شهوره أو قبلها: يُسأل أسُوّيت أم لا.
    SELECT o.id, CASE WHEN o.org_id = pg_temp.org_a() THEN pg_temp.org_c() ELSE pg_temp.org_a() END INTO _child, _org FROM pg_temp.mc_now v JOIN public.sponsorships s ON s.id = v.s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE v.state = 'paid' AND v.line IS NULL AND o.exited_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.org_id = o.org_id AND t.status = 'active')
     ORDER BY hashtextextended(v.n::text, _r) LIMIT 1;
    IF _child IS NULL THEN RETURN '-'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.org_id = _org AND t.status = 'active') THEN
      PERFORM set_config('mc.org', _org::text, true), set_config('mc.start', pg_temp.one('-1', '0', '1', '2', '3'), true);
      _t := 'إعداد ' || pg_temp.first('setting'); PERFORM set_config('mc.org', '', true), set_config('mc.start', '', true);
    END IF;
    PERFORM set_config('mc.child', right(_child::text, 1), true); _t := concat(_t, pg_temp.act('move')); PERFORM set_config('mc.child', '', true); RETURN _t;
  WHEN 'move' THEN
    _n := COALESCE(NULLIF(current_setting('mc.child', true), '')::int, 1 + pg_temp.rnd(4)); _child := pg_temp.child(_n);
    _org := (SELECT CASE WHEN org_id = pg_temp.org_a() THEN pg_temp.org_c() ELSE pg_temp.org_a() END FROM public.orphans WHERE id = _child);
    IF public.orphan_is_locked(_child) THEN PERFORM pg_temp.unlocked(_child, 'unlock', '{}'); END IF;
    -- ما لم يصل حسابنا بعد، وشهرُ ضيفٍ لم يطالب، لم يصلُحا للإرسال يوماً. وقد يكونان من مال تحويل جهته هذه: لم يُسلَّما باليد.
    INSERT INTO pg_temp.mc_seen SELECT q.id FROM (SELECT g.id, g.orphan_id, public.cc_local_day(g.paid_at) AS on_day, public.cc_local_day(g.paid_at) AS month FROM public.guest_supports g WHERE g.paid_at IS NOT NULL
        UNION SELECT x.source_id, x.orphan_id, x.paid_on, x.month FROM public.transfer_sources() x) q JOIN public.orphans o ON o.id = q.orphan_id JOIN public.transfer_settings t ON t.org_id = o.org_id AND t.status = 'active'
     WHERE o.id = _child AND (q.month >= t.start_month OR q.on_day >= public.cc_local_day(t.decided_at)) AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_moved w WHERE w.source = q.id) ON CONFLICT DO NOTHING;
    INSERT INTO pg_temp.mc_moved SELECT m.source FROM pg_temp.mc_src m JOIN public.sponsorships z ON z.id = m.s WHERE z.orphan_id = _child
      UNION SELECT g.id FROM public.guest_supports g WHERE g.orphan_id = _child AND g.paid_at IS NOT NULL ON CONFLICT DO NOTHING;
    INSERT INTO pg_temp.mc_gap SELECT x.source_id FROM public.transfer_sources() x WHERE x.orphan_id = _child AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_seen q WHERE q.source = x.source_id)
       AND NOT EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.org_id = x.org_id AND t.country_code = x.country_code AND t.status = 'active')
     UNION SELECT g.id FROM public.guest_supports g JOIN public.orphans o ON o.id = g.orphan_id WHERE o.id = _child AND g.paid_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_seen q WHERE q.source = g.id)
       AND NOT EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.org_id = o.org_id AND t.status = 'active') ON CONFLICT DO NOTHING;
    _t := _n || CASE WHEN _org = pg_temp.org_c() THEN ' إلى الثانية ' ELSE ' إلى الأولى ' END || pg_temp.admin_sql(format('UPDATE public.orphans SET org_id = %L WHERE id = %L', _org, _child));
    -- ونصفُ من ينتقل يُفتح لجهته الجديدة تحويلُها بعده.
    IF pg_temp.rnd(2) = 0 THEN
      PERFORM set_config('mc.org', _org::text, true); _t := _t || ' ؛ إعداد ' || pg_temp.act('setting'); PERFORM set_config('mc.org', '', true); END IF;
    RETURN _t;
  WHEN 'say' THEN
    SELECT x.* INTO _x FROM pg_temp.mc_now x WHERE x.unsaid AND x.state = 'paid' ORDER BY hashtextextended(x.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    _n := pg_temp.rnd(2);
    RETURN 'p' || _x.n || CASE _n WHEN 0 THEN ' سُوّي ' ELSE ' لم يُسوَّ ' END || pg_temp.said(pg_temp.as_user('plain', format('admin_transfer_moved_decide(%L, %L, %L, %L)',
      (SELECT orphan_id FROM public.sponsorships WHERE id = _x.s), ARRAY[_x.source], _n = 1, 'راجعت كشف الجهة الأولى')));
  WHEN 'suspend' THEN
    _org := CASE pg_temp.rnd(2) WHEN 0 THEN pg_temp.org_a() ELSE pg_temp.org_c() END;
    RETURN pg_temp.owner_of(_org) || ' ' || pg_temp.admin_sql(format('UPDATE public.care_organizations SET status = CASE status WHEN ''approved'' THEN ''suspended'' ELSE ''approved'' END::public.org_status WHERE id = %L', _org));
  WHEN 'send' THEN
    -- الطريق كلّه بخطواته: من التجهيز إلى رقم البنك.
    FOR _i IN 1 .. 4 LOOP _t := concat_ws(' ؛ ', _t, pg_temp.act('batch')); EXIT WHEN _t !~ ' ok[^؛]*$'; END LOOP; RETURN _t;
  WHEN 'setting' THEN
    _org := COALESCE(NULLIF(current_setting('mc.org', true), '')::uuid,
      CASE WHEN pg_temp.rnd(3) > 0 OR NOT EXISTS (SELECT 1 FROM pg_temp.mc_src) THEN pg_temp.org_a() ELSE pg_temp.org_c() END);
    _n := COALESCE(NULLIF(current_setting('mc.start', true), '')::int, CASE WHEN EXISTS (SELECT 1 FROM pg_temp.mc_src) THEN (ARRAY[-1, 0, 0, 1, 1, 2, 3])[1 + pg_temp.rnd(7)] ELSE 1 + pg_temp.rnd(3) END);
    _j := pg_temp.as_user('proposer', format('admin_transfer_setting_propose(%L, %L, %L, %L, %L, %L, %L, %L, 35, %L)', 'LK', _org, pg_temp.one('wamy_bears', 'deducted'),
      'مستفيد 9900', pg_temp.month(_n), ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')], 'إعدادٌ لاختبار الحفظ'));
    IF _j->>'id' IS NULL THEN RETURN pg_temp.said(_j); END IF;
    _t := pg_temp.code(pg_temp.as_user('decider', format('admin_transfer_setting_decide(%L, true, %L, true)', _j->>'id', 'راجعت الأسماء والحساب')));
    IF _t <> 'ok' THEN PERFORM pg_temp.as_user('decider', format('admin_transfer_setting_decide(%L, false, %L)', _j->>'id', 'يُؤجَّل')); END IF;
    RETURN pg_temp.owner_of(_org) || ' من ' || pg_temp.month(_n) || CASE WHEN _t = 'ok' THEN ' ok' ELSE ' رُفض ' || _t END;
  WHEN 'draft' THEN
    SELECT m.*, x.paid, x.refunded INTO _x FROM pg_temp.mc_src m JOIN pg_temp.mc_now x USING (n) ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    -- سنتٌ، أو بعضُ شهر، أو شهرٌ كامل، أو كلُّ ما في المصدر من شهوره كلّها.
    _a := CASE pg_temp.rnd(4) WHEN 0 THEN 0.01 WHEN 1 THEN round(_x.paid * 0.4, 2) WHEN 2 THEN _x.paid
               ELSE COALESCE(NULLIF((public.fund_source_scope(CASE _x.kind WHEN 'payment' THEN 'sponsorship' ELSE _x.kind END, CASE _x.kind WHEN 'payment' THEN _x.s ELSE _x.source END)->>'available')::numeric, 0), _x.paid) END;
    RETURN 'p' || _x.n || ' ' || _a || ' ' || pg_temp.said(pg_temp.as_user('finance', CASE _x.kind WHEN 'payment' THEN pg_temp.fund('sponsorship', _x.s, _a) ELSE pg_temp.fund('guest_support', _x.source, _a) END));
  WHEN 'spend' THEN
    _t := pg_temp.first('draft'); RETURN CASE WHEN _t ~ ' ok ؛ $' THEN _t || pg_temp.act('approve') ELSE '-' END;
  WHEN 'approve', 'void' THEN
    SELECT a.* INTO _x FROM public.fund_allocations a WHERE a.voided_at IS NULL AND (a.status = 'draft' OR _op = 'void') 
     ORDER BY hashtextextended(concat_ws('/', a.status, a.amount, (SELECT min(n) FROM pg_temp.mc_src WHERE a.source_id IN (s, source))), _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    RETURN _x.amount || ' ' || pg_temp.said(pg_temp.as_user('plain', format('admin_fund_allocation_%s(%L, %L)', _op, _x.id, 'رأيت كشف المكتب')));
  WHEN 'batch', 'undo' THEN
    SELECT b.* INTO _x FROM public.transfer_batches b WHERE b.status IN ('draft', 'submitted', 'authorised') ORDER BY hashtextextended(b.org_id::text || b.currency, _r) LIMIT 1;
    IF _x.id IS NULL AND _op = 'undo' THEN
      FOR _n IN 0 .. pg_temp.rnd(3) LOOP _pre := concat(_pre, pg_temp.first('batch')); END LOOP;
      SELECT b.* INTO _x FROM public.transfer_batches b WHERE b.status IN ('draft', 'submitted', 'authorised') LIMIT 1;
      IF _x.id IS NULL THEN RETURN '-'; END IF;
    END IF;
    IF _x.id IS NULL THEN
      SELECT c.org_id, c.currency INTO _org, _cur FROM public.transfer_candidates('LK', NULL, NULL, NULL) c WHERE c.verdict = 'ok' ORDER BY hashtextextended(c.org_id::text || c.currency, _r) LIMIT 1;
      IF _org IS NULL THEN RETURN '-'; END IF;
      _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', _org, _cur, pg_temp.month(0)));
      RETURN pg_temp.owner_of(_org) || ' تجهيز ' || pg_temp.said(_j) || ' ' || COALESCE(_j->>'total', '');
    END IF;
    _t := CASE WHEN _op = 'undo' AND _x.status = 'authorised' THEN 'not_sent' WHEN _op = 'undo' AND _x.status = 'submitted' THEN 'return' WHEN _op = 'undo' THEN 'cancel'
               WHEN _x.status = 'draft' THEN 'submit' WHEN _x.status = 'submitted' THEN 'authorise' ELSE 'record' END;
    _j := pg_temp.as_user(CASE WHEN _t IN ('submit', 'cancel') THEN 'preparer' ELSE 'approver' END, CASE _t
      WHEN 'record' THEN format('transfer_batch_record(%L, %L, %L, %L)', _x.id, 'W-' || _x.id, _x.total, public.transfer_today())
      WHEN 'submit' THEN format('transfer_batch_submit(%L, %L)', _x.id, _x.lines_hash)
      WHEN 'authorise' THEN format('transfer_batch_authorise(%L, %L)', _x.id, _x.lines_hash)
      ELSE format('transfer_batch_%s(%L, %L)', _t, _x.id, 'سببٌ مكتوب للتراجع') END);
    -- تغيّرت القائمة بعد أن جُهّزت: يُجهَّز من جديد، أو يُلغى.
    IF pg_temp.code(_j) IN ('stale_view', 'line_changed') THEN
      _t := _t || ' ' || pg_temp.code(_j) || ' ثم إلغاء'; _j := pg_temp.as_user('preparer', format('transfer_batch_cancel(%L, %L)', _x.id, 'تغيّرت قائمته')); END IF;
    RETURN concat(_pre, _t, ' ', pg_temp.said(_j));
  WHEN 'receive' THEN
    SELECT b.*, public.transfer_effective_total(b.id) AS due INTO _x FROM public.transfer_batches b WHERE b.status = 'recorded' AND b.received_on IS NULL ORDER BY b.batch_no LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _n := CASE current_setting('mc.op') WHEN 'shortfall' THEN 1 ELSE pg_temp.rnd(3) END; _a := CASE _n WHEN 0 THEN _x.due WHEN 1 THEN round(_x.due * 0.95, 2) ELSE round(_x.due * 301.37, 2) END;
    RETURN _a || ' من ' || _x.due || ' ' || pg_temp.said(pg_temp.as_user(pg_temp.owner_of(_x.org_id), format('org_batch_received(%L, %L, %L, %L)', _x.id, public.transfer_today(), _a, CASE _n WHEN 2 THEN 'LKR' ELSE _x.currency END)));
  WHEN 'accept' THEN
    IF NOT EXISTS (SELECT 1 FROM public.transfer_batches b WHERE b.status = 'recorded' AND public.transfer_received_state(b.id) IN ('unverified', 'short')) THEN
      IF NOT EXISTS (SELECT 1 FROM public.transfer_batches WHERE status = 'recorded' AND received_on IS NULL) THEN PERFORM pg_temp.first('send'); END IF;
      PERFORM pg_temp.first('receive'); END IF;
    SELECT b.* INTO _x FROM public.transfer_batches b WHERE b.status = 'recorded' AND public.transfer_received_state(b.id) IN ('unverified', 'short') ORDER BY b.batch_no LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    RETURN pg_temp.said(pg_temp.as_user('approver2', format('transfer_received_accept(%L, %L)', _x.id, 'رأيت إشعار البنك المراسل')));
  WHEN 'recount' THEN
    -- الجهة تصحّح ما قالت إنه وصلها بعد أن أُكّد تسليمُ أسرة: يزيد، أو ينقص إلى ما سُلّم لا دونه وينتظر من يقبله، ولا تتغيّر عملته. وإن لم يُؤكَّد شيءٌ أُكّد أوّلاً.
    IF NOT EXISTS (SELECT 1 FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id WHERE d.status = 'delivered' AND b.closed_at IS NULL) THEN _pre := pg_temp.first('confirm'); END IF;
    SELECT b.*, public.transfer_effective_total(b.id) AS due, g.given INTO _x FROM public.transfer_batches b
     CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = b.id AND d.status = 'delivered') AS given) g
     WHERE b.received_on IS NOT NULL AND b.closed_at IS NULL ORDER BY g.given DESC, b.batch_no LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _n := pg_temp.rnd(6); _cur := CASE _n WHEN 5 THEN CASE _x.received_currency WHEN 'EUR' THEN 'SAR' ELSE 'EUR' END ELSE _x.received_currency END;
    _a := round(CASE _n WHEN 4 THEN _x.received_amount * 0.97 WHEN 5 THEN _x.due * 0.9 ELSE
            CASE WHEN _x.received_currency <> _x.currency THEN _x.received_amount * 1.0133 WHEN _n < 2 THEN _x.due ELSE (_x.received_amount + _x.due) / 2 END END, 2);
    _j := pg_temp.as_user(pg_temp.owner_of(_x.org_id), format('org_batch_received(%L, %L, %L, %L)', _x.id, public.transfer_today(), _a, _cur));
    -- لا تتغيّر عملته بعد أن سُلّم منه، ولا ينزل عمّا سُلّم، وما نقص منه ينتظر من يقبله.
    IF pg_temp.code(_j) = 'ok' AND (_x.given AND _cur <> _x.received_currency OR _a < COALESCE((SELECT sum(d.handed_amount) FROM public.disbursements d WHERE d.batch_id = _x.id), 0)
         OR (_cur = _x.received_currency AND _a < _x.received_amount AND public.transfer_received_state(_x.id) NOT IN ('short', 'unverified'))) THEN
      PERFORM pg_temp.broken('C2 نقص ما وصل بعد أن سُلّم منه', _a || ' ' || _cur); END IF;
    RETURN concat(_pre, _x.received_amount, ' إلى ', _a, ' ', _cur, CASE WHEN _x.given THEN ' بعد تسليم ' ELSE ' ' END, pg_temp.said(_j));
  WHEN 'hand', 'problem', 'confirm', 'back' THEN
    -- لا يُسلَّم ولا يُؤكَّد ما لم يخرج ويصل: فإن لم يكن خرج شيءٌ خرج الآن.
    IF _op IN ('hand', 'confirm') AND NOT EXISTS (SELECT 1 FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id WHERE d.status IN ('transferred', 'waiting_family') AND b.received_on IS NOT NULL) THEN
      IF NOT EXISTS (SELECT 1 FROM public.transfer_batches WHERE status = 'recorded' AND received_on IS NULL) THEN _pre := pg_temp.first('send'); END IF;
      _pre := concat(_pre, pg_temp.first('receive'), pg_temp.first('accept'));
    END IF;
    IF _op = 'confirm' AND NOT EXISTS (SELECT 1 FROM public.disbursements d WHERE d.status IN ('transferred', 'waiting_family') AND (d.handed_on IS NOT NULL OR d.handover_problem IS NOT NULL)) THEN
      _pre := concat(_pre, pg_temp.first('hand')); END IF;
    SELECT d.*, b.org_id AS home, COALESCE(b.received_currency, b.currency) AS in_hand, public.transfer_row_due(d.id) AS due INTO _x FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id
      JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id JOIN pg_temp.mc_src m ON m.source = COALESCE(l.payment_id, l.guest_support_id)
     WHERE d.status IN ('transferred', 'waiting_family') AND (_op <> 'confirm' OR d.handed_on IS NOT NULL OR d.handover_problem IS NOT NULL)
     ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    IF _op = 'hand' THEN
      _a := COALESCE(CASE pg_temp.rnd(4) WHEN 0 THEN round(_x.due * 0.9, 2) WHEN 1 THEN _x.amount ELSE _x.due END, _x.amount);
      -- وتزيد الجهة لأسرةٍ أحياناً: قطعةً، أو خُمسَ نصيبها. ما زاد عن باقي التقريب يُرفض حين تُعرف الأنصبة.
      IF NOT current_setting('mc.known')::boolean AND _r % 5 < 2 THEN _a := COALESCE(_x.due, _x.amount) * CASE _r % 5 WHEN 0 THEN 1.2 ELSE 1 END + pg_temp.coin(_x.in_hand); END IF;
      -- ما يُعدّ في اليد: بأصغر نقدٍ في عملته.
      _a := GREATEST(floor(_a / pg_temp.coin(_x.in_hand)), 1) * pg_temp.coin(_x.in_hand);
      RETURN concat(_pre, _a, ' من ', COALESCE(_x.due::text, '؟'), ' ', pg_temp.said(pg_temp.hand_row(_x.id, _x.home, _a, _x.in_hand)));
    ELSIF _op = 'problem' THEN
      RETURN pg_temp.said(pg_temp.as_user(pg_temp.owner_of(_x.home), format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _x.id, 'family_unreachable')));
    ELSIF _op = 'back' THEN
      _a := CASE CASE current_setting('mc.op') WHEN 'shortfall' THEN 0 ELSE pg_temp.rnd(3) END WHEN 0 THEN round(COALESCE(_x.due, _x.amount) * 0.9, 2) ELSE COALESCE(_x.due, _x.amount) END;
      -- وكشفُ البنك يُظهر النصيب بكسره، لا ما يُدفع في اليد.
      IF NOT current_setting('mc.known')::boolean AND _r % 2 = 0 AND _a = _x.due THEN
        _a := COALESCE((SELECT u.share FROM public.transfer_batch_dues(_x.batch_id) u WHERE u.id = _x.id), _a); END IF;
      RETURN _a || ' من ' || COALESCE(_x.due::text, '؟') || ' ' || pg_temp.said(pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, %L, %L)', _x.id, public.transfer_today(), 'BK-' || pg_temp.rnd(1000000), _a, 'أعاده البنك')));
    END IF;
    IF _x.handed_on IS NOT NULL THEN PERFORM pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _x.id)); END IF;
    RETURN concat(_pre, pg_temp.said(pg_temp.as_user('confirmer', CASE WHEN _x.handed_on IS NULL THEN format('transfer_family_wait(%L, %L)', _x.id, 'لم يُوصل إلى أسرته') ELSE format('transfer_confirm_delivery(%L)', _x.id) END)));
  WHEN 'rest' THEN
    -- أسرةٌ أخذت بعض نصيبها ثم غابت أو غادر طفلها: باقيها يُنتظر، أو يعود كلُّه أو بعضُه، أو يُقرَّر نقصُه.
    SELECT d.id, q.step, q.ask, b.org_id AS home INTO _x FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id CROSS JOIN LATERAL public.transfer_rows(d.batch_id) q
     WHERE q.id = d.id AND d.status = 'delivered' AND q.step IN ('absent', 'left', 'gap', 'waits') AND NOT q.pending ORDER BY b.batch_no, d.payment_id LIMIT 1;
    IF _x.id IS NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id WHERE d.status = 'transferred' AND d.handed_on IS NULL AND b.received_on IS NOT NULL AND public.transfer_waits(b.id) IS NULL) THEN
        IF NOT EXISTS (SELECT 1 FROM public.transfer_batches WHERE status = 'recorded' AND received_on IS NULL) THEN _pre := pg_temp.first('send'); END IF;
        _pre := concat(_pre, pg_temp.first('receive'), pg_temp.first('accept')); END IF;
      SELECT d.id, q.step, q.ask, b.org_id AS home, b.received_currency AS in_hand, pg_temp.coin(b.received_currency) AS coin INTO _x FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id CROSS JOIN LATERAL public.transfer_rows(d.batch_id) q
       WHERE q.id = d.id AND q.step = 'hand' AND d.handed_on IS NULL AND q.ask >= 2 * pg_temp.coin(b.received_currency) ORDER BY b.batch_no, d.payment_id LIMIT 1;
      IF _x.id IS NULL THEN RETURN '-'; END IF;
      _a := GREATEST(floor(_x.ask * (1 + pg_temp.rnd(8)) / 10 / _x.coin), 1) * _x.coin;
      _pre := concat(_pre, _a, ' من ', _x.ask, ' ', pg_temp.said(pg_temp.hand_row(_x.id, _x.home, _a, _x.in_hand)), ' ؛ ');
      PERFORM pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _x.id));
      _j := pg_temp.as_user(pg_temp.owner_of(_x.home), format('org_rest_problem(%L, %L)', _x.id, CASE pg_temp.rnd(3) WHEN 0 THEN 'child_left' ELSE 'family_unreachable' END));
      RETURN concat(_pre, 'باقيها ', pg_temp.said(_j), ' ؛ ', pg_temp.said(pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _x.id)))); END IF;
    _n := pg_temp.rnd(4);
    IF _n = 0 AND _x.step = 'absent' THEN RETURN 'يُنتظر ' || pg_temp.said(pg_temp.as_user('confirmer', format('transfer_family_wait(%L, %L)', _x.id, 'سافرت الأسرة'))); END IF;
    _a := CASE WHEN _n = 1 THEN GREATEST(round(_x.ask / 2, 2), 0.01) ELSE _x.ask END;
    _j := pg_temp.as_user('approver', CASE WHEN _n = 3 THEN format('transfer_shortfall_propose(%L, %L, %L)', _x.id, 'أُنفق في الطريق', _x.ask)
            ELSE format('transfer_return_propose(%L, %L, %L, %L, %L)', _x.id, public.transfer_today(), 'RS-' || pg_temp.rnd(1000000), _a, 'غابت الأسرة') END);
    RETURN concat(CASE WHEN _n = 3 THEN 'نقص ' ELSE 'عاد ' END, _a, ' من ', _x.ask, ' ', pg_temp.said(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته'))));
  WHEN 'late_in' THEN
    -- وصل باقي المال بعد أن أُغلق التحويل على ما وصل.
    IF NOT EXISTS (SELECT 1 FROM public.transfer_batches b WHERE b.closed_at IS NOT NULL AND b.received_currency = b.currency AND b.received_amount < public.transfer_effective_total(b.id)) THEN
      FOR _x IN SELECT b.id FROM public.transfer_batches b WHERE b.closed_at IS NULL AND b.received_currency = b.currency AND b.received_amount < public.transfer_effective_total(b.id) ORDER BY b.batch_no LIMIT 1 LOOP PERFORM pg_temp.finish(_x.id); END LOOP; END IF;
    SELECT b.id, b.org_id, public.transfer_effective_total(b.id) - b.received_amount AS due INTO _x FROM public.transfer_batches b WHERE b.closed_at IS NOT NULL AND b.received_currency = b.currency AND b.received_amount < public.transfer_effective_total(b.id) ORDER BY b.batch_no LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _a := CASE pg_temp.rnd(3) WHEN 0 THEN GREATEST(round(_x.due / 2, 2), 0.01) ELSE _x.due END;
    RETURN _a || ' من ' || _x.due || ' ' || pg_temp.said(pg_temp.as_user(pg_temp.owner_of(_x.org_id), format('org_batch_late(%L, %L, %L)', _x.id, public.transfer_today(), _a)));
  WHEN 'back_decide' THEN
    SELECT r.* INTO _x FROM public.transfer_returns r WHERE r.state = 'proposed' ORDER BY r.bank_ref LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    RETURN pg_temp.said(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, %L, %L)', _x.id, pg_temp.rnd(4) > 0, 'راجعت كشف الحساب')));
  WHEN 'shortfall' THEN
    -- صفٌّ عاد ناقصاً ولم يُقل أين ذهب باقيه. وإن لم يكن عاد شيءٌ عاد الآن، ونصفُه من تحويلٍ وصل ناقصاً ولم يُقبل بعد.
    IF NOT EXISTS (SELECT 1 FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id AND l.released_at IS NULL WHERE d.status = 'returned') THEN
      IF _r % 2 = 0 THEN
        IF NOT EXISTS (SELECT 1 FROM public.transfer_batches WHERE status = 'recorded' AND received_on IS NULL) THEN PERFORM pg_temp.first('send'); END IF;
        PERFORM pg_temp.first('receive'); END IF;
      PERFORM pg_temp.first('back');
      PERFORM pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', r.id, 'عاد إلى حسابنا')) FROM (SELECT id FROM public.transfer_returns WHERE state = 'proposed' AND kind = 'return' ORDER BY bank_ref LIMIT 1) r;
    END IF;
    SELECT d.id INTO _x FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id AND l.released_at IS NULL WHERE d.status = 'returned' ORDER BY l.line_no LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', _x.id, 'رسمٌ أخذه البنك'));
    RETURN pg_temp.said(_j) || CASE WHEN (_j->>'ok')::boolean AND pg_temp.rnd(2) = 0 THEN ' وتأكيدُه ' || replace(pg_temp.said(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'راجعت كشف الحساب'))), 'رُفض', 'لم يُقبل') ELSE '' END;
  WHEN 'exit' THEN
    -- ونصفُ من يخرج له شهرٌ لا يُعرف أسُوّي، إن كان.
    _n := COALESCE((SELECT right(o.id::text, 1)::int FROM pg_temp.mc_now v JOIN public.sponsorships z ON z.id = v.s JOIN public.orphans o ON o.id = z.orphan_id
             WHERE v.unsaid AND o.exited_at IS NULL AND _r % 2 = 0 ORDER BY v.n LIMIT 1), 1 + pg_temp.rnd(4)); _child := pg_temp.child(_n);
    RETURN _n || ' ' || pg_temp.said(pg_temp.unlocked(_child, 'archive', '{"exit_reason":"returned_to_family"}'));
  WHEN 'cancel' THEN
    SELECT s.*, u.name INTO _x FROM public.sponsorships s JOIN pg_temp.mc_src m ON m.s = s.id JOIN pg_temp.tw_people u ON u.id = s.sponsor_id
     WHERE s.status IN ('active', 'paused') AND s.cancel_effective_at IS NULL ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    RETURN pg_temp.said(pg_temp.as_user(_x.name, format('sponsor_cancel_sponsorship(%L, %L)', _x.id, 'financial')));
  WHEN 'month' THEN
    -- مضى شهرٌ على كلّ حجزٍ قائم، ثم مرّ الدور.
    IF EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE lifted_at IS NULL) THEN
      SET LOCAL session_replication_role = replica;
      UPDATE public.transfer_exclusions SET created_at = created_at - interval '32 days' WHERE lifted_at IS NULL;
      SET LOCAL session_replication_role = origin;
    END IF;
    UPDATE public.orphan_freezes SET frozen_at = frozen_at - interval '32 days';
    PERFORM public.transfer_charge_stop_tick(); _j := public.charge_held_month_tick();
    RETURN CASE WHEN (_j->>'raised')::int + (_j->>'closed')::int = 0 THEN '-' ELSE 'فُتح ' || (_j->>'raised') || ' وأُغلق ' || (_j->>'closed') END;
  WHEN 'decide' THEN
    -- لا سؤالَ مفتوحاً وفي المال محجوز: يمضي شهرٌ فيُسأل.
    IF current_setting('mc.op') IN ('bank_out', 'bank_card', 'bank_seen') AND NOT current_setting('mc.old')::boolean AND NOT EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'charge_held_month' AND status = 'open') THEN PERFORM pg_temp.first('month'); END IF;
    SELECT i.*, m.n INTO _x FROM public.money_issues i JOIN pg_temp.mc_src m ON m.s = i.sponsorship_id WHERE i.kind = 'charge_held_month' AND i.status = 'open' ORDER BY m.n LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    -- وواحدٌ من كلّ أربعة يقع في ماله شيءٌ والشاشة مفتوحة: لا يُقرَّر ما لم يُرَ.
    IF NOT current_setting('mc.known')::boolean AND _r % 4 = 0 THEN
      _log := pg_temp.stale(_x.id, _x.sponsorship_id) || ' ';
      SELECT i.*, m.n INTO _x FROM public.money_issues i JOIN pg_temp.mc_src m ON m.s = i.sponsorship_id WHERE i.id = _x.id AND i.status = 'open' ORDER BY m.n LIMIT 1;
      IF _x.id IS NULL THEN RETURN _log || ' وأُغلق'; END IF;
    END IF;
    IF _x.detail ? 'again' THEN
      _t := pg_temp.one('send', 'send', 'wait', 'refund');
      RETURN _log || 'p' || _x.n || ' ثانيةً ' || _t || ' ' || pg_temp.said(pg_temp.as_user('approver2', pg_temp.tf_decide(_x.id, _t, 'قرارٌ ثانٍ في الموعود')));
    END IF;
    _t := pg_temp.one('refund', 'refund', 'wait');
    _j := pg_temp.hold_decide(_x.id, _t, 'قرارٌ في المحتجز');
    -- ولا يُقرَّر الردّ وفيها شهرٌ لا يُعرف أسُوّي: يُرفض برمزه، ولا يُرفض به غيرُها.
    IF _t = 'refund' AND pg_temp.code(_j) IN ('ok', 'moved_undecided') AND (pg_temp.code(_j) = 'ok') = EXISTS (SELECT 1 FROM pg_temp.mc_now v
         WHERE v.s = _x.sponsorship_id AND v.unsaid AND v.state = 'paid' AND v.rest > 0 AND v.line IS NULL AND v.promised + v.bank_recorded = 0) THEN
      PERFORM pg_temp.broken('C5 قرارُ الردّ وشهرٌ لم يُقل فيه شيء', 'p' || _x.n || ' ' || pg_temp.code(_j)); END IF;
    RETURN _log || 'p' || _x.n || ' ' || _t || ' ' || pg_temp.said(_j);
  WHEN 'bank_out', 'bank_seen' THEN
    -- لا يُردّ من البنك ما لم يُقرَّر ردُّه، ولا يؤكَّد ما لم يُسجَّل.
    IF NOT EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'refund_due' AND provider = 'manual' AND status = 'open') THEN PERFORM pg_temp.first('decide'); END IF;
    IF _op = 'bank_seen' AND NOT EXISTS (SELECT 1 FROM public.bank_refunds WHERE status = 'recorded') THEN PERFORM pg_temp.first('bank_out'); END IF;
    SELECT i.*, m.n INTO _x FROM public.money_issues i JOIN pg_temp.mc_src m ON m.source::text = i.detail->>'source_id' WHERE i.kind = 'refund_due' AND i.provider = 'manual' AND i.status = 'open' ORDER BY m.n LIMIT 1;
    -- وما سُجّل على بطاقةٍ أو شهر ضيف، ولو أُغلق وعدُه بما ردّه المزوّد بعد أن سُجّل.
    IF _op = 'bank_seen' AND NOT current_setting('mc.old')::boolean THEN
      SELECT i.*, m.n INTO _x FROM public.bank_refunds b JOIN pg_temp.mc_src m ON m.source = COALESCE(b.payment_id, b.guest_support_id) JOIN public.money_issues i ON i.kind = 'refund_due' AND i.detail->>'source_id' = m.source::text
       WHERE b.status = 'recorded' ORDER BY m.s::text = current_setting('mc.first') DESC, i.status = 'open' DESC, m.n LIMIT 1; END IF;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    IF _op = 'bank_out' THEN
      _t := 'p' || _x.n || ' ' || pg_temp.said(pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _x.id, public.transfer_today(), 'OUT-' || pg_temp.rnd(1000000), 'رُدّ من حساب الندوة', pg_temp.tf_due(_x.id))));
      -- ومن يرفع حجزها والمال خرج من البنك.
      RETURN _t || CASE pg_temp.rnd(2) WHEN 0 THEN ' ثم رفعٌ ' || replace(pg_temp.act('lift'), 'رُفض', 'لم يُقبل') ELSE '' END;
    END IF;
    _n := pg_temp.rnd(3);
    RETURN 'p' || _x.n || CASE WHEN _n > 0 THEN ' رآه ' ELSE ' لم يره ' END || pg_temp.said(pg_temp.as_user('finance', format('admin_bank_refund_decide(%L, %L, %L, %L)', _x.id, _n > 0, 'راجعت الكشف', pg_temp.tf_out(_x.id))));
  WHEN 'bank_card' THEN
    -- وعدٌ على بطاقةٍ لا يردّه مزوّدها: يُردّ من البنك كلُّه أو نصفُه. وحوالةٌ واحدة تردّ دفعاتِ كافلٍ واحد في يومها، ولا تردّ لغيره.
    IF NOT EXISTS (SELECT 1 FROM public.money_issues WHERE kind = 'refund_due' AND provider <> 'manual' AND status = 'open') THEN _pre := pg_temp.first(pg_temp.one('decide', 'mistake')); END IF;
    SELECT i.*, m.n, m.source, z.sponsor_id INTO _x FROM public.money_issues i JOIN pg_temp.mc_src m ON m.source::text = i.detail->>'source_id' JOIN public.sponsorships z ON z.id = m.s WHERE i.kind = 'refund_due' AND i.provider <> 'manual' AND i.status = 'open'
       AND NOT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE COALESCE(b.payment_id, b.guest_support_id) = m.source AND b.status = 'recorded') ORDER BY hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.id IS NULL THEN RETURN '-'; END IF;
    _a := pg_temp.tf_due(_x.id); IF pg_temp.rnd(3) = 0 OR current_setting('mc.op') = 'hand_close' THEN _a := GREATEST(round(_a / 2, 2), 0.01); END IF;
    _t := (SELECT b.bank_reference FROM public.bank_refunds b JOIN public.paid_sums v ON v.source_id = COALESCE(b.payment_id, b.guest_support_id) WHERE b.status <> 'rejected' AND v.sponsor_id <> _x.sponsor_id ORDER BY b.bank_reference LIMIT 1);
    IF _t IS NOT NULL THEN
      _j := pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _x.id, public.transfer_today(), _t, 'رُدّ من حساب الندوة', _a));
      IF pg_temp.code(_j) = 'ok' THEN PERFORM pg_temp.broken('C9 حوالةٌ واحدة رُدّ بها لاثنين', 'p' || _x.n); END IF; END IF;
    _t := 'OC-' || pg_temp.rnd(1000000);
    _j := pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _x.id, public.transfer_today(), _t, 'رُدّ من حساب الندوة', _a));
    _log := concat(_pre, 'p', _x.n, ' ', _a, ' ', pg_temp.said(_j));
    IF pg_temp.code(_j) = 'ok' THEN
      -- وله وعدٌ آخر لم يخرج ردُّه: يُردّ بالحوالة نفسها.
      SELECT i.id, m.n INTO _s, _n FROM public.money_issues i JOIN pg_temp.mc_src m ON m.source::text = i.detail->>'source_id' JOIN public.sponsorships z ON z.id = m.s WHERE i.kind = 'refund_due' AND i.status = 'open' AND z.sponsor_id = _x.sponsor_id
         AND NOT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE COALESCE(b.payment_id, b.guest_support_id) = m.source AND b.status = 'recorded') ORDER BY m.n LIMIT 1;
      IF _s IS NOT NULL THEN
        _t := pg_temp.code(pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _s, public.transfer_today(), _t, 'رُدّ من حساب الندوة', pg_temp.tf_due(_s))));
        IF _t = 'reference_used' THEN PERFORM pg_temp.broken('C9 حوالةُ كافلٍ لا تردّ له دفعتين', 'p' || _x.n || ' وp' || _n); END IF;
        IF _t = 'ok' THEN PERFORM set_config('mc.shared', '1', true); _log := _log || ' ومعها p' || _n; END IF; END IF; END IF;
    -- وواحدٌ من كلّ خمسة يردّ المزوّد معظمَه وينازعه صاحبه قبل أن يؤكَّد ما خرج من البنك، ثم نكسبها أو لا.
    IF pg_temp.code(_j) = 'ok' AND _r % 5 = 4 THEN
      SELECT m.*, v.paid, v.refunded, v.currency AS cur, _x.id AS issue INTO _x FROM pg_temp.mc_src m JOIN public.paid_sums v ON v.source_id = m.source WHERE m.source = _x.source;
      _a := round((_x.paid - _x.refunded) * 0.8, 2);
      FOREACH _t IN ARRAY CASE WHEN _r % 2 = 0 THEN ARRAY['refunded', 'disputed', 'confirm', 'dispute_won'] ELSE ARRAY['refunded', 'disputed', 'confirm'] END LOOP
        IF _t = 'confirm' THEN _j := pg_temp.as_user('finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _x.issue, 'راجعت الكشف', pg_temp.tf_out(_x.issue)));
        ELSIF _x.kind = 'payment' THEN _j := public.mark_provider_payment(_x.s, 'fake', _x.ref, NULL, _t, CASE _t WHEN 'refunded' THEN _a END, 'eo' || _r || _t || _x.ref, 'ro' || _r || _t || _x.ref, _x.cur);
        ELSE _j := public.mark_guest_payment(_x.source, _t, CASE _t WHEN 'refunded' THEN _a END, _x.ref, 'eo' || _r || _t || _x.ref, 'ro' || _r || _t || _x.ref, _x.cur); END IF;
        _log := concat(_log, ' ', _t, ' ', pg_temp.said(_j));
      END LOOP;
      INSERT INTO pg_temp.mc_told_back VALUES (_x.source, _a);
      IF _r % 2 = 1 THEN INSERT INTO pg_temp.mc_fought VALUES (_x.source) ON CONFLICT DO NOTHING; END IF;
      RETURN _log;
    END IF;
    IF pg_temp.code(_j) <> 'ok' OR pg_temp.rnd(3) = 0 THEN RETURN _log; END IF;
    _n := pg_temp.rnd(4);
    RETURN _log || CASE WHEN _n > 0 THEN ' رآه ' ELSE ' لم يره ' END || pg_temp.said(pg_temp.as_user('finance', format('admin_bank_refund_decide(%L, %L, %L, %L)', _x.id, _n > 0, 'راجعت الكشف', pg_temp.tf_out(_x.id))));
  WHEN 'twice' THEN
    -- ثم ردّه المزوّد أيضاً، أو نازعه صاحبه وقد عاد إليه من بنكنا، أو كسبنا ما نازعه.
    IF NOT EXISTS (SELECT 1 FROM public.bank_refunds b JOIN pg_temp.mc_src m ON m.source = COALESCE(b.payment_id, b.guest_support_id) WHERE b.status = 'confirmed' AND m.road = 'card') THEN _pre := pg_temp.first('bank_card'); END IF;
    SELECT m.*, v.paid, v.state, v.currency AS cur, COALESCE((SELECT sum(b.amount) FROM pg_temp.mc_told_back b WHERE b.source = m.source), 0) AS told, v.state = 'disputed' OR EXISTS (SELECT 1 FROM pg_temp.mc_fought f WHERE f.source = m.source) AS fought
      INTO _x FROM pg_temp.mc_src m JOIN public.paid_sums v ON v.source_id = m.source
     WHERE m.road = 'card' AND EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.status = 'confirmed' AND COALESCE(b.payment_id, b.guest_support_id) = m.source) ORDER BY m.s::text = current_setting('mc.first') DESC, hashtextextended(m.n::text, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN '-'; END IF;
    IF _x.fought THEN
      RETURN concat(_pre, 'p', _x.n, ' كُسبت ', pg_temp.win(_x.source)); END IF;
    _t := CASE WHEN pg_temp.rnd(2) = 0 OR _x.told >= _x.paid THEN 'disputed' ELSE 'refunded' END;
    _a := CASE _t WHEN 'refunded' THEN LEAST(round(_x.paid * (ARRAY[0.3, 1])[1 + pg_temp.rnd(2)], 2), _x.paid - _x.told) END;
    _log := 't' || pg_temp.rnd(1000000) || _x.ref;
    -- والخبرُ نفسه يصل مرّتين، ولا يضيف شيئاً.
    FOR _i IN 1 .. 2 LOOP
      IF _x.kind = 'payment' THEN _j := public.mark_provider_payment(_x.s, 'fake', _x.ref, NULL, _t, _a, 'e' || _log, 'r' || _log, _x.cur);
      ELSE _j := public.mark_guest_payment(_x.source, _t, _a, _x.ref, 'e' || _log, 'r' || _log, _x.cur); END IF; END LOOP;
    IF _a IS NOT NULL THEN INSERT INTO pg_temp.mc_told_back VALUES (_x.source, _a);
    ELSE INSERT INTO pg_temp.mc_fought VALUES (_x.source) ON CONFLICT DO NOTHING; END IF;
    RETURN concat(_pre, 'p', _x.n, ' ', _t, ' ', _a);
  WHEN 'hand_close' THEN
    -- مديرٌ يغلق بيده بنداً في الصندوق أو صفّاً في المراجعة. وإغلاقُ موضع منازعةٍ خسارتُها. وإغلاقُ ما خرج مرّتين لأنه استُرد
    -- لا يحسم منازعةً قائمة، أينما عرضت الشاشة زرَّ كسبها.
    -- ونصفُها حيث يُخلط الأمران: رُدّ بعضُها من بنكنا، ونازعها صاحبها كلَّها، ثم أُغلق ما خرج مرّتين.
    IF _r % 2 = 0 THEN
      FOR _k IN 1 .. 2 LOOP
        SELECT m.*, v.currency AS cur INTO _x FROM pg_temp.mc_src m JOIN public.paid_sums v ON v.source_id = m.source WHERE m.road = 'card' AND v.state = 'paid' AND public.bank_refunded(m.source) ORDER BY m.n LIMIT 1;
        EXIT WHEN _x.n IS NOT NULL OR _k = 2; _pre := pg_temp.first('bank_card');
      END LOOP;
      IF _x.n IS NOT NULL THEN
        IF _x.kind = 'payment' THEN PERFORM public.mark_provider_payment(_x.s, 'fake', _x.ref, NULL, 'disputed', NULL, 'eh' || _r || _x.ref, 'dh' || _r || _x.ref, _x.cur);
        ELSE PERFORM public.mark_guest_payment(_x.source, 'disputed', NULL, _x.ref, 'eh' || _r || _x.ref, 'dh' || _r || _x.ref, _x.cur); END IF;
        INSERT INTO pg_temp.mc_fought VALUES (_x.source) ON CONFLICT DO NOTHING; PERFORM set_config('mc.did', '1', true); _pre := concat(_pre, 'p', _x.n, ' نوزعت ؛ '); END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM public.money_issues WHERE status = 'open' AND kind IN ('refund_twice', 'payment_disputed')) THEN _pre := pg_temp.first(pg_temp.one('dispute', 'twice')); END IF;
    FOR _k IN 1 .. 2 LOOP
    SELECT m.n, m.s, q.* INTO _x FROM pg_temp.mc_src m JOIN (
      SELECT COALESCE(i.detail->>'source_id', i.detail->>'payment_id')::uuid AS source, i.id AS issue, i.kind AS what, i.amount FROM public.money_issues i WHERE i.status = 'open' AND i.kind IN ('refund_twice', 'payment_disputed', 'payment_refunded')
      UNION ALL SELECT g.id, NULL, g.status, NULL FROM public.guest_supports g JOIN jsonb_array_elements(pg_temp.as_user('plain', 'admin_guest_review_queue()')) x ON x->>'id' = g.id::text WHERE g.claimed_by IS NOT NULL AND g.status IN ('disputed', 'refunded')) q USING (source)
     ORDER BY q.what = 'refund_twice' DESC, hashtextextended(m.n || q.what, _r) LIMIT 1;
    IF _x.n IS NULL THEN RETURN COALESCE(_pre, '') || '-'; END IF;
    -- وفي أكثرها يقع في دفعته شيءٌ بين ما رآه وضغطته: إن تغيّر ما على شاشته رُدّت، ثم يُغلق ما صار إليه.
    EXIT WHEN _k = 2 OR _r % 4 = 0;
    _t := pg_temp.view_of(_x.issue, _x.source); _log := pg_temp.face(_x.issue, _x.source);
    PERFORM set_config('mc.first', _x.s::text, true);
    _pre := concat(_pre, 'p', _x.n, ' ', _log, ' والورقة مفتوحة');
    FOR _i IN 1 .. 3 LOOP
      _pre := concat(_pre, ' ', pg_temp.act(pg_temp.one('twice', 'twice', 'bank_seen', 'refund_part', 'dispute', 'dispute_won', 'dispute_won')));
      EXIT WHEN pg_temp.face(_x.issue, _x.source) IS DISTINCT FROM _log;
    END LOOP;
    _pre := _pre || ' ؛ ';
    PERFORM set_config('mc.first', '', true), set_config('mc.did', '1', true); PERFORM pg_temp.check_all();
    IF pg_temp.face(_x.issue, _x.source) IS DISTINCT FROM _log THEN
      IF pg_temp.shut(_x.issue, _x.source, _t) = 'ok' THEN PERFORM pg_temp.broken('C9 أُغلق ما لم يُرَ', _pre || ' وصار ' || pg_temp.face(_x.issue, _x.source)); END IF;
      PERFORM set_config('mc.unseen', (current_setting('mc.unseen')::int + 1)::text, true);
    END IF;
    END LOOP;
    INSERT INTO pg_temp.mc_lost SELECT _x.source FROM pg_temp.places_to_win() w WHERE w.source = _x.source AND w.issue IS NOT DISTINCT FROM _x.issue
       AND NOT (_x.what = 'refund_twice' AND (SELECT v.state = 'disputed' FROM public.paid_sums v WHERE v.source_id = _x.source)) ON CONFLICT DO NOTHING;
    IF _x.what = 'refund_twice' THEN INSERT INTO pg_temp.mc_closed VALUES (_x.source, _x.amount) ON CONFLICT (source) DO UPDATE SET amount = EXCLUDED.amount; END IF;
    _t := pg_temp.shut(_x.issue, _x.source, pg_temp.view_of(_x.issue, _x.source));
    IF _t <> 'ok' THEN PERFORM pg_temp.broken('C9 رُدّ إغلاقُ ما على الشاشة', 'p' || _x.n || ' ' || _x.what || ' ' || _t); END IF;
    _pre := concat(_pre, 'p', _x.n, ' ', _x.what, ' ', _x.amount);
    -- وما خرج مرّتين قد يُنازَع بعد إغلاقه ثم تُحسم منازعته لنا: يعود، ثم يُغلق إن رجع إلى ما سُوّي.
    IF _x.what = 'refund_twice' AND _r % 3 > 0 THEN
      PERFORM set_config('mc.first', _x.s::text, true);
      FOR _i IN 1 .. 2 LOOP PERFORM pg_temp.check_all(); _pre := concat(_pre, ' ثم ', pg_temp.act('twice')); END LOOP;
      PERFORM set_config('mc.first', '', true), set_config('mc.did', '1', true);
    END IF;
    RETURN _pre;
  END CASE;
-- خطأُ دالّةٍ في وجه نداءٍ لا محلّ له رفضٌ كغيره. وما عداه (قيدٌ فريد، أو قسمةٌ على صفر، أو مفتاحٌ غائب) فشل.
EXCEPTION WHEN raise_exception OR invalid_parameter_value OR object_not_in_prerequisite_state OR no_data_found OR check_violation OR insufficient_privilege THEN
  RETURN 'رُفض: ' || SQLERRM;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- الفحوص. ما في الجداول نفسها هو الشاهد، لا جواب الدالّة عن نفسها.
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION pg_temp.broken(_c TEXT, _what TEXT) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '%: %', _c, _what USING ERRCODE = 'MC001'; END $$;

-- C7 ما يقرؤه الكافل. يُسأل عن كلّ كفالةٍ تغيّر شيءٌ في مالها منذ آخر سؤال، ومن حسابه.
CREATE FUNCTION pg_temp.check_donors() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _s RECORD; _l JSONB; _bad TEXT;
BEGIN
  FOR _s IN SELECT q.*, u.name FROM (SELECT v.s, x.sponsor_id, min(v.n) AS n, md5(string_agg(concat_ws('/', v.source, v.paid, v.refunded, v.state, v.gone, v.row_status, d.handed_amount, x.status), ' ' ORDER BY v.n)) AS what
              FROM pg_temp.mc_now v JOIN public.sponsorships x ON x.id = v.s
              LEFT JOIN public.transfer_batch_lines l ON l.id = v.line LEFT JOIN public.disbursements d ON d.id = l.disbursement_id GROUP BY v.s, x.sponsor_id) q
            JOIN pg_temp.tw_people u ON u.id = q.sponsor_id LEFT JOIN pg_temp.mc_told t ON t.s = q.s WHERE t.what IS DISTINCT FROM q.what LOOP
    _l := pg_temp.as_user(_s.name, format('sponsorship_ledger(%L)', _s.s));
    -- مجموعه جداولُ الدفع: ما دُفع ناقصاً ما رُدّ، والمتنازع عليه ليس منه.
    SELECT string_agg(q.k || ' ' || COALESCE(q.got::text, 'لا شيء') || ' والصواب ' || q.want, ' ؛ ') INTO _bad FROM (
      WITH p AS (SELECT q.no, q.st, q.amt, q.back, l.released_at IS NULL AND b.recorded_at IS NOT NULL AS gone, d.status::text AS row_status, d.handed_amount
          FROM (SELECT id, invoice_no AS no, status::text AS st, amount AS amt, CASE WHEN status = 'refunded' THEN amount ELSE refunded_amount END AS back
                  FROM public.sponsorship_payments WHERE sponsorship_id = _s.s AND status IN ('paid', 'refunded', 'disputed')
                UNION ALL SELECT id, receipt_no, CASE status WHEN 'claimed' THEN 'paid' ELSE status END, paid_amount, CASE WHEN status = 'refunded' THEN paid_amount ELSE refunded_amount END
                  FROM public.guest_supports WHERE sponsorship_id = _s.s AND paid_at IS NOT NULL) q
          LEFT JOIN public.transfer_batch_lines l ON l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = q.id
          LEFT JOIN public.transfer_batches b ON b.id = l.batch_id LEFT JOIN public.disbursements d ON d.id = l.disbursement_id),
      y AS (SELECT x->>'month' AS month, x->>'delivery_status' AS month_status, (x->>'net')::numeric AS month_net, z.* FROM jsonb_array_elements(_l->'months') x
              CROSS JOIN LATERAL jsonb_to_recordset(x->'payments') z(invoice_no TEXT, amount NUMERIC, refunded_amount NUMERIC, status TEXT, transfer TEXT, handed_amount NUMERIC))
      SELECT 'صافي ما دُفع' AS k, _l->'totals'->>'paid' AS got, (SELECT COALESCE(sum(amt - back) FILTER (WHERE st = 'paid'), 0) FROM p)::text AS want
      UNION ALL SELECT 'ما رُدّ', _l->'totals'->>'refunded_amount', (SELECT COALESCE(sum(back), 0) FROM p)::text
      UNION ALL SELECT 'صافي الشهور', (SELECT COALESCE(sum((x->>'net')::numeric), 0)::text FROM jsonb_array_elements(_l->'months') x), (SELECT COALESCE(sum(amt - back) FILTER (WHERE st = 'paid'), 0) FROM p)::text
      -- كلّ دفعةٍ مرّةً واحدة بمبلغها وما رُدّ منها، وكلمتُها كلمةُ صفّها: وصلت بتأكيدٍ وحده، وأُرسلت بخروج مالها.
      UNION ALL SELECT 'دفعة ' || p.no, y.t, concat_ws('/', p.amt::numeric(12, 2), p.back::numeric(12, 2), p.st, CASE WHEN NOT COALESCE(p.gone, false) OR p.row_status = 'returned' THEN 'none' WHEN p.row_status = 'delivered' THEN 'delivered' ELSE 'sent' END,
                       CASE WHEN p.gone AND p.row_status = 'delivered' THEN p.handed_amount END)
        FROM p LEFT JOIN (SELECT invoice_no, string_agg(concat_ws('/', amount::numeric(12, 2), refunded_amount::numeric(12, 2), status, transfer, handed_amount), ' + ') AS t FROM y GROUP BY 1) y ON y.invoice_no = p.no
      UNION ALL SELECT 'شهر ' || y.month || ' وفيه ' || y.invoice_no, 'وصل', 'لم تصل' FROM y WHERE y.month_status = 'delivered' AND y.status = 'paid' AND y.transfer <> 'delivered') q WHERE q.got IS DISTINCT FROM q.want;
    IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C7 ما يقرؤه الكافل يخالف صفوفه', 'p' || _s.n || ' ' || _bad); END IF;
    -- والبحث برقم إيصالها أو رقم عمليّتها يجدها بمبلغها وحالها، له وللمدير، ولا يجدها كافلٌ آخر.
    SELECT string_agg(q.ref || ' ' || q.who || ' ' || q.got || ' والصواب ' || q.want, ' ؛ ') INTO _bad FROM (
      SELECT r.ref, w.who, concat_ws('/', j->>'found', (j->>'amount')::numeric(12, 2), (j->>'refunded_amount')::numeric(12, 2), j->>'currency', j->>'status', j->>'delivery_status') AS got,
             CASE WHEN w.who IN (_s.name, 'plain') THEN concat_ws('/', 'true', v.paid::numeric(12, 2), v.refunded::numeric(12, 2), v.cur, CASE WHEN r.st = 'claimed' THEN 'paid' ELSE r.st END,
               CASE WHEN NOT COALESCE(v.gone, false) OR v.row_status = 'returned' THEN NULL WHEN v.row_status = 'delivered' THEN 'delivered' ELSE 'transferred' END) ELSE 'false' END AS want
        FROM pg_temp.mc_now v JOIN (SELECT p.id, x.ref, p.status::text AS st FROM public.sponsorship_payments p CROSS JOIN LATERAL (VALUES (p.invoice_no), (p.provider_payment_id)) x(ref)
             UNION ALL SELECT g.id, x.ref, g.status FROM public.guest_supports g CROSS JOIN LATERAL (VALUES (g.receipt_no), (g.provider_payment_id)) x(ref)) r ON r.id = v.source AND r.ref IS NOT NULL
        CROSS JOIN (VALUES ('sponsor'), ('sponsor2'), ('plain')) w(who) CROSS JOIN LATERAL pg_temp.as_user(w.who, format('lookup_payment(%L)', r.ref)) j
       -- دفعةٌ واحدة وقارئٌ واحد كلّ مرّة: صاحبها، ثم المدير، ثم كافلٌ آخر.
       WHERE w.who = (ARRAY[_s.name, 'plain', CASE _s.name WHEN 'sponsor' THEN 'sponsor2' ELSE 'sponsor' END])[1 + (current_setting('mc.i')::int / 3 + current_setting('mc.seed')::int) % 3] AND v.n = (SELECT z.n FROM pg_temp.mc_now z ORDER BY hashtextextended(z.n::text, current_setting('mc.i')::int + 14 * current_setting('mc.seed')::int) LIMIT 1) AND v.s = _s.s) q WHERE q.got <> q.want;
    IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C7 البحث برقم الدفعة يخالف صفّها', 'p' || _s.n || ' ' || _bad); END IF;
    -- وملخّصُ شهره: ما دفعه في ثلاثين يوماً ناقصاً ما رُدّ، كلّ عملةٍ وحدها.
    SELECT string_agg(COALESCE(q.cur, x->>'currency') || ' ' || COALESCE(x->>'amount', '-') || ' والصواب ' || COALESCE(q.amt, 0), ' ؛ ') INTO _bad
      FROM (SELECT v.cur, sum(v.net) AS amt FROM pg_temp.mc_now v JOIN public.sponsorships z ON z.id = v.s WHERE z.sponsor_id = _s.sponsor_id AND v.state = 'paid' AND v.paid_on >= public.cc_local_day(now() - interval '30 days')
             GROUP BY 1 HAVING sum(v.net) > 0) q
      FULL JOIN jsonb_array_elements(pg_temp.as_user(_s.name, 'my_monthly_digest()')->'gave') x ON x->>'currency' = q.cur WHERE q.amt IS DISTINCT FROM (x->>'amount')::numeric;
    IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C7 ملخّص شهره يخالف ما دفع', 'p' || _s.n || ' ' || _bad); END IF;
    INSERT INTO pg_temp.mc_told VALUES (_s.s, _s.what) ON CONFLICT (s) DO UPDATE SET what = EXCLUDED.what;
  END LOOP;
END $$;

CREATE FUNCTION pg_temp.check_all() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _bad TEXT; _x RECORD; _cov JSONB; _places BOOLEAN := current_setting('mc.places')::boolean;
BEGIN
  -- صورةٌ واحدة: كلّ دفعةٍ بحالها، وسطرها الحيّ، وما وُعد به صاحبها، وحكم التحويل عليها. وما سُجّل خروجه من البنك لا يبقى موعوداً
  -- منه إلا ما لم يسبقه إليه المزوّد.
  DELETE FROM pg_temp.mc_now;
  INSERT INTO pg_temp.mc_now
  SELECT m.n, m.kind, m.source, m.s, m.road, x.org_id, x.paid_on, x.paid, x.refunded, x.state, x.paid - x.refunded AS net,
         l.id AS line, COALESCE(l.sent_amount, 0) AS line_amount, b.status AS batch, d.status AS row_status, b.recorded_at IS NOT NULL AS gone,
         COALESCE(i.amount, 0) AS promised, LEAST(COALESCE(r.recorded, 0), x.paid - x.refunded) AS bank_recorded, COALESCE(r.confirmed, 0) AS bank_confirmed,
         c.verdict, c.hold, COALESCE(c.outside, false) AS outside, c.resent, a.approved, a.drafts, u.source_id IS NOT NULL AS alerted,
         -- الشاهد من الجداول: دُفعت عند جهةٍ لم يُفتح تحويلها ولم يُقل فيها شيء ولم تعد من بنك. فإن كان لجهة طفلها اليوم إعدادٌ،
         -- أيّاً كان شهرُ بدئه، فهي ما يُسأل عنه (`unsaid`)، وإلا فلا يُسأل عنها ولا يُوعد بردّها (`mute`).
         q.nobody AND k.source_id IS NOT NULL AND t.id IS NOT NULL AS unsaid, q.nobody AND t.id IS NULL AS mute, x.currency AS cur,
         -- ومن جداول الحجز نفسها: ما يمنع إرسالها الآن.
         CASE WHEN EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.lifted_at IS NULL AND (m.source IN (e.payment_id, e.guest_support_id) OR e.orphan_id = o.id OR e.org_id = o.org_id)) THEN 'محجوز'
              WHEN EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = o.id) THEN 'طفلٌ مجمّد' WHEN o.exited_at IS NOT NULL OR o.status = 'archived' THEN 'طفلٌ خرج'
              WHEN (SELECT g.status FROM public.care_organizations g WHERE g.id = o.org_id) IS DISTINCT FROM 'approved' THEN 'جهةٌ موقوفة'
              WHEN NOT EXISTS (SELECT 1 FROM public.payment_settlements z WHERE z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = m.source) THEN 'لم يصل حسابنا' END AS shut,
         -- ما اعتُمد من هذه الدفعة بعينها في سجلّ الدعم، وما بقي منها بعده، وهل وُعد صاحبها بردّها يوماً.
         z.spent, x.paid - x.refunded - z.spent AS rest,
         EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.reason = 'refund_due' AND m.source IN (e.payment_id, e.guest_support_id)) AS was_promised
    FROM pg_temp.mc_src m JOIN public.transfer_sources() x ON x.source_id = m.source JOIN public.orphans o ON o.id = x.orphan_id
    LEFT JOIN public.transfer_batch_lines l ON l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = m.source
    LEFT JOIN public.transfer_batches b ON b.id = l.batch_id LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
    LEFT JOIN public.money_issues i ON i.kind = 'refund_due' AND i.status = 'open' AND i.detail->>'source_id' = m.source::text
    LEFT JOIN (SELECT COALESCE(payment_id, guest_support_id) AS source, sum(amount) FILTER (WHERE status = 'recorded') AS recorded, sum(amount) FILTER (WHERE status = 'confirmed') AS confirmed
                 FROM public.bank_refunds GROUP BY 1) r ON r.source = m.source
    LEFT JOIN public.transfer_candidates(NULL, NULL, NULL, NULL) c ON c.source_id = m.source
    LEFT JOIN public.transfer_unbatched() u ON u.source_id = m.source
    LEFT JOIN public.transfer_carried k ON k.source_id = m.source
    LEFT JOIN public.transfer_settings t ON t.org_id = x.org_id AND t.country_code = x.country_code AND t.status = 'active'
    -- تخصيصُ كفالةٍ لا يسمّي شهراً في كلّ القواعد: يُحسب على الكفالة. وشهر الضيف باسمه.
    CROSS JOIN LATERAL (SELECT COALESCE(sum(f.amount) FILTER (WHERE f.status = 'approved'), 0) AS approved, COALESCE(sum(f.amount) FILTER (WHERE f.status = 'draft'), 0) AS drafts
                          FROM public.fund_allocations f WHERE f.voided_at IS NULL AND f.source_id = CASE m.kind WHEN 'payment' THEN m.s ELSE m.source END) a
    CROSS JOIN LATERAL (SELECT CASE m.kind WHEN 'payment' THEN COALESCE((SELECT sum(i.amount) FROM public.fund_allocation_parts i JOIN public.fund_allocations f ON f.id = i.allocation_id
           WHERE i.payment_id = m.source AND f.status = 'approved' AND f.voided_at IS NULL), 0) ELSE a.approved END AS spent) z
    CROSS JOIN LATERAL (SELECT (k.source_id IS NULL AND t.id IS NULL OR k.source_id IS NOT NULL AND k.outside IS NULL) AND NOT EXISTS (SELECT 1 FROM public.transfer_batch_lines n
           WHERE COALESCE(n.payment_id, n.guest_support_id) = m.source AND n.release_reason = 'returned') AS nobody) q;

  -- C1 المردود ما قاله المزوّد خبراً خبراً، وما أكّده مديران من البنك: لا يمحو ردٌّ ردّاً قبله، ولا يزيد المردود على المدفوع.
  SELECT string_agg('p' || q.n || ' ' || q.refunded || ' والصواب ' || q.told, ' ؛ ') INTO _bad FROM (
    SELECT v.n, v.refunded, LEAST(v.paid, v.bank_confirmed + COALESCE((SELECT sum(b.amount) FROM pg_temp.mc_told_back b WHERE b.source = v.source), 0)) AS told FROM pg_temp.mc_now v) q WHERE q.refunded <> q.told;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 المردود يخالف ما رُدّ', _bad); END IF;
  -- C9 وما خرج مرّتين بندٌ واحد لكلّ دفعة بمبلغه: ما زاد على المدفوع ممّا ردّه البنك والمزوّد، أو كلُّ ما خرج من البنك إن نوزعت بعده.
  -- وما أُغلق باليد لا يعود إلا بزيادةٍ على ما أُغلق عنده، أو بمنازعةٍ ما دامت لم تُحسم.
  DELETE FROM pg_temp.mc_twice;
  INSERT INTO pg_temp.mc_twice SELECT v.n, v.source, i.items, i.said,
           CASE WHEN v.state = 'disputed' OR EXISTS (SELECT 1 FROM pg_temp.mc_fought f WHERE f.source = v.source) THEN v.bank_confirmed
                ELSE LEAST(v.bank_confirmed, GREATEST(v.bank_confirmed + COALESCE((SELECT sum(b.amount) FROM pg_temp.mc_told_back b WHERE b.source = v.source), 0) - v.paid, 0)) END,
           COALESCE((SELECT c.amount FROM pg_temp.mc_closed c WHERE c.source = v.source), 0)
      FROM pg_temp.mc_now v CROSS JOIN LATERAL (SELECT count(*) AS items, COALESCE(sum(i.amount), 0) AS said FROM public.money_issues i WHERE i.kind = 'refund_twice' AND i.status = 'open' AND i.detail->>'source_id' = v.source::text) i;
  SELECT string_agg('p' || q.n || ' ' || q.items || ' بند ' || q.said || ' والصواب ' || q.want || ' وأُغلق عند ' || q.shut, ' ؛ ') INTO _bad FROM pg_temp.mc_twice q
   WHERE q.items > 1 OR q.items = 1 AND q.said <> q.want OR q.items = 0 AND q.want > q.shut
      OR q.items = 1 AND q.want <= q.shut AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_fought f WHERE f.source = q.source) AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_now v WHERE v.source = q.source AND v.state = 'disputed');
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C9 ما خرج مرّتين', _bad); END IF;
  UPDATE pg_temp.mc_closed c SET amount = LEAST(c.amount, q.want) FROM pg_temp.mc_twice q WHERE q.source = c.source;
  -- ومنازعةٌ لم تُحسم لها موضعٌ واحد يُسجَّل فيه كسبُها، كفالةً كانت أو شهرَ ضيف، أوّلَ مرّةٍ نوزعت أو بعد أن كسبنا قبلها، ومهما أُغلق
  -- باليد من غيره: لا يضيع ولا يُسجَّل من موضعين. وما خسرناه لا يعود إلى أكثر من واحد، وما لم يُنازَع لا زرَّ كسبٍ له.
  IF EXISTS (SELECT 1 FROM pg_temp.mc_fought) OR EXISTS (SELECT 1 FROM pg_temp.mc_now WHERE state = 'disputed') OR EXISTS (SELECT 1 FROM public.money_issues WHERE status = 'open' AND kind IN ('payment_disputed', 'refund_twice')) THEN
    SELECT string_agg('p' || q.n || ' ' || q.state || ' ' || q.places || ' موضع', ' ؛ ') INTO _bad FROM (
      SELECT v.n, v.state, v.state = 'disputed' OR EXISTS (SELECT 1 FROM pg_temp.mc_fought f WHERE f.source = v.source) AS fought, EXISTS (SELECT 1 FROM pg_temp.mc_lost l WHERE l.source = v.source) AS lost, count(w.source) AS places
        FROM pg_temp.mc_now v LEFT JOIN pg_temp.places_to_win() w ON w.source = v.source GROUP BY 1, 2, 3, 4) q WHERE CASE WHEN NOT q.fought THEN q.places > 0 WHEN q.lost THEN q.places > 1 ELSE q.places <> 1 END;
    IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C9 منازعةٌ ليس لكسبها موضعٌ واحد', _bad); END IF;
    -- وزرُّه يُقبل: يُضغط ثم يُمحى.
    FOR _x IN SELECT w.source FROM pg_temp.places_to_win() w LOOP
      BEGIN PERFORM pg_temp.win(_x.source); RAISE EXCEPTION 'undo' USING ERRCODE = 'MC008'; EXCEPTION WHEN SQLSTATE 'MC008' THEN NULL; END; END LOOP;
  END IF;
  -- C2 لكلّ دفعةٍ بعينها: المعتمد منها وما في التحويلات والموعود وما رُدّ باليد لا يتجاوز المدفوع. وما ردّه المزوّد بعد أن
  -- أُنفق تتحمّله الندوة، فلا يُنقص ما في دفعةٍ أخرى من الكفالة نفسها ولا يُطلب منها.
  SELECT string_agg('p' || v.n || ': معتمدٌ ' || v.spent || ' وتحويلٌ ' || v.line_amount || ' وموعودٌ ' || GREATEST(v.promised, v.bank_recorded) || ' ورُدّ باليد ' || v.bank_confirmed
      || ' من ' || v.paid, ' ؛ ') INTO _bad FROM pg_temp.mc_now v WHERE v.spent + v.line_amount + GREATEST(v.promised, v.bank_recorded) + v.bank_confirmed > v.paid;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 سنتٌ في مكانين', _bad); END IF;
  -- وتخصيصٌ على شهورٍ عدّة: لكلّ شهرٍ نصيبُه منه ولا يزيد على ما دُفع فيه، والأنصبةُ مجموعُها التخصيص.
  SELECT string_agg(q.what, ' ؛ ') INTO _bad FROM (
    SELECT 'p' || v.n || ' فيه ' || sum(i.amount) || ' من ' || v.paid AS what FROM pg_temp.mc_now v JOIN public.fund_allocation_parts i ON i.payment_id = v.source
      JOIN public.fund_allocations f ON f.id = i.allocation_id AND f.voided_at IS NULL GROUP BY v.n, v.paid HAVING sum(i.amount) > v.paid
    UNION ALL SELECT 'تخصيصٌ ' || f.amount || ' وأنصبتُه ' || COALESCE(sum(i.amount), 0) FROM public.fund_allocations f LEFT JOIN public.fund_allocation_parts i ON i.allocation_id = f.id
     WHERE f.source_kind = 'sponsorship' AND f.voided_at IS NULL AND EXISTS (SELECT 1 FROM pg_temp.mc_src m WHERE m.s = f.source_id) GROUP BY f.id, f.amount HAVING COALESCE(sum(i.amount), 0) <> f.amount) q;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 تخصيصٌ لا يطابق أنصبته', _bad); END IF;
  -- وما اعتُمد أو دخل تحويلاً في هذه الخطوة لم يكن مردوداً ولا متنازعاً عليه ولا موعوداً.
  SELECT string_agg('p' || q.n || ' سطرٌ ' || q.line_amount || ' وباقيها ' || q.net || ' ' || q.state, ' ؛ ') INTO _bad FROM pg_temp.mc_now q
   WHERE q.line IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_was w WHERE w.id = q.line) AND (q.state <> 'paid' OR q.line_amount > q.net OR q.promised + q.bank_recorded > 0);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 أُرسل ما ليس حرّاً', _bad); END IF;
  -- وما يمنعه حجزٌ أو تجميدٌ أو خروجٌ أو وقفُ جهةٍ لا يُقال عنه جاهز، ولا يدخل تحويلاً، ولا يُعتمد تحويلٌ وهو فيه.
  SELECT string_agg('p' || q.n || ' ' || q.shut || CASE WHEN q.verdict = 'ok' THEN ' ويُقال جاهز' WHEN q.gone THEN ' وخرج' ELSE ' ودخل تحويلاً' END, ' ؛ ') INTO _bad FROM pg_temp.mc_now q
    LEFT JOIN public.transfer_batch_lines l ON l.id = q.line
   WHERE q.shut IS NOT NULL AND (q.verdict = 'ok' OR (q.line IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_was w WHERE w.id = q.line))
      OR (q.batch IN ('authorised', 'recorded') AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_sealed w WHERE w.id = l.batch_id)));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 محجوبٌ يمضي', _bad); END IF;
  DELETE FROM pg_temp.mc_sealed; INSERT INTO pg_temp.mc_sealed SELECT id FROM public.transfer_batches WHERE status IN ('authorised', 'recorded');
  SELECT string_agg('p' || q.n || ' اعتُمد ' || q.spent || ' والحرّ ' || q.room, ' ؛ ') INTO _bad FROM (
    SELECT v.*, CASE WHEN v.state = 'paid' AND v.line IS NULL THEN v.net - GREATEST(v.promised, v.bank_recorded) ELSE 0 END AS room FROM pg_temp.mc_now v) q
   WHERE q.spent > q.room AND EXISTS (SELECT 1 FROM public.fund_allocations f WHERE f.status = 'approved' AND f.voided_at IS NULL
           AND CASE q.kind WHEN 'payment' THEN f.source_id = q.s AND EXISTS (SELECT 1 FROM public.fund_allocation_parts i WHERE i.allocation_id = f.id AND i.payment_id = q.source) ELSE f.source_id = q.source END
           AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_was w WHERE w.id = f.id));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 أُنفق ما ليس حرّاً', _bad); END IF;
  INSERT INTO pg_temp.mc_was SELECT v.line FROM pg_temp.mc_now v WHERE v.line IS NOT NULL ON CONFLICT DO NOTHING;
  INSERT INTO pg_temp.mc_was SELECT f.id FROM public.fund_allocations f WHERE f.status = 'approved' ON CONFLICT DO NOTHING;

  SELECT string_agg('p' || q.n, ' ؛ ') INTO _bad FROM pg_temp.mc_now q WHERE q.batch = 'cancelled';
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 سطرٌ محجوز في تحويلٍ أُلغي', _bad); END IF;
  -- وحيثما عُرفت الأنصبة (وصل كاملاً، أو قُبل، بأيّ عملة): ما سُلّم وما عاد وما بقي لمن لم يُسلَّم له لا يتجاوز ما وصل الجهة.
  SELECT string_agg(q.total || ' من ' || q.received_amount, ' ؛ ') INTO _bad FROM (
    SELECT b.received_amount, (SELECT sum(CASE WHEN d.handed_amount IS NOT NULL THEN d.handed_amount WHEN d.status = 'returned' THEN COALESCE(r.back, 0) ELSE public.transfer_row_due(d.id) END)
             FROM public.disbursements d LEFT JOIN LATERAL (SELECT sum(t.amount) AS back FROM public.transfer_returns t
               WHERE t.disbursement_id = d.id AND t.kind = 'return' AND NOT t.before_receipt AND t.state = 'confirmed') r ON true WHERE d.batch_id = b.id)
             + COALESCE((SELECT sum(t.amount) FROM public.transfer_returns t WHERE t.batch_id = b.id AND t.disbursement_id IS NULL AND NOT t.before_receipt AND t.state = 'confirmed'), 0) AS total
      FROM public.transfer_batches b WHERE b.status = 'recorded' AND public.transfer_received_state(b.id) IN ('ok', 'accepted')) q WHERE q.total > q.received_amount;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 يُسلَّم أكثرُ ممّا وصل', _bad); END IF;
  -- وما كُتب أنه سُلّم أو عاد لا يتجاوز ما وصل، قُبل أو لم يُقبل بعد.
  SELECT string_agg(b.batch_no || ' ' || q.gone || ' من ' || b.received_amount, ' ؛ ') INTO _bad FROM public.transfer_batches b CROSS JOIN LATERAL (
    SELECT COALESCE((SELECT sum(d.handed_amount) FROM public.disbursements d WHERE d.batch_id = b.id), 0)
         + COALESCE((SELECT sum(t.amount) FROM public.transfer_returns t WHERE t.batch_id = b.id AND t.state = 'confirmed' AND NOT t.before_receipt), 0) AS gone) q WHERE q.gone > b.received_amount;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C2 كُتب أكثرُ ممّا وصل', _bad); END IF;
  -- C4 وما يحقّ للأسرة يُعدّ في اليد: لا سنتَ في روبيةٍ ولا في فرنك. وما ترك التقريبُ من التحويل كلّه أقلّ من وحدةٍ لكلّ صفّ.
  -- إلا صفّاً عاد مالُه من الجهة: لا يُسلَّم منه شيء، ويُعدّ بما ردّه البنك بسنتاته، لا بغيره.
  SELECT string_agg(q.cur || ' ' || q.due, ' ؛ ') INTO _bad FROM (SELECT COALESCE(b.received_currency, b.currency) AS cur, public.transfer_row_due(d.id) AS due,
             CASE WHEN d.status = 'returned' AND d.handed_amount IS NULL THEN (SELECT sum(t.amount) FROM public.transfer_returns t
               WHERE t.disbursement_id = d.id AND t.kind = 'return' AND NOT t.before_receipt AND t.state = 'confirmed') END AS back
      FROM public.transfer_batches b JOIN public.disbursements d ON d.batch_id = b.id WHERE b.received_on IS NOT NULL) q
    WHERE q.due % pg_temp.coin(q.cur) <> 0 AND q.due IS DISTINCT FROM q.back;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C4 نصيبٌ لا يُسلَّم بنقد عملته', _bad); END IF;

  -- C3 وشهرُ من انتقل ولم يُقل فيه شيء يُسأل عنه بما بقي منه بعد سجلّ الدعم والردّ، لا بما دُفع.
  SELECT string_agg('p' || v.n || ' ' || COALESCE(q.amount::text, '-') || ' والصواب ' || v.rest, ' ؛ ') INTO _bad FROM pg_temp.mc_now v
    LEFT JOIN public.transfer_moved_open('LK') q ON q.source_id = v.source AND q.decision IS NULL
   WHERE v.unsaid AND v.state = 'paid' AND v.rest > 0 AND v.line IS NULL AND v.promised + v.bank_recorded = 0 AND q.amount IS DISTINCT FROM v.rest;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 شهرُ من انتقل لا يُسأل عنه بما بقي منه', _bad); END IF;

  -- C3 ما لم يُرسل ولم يُنفق يظهر في قائمة: جاهزٌ أو محجوبٌ بسببه في التغطية، أو متاحٌ في سجلّ الدعم، أو له بندٌ مفتوح.
  SELECT string_agg('p' || min || ' ' || lost, ' ؛ ') INTO _bad FROM (
    SELECT min(v.n), sum(v.rest) AS lost FROM pg_temp.mc_now v
     WHERE v.state = 'paid' AND v.line IS NULL AND v.promised + v.bank_recorded = 0 AND (v.verdict IS NULL OR v.outside)
       AND v.rest > 0 AND COALESCE((public.fund_source_scope(CASE v.kind WHEN 'payment' THEN 'sponsorship' ELSE v.kind END, CASE v.kind WHEN 'payment' THEN v.s ELSE v.source END)->>'available')::numeric, 0)
           <= v.approved
     GROUP BY v.kind, v.s) q;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 مالٌ لا يراه أحد', _bad); END IF;
  -- ومن انتقل من جهةٍ بلا إعداد لا يصير شهرُه القديم جاهزاً للإرسال بانتقاله، أيّاً كان شهرُ بدء الجديدة: قد يكون سُلّم باليد. يقول ذلك مدير.
  SELECT string_agg('p' || v.n || ' ' || v.net, ' ؛ ') INTO _bad FROM pg_temp.mc_now v JOIN pg_temp.mc_gap g USING (source) JOIN public.transfer_sources() x ON x.source_id = v.source
    JOIN public.transfer_settings t ON t.org_id = x.org_id AND t.country_code = x.country_code AND t.status = 'active'
   WHERE (v.verdict = 'ok' OR v.line IS NOT NULL) AND NOT v.resent AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_seen q WHERE q.source = v.source)
     AND NOT EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.action = 'moved_send' AND a.detail->'sources' ? v.source::text);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 يُرسل ما قد يكون سُلّم باليد', _bad); END IF;
  -- وما صلُح يوماً للإرسال، أو عاد من جهة، لا يصير «سُوّي خارج النظام».
  INSERT INTO pg_temp.mc_seen SELECT v.source FROM pg_temp.mc_now v WHERE v.verdict = 'ok' OR v.resent ON CONFLICT DO NOTHING;
  SELECT string_agg('p' || v.n || ' ' || v.net, ' ؛ ') INTO _bad FROM pg_temp.mc_now v JOIN pg_temp.mc_seen g USING (source)
   WHERE v.outside AND v.state = 'paid' AND v.rest > 0;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 صار خارج النظام بعد أن كان يُرسل', _bad); END IF;
  -- ومضت مهلتُه ولم يخرج: في التنبيه، إلا ما سُوّي خارج النظام أو أكل الرسمُ باقيه.
  SELECT string_agg('p' || v.n || ' ' || v.rest, ' ؛ ') INTO _bad FROM pg_temp.mc_now v
   WHERE v.state = 'paid' AND v.rest > 0 AND NOT v.gone AND NOT v.outside AND NOT v.alerted AND v.verdict IS DISTINCT FROM 'nothing_left' AND v.paid_on < public.transfer_today() - 35;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 فات التنبيه', _bad); END IF;
  -- C5 خرج الطفل أو انتهت الكفالة بغير طلب صاحبها وفيها ما لم يُرسل: القرار مفتوحٌ في لحظته بهذه الدفعة بعينها، أو قال مديرٌ
  -- «ننتظر» عنها بعينها قبل أقلّ من شهر. وما صار كذلك من غير بابه (بُدّل إعداد، أو رُفع حجز) يراه الدور القادم خلال ساعة.
  DELETE FROM pg_temp.mc_ended;
  INSERT INTO pg_temp.mc_ended SELECT v.s, 'p' || v.n || ' ' || v.rest FROM pg_temp.mc_now v JOIN public.sponsorships s ON s.id = v.s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE v.state = 'paid' AND v.rest > 0 AND NOT v.gone AND NOT v.outside AND NOT v.mute AND v.promised + v.bank_recorded = 0
       AND (o.exited_at IS NOT NULL OR (s.status IN ('completed', 'cancelled') AND s.end_reason IS DISTINCT FROM 'sponsor_cancelled'))
       AND NOT EXISTS (SELECT 1 FROM public.money_issues i WHERE i.sponsorship_id = v.s AND i.kind = 'charge_held_month'
         AND (i.status = 'open' OR (i.detail->>'decision' IN ('wait', 'send') AND i.resolved_at > now() - interval '30 days'))
         AND i.detail->'sources' ?| ARRAY[v.source::text, 'undecided:' || v.source]);
  SELECT string_agg(e.what, ' ؛ ') INTO _bad FROM pg_temp.mc_ended e WHERE current_setting('mc.op') = 'month'
      OR (current_setting('mc.op') IN ('exit', 'refund_full', 'dispute', 'dispute_won', 'late', 'renew', 'lift', 'void', 'say', 'back_decide', 'shortfall') AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_late l WHERE l.s = e.s));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 غادر الطفل أو انتهت الكفالة ولا قرار مفتوح', _bad); END IF;
  DELETE FROM pg_temp.mc_late; INSERT INTO pg_temp.mc_late SELECT e.s FROM pg_temp.mc_ended e;
  -- وما دُفع عند جهةٍ لم يُفتح تحويلها يوماً لا يعرف أحدٌ أسُلّم باليد أم لا: لا يُوعد أحدٌ بردّه، ولا يُسأل عنه بعد دور الساعة.
  SELECT string_agg('p' || v.n || ' ' || v.rest || CASE WHEN v.promised + v.bank_recorded > 0 THEN ' موعود' ELSE ' يُسأل عنه' END, ' ؛ ') INTO _bad FROM pg_temp.mc_now v
   WHERE v.mute AND v.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) AND (v.promised + v.bank_recorded > 0 OR (current_setting('mc.op') = 'month' AND EXISTS (SELECT 1 FROM public.money_issues i WHERE i.sponsorship_id = v.s AND i.kind = 'charge_held_month'
           AND i.status = 'open' AND i.detail->'sources' ?| ARRAY[v.source::text, 'undecided:' || v.source])));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 يُقرَّر في مالٍ لا يعرف أحدٌ أسُوّي', _bad); END IF;
  SELECT string_agg(q.entity_id || ' ' || q.n, ' ؛ ') INTO _bad FROM (SELECT x.entity_id, count(*) AS n FROM public.notifications x JOIN pg_temp.mc_src m ON m.s = x.entity_id
     WHERE x.entity = 'sponsorship_hold_refund' GROUP BY x.entity_id, m.n HAVING count(*) > 1 + (SELECT count(*) FROM public.notifications y WHERE y.entity IN ('sponsorship_refund_changed', 'sponsorship_refund_waits') AND y.entity_id = x.entity_id)) q;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 قيل لصاحبها مرّتين إن ماله يُردّ', _bad); END IF;
  -- ومن قيل له يُردّ لا يزول وعدُه إلا بردّه أو وقد قيل له إن القرار تغيّر. وما ظهر بعد أن رُدّ الموعودُ كلُّه يُسأل عنه من جديد.
  SELECT string_agg('p' || v.n || ' ' || v.rest || ' ' || COALESCE(v.verdict, '-'), ' ؛ ') INTO _bad FROM pg_temp.mc_now v JOIN pg_temp.mc_due w USING (source)
   WHERE w.promised > 0 AND v.refunded - w.refunded < w.promised AND v.state = 'paid' AND v.rest > 0 AND v.promised + v.bank_recorded = 0
     AND NOT EXISTS (SELECT 1 FROM public.notifications x WHERE x.entity IN ('sponsorship_refund_changed', 'sponsorship_refund_waits') AND x.entity_id = v.s);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 زال وعدٌ ولم يُقل لصاحبه', _bad); END IF;
  DELETE FROM pg_temp.mc_due; INSERT INTO pg_temp.mc_due SELECT v.source, GREATEST(v.promised, v.bank_recorded), v.refunded FROM pg_temp.mc_now v;
  -- وخصمٌ أخذناه بالخطأ موعودٌ كلُّه حتى يُردّ: لا يُنهيه قرار، ولا يدخل تحويلاً ولا سجلّ الدعم.
  SELECT string_agg('p' || v.n || ' ' || v.rest || ' وموعودٌ ' || v.promised, ' ؛ ') INTO _bad FROM pg_temp.mc_now v JOIN pg_temp.mc_wrong w USING (source)
   WHERE v.state = 'paid' AND (v.promised <> v.rest OR v.line IS NOT NULL OR v.spent > 0);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 خصمٌ بالخطأ له غيرُ الردّ', _bad); END IF;
  -- وكلُّ وعدٍ غيره له قرارٌ قائم قاله مدير.
  SELECT string_agg('p' || v.n || ' ' || v.promised, ' ؛ ') INTO _bad FROM pg_temp.mc_now v
   WHERE v.promised > 0 AND v.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w)
     AND NOT EXISTS (SELECT 1 FROM public.money_issues i WHERE i.sponsorship_id = v.s AND i.kind = 'charge_held_month' AND i.resolved_by IS NOT NULL AND i.detail->>'decision' = 'refund' AND NOT i.detail ? 'changed');
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 وعدٌ لم يقله أحد', _bad); END IF;
  -- والقرار المفتوح يقول سببه كما هو بعد دور الساعة، ومبلغُه مجموعُ ما يُردّ فيه من لحظته، بعد كلّ خطوة: ردٍّ ومنازعةٍ وإرسال. وما أُعيد سؤاله يُعدّ فيه كلُّ ما وُعد به ولم يُردّ
  -- بعد، ولو سُجّل ردُّه من البنك: يقف الجواب حتى يُؤكَّد أو يُرفض، ولا يُغلق السؤال قبله.
  SELECT string_agg(q.cause || ' ' || q.amount || ' والصواب ' || q.why || ' ' || q.want, ' ؛ ') INTO _bad FROM (
    SELECT i.detail->>'cause' AS cause, COALESCE(i.amount, 0) AS amount, CASE WHEN o.exited_at IS NOT NULL THEN 'left' WHEN s.status IN ('completed', 'cancelled') AND s.end_reason <> 'sponsor_cancelled' THEN 'ended' ELSE 'held' END AS why,
           (SELECT COALESCE(sum(v.rest), 0) FROM pg_temp.mc_now v WHERE v.s = i.sponsorship_id AND v.state = 'paid' AND v.rest > 0 AND NOT v.gone AND NOT v.outside AND NOT v.unsaid AND NOT v.mute AND v.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) AND (v.promised + v.bank_recorded = 0 OR i.detail ? 'again')) AS want
      FROM public.money_issues i JOIN public.sponsorships s ON s.id = i.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id WHERE i.kind = 'charge_held_month' AND i.status = 'open') q
   WHERE q.amount <> q.want OR (current_setting('mc.op') = 'month' AND q.cause <> q.why);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 القرار المفتوح يقول غير حاله', _bad); END IF;
  -- وقيل لصاحبها «ما لم يُرسل سنرده إليك»: كلّ شهرٍ منها لم يُرسل موعودٌ من لحظته، ولا يُرسل ما ظهر بعد القرار. إلا ما سُوّي،
  -- وما لم يُقل فيه شيء، وما رفع مديرٌ حجزَ ردّه بيده.
  SELECT string_agg('p' || v.n || ' ' || v.rest || ' ' || COALESCE(v.verdict, '-'), ' ؛ ') INTO _bad FROM pg_temp.mc_now v
   WHERE v.state = 'paid' AND v.rest > 0 AND v.line IS NULL AND NOT v.outside AND NOT v.unsaid AND NOT v.mute AND NOT v.resent AND NOT v.was_promised AND v.promised + v.bank_recorded = 0
     AND EXISTS (SELECT 1 FROM public.money_issues i WHERE i.sponsorship_id = v.s AND i.kind = 'charge_held_month' AND i.detail->>'decision' = 'refund' AND NOT i.detail ? 'changed')
     AND current_setting('mc.op') IN ('month', 'late', 'say', 'void', 'decide');
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C5 قُرّر الردّ وبقي شهرٌ بلا وعد', _bad); END IF;
  -- C8 ضيفٌ لم يطالب: ماله في قائمةٍ (من لم يطالب، أو طابور المراجعة)، وليس من مال كفالةٍ بعد. ومن طالب وقد تعذّر طفله صار
  -- شهره دعماً لبلده: متاحٌ كلّه في سجلّ الدعم. وما لا دفعةَ له له بندٌ بمبلغه.
  IF EXISTS (SELECT 1 FROM pg_temp.mc_wait) THEN
    SELECT string_agg('ضيف ' || q.n || ' ' || q.status || ' في ' || q.lists || ' قائمة', ' ؛ ') INTO _bad FROM (
      SELECT w.n, g.status, CASE WHEN g.claimed_by IS NOT NULL THEN (SELECT count(*) FROM public.fund_source_scope('guest_support', g.id) j
                WHERE (j->>'live')::boolean AND (j->>'available')::numeric = g.paid_amount - g.refunded_amount) ELSE (SELECT count(*) FROM (SELECT x->>'id' AS id FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_guest_unclaimed()')) x
                UNION SELECT x->>'id' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_guest_review_queue()')) x) z WHERE z.id = g.id::text) END AS lists
        FROM pg_temp.mc_wait w JOIN public.guest_supports g ON g.id = w.source WHERE g.paid_at IS NOT NULL) q
     WHERE q.lists = 0 OR EXISTS (SELECT 1 FROM public.transfer_sources() x JOIN pg_temp.mc_wait w ON w.source = x.source_id WHERE w.n = q.n);
    IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C8 مالُ ضيفٍ لا يراه أحد أو عُدّ مرّتين', _bad); END IF;
  END IF;
  SELECT string_agg(q.ref || ' ' || q.amount || ' ' || q.cur, ' ؛ ') INTO _bad FROM pg_temp.mc_stray q
   WHERE (SELECT count(*) FROM public.money_issues i WHERE i.provider_payment_id = q.ref AND i.status = 'open' AND i.amount = q.amount AND i.currency = q.cur) <> 1;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C8 خبرٌ لا دفعةَ له ولا بندَ به', _bad); END IF;
  SELECT string_agg(i.kind || ' ' || i.amount, ' ؛ ') INTO _bad FROM public.money_issues i JOIN pg_temp.mc_gone q ON q.ref = i.provider_payment_id WHERE i.status = 'open';
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C8 رُدّ كلُّه وبقي بندُه', _bad); END IF;

  SELECT string_agg('ضيف ' || w.n || ' ' || g.status || ' ' || COALESCE(g.reserved_until::date::text, '-'), ' ؛ ') INTO _bad FROM pg_temp.mc_wait w JOIN public.guest_supports g ON g.id = w.source
   WHERE (g.reserved_until IS NOT NULL AND EXISTS (SELECT 1 FROM pg_temp.mc_quit q WHERE q.guest = g.id))
      OR (g.review_reason = 'charge_before_claim' AND g.status = 'needs_review') <> EXISTS (SELECT 1 FROM pg_temp.mc_stray q WHERE q.guest = g.id);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C8 ألغى وعاد حجزُه، أو رُدّ خصمه الثاني ولم يعد شهرُه الأوّل', _bad); END IF;

  IF NOT _places THEN RETURN; END IF;
  -- C1 الأماكن نفسها: مجموعها المدفوع، ولا سالب، وكلٌّ يطابق جدوله.
  DELETE FROM pg_temp.mc_places;
  INSERT INTO pg_temp.mc_places SELECT m.n, p.* FROM pg_temp.mc_src m JOIN public.payment_places() p ON p.source_id = m.source;
  SELECT string_agg('p' || q.n || ' ' || (to_jsonb(q) - 'source_id' - 'sponsorship_id' - 'orphan_id' - 'org_id')::text, ' ؛ ') INTO _bad FROM pg_temp.mc_places q
   WHERE q.refunded + q.promised + q.disputed + q.in_fund + q.fee + q.in_batch + q.sent + q.received + q.handed + q.waiting + q.returned_short + q.lost + q.rest_back + q.free - q.correction <> q.paid
      OR LEAST(q.refunded, q.promised, q.disputed, q.in_fund, q.fee, q.in_batch, q.sent, q.received, q.handed, q.waiting, q.returned_short, q.lost, q.rest_back, q.free, q.correction, q.draft) < 0
      OR (q.correction > 0 AND q.refunded + q.disputed = 0) OR (q.free > 0) <> (q.place IS NOT NULL) OR (q.place = 'blocked' AND q.reason IS NULL);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 الأماكن لا تساوي المدفوع', _bad); END IF;
  SELECT string_agg('p' || q.n || ' ' || q.what, ' ؛ ') INTO _bad FROM (
    SELECT p.n, CASE WHEN p.refunded <> v.refunded THEN 'مردود' WHEN p.promised <> CASE WHEN v.state = 'paid' THEN GREATEST(v.promised, v.bank_recorded) ELSE p.promised END
                  -- وقرارُ ردٍّ قائم يشمل ما دخل حسابَ التحويل بعده بتبديل إعداد: هو موعودٌ كلّه من ساعته، ويُكتب بندُه في الدور القادم.
                  AND NOT (current_setting('mc.op') <> 'month' AND v.promised + v.bank_recorded = 0 AND p.promised = v.rest AND EXISTS (SELECT 1 FROM public.money_issues i
                    WHERE i.sponsorship_id = v.s AND i.kind = 'charge_held_month' AND i.detail->>'decision' = 'refund' AND NOT i.detail ? 'changed')) THEN 'موعود ' || p.promised || '/' || v.promised || '/' || v.bank_recorded
             WHEN v.gone AND p.sent + p.received + p.handed + p.waiting + p.returned_short + p.lost + p.rest_back <> v.line_amount THEN 'خارجٌ في تحويل'
             WHEN NOT v.gone AND p.sent + p.received + p.handed + p.waiting + p.returned_short + p.lost + p.rest_back <> 0 THEN 'لم يخرج'
             WHEN p.handed > 0 AND v.row_status <> 'delivered' THEN 'سُلّم بلا تأكيد' END AS what
      FROM pg_temp.mc_places p JOIN pg_temp.mc_now v USING (n)) q WHERE q.what IS NOT NULL;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 مكانٌ لا يطابق جدوله', _bad); END IF;
  -- الحرُّ ما لم يُردّ ولم يُنازَع ولم يُوعد ولم يدخل تحويلاً. والتصحيحُ ما رُدّ أو نُوزع بعد أن اعتُمد تحويلُه أو تخصيصُه، لا سنتَ أكثر.
  DELETE FROM pg_temp.mc_left o WHERE NOT EXISTS (SELECT 1 FROM pg_temp.mc_now v WHERE v.line = o.line AND v.batch IN ('authorised', 'recorded'));
  INSERT INTO pg_temp.mc_left SELECT v.line, v.refunded FROM pg_temp.mc_now v WHERE v.batch IN ('authorised', 'recorded') ON CONFLICT DO NOTHING;
  SELECT string_agg('p' || q.n || ' ' || q.state || ' حرّ ' || q.free || ' وتصحيح ' || q.correction || ' والصواب ' || q.want, ' ؛ ') INTO _bad FROM (
    SELECT v.*, p.free, p.correction, CASE WHEN o.line IS NOT NULL THEN CASE WHEN v.state = 'disputed' THEN v.paid ELSE v.refunded END - o.refunded
             ELSE GREATEST(CASE WHEN v.state = 'disputed' THEN v.paid ELSE v.refunded END + p.in_fund - v.paid, 0) END AS want
      FROM pg_temp.mc_places p JOIN pg_temp.mc_now v USING (n) LEFT JOIN pg_temp.mc_left o ON o.line = v.line) q
   WHERE q.correction <> q.want OR (q.free > 0 AND (q.state <> 'paid' OR q.line IS NOT NULL OR q.promised + q.bank_recorded > 0));
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 حرٌّ وليس كذلك، أو تصحيحٌ بلا ردّ', _bad); END IF;
  SELECT string_agg('p' || q.min || ' ' || q.placed || '/' || q.approved, ' ؛ ') INTO _bad FROM (SELECT min(p.n), sum(p.in_fund) AS placed, max(v.approved) AS approved, sum(p.draft) AS drafts, max(v.drafts) AS real
      FROM pg_temp.mc_places p JOIN pg_temp.mc_now v USING (n) GROUP BY v.kind, v.s) q WHERE q.placed <> q.approved OR q.drafts <> q.real;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 سجلّ الدعم لا يطابق', _bad); END IF;
  -- C6 حساب «ما لم يُصرف» الذي تعرضه النظرة العامّة هو الأماكن نفسها جزءاً جزءاً، والشاهد جداولُ الدفع والتحويل والسجلّ.
  SELECT string_agg(q.k || ' ' || q.cur || ' ' || COALESCE(q.got::text, 'لا شيء') || ' والصواب ' || q.want, ' ؛ ') INTO _bad FROM (
    WITH p AS (SELECT currency AS cur, sum(paid) AS paid, sum(refunded) AS refunded, sum(disputed) AS disputed, sum(in_fund + draft) AS allocated, sum(draft) AS draft, sum(settled_fee) AS fees,
                 sum(free + promised + in_batch - draft - correction - settled_fee + fee) AS left_here FROM pg_temp.mc_places GROUP BY 1),
    d AS (SELECT x.currency AS cur, sum(x.amount) AS sent, COALESCE(sum(x.amount) FILTER (WHERE x.status = 'returned' AND l.released_at IS NOT NULL), 0) AS gone_back
            FROM public.disbursements x JOIN public.transfer_batch_lines l ON l.disbursement_id = x.id GROUP BY 1),
    r AS (SELECT a.currency AS cur, sum(n.amount) AS back, bool_or(n.currency <> a.currency) AS other
            FROM public.transfer_returns n JOIN public.transfer_batches a ON a.id = n.batch_id WHERE n.kind = 'return' AND n.state = 'confirmed' GROUP BY 1)
    SELECT COALESCE(p.cur, b.currency) AS cur, v.* FROM p FULL JOIN public.sponsorship_balance() b ON b.currency = p.cur LEFT JOIN d ON d.cur = p.cur LEFT JOIN r ON r.cur = p.cur
     CROSS JOIN LATERAL (VALUES ('المدفوع', b.received, COALESCE(p.paid, 0)), ('المردود', b.refunded, COALESCE(p.refunded, 0)), ('المتنازع عليه', b.disputed, COALESCE(p.disputed, 0)),
      ('المخصَّص', b.allocated, COALESCE(p.allocated, 0)), ('المسوّدات', b.allocated_draft, COALESCE(p.draft, 0)), ('الرسوم', b.fees, COALESCE(p.fees, 0)), ('المرسَل', b.sent, COALESCE(d.sent, 0)),
      -- ما عاد بعملة الجهة يُحسب بنسبته، وشاهده SB-02.
      ('العائد', b.came_back, CASE WHEN r.other THEN b.came_back ELSE COALESCE(r.back, 0) END),
      ('ما لم يُصرف', b.undisbursed, COALESCE(p.left_here, 0) + b.came_back - COALESCE(d.gone_back, 0))) v(k, got, want)) q WHERE q.got IS DISTINCT FROM q.want;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C6 حساب ما لم يُصرف يخالف الأماكن', _bad); END IF;
  -- وما على الندوة لأطفالٍ دُفع لهم، وأسبابُ أنّ ما عندنا لا يكفيه: يُغلقان على ما لم يُصرف، سنتاً بسنت.
  SELECT string_agg(o.currency || ' ' || (o.children + o.promised + o.outside + o.rest_back - o.fees - o.refunds - o.lost) || ' وضائع ' || o.lost || ' والصواب ' || b.undisbursed, ' ؛ ') INTO _bad
    FROM public.sponsorship_owed() o FULL JOIN public.sponsorship_balance() b USING (currency) WHERE b.undisbursed IS DISTINCT FROM o.children + o.promised + o.outside + o.rest_back - o.fees - o.refunds - o.lost OR o.lost < 0;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C6 ما على الندوة لا يُغلق', _bad); END IF;
  -- وما تعرضه لوحة الإدارة نفسُها: المحصَّل ما دُفع ولم يُردّ ولم يُنازَع، والمصروف ما خرج ولم يعد.
  SELECT string_agg(COALESCE(q.cur, x->>'currency') || ' ' || (x->>'collected') || '/' || (x->>'disbursed') || ' والصواب ' || q.kept || '/' || q.out, ' ؛ ') INTO _bad
    FROM (SELECT p.currency AS cur, sum(p.paid - p.refunded - p.disputed) AS kept, COALESCE(max(b.sent - b.came_back), 0) AS out
            FROM pg_temp.mc_places p LEFT JOIN public.sponsorship_balance() b ON b.currency = p.currency GROUP BY 1) q
    FULL JOIN jsonb_array_elements(pg_temp.as_user('plain', 'admin_overview()')->'money_by_currency') x ON x->>'currency' = q.cur
   WHERE (q.kept, q.out) IS DISTINCT FROM ((x->>'collected')::numeric, (x->>'disbursed')::numeric);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C6 لوحة الإدارة تخالف الجداول', _bad); END IF;
  -- وما بعده كلّ ثلاث خطواتٍ وفي النهاية: هو أثقل ما هنا.
  IF current_setting('mc.i')::int % 3 > 0 THEN RETURN; END IF;
  PERFORM pg_temp.check_donors();
  -- السؤال المختصر الذي يقرؤه الدور والشاشة يجيب بما يجيب به الكامل.
  SELECT string_agg('p' || m.n, ' ') INTO _bad FROM pg_temp.mc_src m
    LEFT JOIN pg_temp.mc_places p ON p.n = m.n AND p.sent + p.received + p.handed + p.waiting + p.lost + p.rest_back = 0
    LEFT JOIN public.payment_places(NULL, NULL, NULL, true) u ON u.source_id = m.source
   WHERE to_jsonb(p) - 'n' IS DISTINCT FROM to_jsonb(u);
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C1 السؤال المختصر يخالف الكامل', _bad); END IF;
  -- وشاشة التحويل تعدّ ما في سجلّ الدعم بعدده ومجموعه.
  _cov := pg_temp.as_user('plain', 'transfer_batches_list(''LK'')');
  SELECT string_agg(q.k || ' ' || q.want || '/' || q.got, ' ؛ ') INTO _bad FROM (
    SELECT 'before' AS k, (SELECT COALESCE(sum(free), 0) FROM pg_temp.mc_places WHERE reason = 'before_start') AS want,
           (SELECT COALESCE(sum((x->'before'->>'sum')::numeric), 0) FROM jsonb_array_elements(_cov->'coverage') x) AS got
    UNION ALL SELECT 'part', (SELECT COALESCE(sum(free), 0) FROM pg_temp.mc_places WHERE fund_state = 'part_in_fund' AND reason NOT IN ('before_start', 'no_setting')),
           (SELECT COALESCE(sum((x->'part'->>'sum')::numeric), 0) FROM jsonb_array_elements(_cov->'coverage') x)
    UNION ALL SELECT 'count', (SELECT count(*) FROM pg_temp.mc_now WHERE verdict = 'ok' OR verdict <> 'no_setting' AND NOT outside),
           (SELECT COALESCE(sum((x->>'ready')::int + (x->>'out')::int), 0) FROM jsonb_array_elements(_cov->'coverage') x)
             - (SELECT count(*) FROM public.transfer_batch_lines l JOIN public.disbursements d ON d.id = l.disbursement_id WHERE l.released_at IS NULL AND d.status = 'returned')) q WHERE q.want <> q.got;
  IF _bad IS NOT NULL THEN PERFORM pg_temp.broken('C3 التغطية لا تعدّ كلّ شيء', _bad); END IF;
END $$;

-- C4 لكلّ محجوبٍ من ينقله: يُجرَّب المخرج نفسه ثم يُتراجع عنه. ما جُرّب بحاله في هذا التتابع لا يُعاد.
CREATE FUNCTION pg_temp.exit_of(_v RECORD, _bank BOOLEAN) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _i RECORD; _e UUID; _kind TEXT := CASE _v.kind WHEN 'payment' THEN 'sponsorship' ELSE _v.kind END; _src UUID := CASE _v.kind WHEN 'payment' THEN _v.s ELSE _v.source END;
BEGIN
  IF _v.promised + _v.bank_recorded > 0 AND _v.verdict NOT IN ('held') THEN
    SELECT * INTO _i FROM public.money_issues i WHERE i.kind = 'refund_due' AND i.status = 'open' AND i.detail->>'source_id' = _v.source::text;
    IF _i.id IS NULL THEN RETURN 'لا بند ردٍّ مفتوحاً'; END IF;
    -- البطاقة تُردّ من لوحة المزوّد، أو من البنك إن لم يردّها. والبنك باليد: يسجّله واحدٌ ويؤكّده آخر.
    IF NOT _bank THEN
      IF _v.kind = 'payment' THEN PERFORM public.mark_provider_payment(_v.s, 'fake', (SELECT ref FROM pg_temp.mc_src WHERE n = _v.n), NULL, 'refunded', _i.amount, 'ex' || _v.n, 'rx' || _v.n, _v.cur);
      ELSE PERFORM public.mark_guest_payment(_v.source, 'refunded', _i.amount, (SELECT ref FROM pg_temp.mc_src WHERE n = _v.n), 'ex' || _v.n, 'rx' || _v.n, _v.cur); END IF;
    ELSE
      -- وما سُجّل بعضُه يُؤكَّد، ثم يُسجَّل باقيه ويُؤكَّد.
      FOR _n IN 1 .. 2 LOOP
        IF _n = 2 OR _v.bank_recorded = 0 THEN PERFORM pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i.id, public.transfer_today(), 'EX-' || _n || '-' || _v.n, 'رُدّ من حساب الندوة', pg_temp.tf_due(_i.id))); END IF;
        _j := pg_temp.as_user('finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i.id, 'راجعت الكشف', pg_temp.tf_out(_i.id)));
        IF NOT (_j->>'ok')::boolean THEN RETURN pg_temp.code(_j); END IF;
        EXIT WHEN (SELECT status FROM public.money_issues WHERE id = _i.id) <> 'open';
      END LOOP;
    END IF;
    RETURN CASE WHEN (SELECT status FROM public.money_issues WHERE id = _i.id) <> 'open' AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions e
             WHERE COALESCE(e.payment_id, e.guest_support_id) = _v.source AND e.reason = 'refund_due' AND e.lifted_at IS NULL) THEN 'ok' ELSE 'رُدّ وبقي بندُه أو حجزُه' END;
  END IF;
  CASE _v.verdict
  WHEN 'ok' THEN
    _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', _v.org_id, _v.cur, pg_temp.month(0)));
    RETURN CASE WHEN pg_temp.code(_j) = 'batch_open' OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l WHERE l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = _v.source)
                THEN 'ok' ELSE pg_temp.code(_j) END;
  WHEN 'no_setting', 'before_start', 'part_in_fund' THEN
    -- كلّ ما بقي من هذا المصدر يُخصَّص، أو عليه مسوّدةٌ تُعتمد أو تُلغى.
    _j := public.fund_source_scope(_kind, _src);
    IF (_j->>'available')::numeric > _v.approved + _v.drafts THEN
      RETURN pg_temp.code(pg_temp.as_user('finance', pg_temp.fund(_kind, _src, (_j->>'available')::numeric - _v.approved - _v.drafts))); END IF;
    IF _v.drafts > 0 THEN
      RETURN pg_temp.code(pg_temp.as_user('plain', format('admin_fund_allocation_void(%L, %L)', (SELECT id FROM public.fund_allocations WHERE source_id = _src AND status = 'draft' AND voided_at IS NULL LIMIT 1), 'سُجّل خطأً'))); END IF;
    RETURN CASE WHEN _v.approved > 0 THEN 'ok' ELSE pg_temp.code(pg_temp.as_user('finance', pg_temp.fund(_kind, _src, 0.01))) END;
  WHEN 'held' THEN
    SELECT e.id INTO _e FROM public.transfer_exclusions e JOIN public.sponsorships s ON s.id = _v.s WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due'
       AND (COALESCE(e.payment_id, e.guest_support_id) = _v.source OR e.orphan_id = s.orphan_id OR e.org_id = _v.org_id) LIMIT 1;
    RETURN pg_temp.code(pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'زال سببه')));
  WHEN 'org_not_approved' THEN RETURN CASE pg_temp.admin_sql(format('UPDATE public.care_organizations SET status = ''approved'' WHERE id = %L', _v.org_id)) WHEN 1 THEN 'ok' ELSE 'لم تُعتمد' END;
  WHEN 'child_frozen' THEN RETURN pg_temp.code(pg_temp.as_user('officer', format('admin_orphan_unfreeze(%L)', (SELECT orphan_id FROM public.sponsorships WHERE id = _v.s))));
  WHEN 'child_left' THEN
    SELECT i.id, i.status INTO _i FROM public.money_issues i WHERE i.sponsorship_id = _v.s AND i.kind = 'charge_held_month' ORDER BY i.status = 'open' DESC LIMIT 1;
    IF _i.id IS NULL THEN PERFORM public.charge_held_month_tick(); SELECT i.id, i.status INTO _i FROM public.money_issues i WHERE i.sponsorship_id = _v.s AND i.kind = 'charge_held_month'; END IF;
    IF _i.id IS NULL AND _v.rest > 0 THEN RETURN 'لا قرار مفتوح'; END IF;
    IF _i.status IS DISTINCT FROM 'open' THEN RETURN 'ok'; END IF;
    _j := pg_temp.hold_decide(_i.id, 'refund', 'غادر الطفل فنردّ');
    -- اعتُمد باقيها كلّه في سجلّ الدعم والقرار مفتوح: لا يُردّ منه شيء، ويُغلق حين يُفتح.
    IF pg_temp.code(_j) = 'nothing_held' AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_now WHERE s = _v.s AND state = 'paid' AND rest > 0 AND NOT outside AND NOT gone AND promised + bank_recorded = 0) THEN
      RETURN CASE WHEN (SELECT status FROM public.money_issues WHERE id = _i.id) = 'open' THEN 'لا شيء فيه وبقي مفتوحاً' ELSE 'ok' END; END IF;
    -- فيها ما لا يُعرف أسُوّي: يُقال فيه كلّه، ثم يُردّ معها.
    IF pg_temp.code(_j) = 'moved_undecided' THEN
      _j := pg_temp.as_user('plain', format('admin_transfer_moved_decide(%L, %L, true, %L)', (SELECT orphan_id FROM public.sponsorships WHERE id = _v.s),
              ARRAY(SELECT source FROM pg_temp.mc_now WHERE s = _v.s AND unsaid AND state = 'paid' AND rest > 0 AND promised + bank_recorded = 0), 'راجعت كشف الجهة الأولى'));
      IF pg_temp.code(_j) <> 'ok' THEN RETURN 'لا يُقال فيه: ' || pg_temp.code(_j); END IF;
      _j := pg_temp.hold_decide(_i.id, 'refund', 'غادر الطفل فنردّ');
    END IF;
    IF pg_temp.code(_j) = 'ok' AND EXISTS (SELECT 1 FROM public.payment_places(NULL, NULL, ARRAY[_v.s]) x JOIN public.transfer_candidates(NULL, NULL, NULL, NULL) c USING (source_id)
         WHERE x.free > 0 AND NOT c.outside) THEN RETURN 'رُدّ بعضُها وبقي بعض'; END IF;
    RETURN CASE WHEN pg_temp.code(_j) = 'in_open_batch' THEN 'ok' ELSE pg_temp.code(_j) END;
  WHEN 'not_settled' THEN RETURN pg_temp.code(pg_temp.settle_all(0));
  WHEN 'moved_unsettled' THEN
    -- يقول مديرٌ أيّهما: سُوّيت فتخرج من القوائم، أو لم تُسوَّ فتمضي كغيرها.
    IF NOT _v.unsaid THEN RETURN 'يُسأل عمّا له جواب'; END IF;
    _j := pg_temp.as_user('plain', format('admin_transfer_moved_decide(%L, %L, %L, %L)', (SELECT orphan_id FROM public.sponsorships WHERE id = _v.s), ARRAY[_v.source], _v.n % 2 = 0, 'راجعت كشف الجهة الأولى'));
    RETURN CASE WHEN pg_temp.code(_j) <> 'ok' THEN pg_temp.code(_j)
                WHEN (SELECT CASE WHEN _v.n % 2 = 0 THEN c.verdict IN ('before_start', 'moved_unsettled') ELSE c.verdict <> 'before_start' END
                        FROM public.transfer_candidates(NULL, NULL, NULL, NULL) c WHERE c.source_id = _v.source) THEN 'لم يتغيّر حكمها' ELSE 'ok' END;
  ELSE RETURN 'ok'; END CASE;
END $$;
CREATE FUNCTION pg_temp.check_exits() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _v RECORD; _r TEXT; _k TEXT; _bank BOOLEAN;
BEGIN
  FOR _v IN SELECT * FROM pg_temp.mc_now WHERE state = 'paid' AND line IS NULL AND net > 0 AND verdict IS NOT NULL ORDER BY n LOOP
    _k := concat_ws('/', _v.verdict, (SELECT count(*) > 0 FROM pg_temp.mc_now z WHERE z.s = _v.s AND z.unsaid AND z.state = 'paid' AND z.rest > 0), _v.kind, _v.road, _v.hold, _v.outside, _v.approved > 0, _v.approved >= _v.net, _v.drafts > 0, _v.promised > 0, _v.bank_recorded > 0, _v.bank_confirmed > 0, _v.refunded > 0,
                    current_setting('mc.op') IN ('move', 'setting', 'exit', 'back_decide'));
    CONTINUE WHEN EXISTS (SELECT 1 FROM pg_temp.mc_exits WHERE key = _k);
    FOREACH _bank IN ARRAY CASE WHEN _v.road = 'bank' OR _v.bank_recorded > 0 THEN ARRAY[true] WHEN _v.promised > 0 THEN ARRAY[false, true] ELSE ARRAY[false] END LOOP
      BEGIN
        _r := pg_temp.exit_of(_v, _bank);
        RAISE EXCEPTION 'undo' USING ERRCODE = 'MC009';
      EXCEPTION WHEN SQLSTATE 'MC009' THEN NULL;
      END;
      EXIT WHEN _r IS DISTINCT FROM 'ok';
    END LOOP;
    IF _r IS DISTINCT FROM 'ok' THEN PERFORM pg_temp.broken('C4 لا أحد ينقله', 'p' || _v.n || ' ' || _k || ' باقيها ' || _v.net || ': ' || COALESCE(_r, 'لا جواب')); END IF;
    INSERT INTO pg_temp.mc_exits VALUES (_k);
  END LOOP;
END $$;

-- كلّ تحويلٍ خرج ماله له نهاية: كلُّ صاحب خطوةٍ يعمل خطوته، فيُغلق.
CREATE FUNCTION pg_temp.finish(_batch UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _b public.transfer_batches; _d RECORD; _r RECORD; _log TEXT := ''; _j JSONB; _left TEXT; _over BOOLEAN := pg_temp.rnd(2) = 0;
BEGIN
  FOR _i IN 1..4 LOOP
    FOR _r IN SELECT id FROM public.transfer_returns WHERE batch_id = _batch AND state = 'proposed' AND before_receipt LOOP
      _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _r.id, 'راجعت الكشف')); _log := _log || ' عائد:' || pg_temp.code(_j);
      IF pg_temp.code(_j) = 'bad_amount' THEN _log := _log || ' رُدّ:' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, false, %L)', _r.id, 'مبلغه أكثر ممّا بقي'))); END IF; END LOOP;
    SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
    EXIT WHEN _b.closed_at IS NOT NULL;
    IF _b.received_on IS NULL AND public.transfer_effective_total(_batch) > 0 THEN
      _log := _log || ' وصول:' || pg_temp.code(pg_temp.as_user(pg_temp.owner_of(_b.org_id), format('org_batch_received(%L, %L, %L, %L)', _batch, public.transfer_today(), round(public.transfer_effective_total(_batch) * CASE WHEN _over THEN 0.95 ELSE 1 END, 2), _b.currency))); END IF;
    -- وصل ناقصاً وسُلّم أوّلُ صفوفه كاملاً قبل أن يُقبل النقص: يحمله الباقون وحدهم، ولا يُسلَّم أكثرُ ممّا وصل.
    IF _over AND public.transfer_received_state(_batch) = 'short' THEN
      _log := _log || ' كاملاً:' || (SELECT pg_temp.code(pg_temp.hand_row(d.id, _b.org_id, floor(d.amount / pg_temp.coin(_b.currency)) * pg_temp.coin(_b.currency), _b.currency)) FROM public.disbursements d
        WHERE d.batch_id = _batch AND d.status = 'transferred' AND d.handed_amount IS NULL AND d.handover_problem IS NULL ORDER BY d.amount, d.id LIMIT 1); _over := false; END IF;
    IF public.transfer_received_state(_batch) IN ('unverified', 'short') THEN
      _log := _log || ' قبول:' || pg_temp.code(pg_temp.as_user('approver2', format('transfer_received_accept(%L, %L)', _batch, 'رأيت إشعار البنك'))); END IF;
    FOR _r IN SELECT id FROM public.transfer_returns WHERE batch_id = _batch AND state = 'proposed' LOOP
      _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _r.id, 'راجعت الكشف')); _log := _log || ' عائد:' || pg_temp.code(_j);
      IF pg_temp.code(_j) IN ('bad_amount', 'gap_changed') THEN _log := _log || ' رُدّ:' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, false, %L)', _r.id, 'مبلغه أكثر ممّا بقي'))); END IF; END LOOP;
    -- من سُلّم له أكثرُ ممّا يحقّ له يُصحَّح أوّلاً، ثم من لم يُسلَّم له.
    FOR _d IN SELECT d.*, public.transfer_row_due(d.id) AS due FROM public.disbursements d WHERE d.batch_id = _batch AND d.status IN ('transferred', 'waiting_family')
               ORDER BY d.handed_amount DESC NULLS LAST, d.id LOOP
      IF _d.handover_problem IS NOT NULL AND _d.handed_on IS NULL THEN
        IF _d.status = 'transferred' THEN _log := _log || ' انتظار:' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_family_wait(%L, %L)', _d.id, 'لم يُوصل إليهم'))); END IF;
        CONTINUE;
      END IF;
      -- تُسلّم الجهة ما تقوله شاشتُها: نصيبَه، أو ما بقي عندها إن كان أقلّ (نقصٌ قُرّر لغيره ثم خُفض ما وصل: 965473).
      _d.due := public.transfer_row_due(_d.id);
      SELECT LEAST(_d.due, COALESCE(_d.handed_amount, 0) + q.more) INTO _d.due FROM public.transfer_rows(_batch) q WHERE q.id = _d.id AND q.step = 'hand' AND q.more > 0 AND COALESCE(_d.handed_amount, 0) < _d.due;
      _d.due := COALESCE(_d.due, public.transfer_row_due(_d.id));
      -- أخذ غيرُه ما وصل كلَّه: نقصٌ يقترحه واحدٌ ويقرّره غيرُه، ولا يُنتظر.
      IF _d.due = 0 AND _d.handed_on IS NULL THEN
        _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', _d.id, 'أخذت الأسر ما وصل')); _log := _log || ' بلا نصيب:' || pg_temp.code(_j);
        IF _j->>'id' IS NOT NULL THEN _log := _log || ':' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'لم يصل من نصيبه شيء'))); END IF;
        CONTINUE; END IF;
      IF _d.handed_amount IS DISTINCT FROM _d.due THEN _log := _log || ' تسليم ' || _d.due || ':' || pg_temp.code(pg_temp.hand_row(_d.id, _b.org_id, _d.due, (SELECT received_currency FROM public.transfer_batches WHERE id = _batch))); END IF;
      PERFORM pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _d.id));
      _log := _log || ' تأكيد:' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d.id)));
    END LOOP;
    -- ومن زاد نصيبُه بعد أن أُكّد له ما أخذه يُسلَّم ثانيةً، وباقي من غابت أو غادر يعود من سطرها.
    FOR _d IN SELECT q.id, q.step, q.ask, q.more FROM public.transfer_rows(_batch) q JOIN public.disbursements d ON d.id = q.id WHERE d.status = 'delivered' AND q.step IN ('hand', 'absent', 'left', 'gap') AND NOT q.pending ORDER BY d.payment_id, d.id LOOP
      SELECT q.step, q.ask, q.more INTO _d.step, _d.ask, _d.more FROM public.transfer_rows(_batch) q WHERE q.id = _d.id;
      IF _d.step = 'hand' AND _d.more > 0 THEN
        _j := pg_temp.hand_row(_d.id, _b.org_id, _d.more, (SELECT received_currency FROM public.transfer_batches WHERE id = _batch), 'org_add_handover'); _log := _log || ' زيادة ' || _d.more || ':' || pg_temp.code(_j);
        PERFORM pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _d.id));
        _log := _log || ' تأكيد:' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d.id)));
      ELSIF _d.ask > 0 THEN
        _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, %L, %L)', _d.id, public.transfer_today(), 'RF-' || _i || _d.id, _d.ask, 'غابت الأسرة'));
        _log := _log || ' باقيها ' || _d.ask || ':' || pg_temp.code(_j) || ':' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته'))); END IF; END LOOP;
    -- وما نقص ممّا عاد: يُقال إنه لن يعود، أو تُعيده الجهة باسم التحويل كلّه. وأيُّهما سبق أُغلق به.
    FOR _d IN SELECT d.id FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id AND l.released_at IS NULL WHERE d.batch_id = _batch AND d.status = 'returned'
               AND (_i > 1 OR current_setting('mc.known')::boolean OR hashtextextended(_b.batch_no::text, current_setting('mc.seed')::int) % 2 = 0) LOOP
      _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', _d.id, 'رسمٌ أخذه البنك')); _log := _log || ' نقص:' || pg_temp.code(_j);
      IF _j->>'id' IS NOT NULL THEN _log := _log || ':' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'نتحمّله'))); END IF;
    END LOOP;
    IF (SELECT closed_at IS NULL FROM public.transfer_batches WHERE id = _batch) THEN
      -- ما تطلبه شاشةُ الجهة هو ما تقوله شاشةُ المدير، وهو ما يُسجَّل.
      SELECT x->>'leftover' INTO _left FROM jsonb_array_elements(pg_temp.as_user(pg_temp.owner_of(_b.org_id), 'org_transfer_batches()')->'batches') x WHERE x->>'id' = _batch::text;
      IF _left IS DISTINCT FROM pg_temp.as_user('plain', format('transfer_batch_get(%L)', _batch))->'account'->>'leftover' THEN PERFORM pg_temp.broken('C2 باقي الجهة رقمان', _left); END IF;
      _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _batch, public.transfer_today(), 'RM-' || _i || _batch, 'عاد باقيه'));
      IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.id = (_j->>'id')::uuid AND NOT r.before_receipt AND r.amount IS DISTINCT FROM _left::numeric) THEN
        PERFORM pg_temp.broken('C2 يُطلب من الجهة غيرُ ما يُسجَّل', _left || ' و' || (_j->>'amount')); END IF;
      _log := _log || ' باقٍ:' || pg_temp.code(_j);
      IF _j->>'id' IS NOT NULL THEN _log := _log || ':' || pg_temp.code(pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'عاد إلى حسابنا'))); END IF;
    END IF;
  END LOOP;
  IF (SELECT closed_at IS NULL FROM public.transfer_batches WHERE id = _batch) THEN
    PERFORM pg_temp.broken('C4 تحويلٌ لا يُغلق', (SELECT 'وصل ' || received_amount || ' ' || received_currency || ' من ' || total FROM public.transfer_batches WHERE id = _batch) || _log); END IF;
END $$;

-- كلُّ وعدٍ مفتوحٍ لكفالة: ما تقوله القائمة طريقاً هو جوابُ من يطلبه، ولا خطأ خام. وما نازعه صاحبه يُقال عنه ذلك، لا غيره.
CREATE FUNCTION pg_temp.ways_answer(_s UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _x RECORD; _t TEXT; _j JSONB;
BEGIN
  FOR _x IN SELECT e.id, m.n, COALESCE((SELECT p.status::text FROM public.sponsorship_payments p WHERE p.id = m.source), (SELECT g.status FROM public.guest_supports g WHERE g.id = m.source)) = 'disputed' AS disputed
      FROM public.transfer_exclusions e JOIN pg_temp.mc_src m ON m.source IN (e.payment_id, e.guest_support_id) WHERE m.s = _s AND e.reason = 'refund_due' AND e.lifted_at IS NULL ORDER BY m.n LOOP
    _t := (SELECT z->>'way' FROM jsonb_array_elements(pg_temp.as_user('officer', 'admin_transfer_exclusions(NULL)')->'items') z WHERE z->>'id' = _x.id::text);
    BEGIN _j := pg_temp.as_user('officer', format('admin_refund_ask_again(%L, %L)', _x.id, 'زال سببه')); EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.broken('C5 جوابٌ خام لوعدٍ في القائمة', 'p' || _x.n || ' ' || _t || ' ' || SQLERRM); END;
    IF pg_temp.code(_j) IS DISTINCT FROM (CASE _t WHEN 'ask' THEN 'ok' ELSE _t END) OR _x.disputed IS DISTINCT FROM (_t = 'refund_disputed') THEN PERFORM pg_temp.broken('C5 القائمة تعرض طريقاً غيرَ ما يُجاب به', 'p' || _x.n || ' ' || COALESCE(_t, 'لا شيء') || ' ' || pg_temp.code(_j)); END IF;
  END LOOP;
END $$;
-- ومن وُعد بالردّ يُغيَّر قرارُه من بابٍ واحد: يُسأل ثانيةً، ويقع في ماله ما يقع، ثم يجيب غيرُ من وعد ويُقال له. ثم يُنسى ذلك كلّه.
CREATE FUNCTION pg_temp.change_mind() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _v RECORD; _i UUID; _e UUID; _j JSONB; _child UUID; _op TEXT; _log TEXT := ''; _n INTEGER := 0; _by TEXT; _other TEXT;
BEGIN
  SELECT q.* INTO _v FROM pg_temp.mc_now q WHERE q.state = 'paid' AND q.line IS NULL AND q.rest > 0.02 AND NOT q.outside AND NOT q.mute AND NOT q.unsaid AND q.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) ORDER BY q.promised > 0, q.n LIMIT 1;
  IF _v.n IS NULL THEN RETURN 0; END IF;
  _child := (SELECT orphan_id FROM public.sponsorships WHERE id = _v.s);
  PERFORM pg_temp.as_user('officer', format('admin_orphan_freeze(%L, %L, %L)', _child, 'أوراقٌ ناقصة', 'documents'));
  UPDATE public.money_issues SET resolved_at = resolved_at - interval '32 days' WHERE sponsorship_id = _v.s AND kind = 'charge_held_month' AND status <> 'open';
  -- وبجانب شهره المحتجز خصمٌ أخذناه بالخطأ: لا يمسّه قرارُ الشهر في أيّ جواب.
  IF NOT current_setting('mc.known')::boolean THEN
    PERFORM set_config('mc.first', _v.s::text, true); _log := COALESCE(pg_temp.act('mistake'), '-') || ' ؛ '; PERFORM set_config('mc.first', '', true); PERFORM pg_temp.check_all();
  END IF;
  PERFORM pg_temp.act('month');
  SELECT i.id INTO _i FROM public.money_issues i WHERE i.sponsorship_id = _v.s AND i.kind = 'charge_held_month' AND i.status = 'open';
  IF NOT current_setting('mc.known')::boolean AND _i IS NOT NULL THEN _log := _log || pg_temp.stale(_i, _v.s) || ' ؛ '; END IF;
  _j := pg_temp.as_user('decider', pg_temp.tf_decide(_i, 'refund', 'طال التجميد فنردّ'));
  _log := _log || 'p' || _v.n || ' قرار:' || pg_temp.code(_j);
  SELECT e.id INTO _e FROM public.transfer_exclusions e JOIN pg_temp.mc_src m ON m.source IN (e.payment_id, e.guest_support_id) WHERE m.s = _v.s AND e.reason = 'refund_due' AND e.lifted_at IS NULL AND m.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) ORDER BY m.n LIMIT 1;
  IF _e IS NULL THEN RETURN 0; END IF;
  -- ونازع صاحبها ما وُعد به عند بنكه: كلُّ طريقٍ تعرضه القائمة هو ما يُجاب به. ثم يُمحى، فلا يغيّر ما بعده.
  IF NOT current_setting('mc.known')::boolean THEN
    BEGIN PERFORM set_config('mc.first', _v.s::text, true); PERFORM pg_temp.act('dispute'); PERFORM pg_temp.ways_answer(_v.s); RAISE EXCEPTION 'undo' USING ERRCODE = 'MC007'; EXCEPTION WHEN SQLSTATE 'MC007' THEN NULL; END;
  END IF;
  PERFORM pg_temp.as_user('officer', format('admin_orphan_unfreeze(%L)', _child));
  _j := pg_temp.as_user('officer', format('admin_refund_ask_again(%L, %L)', _e, 'زال سببه')); _log := _log || ' يُسأل:' || pg_temp.code(_j);
  PERFORM set_config('mc.op', 'again', true); PERFORM pg_temp.check_all();
  IF pg_temp.code(_j) <> 'ok' THEN RETURN 0; END IF;
  _op := pg_temp.one('month', 'late', 'void', 'refund_part', 'renew', 'move', 'send', 'exit', 'cancel', 'spend');
  PERFORM set_config('mc.op', _op, true); _log := _log || ' ' || _op || ' ' || COALESCE(pg_temp.act(_op), '-'); PERFORM pg_temp.check_all();
  SELECT i.id INTO _i FROM public.money_issues i WHERE i.sponsorship_id = _v.s AND i.kind = 'charge_held_month' AND i.status = 'open' AND i.detail ? 'again';
  IF _i IS NULL THEN RETURN 0; END IF;
  -- قد يكون وعد به غيرُ واحد: لا يغيّره أحدٌ ممّن وعد، ويغيّره من لم يعد.
  SELECT (array_agg(w ORDER BY o) FILTER (WHERE said))[1], (array_agg(w ORDER BY o) FILTER (WHERE NOT said))[1] INTO _by, _other
    FROM (SELECT p.w, p.o, EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = _v.s AND m.kind = 'charge_held_month' AND m.detail->>'decision' = 'refund'
                                     AND NOT m.detail ? 'changed' AND m.resolved_by = pg_temp.who(p.w)) AS said
            FROM unnest(ARRAY['decider', 'approver2', 'officer', 'plain']) WITH ORDINALITY p(w, o)) q;
  IF _by IS NULL THEN PERFORM pg_temp.broken('C5 وعدٌ لا يُعرف من وعد به', _log); END IF;
  _j := pg_temp.as_user(_by, pg_temp.tf_decide(_i, 'send', 'قرارٌ ثانٍ في الموعود'));
  IF pg_temp.code(_j) = 'ok' THEN PERFORM pg_temp.broken('C5 غيّر الوعدَ من وعد', _log); END IF;
  FOREACH _op IN ARRAY CASE pg_temp.rnd(2) WHEN 0 THEN ARRAY['send', 'wait'] ELSE ARRAY['wait'] END LOOP
    CONTINUE WHEN _n > 0;
    _j := pg_temp.as_user(_other, pg_temp.tf_decide(_i, _op, 'قرارٌ ثانٍ في الموعود')); _log := _log || ' ' || _op || ':' || pg_temp.code(_j);
    _n := (pg_temp.code(_j) = 'ok')::int;
  END LOOP;
  IF _n = 0 AND pg_temp.code(_j) <> 'refund_recorded' THEN PERFORM pg_temp.broken('C4 وعدٌ لا يُغيَّر من بابه', _log); END IF;
  PERFORM set_config('mc.op', 'decide', true); PERFORM pg_temp.check_all();
  PERFORM set_config('mc.op', 'month', true); PERFORM pg_temp.act('month'); PERFORM pg_temp.check_all();
  RETURN _n;
END $$;

-- وما لم يُرسل يُردّ كلّه، ولو على مرّتين: يُعتمد نصفُ دفعةٍ في سجلّ الدعم، ويُجمَّد طفلها، ويُردّ باقيها من البنك. ثم يُلغى ما اعتُمد
-- فيُسأل عنه في لحظته، ويُردّ هو أيضاً، ولا يبقى منها سنت. يُجاب بعدد ما أُكّد من ردودها.
CREATE FUNCTION pg_temp.give_back() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE _v RECORD; _i RECORD; _j JSONB; _child UUID; _log TEXT := '';
BEGIN
  SELECT q.* INTO _v FROM pg_temp.mc_now q JOIN public.sponsorships s ON s.id = q.s WHERE (q.road = 'bank' OR NOT current_setting('mc.old')::boolean) AND q.source NOT IN (SELECT w.source FROM pg_temp.mc_wrong w) AND q.state = 'paid' AND q.line IS NULL AND q.rest > 0.02 AND NOT q.outside AND NOT q.mute
     AND NOT EXISTS (SELECT 1 FROM pg_temp.mc_now z WHERE z.s = q.s AND z.line IS NOT NULL AND NOT z.gone) ORDER BY q.road = 'bank' DESC, q.bank_confirmed > 0 DESC, q.spent > 0 DESC, q.verdict = 'before_start' DESC NULLS LAST, q.n LIMIT 1;
  IF _v.n IS NULL THEN RETURN 0; END IF;
  _child := (SELECT orphan_id FROM public.sponsorships WHERE id = _v.s);
  IF _v.spent = 0 AND _v.promised = 0 THEN
    _j := pg_temp.as_user('finance', CASE _v.kind WHEN 'payment' THEN pg_temp.fund('sponsorship', _v.s, round(_v.rest / 2, 2)) ELSE pg_temp.fund('guest_support', _v.source, round(_v.rest / 2, 2)) END); _log := _log || ' نصفُها:' || pg_temp.code(_j);
    IF _j->>'id' IS NOT NULL THEN _log := _log || ' اعتُمد:' || pg_temp.code(pg_temp.as_user('plain', format('admin_fund_allocation_approve(%L, %L)', _j->>'id', 'صحيح'))); END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _child AND o.exited_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = _child)) THEN
    _log := _log || ' جُمّد:' || pg_temp.code(pg_temp.as_user('officer', format('admin_orphan_freeze(%L, %L)', _child, 'مراجعة'))); END IF;
  -- و«ننتظر» من قبلُ مضت مهلتها.
  UPDATE public.money_issues SET resolved_at = resolved_at - interval '32 days' WHERE sponsorship_id = _v.s AND kind = 'charge_held_month' AND status <> 'open';
  FOR _round IN 1..3 LOOP
    -- والصورة من هذه اللحظة: ما خُصّص آنفاً قد أخذ شهراً لم يُقل فيه شيء، فلا يُسأل عنه.
    PERFORM pg_temp.act('month'); PERFORM pg_temp.check_all();
    SELECT i.id INTO _i FROM public.money_issues i WHERE i.sponsorship_id = _v.s AND i.kind = 'charge_held_month' AND i.status = 'open';
    IF _i.id IS NOT NULL THEN
      _j := pg_temp.hold_decide(_i.id, 'refund', 'طال التجميد فنردّ');
      IF pg_temp.code(_j) = 'moved_undecided' THEN
        PERFORM pg_temp.as_user('plain', format('admin_transfer_moved_decide(%L, %L, true, %L)', _child, ARRAY(SELECT source FROM pg_temp.mc_now WHERE s = _v.s AND unsaid AND state = 'paid' AND rest > 0 AND promised + bank_recorded = 0), 'راجعت كشف الجهة الأولى'));
        _j := pg_temp.hold_decide(_i.id, 'refund', 'غادر الطفل فنردّ'); END IF;
      _log := _log || ' قرار:' || pg_temp.code(_j);
    END IF;
    FOR _i IN SELECT i.id FROM public.money_issues i WHERE i.kind = 'refund_due' AND i.status = 'open' AND i.detail->>'source_id' = _v.source::text LOOP
      IF NOT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE COALESCE(b.payment_id, b.guest_support_id) = _v.source AND b.status = 'recorded') THEN
        _log := _log || ' رُدّ:' || pg_temp.code(pg_temp.as_user('plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i.id, public.transfer_today(), 'GB-' || _round || '-' || _v.n, 'رُدّ من حساب الندوة', pg_temp.tf_due(_i.id)))); END IF;
      _log := _log || ' رآه:' || pg_temp.code(pg_temp.as_user('finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i.id, 'راجعت الكشف', pg_temp.tf_out(_i.id))));
    END LOOP;
    FOR _i IN SELECT f.id FROM public.fund_allocations f WHERE f.source_id IN (_v.s, _v.source) AND f.voided_at IS NULL LOOP
      _log := _log || ' أُلغي:' || pg_temp.code(pg_temp.as_user('plain', format('admin_fund_allocation_void(%L, %L)', _i.id, 'سُجّل خطأً'))); END LOOP;
  END LOOP;
  PERFORM pg_temp.check_all();
  SELECT * INTO _v FROM pg_temp.mc_now WHERE source = _v.source;
  IF _v.net > 0 THEN PERFORM pg_temp.broken('C4 مالٌ لم يُرسل ولا يُردّ كلّه', 'p' || _v.n || ' باقيها ' || _v.net || ' من ' || _v.paid || ' ' || COALESCE(_v.verdict, '-') || ' ' || COALESCE(_v.hold, '-') || _log); END IF;
  RETURN (SELECT count(*) FROM public.bank_refunds WHERE COALESCE(payment_id, guest_support_id) = _v.source AND status = 'confirmed');
END $$;

-- ═══════════════════════════════════════════════════════════════
-- التتابعات
-- ═══════════════════════════════════════════════════════════════
DO $$
DECLARE _log TEXT[]; _op TEXT; _res TEXT; _moved BOOLEAN; _start TIMESTAMPTZ := clock_timestamp(); _steps INTEGER := 0; _done INTEGER := 0; _b UUID; _err TEXT; _state TEXT; _ctx TEXT; _used JSONB := '{}';
        -- كلُّ بذرةٍ على طريق: التحويلُ إلى آخره، أو الحجزُ والردّ، أو طفلٌ انتقل وله شهورٌ لا يُعرف أسُوّيت، أو ما اختلط.
        _again INTEGER := 0; _turn INTEGER; _stale INTEGER := 0; _seen INTEGER;
        _all TEXT[] := ARRAY['mistake', 'card', 'bank', 'guest', 'renew', 'claim', 'claim', 'stray', 'stray', 'stray_back', 'quit', 'early', 'late', 'settle', 'unsettle', 'pause', 'refund_part', 'refund_full', 'dispute', 'dispute_won', 'hold', 'lift', 'freeze', 'move', 'say', 'suspend',
          'setting', 'draft', 'spend', 'leave_gap', 'approve', 'void', 'batch', 'send', 'undo', 'receive', 'accept', 'recount', 'hand', 'problem', 'confirm', 'back', 'back_decide', 'shortfall', 'exit', 'cancel', 'month', 'decide', 'bank_out', 'bank_seen'];
        _road TEXT[] := ARRAY['send', 'send', 'send', 'batch', 'batch', 'receive', 'receive', 'receive', 'accept', 'accept', 'accept', 'hand', 'hand', 'hand', 'hand', 'hand', 'problem', 'confirm', 'confirm', 'confirm',
          'back', 'back', 'back_decide', 'back_decide', 'back_decide', 'shortfall', 'shortfall', 'settle', 'refund_part', 'move', 'dispute', 'exit', 'freeze', 'hold', 'suspend', 'unsettle', 'say', 'confirm', 'confirm', 'shortfall', 'recount', 'recount', 'recount', 'recount'];
        _back TEXT[] := ARRAY['mistake', 'mistake', 'mistake', 'hold', 'hold', 'freeze', 'month', 'month', 'month', 'decide', 'decide', 'decide', 'bank_out', 'bank_out', 'bank_out', 'bank_seen', 'bank_seen', 'bank_seen', 'lift', 'exit', 'exit',
          'draft', 'draft', 'approve', 'approve', 'void', 'refund_part', 'refund_full', 'dispute', 'dispute_won', 'move', 'setting', 'suspend', 'send', 'cancel', 'pause', 'pause', 'late', 'guest', 'claim', 'stray', 'stray_back', 'quit', 'refund_part', 'say', 'say', 'decide', 'bank_out', 'bank_seen', 'bank_seen'];
        _gap TEXT[] := ARRAY['say', 'say', 'say', 'leave_gap', 'leave_gap', 'spend', 'exit', 'month', 'freeze', 'decide', 'decide', 'decide', 'late', 'renew', 'settle', 'send', 'send', 'void', 'refund_part', 'bank_out', 'bank_seen', 'lift', 'setting', 'cancel'];
        -- ما لا ينجح إلا في حالٍ نادر يُسحب أكثر من غيره: عمليةٌ تنجح مرّتين في مئتين قد لا تنجح في مدىً كامل، فيسقط الاختبار بلا خطأ.
        _rare TEXT[] := ARRAY['undo', 'undo', 'undo', 'batch', 'batch', 'receive', 'receive', 'claim', 'claim', 'pause', 'back_decide', 'problem',
          'freeze', 'month', 'month', 'decide', 'decide', 'decide', 'decide', 'decide', 'bank_out', 'bank_out', 'bank_out', 'bank_out', 'bank_out', 'bank_seen', 'bank_seen', 'bank_seen', 'dispute_won', 'dispute_won'];
        -- وعدٌ على بطاقةٍ يُردّ من البنك، وما خرج مرّتين.
        _card TEXT[] := ARRAY['bank_card', 'bank_card', 'bank_card', 'twice', 'twice', 'twice'];
        -- وبندٌ يُغلق باليد، وضغطةٌ يضيع جوابها. وبذورُ ما قبلهما على خطواتها.
        _hand TEXT[] := ARRAY['hand_close', 'hand_close', 'hand_close', 'hand_close', 'press', 'press', 'press', 'press'];
        -- وباقي من أخذت بعض نصيبها، ومالٌ وصل بعد الإغلاق.
        _part TEXT[] := ARRAY['rest', 'rest', 'rest', 'late_in', 'late_in'];
        _mix TEXT[]; _mode INTEGER; _never TEXT; _gaps INTEGER := 0; _twice INTEGER := 0; _seed INTEGER; _from INTEGER := current_setting('mc.from')::int; _to INTEGER := current_setting('mc.to')::int;
        -- بذورٌ كشفت خطأً من قبل خارج المئتين الأولى: تُعاد في كلّ تشغيلٍ كامل قبل غيرها.
        -- وتبقى خطواتُها كما كانت يوم كشفته: ما زيد من العمليات بعدها لا يُسحب فيها (`mc.old`).
        _old INTEGER[] := ARRAY[7080, 9511, 9583, 10031, 10279, 10655, 300537, 400152, 400187, 500122, 500175, 732037, 734075, 951006];
        _known INTEGER[] := CASE WHEN _to - _from >= 199 THEN _old || ARRAY[640052, 965473] ELSE '{}'::int[] END; _k INTEGER := 0; _shared INTEGER := 0; _unseen INTEGER := 0;
BEGIN
  LOOP
    _k := _k + 1; _seed := COALESCE(_known[_k], _from + _k - 1 - cardinality(_known));
    _log := '{}'; _err := NULL;
    BEGIN
      PERFORM set_config('mc.seed', _seed::text, true); PERFORM set_config('mc.k', '0', true); PERFORM set_config('mc.stale', '0', true), set_config('mc.unseen', '0', true), set_config('mc.first', '', true);
      -- ما كُتب خطؤه من قبل يُعاد بخطواته كما كانت: لا يُزاد في صفوفه ما لم يكن فيها.
      PERFORM set_config('mc.known', (_seed = ANY ('{9511,9583,10031,10279,10655}'))::text, true), set_config('mc.old', (_seed = ANY (_old))::text, true), set_config('mc.shared', '0', true);
      _mode := _seed % 4; _mix := CASE _mode WHEN 1 THEN _all || _road || _road || _road WHEN 2 THEN _all || _back || _back || _back WHEN 3 THEN _all || _gap || _gap || _gap ELSE _all || _road || _back END;
      IF current_setting('mc.known')::boolean THEN _mix := array_remove(array_remove(_mix, 'recount'), 'mistake'); ELSE _mix := _mix || _rare || _rare; END IF;
      IF NOT current_setting('mc.old')::boolean THEN _mix := _mix || _card || CASE WHEN _mode IN (0, 2) THEN _card || _card ELSE '{}' END || CASE WHEN _seed <> 640052 THEN _hand || _part ELSE '{}' END; END IF;
      FOR _i IN 1 .. 14 LOOP
        -- البداية مالٌ وإعداد، ثم ما تأتي به البذرة. وما لا محلّ له في هذا الحال أو رُفض يُسحب غيره.
        FOR _try IN 1 .. 12 LOOP
          _op := CASE WHEN _try > 1 OR _i > 5 OR (_i = 5 AND _mode IN (0, 2)) THEN pg_temp.one(VARIADIC _mix)
                      WHEN _mode = 3 THEN CASE _i WHEN 1 THEN pg_temp.one('card', 'bank') WHEN 2 THEN pg_temp.one('renew', 'card', 'guest', 'bank') WHEN 3 THEN pg_temp.one('spend', 'card', 'renew', 'hold') WHEN 4 THEN 'leave_gap' ELSE pg_temp.one('say', 'exit', 'spend', 'cancel') END
                      WHEN _i = 4 THEN 'settle' WHEN _i = 5 THEN 'send'
                      WHEN _i = 1 THEN CASE _mode WHEN 1 THEN 'setting' ELSE pg_temp.one('card', 'bank', 'setting', 'guest') END WHEN _i = 2 THEN pg_temp.one('card', 'bank')
                      ELSE pg_temp.one('setting', 'setting', 'draft', 'guest', 'bank') END;
          _log[_i] := _op; PERFORM set_config('mc.op', _op, true), set_config('mc.i', _i::text, true), set_config('mc.did', '', true); _res := COALESCE(pg_temp.act(_op), '-'); _log[_i] := _op || ' ' || _res;
          IF _op IN ('hand', 'confirm', 'undo', 'spend', 'bank_card', 'twice', 'hand_close', 'press', 'rest') THEN _res := regexp_replace(_res, '^.* ؛ ', ''); END IF;
          _moved := _res <> '-' AND (_res !~ 'رُفض|يكفله|خرج' OR _op = 'send' AND _res ~ 'تجهيز ok' OR _op = 'move' AND _res ~ '^. إلى'
            -- نصفُها الأوّل وقع فهي خطوةٌ تمّت: لا يُسحب بعدها غيرُها فيُنسب إليه ما غيّرته هي.
            OR _op = 'leave_gap' AND _res ~ '(^| ؛ )([0-9] إلى|إعداد [^؛]* ok)');
          EXIT WHEN _moved OR current_setting('mc.did') <> '';
        END LOOP;
        PERFORM pg_temp.check_all();
        PERFORM pg_temp.check_exits();
        _gaps := _gaps + EXISTS (SELECT 1 FROM pg_temp.mc_now WHERE unsaid AND state = 'paid' AND rest > 0 AND line IS NULL)::int;
        _steps := _steps + 1; _used := jsonb_set(_used, ARRAY[_op], to_jsonb(COALESCE((_used->>_op)::int, 0) + _moved::int));
      END LOOP;
      _log := _log || 'النهاية'::text; PERFORM set_config('mc.op', 'finish', true), set_config('mc.i', '0', true);
      FOR _b IN SELECT id FROM public.transfer_batches WHERE status = 'recorded' AND closed_at IS NULL ORDER BY batch_no LOOP PERFORM pg_temp.finish(_b); END LOOP;
      PERFORM pg_temp.check_all();
      -- ثلثُ البذور: يُزاد على آخرها ثم يُمحى، فلا يغيّر ما بعده.
      IF _seed % 3 = 0 OR _k <= cardinality(_known) THEN
        BEGIN _turn := pg_temp.change_mind(); _seen := current_setting('mc.stale')::int; RAISE EXCEPTION 'undo' USING ERRCODE = 'MC008'; EXCEPTION WHEN SQLSTATE 'MC008' THEN _again := _again + _turn; _stale := _stale + _seen - current_setting('mc.stale')::int; END;
      END IF;
      -- وآخرُ كلّ تتابعٍ دورُ الساعة: ما أُجّل إليه يجب أن يكون قد كُتب.
      PERFORM set_config('mc.op', 'month', true); PERFORM pg_temp.act('month'); PERFORM pg_temp.check_all();
      _shared := _shared + current_setting('mc.shared')::int; _unseen := _unseen + current_setting('mc.unseen')::int; _twice := _twice + (pg_temp.give_back() > 1)::int; _stale := _stale + current_setting('mc.stale')::int;
      RAISE EXCEPTION 'undo' USING ERRCODE = 'MC009';
    EXCEPTION WHEN SQLSTATE 'MC009' THEN _done := _done + 1;
        IF current_setting('mc.from') = current_setting('mc.to') THEN RAISE NOTICE E'البذرة %\n%', _seed, array_to_string(ARRAY(SELECT '  ' || o || '. ' || t FROM unnest(_log) WITH ORDINALITY q(t, o)), E'\n'); END IF;
      WHEN OTHERS THEN GET STACKED DIAGNOSTICS _err = MESSAGE_TEXT, _state = RETURNED_SQLSTATE, _ctx = PG_EXCEPTION_CONTEXT;
    END;
    IF _err IS NOT NULL THEN
      RAISE EXCEPTION E'FAIL — البذرة %: %\n%\n%', _seed, _err, array_to_string(ARRAY(SELECT '  ' || o || '. ' || t FROM unnest(_log) WITH ORDINALITY q(t, o)), E'\n'),
        CASE WHEN _state <> 'MC001' THEN _state || ' ' || left(_ctx, 1500) ELSE '' END;
    END IF;
    CONTINUE WHEN _seed <> _from + _k - 1 - cardinality(_known) OR _seed < _to;
    -- عمليةٌ مكتوبة هنا ولا تنجح أبداً تبدو فحصاً وليست فحصاً: يُزاد لها من البذور قبل أن يسقط الاختبار، فما ينجح يختلف
    -- بيوم الشهر. ومن يُعيد بذرةً أو بضعاً منها لا يُسأل عنها.
    SELECT string_agg(DISTINCT o, '، ') INTO _never FROM unnest(_all || _road || _back || _gap || _card || _hand || _part) o WHERE COALESCE((_used->>o)::int, 0) = 0;
    EXIT WHEN _done < 200 OR _done >= 400 OR (_never IS NULL AND _gaps >= 60 AND _twice >= 5 AND _again >= 5 AND _stale >= 5 AND _shared >= 2 AND _unseen >= 5);
  END LOOP;
  IF NOT current_setting('mc.places')::boolean THEN RAISE EXCEPTION 'FAIL — لا `payment_places` في هذه القاعدة: لم يُفحص مكانُ سنتٍ واحد'; END IF;
  IF _done >= 200 AND (_never IS NOT NULL OR _gaps < 60 OR _twice < 5 OR _again < 5 OR _stale < 5 OR _shared < 2 OR _unseen < 5) THEN RAISE EXCEPTION 'FAIL — لم ينجح من العمليات مرّةً واحدة: %. وخطواتٌ فيها شهرٌ لم يُقل فيه شيء: %. ودفعاتٌ رُدّت على مرّتين: %. ووعودٌ تغيّر قرارها: %. وقراراتٌ تغيّر مالُها والشاشة مفتوحة: %. وحوالاتٌ ردّت دفعتين: %. وبنودٌ تغيّرت والورقة مفتوحة: %', COALESCE(_never, 'لا شيء'), _gaps, _twice, _again, _stale, _shared, _unseen; END IF;
  RAISE NOTICE 'PASS — حفظ المال: % تتابعاً و% خطوة في % ثانية، منها % فيها شهرٌ لا يُعرف أسُوّي، و% دفعةٍ رُدّت على مرّتين، و% تغيّر فيه وعد، و% قرارٍ تغيّر مالُه والشاشة مفتوحة، و% حوالةٍ ردّت دفعتين، و% بنداً تغيّر والورقة مفتوحة. ما نجح من كلّ عملية: %', _done, _steps, round(extract(epoch FROM clock_timestamp() - _start), 1), _gaps, _twice, _again, _stale, _shared, _unseen, _used;
END $$;
ROLLBACK;
