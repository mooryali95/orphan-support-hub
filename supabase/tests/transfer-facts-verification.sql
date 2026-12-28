-- التسليم واقعة: يُكتب بيومه ومبلغه في أيّ ترتيب ما دام المجموع لا يتجاوز ما وصل، والنصيب نصيحةٌ بما يُسلَّم بعدُ.
-- كلّ بندٍ هنا كان عطلاً ظاهراً قبل 20261230410000: رفضٌ لما وقع فعلاً، أو صفٌّ لا يستطيع أحدٌ أن ينهيه، أو مبلغٌ ينتظر من لا يعلم به.
\set ON_ERROR_STOP on
\pset pager off
SET client_min_messages = notice;
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: أُريد «%» وجاء «%»', _label, _want, _got; END IF; END $$;
-- تحويلٌ لعددٍ من الأطفال، خرج من البنك قبل عشرة أيام: لكلّ خطوةٍ بعده يومُها.
CREATE FUNCTION pg_temp.batch(_n INT, _amount NUMERIC, _ref TEXT, _cur TEXT DEFAULT 'USD', _ago INT DEFAULT 10) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _b UUID;
BEGIN
  FOR i IN 1.._n LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(i), _amount, _cur, pg_temp.last_month(), NULL, 'fake')); END LOOP;
  _b := pg_temp.send(_ref, _cur);
  UPDATE public.transfer_batches SET transferred_on = public.transfer_today() - _ago WHERE id = _b;
  UPDATE public.disbursements SET transferred_on = public.transfer_today() - _ago WHERE batch_id = _b;
  RETURN _b;
