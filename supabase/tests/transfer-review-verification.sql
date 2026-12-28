-- ما كشفته مراجعة مسار التحويل — إثبات: لكلّ ثغرةٍ وُجدت فيه اختبارٌ يسقط على ما كان قبلها.
-- كلّ مقطعٍ عالَمٌ وحده: يبدأ من نقطة الحفظ وينتهي إليها، فيُشغَّل منفرداً كما يُشغَّل مع غيره.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE TEMP TABLE tb (k TEXT PRIMARY KEY, id UUID, t TEXT);
GRANT ALL ON tb TO PUBLIC;
CREATE FUNCTION pg_temp.v(_k TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tb WHERE k = _k $$;
CREATE FUNCTION pg_temp.this_month() RETURNS date LANGUAGE sql STABLE AS $$ SELECT date_trunc('month', public.transfer_today())::date $$;
CREATE FUNCTION pg_temp.fail(_label TEXT, _got TEXT) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FAIL — %: جاء %', _label, _got; END $$;
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.fail(_label || ' (أُريد ' || COALESCE(_want, 'لا شيء') || ')', COALESCE(_got, 'لا شيء')) WHERE _got IS DISTINCT FROM _want $$;
-- دفعةٌ لطفلٍ مع إثبات مزوّدها.
CREATE FUNCTION pg_temp.pay(_child INTEGER, _amount NUMERIC, _on DATE DEFAULT NULL, _cur TEXT DEFAULT 'USD', _fee NUMERIC DEFAULT 0) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE _p UUID := pg_temp.tf_paid(pg_temp.child(_child), _amount, _cur, COALESCE(_on, pg_temp.last_month() + 5), NULL, 'fake');
BEGIN PERFORM pg_temp.settle(_p, _fee); RETURN _p; END $$;
CREATE FUNCTION pg_temp.verdict(_source UUID) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT verdict FROM public.transfer_candidates(NULL, NULL, NULL, NULL) WHERE source_id = _source $$;
CREATE FUNCTION pg_temp.waits(_source UUID) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_unbatched() WHERE source_id = _source) $$;
CREATE FUNCTION pg_temp.out_code(_code TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT x->'out_by_code'->>_code FROM jsonb_array_elements(pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'coverage') x
   WHERE x->>'org_id' = pg_temp.org_a()::text AND x->>'currency' = 'USD' $$;
-- إعدادٌ يقترحه مديرٌ من أوّله: يُفعَّل بنداء `decide`.
CREATE FUNCTION pg_temp.proposal(_start DATE) RETURNS uuid LANGUAGE sql AS $$
  SELECT (pg_temp.as_user('proposer', format('admin_transfer_setting_propose(%L, %L, %L, %L, %L, %L, %L, %L, 35, %L)', 'LK', pg_temp.org_a(),
    'wamy_bears', 'مستفيد 9900', _start, ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')],
    'إعدادٌ لاختبار المراجعة'))->>'id')::uuid $$;
CREATE FUNCTION pg_temp.decide(_setting UUID) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT format('admin_transfer_setting_decide(%L, true, %L, true)', _setting, 'راجعت الأسماء والحساب') $$;
-- يومٌ مضى أو طفلٌ انتقل: صفوفٌ لا يُعدّلها عميل، فتُكتب كما كانت لو كُتبت يومها.
CREATE FUNCTION pg_temp.raw(_sql TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  EXECUTE _sql;
  PERFORM set_config('session_replication_role', 'origin', true);
END $$;
CREATE FUNCTION pg_temp.move(_child INTEGER, _org UUID) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.raw(format('UPDATE public.orphans SET org_id = %L WHERE id = %L', _org, pg_temp.child(_child))) $$;
CREATE FUNCTION pg_temp.fund(_kind TEXT, _id UUID, _amount NUMERIC, _on DATE DEFAULT NULL) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)', _kind, _id, 'LK', 'كولومبو', 'other',
                'وصفٌ للاختبار', _amount, 'USD', COALESCE(_on, public.transfer_today())) $$;
-- تحويلٌ اعتُمد قبل يومين، وخرج ماله يومها، ولم يُسجَّل.
CREATE FUNCTION pg_temp.signed() RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()));
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _j->>'batch', _j->>'hash'), 'ok');
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _j->>'batch', _j->>'hash'), 'ok');
  PERFORM pg_temp.raw(format('UPDATE public.transfer_audit SET at = now() - interval ''2 days'' WHERE entity_id = %L', _j->>'batch'));
  PERFORM pg_temp.raw(format('UPDATE public.transfer_batches SET authorised_at = now() - interval ''2 days'' WHERE id = %L', _j->>'batch'));
  RETURN (_j->>'batch')::uuid;
END $$;
SAVEPOINT tr;

-- TR-01 شهر البدء: لا مال جديد قبل أن يبدأ، وما دُفع بعد القرار قبل البدء يُعرض ويُنبَّه عليه.
DO $$
DECLARE _p0 UUID; _p1 UUID; _ok BOOLEAN := false; _j JSONB;
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', (pg_temp.this_month() + interval '1 month')::date);
  IF public.transfer_support_open(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — إعدادٌ يبدأ الشهر القادم فتح المال اليوم'; END IF;
  BEGIN PERFORM public.create_guest_child_support(pg_temp.child(1), 20, 'USD', repeat('1', 64));
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'country_not_ready'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ضيفٌ بدأ كفالةً قبل شهر البدء'; END IF;
  -- تجديدُ كفالةٍ قائمة دُفع اليوم: ليس في تحويل، والمدير يراه برمزه.
  _p1 := pg_temp.pay(1, 40, public.transfer_today());
  PERFORM pg_temp.is('حكم ما دُفع قبل البدء', pg_temp.verdict(_p1), 'before_start');
  PERFORM pg_temp.is('ما دُفع بعد القرار في التغطية', pg_temp.out_code('before_start'), '1');

  -- بدأ هذا الشهر وقُرّر قبل 45 يوماً: دفعةٌ بعد القرار بلا تحويلٍ يُنبَّه عليها، وما قبله سُوّي خارج النظام.
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.this_month());
  PERFORM pg_temp.raw('UPDATE public.transfer_settings SET decided_at = now() - interval ''45 days'' WHERE status = ''active''');
  IF NOT public.transfer_support_open(pg_temp.child(1)) THEN RAISE EXCEPTION 'FAIL — بدأ الشهر ولم يُفتح المال'; END IF;
  _p1 := pg_temp.pay(2, 40, public.transfer_today() - 40); _p0 := pg_temp.pay(3, 40, public.transfer_today() - 50);
  IF NOT pg_temp.waits(_p1) THEN RAISE EXCEPTION 'FAIL — دفعةٌ بعد القرار وقبل البدء نُسيت بلا تنبيه'; END IF;
  IF pg_temp.waits(_p0) THEN RAISE EXCEPTION 'FAIL — ما سُوّي قبل القرار عاد يُنبَّه عليه'; END IF;
  PERFORM pg_temp.is('التغطية بعد البدء', pg_temp.out_code('before_start'), '1');
  RAISE NOTICE 'PASS — TR-01: لا مال قبل شهر البدء، وما سبقه بعد القرار لا يختفي';
END $$;
ROLLBACK TO tr;

