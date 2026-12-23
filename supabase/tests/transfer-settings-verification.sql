-- إعداد التحويل وإثباته المالي (20261230202000) — إثبات: مديران وثلاثة أشخاصٍ مختلفين ومسؤول حماية
-- ومرجع حساب، وكلّ رفضٍ بسببه، ولا عمود زائد في كشف المزوّد، ولا مال جديد حيث لا يُرسَل.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

CREATE FUNCTION pg_temp.propose(_over JSONB DEFAULT '{}'::jsonb) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_transfer_setting_propose(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L)',
    v->>'country', v->>'org', v->>'policy', v->>'account', v->>'start',
    translate(v->>'prep', '[]"', '{}'), translate(v->>'appr', '[]"', '{}'), translate(v->>'conf', '[]"', '{}'), v->>'days', v->>'reason')
  FROM (SELECT jsonb_build_object('country', 'LK', 'org', pg_temp.org_a(), 'policy', 'wamy_bears', 'account', 'مستفيد 7781',
    'start', pg_temp.last_month(), 'prep', jsonb_build_array(pg_temp.who('preparer')), 'appr', jsonb_build_array(pg_temp.who('approver')),
    'conf', jsonb_build_array(pg_temp.who('confirmer')), 'days', 35, 'reason', 'جهة الرعاية الأولى في سريلانكا') || _over AS v) q
$$;

-- TS-01 من يقترح: مديرٌ بعاملين وحده.
DO $$
DECLARE _r TEXT;
BEGIN
  PERFORM pg_temp.want('اقتراح الزائر', 'anon', pg_temp.propose(), 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'preparer'] LOOP
    PERFORM pg_temp.want('اقتراح من ليس مديراً', _r, pg_temp.propose(), 'not_authorised');
    PERFORM pg_temp.want('قراءة الإعداد', _r, 'admin_transfer_settings()', 'not_authorised');
    PERFORM pg_temp.want('قرار الإعداد', _r, format('admin_transfer_setting_decide(%L, true, %L, true)', gen_random_uuid(), 'سببٌ مكتوبٌ كاف'), 'not_authorised');
  END LOOP;
  PERFORM pg_temp.want('مديرٌ بجلسةٍ ضعيفة', 'proposer', pg_temp.propose(), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('قراءةٌ بجلسةٍ ضعيفة', 'proposer', 'admin_transfer_settings()', 'mfa_required', 'aal1');
  RAISE NOTICE 'PASS — TS-01: الإعداد لمديرٍ بعاملين';
END $$;

-- TS-02 كلّ شرطٍ برمزه.
DO $$
DECLARE _p JSONB := jsonb_build_array(pg_temp.who('preparer')); _c RECORD;
BEGIN
  FOR _c IN SELECT * FROM (VALUES
    ('{"reason":"قصير"}'::jsonb, 'reason_required'), ('{"country":"AL"}', 'bad_country'), ('{"country":"PK"}', 'bad_org'),
    ('{"org":"aa000000-0000-4000-8000-00000000000b"}', 'bad_org'), ('{"policy":"half"}', 'bad_policy'), ('{"account":" x "}', 'bad_account'),
    (jsonb_build_object('start', pg_temp.last_month() + 3), 'bad_start_month'), ('{"start":"2099-01-01"}', 'bad_start_month'),
    ('{"days":3}', 'bad_days'), ('{"prep":[]}', 'bad_people'), (jsonb_build_object('prep', jsonb_build_array(gen_random_uuid())), 'bad_people'),
    (jsonb_build_object('conf', _p), 'same_person'), (jsonb_build_object('prep', _p || _p), 'same_person'),
    (jsonb_build_object('prep', jsonb_build_array(pg_temp.who('owner'))), 'person_is_org'),
    (jsonb_build_object('prep', jsonb_build_array(pg_temp.who('viewer'))), 'role_mismatch'),
    (jsonb_build_object('prep', jsonb_build_array(pg_temp.who('pk_entry'))), 'role_mismatch'),
    (jsonb_build_object('appr', jsonb_build_array(pg_temp.who('supervisor'))), 'role_mismatch'),
    (jsonb_build_object('conf', jsonb_build_array(pg_temp.who('entry'))), 'role_mismatch')) v(o, code) LOOP
    PERFORM pg_temp.want('شرط الاقتراح ' || _c.o::text, 'proposer', pg_temp.propose(_c.o), _c.code);
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.transfer_settings) THEN RAISE EXCEPTION 'FAIL — اقتراحٌ مرفوض ترك صفّاً'; END IF;
  RAISE NOTICE 'PASS — TS-02: ثمانية عشر رفضاً بأسبابها، ولا صفّ بعدها';
