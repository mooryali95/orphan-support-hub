-- قراءات شاشات التحويل (20261230210000) — إثبات: كلّ قراءةٍ لا تزيد على حقّ صاحبها، والخطوة التالية تُقال
-- لمن هي له وحده، ورمز الملفّ يصل من يحتاجه، والقديم يُعرف فيُلغى.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE TEMP TABLE tb (k TEXT PRIMARY KEY, id UUID, t TEXT);
GRANT ALL ON tb TO PUBLIC;
CREATE FUNCTION pg_temp.v(_k TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tb WHERE k = _k $$;
CREATE FUNCTION pg_temp.turn(_name TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(x->>'turn' || ':' || (x->>'count'), ',' ORDER BY x->>'batch_no'), '') FROM jsonb_array_elements(pg_temp.as_user(_name, 'transfer_turns()')->'turns') x $$;

SAVEPOINT clean;
SELECT pg_temp.open_a();
INSERT INTO tb (k, id) SELECT 'p' || n, pg_temp.tf_paid(pg_temp.child(n), 50, 'USD', pg_temp.last_month() + 4, CASE n WHEN 1 THEN pg_temp.who('sponsor') END, 'fake') FROM generate_series(1, 3) n;
SELECT pg_temp.settle(pg_temp.v('p' || n), 2) FROM generate_series(1, 2) n;
-- إثبات الثالثة أدخله أحد المعتمِدَين المسمّيَين.
INSERT INTO tb (k, id) SELECT 's3', pg_temp.settle(pg_temp.v('p3'), 2, 'approver2');

-- TS-01 من لا يرى التحويل لا يراه من هنا، والجلسة الضعيفة تُسأل عن عاملها.
DO $$
DECLARE _r TEXT; _j JSONB; _b UUID;
BEGIN
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()));
  _b := (_j->>'batch')::uuid;
  INSERT INTO tb VALUES ('b', _b, _j->>'hash');
  PERFORM pg_temp.want('زائر', 'anon', format('transfer_batch_screen(%L)', _b), 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', 'transfer_turns()', 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', 'org_transfer_screen()', 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', $q$admin_transfer_settlements(ARRAY['x'])$q$, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'guardian', 'viewer', 'pk_entry', 'owner', 'owner_pk', 'stranger'] LOOP
    PERFORM pg_temp.want('ليس من الفريق', _r, format('transfer_batch_screen(%L)', _b), 'not_found');
    IF pg_temp.turn(_r) <> '' THEN RAISE EXCEPTION 'FAIL — % يرى ما ينتظر غيره: %', _r, pg_temp.turn(_r); END IF;
    PERFORM pg_temp.want('إثباتٌ لغير المدير', _r, $q$admin_transfer_settlements(ARRAY['x'])$q$, 'not_authorised');
  END LOOP;
  PERFORM pg_temp.want('لا وجود له', 'approver', format('transfer_batch_screen(%L)', gen_random_uuid()), 'not_found');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'approver', format('transfer_batch_screen(%L)', _b), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'preparer', 'transfer_turns()', 'mfa_required', 'aal1');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'approver', $q$admin_transfer_settlements(ARRAY['x'])$q$, 'mfa_required', 'aal1');
  RAISE NOTICE 'PASS — TS-01: لا قراءة تزيد على حقّ صاحبها';
END $$;