END $$;
CREATE FUNCTION pg_temp.rows_of(_b UUID) RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT array_agg(l.disbursement_id ORDER BY o.code) FROM public.transfer_batch_lines l JOIN public.orphans o ON o.id = l.orphan_id WHERE l.batch_id = _b $$;
-- الجواب في سطر: الرمز أو ok، ثم ما ينتظر، ثم ما في الرفض ممّا يُكتب.
CREATE FUNCTION pg_temp.said(_j JSONB) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', COALESCE(_j->>'code', 'ok'), _j->>'waits', (SELECT string_agg(k.key || '=' || k.value, ' ' ORDER BY k.key) FROM jsonb_each_text(_j) k WHERE k.key IN ('from', 'least', 'left', 'most', 'write', 'currency', 'amount'))) $$;
CREATE FUNCTION pg_temp.got(_b UUID, _amount NUMERIC, _cur TEXT DEFAULT 'USD', _ago INT DEFAULT 0) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.said(pg_temp.as_user('owner', format('org_batch_received(%L, %L, %L, %L)', _b, public.transfer_today() - _ago, _amount, _cur))) $$;
CREATE FUNCTION pg_temp.gave(_d UUID, _amount NUMERIC, _cur TEXT DEFAULT 'USD', _ago INT DEFAULT 0) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.said(pg_temp.as_user('owner', pg_temp.hand(_d, _amount, pg_temp.upload(_d), _cur, public.transfer_today() - _ago))) $$;
CREATE FUNCTION pg_temp.again(_d UUID, _amount NUMERIC, _cur TEXT DEFAULT 'USD', _ago INT DEFAULT 0, _etag TEXT DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.said(pg_temp.as_user('owner', format('org_add_handover(%L, %L, %L, %L, %L)', _d, public.transfer_today() - _ago, _amount, _cur, pg_temp.upload(_d, _etag)))) $$;
CREATE FUNCTION pg_temp.confirms(_d UUID) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.seen(_d); SELECT concat_ws(' ', COALESCE(j->>'code', 'ok'), CASE WHEN (j->>'closed')::boolean THEN 'closed' END) FROM pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d)) j $$;
CREATE FUNCTION pg_temp.accepts(_b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', COALESCE(j->>'code', 'ok'), CASE WHEN (j->>'closed')::boolean THEN 'closed' END) FROM pg_temp.as_user('plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك')) j $$;
CREATE FUNCTION pg_temp.screen(_b UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT x FROM jsonb_array_elements(pg_temp.as_user('owner', 'org_transfer_batches()')->'batches') x WHERE x->>'id' = _b::text $$;
-- صفوف الجهة كما تراها: المستحقّ والزيادة، و«ناقص» إن سُمّي ناقصاً.
CREATE FUNCTION pg_temp.shown(_b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws('+', COALESCE(r->>'due', '؟'), CASE WHEN r->>'step' = 'photo' AND r->>'handed_on' IS NOT NULL THEN r->>'ask' ELSE r->>'more' END) || CASE WHEN (r->>'short')::boolean THEN ' ناقص' ELSE '' END, ' | ' ORDER BY o.code)
    FROM jsonb_array_elements(pg_temp.screen(_b)->'rows') r JOIN public.disbursements d ON d.id = (r->>'id')::uuid JOIN public.orphans o ON o.id = d.orphan_id $$;
-- حالُ كلّ صفٍّ ومبلغُه كما تقولهما الشاشة، بترتيب الأطفال.
CREATE FUNCTION pg_temp.steps(_b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(' ', r->>'step', r->>'ask'), ' | ' ORDER BY o.code) FROM jsonb_array_elements(pg_temp.screen(_b)->'rows') r JOIN public.disbursements d ON d.id = (r->>'id')::uuid JOIN public.orphans o ON o.id = d.orphan_id $$;
CREATE FUNCTION pg_temp.admin_sees(_b UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.as_user('plain', format('transfer_batch_screen(%L)', _b)) $$;
CREATE FUNCTION pg_temp.turn(_who TEXT, _b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT x->>'turn' FROM jsonb_array_elements(pg_temp.as_user(_who, 'transfer_turns()')->'turns') x WHERE x->>'id' = _b::text $$;
CREATE FUNCTION pg_temp.told(_b UUID, _entity TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(w.name, ' ' ORDER BY w.name), '-') FROM public.notifications n JOIN pg_temp.tw_people w ON w.id = n.user_id WHERE n.entity_id = _b AND n.entity = _entity $$;
CREATE FUNCTION pg_temp.state(_b UUID) RETURNS text LANGUAGE plpgsql AS $$ BEGIN RETURN public.transfer_received_state(_b); END $$;
CREATE FUNCTION pg_temp.closed(_b UUID) RETURNS boolean LANGUAGE sql AS $$ SELECT closed_at IS NOT NULL FROM public.transfer_batches WHERE id = _b $$;
-- من TF-13: ثلاث أسر، أخذت الثالثة عشرين من خمسةٍ وأربعين ثم غابت.
CREATE FUNCTION pg_temp.left_us(_ref TEXT, _child INT) RETURNS uuid[] LANGUAGE plpgsql AS $$
DECLARE _b UUID := pg_temp.batch(3, 50, _ref); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('وصلت تسعة أعشاره', pg_temp.got(_b, 135, 'USD', 6) || ' ' || pg_temp.accepts(_b), 'ok short ok');
  PERFORM pg_temp.is('سُلّم نصيبان، وعشرون من الثالث', concat_ws(' ', pg_temp.gave(_d[1], 45, 'USD', 5), pg_temp.gave(_d[2], 45, 'USD', 5), pg_temp.gave(_d[3], 20, 'USD', 5), pg_temp.confirms(_d[1]), pg_temp.confirms(_d[2])), 'ok ok ok ok ok');
  PERFORM pg_temp.is('ناقصٌ لا يُؤكَّد قبل أن يُقال لماذا', pg_temp.confirms(_d[3]) || ' ' || pg_temp.shown(_b), 'short_handover 45.00 | 45.00 | 45.00+25.00 ناقص');
  PERFORM pg_temp.want('غيرُ الجهة', 'plain', format('org_rest_problem(%L, %L)', _d[3], 'family_unreachable'), 'not_found');
  PERFORM pg_temp.want('سببٌ من القائمة', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'gone'), 'bad_problem');
  PERFORM pg_temp.want('من أخذ نصيبه كلّه', 'owner', format('org_rest_problem(%L, %L)', _d[1], 'other'), 'nothing_left');
  PERFORM pg_temp.want('تعذّر الباقي', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'family_unreachable'), 'ok');
  PERFORM pg_temp.is('ما أخذته باقٍ بيومه وإيصاله', (SELECT concat_ws(' ', status, handed_amount, public.transfer_today() - handed_on, slip_path IS NOT NULL, rest_state, handover_problem) FROM public.disbursements WHERE id = _d[3]), 'transferred 20.00 5 t stuck family_unreachable');
  PERFORM pg_temp.is('يُدعى المؤكِّد، ولا يُطلب ردّ شيءٍ قبله', COALESCE(pg_temp.turn('confirmer', _b), '-') || ' ' || COALESCE(pg_temp.turn('approver', _b), '-'), 'confirm -');
  PERFORM pg_temp.is('ولا يعود شيءٌ قبل أن يُؤكَّد ما أخذته', (pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 25, %L)', _d[3], public.transfer_today(), _ref || '-B', 'لم تُوجد الأسرة')))->>'code', 'handover_marked');
  PERFORM pg_temp.is('يُؤكَّد ما أخذته ولا يُغلق', pg_temp.confirms(_d[3]) || ' ' || pg_temp.closed(_b), 'ok false');
  PERFORM pg_temp.is('وبقي للمؤكِّد أن يقول: تُنتظر', pg_temp.turn('confirmer', _b), 'confirm');
  RETURN _d;
END $$;
-- أين المال كما تقوله الدفعات، وما يقوله الرصيد: عند الأسرة، وينتظر، ولن يصلها، وعاد من باقي نصيبها، وعاد كلُّه إلى حسابنا.
CREATE FUNCTION pg_temp.money(_d UUID) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', round(p.handed, 2), round(p.waiting, 2), round(p.lost, 2), round(p.rest_back, 2), (SELECT came_back FROM public.sponsorship_balance() WHERE currency = 'USD'))
    FROM public.payment_places() p WHERE p.source_id = (SELECT payment_id FROM public.disbursements WHERE id = _d) $$;
-- من TF-15: ما كُتب للأسرة وما سبقه، والمؤكِّد يفتح إيصالات ما سبق، ويردّ صورةً لا تُقرأ. ومن يُدعى الآن: من يقبل، ثم المؤكِّد، ثم المعتمِد.
CREATE FUNCTION pg_temp.code(_who TEXT, _q TEXT) RETURNS text LANGUAGE sql AS $$ SELECT COALESCE(pg_temp.as_user(_who, _q)->>'code', 'ok') $$;
CREATE FUNCTION pg_temp.fact(_d UUID) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', handed_amount, public.transfer_today() - handed_on, '[' || COALESCE((SELECT string_agg(p.amount || '@' || (public.transfer_today() - p.handed_on), ' ') FROM public.transfer_handover_parts p WHERE p.disbursement_id = _d), '') || ']', slip_refused_amount, handover_problem)
    FROM public.disbursements WHERE id = _d $$;
CREATE FUNCTION pg_temp.opened(_d UUID) RETURNS bigint LANGUAGE sql AS $$ SELECT count(pg_temp.as_user('confirmer', format('transfer_slip_open_part(%L)', p.id))) FROM public.transfer_handover_parts p WHERE p.disbursement_id = _d $$;
CREATE FUNCTION pg_temp.blurred(_d UUID) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.seen(_d), pg_temp.opened(_d); SELECT COALESCE(pg_temp.as_user('confirmer', format('transfer_slip_refuse(%L, %L)', _d, 'لا يُقرأ التوقيع'))->>'code', 'ok') $$;
CREATE FUNCTION pg_temp.turns(_b UUID) RETURNS text LANGUAGE sql AS $$ SELECT string_agg(COALESCE(pg_temp.turn(w, _b), '-'), ' ') FROM unnest(ARRAY['plain', 'confirmer', 'approver']) w $$;
-- عاد مبلغٌ من نصيب أسرةٍ قبل `_ago` يوماً: يسجّله المعتمِد ويؤكّده من رآه في الحساب.
CREATE FUNCTION pg_temp.gives_back(_d UUID, _amount NUMERIC, _ref TEXT, _ago INT DEFAULT 0) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, %L, %L)', _d, public.transfer_today() - _ago, _ref, _amount, 'لم تُوجد الأسرة'));
BEGIN
  IF _j->>'id' IS NULL THEN RAISE EXCEPTION 'FAIL — لم يُسجَّل ما عاد %: %', _amount, _j; END IF;
  PERFORM pg_temp.want('رآه في الحساب', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
END $$;
SELECT pg_temp.open_a() IS NOT NULL AS ready;
SAVEPOINT tf;

-- TF-01 وصل أقلّ ممّا أُرسل: لا مستحقّ على الشاشة ولا ناقص، وما سُلّم يُكتب بيومه حتى آخر ما وصل. ومن يقبل يرى من أخذ أكثر من نصيبه.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-01'); _d UUID[] := pg_temp.rows_of(_b); _j JSONB;
BEGIN
  PERFORM left(pg_temp.got(_b, 27000, 'LKR', 3), 0);
  PERFORM pg_temp.is('وصل تسعون من مئة', pg_temp.got(_b, 90, 'USD', 3), 'ok short');
  PERFORM pg_temp.is('لا مستحقّ يُعرض', pg_temp.shown(_b) || ' / ' || (pg_temp.screen(_b)->>'waits'), '؟ | ؟ / short');
  -- سُلّمت الأولى خمسين يوم وصل المال، قبل أن يُكتب شيء.
  PERFORM pg_temp.is('ما سُلّم يُكتب', pg_temp.gave(_d[1], 50, 'USD', 3), 'ok short');
  PERFORM pg_temp.is('وأكثر ممّا بقي لا', pg_temp.gave(_d[2], 40.01, 'USD', 2), 'over_received currency=USD left=40.00');
  PERFORM pg_temp.is('والباقي كلّه يُكتب', pg_temp.gave(_d[2], 40, 'USD', 2), 'ok short');
  PERFORM pg_temp.is('ولا صفّ ناقص', pg_temp.shown(_b), '؟ | ؟');
  PERFORM pg_temp.is('ولا يُؤكَّد من أخذ أكثر من نصيبه', pg_temp.confirms(_d[1]) || ' ' || pg_temp.confirms(_d[2]), 'received_unverified received_unverified');
  PERFORM pg_temp.is('ولا يُدعى المؤكِّد', COALESCE(pg_temp.turn('confirmer', _b), '-') || ' ' || COALESCE(pg_temp.turn('plain', _b), '-'), '- accept');
  _j := pg_temp.admin_sees(_b)->'asks';
  PERFORM pg_temp.is('من يقبل يرى لماذا', (_j->>'why') || ' ' || (_j->'over')::text || ' ' || (_j->>'less') || ' ' || (_j->>'empty'),
    'short [{"share": 45.00, "handed": 50.00, "line_no": ' || (SELECT line_no FROM public.transfer_batch_lines WHERE disbursement_id = _d[1]) || '}] 1 0');
  -- كُتب أوّلاً بعملةٍ أخرى: رقمُها لا يُقارَن بهذا، فلا يُعرض «كان المكتوب قبله».
  PERFORM pg_temp.is('والمكتوب قبله بعملةٍ أخرى لا يُعرض بهذه', COALESCE(_j->>'before', '-'), '-');
  PERFORM pg_temp.is('القبول', pg_temp.accepts(_b), 'ok');
  PERFORM pg_temp.is('لكلٍّ ما سُلّم له', pg_temp.shown(_b), '50.00 | 40.00');
  PERFORM pg_temp.is('ثم يُؤكَّد ويُغلق', pg_temp.confirms(_d[1]) || ' ' || pg_temp.confirms(_d[2]), 'ok ok closed');
  RAISE NOTICE 'PASS TF-01 ما سُلّم من مبلغٍ ناقص يُكتب كما وقع، ويُقبل بعلمٍ ثم يُؤكَّد';
END $$;
ROLLBACK TO tf;

-- TF-02 عُرف النصيب وسُلّم لأسرةٍ أكثرُ منه: يُكتب، ويُسأل من جديد من لم يشارك. فإن كان خطأً وصُحّح زال السؤال.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-02'); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('وصل كاملاً', pg_temp.got(_b, 100, 'USD', 5), 'ok');
  PERFORM pg_temp.is('سُلّمت ستّين', pg_temp.gave(_d[1], 60, 'USD', 4), 'ok over');
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('قيل لمن يستطيع أن يقبل وحدهم', pg_temp.told(_b, 'transfer_accept_over'), 'approver2 decider officer plain proposer');
  PERFORM pg_temp.is('لا يُؤكَّد ولا يُغلق', pg_temp.confirms(_d[1]) || ' ' || pg_temp.closed(_b), 'received_unverified false');
  PERFORM pg_temp.is('كُتبت خطأً فصُحّحت', pg_temp.gave(_d[1], 50, 'USD', 4) || ' ' || pg_temp.state(_b), 'ok ok');
  PERFORM pg_temp.is('ثم تبيّن أنها ستّون', pg_temp.gave(_d[1], 60, 'USD', 4), 'ok over');
  PERFORM pg_temp.is('القبول', pg_temp.accepts(_b), 'ok');
  PERFORM pg_temp.is('للثانية ما بقي', pg_temp.shown(_b), '50.00 | 40.00');
  PERFORM pg_temp.is('والقبول لا يُسأل ثانيةً عمّا قُبل', pg_temp.gave(_d[2], 40), 'ok');
  PERFORM pg_temp.is('ويُغلق', pg_temp.confirms(_d[1]) || ' ' || pg_temp.confirms(_d[2]), 'ok ok closed');
  RAISE NOTICE 'PASS TF-02 أكثرُ من النصيب يُكتب ويُسأل عنه، ولا يُرفض';
END $$;
ROLLBACK TO tf;

-- TF-03 وصل الباقي بعد أن سُلّمت الأنصبة: من سُلّم له ما على الشاشة لا يصير ناقصاً، وما زاد له يُسلَّم ثانيةً بيومه وإيصاله ويُؤكَّد.
DO $$
DECLARE _b UUID := pg_temp.batch(3, 50, 'WIRE-03'); _d UUID[] := pg_temp.rows_of(_b); _p UUID; _j JSONB;
BEGIN
  CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS 'SELECT _country IS NOT NULL';
  PERFORM pg_temp.is('وصل ثلثاه وقُبل', pg_temp.got(_b, 100, 'USD', 8) || ' ' || pg_temp.accepts(_b), 'ok short ok');
  PERFORM pg_temp.is('سُلّم نصيبان وأُكّد أحدهما', pg_temp.gave(_d[1], 33.33, 'USD', 7) || ' ' || pg_temp.gave(_d[2], 33.33, 'USD', 7) || ' ' || pg_temp.confirms(_d[1]), 'ok ok ok');
  PERFORM pg_temp.is('ثم وصل الباقي', pg_temp.got(_b, 150, 'USD', 2), 'ok');
  PERFORM pg_temp.is('الزيادة على الشاشة ولا أحد ناقص', pg_temp.shown(_b), '50.00+16.67 | 50.00+16.67 | 50.00');
  PERFORM pg_temp.is('ومن سُلّم له نصيبُه يومها يُؤكَّد', pg_temp.confirms(_d[2]), 'ok');
  PERFORM pg_temp.is('الصورة نفسها لا تشهد لتسليمين', pg_temp.again(_d[1], 16.67, 'USD', 1, (SELECT slip_etag FROM public.disbursements WHERE id = _d[1])), 'slip_same');
  PERFORM pg_temp.is('التسليم الثاني', pg_temp.again(_d[1], 16.67, 'USD', 1), 'ok');
  PERFORM pg_temp.is('ما أُكّد باقٍ عند الكافل بيومه ومبلغه', (SELECT concat_ws(' ', p.state, p.handed_amount, public.transfer_today() - p.delivered_on) FROM public.payment_transfer((SELECT payment_id FROM public.disbursements WHERE id = _d[1]), NULL) p), 'delivered 33.33 7');
  PERFORM pg_temp.is('ويُؤكَّد', pg_temp.confirms(_d[1]), 'ok');
  PERFORM pg_temp.is('ثم مجموعهما وآخرُ يوم', (SELECT concat_ws(' ', p.state, p.handed_amount, public.transfer_today() - p.delivered_on) FROM public.payment_transfer((SELECT payment_id FROM public.disbursements WHERE id = _d[1]), NULL) p), 'delivered 50.00 1');
  -- لم يُؤكَّد الأوّل بعد حين سُلّم الثاني: يفتح المؤكِّد الإيصالين.
  PERFORM pg_temp.is('الثالث على دفعتين', pg_temp.gave(_d[3], 30, 'USD', 2) || ' ' || pg_temp.again(_d[3], 20, 'USD', 1), 'ok ok');
  PERFORM pg_temp.is('فتح الأخير وحده', pg_temp.confirms(_d[3]), 'slip_not_opened');
  SELECT id INTO _p FROM public.transfer_handover_parts WHERE disbursement_id = _d[3];
  PERFORM pg_temp.want('زائر', 'anon', format('transfer_slip_open_part(%L)', _p), 'no_grant');
  PERFORM pg_temp.want('صاحب الجهة', 'owner', format('transfer_slip_open_part(%L)', _p), 'not_found');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'confirmer', format('transfer_slip_open_part(%L)', _p), 'mfa_required', 'aal1');
  _j := pg_temp.as_user('confirmer', format('transfer_slip_open_part(%L)', _p));
  PERFORM pg_temp.is('إيصال الأوّل', (_j->>'path' = (SELECT slip_path FROM public.transfer_handover_parts WHERE id = _p))::text, 'true');
  PERFORM pg_temp.is('ثم يُؤكَّد', pg_temp.confirms(_d[3]), 'ok');
  -- إيصالٌ رُدّ للتسليم الثاني: يبقى الأوّل مؤكَّداً. ثم يُصوَّر من جديد.
  PERFORM pg_temp.is('ثاني الثاني', pg_temp.again(_d[2], 16.67, 'USD', 1), 'ok'); PERFORM pg_temp.seen(_d[2]);
  PERFORM pg_temp.want('رُدّ', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[2], 'التوقيع لا يُقرأ'), 'ok');
  PERFORM pg_temp.is('عاد إلى ما قبله', (SELECT concat_ws(' ', status, handed_amount, slip_refused_reason) FROM public.disbursements WHERE id = _d[2]), 'delivered 33.33 التوقيع لا يُقرأ');
  PERFORM pg_temp.is('وصُوّر من جديد', pg_temp.again(_d[2], 16.67, 'USD', 1) || ' ' || pg_temp.confirms(_d[2]), 'ok ok closed');
  -- تسليمٌ ثانٍ كُتب خطأً يُسحب، ولا يفتح أحدٌ غير الجهة هذه الأبواب.
  PERFORM pg_temp.want('ما أُكّد لا يُسحب', 'owner', format('org_undo_handover(%L)', _d[1]), 'bad_state');
  FOREACH _p IN ARRAY _d LOOP PERFORM pg_temp.want('غيرُ الجهة', 'stranger', format('org_undo_handover(%L)', _p), 'not_found');
    PERFORM pg_temp.want('غيرُ الجهة', 'plain', format('org_add_handover(%L, %L, 1, %L, %L)', _p, public.transfer_today(), 'USD', 'x'), 'not_found'); END LOOP;
  PERFORM pg_temp.want('زائر', 'anon', format('org_add_handover(%L, %L, 1, %L, %L)', _d[1], public.transfer_today(), 'USD', 'x'), 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', format('org_undo_handover(%L)', _d[1]), 'no_grant');
  RAISE NOTICE 'PASS TF-03 ما زاد يُسلَّم ثانيةً بإيصاله، وما أُكّد لا يُمسّ';
END $$;
ROLLBACK TO tf;

-- TF-04 كُتب أكثر ممّا وصل: يُنقَص إلى ما سُلّم لا دونه، بعملته وبغيرها، وينتظر دائماً مديراً لم يشارك. ومن لم يبقَ له شيءٌ ينتهي نقصاً بشخصين.
DO $$
DECLARE _b UUID; _d UUID[]; _r UUID;
BEGIN
  _b := pg_temp.batch(3, 50, 'WIRE-04'); _d := pg_temp.rows_of(_b);
  PERFORM pg_temp.is('كُتب ما في القائمة لا ما وصل', pg_temp.got(_b, 150, 'USD', 6), 'ok');
  PERFORM pg_temp.is('سُلّمت خمسون وخمسون', pg_temp.gave(_d[1], 50, 'USD', 5) || ' ' || pg_temp.gave(_d[2], 50, 'USD', 5) || ' ' || pg_temp.confirms(_d[1]), 'ok ok ok');
  PERFORM pg_temp.is('دون ما سُلّم', pg_temp.got(_b, 99.99, 'USD', 6), 'below_handed currency=USD least=100.00');
  PERFORM pg_temp.is('بعملةٍ غير ما سُلّم به', pg_temp.got(_b, 30000, 'LKR', 6), 'locked currency=USD');
  PERFORM pg_temp.is('الذي وصل حقّاً: مئة', pg_temp.got(_b, 100, 'USD', 6), 'ok lowered');
  PERFORM pg_temp.is('ولا شيء يُنتظر قبل القبول', COALESCE(pg_temp.turn('confirmer', _b), '-') || ' ' || pg_temp.told(_b, 'transfer_accept_lowered'), '- approver2 decider officer plain proposer');
  PERFORM pg_temp.is('ومن يقبل يرى من لا يبقى له شيء', pg_temp.admin_sees(_b)->'asks'->>'empty', '1');
  PERFORM pg_temp.is('القبول', pg_temp.accepts(_b), 'ok');
  PERFORM pg_temp.is('للثالث لا شيء', pg_temp.shown(_b), '50.00 | 50.00 | 0.00');
  PERFORM pg_temp.is('والثاني يُؤكَّد', pg_temp.confirms(_d[2]), 'ok');
  -- لا يُنتظر ولا يُذكَّر به: يقترحه المعتمِد ويقرّره غيره.
  PERFORM pg_temp.want('تعذّر', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[3], 'other'), 'ok');
  PERFORM pg_temp.want('لا يُنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'لم يصل نصيبه'), 'share_empty');
  PERFORM pg_temp.is('يُدعى المعتمِد لا المؤكِّد', COALESCE(pg_temp.turn('confirmer', _b), '-') || ' ' || pg_temp.turn('approver', _b), '- gap');
  PERFORM pg_temp.want('من لا يعتمد', 'plain', format('transfer_shortfall_propose(%L, %L)', _d[3], 'أخذت الأسر ما وصل'), 'not_named');
  PERFORM pg_temp.want('اقترحه', 'approver', format('transfer_shortfall_propose(%L, %L)', _d[3], 'أخذت الأسر ما وصل'), 'ok');
  SELECT id INTO _r FROM public.transfer_returns WHERE disbursement_id = _d[3];
  PERFORM pg_temp.is('ثم يُدعى غيرُه', pg_temp.turn('confirmer', _b), 'confirm');
  PERFORM pg_temp.want('ومقترحُه لا يقرّره', 'approver', format('transfer_return_decide(%L, true, %L)', _r, 'لم يصل من نصيبه شيء'), 'same_person');
  PERFORM pg_temp.want('قرّره غيرُه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'لم يصل من نصيبه شيء'), 'ok');
  PERFORM pg_temp.is('أُغلق، ودفعته تُرسل من جديد كاملة', pg_temp.closed(_b) || ' ' || (SELECT concat_ws(' ', x.verdict, x.sent_amount) FROM public.transfer_candidates(NULL, NULL, NULL, NULL) x
    WHERE x.source_id = (SELECT payment_id FROM public.disbursements WHERE id = _d[3])), 'true ok 50.00');
  PERFORM pg_temp.is('ولم يعد منه شيء إلى الحساب', (SELECT x.came_back || ' ' || x.sent FROM public.sponsorship_balance() x WHERE x.currency = 'USD'), '0 150.00');
  RAISE NOTICE 'PASS TF-04 ما كُتب خطأً يُصحَّح إلى أقلّ، ومن لم يصل نصيبه ينتهي بقرارٍ لا بانتظار';
END $$;
ROLLBACK TO tf;

-- TF-04ب من كان ينتظر أسرته حين صار نصيبه صفراً: يبقى تحويله مفتوحاً حتى يُقرَّر، ولا يُذكَّر به كمن ينتظر. وبعملةٍ أخرى ينتظر الإنقاص ولو وافق السعر.
DO $$
DECLARE _b UUID; _d UUID[]; _n INTEGER;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(public.transfer_today(), current_date), 'نشرة البنك المركزي'));
  _b := pg_temp.batch(2, 40, 'WIRE-04B'); _d := pg_temp.rows_of(_b);
  PERFORM pg_temp.is('ثانيةً بالروبية', pg_temp.got(_b, 24000, 'LKR', 6) || ' ' || pg_temp.gave(_d[1], 12000, 'LKR', 5), 'ok ok');
  PERFORM pg_temp.want('لم تُوجد', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('تُنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d[2], 'سافرت الأسرة'), 'ok');
  PERFORM pg_temp.is('أُنقص ثلاثةً في المئة: ينتظر ولو وافق السعر', pg_temp.got(_b, 23500, 'LKR', 6), 'ok lowered');
  PERFORM pg_temp.is('والذي وصل يساوي ما سُلّم', pg_temp.got(_b, 12000, 'LKR', 6) || ' ' || pg_temp.accepts(_b) || ' ' || pg_temp.confirms(_d[1]), 'ok lowered ok ok');
  UPDATE public.disbursements SET waiting_at = now() - interval '40 days' WHERE id = _d[2];
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('لا يُغلق عليه ولا يُذكَّر به', pg_temp.closed(_b) || ' ' || pg_temp.told(_b, 'transfer_family_waiting') || ' ' || pg_temp.turn('approver', _b), 'false - gap');
  SELECT count(*) INTO _n FROM public.disbursements WHERE batch_id = _b AND status = 'waiting_family'; PERFORM pg_temp.is('كان ينتظر', _n::text, '1');
  PERFORM pg_temp.want('اقترحه', 'approver', format('transfer_shortfall_propose(%L, %L)', _d[2], 'أخذت الأسر ما وصل'), 'ok');
  PERFORM pg_temp.want('قرّره غيرُه', 'confirmer', (SELECT format('transfer_return_decide(%L, true, %L)', id, 'لم يصل من نصيبه شيء') FROM public.transfer_returns WHERE disbursement_id = _d[2]), 'ok');
  -- وكلّ ما بعد الإغلاق جوابٌ واحد، أيّاً كان المبلغ.
  PERFORM pg_temp.is('بعد الإغلاق', pg_temp.closed(_b) || ' ' || pg_temp.got(_b, 0, 'LKR') || ' ' || pg_temp.got(_b, 1, 'LKR') || ' ' || pg_temp.got(_b, 9999999, 'USD'), 'true batch_closed batch_closed batch_closed');
  RAISE NOTICE 'PASS TF-04ب لا صفّ ينتظر ما لن يصل، والمُغلق يُجيب بأنه مُغلق';
END $$;
ROLLBACK TO tf;

-- TF-05 وصل باقي المال بعد أن أُغلق التحويل: يُكتب، ويراه مديرٌ ويقبله، ثم يُسلَّم لأصحابه.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-05'); _d UUID[] := pg_temp.rows_of(_b); _late TEXT := format('org_batch_late(%L, %L, %%L)', _b, public.transfer_today() - 1); _j JSONB;
BEGIN
  PERFORM pg_temp.is('وصل تسعون وقُبلت', pg_temp.got(_b, 90, 'USD', 8) || ' ' || pg_temp.accepts(_b), 'ok short ok');
  PERFORM pg_temp.want('لم يُغلق بعد: يُصحَّح ما وصل نفسه', 'owner', format(_late, 10), 'bad_state');
  PERFORM pg_temp.is('سُلّمت وأُغلق', pg_temp.gave(_d[1], 45, 'USD', 7) || ' ' || pg_temp.gave(_d[2], 45, 'USD', 7) || ' ' || pg_temp.confirms(_d[1]) || ' ' || pg_temp.confirms(_d[2]), 'ok ok ok ok closed');
  PERFORM pg_temp.want('زائر', 'anon', format(_late, 10), 'no_grant'); PERFORM pg_temp.want('غيرُ الجهة', 'plain', format(_late, 10), 'not_found');
  PERFORM pg_temp.is('أكثرُ ممّا كان في الطريق', pg_temp.said(pg_temp.as_user('owner', format(_late, 10.01))), 'bad_amount currency=USD most=10.00');
  PERFORM pg_temp.is('قبل أن يُرسل', pg_temp.said(pg_temp.as_user('owner', format('org_batch_late(%L, %L, 10)', _b, public.transfer_today() - 11))), 'bad_date from=' || (public.transfer_today() - 10));
  PERFORM pg_temp.is('وصل الباقي', pg_temp.said(pg_temp.as_user('owner', format(_late, 10))), 'ok late');
  PERFORM pg_temp.is('يُفتح ويراه من يقبل', pg_temp.closed(_b) || ' ' || pg_temp.turn('plain', _b) || ' ' || (pg_temp.admin_sees(_b)->'asks'->>'why') || ' ' || (pg_temp.admin_sees(_b)->'asks'->>'before'), 'false accept late 90.00');
  PERFORM pg_temp.is('وقيل له', pg_temp.told(_b, 'transfer_accept_late') || ' | ' || (SELECT DISTINCT body FROM public.notifications WHERE entity_id = _b AND entity = 'transfer_accept_late'),
    'approver2 decider officer plain proposer | التحويل ' || (SELECT batch_no FROM public.transfer_batches WHERE id = _b) || ': أُرسل 100 $، ووصل الجهة 100 $. وصل جزءٌ منه بعد أن أُغلق التحويل. لا يُؤكَّد فيه تسليمٌ حتى تقبله.');
  PERFORM pg_temp.is('ولا يُسلَّم قبل أن يُقبل', pg_temp.shown(_b), '؟ | ؟');
  PERFORM pg_temp.is('القبول', pg_temp.accepts(_b), 'ok'); PERFORM pg_temp.is('ثم خمسةٌ لكلّ أسرة', pg_temp.shown(_b), '50.00+5.00 | 50.00+5.00');
  PERFORM pg_temp.is('ولا يُدعى المعتمِد إلى مالٍ تسلّمه الجهة', COALESCE(pg_temp.turn('approver', _b), '-'), '-');
  PERFORM pg_temp.is('سُلّمت وأُغلق', pg_temp.again(_d[1], 5) || ' ' || pg_temp.confirms(_d[1]) || ' ' || pg_temp.again(_d[2], 5) || ' ' || pg_temp.confirms(_d[2]), 'ok ok ok ok closed');
  RAISE NOTICE 'PASS TF-05 مالٌ وصل بعد الإغلاق له طريقٌ يراه مدير';
END $$;
ROLLBACK TO tf;

-- TF-06 مبلغٌ ينتظر من يقبله: يُقال لمن يستطيع وحدهم، برقم التحويل والمبلغين، ويُعاد كلّ يومين، ويُقال للجميع حين لا يستطيع أحد.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-06', 'USD', 15); _d UUID[] := pg_temp.rows_of(_b); _no TEXT := (SELECT batch_no FROM public.transfer_batches WHERE id = _b); _n INTEGER;
BEGIN
  PERFORM pg_temp.is('وصل أقلّ', pg_temp.got(_b, 95.5), 'ok short');
  PERFORM pg_temp.is('لا من اعتمد ولا من سجّل الكشف', pg_temp.told(_b, 'transfer_accept'), 'approver2 decider officer plain proposer');
  PERFORM pg_temp.is('بالرقم والمبلغين', (SELECT DISTINCT body FROM public.notifications WHERE entity_id = _b AND entity = 'transfer_accept'), 'التحويل ' || _no || ': أُرسل 100 $، ووصل الجهة 95.50 $. لا يُؤكَّد فيه تسليمٌ حتى تقبله.');
  -- الحفظ نفسه لا يعيد القول، والدورُ لا يعيده قبل يومين.
  PERFORM pg_temp.got(_b, 95.5); PERFORM public.delivery_overdue_alerts_tick();
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _b AND entity = 'transfer_accept' AND user_id IN (SELECT id FROM pg_temp.tw_people); PERFORM pg_temp.is('مرّةً لكلّ واحد', _n::text, '5');
  PERFORM pg_temp.is('تنبيه اليوم الرابع عشر يقول ما ينتظره حقّاً', (SELECT string_agg(DISTINCT entity || ': ' || body, ' ') FROM public.notifications WHERE entity_id = _b AND entity LIKE 'transfer_batch_overdue%'),
    'transfer_batch_overdue_accept: التحويل ' || _no || ' مضى عليه 15 يوماً، وما وصل الجهة منه ينتظر مديراً يقبله. لا يُؤكَّد فيه تسليمٌ قبل ذلك (المهلة 14).');
  UPDATE public.transfer_batches SET received_asked_at = now() - interval '2 days', received_told_at = now() - interval '2 days' WHERE id = _b; PERFORM public.delivery_overdue_alerts_tick();
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _b AND entity = 'transfer_accept' AND user_id IN (SELECT id FROM pg_temp.tw_people); PERFORM pg_temp.is('ويُذكَّر بعد يومين', _n::text, '10');
  -- كلّهم شارك: يلزم مديرٌ جديد.
  UPDATE public.transfer_batches SET received_asked_at = NULL, received_told_at = NULL, editors = editors || ARRAY(SELECT user_id FROM public.user_roles WHERE role = 'admin' AND user_id <> authorised_by) WHERE id = _b;
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('لا أحد يستطيع', (SELECT count(DISTINCT n.user_id) = (SELECT count(DISTINCT user_id) FROM public.user_roles WHERE role = 'admin') AND bool_and(n.body LIKE '%يلزم مديرٌ جديد%') FROM public.notifications n
    WHERE n.entity_id = _b AND n.entity = 'transfer_accept_nobody')::text, 'true');
  UPDATE public.transfer_batches SET editors = editors[1:1] WHERE id = _b;
  PERFORM pg_temp.is('قُبل فسكت', pg_temp.accepts(_b), 'ok'); UPDATE public.notifications SET created_at = created_at - interval '9 days' WHERE entity_id = _b;
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _b AND entity LIKE 'transfer_accept%'; PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('لا تذكير بعد القبول', (SELECT count(*) - _n FROM public.notifications WHERE entity_id = _b AND entity LIKE 'transfer_accept%')::text, '0');
  -- وبقي مفتوحاً لفرقٍ وحده: يُسمّى في التنبيه.
  PERFORM pg_temp.is('سُلّم الأوّل', pg_temp.gave(_d[1], 47.75) || ' ' || pg_temp.confirms(_d[1]), 'ok ok');
  PERFORM pg_temp.want('وعاد بعضُ نصيب الثاني', 'approver', format('transfer_return_propose(%L, %L, %L, 40, %L)', _d[2], public.transfer_today(), 'BACK-06', 'لم تُوجد الأسرة'), 'ok');
  PERFORM pg_temp.want('أُكّد', 'confirmer', (SELECT format('transfer_return_decide(%L, true, %L)', id, 'رأيته في الحساب') FROM public.transfer_returns WHERE batch_id = _b), 'ok');
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('تنبيهُ الفرق', (SELECT DISTINCT body FROM public.notifications WHERE entity_id = _b AND entity = 'transfer_batch_overdue_gap'),
    'التحويل ' || _no || ' مضى عليه 15 يوماً، وحُسم كلّ تسليمٍ فيه. بقي من مبلغه ما لم يُحسب، فلم يُغلق (المهلة 14).');
  RAISE NOTICE 'PASS TF-06 لا ينتظر مبلغٌ من لا يعلم به';
END $$;
ROLLBACK TO tf;

-- TF-07 ثلاث وقائع كانت لا تُكتب: سُلّمت الأسرة قبل أن يصل المال، وزادت الجهة من عندها، ومبلغٌ بثلاث خانات.
DO $$
DECLARE _b UUID := pg_temp.batch(1, 50, 'WIRE-07', 'USD', 4); _d UUID[] := pg_temp.rows_of(_b); _from TEXT := (public.transfer_today() - 4)::text;
BEGIN
  PERFORM pg_temp.is('وصل اليوم، وسُلّم أمس', pg_temp.got(_b, 49.5) || ' ' || pg_temp.gave(_d[1], 49.5, 'USD', 1), 'ok short ok short');
  PERFORM pg_temp.is('قبل أن يُرسل، وغداً', pg_temp.gave(_d[1], 49.5, 'USD', 5) || ' ' || pg_temp.gave(_d[1], 49.5, 'USD', -1), 'bad_date from=' || _from || ' bad_date from=' || _from);
  PERFORM pg_temp.is('زادت الجهة رسم البنك من عندها: يُقال ما يُكتب', pg_temp.gave(_d[1], 50, 'USD', 1), 'over_received currency=USD left=49.50');
  PERFORM pg_temp.is('وصل أكثرُ ممّا أُرسل', pg_temp.got(_b, 50.01), 'bad_amount currency=USD most=50.00');
  _b := pg_temp.batch(1, 40, 'WIRE-07B'); _d := pg_temp.rows_of(_b);
  PERFORM pg_temp.is('وصل ديناراً بثلاث خانات', pg_temp.got(_b, 12.345, 'KWD', 5), 'ok rate');
  PERFORM pg_temp.is('وبثلاثٍ يُقال', (SELECT DISTINCT body FROM public.notifications WHERE entity_id = _b), 'التحويل ' || (SELECT batch_no FROM public.transfer_batches WHERE id = _b)
    || ': أُرسل 40 $، ووصل الجهة 12.345 KWD. لا يكفي سعر المنصّة ليُصدَّق هذا المبلغ. لا يُؤكَّد فيه تسليمٌ حتى تقبله.');
  PERFORM pg_temp.is('والتسليم بخانتين: يُقال ما يُكتب', pg_temp.gave(_d[1], 12.345, 'KWD', 4) || ' | ' || pg_temp.gave(_d[1], 12.34, 'KWD', 4), 'bad_amount currency=KWD write=12.34 | ok rate');
  PERFORM pg_temp.is('ويُغلق', pg_temp.accepts(_b) || ' ' || pg_temp.confirms(_d[1]), 'ok ok closed');
  RAISE NOTICE 'PASS TF-07 يومُ التسليم كما كان، وكلّ رفضٍ يقول ما يُكتب';
END $$;
ROLLBACK TO tf;

-- TF-08 صاحب الجهة: إشعارٌ حين يُردّ إيصال، وآخر حين يُقبل ما وصل. بلا اسم طفل ولا كلام المراجع.
DO $$
DECLARE _b UUID := pg_temp.batch(1, 50, 'WIRE-08'); _d UUID[] := pg_temp.rows_of(_b); _no TEXT := (SELECT batch_no FROM public.transfer_batches WHERE id = _b);
BEGIN
  PERFORM pg_temp.is('وصل وقُبل', pg_temp.got(_b, 49) || ' ' || pg_temp.accepts(_b), 'ok short ok');
  PERFORM pg_temp.is('سُلّم', pg_temp.gave(_d[1], 49), 'ok'); PERFORM pg_temp.seen(_d[1]);
  PERFORM pg_temp.want('رُدّ إيصاله', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[1], 'التوقيع لا يُقرأ'), 'ok');
  PERFORM pg_temp.is('إشعاران لصاحبها وحده', (SELECT string_agg(w.name || ' ' || n.entity || ' ' || n.link || ': ' || n.body, ' | ' ORDER BY n.entity) FROM public.notifications n JOIN pg_temp.tw_people w ON w.id = n.user_id
      WHERE n.entity_id = _b AND n.entity IN ('transfer_accepted', 'transfer_slip_refused')),
    'owner transfer_accepted /org: التحويل ' || _no || ': قبلت الإدارة 49 $. تجدون نصيب كلّ أسرةٍ في صفحتكم. | owner transfer_slip_refused /org: التحويل ' || _no || '، السطر 1: ردّت الإدارة صورة الإيصال. السبب في صفحتكم.');
  RAISE NOTICE 'PASS TF-08 صاحب الجهة يعلم بما ينتظره';
END $$;
ROLLBACK TO tf;

-- TF-09 سؤالٌ مفتوح عن مالٍ محتجز وهو في تحويل: حين يخرج المال يُحدَّث السؤال أو يُغلق في لحظته، لا في الدور التالي (بذرة 7080).
CREATE FUNCTION pg_temp.asks(_s UUID) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT m.status || ' ' || m.amount FROM public.money_issues m WHERE m.sponsorship_id = _s AND m.kind = 'charge_held_month'), '-') $$;
DO $$
DECLARE _p UUID; _s UUID; _b UUID; _j JSONB; _two BOOLEAN;
BEGIN
  FOREACH _two IN ARRAY ARRAY[false, true] LOOP
    BEGIN
      _p := pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', pg_temp.last_month(), NULL, 'fake'); PERFORM pg_temp.settle(_p);
      _s := (SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _p);
      _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month())); _b := (_j->>'batch')::uuid;
      PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
      PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _j->>'hash'), 'ok');
      SET LOCAL session_replication_role = replica;
      -- وشهرٌ أقدم للكفالة نفسها لم يُسوَّ كشفه: لا يدخل هذا التحويل.
      IF _two THEN INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, period_start)
        SELECT _s, sponsor_id, 30, 'USD', 'paid', 'fake', 'pay-held-2', paid_at - interval '31 days', (period_start - interval '1 month')::date FROM public.sponsorship_payments WHERE id = _p; END IF;
      UPDATE public.orphans SET exited_at = now() - interval '1 day' WHERE id = pg_temp.child(1);
      SET LOCAL session_replication_role = origin;
      PERFORM public.charge_held_month_tick();
      PERFORM pg_temp.is('السؤال مفتوح بما لم يُرسل', pg_temp.asks(_s), CASE WHEN _two THEN 'open 80.00' ELSE 'open 50.00' END);
      PERFORM pg_temp.want('خرج المال', 'approver', format('transfer_batch_record(%L, %L, 50, %L)', _b, 'WIRE-09', public.transfer_today()), 'ok');
      PERFORM pg_temp.is('في لحظته', pg_temp.asks(_s), CASE WHEN _two THEN 'open 30.00' ELSE 'resolved 50.00' END);
      RAISE EXCEPTION 'undo' USING ERRCODE = 'TF009';
    EXCEPTION WHEN SQLSTATE 'TF009' THEN NULL; END;
  END LOOP;
  RAISE NOTICE 'PASS TF-09 لا يُسأل أحدٌ عن مالٍ خرج';