END $$;

-- TS-03 القرار: مديرٌ آخر، وعاملٌ ثانٍ لكلّ مسمّى، ومسؤول حماية، ولا مال كفالةٍ مخصَّصٌ من شهر البدء.
DO $$
DECLARE _id UUID; _id2 UUID; _j JSONB; _ok BOOLEAN; _s UUID; _a UUID; _d TEXT := ', true, ''راجعت الأسماء والحساب'', true)';
BEGIN
  _j := pg_temp.as_user('proposer', pg_temp.propose()); _id := (_j->>'id')::uuid;
  IF _id IS NULL OR public.pilot_country_ready('LK') THEN RAISE EXCEPTION 'FAIL — الاقتراح وحده: %', _j; END IF;
  _d := format('admin_transfer_setting_decide(%L', _id) || _d;
  PERFORM pg_temp.want('المقترح يفعّل', 'proposer', _d, 'same_admin');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'decider', _d, 'mfa_required', 'aal1');
  -- النظام لا يرى إلا حسابات: من يفعّل يقول إنه يعرف الثلاثة، وإلا لم يُفعَّل.
  PERFORM pg_temp.want('لم يقل إنه يعرفهم', 'decider', replace(_d, ', true)', ')'), 'people_unknown');
  PERFORM pg_temp.want('بلا سبب', 'decider', format('admin_transfer_setting_decide(%L, true, %L, true)', _id, 'لا'), 'reason_required');
  PERFORM pg_temp.want('لا وجود له', 'decider', format('admin_transfer_setting_decide(%L, true, %L, true)', gen_random_uuid(), 'سببٌ مكتوبٌ كاف'), 'not_found');
  DELETE FROM auth.mfa_factors WHERE user_id = pg_temp.who('confirmer');
  PERFORM pg_temp.want('مسمّى بلا عاملٍ ثانٍ', 'decider', _d, 'person_without_mfa');
  INSERT INTO auth.mfa_factors (user_id, status) VALUES (pg_temp.who('confirmer'), 'unverified');
  PERFORM pg_temp.want('عاملٌ غير موثَّق', 'decider', _d, 'person_without_mfa');
  UPDATE auth.mfa_factors SET status = 'verified' WHERE user_id = pg_temp.who('confirmer');
  PERFORM pg_temp.want('بلا مسؤول حماية', 'decider', _d, 'no_safeguarding_officer');
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by, revoked_at) VALUES (pg_temp.who('officer'), pg_temp.who('decider'), now());
  PERFORM pg_temp.want('مسؤول حمايةٍ سُحبت صفته', 'decider', _d, 'no_safeguarding_officer');
  UPDATE public.cc_safeguarding_officers SET revoked_at = NULL;
  -- الدور يُعاد فحصه عند القرار لا عند الاقتراح وحده.
  DELETE FROM public.user_roles WHERE user_id = pg_temp.who('approver') AND role = 'admin';
  PERFORM pg_temp.want('المعتمِد لم يعد مديراً', 'decider', _d, 'role_mismatch');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('approver'), 'admin');

  -- مالُ كفالةٍ خُصّص في سجلّ الدعم من شهر البدء: يُرفض التفعيل حتى يُلغى.
  PERFORM pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor'));
  SELECT id INTO _s FROM public.sponsorships WHERE sponsor_id = pg_temp.who('sponsor');
  _j := pg_temp.as_user('finance', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, 5, %L, %L)',
    'sponsorship', _s, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', 'USD', pg_temp.last_month() + 5));
  _a := (_j->>'id')::uuid;
  IF _a IS NULL THEN RAISE EXCEPTION 'FAIL — تخصيص الكفالة قبل الإعداد: %', _j; END IF;
  _j := pg_temp.as_user('decider', _d);
  IF _j->>'code' <> 'fund_allocations_exist' OR (_j->>'count')::int <> 1 THEN RAISE EXCEPTION 'FAIL — مالٌ مخصَّص لم يمنع التفعيل: %', _j; END IF;
  PERFORM pg_temp.as_user('finance', format('admin_fund_allocation_void(%L, %L)', _a, 'أُلغي للاختبار'));

  PERFORM pg_temp.want('التفعيل', 'decider', _d, 'ok');
  IF NOT (SELECT (detail->>'people_known')::boolean FROM public.transfer_audit WHERE action = 'setting_activate' AND entity_id = _id) THEN RAISE EXCEPTION 'FAIL — قولُه إنه يعرفهم لم يُكتب'; END IF;
  PERFORM pg_temp.want('قرارٌ ثانٍ', 'decider', _d, 'not_found');
  IF NOT public.pilot_country_ready('LK') OR public.pilot_country_ready('PK') THEN RAISE EXCEPTION 'FAIL — pilot_country_ready'; END IF;
  -- وبعده لا تُخصَّص كفالة أطفال هذه الجهة من سجلّ الدعم أصلاً.
  PERFORM pg_temp.want('تخصيصٌ بعد الإعداد', 'finance', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, 5, %L, %L)',
    'sponsorship', _s, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', 'USD', pg_temp.last_month() + 5), 'source_in_transfer');

  -- الصفّ لا يُعدَّل ولا يُحذف: تغيير الحساب أو الأشخاص إعدادٌ جديد بمديرين، والقديم يتقاعد.
  FOREACH _d IN ARRAY ARRAY['UPDATE public.transfer_settings SET bank_account_ref = ''حسابٌ آخر''',
      'UPDATE public.transfer_settings SET approvers = preparers', 'UPDATE public.transfer_settings SET status = ''proposed''',
      'DELETE FROM public.transfer_settings'] LOOP
    _ok := false;
    BEGIN EXECUTE _d; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — إعدادٌ معتمد تغيّر: %', _d; END IF;
  END LOOP;
  _j := pg_temp.as_user('decider', pg_temp.propose('{"account":"مستفيد 9900"}')); _id2 := (_j->>'id')::uuid;
  PERFORM pg_temp.want('إعدادٌ جديد', 'proposer', format('admin_transfer_setting_decide(%L, true, %L, true)', _id2, 'تغيّر حساب الجهة'), 'ok');
  IF (SELECT status FROM public.transfer_settings WHERE id = _id) <> 'retired'
     OR (SELECT count(*) FROM public.transfer_settings WHERE status = 'active') <> 1 THEN
    RAISE EXCEPTION 'FAIL — إعدادان فعّالان لجهةٍ واحدة'; END IF;
  _j := pg_temp.as_user('decider', pg_temp.propose());
  PERFORM pg_temp.want('الرفض يُسجَّل', 'proposer', format('admin_transfer_setting_decide(%L, false, %L)', _j->>'id', 'الحساب غير صحيح'), 'ok');
  IF (SELECT count(*) FROM public.transfer_audit WHERE action IN ('setting_propose', 'setting_activate', 'setting_refuse')) <> 6 THEN
    RAISE EXCEPTION 'FAIL — التدقيق ناقص'; END IF;
  RAISE NOTICE 'PASS — TS-03: القرار لمديرٍ آخر بكلّ شروطه، والإعداد لا يُعدَّل بل يُستبدل';