-- TS-02 الخطوة لمن هي له، بالترتيب، ومن أدخل الكشف يعرف أنه لا يعتمد.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _h TEXT := (SELECT t FROM tb WHERE k = 'b'); _j JSONB; _d UUID; _p TEXT;
BEGIN
  IF pg_temp.turn('preparer') <> 'submit:0' OR pg_temp.turn('approver') <> '' OR pg_temp.turn('confirmer') <> '' THEN
    RAISE EXCEPTION 'FAIL — المسوّدة لمن يجهّز: %/%/%', pg_temp.turn('preparer'), pg_temp.turn('approver'), pg_temp.turn('confirmer'); END IF;
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _h), 'ok');
  IF pg_temp.turn('approver') <> 'authorise:0' OR pg_temp.turn('approver2') <> '' OR pg_temp.turn('preparer') <> '' OR pg_temp.turn('plain') <> '' THEN
    RAISE EXCEPTION 'FAIL — الاعتماد لمن لم يُدخل كشفها: %/%', pg_temp.turn('approver'), pg_temp.turn('approver2'); END IF;
  _j := pg_temp.as_user('approver2', format('transfer_batch_screen(%L)', _b));
  IF _j->'why'->>'authorise' <> 'same_person' OR (_j->'can'->>'authorise')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — السبب قبل الضغط: %', _j->'why'; END IF;
  PERFORM pg_temp.want('والخادم يقول مثله', 'approver2', format('transfer_batch_authorise(%L, %L)', _b, _h), 'same_person');
  IF pg_temp.as_user('plain', format('transfer_batch_screen(%L)', _b))->'why'->>'authorise' <> 'not_named'
     OR pg_temp.as_user('approver', format('transfer_batch_screen(%L)', _b))->'why'->'authorise' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL — السبب لغير المسمّى'; END IF;
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _h), 'ok');
  IF pg_temp.turn('approver') <> 'record:0' OR pg_temp.turn('confirmer') <> '' THEN RAISE EXCEPTION 'FAIL — التسجيل لمن اعتمد'; END IF;
  IF pg_temp.as_user('plain', format('transfer_batch_screen(%L)', _b))->'why'->>'record' <> 'other_approver' THEN RAISE EXCEPTION 'FAIL — التسجيل ليس لغيره'; END IF;
  PERFORM pg_temp.want('تسجيل', 'approver', format('transfer_batch_record(%L, %L, 150, %L)', _b, 'REF-S', public.transfer_today()), 'ok');
  IF pg_temp.turn('approver') || pg_temp.turn('confirmer') <> '' THEN RAISE EXCEPTION 'FAIL — لا شيء للمؤكِّد قبل التسليم'; END IF;
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 150, %L)', _b, public.transfer_today(), 'USD'), 'ok');
  _d := pg_temp.row_for(_b, 1); _p := pg_temp.upload(_d);
  -- أقلّ من المستحقّ: تكمله الجهة، ولا يُدعى المؤكِّد إلى صفٍّ لن يُقبل تأكيده.
  PERFORM pg_temp.want('سُلّم أقلّ', 'owner', pg_temp.hand(_d, 40, _p), 'ok');
  IF pg_temp.turn('confirmer') <> '' THEN RAISE EXCEPTION 'FAIL — الناقص ليس للمؤكِّد: %', pg_temp.turn('confirmer'); END IF;
  -- صورةُ الأربعين لا تُثبت الخمسين: المبلغ تغيّر فالإيصال غيرُه.
  PERFORM pg_temp.want('والصورة نفسها', 'owner', pg_temp.hand(_d, 50, _p), 'slip_same');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d)), 'ok');
  PERFORM pg_temp.want('تعذّر', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', pg_temp.row_for(_b, 2), 'family_unreachable'), 'ok');
  IF pg_temp.turn('confirmer') <> 'confirm:2' OR pg_temp.turn('approver') <> '' THEN RAISE EXCEPTION 'FAIL — صفّان للمؤكِّد: %', pg_temp.turn('confirmer'); END IF;
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  PERFORM pg_temp.want('أسرةٌ تنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', pg_temp.row_for(_b, 2), 'الأسرة مسافرة شهراً'), 'ok');
  IF pg_temp.turn('confirmer') <> '' THEN RAISE EXCEPTION 'FAIL — ما بُتّ لا يبقى منتظراً'; END IF;
  -- المال العائد: ينتظر المؤكِّد لا من اقترحه.
  PERFORM pg_temp.want('عاد', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', pg_temp.row_for(_b, 3), public.transfer_today(), 'RET-S', 'غادر الطفل الجهة'), 'ok');
  IF pg_temp.turn('confirmer') <> 'confirm:1' OR pg_temp.turn('approver') <> '' THEN RAISE EXCEPTION 'FAIL — العائد للمؤكِّد: %', pg_temp.turn('confirmer'); END IF;
  RAISE NOTICE 'PASS — TS-02: خطوةٌ واحدة لصاحبها، والسبب قبل الضغط';
END $$;

-- TS-03 من عمل ومتى: البريد المخفى للمدير وحده، ورمز الملفّ للجميع، والمعرّفات للمدير.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _a JSONB := pg_temp.as_user('approver', format('transfer_batch_screen(%L)', _b));
        _c JSONB := pg_temp.as_user('confirmer', format('transfer_batch_screen(%L)', _b)); _g JSONB := pg_temp.as_user('approver', format('transfer_batch_get(%L)', _b));
BEGIN
  IF NOT _a @> _g THEN RAISE EXCEPTION 'FAIL — الشاشة غير القراءة'; END IF;
  IF (SELECT string_agg(s->>'step', ',') FROM jsonb_array_elements(_a->'steps') s) <> 'prepared,submitted,authorised,recorded,received' THEN
    RAISE EXCEPTION 'FAIL — الخطوات: %', _a->'steps'; END IF;
  IF (SELECT string_agg(s->>'step', ',') FROM jsonb_array_elements(_a->'steps') s WHERE (s->>'mine')::boolean) <> 'authorised,recorded' THEN
    RAISE EXCEPTION 'FAIL — خطوتاه: %', _a->'steps'; END IF;
  IF _a::text LIKE '%tw-%@example.test%' OR _a->'steps'->0->>'who' IS NULL OR jsonb_array_length(_a->'named'->'approve') <> 2 OR (_a->'steps'->4) ? 'who' THEN
    RAISE EXCEPTION 'FAIL — الأسماء للمدير مُخفاة: %', _a->'steps'; END IF;
  IF _c::text ~ 'who"|\*\*\*@|"orphan"|"payment"|"guest"' OR _c->'named' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL — الفريق يرى ما للمدير: %', _c; END IF;
  IF (SELECT count(*) FROM jsonb_each(_c->'refs') r WHERE r.value->>'code' LIKE 'TW-%') <> 3
     OR (SELECT count(*) FROM jsonb_each(_a->'refs') r WHERE (r.value->>'payment') IS NOT NULL AND (r.value->>'orphan') IS NOT NULL) <> 3 THEN
    RAISE EXCEPTION 'FAIL — رموز الملفّات: %', _a->'refs'; END IF;
  RAISE NOTICE 'PASS — TS-03: من عمل ومتى، ورمزٌ بلا اسم';
END $$;

-- TS-04 الجهة: قراءتها نفسها ومعها رموز أطفالها وحدهم.
DO $$
DECLARE _j JSONB := pg_temp.as_user('owner', 'org_transfer_screen()'); _o JSONB := pg_temp.as_user('owner', 'org_transfer_batches()');
BEGIN
  IF _j - 'codes' <> _o OR (SELECT count(*) FROM jsonb_each_text(_j->'codes') c WHERE c.value LIKE 'TW-%') <> 3 THEN RAISE EXCEPTION 'FAIL — رموز الجهة: %', _j->'codes'; END IF;
  IF pg_temp.as_user('owner_pk', 'org_transfer_screen()')->'codes' <> '{}'::jsonb THEN RAISE EXCEPTION 'FAIL — جهةٌ رأت رموز غيرها'; END IF;
  PERFORM pg_temp.want('ليس صاحب جهة', 'confirmer', 'org_transfer_screen()', 'not_found');
  PERFORM pg_temp.want('ليس صاحب جهة', 'approver', 'org_transfer_screen()', 'not_found');
  RAISE NOTICE 'PASS — TS-04: رمز كلّ طفلٍ لجهته';
END $$;

-- TS-05 الإثبات القائم بمرجع دفعته، ليُلغى إن خالفه الكشف المصحَّح.
DO $$
DECLARE _ref TEXT; _j JSONB; _p UUID; _s UUID;
BEGIN
  _p := pg_temp.tf_paid(pg_temp.child(4), 50, 'USD', pg_temp.last_month() + 4, NULL, 'fake'); _s := pg_temp.settle(_p, 3);
  _ref := (SELECT COALESCE(provider_payment_id, invoice_no) FROM public.sponsorship_payments WHERE id = _p);
  IF _ref IS NULL THEN RAISE EXCEPTION 'عتاد: دفعةٌ بلا مرجع'; END IF;
  _j := pg_temp.as_user('plain', format('admin_transfer_settlements(ARRAY[%L, %L])', _ref, 'لا-وجود'))->'settlements';
  IF jsonb_array_length(_j) <> 1 OR _j->0->>'id' <> _s::text OR (_j->0->>'net')::numeric <> 47 OR (_j->0->>'in_batch')::boolean OR (_j->0->>'bank')::boolean THEN
    RAISE EXCEPTION 'FAIL — الإثبات القائم: %', _j; END IF;
  _ref := (SELECT COALESCE(provider_payment_id, invoice_no) FROM public.sponsorship_payments WHERE id = pg_temp.v('p1'));
  IF (pg_temp.as_user('plain', format('admin_transfer_settlements(ARRAY[%L])', _ref))->'settlements'->0->>'in_batch')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — إثباتٌ دخل تحويلاً'; END IF;
  PERFORM pg_temp.want('قائمةٌ فارغة', 'plain', 'admin_transfer_settlements(ARRAY[]::text[])', 'bad_rows');
  PERFORM pg_temp.want('إلغاؤه', 'plain', format('admin_transfer_settlement_void(%L, %L)', _s, 'كشفٌ مصحَّح'), 'ok');
  IF pg_temp.as_user('plain', format('admin_transfer_settlements(ARRAY[%L])',
       (SELECT COALESCE(provider_payment_id, invoice_no) FROM public.sponsorship_payments WHERE id = _p)))->'settlements' <> '[]'::jsonb THEN RAISE EXCEPTION 'FAIL — المُلغى يُقرأ قائماً'; END IF;
  RAISE NOTICE 'PASS — TS-05: القديم يُعرف بمرجعه ويُلغى';
END $$;

-- ما بعد هذا كلٌّ في عالمٍ جديد: تحويلٌ واحد، فخطوةُ كلّ شخصٍ هي خطوته فيه.
ROLLBACK TO clean;
SELECT pg_temp.open_a();
CREATE FUNCTION pg_temp.pay(_n INTEGER, _amount NUMERIC) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _p UUID := pg_temp.tf_paid(pg_temp.child(_n), _amount, 'USD', pg_temp.last_month() + 4, NULL, 'fake');
BEGIN PERFORM pg_temp.settle(_p, 0); RETURN _p; END $$;
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: أُريد «%» وجاء «%»', _label, _want, _got; END IF; END $$;
CREATE FUNCTION pg_temp.screen(_name TEXT, _b UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.as_user(_name, format('transfer_batch_screen(%L)', _b)) $$;
SAVEPOINT ts;

-- TS-06 وصل بعملةٍ أخرى بسعرٍ بعيد: ينتظر مديراً لم يشارك، ولا يُدعى المؤكِّد إلى ما سيُرفض.
DO $$
DECLARE _b UUID; _d UUID; _t DATE := public.transfer_today(); _j JSONB;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.pay(5, 100); PERFORM pg_temp.pay(6, 100); PERFORM pg_temp.pay(7, 100); _b := pg_temp.send('REF-TS6'); _d := pg_temp.row_for(_b, 5);
  PERFORM pg_temp.want('عاد نصيبٌ قبل أن يصل', 'approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', pg_temp.row_for(_b, 6), _t, 'BACK-TS6', 'أعاده البنك'), 'ok');
  PERFORM pg_temp.is('وعائدٌ للمؤكِّد', pg_temp.turn('confirmer'), 'confirm:1');
  PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_return_decide(%L, true, %L)', (SELECT id FROM public.transfer_returns WHERE batch_id = _b), 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('وصل قليل', 'owner', format('org_batch_received(%L, %L, 1000, %L)', _b, _t, 'LKR'), 'ok');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 500, pg_temp.upload(_d), 'LKR'), 'ok');
  PERFORM pg_temp.want('وعاد من عندها نصيبٌ منه', 'approver', format('transfer_return_propose(%L, %L, %L, 500, %L)', pg_temp.row_for(_b, 7), _t, 'BACK-TS6-2', 'لم تُوجد الأسرة'), 'ok');
  PERFORM pg_temp.is('لا يُدعى المؤكِّد إلى رفض', pg_temp.turn('confirmer'), '');
  PERFORM pg_temp.is('ويُدعى مديرٌ لم يشارك، لا من اعتمد ولا الجهة ولا الفريق', concat_ws('/', pg_temp.turn('plain'), pg_temp.turn('approver'), pg_temp.turn('preparer'), pg_temp.turn('owner')), 'accept:0///');
  PERFORM pg_temp.want('قُبل', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  PERFORM pg_temp.is('ثم يُدعى المؤكِّد', concat_ws('/', pg_temp.turn('confirmer'), pg_temp.turn('plain')), 'confirm:2/');
  PERFORM pg_temp.is('وما كان في الطريق ناقصٌ ما أعاده البنك', (pg_temp.screen('confirmer', _b)->>'expected')::numeric::text, '200.00');
  _j := pg_temp.screen('approver', _b)->'accepted';
  PERFORM pg_temp.is('ومن قبله ولِمَ، مخفى البريد', (_j->>'reason') || '/' || (_j->>'who' = public.mask_email('tw-plain@example.test')) || '/' || (_j->>'at' IS NOT NULL), 'رأيت إشعار البنك/true/true');
  PERFORM pg_temp.is('وللمدير وحده', pg_temp.screen('confirmer', _b)->>'accepted', NULL);
  RAISE NOTICE 'PASS — TS-06: ما وصل على غير سعره ينتظر من يقبله، ويُدعى إليه';
END $$;
ROLLBACK TO ts;

-- TS-07 قيل إنه لم يُرسل: يُسأل من اعتمده أوّلاً. ومن غاب معتمِدُه يسجّله مسمّى غيره، والخطوة باسم من سجّل.
DO $$
DECLARE _b UUID; _j JSONB;
BEGIN
  PERFORM pg_temp.pay(5, 100);
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month())); _b := (_j->>'batch')::uuid;
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('قيل لم يُرسل', 'plain', format('transfer_batch_not_sent(%L, %L)', _b, 'لا أثر له في كشف البنك'), 'ok');
  PERFORM pg_temp.is('يُسأل من اعتمده، ويعتمد غيره', pg_temp.turn('approver') || '/' || pg_temp.turn('approver2'), 'recheck:0/authorise:0');
  _j := pg_temp.screen('approver', _b);
  PERFORM pg_temp.is('ويعرف من قاله ولِمَ', concat_ws('/', _j->'why'->>'record', _j->'can'->>'record', _j->'not_sent'->>'reason', (_j->'not_sent'->>'mine')), 'true/لا أثر له في كشف البنك/false');
  PERFORM pg_temp.is('ولغير المدير لا شيء', pg_temp.screen('confirmer', _b)->>'not_sent', NULL);
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, (SELECT lines_hash FROM public.transfer_batches WHERE id = _b)), 'ok');
  -- لم يعد مديراً: يسجّله المعتمِد الآخر.
  DELETE FROM public.user_roles WHERE user_id = pg_temp.who('approver') AND role = 'admin';
  PERFORM pg_temp.is('ينتقل إلى المعتمِد الآخر', pg_temp.turn('approver2') || '/' || COALESCE(pg_temp.screen('approver2', _b)->'why'->>'record', 'لا مانع') || '/' || (pg_temp.screen('approver2', _b)->'can'->>'record_reason'), 'record:0/لا مانع/true');
  PERFORM pg_temp.want('سجّله غيره', 'approver2', format('transfer_batch_record(%L, %L, 100, %L, %L)', _b, 'REF-TS7', public.transfer_today(), 'زالت صفة من اعتمده'), 'ok');
  PERFORM pg_temp.is('والخطوة باسم من سجّل', (SELECT string_agg((s->>'step') || ':' || (s->>'mine'), ',') FROM jsonb_array_elements(pg_temp.screen('approver2', _b)->'steps') s WHERE s->>'step' IN ('authorised', 'recorded')), 'authorised:false,recorded:true');
  RAISE NOTICE 'PASS — TS-07: ما قيل إنه لم يُرسل يعود إلى من يعرف، والتسجيل باسم صاحبه';