-- TR-02 استبدال الإعداد: شهرٌ مدفوعٌ لم يُرسل لا يُترك وراء شهر بدءٍ متأخّر.
DO $$
DECLARE _p UUID; _id UUID; _j JSONB;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100);
  _id := pg_temp.proposal(pg_temp.this_month());
  _j := pg_temp.as_user('decider', pg_temp.decide(_id));
  PERFORM pg_temp.is('إعدادٌ جديد يترك شهراً لم يُرسل', (_j->>'code') || ':' || (_j->>'count'), 'unsent_before_start:1');
  PERFORM pg_temp.is('والقديم باقٍ', pg_temp.verdict(_p), 'ok');
  -- وفي مسوّدةٍ لم تُرسل بعد: كذلك.
  PERFORM pg_temp.want('مسوّدة', 'preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()), 'ok');
  PERFORM pg_temp.want('وهو في مسوّدة', 'decider', pg_temp.decide(_id), 'unsent_before_start');
  -- يُقبل ما يبدأ من الشهر نفسه، ولا يُنسى فيه شيء.
  PERFORM pg_temp.want('يبدأ من الشهر نفسه', 'decider', pg_temp.decide(pg_temp.proposal(pg_temp.last_month())), 'ok');
  -- وبعد أن يُرسل الشهر يتأخّر البدء كما يُراد.
  PERFORM pg_temp.want('أُلغيت المسوّدة', 'plain', format('transfer_batch_cancel(%L, %L)', (SELECT id FROM public.transfer_batches), 'تغيّر الإعداد'), 'ok');
  PERFORM pg_temp.send('REF-TR2');
  PERFORM pg_temp.want('بعد الإرسال', 'decider', pg_temp.decide(_id), 'ok');
  RAISE NOTICE 'PASS — TR-02: لا يُستبدل إعدادٌ بما يُخفي شهراً مدفوعاً';
END $$;
ROLLBACK TO tr;

-- TR-06 شهر الضيف يومُ الرياض: دفع الواحدة والنصف صباحاً أوّلَ الشهر، ويوم UTC ما زال في الشهر السابق.
DO $$
DECLARE _at TIMESTAMPTZ := (pg_temp.this_month()::timestamp + interval '90 minutes') AT TIME ZONE 'Asia/Riyadh';
        _g UUID; _s UUID; _p UUID; _x RECORD; _m TEXT := to_char(pg_temp.this_month(), 'YYYY-MM'); _l TEXT := to_char(pg_temp.last_month(), 'YYYY-MM');
BEGIN
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.this_month());
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 25, 'USD', pg_temp.last_month() + 8, pg_temp.who('sponsor'));
  PERFORM pg_temp.raw(format('UPDATE public.guest_supports SET paid_at = %L WHERE id = %L', _at, _g));
  _s := (SELECT sponsorship_id FROM public.guest_supports WHERE id = _g);
  PERFORM pg_temp.settle(_g);
  SELECT * INTO _x FROM public.transfer_sources(NULL, NULL, _s);
  PERFORM pg_temp.is('شهر الضيف ويومه', _x.month || ' ' || _x.paid_on, pg_temp.this_month() || ' ' || pg_temp.this_month());
  PERFORM pg_temp.is('يدخل تحويل شهره', pg_temp.verdict(_g), 'ok');
  PERFORM pg_temp.is('إيصاله في شهره', jsonb_array_length(public.month_payments(_s, _m)) || '/' || jsonb_array_length(public.month_payments(_s, _l)), '1/0');
  PERFORM pg_temp.is('وبصمته في شهره', (public.month_payment_refs(_s, _m) <> '') || '/' || (public.month_payment_refs(_s, _l) <> ''), 'true/false');
  _p := pg_temp.pay(2, 40); PERFORM pg_temp.raw(format('UPDATE public.sponsorship_payments SET paid_at = %L WHERE id = %L', _at, _p));
  PERFORM pg_temp.is('يوم دفعةٍ عاديّة', (SELECT paid_on::text FROM public.transfer_sources() WHERE source_id = _p), pg_temp.this_month()::text);
  RAISE NOTICE 'PASS — TR-06: شهر الضيف بيوم الرياض في التحويل وفي إيصاله';
END $$;
ROLLBACK TO tr;

-- TR-08 سنتٌ في سجلّ الدعم لا يُخفي شهراً دُفع: يُعرض ويُنبَّه عليه حتى يُنفق كلّه باعتماد.
-- عدد ومجموع ما مكانه سجلّ الدعم في تغطية الجهة: `before` قبل شهر البدء، و`part` بدأ تخصيصه.
CREATE FUNCTION pg_temp.cover(_what TEXT, _org UUID DEFAULT pg_temp.org_a()) RETURNS text LANGUAGE sql AS $$
  SELECT (x->_what->>'count') || '/' || (x->_what->>'sum') FROM jsonb_array_elements(pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'coverage') x
   WHERE x->>'org_id' = _org::text AND x->>'currency' = 'USD' $$;
DO $$
DECLARE _g UUID; _a UUID; _j JSONB;
BEGIN
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 25, 'USD', public.transfer_today() - 40, pg_temp.who('sponsor')); PERFORM pg_temp.settle(_g);
  PERFORM pg_temp.want('بلا إعدادٍ لجهته يُخصَّص', 'finance', pg_temp.fund('guest_support', _g, 0.01), 'ok');
  PERFORM pg_temp.open_a();
  PERFORM pg_temp.is('خُصّص منه سنت', pg_temp.verdict(_g), 'part_in_fund');
  IF NOT pg_temp.waits(_g) THEN RAISE EXCEPTION 'FAIL — سنتٌ أسكت التنبيه على شهرٍ كامل'; END IF;
  PERFORM pg_temp.is('ويراه المدير', pg_temp.out_code('part_in_fund'), '1');
  -- شهرٌ بدأ تخصيصه يبقى في دفتره بعد الإعداد: باقيه يُخصَّص ويُعتمد هناك ولا يُرسل، والمدير يرى عدده وما بقي منه.
  PERFORM pg_temp.is('ويرى ما بقي منه', pg_temp.cover('part'), '1/25.00');
  PERFORM pg_temp.want('وبعد الإعداد يُخصَّص باقيه', 'finance', pg_temp.fund('guest_support', _g, 5), 'ok');
  PERFORM pg_temp.want('لا أكثر من باقيه', 'finance', pg_temp.fund('guest_support', _g, 20), 'over_allocated');
  PERFORM pg_temp.is('ومسوّدتان لا تُخفيانه', pg_temp.verdict(_g) || '/' || pg_temp.waits(_g) || '/' || pg_temp.cover('part'), 'part_in_fund/true/1/25.00');
  FOR _a IN SELECT id FROM public.fund_allocations LOOP
    PERFORM pg_temp.want('وتُعتمد مسوّدته', 'plain', format('admin_fund_allocation_approve(%L, %L)', _a, 'سببٌ مكتوب'), 'ok');
  END LOOP;
  PERFORM pg_temp.is('اعتُمد بعضه', pg_temp.verdict(_g) || '/' || pg_temp.waits(_g) || '/' || pg_temp.cover('part'), 'part_in_fund/true/1/19.99');
  IF (pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.this_month()))->>'ok')::boolean THEN
    RAISE EXCEPTION 'FAIL — أُرسل شهرٌ أُنفق بعضه من سجلّ الدعم'; END IF;
  -- أُنفق كلّه باعتماد: انتهى، فلا يُرسل ولا يُنتظر ولا يُخصَّص.
  _j := pg_temp.as_user('finance', pg_temp.fund('guest_support', _g, 19.99));
  PERFORM pg_temp.want('ويُعتمد آخره', 'plain', format('admin_fund_allocation_approve(%L, %L)', _j->>'id', 'سببٌ مكتوب'), 'ok');
  PERFORM pg_temp.is('أُنفق كلّه', pg_temp.verdict(_g) || '/' || pg_temp.waits(_g), 'in_fund/false');
  PERFORM pg_temp.want('ولا سنت بعده', 'finance', pg_temp.fund('guest_support', _g, 0.01), 'over_allocated');
  RAISE NOTICE 'PASS — TR-08: لا يُحسب الشهر منفقاً إلا بتخصيصٍ معتمد يغطّيه كلّه';
END $$;
ROLLBACK TO tr;