END $$;

-- TS-04 ما تعيده القراءة: أسماء مقنَّعة وعلامة العامل الثاني، بلا بريدٍ كامل.
DO $$
DECLARE _j JSONB := pg_temp.as_user('decider', 'admin_transfer_settings()');
BEGIN
  IF _j::text LIKE '%tw-approver@example.test%' OR _j::text NOT LIKE '%مستفيد 9900%' OR jsonb_array_length(_j->'settings') <> 3
     OR NOT (_j->>'officer')::boolean OR jsonb_array_length(_j->'orgs') <> 2 THEN RAISE EXCEPTION 'FAIL — قراءة الإعداد: %', _j; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'people') p WHERE p->>'role' = 'viewer') THEN
    RAISE EXCEPTION 'FAIL — المشاهد عُرض ممّن يُسمَّون'; END IF;
  RAISE NOTICE 'PASS — TS-04: القراءة مقنَّعة';
END $$;

-- TS-05 المال الجديد: الطفل في جهةٍ لها إعداد فقط، والحجز يغلقه بجوابٍ محايد.
DO $$
DECLARE _ex UUID; _j JSONB; _ok BOOLEAN;
BEGIN
  IF NOT (pg_temp.as_user('anon', format('transfer_support_open(%L)', pg_temp.child(2))))::boolean
     OR (pg_temp.as_user('anon', format('transfer_support_open(%L)', pg_temp.child(9))))::boolean
     OR (pg_temp.as_user('sponsor', format('transfer_support_open(%L)', gen_random_uuid())))::boolean THEN
    RAISE EXCEPTION 'FAIL — transfer_support_open لا يتبع الإعداد'; END IF;
  -- الملفّ نفسه سليم في الدولتين: الفرق إعداد الجهة وحده.
  IF NOT public.golden_accepts_new_support(pg_temp.child(9)) THEN RAISE EXCEPTION 'FAIL — ملفّ باكستان ليس سليماً'; END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_child_support(pg_temp.child(9), 20, 'USD', repeat('9', 64));
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'country_not_ready'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ضيفٌ بدأ كفالةً في دولةٍ بلا إعداد'; END IF;
  PERFORM public.create_guest_child_support(pg_temp.child(2), 20, 'USD', repeat('8', 64));

  _j := pg_temp.as_user('officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(2), 'safeguarding', 'ملاحظةٌ للمسؤول'));
  IF public.golden_accepts_new_support(pg_temp.child(2)) OR public.transfer_support_open(pg_temp.child(2))
     OR NOT public.golden_accepts_new_support(pg_temp.child(3)) THEN RAISE EXCEPTION 'FAIL — حجز الطفل لم يغلق المال الجديد'; END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_child_support(pg_temp.child(2), 20, 'USD', repeat('7', 64));
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'file_under_verification'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الحجز كشف نفسه بجوابٍ غير الملفّ المغلق'; END IF;
  PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', _j->>'id', 'انتهت المراجعة'));
  IF NOT public.transfer_support_open(pg_temp.child(2)) THEN RAISE EXCEPTION 'FAIL — رفع الحجز لم يفتح'; END IF;
  _j := pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'org', pg_temp.org_a(), 'review', 'مراجعة الجهة'));
  IF public.transfer_support_open(pg_temp.child(2)) OR public.transfer_support_open(pg_temp.child(3)) THEN
    RAISE EXCEPTION 'FAIL — حجز الجهة لم يغلق أطفالها'; END IF;
  PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', _j->>'id', 'انتهت المراجعة'));
  RAISE NOTICE 'PASS — TS-05: لا مال جديد حيث لا يُرسَل، والجواب محايد';