END $$;
ROLLBACK TO ts;

-- TS-08 مديرٌ يملك الجهة: لا خطوة له، ولا إثبات مالها، ولا أسماء ولا معرّفات ولو فتح تحويلها.
DO $$
DECLARE _p UUID := pg_temp.pay(5, 100); _b UUID := pg_temp.send('REF-TS8'); _j JSONB; _ref TEXT;
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin') ON CONFLICT DO NOTHING;
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 90, %L)', _b, public.transfer_today(), 'USD'), 'ok');
  _ref := (SELECT COALESCE(provider_payment_id, invoice_no) FROM public.sponsorship_payments WHERE id = _p);
  PERFORM pg_temp.is('لا خطوة له، ولغيره', pg_temp.turn('owner') || '/' || pg_temp.turn('plain'), '/accept:0');
  PERFORM pg_temp.is('ولا إثبات', (pg_temp.as_user('owner', format('admin_transfer_settlements(ARRAY[%L])', _ref))->'settlements')::text, '[]');
  PERFORM pg_temp.is('ولغيره', jsonb_array_length(pg_temp.as_user('plain', format('admin_transfer_settlements(ARRAY[%L])', _ref))->'settlements')::text, '1');
  -- وتبدّل مالك الجهة: المدير الذي كان يُدعى إلى قبول ما وصلها صار صاحبها.
  UPDATE public.care_organizations SET owner_id = pg_temp.who('plain') WHERE id = pg_temp.org_a();
  PERFORM pg_temp.is('ولا خطوة لمن صار مالكها', pg_temp.turn('plain'), '');
  UPDATE public.care_organizations SET owner_id = pg_temp.who('owner') WHERE id = pg_temp.org_a();
  _j := pg_temp.screen('owner', _b);
  PERFORM pg_temp.is('ولا اسم ولا معرّف', (_j::text ~ '"who"|\*\*\*|"orphan"|"payment"|"guest"') || '/' || COALESCE(_j->>'named', 'لا أحد'), 'false/لا أحد');
  RAISE NOTICE 'PASS — TS-08: من يستلم المال لا يرى ما للمدير فيه';