-- TR-09 المال نفسه لا يُصرف من الدفترين: لا بعد نقل الطفل، ولا بيومٍ كتبه من خصّص.
DO $$
DECLARE _p UUID; _p2 UUID; _s UUID; _j JSONB; _c UUID := 'aa000000-0000-4000-8000-00000000000c'; _id UUID;
BEGIN
  -- أُرسل في تحويل، ثم انتقل الطفل إلى جهةٍ بلا إعداد.
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100);
  SELECT sponsorship_id INTO _s FROM public.sponsorship_payments WHERE id = _p;
  PERFORM pg_temp.send('REF-TR9');
  INSERT INTO public.care_organizations (id, name, status, country_code) VALUES (_c, 'جهةٌ بلا إعداد', 'approved', 'LK');
  PERFORM pg_temp.move(1, _c);
  _j := pg_temp.as_user('finance', pg_temp.fund('sponsorship', _s, 100));
  IF (_j->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — خُصّص مالٌ أُرسل في تحويل: %', _j; END IF;

  -- خُصّصت مئةٌ من مئتين والطفل بلا إعداد، ثم انتقل إلى جهةٍ تُرسل: تُرسل المئة الثانية وحدها.
  PERFORM pg_temp.move(2, _c);
  _p := pg_temp.pay(2, 100, pg_temp.last_month() + 2);
  SELECT sponsorship_id INTO _s FROM public.sponsorship_payments WHERE id = _p;
  _p2 := pg_temp.pay(2, 100, pg_temp.last_month() + 9);
  PERFORM pg_temp.raw(format('UPDATE public.sponsorship_payments SET sponsorship_id = %L WHERE id = %L', _s, _p2));
  PERFORM pg_temp.want('تخصيص المئة الأولى', 'finance', pg_temp.fund('sponsorship', _s, 100, '2020-02-02'), 'ok');
  PERFORM pg_temp.move(2, pg_temp.org_a());
  PERFORM pg_temp.is('دفعتان خُصّصت إحداهما', pg_temp.verdict(_p) || '/' || pg_temp.verdict(_p2), 'part_in_fund/ok');
  RAISE NOTICE 'PASS — TR-09: ما أُرسل لا يُخصَّص، وما خُصّص لا يُرسل';
END $$;
ROLLBACK TO tr;

-- TR-09ب التفعيل يسأل عن الدفعة لا عن يوم التخصيص.
DO $$
DECLARE _p UUID := pg_temp.pay(1, 100); _s UUID; _j JSONB;
BEGIN
  _s := (SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _p);
  PERFORM pg_temp.want('تخصيصٌ بيومٍ قديم', 'finance', pg_temp.fund('sponsorship', _s, 100, '2020-02-02'), 'ok');
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider'));
  _j := pg_temp.as_user('decider', pg_temp.decide(pg_temp.proposal(pg_temp.last_month())));
  PERFORM pg_temp.is('دفعةٌ مخصَّصة بيومٍ قديم', (_j->>'code') || ':' || (_j->>'count'), 'fund_allocations_exist:1');
  -- ومن يبدأ بعدها لا يُرسلها، فلا يمنعه تخصيصها.
  PERFORM pg_temp.want('يبدأ بعد شهرها', 'decider', pg_temp.decide(pg_temp.proposal(pg_temp.this_month())), 'ok');
  RAISE NOTICE 'PASS — TR-09ب: التخصيص يُقارن بالدفعة التي خرج منها';
END $$;
ROLLBACK TO tr;

-- TR-12 جهةٌ سُحب اعتمادها: لا مال جديد إليها ولا تحويل، وما وصلها قبل ذلك يُسلَّم ويُؤكَّد.
DO $$
DECLARE _b UUID; _d UUID; _p UUID; _j JSONB; _off TEXT := 'UPDATE public.care_organizations SET status = ''suspended'' WHERE id = ''aa000000-0000-4000-8000-00000000000a''';
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 50); _b := pg_temp.send('REF-TR12'); _d := pg_temp.row_for(_b, 1);
  _p := pg_temp.pay(2, 50, public.transfer_today() - 40);
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.this_month()));
  EXECUTE _off;
  IF public.transfer_support_open(pg_temp.child(3)) THEN RAISE EXCEPTION 'FAIL — مالٌ جديد لجهةٍ سُحب اعتمادها'; END IF;
  PERFORM pg_temp.want('إرسال المسوّدة', 'preparer', format('transfer_batch_submit(%L, %L)', _j->>'batch', _j->>'hash'), 'org_not_approved');
  EXECUTE replace(_off, 'suspended', 'approved');
  PERFORM pg_temp.want('إرسالٌ وهي معتمدة', 'preparer', format('transfer_batch_submit(%L, %L)', _j->>'batch', _j->>'hash'), 'ok');
  EXECUTE _off;
  PERFORM pg_temp.want('الاعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _j->>'batch', _j->>'hash'), 'org_not_approved');
  IF (pg_temp.as_user('approver', format('transfer_batch_get(%L)', _j->>'batch'))->'can'->>'authorise')::boolean THEN RAISE EXCEPTION 'FAIL — زرّ الاعتماد ما زال يُعرض'; END IF;
  PERFORM pg_temp.want('إلغاؤه', 'plain', format('transfer_batch_cancel(%L, %L)', _j->>'batch', 'سُحب اعتماد الجهة'), 'ok');
  PERFORM pg_temp.want('التجهيز', 'preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.this_month()), 'org_not_approved');
  PERFORM pg_temp.is('الحكم والعدد', pg_temp.verdict(_p) || '/' || pg_temp.out_code('org_not_approved') || '/' || pg_temp.waits(_p), 'org_not_approved/1/true');
  -- المال الذي عندها: ترى تحويلها وتسجّل وتسلّم، والثالث يؤكّد.
  PERFORM pg_temp.want('ترى تحويلها', 'owner', 'org_transfer_batches()', 'ok');
  PERFORM pg_temp.want('وصلها', 'owner', format('org_batch_received(%L, %L, 50, %L)', _b, public.transfer_today(), 'USD'), 'ok');
  PERFORM pg_temp.want('سلّمته', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d)), 'ok');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('وأُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  -- وجهةٌ لا اعتماد لها ولا مال عندها: لا شيء لها هنا.
  UPDATE public.care_organizations SET status = 'suspended' WHERE id = 'aa000000-0000-4000-8000-00000000000b';
  PERFORM pg_temp.want('بلا مالٍ عندها', 'owner_pk', 'org_transfer_batches()', 'not_found');
  RAISE NOTICE 'PASS — TR-12: لا يُرسل إلى جهةٍ سُحب اعتمادها، ولا يُحبس مالٌ عندها';
END $$;
ROLLBACK TO tr;

-- TR-15 أُرسل ثم عاد ثم نُسي: يُنبَّه عليه مرّةً ثانية، لا ثالثة.
DO $$
DECLARE _p UUID; _b UUID; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 50, _t - 60);
  PERFORM pg_temp.is('التنبيه الأوّل', public.transfer_unbatched_alerts_tick(50)::text, '1');
  -- نُبّه عليه قبل أيام، ثم أُرسل وعاد اليوم.
  PERFORM pg_temp.raw('UPDATE public.transfer_audit SET at = now() - interval ''5 days'' WHERE action = ''unbatched_alert''');
  _b := pg_temp.send('REF-TR15');
  PERFORM pg_temp.is('وهو مُرسل', public.transfer_unbatched_alerts_tick(50)::text, '0');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', pg_temp.row_for(_b, 1), _t, 'BACK-TR15', 'أعاده البنك'));
  PERFORM pg_temp.want('عاد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('بعد أن عاد ونُسي', public.transfer_unbatched_alerts_tick(50)::text, '1');
  PERFORM pg_temp.is('ولا يتكرّر', public.transfer_unbatched_alerts_tick(50)::text, '0');
  RAISE NOTICE 'PASS — TR-15: ما عاد ونُسي يُنبَّه عليه من جديد';
END $$;
ROLLBACK TO tr;

-- TR-18 ما أكل الرسمُ كلّ ما بقي منه بعد الردّ: لا يُرسل أبداً، فلا يُعدّ منتظراً إلى الأبد.
DO $$
DECLARE _p UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.open_a('deducted'); _p := pg_temp.pay(1, 40, _t - 40, 'USD', 1.5);
  IF NOT pg_temp.waits(_p) THEN RAISE EXCEPTION 'FAIL — دفعةٌ تنتظر لم تُعدّ'; END IF;
  PERFORM pg_temp.payment_now(_p, 'paid', 39);
  PERFORM pg_temp.is('لم يبقَ منها شيء', pg_temp.verdict(_p) || '/' || pg_temp.waits(_p), 'nothing_left/false');
  -- وحين تتحمّل الندوة الرسم يبقى دولارٌ يُرسل، فيُنتظر.
  PERFORM pg_temp.open_a('wamy_bears');
  PERFORM pg_temp.is('والندوة تتحمّل الرسم', pg_temp.verdict(_p) || '/' || pg_temp.waits(_p), 'ok/true');
  RAISE NOTICE 'PASS — TR-18: ما لا يُرسل أبداً لا يُنتظر';
END $$;
ROLLBACK TO tr;

-- TR-03 عاد من نصيب الطفل بعضُه: لا يصير مرشّحاً كاملاً، ولا يُغلق التحويل، حتى يعود باقيه أو يُقبل نقصه من شخصين.
DO $$
DECLARE _p UUID; _b UUID; _j JSONB; _t DATE := public.transfer_today(); _d UUID;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100); _b := pg_temp.send('REF-TR3'); _d := pg_temp.row_for(_b, 1);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 1, %L)', _d, _t, 'BACK-TR3', 'أعاده البنك'));
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيت دولاراً واحداً'));
  PERFORM pg_temp.is('عاد دولارٌ من مئة: أُغلق وتحرّر', (_j->>'closed') || '/' || COALESCE(_j->>'released', 'true'), 'false/false');
  PERFORM pg_temp.is('ولا يُرسل ثانيةً', pg_temp.verdict(_p), NULL);
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('ما ينقص ظاهر', (_j->'account'->>'before_gap')::numeric || '/' || (_j->'lines'->0->'row'->>'missing')::numeric || '/' || pg_temp.out_code('return_short'), '99.00/99.00/1');
  -- وصل باقيه في كشف البنك بعد يومين: يُسجَّل من غير أن يكتب أحدٌ مبلغه.
  _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-TR3-2', 'عاد باقيه'));
  PERFORM pg_temp.is('الباقي', (_j->>'amount') || ' ' || (_j->>'currency'), '99.00 USD');
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'));
  PERFORM pg_temp.is('عاد كلّه', (_j->>'closed') || '/' || pg_temp.verdict(_p), 'true/ok');

  RAISE NOTICE 'PASS — TR-03: ما عاد بعضُه قبل أن يصل لا يُغلق ولا يُرسل ثانيةً';