END $$;
ROLLBACK TO tf;

-- TF-10 رُدّ إيصالٌ لا يُقرأ: المال خرج إلى أسرته، فلا يعود إلى نصيب غيرها ولا يُسأل المدير ثانيةً، وتصوّره الجهة من جديد أو تقول إنه لم يُسلَّم.
CREATE OR REPLACE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT true $$;
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-10'); _d UUID[] := pg_temp.rows_of(_b); _pay UUID;
BEGIN
  PERFORM pg_temp.is('أخذت الأولى أكثر من نصيبها وقُبل', pg_temp.got(_b, 90, 'USD', 6) || ' ' || pg_temp.gave(_d[1], 50, 'USD', 5) || ' ' || pg_temp.gave(_d[2], 40, 'USD', 2) || ' ' || pg_temp.accepts(_b), 'ok short ok short ok short ok');
  PERFORM pg_temp.seen(_d[1]);
  PERFORM pg_temp.want('رُدّ إيصال الأولى', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[1], 'التوقيع لا يُقرأ'), 'ok');
  PERFORM pg_temp.is('لا أحد صار ناقصاً ولا يُسأل المدير ثانية', pg_temp.shown(_b) || ' ' || COALESCE(pg_temp.screen(_b)->>'waits', '-') || ' ' || COALESCE(pg_temp.turn('plain', _b), '-'), '50.00 | 40.00 - -');
  PERFORM pg_temp.is('والثانية تُؤكَّد', pg_temp.confirms(_d[2]), 'ok');
  PERFORM pg_temp.is('وصُوّر إيصال الأولى من جديد', pg_temp.gave(_d[1], 50, 'USD', 5) || ' ' || pg_temp.confirms(_d[1]), 'ok ok closed');
  -- وتسليمٌ ثانٍ رُدّ إيصاله ثم قيل إنه لم يقع: يبقى الأوّل مؤكَّداً كما كان، ويعود ما زاد إلى من يستحقّه.
  _b := pg_temp.batch(2, 40, 'WIRE-10B'); _d := pg_temp.rows_of(_b);
  SELECT payment_id INTO _pay FROM public.transfer_batch_lines WHERE disbursement_id = _d[1];
  PERFORM pg_temp.is('سُلّمت الأولى أربعين إلا أربعة', pg_temp.got(_b, 72, 'USD', 6) || ' ' || pg_temp.accepts(_b) || ' ' || pg_temp.gave(_d[1], 36, 'USD', 2) || ' ' || pg_temp.confirms(_d[1]), 'ok short ok ok ok');
  PERFORM pg_temp.is('ووصل الباقي', pg_temp.got(_b, 80, 'USD', 5) || ' ' || pg_temp.shown(_b), 'ok 40.00+4.00 | 40.00');
  PERFORM pg_temp.is('سُلّمت الأربعة قبله بيوم ورُدّ إيصالها', pg_temp.again(_d[1], 4, 'USD', 3), 'ok'); PERFORM pg_temp.seen(_d[1]);
  PERFORM pg_temp.want('رُدّ', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[1], 'الصورة لا تُقرأ'), 'ok');
  PERFORM pg_temp.is('بقي الأوّل مؤكَّداً ويُنتظر الثاني', (SELECT status || ' ' || handed_amount FROM public.disbursements WHERE id = _d[1]) || ' ' || pg_temp.shown(_b), 'delivered 36.00 40.00+4.00 | 40.00');
  PERFORM pg_temp.is('صُوّر من جديد', pg_temp.again(_d[1], 4, 'USD', 3) || ' ' || pg_temp.confirms(_d[1]), 'ok ok');
  PERFORM pg_temp.is('يومُ الوصول آخرُ يومٍ سُلّم فيه لا آخرُ ما كُتب', (SELECT delivered_on::text FROM public.payment_transfer(_pay, NULL)), (public.transfer_today() - 2)::text);
  PERFORM pg_temp.is('وسُحب ما لم يقع', pg_temp.gave(_d[2], 40, 'USD', 2), 'ok'); PERFORM pg_temp.seen(_d[2]);
  PERFORM pg_temp.want('رُدّ إيصال الثانية', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[2], 'المبلغ غير ما كُتب'), 'ok');
  PERFORM pg_temp.want('لم يُسلَّم بعد', 'owner', format('org_undo_handover(%L)', _d[2]), 'ok');
  PERFORM pg_temp.is('صار ينتظر تسليمه', pg_temp.shown(_b) || ' ' || (SELECT (r->>'slip_refused') IS NULL FROM jsonb_array_elements(pg_temp.screen(_b)->'rows') r WHERE r->>'id' = _d[2]::text), '40.00 | 40.00 true');
  PERFORM pg_temp.want('ولا يُسحب مرّتين', 'owner', format('org_undo_handover(%L)', _d[2]), 'bad_state');
  -- وما خرج ورُدّت صورته لا يُطلب ردّه من الجهة كأنه باقٍ عندها.
  _b := pg_temp.batch(1, 60, 'WIRE-10C'); _d := pg_temp.rows_of(_b);
  PERFORM pg_temp.is('سُلّم أوّله وأُغلق', pg_temp.got(_b, 55, 'USD', 6) || ' ' || pg_temp.accepts(_b) || ' ' || pg_temp.gave(_d[1], 55, 'USD', 5) || ' ' || pg_temp.confirms(_d[1]), 'ok short ok ok ok closed');
  PERFORM pg_temp.want('وصل الباقي', 'owner', format('org_batch_late(%L, %L, 5)', _b, public.transfer_today()), 'ok');
  PERFORM pg_temp.is('قُبل وسُلّم', pg_temp.accepts(_b) || ' ' || pg_temp.again(_d[1], 5), 'ok ok'); PERFORM pg_temp.seen(_d[1]);
  PERFORM pg_temp.want('ورُدّ إيصاله', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[1], 'الصورة لا تُقرأ'), 'ok');
  PERFORM pg_temp.want('لا يُطلب ردّه', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, public.transfer_today(), 'BACK-10', 'بقي عند الجهة'), 'rows_open');
  PERFORM pg_temp.is('صُوّر وأُغلق', pg_temp.again(_d[1], 5) || ' ' || pg_temp.confirms(_d[1]), 'ok ok closed');
  RAISE NOTICE 'PASS TF-10 إيصالٌ رُدّ لا يعيد المال إلى أنصبة غيره';
