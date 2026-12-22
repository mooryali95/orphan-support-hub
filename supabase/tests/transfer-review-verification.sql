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
  SELECT format('admin_transfer_setting_decide(%L, true, %L)', _setting, 'راجعت الأسماء والحساب') $$;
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
DO $$
DECLARE _g UUID; _j JSONB;
BEGIN
  _g := pg_temp.tf_claimed_guest(pg_temp.child(1), 25, 'USD', public.transfer_today() - 40, pg_temp.who('sponsor')); PERFORM pg_temp.settle(_g);
  PERFORM pg_temp.want('بلا إعدادٍ لجهته يُخصَّص', 'finance', pg_temp.fund('guest_support', _g, 0.01), 'ok');
  PERFORM pg_temp.open_a();
  PERFORM pg_temp.is('خُصّص منه سنت', pg_temp.verdict(_g), 'part_in_fund');
  IF NOT pg_temp.waits(_g) THEN RAISE EXCEPTION 'FAIL — سنتٌ أسكت التنبيه على شهرٍ كامل'; END IF;
  PERFORM pg_temp.is('ويراه المدير', pg_temp.out_code('part_in_fund'), '1');
  PERFORM pg_temp.want('وبعد الإعداد لا يُخصَّص منه', 'finance', pg_temp.fund('guest_support', _g, 5), 'source_in_transfer');
  PERFORM pg_temp.want('ولا تُعتمد مسوّدته', 'plain', format('admin_fund_allocation_approve(%L, %L)', (SELECT id FROM public.fund_allocations), 'سببٌ مكتوب'), 'source_in_transfer');
  -- أُنفق كلّه باعتمادٍ قبل الإعداد: انتهى، فلا يُرسل ولا يُنتظر.
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, orphan_id, place_label, method, description, amount, currency, spent_on,
    recorded_by, status, approved_by, approved_at)
  VALUES ('guest_support', _g, 'child', 'LK', pg_temp.child(1), 'كولومبو', 'other', 'أُنفق قبل الإعداد', 25, 'USD', public.transfer_today(),
    pg_temp.who('finance'), 'approved', pg_temp.who('plain'), now());
  PERFORM pg_temp.is('أُنفق كلّه', pg_temp.verdict(_g) || '/' || pg_temp.waits(_g), 'in_fund/false');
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
  PERFORM pg_temp.want('وأُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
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

ROLLBACK;