END $$;
ROLLBACK TO tr;

-- TR-03ب وصل الجهةَ نصيب طفلين، وعاد من نصيب الثاني 95 من 100 لأنّ البنك أخذ رسمه: يُقبل النقص بشخصين.
DO $$
DECLARE _p2 UUID; _b2 UUID; _j JSONB; _t DATE := public.transfer_today(); _d UUID; _d2 UUID; _r TEXT; _id UUID;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _p2 := pg_temp.pay(2, 100); _b2 := pg_temp.send('REF-TR3B'); _d := pg_temp.row_for(_b2, 1); _d2 := pg_temp.row_for(_b2, 2);
  PERFORM pg_temp.want('وصلها', 'owner', format('org_batch_received(%L, %L, 200, %L)', _b2, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('سُلّم الأوّل', 'owner', pg_temp.hand(_d, 100, pg_temp.upload(_d)), 'ok');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('وأُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 95, %L)', _d2, _t, 'BACK-TR3-3', 'لم تُوجد الأسرة'));
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته ناقصاً رسمه'));
  PERFORM pg_temp.is('عاد 95: أُغلق وتحرّر', (_j->>'closed') || '/' || COALESCE(pg_temp.verdict(_p2), 'ليس مرشّحاً'), 'false/ليس مرشّحاً');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'preparer', 'confirmer', 'supervisor'] LOOP
    PERFORM pg_temp.want('نقصٌ من غير مدير', _r, format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك'), 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('زائر', 'anon', format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك'), 'no_grant');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'approver', format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك'), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('مديرٌ غير مسمّى', 'plain', format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك'), 'not_named');
  PERFORM pg_temp.want('صفٌّ سُلّم', 'approver', format('transfer_shortfall_propose(%L, %L)', _d, 'رسمٌ أخذه البنك'), 'bad_state');
  PERFORM pg_temp.want('بلا سبب', 'approver', format('transfer_shortfall_propose(%L, %L)', _d2, ''), 'reason_required');
  _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك')); _id := (_j->>'id')::uuid;
  PERFORM pg_temp.is('النقص يحسبه الخادم', (_j->>'amount') || ' ' || (_j->>'currency'), '5.00 USD');
  PERFORM pg_temp.want('والباقي أثناءه', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b2, _t, 'BACK-TR3-4', 'عاد باقيه'), 'return_pending');
  PERFORM pg_temp.want('ومرّتين', 'approver', format('transfer_shortfall_propose(%L, %L)', _d2, 'رسمٌ أخذه البنك'), 'return_pending');
  PERFORM pg_temp.want('المقترِح يقرّه', 'approver', format('transfer_return_decide(%L, true, %L)', _id, 'أراه صحيحاً'), 'same_person');
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _id, 'كشف البنك يُظهر الرسم'));
  PERFORM pg_temp.is('قُبل النقص', (_j->>'closed') || '/' || (_j->>'released') || '/' || pg_temp.verdict(_p2), 'true/true/ok');
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b2));
  PERFORM pg_temp.is('والسجلّ يفرّق بينهما', (SELECT string_agg((r->>'kind') || ' ' || (r->>'amount'), ', ' ORDER BY r->>'kind') FROM jsonb_array_elements(_j->'returns') r), 'return 95.00, shortfall 5.00');
  RAISE NOTICE 'PASS — TR-03ب: ما عاد ناقصاً يُقبل نقصه من شخصين، ثم يُرسل كاملاً';
END $$;
ROLLBACK TO tr;