END $$;
ROLLBACK TO tf;

-- TF-11 أخذت أسرةٌ من نصيب غيرها، ثم عاد ما بقي لغيرها كلّه بعملةٍ أخرى: ما عاد يُحسب بقدره، لا كأنّ المُرسل كلّه عاد.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-11'); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('وصل ثلاثون ديناراً، وللأولى عشرون', pg_temp.got(_b, 30, 'KWD', 6) || ' ' || pg_temp.gave(_d[1], 20, 'KWD', 5) || ' ' || pg_temp.accepts(_b), 'ok rate ok rate ok');
  PERFORM pg_temp.is('بقي للثانية عشرة', pg_temp.shown(_b), '15.00 | 10.00');
  PERFORM pg_temp.want('أعادتها الجهة', 'approver', format('transfer_return_propose(%L, %L, %L, 10, %L)', _d[2], public.transfer_today(), 'BACK-11', 'لم تُوجد الأسرة'), 'ok');
  PERFORM pg_temp.want('أُكّد', 'confirmer', (SELECT format('transfer_return_decide(%L, true, %L)', id, 'رأيته في الحساب') FROM public.transfer_returns WHERE batch_id = _b), 'ok');
  PERFORM pg_temp.is('عشرةٌ من ثلاثين هي ثلث المئة', (SELECT came_back::text FROM public.sponsorship_balance() WHERE currency = 'USD'), '33.33');
  RAISE NOTICE 'PASS TF-11 ما عاد يُحسب بقدره';
END $$;
ROLLBACK TO tf;