END $$;

-- TS-06 ملكية الجهة: جلسةٌ قوية، ولا إلى شخصٍ مسمّى.
DO $$
DECLARE _ok BOOLEAN; _c RECORD; _t UUID; _org UUID := pg_temp.org_a(); _own UUID := pg_temp.who('owner');
BEGIN
  -- مديرٌ بلا عاملٍ موثَّق: `is_admin` تقبل جلسته الضعيفة، والحارس لا يقبلها لنقل الملكية.
  DELETE FROM auth.mfa_factors WHERE user_id = pg_temp.who('plain');
  FOR _c IN SELECT * FROM (VALUES ('plain', 'aal1', 'stranger', 'mfa_required'), ('plain', 'aal2', 'confirmer', 'person_is_org'),
                                  ('plain', 'aal2', 'approver', 'person_is_org')) v(who, aal, target, code) LOOP
    _ok := false; _t := pg_temp.who(_c.target);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who(_c.who), 'role', 'authenticated', 'aal', _c.aal)::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN UPDATE public.care_organizations SET owner_id = _t WHERE id = _org;
    EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = _c.code; END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ملكية الجهة انتقلت (% %)', _c.target, _c.aal; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  _t := pg_temp.who('stranger');
  SET LOCAL ROLE authenticated;
  UPDATE public.care_organizations SET owner_id = _t WHERE id = _org;
  RESET ROLE;
  IF (SELECT owner_id FROM public.care_organizations WHERE id = _org) <> _t THEN
    RAISE EXCEPTION 'FAIL — مديرٌ بجلسةٍ قوية لم يستطع نقل الملكية'; END IF;
  SET LOCAL ROLE authenticated;
  UPDATE public.care_organizations SET owner_id = _own WHERE id = _org;
  RESET ROLE;
  RAISE NOTICE 'PASS — TS-06: ملكية الجهة لا تنتقل بجلسةٍ ضعيفة ولا إلى مسمّى';