END $$;
ROLLBACK TO ts;

-- TS-09 جهةٌ سُحب اعتمادها ومالٌ عندها: رموز أطفالها باقية، فلا يختلط اسمان وهي تُتمّ التسليم.
DO $$
DECLARE _b UUID; _j JSONB;
BEGIN
  PERFORM pg_temp.pay(5, 100); _b := pg_temp.send('REF-TS9');
  UPDATE public.care_organizations SET status = 'suspended' WHERE id = pg_temp.org_a();
  _j := pg_temp.as_user('owner', 'org_transfer_screen()');
  PERFORM pg_temp.is('رمز الطفل', _j->'codes'->>(pg_temp.row_for(_b, 5)::text), 'TW-5');
  RAISE NOTICE 'PASS — TS-09: من سُحب اعتماده يُتمّ ما عنده برموزه';
END $$;
ROLLBACK TO ts;

-- TS-10 أعاد البنك نصيباً قبل أن يصل الباقي: المستحقّ للآخر يُحسب ممّا كان في الطريق، فالناقص ليس للمؤكِّد.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _s TEXT;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.pay(5, 100); PERFORM pg_temp.pay(6, 100); _b := pg_temp.send('REF-TS10'); _d := pg_temp.row_for(_b, 5);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', pg_temp.row_for(_b, 6), _t, 'BACK-TS10', 'أعاده البنك'));
  PERFORM pg_temp.want('عاد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 30000, %L)', _b, _t, 'LKR'), 'ok'); _s := pg_temp.upload(_d);
  PERFORM pg_temp.want('سُلّم نصفه', 'owner', pg_temp.hand(_d, 15000, _s, 'LKR'), 'ok');
  PERFORM pg_temp.is('الناقص للجهة لا للمؤكِّد', pg_temp.turn('confirmer'), '');
  PERFORM pg_temp.want('أُكمل', 'owner', pg_temp.hand(_d, 30000, pg_temp.upload(_d), 'LKR'), 'ok');
  PERFORM pg_temp.is('ثم للمؤكِّد', pg_temp.turn('confirmer'), 'confirm:1');
  RAISE NOTICE 'PASS — TS-10: المستحقّ واحدٌ في كلّ قراءة';