-- TF-13 أخذت أسرةٌ بعض نصيبها ثم غابت: ما أخذته يبقى بيومه وإيصاله ويُؤكَّد، وباقيه يعود أو يُسجَّل نقصه أو يُنتظر، كلٌّ بمن يقرّره اليوم. ثم يُغلق التحويل.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-13A', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _r UUID;
BEGIN
  -- الباقي يعود: ما أخذته يبقى مُسلَّماً، ولا يُردّ أكثرُ من الباقي.
  PERFORM pg_temp.is('قبل أن يعود شيء', pg_temp.money(_d[3]), '20.00 25.00 5.00 0.00 0');
  PERFORM pg_temp.want('أكثر من الباقي', 'approver', format('transfer_return_propose(%L, %L, %L, 25.01, %L)', _d[3], public.transfer_today(), 'REST-A', 'لم تُوجد الأسرة'), 'bad_amount');
  PERFORM pg_temp.want('عاد بعضُه', 'approver', format('transfer_return_propose(%L, %L, %L, 24, %L)', _d[3], public.transfer_today(), 'REST-A', 'لم تُوجد الأسرة'), 'ok');
  PERFORM pg_temp.want('ولا يُنتظر ما يُقرَّر', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة'), 'return_pending');
  SELECT id INTO _r FROM public.transfer_returns WHERE disbursement_id = _d[3] AND state = 'proposed';
  PERFORM pg_temp.want('شخصٌ آخر يقرّر', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('الصفّ مُسلَّمٌ بما أخذته، وبقي دولار', (SELECT concat_ws(' ', status, handed_amount, rest_state, released_at IS NULL) FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id WHERE d.id = _d[3]) || ' ' || pg_temp.closed(_b) || ' ' || pg_temp.money(_d[3]), 'delivered 20.00 stuck t false 20.00 1.00 5.00 24.00 24.00');
  PERFORM pg_temp.want('وتحمّلت الندوة الدولار', 'approver', format('transfer_shortfall_propose(%L, %L)', _d[3], 'رسم البنك'), 'ok');
  SELECT id INTO _r FROM public.transfer_returns WHERE disbursement_id = _d[3] AND state = 'proposed';
  PERFORM pg_temp.is('بدولار', (SELECT kind || ' ' || amount::numeric(9,2) FROM public.transfer_returns WHERE id = _r), 'shortfall 1.00');
  PERFORM pg_temp.want('يقرّره آخر', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'اتفقنا'), 'ok');
  PERFORM pg_temp.is('أُغلق، وما أخذته مُسلَّم', pg_temp.closed(_b) || ' ' || (SELECT concat_ws(' ', status, handed_amount, COALESCE(rest_state, '-')) FROM public.disbursements WHERE id = _d[3]) || ' ' || pg_temp.money(_d[3]), 'true delivered 20.00 - 20.00 0.00 6.00 24.00 24.00');
  RAISE NOTICE 'PASS TF-13أ أخذت بعض نصيبها: ما أخذته مُسلَّم، وباقيه عاد ونقص منه دولار';
END $$;
ROLLBACK TO tf;

-- TF-13ب والباقي يُنتظر: يُغلق التحويل ويبقى عند الجهة، ويُذكَّر به، ثم تُوجد الأسرة فيُسلَّم، أو يعود.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-13B', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _r UUID;
BEGIN
  PERFORM pg_temp.is('تُنتظر فيُغلق', (SELECT concat_ws(' ', COALESCE(j->>'code', 'ok'), j->>'closed') FROM pg_temp.as_user('confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة شهراً')) j), 'ok true');
  PERFORM pg_temp.is('ما أخذته عندها وباقيه ينتظرها', pg_temp.money(_d[3]) || ' ' || (SELECT concat_ws(' ', status, rest_state, waiting_reason) FROM public.disbursements WHERE id = _d[3]), '20.00 25.00 5.00 0.00 0 delivered waiting سافرت الأسرة شهراً');
  PERFORM pg_temp.is('والجهة تراها منتظَرةً في تحويلٍ أُغلق', (SELECT concat_ws(' ', r->>'step', r->>'ask', r->>'short') FROM jsonb_array_elements(pg_temp.screen(_b)->'rows') r WHERE r->>'id' = _d[3]::text), 'waits 25.00 false');
  PERFORM pg_temp.is('ولا دور لأحد', COALESCE(pg_temp.turn('confirmer', _b), '-') || ' ' || COALESCE(pg_temp.turn('approver', _b), '-'), '- -');
  UPDATE public.disbursements SET waiting_at = now() - make_interval(days => public.family_wait_days() + 1) WHERE id = _d[3];
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('ويُذكَّر بها كمن يُنتظر', (pg_temp.told(_b, 'transfer_family_waiting') <> '-')::text || ' ' || (SELECT x->>'waiting_family' FROM jsonb_array_elements(pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'batches') x WHERE x->>'id' = _b::text), 'true 1');
  -- عادت الأسرة، فأخذت بعض الباقي بإيصاله ورُدّت صورته ثم صُوّرت من جديد: تبقى منتظَرةً بما بقي.
  PERFORM pg_temp.is('أخذت عشرين من الباقي', pg_temp.again(_d[3], 20, 'USD', 1), 'ok'); PERFORM pg_temp.seen(_d[3]);
  PERFORM pg_temp.want('رُدّ إيصالها', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d[3], 'الصورة لا تُقرأ'), 'ok');
  PERFORM pg_temp.is('وعادت كما كانت', (SELECT concat_ws(' ', status, handed_amount, rest_state) FROM public.disbursements WHERE id = _d[3]) || ' ' || pg_temp.closed(_b), 'delivered 20.00 waiting false');
  PERFORM pg_temp.is('صُوّرت وأُكّدت', pg_temp.again(_d[3], 20, 'USD', 1) || ' ' || pg_temp.confirms(_d[3]), 'ok ok closed');
  PERFORM pg_temp.is('بقيت خمسةٌ تُنتظر', pg_temp.money(_d[3]) || ' ' || (SELECT concat_ws(' ', handed_amount, rest_state) FROM public.disbursements WHERE id = _d[3]), '40.00 5.00 5.00 0.00 0 40.00 waiting');
  -- ثم يئست الجهة وأعادت الخمسة: التحويل مغلقٌ ويعود مغلقاً.
  PERFORM pg_temp.want('أعادتها الجهة', 'approver', format('transfer_return_propose(%L, %L, %L, 5, %L)', _d[3], public.transfer_today(), 'REST-B', 'لم تعد الأسرة'), 'ok');
  SELECT id INTO _r FROM public.transfer_returns WHERE disbursement_id = _d[3] AND state = 'proposed';
  PERFORM pg_temp.want('رآها غيرُه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('انتهت', pg_temp.closed(_b) || ' ' || pg_temp.money(_d[3]) || ' ' || (SELECT concat_ws(' ', status, handed_amount, COALESCE(rest_state, '-')) FROM public.disbursements WHERE id = _d[3]), 'true 40.00 0.00 5.00 5.00 5.00 delivered 40.00 -');
  RAISE NOTICE 'PASS TF-13ب الباقي يُنتظر ويُغلق التحويل، ثم يُسلَّم أو يعود';
END $$;
ROLLBACK TO tf;

-- TF-13ج ووصل باقي المال وأسرةٌ تُنتظر بباقيها: زاد نصيبها معها، وعُرف بعد القبول. ثم وُجدت: لم يتعذّر شيء. وطفلٌ غادر: لمسؤول الحماية وحده، مرّةً واحدة.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-13C', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _n INT;
BEGIN
  PERFORM pg_temp.want('وتبيّن أنه غادر', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'child_left'), 'ok');
  PERFORM pg_temp.want('وأعادها', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'child_left'), 'ok');
  SELECT count(*) INTO _n FROM public.transfer_audit WHERE action = 'child_left_ticket' AND entity_id = (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _d[3]);
  PERFORM pg_temp.is('بلاغٌ واحد', _n::text, '1');
  PERFORM pg_temp.is('والسجلّ يقول تعذّر الباقي', (SELECT string_agg(DISTINCT concat_ws(' ', e->>'problem', e->>'amount'), ' | ') FROM jsonb_array_elements(pg_temp.as_user('plain', format('transfer_batch_log(%L)', _b))->'rows') e WHERE e->>'action' = 'handover_rest'), 'child_left 25.00 | family_unreachable 25.00');
  PERFORM pg_temp.want('ومن غادر لا تُنتظر أسرتُه', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'يُسأل عنه عند قريبه'), 'bad_state');
  PERFORM pg_temp.want('ثم عاد إلى الجهة ولم تُوجد أسرتُه', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('يُنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة شهراً'), 'ok');
  PERFORM pg_temp.is('أُغلق ثم وصل الباقي', pg_temp.closed(_b) || ' ' || COALESCE((pg_temp.as_user('owner', format('org_batch_late(%L, %L, 15)', _b, public.transfer_today())))->>'code', 'ok') || ' ' || pg_temp.closed(_b), 'true ok false');
  PERFORM pg_temp.is('ولا يُقال عن الباقي شيءٌ حتى يُقبل', (pg_temp.as_user('owner', format('org_rest_problem(%L, %L)', _d[3], 'other')))->>'code', 'received_unverified');
  PERFORM pg_temp.is('قُبل، وزاد للثلاثة', pg_temp.accepts(_b) || ' ' || pg_temp.shown(_b) || ' ' || pg_temp.closed(_b), 'ok 50.00+5.00 | 50.00+5.00 | 50.00+30.00 false');
  PERFORM pg_temp.is('أخذ الأوّلان ما زاد', concat_ws(' ', pg_temp.again(_d[1], 5), pg_temp.confirms(_d[1]), pg_temp.again(_d[2], 5), pg_temp.confirms(_d[2])), 'ok ok ok ok closed');
  PERFORM pg_temp.is('والثالث ينتظر بثلاثين', pg_temp.money(_d[3]), '20.00 30.00 0.00 0.00 0');
  PERFORM pg_temp.is('وُجدت الأسرة فأخذتها كلّها', pg_temp.again(_d[3], 30) || ' ' || pg_temp.confirms(_d[3]), 'ok ok closed');
  PERFORM pg_temp.is('ولا شيء ينتظر', pg_temp.money(_d[3]) || ' ' || (SELECT concat_ws(' ', handed_amount, COALESCE(rest_state, '-')) FROM public.disbursements WHERE id = _d[3]), '50.00 0.00 0.00 0.00 0 50.00 -');
  RAISE NOTICE 'PASS TF-13ج مالٌ وصل وأسرةٌ تُنتظر بباقيها: يزيد نصيبها ويُسلَّم';
END $$;
ROLLBACK TO tf;

-- TF-14 القرار على ما رآه صاحبه: تغيّر المبلغ والشاشة مفتوحة، فلا يُقبل ولا يُؤكَّد ولا يُقترح ما لم يره. ومن لا يرسل ما رآه يبقى كما كان.
DO $$
DECLARE _b UUID := pg_temp.batch(3, 50, 'WIRE-14'); _d UUID[] := pg_temp.rows_of(_b); _view TEXT; _on TEXT := (public.transfer_today() - 4)::text; _r UUID;
BEGIN
  PERFORM pg_temp.is('كُتب ما وصل', pg_temp.got(_b, 135, 'USD', 6), 'ok short');
  _view := pg_temp.admin_sees(_b)->'asks'->>'view';
  PERFORM pg_temp.is('ثم غُيّر والشاشة مفتوحة', pg_temp.got(_b, 13.5, 'USD', 6), 'ok lowered');
  PERFORM pg_temp.want('لا يُقبل ما لم يُرَ', 'plain', format('transfer_received_accept(%L, %L, %L)', _b, 'طابق إشعار البنك 135', _view), 'stale_view');
  PERFORM pg_temp.is('ولم يُقبل شيء', pg_temp.state(_b), 'short');
  PERFORM pg_temp.is('ثم صُحّح', pg_temp.got(_b, 135, 'USD', 6), 'ok lowered');
  _view := pg_temp.admin_sees(_b)->'asks'->>'view';
  PERFORM pg_temp.is('سُلّمت أسرةٌ أكثر من نصيبها بعد أن فُتحت', pg_temp.gave(_d[1], 50, 'USD', 4), 'ok lowered');
  PERFORM pg_temp.want('ولا يُقبل ما لم يُذكر على الشاشة', 'plain', format('transfer_received_accept(%L, %L, %L)', _b, 'طابق إشعار البنك', _view), 'stale_view');
  _view := pg_temp.admin_sees(_b)->'asks'->>'view';
  PERFORM pg_temp.is('ومن قرأه ثانيةً لم يتغيّر عليه شيء', pg_temp.admin_sees(_b)->'asks'->>'view', _view);
  PERFORM pg_temp.want('يقبله', 'plain', format('transfer_received_accept(%L, %L, %L)', _b, 'طابق إشعار البنك', _view), 'ok');
  -- التأكيد: رأى خمسين، ثم صحّحتها الجهة.
  PERFORM pg_temp.is('صُحّح التسليم', pg_temp.gave(_d[1], 45, 'USD', 4), 'ok');
  PERFORM pg_temp.seen(_d[1]);
  PERFORM pg_temp.want('لا يُؤكَّد بمبلغٍ كان', 'confirmer', format('transfer_confirm_delivery(%L, NULL, 50, %L)', _d[1], _on), 'stale_view');
  PERFORM pg_temp.want('ولا بيومٍ كان', 'confirmer', format('transfer_confirm_delivery(%L, NULL, 45, %L)', _d[1], public.transfer_today()), 'stale_view');
  PERFORM pg_temp.want('يُؤكَّد بما يراه الآن', 'confirmer', format('transfer_confirm_delivery(%L, NULL, 45, %L)', _d[1], _on), 'ok');
  PERFORM pg_temp.is('والثانية بلا ما رآه، كما كانت', pg_temp.gave(_d[2], 45) || ' ' || pg_temp.confirms(_d[2]), 'ok ok');
  -- عاد من نصيب الثالثة أربعون، وينقصه خمسة.
  _r := (pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 40, %L)', _d[3], public.transfer_today(), 'BACK-14', 'لم تُوجد الأسرة')))->>'id';
  PERFORM pg_temp.want('أُقرّ العائد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'وصل حسابنا'), 'ok');
  PERFORM pg_temp.want('نقصٌ بغير ما على الشاشة', 'approver', format('transfer_shortfall_propose(%L, %L, 4)', _d[3], 'ضاع في الطريق'), 'stale_view');
  _r := (pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L, 5)', _d[3], 'ضاع في الطريق')))->>'id';
  PERFORM pg_temp.is('وبما عليها يُقترح', (_r IS NOT NULL)::text, 'true');
  PERFORM pg_temp.want('رُفض', 'confirmer', format('transfer_return_decide(%L, false, %L)', _r, 'سيعود الباقي'), 'ok');
  PERFORM pg_temp.want('وباقي التحويل بغير ما على الشاشة', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L, 4)', _b, public.transfer_today(), 'BACK-14-2', 'عاد الباقي'), 'stale_view');
  PERFORM pg_temp.want('وبما عليها', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L, 5)', _b, public.transfer_today(), 'BACK-14-2', 'عاد الباقي'), 'ok');
  RAISE NOTICE 'PASS TF-14 القبول والتأكيد والنقص والباقي بما رآه صاحبها، لا بما صار بعده';
END $$;
ROLLBACK TO tf;

-- TF-15 رُدّت صورة تسليمٍ ثانٍ وما وصل ينتظر من يقبله: ما يُكتب بعدها هو الثاني نفسه، والأوّل باقٍ كما وقع، من أيّ بابٍ جاء.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-15'); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('وصل تسعون، وأخذت الأولى ثلاثين ثم خمسة عشر، والثانية خمسةً وأربعين', concat_ws(' ', pg_temp.got(_b, 90, 'USD', 6), pg_temp.gave(_d[1], 30, 'USD', 5), pg_temp.again(_d[1], 15, 'USD', 4), pg_temp.gave(_d[2], 45, 'USD', 4)), 'ok short ok short ok short ok short');
  PERFORM pg_temp.is('رُدّت صورة الثاني', pg_temp.blurred(_d[1]), 'ok');
  PERFORM pg_temp.is('والأوّل باقٍ', pg_temp.fact(_d[1]), '30.00 5 [] 45.00');
  PERFORM pg_temp.is('كتبته الجهة من باب التصحيح', pg_temp.gave(_d[1], 15, 'USD', 4), 'ok short');
  PERFORM pg_temp.is('فهو الثاني، والأوّل لم يُمحَ', pg_temp.fact(_d[1]), '45.00 4 [30.00@5]');
  PERFORM pg_temp.is('رُدّت ثانيةً', pg_temp.blurred(_d[1]), 'ok');
  PERFORM pg_temp.want('تعذّر تسليمُه', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[1], 'family_unreachable'), 'ok');
  PERFORM pg_temp.is('سُحب الثاني وحده، ولا يُقال إن من أخذت لم تُوجد', pg_temp.fact(_d[1]), '30.00 5 []');
  PERFORM pg_temp.is('كُتب ورُدّت، ثم سُحب', concat_ws(' ', pg_temp.again(_d[1], 15, 'USD', 4), pg_temp.blurred(_d[1])), 'ok short ok');
  PERFORM pg_temp.want('سُحب', 'owner', format('org_undo_handover(%L)', _d[1]), 'ok');
  PERFORM pg_temp.is('والأوّل باقٍ بعد السحب', pg_temp.fact(_d[1]), '30.00 5 []');
  PERFORM pg_temp.is('ثم يُقبل ويُكمَّل ويُؤكَّد', concat_ws(' ', pg_temp.accepts(_b), pg_temp.again(_d[1], 15), pg_temp.opened(_d[1]), pg_temp.confirms(_d[1]), pg_temp.confirms(_d[2])), 'ok ok 1 ok ok closed');
  RAISE NOTICE 'PASS TF-15 صورةٌ رُدّت لا تمحو تسليماً سبقها';
END $$;
ROLLBACK TO tf;