END $$;

-- TS-07 كشف المزوّد.
CREATE FUNCTION pg_temp.imp(_rows JSONB, _dry BOOLEAN DEFAULT false, _hash TEXT DEFAULT repeat('a', 64)) RETURNS text LANGUAGE sql AS $$
  SELECT format('transfer_settlement_import(%L::jsonb, %L, %L)', _rows, _hash, _dry) $$;
CREATE FUNCTION pg_temp.row_of(_ref TEXT, _over JSONB DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('payment_ref', _ref, 'currency', 'USD', 'gross', '40.00', 'fee', '1.50', 'net', '38.50',
    'settled_on', (pg_temp.last_month() + 9)::text, 'payout_ref', 'PO-100') || _over $$;
DO $$
DECLARE _r TEXT; _p1 UUID; _p2 UUID; _g UUID; _pk UUID; _m UUID; _j JSONB; _i1 TEXT; _ig TEXT; _ipk TEXT; _im TEXT; _codes TEXT; _s UUID;
BEGIN
  _p1 := pg_temp.tf_paid(pg_temp.child(3), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake');
  _p2 := pg_temp.tf_paid(pg_temp.child(4), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake');
  _m := pg_temp.tf_paid(pg_temp.child(5), 40, 'USD', pg_temp.last_month() + 4);
  _pk := pg_temp.tf_paid(pg_temp.child(9), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake');
  _g := pg_temp.tf_claimed_guest(pg_temp.child(6), 25, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor2'));
  SELECT invoice_no INTO _i1 FROM public.sponsorship_payments WHERE id = _p1;
  SELECT invoice_no INTO _im FROM public.sponsorship_payments WHERE id = _m;
  SELECT invoice_no INTO _ipk FROM public.sponsorship_payments WHERE id = _pk;
  SELECT receipt_no INTO _ig FROM public.guest_supports WHERE id = _g;

  PERFORM pg_temp.want('كشف الزائر', 'anon', pg_temp.imp('[]'), 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'confirmer', 'pk_entry'] LOOP
    PERFORM pg_temp.want('كشف من ليس مسمّى', _r, pg_temp.imp(jsonb_build_array(pg_temp.row_of(_i1))), 'not_authorised');
  END LOOP;
  PERFORM pg_temp.want('كشفٌ بجلسةٍ ضعيفة', 'preparer', pg_temp.imp(jsonb_build_array(pg_temp.row_of(_i1))), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('بصمة ملفٍّ فاسدة', 'finance', pg_temp.imp(jsonb_build_array(pg_temp.row_of(_i1)), false, 'x'), 'bad_file');
  PERFORM pg_temp.want('كشفٌ فارغ', 'finance', pg_temp.imp('[]'), 'bad_rows');
  PERFORM pg_temp.want('كشفٌ فيه بريد متبرّع', 'finance', pg_temp.imp(jsonb_build_array(pg_temp.row_of(_i1, '{"email":"a@b.c"}'))), 'bad_columns');

  _j := pg_temp.as_user('finance', pg_temp.imp(jsonb_build_array(
    pg_temp.row_of('x'), pg_temp.row_of('لا وجود له'), pg_temp.row_of(_im), pg_temp.row_of(_i1, '{"currency":"EUR"}'),
    pg_temp.row_of(_i1, '{"gross":"39.00","net":"37.50"}'), pg_temp.row_of(_i1, '{"net":"39.00"}'), pg_temp.row_of(_i1, '{"fee":"-1"}'),
    pg_temp.row_of(_i1, jsonb_build_object('settled_on', pg_temp.last_month())), pg_temp.row_of(_i1, '{"settled_on":"2099-01-01"}'),
    pg_temp.row_of(_i1, '{"settled_on":"2026-02-31"}'), pg_temp.row_of(_i1, '{"payout_ref":"  "}'),
    pg_temp.row_of(_ig, '{"gross":"25.00","fee":"1.00","net":"24.00"}'), pg_temp.row_of((SELECT provider_payment_id FROM public.sponsorship_payments WHERE id = _p1)), pg_temp.row_of(_i1),
    pg_temp.row_of(_i1, '{"fee":"2.00","net":"38.00"}'))));
  SELECT string_agg(x->>'code', ',' ORDER BY (x->>'row')::int) INTO _codes FROM jsonb_array_elements(_j->'rows') x;
  IF _codes <> 'bad_ref,source_unknown,manual_payment,currency_mismatch,gross_mismatch,bad_sum,bad_amount,bad_date,bad_date,bad_date,bad_payout_ref,created,created,duplicate,already_settled'
     OR (_j->>'created')::int <> 2 THEN RAISE EXCEPTION 'FAIL — رموز الكشف: %', _codes; END IF;
  IF (SELECT array_agg(net ORDER BY net) FROM public.payment_settlements WHERE evidence = 'provider') <> ARRAY[24.00, 38.50] THEN
    RAISE EXCEPTION 'FAIL — المسجَّل من الكشف ليس الصافي الحقيقي'; END IF;
  -- غير المدفوعة، والملتبسة بين مصدرين.
  -- الحارس يمنع رجوع المدفوعة؛ تُصنع الحالة بلا مشغّلات.
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorship_payments SET status = 'failed' WHERE id = _p2;
  SET LOCAL session_replication_role = origin;
  UPDATE public.guest_supports SET provider_payment_id = (SELECT provider_payment_id FROM public.sponsorship_payments WHERE id = _p2) WHERE id = _g;
  _j := pg_temp.as_user('finance', pg_temp.imp(jsonb_build_array(pg_temp.row_of((SELECT invoice_no FROM public.sponsorship_payments WHERE id = _p2)),
                                                               pg_temp.row_of((SELECT provider_payment_id FROM public.sponsorship_payments WHERE id = _p2)))));
  IF _j->'rows'->0->>'code' <> 'source_not_paid' OR _j->'rows'->1->>'code' <> 'source_ambiguous' THEN RAISE EXCEPTION 'FAIL — مصدرٌ ملتبس: %', _j; END IF;
  SET LOCAL session_replication_role = replica;
  UPDATE public.sponsorship_payments SET status = 'paid' WHERE id = _p2;
  SET LOCAL session_replication_role = origin;

  -- المُعِدّ في دولته وحدها: دفعة باكستان عنده كأنها لا وجود لها، والمعاينة لا تكتب.
  _j := pg_temp.as_user('preparer', pg_temp.imp(jsonb_build_array(pg_temp.row_of(_ipk), pg_temp.row_of((SELECT invoice_no FROM public.sponsorship_payments WHERE id = _p2))), true));
  IF _j->'rows'->0->>'code' <> 'source_unknown' OR _j->'rows'->1->>'code' <> 'created' OR NOT (_j->>'dry')::boolean
     OR EXISTS (SELECT 1 FROM public.payment_settlements WHERE payment_id = _p2) THEN RAISE EXCEPTION 'FAIL — المعاينة كتبت أو كشفت دولةً أخرى: %', _j; END IF;
  IF (SELECT count(*) FROM public.transfer_audit WHERE action = 'settlement_import') <> 2 THEN RAISE EXCEPTION 'FAIL — تدقيق الكشف'; END IF;

  -- إلغاء إثباتٍ خطأ: مديرٌ بسبب، ولا يُلغى ما هو في تحويلٍ حيّ ولا إثبات البنك.
  SELECT id INTO _s FROM public.payment_settlements WHERE payment_id = _p1;
  PERFORM pg_temp.want('إلغاءٌ من المُعِدّ', 'preparer', format('admin_transfer_settlement_void(%L, %L)', _s, 'صفٌّ خطأ في الكشف'), 'not_authorised');
  PERFORM pg_temp.want('إلغاءٌ بلا سبب', 'finance', format('admin_transfer_settlement_void(%L, %L)', _s, 'لا'), 'reason_required');
  PERFORM pg_temp.want('الإلغاء', 'finance', format('admin_transfer_settlement_void(%L, %L)', _s, 'صفٌّ خطأ في الكشف'), 'ok');
  PERFORM pg_temp.want('إلغاءٌ ثانٍ', 'finance', format('admin_transfer_settlement_void(%L, %L)', _s, 'صفٌّ خطأ في الكشف'), 'not_found');
  _j := pg_temp.as_user('finance', pg_temp.imp(jsonb_build_array(pg_temp.row_of(_i1, '{"fee":"2.00","net":"38.00"}'))));
  IF (_j->>'created')::int <> 1 THEN RAISE EXCEPTION 'FAIL — لم يُسجَّل الصحيح بعد الإلغاء: %', _j; END IF;
  RAISE NOTICE 'PASS — TS-07: الكشف صفّاً صفّاً برمزه، والمعاينة لا تكتب، والمُعِدّ في دولته وحدها';
END $$;

-- TS-08 الحوالة البنكية المطابَقة إثباتٌ بنفسها، بلا رسم، ولا تُلغى من هنا.
DO $$
DECLARE _p UUID; _s public.payment_settlements;
BEGIN
  _p := pg_temp.tf_paid(pg_temp.child(7), 40, 'USD', pg_temp.last_month() + 4);
  INSERT INTO public.manual_transfer_reconciliations (sponsorship_id, payment_id, bank_reference, expected_amount, received_amount,
                                                      currency, value_date, amount_mismatch, confirmed_by)
  SELECT sponsorship_id, _p, 'BANK-778', 40, 40, 'USD', pg_temp.last_month() + 5, false, pg_temp.who('finance')
    FROM public.sponsorship_payments WHERE id = _p;
  SELECT * INTO _s FROM public.payment_settlements WHERE payment_id = _p;
  IF _s.evidence IS DISTINCT FROM 'bank' OR _s.fee <> 0 OR _s.net <> 40 OR _s.settled_on <> pg_temp.last_month() + 5 THEN
    RAISE EXCEPTION 'FAIL — مطابقة الحوالة لم تكتب إثباتها: %', to_jsonb(_s); END IF;
  PERFORM pg_temp.want('إلغاء إثبات البنك', 'finance', format('admin_transfer_settlement_void(%L, %L)', _s.id, 'محاولة إلغاء'), 'bank_evidence');
  RAISE NOTICE 'PASS — TS-08: مطابقة الحوالة إثباتٌ مالي بلا رسم';
END $$;
ROLLBACK;