-- TR-03ج قالت الجهة إنّ عشرةً وصلتها من مئتين، وأعادتها: لا يُغلق التحويل على ما ضاع حتى يقبله مديرٌ لم يشارك.
DO $$
DECLARE _p UUID; _p2 UUID; _b UUID; _j JSONB; _t DATE := public.transfer_today(); _n INT; _acc TEXT; _d UUID;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100); _p2 := pg_temp.pay(2, 100); _b := pg_temp.send('REF-TR3C');
  PERFORM pg_temp.want('وصل عشرة', 'owner', format('org_batch_received(%L, %L, 10, %L)', _b, _t, 'USD'), 'ok');
  FOR _n IN 1..2 LOOP
    _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 5, %L)', pg_temp.row_for(_b, _n), _t, 'BACK-TR3C-' || _n, 'لم تُوجد الأسرة'));
    _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'));
    PERFORM pg_temp.is('عاد خمسةٌ من مئة', (_j->>'ok') || '/' || (_j->>'closed'), 'true/false');
  END LOOP;
  PERFORM pg_temp.is('ولا يُرسل أيٌّ منهما ثانيةً', COALESCE(pg_temp.verdict(_p), pg_temp.verdict(_p2)), NULL);
  -- ولا نقصَ يُقبل من نصيب طفلٍ: الناقص لم يصل الجهة أصلاً، فيُحسم في المبلغ الواصل.
  PERFORM pg_temp.want('نقصٌ ليس في حسابها', 'approver', format('transfer_shortfall_propose(%L, %L)', pg_temp.row_for(_b, 1), 'ضاع في الطريق'), 'nothing_left');
  _acc := format('transfer_received_accept(%L, %L)', _b, 'البنك المراسل أخذ الباقي، وإشعاره عندي');
  PERFORM pg_temp.is('ويظهر لمن يحسمه', pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'->>'received_state', 'short');
  PERFORM pg_temp.want('من اعتمده', 'approver', _acc, 'same_person');
  _j := pg_temp.as_user('plain', _acc);
  PERFORM pg_temp.is('قُبل فأُغلق', (_j->>'closed') || '/' || pg_temp.verdict(_p) || '/' || pg_temp.verdict(_p2), 'true/ok/ok');
  RAISE NOTICE 'PASS — TR-03ج: ما نقص ممّا أُرسل لا يضيع بلا من يقبله';
END $$;
ROLLBACK TO tr;

-- TR-04 المبلغ الواصل بعملةٍ أخرى: يُقارن بسعر المنصّة، وما بعُد عنه لا يُؤكَّد عليه شيءٌ حتى يقبله مديرٌ لم يشارك.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _r TEXT; _acc TEXT;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); PERFORM pg_temp.pay(2, 100);
  _b := pg_temp.send('REF-TR4'); _d := pg_temp.row_for(_b, 1);
  -- قالت الجهة إنّ مئتي دولار وصلت ألف روبية: السعر خمسٌ لا ثلاثمئة.
  PERFORM pg_temp.want('وصل قليل', 'owner', format('org_batch_received(%L, %L, 1000, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.want('سُلّم نصيبه منه', 'owner', pg_temp.hand(_d, 500, pg_temp.upload(_d), 'LKR'), 'ok');
  PERFORM pg_temp.want('التأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'received_unverified');
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('السعران معروضان', concat_ws(' ', _j->'batch'->>'received_state', (_j->'batch'->>'received_rate')::numeric(9,2), (_j->'batch'->>'platform_rate')::numeric(9,2), _j->'can'->>'accept_received'), 'unverified 5.00 300.00 true');
  -- وكذلك مالٌ يُقال إنه عاد من عندها محسوباً من ذلك المبلغ.
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 500, %L)', pg_temp.row_for(_b, 2), _t, 'BACK-TR4', 'لم تُوجد الأسرة'));
  PERFORM pg_temp.want('وتأكيد العائد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'received_unverified');
  _acc := format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك بالروبية');
  PERFORM pg_temp.want('زائر', 'anon', _acc, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'preparer', 'confirmer', 'supervisor'] LOOP PERFORM pg_temp.want('قبولٌ من غير مدير', _r, _acc, 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _acc, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('من اعتمد التحويل', 'approver', _acc, 'same_person');
  PERFORM pg_temp.want('بلا سبب', 'plain', format('transfer_received_accept(%L, %L)', _b, ''), 'reason_required');
  PERFORM pg_temp.want('القبول', 'plain', _acc, 'ok');
  PERFORM pg_temp.want('مرّتين', 'decider', _acc, 'bad_state');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('ثم يُؤكَّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  RAISE NOTICE 'PASS — TR-04: لا تحدّد الجهة وحدها كم يساوي المال الذي وصلها';
END $$;
ROLLBACK TO tr;

-- TR-04ب ما وافق السعر يمضي بلا قبول، وتصحيحُ المبلغ يُسقط قبولاً سبقه، والمزروعُ والمتقادم ليسا سعراً.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _x TEXT;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _b := pg_temp.send('REF-TR4B'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.raw('DELETE FROM public.fx_rates WHERE base = ''USD'' AND quote = ''LKR''');
  INSERT INTO public.fx_rates (base, quote, rate, as_of, source, indicative) VALUES ('USD', 'LKR', 300, _t - 2, 'seed:indicative', true);
  PERFORM pg_temp.want('والسعر مزروع', 'owner', format('org_batch_received(%L, %L, 29000, %L)', _b, _t, 'LKR'), 'ok');
  _x := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'->>'received_state'; PERFORM pg_temp.is('المزروع ليس سعراً', _x, 'unverified');
  PERFORM pg_temp.want('قُبل', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.want('صُحّح إلى قليل', 'owner', format('org_batch_received(%L, %L, 26000, %L)', _b, _t, 'LKR'), 'ok');
  _x := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'->>'received_state'; PERFORM pg_temp.is('والقبول كان لغيره', _x, 'unverified');
  -- ثمانيةٌ في المئة ليست فرق صرف: لا تمضي وحدها.
  PERFORM pg_temp.want('ثم أقلّ بثمانيةٍ في المئة', 'owner', format('org_batch_received(%L, %L, 27500, %L)', _b, _t, 'LKR'), 'ok');
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'; PERFORM pg_temp.is('لا يُسكت عنه', concat_ws(' ', _j->>'received_state', _j->>'rate_doubt'), 'unverified far');
  PERFORM pg_temp.want('ثم إلى ما وصل', 'owner', format('org_batch_received(%L, %L, 29400, %L)', _b, _t, 'LKR'), 'ok');
  _x := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'->>'received_state'; PERFORM pg_temp.is('أُنقص ثم زِيد: ينتظر من يقبله ولو وافق السعر', _x, 'unverified');
  PERFORM pg_temp.want('يقبله مدير', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.want('ثم زاد قليلاً ووافق السعر', 'owner', format('org_batch_received(%L, %L, 29500, %L)', _b, _t, 'LKR'), 'ok');
  _x := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch'->>'received_state'; PERFORM pg_temp.is('يوافق السعر', _x, 'ok');
  PERFORM pg_temp.want('لا قبول لما لا يحتاجه', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'bad_state');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 29500, pg_temp.upload(_d), 'LKR'), 'ok');
  PERFORM pg_temp.seen(_d); _j := pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d));
  PERFORM pg_temp.is('ويُغلق', (_j->>'ok') || '/' || (_j->>'closed'), 'true/true');
  -- ولا يُغلق على مبلغٍ لم يُصدَّق ولو كان كلّ من فيه ينتظر أسرته.
  PERFORM pg_temp.pay(2, 100); _b := pg_temp.send('REF-TR4C'); _d := pg_temp.row_for(_b, 2);
  PERFORM pg_temp.want('وصل قليل', 'owner', format('org_batch_received(%L, %L, 900, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.want('لم تُوجد الأسرة', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d, 'family_unreachable'), 'ok');
  _j := pg_temp.as_user('confirmer', format('transfer_family_wait(%L, %L)', _d, 'سافرت الأسرة'));
  PERFORM pg_temp.is('ينتظر ولا يُغلق', (_j->>'status') || '/' || (_j->>'closed'), 'waiting_family/false');
  _j := pg_temp.as_user('plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'));
  PERFORM pg_temp.is('ثم يُغلق بقبوله', _j->>'closed', 'true');
  RAISE NOTICE 'PASS — TR-04ب: ما وافق السعر يمضي وحده، والقبول لمبلغٍ بعينه';
END $$;
ROLLBACK TO tr;

-- TR-05 عاد نصيبُ طفلٍ قبل أن يصل الباقي الجهة: لا يُحسب ممّا وصلها، ولا تُجمع عملتان، والمستحقّ للآخرين ثابت.
DO $$
DECLARE _p2 UUID; _b UUID; _d1 UUID; _d2 UUID; _j JSONB; _t DATE := public.transfer_today(); _id UUID; _rec TEXT;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _p2 := pg_temp.pay(2, 100);
  _b := pg_temp.send('REF-TR5'); _d1 := pg_temp.row_for(_b, 1); _d2 := pg_temp.row_for(_b, 2);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', _d2, _t, 'BACK-TR5', 'ردّه البنك')); _id := (_j->>'id')::uuid;
  _rec := format('org_batch_received(%L, %L, 30000, %L)', _b, _t, 'LKR');
  PERFORM pg_temp.want('وصولٌ والإعادة لم تُحسم', 'owner', _rec, 'return_pending');
  PERFORM pg_temp.want('أُكّدت الإعادة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _id, 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('عاد كلّ نصيبه فتحرّر', pg_temp.verdict(_p2), 'ok');
  _j := pg_temp.as_user('owner', 'org_transfer_batches()');
  PERFORM pg_temp.is('ما يُنتظر وصوله', _j->'batches'->0->>'expected', '100.00');
  PERFORM pg_temp.want('بعملته لا يصل أكثر منه', 'owner', format('org_batch_received(%L, %L, 100.01, %L)', _b, _t, 'USD'), 'bad_amount');
  PERFORM pg_temp.want('وصل الباقي بالروبية', 'owner', _rec, 'ok');
  _j := pg_temp.as_user('owner', pg_temp.hand(_d1, 15000, pg_temp.upload(_d1), 'LKR'));
  PERFORM pg_temp.is('نصف نصيبه ناقص', _j->>'short', 'true');
  PERFORM pg_temp.want('ولا يُؤكَّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d1), 'short_handover');
  PERFORM pg_temp.want('سُلّم نصيبه كلّه', 'owner', pg_temp.hand(_d1, 30000, pg_temp.upload(_d1), 'LKR'), 'ok');
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('لا تُطرح دولاراتٌ من روبيات', (_j->'account'->>'undistributed')::numeric::text, '0.00');
  PERFORM pg_temp.is('ولا مستحقّ لمن عاد', (SELECT string_agg(COALESCE(l->'row'->>'due', 'لا شيء'), ',' ORDER BY (l->>'line_no')::int) FROM jsonb_array_elements(_j->'lines') l), CASE WHEN (_j->'lines'->0->'row'->>'due') IS NULL THEN 'لا شيء,30000.00' ELSE '30000.00,لا شيء' END);
  PERFORM pg_temp.seen(_d1); _j := pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d1));
  PERFORM pg_temp.is('أُغلق وحسابه تامّ', (_j->>'ok') || '/' || (_j->>'closed'), 'true/true');
  RAISE NOTICE 'PASS — TR-05: ما أعاده البنك قبل أن يصل لا يدخل حساب الجهة';
END $$;
ROLLBACK TO tr;

-- TR-16 نصيبُ أسرةٍ لم يُوصل إليها: يُذكَّر به كلّ شهر ولو أُغلق تحويله، وحين يُسلَّم يُفتح حتى يُؤكَّد.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _n INT; _a INT := (SELECT count(DISTINCT user_id)::int FROM public.user_roles WHERE role = 'admin');
        _closed TEXT := 'SELECT (closed_at IS NOT NULL)::text FROM public.transfer_batches WHERE id = %L'; _x TEXT;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _b := pg_temp.send('REF-TR16'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 100, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('لم تُوجد الأسرة', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d, 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('تنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d, 'سافرت الأسرة شهراً'), 'ok');
  EXECUTE format(_closed, _b) INTO _x; PERFORM pg_temp.is('أُغلق وهي تنتظر', _x, 'true');
  PERFORM pg_temp.is('عددها في الملخّص', pg_temp.as_user('plain', 'admin_weekly_summary()')->>'waiting_family', '1');
  PERFORM pg_temp.is('وفي قائمة التحويلات', pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'batches'->0->>'waiting_family', '1');
  PERFORM public.delivery_overdue_alerts_tick(50);
  PERFORM pg_temp.is('ليس بعد', (SELECT count(*)::text FROM public.notifications WHERE entity = 'transfer_family_waiting'), '0');
  PERFORM pg_temp.raw(format('UPDATE public.disbursements SET waiting_at = now() - interval ''31 days'' WHERE id = %L', _d));
  PERFORM public.delivery_overdue_alerts_tick(50); PERFORM public.delivery_overdue_alerts_tick(50);
  SELECT count(*), min(n.body) INTO _n, _x FROM public.notifications n WHERE n.entity = 'transfer_family_waiting' AND n.entity_id = _b;
  PERFORM pg_temp.is('تذكيرٌ واحد لكلّ مدير', _n::text, _a::text);
  IF _x ~* 'طفل|سافرت|USD|100' THEN RAISE EXCEPTION 'FAIL — تذكيرٌ بما لا يجوز: %', _x; END IF;
  PERFORM pg_temp.raw('UPDATE public.notifications SET created_at = now() - interval ''31 days'' WHERE entity = ''transfer_family_waiting''');
  PERFORM public.delivery_overdue_alerts_tick(50);
  PERFORM pg_temp.is('ويتكرّر بعد شهر', (SELECT count(*)::text FROM public.notifications WHERE entity = 'transfer_family_waiting'), (2 * _a)::text);
  -- وُجدت الأسرة فسُلّم لها: يُفتح، ثم يُغلق بالتأكيد.
  PERFORM pg_temp.want('سُلّم لها', 'owner', pg_temp.hand(_d, 100, pg_temp.upload(_d)), 'ok');
  EXECUTE format(_closed, _b) INTO _x; PERFORM pg_temp.is('فُتح حتى يُؤكَّد', _x, 'false');
  _j := pg_temp.as_user('plain', 'transfer_batches_list(''LK'')');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  EXECUTE format(_closed, _b) INTO _x; PERFORM pg_temp.is('وأُغلق', _x, 'true');
  PERFORM pg_temp.is('ولا ينتظر أحد', pg_temp.as_user('plain', 'admin_weekly_summary()')->>'waiting_family', '0');
  RAISE NOTICE 'PASS — TR-16: نصيبٌ ينتظر أسرته لا يُنسى';
END $$;
ROLLBACK TO tr;

-- TR-16ب نصيبٌ ينتظر أسرته عاد ناقصاً بعد إغلاق تحويله: يُفتح حتى يُحسب نقصه.
DO $$
DECLARE _p UUID; _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100); _b := pg_temp.send('REF-TR16B'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 100, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('لم تُوجد الأسرة', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d, 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('تنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d, 'سافرت الأسرة'), 'ok');
  PERFORM pg_temp.is('يُقترح إرجاعه ولو أُغلق', pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b))->'can'->>'propose_return', 'true');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 90, %L)', _d, _t, 'BACK-TR16', 'انتقلت الأسرة'));
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'));
  PERFORM pg_temp.is('عاد ناقصاً: أُغلق وتحرّر', (_j->>'closed') || '/' || COALESCE(pg_temp.verdict(_p), 'ليس مرشّحاً'), 'false/ليس مرشّحاً');
  PERFORM pg_temp.is('ففُتح', (SELECT (closed_at IS NULL)::text FROM public.transfer_batches WHERE id = _b), 'true');
  _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-TR16-2', 'عاد باقيه'));
  PERFORM pg_temp.is('وباقيه عشرة', _j->>'amount', '10.00');
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'));
  PERFORM pg_temp.is('عاد كلّه', (_j->>'closed') || '/' || pg_temp.verdict(_p), 'true/ok');
  RAISE NOTICE 'PASS — TR-16ب: لا يبقى مالٌ خارج الحساب في تحويلٍ مغلق';
END $$;
ROLLBACK TO tr;

-- TR-07 مالٌ خرج من البنك لا يضيع سجلّه بقولٍ من واحدٍ إنه لم يُرسل، ولا بزوال صفة من اعتمده.
DO $$
DECLARE _p UUID; _b UUID; _h TEXT; _j JSONB; _t DATE := public.transfer_today(); _rec TEXT;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100); PERFORM pg_temp.pay(2, 100); _b := pg_temp.signed();
  SELECT lines_hash INTO _h FROM public.transfer_batches WHERE id = _b;
  _rec := format('transfer_batch_record(%L, %L, 200, %L)', _b, 'WIRE-1', _t - 2);
  PERFORM pg_temp.want('قيل إنه لم يُرسل', 'approver2', format('transfer_batch_not_sent(%L, %L)', _b, 'أظنّ أنه لم يُرسل شيء'), 'ok');
  -- من قال وحده إنه لم يُرسل لا يلغيه وحده، ولا من جهّزه.
  PERFORM pg_temp.want('يلغيه القائل نفسه', 'approver2', format('transfer_batch_cancel(%L, %L)', _b, 'نبدأ من جديد'), 'same_person');
  PERFORM pg_temp.want('ويعيده مسوّدة', 'approver2', format('transfer_batch_return(%L, %L)', _b, 'نبدأ من جديد'), 'same_person');
  PERFORM pg_temp.want('ويلغيه من جهّزه', 'preparer', format('transfer_batch_cancel(%L, %L)', _b, 'نبدأ من جديد'), 'not_named');
  _j := pg_temp.as_user('approver2', format('transfer_batch_get(%L)', _b))->'can';
  PERFORM pg_temp.is('ولا تُعرض له أزراره', concat_ws('/', _j->>'cancel', _j->>'return', _j->>'record'), 'false/false/false');
  PERFORM pg_temp.want('غيرُه لا يسجّل ما لم يعتمده', 'plain', _rec, 'bad_state');
  _j := pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b))->'can';
  PERFORM pg_temp.is('ومن اعتمده يسجّله', concat_ws('/', _j->>'record', _j->>'record_reason'), 'true/false');
  -- ردُّ دفعةٍ في هذه الأثناء لا يمنع تسجيل مالٍ خرج: يصير تصحيحاً.
  PERFORM pg_temp.payment_now(_p, 'refunded', 100);
  PERFORM pg_temp.want('اعتمادٌ جديد بعد الردّ', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _h), 'line_changed');
  PERFORM pg_temp.want('يومٌ قبل اعتماده', 'approver', format('transfer_batch_record(%L, %L, 200, %L)', _b, 'WIRE-1', _t - 3), 'bad_date');
  _j := pg_temp.as_user('approver', _rec);
  PERFORM pg_temp.is('سُجّل بيومه وتصحيحه', concat_ws('/', _j->>'status', _j->>'rows', _j->>'corrections', (SELECT transferred_on - _t FROM public.transfer_batches WHERE id = _b)), 'recorded/2/1/-2');
  PERFORM pg_temp.is('والخلاف في السجلّ', (SELECT count(*)::text FROM public.transfer_audit WHERE action = 'disputed_not_sent' AND entity_id = _b AND actor = pg_temp.who('approver')), '1');
  RAISE NOTICE 'PASS — TR-07: قولُ واحدٍ إنه لم يُرسل لا يمحو مالاً خرج';
END $$;
ROLLBACK TO tr;

-- TR-07ب «لم يُرسل» ثم اعتمادٌ ثانٍ، والمال خرج من الأوّل.
DO $$
DECLARE _b UUID; _h TEXT; _t DATE := public.transfer_today();
BEGIN
  -- اعتُمد ثانيةً باسم غيره بعد «لم يُرسل»: يوم خروج المال ما زال يُكتب، ومن اعتمد أوّلاً ليس ثالثاً محايداً.
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _b := pg_temp.signed();
  SELECT lines_hash INTO _h FROM public.transfer_batches WHERE id = _b;
  PERFORM pg_temp.want('لم يُرسل', 'plain', format('transfer_batch_not_sent(%L, %L)', _b, 'لم أجده في كشف البنك'), 'ok');
  PERFORM pg_temp.want('اعتمادٌ ثانٍ', 'approver2', format('transfer_batch_authorise(%L, %L)', _b, _h), 'ok');
  BEGIN
    PERFORM pg_temp.want('الأوّل يسجّل تحويله هو', 'approver', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-A', _t - 2), 'ok');
    PERFORM pg_temp.is('باسمه', (SELECT (authorised_by = pg_temp.who('approver'))::text FROM public.transfer_batches WHERE id = _b), 'true');
    PERFORM pg_temp.want('والثاني لا يسجّله مرّةً ثانية', 'approver2', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-B', _t), 'bad_state');
    RAISE EXCEPTION USING ERRCODE = 'TR007';
  EXCEPTION WHEN SQLSTATE 'TR007' THEN NULL; END;
  PERFORM pg_temp.want('والثاني يسجّل بيومه الأوّل', 'approver2', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-A', _t - 2), 'ok');
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 90, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('ومن اعتمد أوّلاً ليس محايداً', 'approver', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'same_person');
  RAISE NOTICE 'PASS — TR-07ب: اعتمادٌ ثانٍ لا يغيّر يوم خروج المال';
END $$;
ROLLBACK TO tr;

-- TR-07ج من اعتمد وأرسل لم يعد مديراً: لا يبقى ماله بلا سجلّ.
DO $$
DECLARE _b UUID; _j JSONB; _t DATE := public.transfer_today(); _rec TEXT := 'transfer_batch_record(%L, %L, 100, %L, %L)';
BEGIN
  -- لم يعد المعتمِد مديراً بعد أن أرسل المال.
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); _b := pg_temp.signed();
  PERFORM pg_temp.want('وهو ما زال مديراً', 'approver2', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-1', _t - 2), 'other_approver');
  DELETE FROM public.user_roles WHERE user_id = pg_temp.who('approver') AND role = 'admin';
  PERFORM pg_temp.want('ولم يعد هو يسجّل', 'approver', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-1', _t - 2), 'not_authorised');
  _j := pg_temp.as_user('approver2', format('transfer_batch_get(%L)', _b))->'can';
  PERFORM pg_temp.is('يُعرض للمعتمِد الآخر مع حقل السبب', concat_ws('/', _j->>'record', _j->>'record_reason'), 'true/true');
  PERFORM pg_temp.want('ولا مديرٌ غير مسمّى', 'plain', format(_rec, _b, 'WIRE-1', _t - 2, 'المعتمِد غادر'), 'not_named');
  PERFORM pg_temp.want('ولا بلا سبب', 'approver2', format('transfer_batch_record(%L, %L, 100, %L)', _b, 'WIRE-1', _t - 2), 'reason_required');
  -- ومن جهّزه لا يسجّله، ولو سُمّي معتمِداً بعده.
  PERFORM pg_temp.raw(format('UPDATE public.transfer_batches SET editors = editors || %L::uuid WHERE id = %L', pg_temp.who('approver2'), _b));
  PERFORM pg_temp.want('من جهّزه', 'approver2', format(_rec, _b, 'WIRE-1', _t - 2, 'المعتمِد غادر'), 'same_person');
  PERFORM pg_temp.raw(format('UPDATE public.transfer_batches SET editors = array_remove(editors, %L::uuid) WHERE id = %L', pg_temp.who('approver2'), _b));
  PERFORM pg_temp.want('معتمِدٌ مسمّى آخر بسبب', 'approver2', format(_rec, _b, 'WIRE-1', _t - 2, 'المعتمِد غادر والتحويل في الكشف'), 'ok');
  PERFORM pg_temp.is('عن غيره في السجلّ', (SELECT (detail->>'for' = pg_temp.who('approver')::text)::text || '/' || reason FROM public.transfer_audit WHERE action = 'record' AND entity_id = _b), 'true/المعتمِد غادر والتحويل في الكشف');
  -- ومن سجّل ليس ثالثاً: لا يؤكّد ولا يقبل المبلغ الواصل.
  PERFORM pg_temp.is('ولا يؤكّد', pg_temp.as_user('approver2', format('transfer_batch_get(%L)', _b))->'can'->>'confirm', 'false');
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 90, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('ولا يقبله', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'same_person');
  RAISE NOTICE 'PASS — TR-07ج: تحويلٌ غاب من اعتمده يُسجَّل بسببٍ باسم غيره';
END $$;
ROLLBACK TO tr;

-- TR-10 طفلٌ عليه حجزٌ يُقرأ كأيّ ملفٍّ لا يقبل كفالةً: لا «موثّق» بجانب «لا يقبل».
DO $$
DECLARE _r TEXT; _held JSONB; _frozen JSONB;
BEGIN
  PERFORM pg_temp.open_a();
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.orphan_field_observations (orphan_id, role, source, field, value, observed_at)
  SELECT pg_temp.child(n), 'wamy', 'wamy', 'display_name', '"x"'::jsonb, now() FROM generate_series(1, 3) n;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.is('قبل الحجز', pg_temp.as_user('anon', format('public_verification(%L)', pg_temp.child(2)))->>'level', 'primary_source');
  PERFORM pg_temp.want('حجز', 'officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(2), 'safeguarding', 'ملاحظةٌ لمسؤول الحماية'), 'ok');
  INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(3), 'تجميدٌ للبيانات', pg_temp.who('officer'));
  FOREACH _r IN ARRAY ARRAY['anon', 'owner', 'sponsor', 'viewer', 'plain'] LOOP
    _held := pg_temp.as_user(_r, format('public_verification(%L)', pg_temp.child(2)));
    _frozen := pg_temp.as_user(_r, format('public_verification(%L)', pg_temp.child(3)));
    PERFORM pg_temp.is('محجوزٌ ومجمَّد سواء عند ' || _r, _held::text, _frozen::text);
  END LOOP;
  PERFORM pg_temp.is('وهما قيد المراجعة', concat_ws('/', _held->>'level', _held->>'accepts', _held->>'verified_month'), 'under_review/false');
  PERFORM pg_temp.is('وغيرهما كما كان', pg_temp.as_user('anon', format('public_verification(%L)', pg_temp.child(1)))->>'level', 'primary_source');
  RAISE NOTICE 'PASS — TR-10: الحجز لا يُعرف من صفحة الطفل';
END $$;
ROLLBACK TO tr;

-- TR-11 مديرٌ يملك الجهة: لا يقترح إعدادها، ولا يحجز ولا يرفع حجزها، ولا يكتب إثبات مالها ولا يلغيه، ولا يرى صفوفها.
DO $$
DECLARE _p UUID; _g UUID; _ex UUID[]; _x UUID; _j JSONB; _b UUID; _z UUID; _s TEXT;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100); _b := pg_temp.send('REF-TR11'); _p := pg_temp.pay(2, 100);
  _g := pg_temp.tf_claimed_guest(pg_temp.child(3), 25, 'USD', pg_temp.last_month() + 8, pg_temp.who('sponsor'));
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin') ON CONFLICT DO NOTHING;
  FOR _s IN SELECT format('(%L, %L)', k, i) FROM (VALUES ('org', pg_temp.org_a()), ('child', pg_temp.child(1)), ('payment', _p), ('guest', _g)) v(k, i) LOOP
    PERFORM pg_temp.want('يحجز ' || _s, 'owner', 'admin_transfer_exclusion_set' || replace(_s, ')', format(', %L, %L)', 'amount', 'راجعوا الحساب')), 'person_is_org');
    _j := pg_temp.as_user('finance', 'admin_transfer_exclusion_set' || replace(_s, ')', format(', %L, %L)', 'amount', 'راجعوا الحساب')));
    PERFORM pg_temp.want('يرفع ' || _s, 'owner', format('admin_transfer_exclusion_lift(%L, %L)', _j->>'id', 'كلّ شيءٍ سليم'), 'person_is_org');
  END LOOP;
  PERFORM pg_temp.want('يقترح حسابه', 'owner', format('admin_transfer_setting_propose(%L, %L, %L, %L, %L, %L, %L, %L, 35, %L)', 'LK', pg_temp.org_a(),
    'wamy_bears', 'حسابي أنا', pg_temp.this_month(), ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')], 'سببٌ مكتوبٌ طويل'), 'person_is_org');
  SELECT id INTO _z FROM public.payment_settlements WHERE payment_id = _p;
  PERFORM pg_temp.want('يلغي إثباته', 'owner', format('admin_transfer_settlement_void(%L, %L)', _z, 'سببٌ مكتوب'), 'person_is_org');
  _j := pg_temp.as_user('owner', format('transfer_settlement_import(%L::jsonb, %L, false)', jsonb_build_array(jsonb_build_object('payment_ref',
    (SELECT receipt_no FROM public.guest_supports WHERE id = _g), 'currency', 'USD', 'gross', '25', 'fee', '0', 'net', '25',
    'settled_on', public.transfer_today(), 'payout_ref', 'PO-11'))::text, repeat('c', 64)));
  PERFORM pg_temp.is('يكتب إثباته', _j->'rows'->0->>'code', 'person_is_org');
  _j := pg_temp.as_user('owner', 'transfer_batches_list(''LK'')');
  PERFORM pg_temp.is('لا صفّ لجهته في التحويلات', concat_ws('/', jsonb_array_length(_j->'orgs'), jsonb_array_length(_j->'batches'), jsonb_array_length(_j->'coverage')), '0/0/0');
  _j := pg_temp.as_user('owner', 'admin_transfer_exclusions(''LK'')');
  PERFORM pg_temp.is('ولا في الحجوزات', jsonb_array_length(_j->'items')::text, '0');
  _j := pg_temp.as_user('owner', 'admin_transfer_settings()');
  PERFORM pg_temp.is('ولا في الإعدادات', jsonb_array_length(_j->'settings') || '/' || (_j->'orgs' @> jsonb_build_array(jsonb_build_object('id', pg_temp.org_a()))), '0/false');
  _j := pg_temp.as_user('owner', format('transfer_batch_get(%L)', _b));
  PERFORM pg_temp.is('ولا مرجع البنك ولا الأسماء ولو فتح تحويلها', concat_ws('/', _j->'batch'->>'bank_ref', _j->'batch'->>'authorised_by', _j->'can'->>'cancel'), 'false');
  PERFORM pg_temp.is('وغيره يراها', jsonb_array_length(pg_temp.as_user('plain', 'admin_transfer_exclusions(''LK'')')->'items')::text, '4');
  RAISE NOTICE 'PASS — TR-11: من يستلم المال لا يحكم فيه، ولو كان مديراً';
END $$;
ROLLBACK TO tr;

-- TR-13 ضيفٌ دفع أوّل شهرٍ لطفل، ثم حُجز تحويله ليوم: ربطُه بحسابه يعطيه طفله واشتراكه، ويُوقَف خصمُه كما يُوقَف لكلّ كافل.
DO $$
DECLARE _g UUID; _g2 UUID; _x RECORD; _j JSONB; _e UUID;
BEGIN
  -- من الشهر الماضي: دُفع قبل أربعين دقيقة، وقد يكون ذلك آخرَ شهرٍ في الرياض.
  PERFORM pg_temp.open_a('wamy_bears', pg_temp.last_month());
  UPDATE auth.users SET email = 'tw-sponsor@example.test' WHERE id = pg_temp.who('sponsor');
  _g := public.create_guest_child_support(pg_temp.child(1), 50, 'USD', repeat('a', 64), NULL, 'SA', 'explicit');
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-13' WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'co-13', 'pay-13', 'cus', 'sub-13', 'tw-sponsor@example.test', 50, 'USD', now() - interval '40 minutes');
  _j := pg_temp.as_user('approver', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'org', pg_temp.org_a(), 'amount', 'نراجع سطراً في الكشف')); _e := (_j->>'id')::uuid;
  -- ربطٌ لا يصحّ لا يترك أثراً على الاشتراك.
  PERFORM pg_temp.is('ببريدٍ آخر', pg_temp.as_user('viewer', format('claim_guest_support(%L)', repeat('a', 64)))->>'code', 'email_mismatch');
  PERFORM pg_temp.is('ولا أمرَ إيقاف', (SELECT COALESCE(sub_stop_state, 'لا شيء') || '/' || status FROM public.guest_supports WHERE id = _g), 'لا شيء/paid');
  _j := pg_temp.as_user('sponsor', format('claim_guest_support(%L)', repeat('a', 64)));
  PERFORM pg_temp.is('ربطُ كفالته', _j->>'code', 'claimed_child');
  SELECT g.status, g.sub_stop_state, s.provider_subscription_id AS sub, g.pledge_id, s.id AS sid, s.orphan_id, s.status AS sp INTO _x
    FROM public.guest_supports g LEFT JOIN public.sponsorships s ON s.id = g.sponsorship_id WHERE g.id = _g;
  PERFORM pg_temp.is('الطفل له، واشتراكه جارٍ', concat_ws('/', _x.status, _x.sp, _x.sub_stop_state, _x.sub, _x.orphan_id = pg_temp.child(1), _x.pledge_id IS NULL), 'claimed/active/sub-13/t/t');
  -- ولا يُخصم شهرٌ ثانٍ والحجز قائم: يُطلب إيقافه قبل موعده.
  UPDATE public.sponsorship_billing SET next_charge_on = now() + interval '2 days' WHERE sponsorship_id = _x.sid;
  PERFORM public.transfer_charge_stop_tick();
  PERFORM pg_temp.is('خصمُه يُوقَف', (SELECT state FROM public.transfer_charge_stops WHERE sponsorship_id = _x.sid), 'stopping');
  -- الحجز ما زال يمنع غيره: لا مال جديد، ولا طفلٌ آخر بالاستثناء نفسه.
  IF public.golden_accepts_new_support(pg_temp.child(1)) OR public.transfer_support_open(pg_temp.child(2)) THEN RAISE EXCEPTION 'FAIL — الاستثناء بقي بعد الربط'; END IF;
  -- وأوّل شهره محجوزٌ مع غيره، ثم يُرسل حين يُرفع الحجز.
  PERFORM pg_temp.settle(_g);
  PERFORM pg_temp.is('شهره محجوز', pg_temp.verdict(_g), 'held');
  PERFORM pg_temp.want('رُفع', 'approver', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'الكشف سليم'), 'ok');
  PERFORM pg_temp.is('ثم يُرسل', pg_temp.verdict(_g), 'ok');

  -- ومعه تجميدٌ على الملفّ: الطفل له كذلك، والجواب نفسه (20261230430000).
  _g2 := public.create_guest_child_support(pg_temp.child(2), 50, 'USD', repeat('b', 64), NULL, 'SA', 'explicit');
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-14' WHERE id = _g2;
  UPDATE auth.users SET email = 'tw-viewer@example.test' WHERE id = pg_temp.who('viewer');
  PERFORM public.record_guest_payment(_g2, 'fake', 'co-14', 'pay-14', 'cus', 'sub-14', 'tw-viewer@example.test', 50, 'USD', now() - interval '40 minutes');
  PERFORM pg_temp.want('حجزٌ', 'approver', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(2), 'amount', 'نراجع سطراً'), 'ok');
  INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(2), 'تجميدٌ للبيانات', pg_temp.who('officer'));
  PERFORM pg_temp.is('حجزٌ وتجميد', pg_temp.as_user('viewer', format('claim_guest_support(%L)', repeat('b', 64)))->>'code', 'claimed_child');
  PERFORM pg_temp.is('والطفل له', (SELECT concat_ws('/', g.status, g.pledge_id IS NULL, s.status, s.orphan_id = pg_temp.child(2)) FROM public.guest_supports g
    JOIN public.sponsorships s ON s.id = g.sponsorship_id WHERE g.id = _g2), 'claimed/t/active/t');
  RAISE NOTICE 'PASS — TR-13: الحجز لا يأخذ من الضيف طفله الذي دفع له';
END $$;
ROLLBACK TO tr;

ROLLBACK;