-- TF-16 مالٌ وصل بعد الإغلاق: يُدعى من يقبله وحده، ثم الجهة، ثم المؤكِّد. ولا يُدعى المعتمِد إلى باقٍ ما دام غيرُه يُنتظر.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-16'); _d UUID[] := pg_temp.rows_of(_b); _rest TEXT := format('transfer_remainder_propose(%L, %L, %L, %L)', _b, public.transfer_today(), 'REST-16', 'أعادت الجهة الباقي');
BEGIN
  PERFORM pg_temp.is('وصل ستّون وأُغلق', concat_ws(' ', pg_temp.got(_b, 60, 'USD', 6), pg_temp.accepts(_b), pg_temp.gave(_d[1], 30), pg_temp.gave(_d[2], 30), pg_temp.confirms(_d[1]), pg_temp.confirms(_d[2])), 'ok short ok ok ok ok ok closed');
  PERFORM pg_temp.want('ثم وصل أربعون', 'owner', format('org_batch_late(%L, %L, 40)', _b, public.transfer_today()), 'ok');
  PERFORM pg_temp.is('يُدعى من يقبل وحده', pg_temp.turns(_b), 'accept - -');
  PERFORM pg_temp.want('ولا يُعاد باقٍ لم يُقبل أصلُه', 'approver', _rest, 'received_unverified');
  PERFORM pg_temp.is('قُبل: لكلّ أسرةٍ عشرون، فلا يُدعى أحدٌ حتى تُسلَّم', pg_temp.accepts(_b) || ' ' || pg_temp.shown(_b) || ' ' || pg_temp.turns(_b), 'ok 50.00+20.00 | 50.00+20.00 - - -');
  PERFORM pg_temp.is('سُلّمت أسرة: يُدعى المؤكِّد', pg_temp.again(_d[1], 20) || ' ' || pg_temp.turns(_b), 'ok - confirm -');
  PERFORM pg_temp.is('وتُؤكَّد، ثم الثانية ويُغلق', concat_ws(' ', pg_temp.opened(_d[1]), pg_temp.confirms(_d[1]), pg_temp.again(_d[2], 20), pg_temp.opened(_d[2]), pg_temp.confirms(_d[2]), pg_temp.turns(_b)), '1 ok ok 1 ok closed - - -');
  RAISE NOTICE 'PASS TF-16 واحدٌ يُدعى في كلّ وقت: من يقبل، ثم الجهة، ثم من يؤكّد';
END $$;
ROLLBACK TO tf;

-- TF-17 خطأٌ في الكتابة صُحّح: يعود القبول الذي سبقه بصاحبه وسببه، ولا يُسأل أحدٌ ثانيةً عمّا قبله. وما زاد عمّا رآه من قبِل يُسأل عنه.
DO $$
DECLARE _b UUID := pg_temp.batch(3, 50, 'WIRE-17'); _d UUID[] := pg_temp.rows_of(_b); _ok TEXT;
BEGIN
  PERFORM pg_temp.is('قُبل 135', pg_temp.got(_b, 135, 'USD', 6) || ' ' || pg_temp.accepts(_b), 'ok short ok');
  _ok := (SELECT concat_ws(' ', received_ok_by, received_ok_at, received_ok_reason) FROM public.transfer_batches WHERE id = _b);
  PERFORM pg_temp.is('كُتبت 54 بدل 45، ثم صُحّحت', pg_temp.gave(_d[1], 54) || ' ' || pg_temp.gave(_d[1], 45), 'ok over ok');
  PERFORM pg_temp.is('فالقبول هو نفسه، ولا يُدعى إليه أحد', (SELECT concat_ws(' ', received_ok_by, received_ok_at, received_ok_reason) FROM public.transfer_batches WHERE id = _b) || ' ' || pg_temp.turns(_b), _ok || ' - confirm -');
  PERFORM pg_temp.is('ولا خبرَ بأن أسرةً أخذت أكثر من نصيبها', pg_temp.told(_b, 'transfer_accept_over'), '-');
  PERFORM pg_temp.is('وكذلك إن سُحبت', concat_ws(' ', pg_temp.gave(_d[2], 54), pg_temp.code('owner', format('org_undo_handover(%L)', _d[2])), pg_temp.state(_b), pg_temp.shown(_b)), 'ok over ok accepted 45.00 | 45.00 | 45.00');
  PERFORM pg_temp.is('وإن أُنقص ما وصل خطأً ثم عاد إلى ما قُبل', concat_ws(' ', pg_temp.got(_b, 131.5, 'USD', 6), pg_temp.got(_b, 135, 'USD', 6), pg_temp.state(_b)), 'ok lowered ok accepted');
  -- كُتب أكثر ممّا قُبل ثم أُنقص إليه: قد يكون المال وصل، فيُسأل عنه من يقبل.
  PERFORM pg_temp.is('زاد ثم نقص إلى ما قُبل', concat_ws(' ', pg_temp.got(_b, 150, 'USD', 6), pg_temp.got(_b, 135, 'USD', 6), pg_temp.state(_b), pg_temp.accepts(_b)), 'ok ok lowered short ok');
  PERFORM pg_temp.is('والسجلّ يقول إنه عاد', (SELECT string_agg(e->>'action', ' ') FROM jsonb_array_elements(pg_temp.as_user('plain', format('transfer_batch_log(%L)', _b))->'rows') e WHERE e->>'action' LIKE 'received%'),
    'received received_accept received_again received_accept_back received_again received_accept_back received received received_accept_back received received received_accept');
  -- قُبل وقد أخذت الأولى خمسين: هي وحدها ما رآه من قبِل.
  PERFORM pg_temp.is('أخذت الأولى خمسين، وقُبلت', concat_ws(' ', pg_temp.gave(_d[1], 50), pg_temp.accepts(_b), pg_temp.shown(_b)), 'ok over ok 50.00 | 42.50 | 42.50');
  PERFORM pg_temp.is('زادت الثانية خطأً ثم صُحّحت: القبول قائم', concat_ws(' ', pg_temp.gave(_d[2], 48), pg_temp.gave(_d[2], 42.5), pg_temp.state(_b)), 'ok over ok accepted');
  PERFORM pg_temp.is('وزيادةٌ لم يرها لا يغطّيها قبولُه', concat_ws(' ', pg_temp.gave(_d[2], 48), pg_temp.gave(_d[1], 52), pg_temp.gave(_d[2], 41), pg_temp.state(_b), pg_temp.admin_sees(_b)->'asks'->>'why', pg_temp.admin_sees(_b)->'asks'->>'same'), 'ok over ok over ok over short over true');
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('ويُقال لمن يقبل في الساعة التالية', pg_temp.told(_b, 'transfer_accept_over'), 'approver2 decider officer plain proposer');
  RAISE NOTICE 'PASS TF-17 خطأٌ صُحّح لا يكلّف قبولاً ثانياً، ولا خبراً لم يعد صحيحاً';
END $$;
ROLLBACK TO tf;

-- TF-18 جهةٌ تعيد كتابة المبلغ: خبرٌ واحد في الساعة، والتالي بآخر مبلغٍ كُتب.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-18'); _to UUID := (SELECT id FROM pg_temp.tw_people WHERE name = 'plain'); _n INT;
BEGIN
  FOR _i IN 1..6 LOOP PERFORM pg_temp.got(_b, 90 + _i); END LOOP;
  PERFORM public.delivery_overdue_alerts_tick();
  SELECT count(*) INTO _n FROM public.notifications WHERE user_id = _to AND entity_id = _b;
  PERFORM pg_temp.is('ستّة مبالغ في دقائق', _n || ' ' || (SELECT body LIKE '%وصل الجهة 91 $%' FROM public.notifications WHERE user_id = _to AND entity_id = _b LIMIT 1), '1 true');
  UPDATE public.transfer_batches SET received_told_at = now() - interval '1 hour' WHERE id = _b;
  FOR _i IN 1..2 LOOP PERFORM public.delivery_overdue_alerts_tick(); END LOOP;
  SELECT count(*) INTO _n FROM public.notifications WHERE user_id = _to AND entity_id = _b;
  PERFORM pg_temp.is('وبعد ساعةٍ خبرٌ واحد بالأخير', _n || ' ' || (SELECT count(*) FROM public.notifications WHERE user_id = _to AND entity_id = _b AND body LIKE '%وصل الجهة 96 $%'), '2 1');
  RAISE NOTICE 'PASS TF-18 مبلغٌ يُعاد كتابته لا يملأ صندوق المديرين';
END $$;
ROLLBACK TO tf;