END $$;
ROLLBACK TO ts;

-- TS-11 مالٌ ناقصٌ في الحساب بعد أن استقرّ كلّ صفّ: يُدعى المعتمِد. وعائدٌ على تحويلٍ أُغلق: يُدعى المؤكِّد.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.pay(5, 100); PERFORM pg_temp.pay(6, 100); _b := pg_temp.send('REF-TS11');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 200, %L)', _b, _t, 'USD'), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 95, %L)', pg_temp.row_for(_b, 5), _t, 'BACK-TS11', 'لم تُوجد الأسرة'));
  PERFORM pg_temp.want('عاد ناقصاً', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته ناقصاً رسمه'), 'ok');
  PERFORM pg_temp.is('والآخر ما زال عند الجهة', pg_temp.turn('approver'), '');
  _d := pg_temp.row_for(_b, 6);
  PERFORM pg_temp.want('تعذّر', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d, 'family_unreachable'), 'ok');
  PERFORM pg_temp.want('تنتظر', 'confirmer', format('transfer_family_wait(%L, %L)', _d, 'سافرت الأسرة'), 'ok');
  PERFORM pg_temp.is('بقي ما ينقص: للمعتمِدَين وحدهما', concat_ws('/', pg_temp.turn('approver'), pg_temp.turn('approver2'), pg_temp.turn('plain')), 'gap:0/gap:0/');
  _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', pg_temp.row_for(_b, 5), 'رسمٌ أخذه البنك'));
  PERFORM pg_temp.is('ثم للمؤكِّد', pg_temp.turn('approver') || '/' || pg_temp.turn('confirmer'), '/confirm:1');
  PERFORM pg_temp.want('قُبل النقص', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'كشف البنك يُظهر الرسم'), 'ok');
  PERFORM pg_temp.is('أُغلق', (SELECT (closed_at IS NOT NULL)::text FROM public.transfer_batches WHERE id = _b), 'true');
  PERFORM pg_temp.want('ثم عاد نصيبُ التي تنتظر', 'approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', _d, _t, 'BACK-TS11-2', 'لم تعد الأسرة'), 'ok');
  PERFORM pg_temp.is('ولو أُغلق يُدعى المؤكِّد', pg_temp.turn('confirmer'), 'confirm:1');
  RAISE NOTICE 'PASS — TS-11: لا يبقى مالٌ خارج الحساب ولا أحد يُدعى إليه';
END $$;
ROLLBACK;