-- TF-19 سُلّم المال ورُدّت صورته: لا يُكتب أنه عاد، فتُرسل دفعةٌ أخذتها أسرتها. حتى يُصوَّر من جديد، أو تقول الجهة إنه لم يُسلَّم.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-19'); _d UUID[] := pg_temp.rows_of(_b); _back TEXT;
BEGIN
  _back := format('transfer_return_propose(%L, %L, %L, 50, %L)', _d[1], public.transfer_today(), 'BACK-19', 'قيل إنه عاد');
  PERFORM pg_temp.is('سُلّمت خمسون ورُدّت صورتها', concat_ws(' ', pg_temp.got(_b, 100, 'USD', 5), pg_temp.gave(_d[1], 50, 'USD', 3), pg_temp.blurred(_d[1]), pg_temp.fact(_d[1])), 'ok ok ok [] 50.00');
  PERFORM pg_temp.want('فلا يُكتب أنها عادت', 'approver', _back, 'handover_marked');
  PERFORM pg_temp.is('ولا يُدعى إليها من يقرّر نقصاً', pg_temp.code('approver', format('transfer_shortfall_propose(%L, %L)', _d[1], 'لن يعود')) || ' ' || pg_temp.turns(_b), 'bad_state - - -');
  PERFORM pg_temp.is('قالت الجهة إنها لم تُسلَّم', pg_temp.code('owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[1], 'family_unreachable')), 'ok');
  PERFORM pg_temp.want('فتُكتب عائدة', 'approver', _back, 'ok');
  RAISE NOTICE 'PASS TF-19 ما سُلّم ورُدّت صورته لا يُكتب أنه عاد';
END $$;
ROLLBACK TO tf;

-- TF-20 ملفّ التحويلات: يومُ المبلغ كلّه آخرُ يومٍ سُلّم فيه، لا يومُ ما كُتب آخراً. وبجانبه كلّ تسليمٍ بيومه ومبلغه ومن أكّده.
DO $$
DECLARE _b UUID := pg_temp.batch(1, 50, 'WIRE-20'); _d UUID[] := pg_temp.rows_of(_b); _t DATE := public.transfer_today(); _r JSONB;
BEGIN
  PERFORM pg_temp.is('سُلّمت 15 قبل يومين، ثم كُتبت 35 سُلّمت قبل ستّة', concat_ws(' ', pg_temp.got(_b, 50, 'USD', 8), pg_temp.gave(_d[1], 15, 'USD', 2), pg_temp.again(_d[1], 35, 'USD', 6), pg_temp.opened(_d[1]), pg_temp.confirms(_d[1])), 'ok ok ok 1 ok closed');
  _r := (SELECT x FROM jsonb_array_elements(pg_temp.as_user('plain', format('admin_transfer_export(%L, %L, %L)', 'LK', _t - 60, _t))->'rows') x WHERE x->>'batch_no' = (SELECT batch_no FROM public.transfer_batches WHERE id = _b));
  PERFORM pg_temp.is('اليوم والمبلغ', _r->>'handed_on' || ' ' || (_r->>'handed_amount'), (_t - 2) || ' 50.00');
  PERFORM pg_temp.is('ولكلّ تسليمٍ يومُه', _r->>'handed_parts', format('%s 35.00 t•••@example.test; %s 15.00 t•••@example.test', _t - 6, _t - 2));
  RAISE NOTICE 'PASS TF-20 في الملفّ يومُ التسليم الأخير، وكلّ تسليمٍ بيومه';
END $$;
ROLLBACK TO tf;

-- TF-21 طفلٌ لم يعد عند الجهة: لا تُنتظر أسرتُه، فيُدعى من يسجّل ما عاد من نصيبه أو نقصه، لا من لا زرّ له فيه. ثم من يؤكّد ذلك.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-21'); _d UUID[] := pg_temp.rows_of(_b); _j JSONB;
BEGIN
  PERFORM pg_temp.is('أخذ الأوّل ثلاثين', concat_ws(' ', pg_temp.got(_b, 100, 'USD', 5), pg_temp.gave(_d[1], 30, 'USD', 4)), 'ok ok');
  PERFORM pg_temp.want('غادر الأوّل بعدها', 'owner', format('org_rest_problem(%L, %L)', _d[1], 'child_left'), 'ok');
  PERFORM pg_temp.want('وغادر الثاني', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'child_left'), 'ok');
  PERFORM pg_temp.is('ما أخذه الأوّل يُؤكَّد أوّلاً', pg_temp.turns(_b) || ' ' || pg_temp.confirms(_d[1]), '- confirm - ok');
  PERFORM pg_temp.is('ثم يُدعى المعتمِد وحده', pg_temp.turns(_b), '- - gap');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d[2], public.transfer_today(), 'LEFT-21', 'غادر وأعادت الجهة نصيبه'));
  PERFORM pg_temp.is('سجّل ما عاد: يُدعى من يؤكّده', pg_temp.turns(_b), '- confirm -');
  PERFORM pg_temp.want('رآه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('وبقي باقي الأوّل', pg_temp.turns(_b), '- - gap');
  _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L, 20)', _d[1], 'أُنفق قبل أن يُعلم'));
  PERFORM pg_temp.want('قرّره غيرُه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'تتحمّله الندوة'), 'ok');
  PERFORM pg_temp.is('وأُغلق', pg_temp.turns(_b) || ' ' || pg_temp.closed(_b), '- - - true');
  RAISE NOTICE 'PASS TF-21 من غادر لا يُنتظر، ويُدعى من يسجّل ما عاد من نصيبه';
END $$;
ROLLBACK TO tf;

-- TF-22 رُدّت صورةُ ما أخذته الأسرة ثم قالت الجهة إنه لم يُسلَّم: لم يبقَ لها «باقٍ» يُقال عنه شيء، بل نصيبُها كلُّه. فلا يُغلق التحويل وعند الجهة سنتٌ
-- لا يسمّيه أحد، ولا تُرسل دفعةُ الطفل من جديد قبل أن يُحسم.
DO $$
DECLARE _d UUID[]; _b UUID := pg_temp.batch(3, 50, 'WIRE-22'); _r UUID; _back TEXT := 'transfer_return_propose(%L, %L, %L, %s, %L)';
BEGIN
  _d := pg_temp.rows_of(_b);
  PERFORM pg_temp.is('أخذت أسرتان، وعشرين من الثالث', concat_ws(' ', pg_temp.got(_b, 135, 'USD', 6), pg_temp.accepts(_b), pg_temp.gave(_d[1], 45), pg_temp.gave(_d[2], 45),
    pg_temp.confirms(_d[1]), pg_temp.confirms(_d[2]), pg_temp.gave(_d[3], 20)), 'ok short ok ok ok ok ok ok');
  PERFORM pg_temp.want('تعذّر الباقي', 'owner', format('org_rest_problem(%L, %L)', _d[3], 'family_unreachable'), 'ok');
  PERFORM pg_temp.is('رُدّت الصورة', pg_temp.blurred(_d[3]), 'ok');
  PERFORM pg_temp.is('تُصوّرها الجهة، ولا يُدعى أحدٌ غيرها', pg_temp.turns(_b), '- - -');
  PERFORM pg_temp.want('ثم قالت: لم يُسلَّم', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[3], 'family_unreachable'), 'ok');
  PERFORM pg_temp.is('لا باقي لمن لم تأخذ', (SELECT concat_ws(' ', status, COALESCE(handed_amount::text, 'لا تسليم'), COALESCE(rest_state, 'لا باقي'), handover_problem) FROM public.disbursements WHERE id = _d[3]), 'transferred لا تسليم لا باقي family_unreachable');
  PERFORM pg_temp.is('يُسأل المؤكِّد: تُنتظر؟', pg_temp.turns(_b), '- confirm -');
  _r := (pg_temp.as_user('approver', format(_back, _d[3], public.transfer_today(), 'BACK-22', 44, 'لم تُوجد الأسرة'))->>'id')::uuid;
  PERFORM pg_temp.want('عاد أربعةٌ وأربعون', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('بقي عند الجهة دولار: لا يُغلق، ولا تُرسل الدفعة من جديد', pg_temp.closed(_b) || ' ' || (SELECT released_at IS NULL FROM public.transfer_batch_lines WHERE disbursement_id = _d[3]), 'false true');
  PERFORM pg_temp.is('ويُدعى من يحسمه', pg_temp.turns(_b), '- - gap');
  _r := (pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L, 1)', _d[3], 'رسم البنك'))->>'id')::uuid;
  PERFORM pg_temp.want('تتحمّله الندوة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _r, 'اتفقنا'), 'ok');
  PERFORM pg_temp.is('ثم يُغلق وتعود الدفعة', pg_temp.closed(_b) || ' ' || (SELECT released_at IS NULL FROM public.transfer_batch_lines WHERE disbursement_id = _d[3]) || ' ' || pg_temp.turns(_b), 'true false - - -');
  RAISE NOTICE 'PASS TF-22 تسليمٌ سُحب بعد ردّ صورته لا يترك باقياً، ولا يُغلق التحويل على سنتٍ بلا اسم';
END $$;
ROLLBACK TO tf;

-- TF-23 عاد معظمُ باقي أسرةٍ أخذت بعض نصيبها: ما بقي ينقص، لا تُنتظر به أسرة. فيُدعى من يسجّل نقصه بمبلغه، لا من يقبل انتظاراً.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-23', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]);
BEGIN
  PERFORM pg_temp.gives_back(_d[3], 24, 'REST-23');
  PERFORM pg_temp.is('يُدعى المعتمِد لا المؤكِّد', pg_temp.turns(_b), '- - gap');
  PERFORM pg_temp.is('والسطر ينقصه دولار', pg_temp.steps(_b), 'done | done | gap 1.00');
  PERFORM pg_temp.want('ولا تُنتظر أسرةٌ بما نقص', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة'), 'bad_state');
  PERFORM pg_temp.want('وتتحمّله الندوة', 'approver', format('transfer_shortfall_propose(%L, %L, 1)', _d[3], 'رسم البنك'), 'ok');
  PERFORM pg_temp.is('ثم يُدعى من يقرّره', pg_temp.turns(_b) || ' ' || pg_temp.steps(_b), '- confirm - done | done | decide 1.00');
  RAISE NOTICE 'PASS TF-23 باقٍ عاد معظمُه ينقص ولا يُنتظر';
END $$;
ROLLBACK TO tf;

-- وتُنتظر أسرةٌ بباقيها ثم يعود بعضُه: ما بقي لم يعد يُنتظر، فيُفتح التحويل ويُدعى من يسمّيه.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-23B', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]);
BEGIN
  PERFORM pg_temp.want('تُنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة شهراً'), 'ok');
  PERFORM pg_temp.is('أُغلق', pg_temp.closed(_b) || ' ' || pg_temp.steps(_b), 'true done | done | waits 25.00');
  PERFORM pg_temp.gives_back(_d[3], 24, 'REST-23B');
  PERFORM pg_temp.is('فُتح على دولارٍ ينقص', pg_temp.closed(_b) || ' ' || pg_temp.steps(_b) || ' ' || pg_temp.turns(_b), 'false done | done | gap 1.00 - - gap');
  RAISE NOTICE 'PASS TF-23ب باقٍ يُنتظر وعاد بعضُه لا يُخفي ما نقص';
END $$;
ROLLBACK TO tf;

-- TF-24 رُدّت صورةُ تسليمٍ لاحق: الجهة وحدها تُصوّرها، ولا يُدعى المؤكِّد، ولا يُردّ ما سبقه بدلاً منه ولا يُؤكَّد، فيضيع مبلغُ اللاحق.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-24', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _e UUID[]; _c UUID;
BEGIN
  PERFORM pg_temp.is('وُجدت يوماً فأخذت عشرة، ثم غابت', concat_ws(' ', pg_temp.again(_d[3], 10), pg_temp.code('owner', format('org_rest_problem(%L, %L)', _d[3], 'family_unreachable')), pg_temp.blurred(_d[3])), 'ok ok ok');
  PERFORM pg_temp.is('تنتظر صورة العشرة، ولا يُدعى أحدٌ من الإدارة', pg_temp.turns(_b) || ' ' || pg_temp.steps(_b), '- - - done | done | photo 10.00');
  PERFORM pg_temp.want('ولا يُقبل انتظارُ باقيها قبلها', 'confirmer', format('transfer_family_wait(%L, %L)', _d[3], 'سافرت الأسرة'), 'handover_marked');
  PERFORM pg_temp.is('صُوّرت: يُدعى المؤكِّد إليها أوّلاً', pg_temp.again(_d[3], 10) || ' ' || pg_temp.turns(_b) || ' ' || pg_temp.steps(_b), 'ok - confirm - done | done | check 30.00');
  PERFORM pg_temp.is('ثم إلى باقيها', pg_temp.confirms(_d[3]) || ' ' || pg_temp.steps(_b), 'ok done | done | absent 15.00');
  -- وتسليمان لم يُؤكَّدا، رُدّت صورة الثاني.
  _c := pg_temp.batch(1, 50, 'WIRE-24C'); _e := pg_temp.rows_of(_c);
  PERFORM pg_temp.is('ثلاثون ثم عشرون رُدّت صورتها', concat_ws(' ', pg_temp.got(_c, 50, 'USD', 5), pg_temp.gave(_e[1], 30, 'USD', 4), pg_temp.again(_e[1], 20, 'USD', 3), pg_temp.blurred(_e[1])), 'ok ok ok ok');
  PERFORM pg_temp.is('ولا يُردّ ما سبقها ولا يُؤكَّد', pg_temp.blurred(_e[1]) || ' ' || pg_temp.confirms(_e[1]) || ' ' || pg_temp.fact(_e[1]) || ' ' || pg_temp.steps(_c), 'handover_missing handover_missing 30.00 4 [] 50.00 photo 20.00');
  RAISE NOTICE 'PASS TF-24 صورةٌ رُدّت تنتظرها الجهة وحدها، ولا يضيع مبلغُها';
END $$;
ROLLBACK TO tf;

-- TF-25 غادر الطفل وأسرتُه تُنتظر، بنصيبها كلّه أو بباقيه، والتحويل مغلق: يُفتح، ويُدعى المعتمِد، ولا يُذكَّر أحدٌ بأنه «يُنتظر».
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-25'); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('أخذ الأوّل نصيبه، والثاني تُنتظر أسرتُه', concat_ws(' ', pg_temp.got(_b, 100, 'USD', 5), pg_temp.gave(_d[1], 50), pg_temp.confirms(_d[1]), pg_temp.code('owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'family_unreachable')),
    pg_temp.code('confirmer', format('transfer_family_wait(%L, %L)', _d[2], 'سافرت الأسرة شهراً')), pg_temp.closed(_b), pg_temp.steps(_b)), 'ok ok ok ok ok t done | waits 50.00');
  PERFORM pg_temp.want('ثم غادر الجهة', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'child_left'), 'ok');
  PERFORM pg_temp.is('فُتح، ويُدعى من يسجّل ما عاد', concat_ws(' ', pg_temp.closed(_b), pg_temp.turns(_b), pg_temp.steps(_b)), 'f - - gap done | left 50.00');
  PERFORM pg_temp.gives_back(_d[2], 50, 'BACK-25');
  PERFORM pg_temp.is('وأُغلق', pg_temp.closed(_b) || ' ' || pg_temp.turns(_b), 'true - - -');
  RAISE NOTICE 'PASS TF-25 من غادر وأسرتُه تُنتظر يُدعى إلى نصيبه من يحسمه';
END $$;
ROLLBACK TO tf;

-- وباقي من أخذ بعض نصيبه.
DO $$
DECLARE _e UUID[] := pg_temp.left_us('WIRE-25C', 3); _c UUID := (SELECT batch_id FROM public.disbursements WHERE id = _e[1]);
BEGIN
  PERFORM pg_temp.want('يُنتظر الباقي', 'confirmer', format('transfer_family_wait(%L, %L)', _e[3], 'سافرت الأسرة شهراً'), 'ok');
  UPDATE public.disbursements SET waiting_at = now() - make_interval(days => public.family_wait_days() + 1) WHERE id = _e[3];
  PERFORM pg_temp.want('ثم غادر الطفل', 'owner', format('org_rest_problem(%L, %L)', _e[3], 'child_left'), 'ok');
  PERFORM pg_temp.is('فُتح، ويُدعى إلى باقيه', concat_ws(' ', pg_temp.closed(_c), pg_temp.turns(_c), pg_temp.steps(_c)), 'f - - gap done | done | left 25.00');
  PERFORM public.delivery_overdue_alerts_tick();
  PERFORM pg_temp.is('ولا يُقال إن أسرته تُنتظر', pg_temp.told(_c, 'transfer_family_waiting'), '-');
  -- عاد باقيه وأُغلق، ثم وصل من مال التحويل شيءٌ بعده: يُدعى المعتمِد إلى نصيبه منه، ولا يُطلب من الجهة أن تسلّم من غادرها.
  PERFORM pg_temp.gives_back(_e[3], 25, 'BACK-25C');
  PERFORM pg_temp.is('عاد باقيه وأُغلق، ثم وصل مالٌ تأخّر', concat_ws(' ', pg_temp.closed(_c), pg_temp.code('owner', format('org_batch_late(%L, %L, 15)', _c, public.transfer_today())), pg_temp.accepts(_c)), 't ok ok');
  PERFORM pg_temp.is('والمعتمِد يُدعى إليه', concat_ws(' ', pg_temp.closed(_c), pg_temp.turns(_c), split_part(pg_temp.steps(_c), ' | ', 3)), 'f - - gap left 5.00');
  RAISE NOTICE 'PASS TF-25ب وباقي من أخذ بعض نصيبه';
END $$;
ROLLBACK TO tf;

-- TF-26 طفلان ينقص كلٌّ منهما بغير ما ينقص الآخر: عاد الأوّل قبل أن يصل المال وضاع منه عشرة، وعاد الثاني بعد وصوله وضاع منه دولار. كلُّ مبلغٍ على سطره هو ما يُقبل.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-26'); _d UUID[] := pg_temp.rows_of(_b); _q JSONB;
BEGIN
  PERFORM pg_temp.gives_back(_d[1], 40, 'EARLY-26');
  PERFORM pg_temp.is('وصل نصيب الثاني ولم يُسلَّم', concat_ws(' ', pg_temp.got(_b, 50, 'USD', 5), pg_temp.code('owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'family_unreachable'))), 'ok ok');
  PERFORM pg_temp.gives_back(_d[2], 49, 'LATE-26');
  FOR _q IN SELECT l->'row' FROM jsonb_array_elements(pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b))->'lines') l ORDER BY (l->>'line_no')::int LOOP
    PERFORM pg_temp.want('مبلغُ السطر على الشاشة ' || (_q->>'ask'), 'approver', format('transfer_shortfall_propose(%L, %L, %L)', _q->>'id', 'رسمٌ أخذه البنك', _q->>'ask'), 'ok');
  END LOOP;
  PERFORM pg_temp.is('عشرةٌ ودولار', (SELECT string_agg(r.amount::numeric(9, 2) || ' ' || r.currency || ' ' || r.before_receipt, ' | ' ORDER BY r.amount DESC) FROM public.transfer_returns r WHERE r.batch_id = _b AND r.kind = 'shortfall'), '10.00 USD true | 1.00 USD false');
  RAISE NOTICE 'PASS TF-26 لكلّ سطرٍ نقصُه، لا نقصُ غيره';
END $$;
ROLLBACK TO tf;

-- TF-27 دينارٌ بثلاث خانات عاد قبل أن يصل: المبلغ على الشاشة كما هو عند الخادم، لا مقرَّباً إلى خانتين فيُرفض.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-27', 'KWD'); _d UUID[] := pg_temp.rows_of(_b); _j JSONB;
BEGIN
  PERFORM pg_temp.gives_back(_d[1], 48.875, 'EARLY-27');
  PERFORM pg_temp.is('وصل نصيب الثاني كلُّه وسُلّم', concat_ws(' ', pg_temp.got(_b, 50, 'KWD', 5), pg_temp.gave(_d[2], 50, 'KWD'), pg_temp.confirms(_d[2]), pg_temp.turns(_b)), 'ok ok ok - - gap');
  _j := pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('ينقص دينارٌ وثُمن', concat_ws(' ', _j->'account'->'back'->>'amount', _j->'account'->'back'->>'currency', (SELECT l->'row'->>'ask' FROM jsonb_array_elements(_j->'lines') l WHERE l->'row'->>'id' = _d[1]::text)), '1.125 KWD 1.125');
  PERFORM pg_temp.want('ويُسجَّل عائداً بما على الشاشة', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L, %L)', _b, public.transfer_today(), 'REST-27', 'أعاد البنك الباقي', _j->'account'->'back'->>'amount'), 'ok');
  RAISE NOTICE 'PASS TF-27 ثلاث خاناتٍ تُعرض كما تُحسب';
END $$;
ROLLBACK TO tf;

-- TF-28 باقي نصيبٍ عاد إلى حسابنا وقد أخذت أسرتُه بعضه: ليس ضائعاً. له اسمُه في مكان الدفعة وفي ما على الندوة، ويُقال للمديرين مرّة. ولو سُلّم للأسرة بعده ما بقي.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-28', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _n INT;
        _owed TEXT := 'SELECT concat_ws('' '', o.lost::numeric(9,2), o.rest_back::numeric(9,2), (o.children + o.promised + o.outside + o.rest_back - b.undisbursed - o.fees - o.refunds - o.lost)::numeric(9,2)) FROM public.sponsorship_owed() o JOIN public.sponsorship_balance() b USING (currency) WHERE currency = ''USD''';
BEGIN
  PERFORM pg_temp.gives_back(_d[3], 24, 'REST-28');
  EXECUTE _owed INTO STRICT _owed;
  PERFORM pg_temp.is('لا شيء ضائع، وأربعةٌ وعشرون عادت', _owed, '0.00 24.00 0.00');
  PERFORM pg_temp.is('وفي مكان دفعته', pg_temp.money(_d[3]), '20.00 1.00 5.00 24.00 24.00');
  PERFORM public.transfer_unbatched_alerts_tick(); PERFORM public.transfer_unbatched_alerts_tick();
  SELECT count(*) INTO _n FROM public.notifications n JOIN pg_temp.tw_people w ON w.id = n.user_id WHERE n.entity = 'transfer_rest_back' AND w.name = 'plain';
  PERFORM pg_temp.is('خبرٌ واحد', _n::text, '1');
  PERFORM pg_temp.is('والسجلُّ لا يعدّ الخبر خطوة', (SELECT count(*) FROM jsonb_array_elements(pg_temp.as_user('plain', format('transfer_batch_log(%L)', _b))->'rows') q WHERE q->>'action' = 'rest_back_alert')::text, '0');
  PERFORM pg_temp.is('ووُجدت الأسرة فأخذت الدولار', pg_temp.again(_d[3], 1), 'ok');
  PERFORM pg_temp.is('والاسمُ باقٍ قبل أن يُؤكَّد', (SELECT concat_ws(' ', round(p.received, 2), round(p.lost, 2), round(p.rest_back, 2)) FROM public.payment_places() p
    WHERE p.source_id = (SELECT payment_id FROM public.disbursements WHERE id = _d[3])), '21.00 5.00 24.00');
  PERFORM pg_temp.is('وبعده', pg_temp.confirms(_d[3]) || ' ' || pg_temp.money(_d[3]), 'ok closed 21.00 0.00 5.00 24.00 24.00');
  RAISE NOTICE 'PASS TF-28 باقٍ عاد له اسمُه، ولا يُعدّ ضائعاً';
END $$;
ROLLBACK TO tf;

-- TF-29 ملفّ التحويلات: لكلّ عائدٍ يومُه ومبلغُه ورقمُه في كشف البنك، ولو عاد باقي النصيب مرّتين والصفّ مُسلَّم.
DO $$
DECLARE _d UUID[] := pg_temp.left_us('WIRE-29', 3); _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _d[1]); _t DATE := public.transfer_today(); _r JSONB;
BEGIN
  PERFORM pg_temp.gives_back(_d[3], 20, 'REST-29A', 1); PERFORM pg_temp.gives_back(_d[3], 5, 'REST-29B');
  SELECT x INTO _r FROM jsonb_array_elements(pg_temp.as_user('plain', format('admin_transfer_export(%L, %L, %L)', 'LK', _t - 60, _t))->'rows') x WHERE (x->>'returned_amount')::numeric > 0;
  PERFORM pg_temp.is('يومُ آخرهما ورقماهما ومجموعُهما', concat_ws(' ', _r->>'status', _r->>'returned_on', _r->>'returned_ref', _r->>'returned_amount', _r->>'returned_currency'), format('delivered %s REST-29A; REST-29B 25.00 USD', _t));
  PERFORM pg_temp.is('وكلٌّ بيومه', _r->>'returned_parts', format('%s 20.00 REST-29A; %s 5.00 REST-29B', _t - 1, _t));
  RAISE NOTICE 'PASS TF-29 العائد في الملفّ بيومه ورقمه';
END $$;
ROLLBACK TO tf;

-- TF-30 أبوابٌ مجاورة: صورةٌ رُدّت لأسرةٍ تُنتظر ثم سُحب تسليمها تبقى تُنتظر، وما زاد لأسرةٍ سُلّم لها لا يعود بلا اسمها، وتسليمٌ سبق ثم غادر الطفل يُدعى إلى باقيه.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-30'); _d UUID[] := pg_temp.rows_of(_b); _x TEXT := format('transfer_remainder_propose(%L, %L, %L, %L)', _b, public.transfer_today(), 'REST-30', 'أعادت الجهة الباقي');
BEGIN
  PERFORM pg_temp.is('الثاني تُنتظر أسرتُه', concat_ws(' ', pg_temp.got(_b, 60, 'USD', 6), pg_temp.accepts(_b), pg_temp.gave(_d[1], 30), pg_temp.confirms(_d[1]), pg_temp.code('owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[2], 'family_unreachable')),
    pg_temp.code('confirmer', format('transfer_family_wait(%L, %L)', _d[2], 'سافرت الأسرة شهراً'))), 'ok short ok ok ok ok ok');
  PERFORM pg_temp.is('سُلّم له ثم رُدّت صورتُه ثم سُحب', concat_ws(' ', pg_temp.gave(_d[2], 20), pg_temp.code('owner', format('org_rest_problem(%L, %L)', _d[2], 'family_unreachable')), pg_temp.blurred(_d[2]), pg_temp.code('owner', format('org_undo_handover(%L)', _d[2])), pg_temp.steps(_b), pg_temp.closed(_b)), 'ok ok ok ok done | waits 30.00 t');
  PERFORM pg_temp.is('ووصل الباقي: زاد للأوّل عشرون', concat_ws(' ', pg_temp.code('owner', format('org_batch_late(%L, %L, 40)', _b, public.transfer_today())), pg_temp.accepts(_b), pg_temp.steps(_b)), 'ok ok hand 20.00 | waits 50.00');
  PERFORM pg_temp.want('ولا تعود العشرون بلا اسم أسرته', 'approver', _x, 'rows_open');
  PERFORM pg_temp.is('أخذ منها خمسةً ثم غادر الطفل من باب «تعذّر التسليم»', concat_ws(' ', pg_temp.again(_d[1], 5), pg_temp.code('owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d[1], 'child_left')), pg_temp.steps(_b), pg_temp.turns(_b)), 'ok ok left 20.00 | waits 50.00 - - gap');
  PERFORM pg_temp.gives_back(_d[1], 20, 'REST-30');
  PERFORM pg_temp.is('وأُغلق باسمها', pg_temp.closed(_b) || ' ' || pg_temp.money(_d[1]), 'true 30.00 0.00 0.00 20.00 20.00');
  RAISE NOTICE 'PASS TF-30 أبوابٌ مجاورة';
END $$;
ROLLBACK TO tf;

-- TF-31 نصيبٌ عاد بثلاث خانات، ثم أنقصت الجهة ما وصل فصار ما عاد أكثر من نصيبه: لا يُطلب من التقريب فلسٌ لا وجود له، ولا يبقى التحويل مفتوحاً به.
DO $$
DECLARE _b UUID := pg_temp.batch(2, 50, 'WIRE-31', 'KWD'); _d UUID[] := pg_temp.rows_of(_b);
BEGIN
  PERFORM pg_temp.is('وصل أقلّ وقُبل، وعاد بعضُ نصيب الأوّل', concat_ws(' ', pg_temp.got(_b, 45, 'KWD', 5), pg_temp.accepts(_b)), 'ok short ok');
  PERFORM pg_temp.gives_back(_d[1], 14.125, 'BACK-31');
  PERFORM pg_temp.is('وأُنقص وقُبل', concat_ws(' ', pg_temp.got(_b, 20, 'KWD', 5), pg_temp.accepts(_b)), 'ok lowered ok');
  PERFORM pg_temp.is('ما عاد هو نصيبُه، ولا شيء ينقص', (SELECT concat_ws(' ', q.step, q.due, COALESCE(q.rest, 0)::float, q.leftover::float) FROM public.transfer_rows(_b) q WHERE q.id = _d[1]), 'done 14.125 0 0');
  PERFORM pg_temp.is('والثاني يأخذ الباقي فيُغلق', concat_ws(' ', pg_temp.gave(_d[2], 5.87, 'KWD'), pg_temp.confirms(_d[2]), pg_temp.turns(_b)), 'ok ok closed - - -');
  RAISE NOTICE 'PASS TF-31 لا فلسَ من التقريب يُطلب من أحد';
END $$;
ROLLBACK TO tf;

-- TF-32 كفالةٌ انتهت وفيها شهرٌ لم يُرسل، ثم اعتُمد صرفُ بعضه من سجلّ الدعم: السؤال المفتوح ينقص في لحظته، ويُغلق إذا لم يبقَ منه شيء.
DO $$
DECLARE _set UUID := pg_temp.open_a('wamy_bears', (pg_temp.last_month() + interval '2 months')::date); _p UUID := pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', public.transfer_today(), NULL, 'fake');
  _s UUID := (SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _p);
  _ask TEXT := format('SELECT string_agg(concat_ws(%L, status, amount), %L) FROM public.money_issues WHERE sponsorship_id = %L AND kind = %L', ' ', ' | ', _s, 'charge_held_month'); _said TEXT; _j JSONB;
BEGIN
  UPDATE public.sponsorships SET end_reason = 'admin' WHERE id = _s;
  EXECUTE _ask INTO _said; PERFORM pg_temp.is('سُئل عن الشهر كلّه', _said, 'open 50.00');
  FOR _i IN 1..2 LOOP
    _j := pg_temp.as_user('officer', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)', 'sponsorship', _s, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', CASE _i WHEN 1 THEN 20 ELSE 30 END, 'USD', public.transfer_today()));
    PERFORM pg_temp.want('اعتُمد الصرف', 'plain', format('admin_fund_allocation_approve(%L, %L)', _j->>'id', 'رأيت كشف المكتب'), 'ok');
    EXECUTE _ask INTO _said; PERFORM pg_temp.is('والسؤال بما بقي', split_part(_said, ' ', 1) || ' ' || CASE _i WHEN 1 THEN _said ELSE '' END, CASE _i WHEN 1 THEN 'open open 30.00' ELSE 'resolved ' END);
  END LOOP;
  RAISE NOTICE 'PASS TF-32 السؤال عن الشهر المحتجز يتبع ما صُرف منه';
END $$;
ROLLBACK TO tf;

-- TF-33 ما أُغلق لا يُحسب ثانيةً مع كلّ قراءةٍ لـ«اليوم»: كلُّ تحويلٍ أُغلق يبقى إلى الأبد، فتطول القراءة معه.
DO $$
DECLARE _b UUID := pg_temp.batch(1, 50, 'WIRE-33'); _d UUID[] := pg_temp.rows_of(_b); _n BIGINT;
BEGIN
  PERFORM pg_temp.is('أُغلق', concat_ws(' ', pg_temp.got(_b, 50, 'USD', 5), pg_temp.gave(_d[1], 50), pg_temp.confirms(_d[1]), pg_temp.closed(_b)), 'ok ok ok closed t');
  SET LOCAL track_functions = 'all';
  _n := COALESCE(pg_stat_get_xact_function_calls('public.transfer_rows(uuid)'::regprocedure), 0);
  PERFORM pg_temp.as_user('approver', 'transfer_turns()'); PERFORM pg_temp.as_user('confirmer', 'transfer_turns()');
  PERFORM pg_temp.is('ولا يُحسب سطراً سطراً', (COALESCE(pg_stat_get_xact_function_calls('public.transfer_rows(uuid)'::regprocedure), 0) - _n)::text, '0');
  RAISE NOTICE 'PASS TF-33 ما أُغلق لا يُثقل قراءة الأدوار';
END $$;
ROLLBACK TO tf;

-- TF-12 تحويلٌ بخمسمئة سطر: القاعدة نفسها لا تُحسب مرّةً لكلّ سطر، فلا تطول شاشةٌ على جهةٍ ولا على مدير، قبل القبول وبعده.
DO $$
DECLARE _b UUID; _d UUID[]; _t TIMESTAMPTZ; _ms NUMERIC; _r RECORD; _all TEXT := '';
BEGIN
  INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
  SELECT md5('big' || n)::uuid, 'BIG-' || n, 'طفل ' || n, pg_temp.org_a(), 'سريلانكا', 'LK', 200, 'USD', 'approved', now() FROM generate_series(1, 500) n;
  FOR n IN 1..500 LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(md5('big' || n)::uuid, 50, 'USD', pg_temp.last_month(), NULL, 'fake')); END LOOP;
  _b := pg_temp.send('WIRE-BIG'); SELECT array_agg(l.disbursement_id ORDER BY l.line_no) INTO _d FROM public.transfer_batch_lines l WHERE l.batch_id = _b;
  PERFORM pg_temp.is('وصل أقلّ', pg_temp.got(_b, 24000), 'ok short');
  FOR n IN 1..60 LOOP PERFORM pg_temp.is('سُلّم', pg_temp.gave(_d[n], 40), 'ok short'); END LOOP;
  FOR _r IN SELECT * FROM (VALUES (1, 'قبل القبول'), (2, 'بعده')) k(n, at) CROSS JOIN (VALUES ('الجهة', 'owner', 'org_transfer_batches()'), ('التحويل', 'plain', format('transfer_batch_screen(%L)', _b)),
      ('دور المؤكِّد', 'confirmer', 'transfer_turns()'), ('دور المعتمِد', 'approver', 'transfer_turns()')) v(what, who, q) ORDER BY k.n LOOP
    IF _r.n = 2 AND pg_temp.state(_b) = 'short' THEN PERFORM pg_temp.is('القبول', pg_temp.accepts(_b), 'ok'); END IF;
    -- أسرعُ ثلاث قراءات: لحظةُ زحامٍ على الجهاز تُبطئ واحدة، وقاعدةٌ تُحسب لكلّ سطر تُبطئها كلّها.
    _ms := NULL;
    FOR _i IN 1..3 LOOP
      _t := clock_timestamp(); PERFORM pg_temp.as_user(_r.who, _r.q); _ms := LEAST(_ms, round(extract(epoch FROM clock_timestamp() - _t) * 1000));
    END LOOP;
    _all := _all || ' ' || _r.what || ' ' || _r.at || ' ' || _ms || ' م.ث،';
    IF _ms > 700 THEN RAISE EXCEPTION 'FAIL — TF-12: % % في % ملّي ثانية، والحدّ 700', _r.what, _r.at, _ms; END IF;
  END LOOP;
  RAISE NOTICE 'PASS TF-12 خمسمئة سطرٍ تُقرأ مرّةً واحدة:%', rtrim(_all, '،');
END $$;
ROLLBACK;
