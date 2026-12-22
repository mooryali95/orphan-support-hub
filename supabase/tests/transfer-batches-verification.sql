-- تحويل جهة الرعاية دفعةً دفعة (20261230202000) — إثبات: كلّ دورٍ في كلّ خطوة، وكلّ حكمٍ على كلّ دفعة،
-- واعتمادٌ بخطوتين لا يخفي مالاً خرج، وحجزٌ لا يفضح نفسه، ومالٌ لا يُصرف مرّتين.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

CREATE TEMP TABLE tb (k TEXT PRIMARY KEY, id UUID, t TEXT);
GRANT ALL ON tb TO PUBLIC;
CREATE FUNCTION pg_temp.v(_k TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tb WHERE k = _k $$;
CREATE FUNCTION pg_temp.prep(_cur TEXT DEFAULT 'USD', _m DATE DEFAULT NULL) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), _cur, COALESCE(_m, pg_temp.last_month())) $$;
-- يوم التخصيص يُقاس بـcurrent_date في الدالّة، لا بيوم الرياض: بين التاسعة مساءً ومنتصف الليل (UTC) يفترقان.
CREATE FUNCTION pg_temp.fund(_kind TEXT, _id UUID) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, 5, %L, %L)',
    _kind, _id, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', 'USD', current_date) $$;

SELECT pg_temp.open_a('wamy_bears', pg_temp.last_month());
-- ثماني دفعاتٍ لأحكامٍ مختلفة، ودعم ضيفٍ رُبط، ودفعةٌ بعملةٍ أخرى، ودفعة دولةٍ بلا إعداد.
INSERT INTO tb (k, id) VALUES
  ('p1', pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor'), 'fake')),
  ('p2', pg_temp.tf_paid(pg_temp.child(2), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('p3', pg_temp.tf_paid(pg_temp.child(3), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('p4', pg_temp.tf_paid(pg_temp.child(4), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('p5', pg_temp.tf_paid(pg_temp.child(5), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('p7', pg_temp.tf_paid(pg_temp.child(7), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('p8', pg_temp.tf_paid(pg_temp.child(8), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake')),
  ('g6', pg_temp.tf_claimed_guest(pg_temp.child(6), 25, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor2'))),
  ('old', pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', pg_temp.last_month() - 5, NULL, 'fake')),
  ('eur', pg_temp.tf_paid(pg_temp.child(1), 30, 'EUR', pg_temp.last_month() + 4, NULL, 'fake')),
  ('pk', pg_temp.tf_paid(pg_temp.child(9), 40, 'USD', pg_temp.last_month() + 4, NULL, 'fake'));
SELECT pg_temp.settle(id, CASE k WHEN 'g6' THEN 1 ELSE 1.5 END) FROM tb WHERE k <> 'p3';
SELECT pg_temp.payment_now(pg_temp.v('p2'), 'paid', 10), pg_temp.payment_now(pg_temp.v('p4'), 'refunded', 40),
       pg_temp.payment_now(pg_temp.v('p5'), 'disputed');
SET LOCAL session_replication_role = replica;
UPDATE public.orphans SET exited_at = now() WHERE id = pg_temp.child(7);
SET LOCAL session_replication_role = origin;
INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(8), 'سببٌ لا يُعرض', pg_temp.who('officer'));

-- TB-01 كلّ دفعةٍ بحكمٍ واحد، والمبلغ المرسل ما دُفع ناقصاً ما رُدّ، والرسم على الندوة.
DO $$
DECLARE _v TEXT;
BEGIN
  SELECT string_agg(tb.k || '=' || c.verdict || ':' || c.sent_amount, ' ' ORDER BY tb.k) INTO _v
    FROM public.transfer_candidates(NULL, NULL, NULL, pg_temp.last_month()) c JOIN tb ON tb.id = c.source_id;
  IF _v <> 'eur=ok:30.00 g6=ok:25.00 old=before_start:40.00 p1=ok:40.00 p2=ok:30.00 p3=not_settled:40.00 p4=refunded:0.00 p5=disputed:40.00 p7=child_left:40.00 p8=child_frozen:40.00 pk=no_setting:40.00' THEN
    RAISE EXCEPTION 'FAIL — الأحكام: %', _v; END IF;
  RAISE NOTICE 'PASS — TB-01: أحد عشر مصدراً، كلٌّ بحكمه';
END $$;

-- TB-02 التجهيز: من يحقّ له، ثم القائمة نفسها.
DO $$
DECLARE _r TEXT; _j JSONB; _g JSONB;
BEGIN
  PERFORM pg_temp.want('زائر', 'anon', pg_temp.prep(), 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'stranger', 'pk_entry'] LOOP
    PERFORM pg_temp.want('ليس من فريق الدولة', _r, pg_temp.prep(), 'not_found');
    PERFORM pg_temp.want('القائمة لغير الفريق', _r, 'transfer_batches_list(''LK'')', 'not_found');
  END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'supervisor', 'plain', 'approver', 'confirmer', 'finance'] LOOP
    PERFORM pg_temp.want('ليس مُعِدّاً مسمّى', _r, pg_temp.prep(), 'not_named');
  END LOOP;
  PERFORM pg_temp.want('المُعِدّ بجلسةٍ ضعيفة', 'preparer', pg_temp.prep(), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('القائمة بجلسةٍ ضعيفة', 'preparer', 'transfer_batches_list(''LK'')', 'mfa_required', 'aal1');
  PERFORM pg_temp.want('دولةٌ بلا إعداد', 'pk_entry', format('transfer_batch_prepare(%L, %L, %L, %L)', 'PK', 'aa000000-0000-4000-8000-00000000000b', 'USD', pg_temp.last_month()), 'transfer_not_configured');
  PERFORM pg_temp.want('عملةٌ فاسدة', 'preparer', pg_temp.prep('usd'), 'bad_currency');
  PERFORM pg_temp.want('شهرٌ لم يأتِ', 'preparer', pg_temp.prep('USD', (pg_temp.last_month() + interval '2 months')::date), 'bad_month');
  PERFORM pg_temp.want('يومٌ وسط الشهر', 'preparer', pg_temp.prep('USD', pg_temp.last_month() + 3), 'bad_month');
  PERFORM pg_temp.want('لا جاهز بهذه العملة', 'preparer', pg_temp.prep('SAR'), 'nothing_ready');
  -- مالك الجهة لو سُمّي مُعِدّاً بعد أن صار الإعداد فعّالاً (قاعدةٌ عُبث بها): يُرفض باسمه.
  SET LOCAL session_replication_role = replica;
  UPDATE public.care_organizations SET owner_id = pg_temp.who('preparer2') WHERE id = pg_temp.org_a();
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('المُعِدّ مالك الجهة', 'preparer2', pg_temp.prep(), 'person_is_org');
  SET LOCAL session_replication_role = replica;
  UPDATE public.care_organizations SET owner_id = pg_temp.who('owner') WHERE id = pg_temp.org_a();
  SET LOCAL session_replication_role = origin;

  _j := pg_temp.as_user('preparer', pg_temp.prep());
  IF (_j->>'lines')::int <> 3 OR (_j->>'total')::numeric <> 95 OR _j->>'batch_no' !~ '^TB-\d{6}$' THEN RAISE EXCEPTION 'FAIL — التجهيز: %', _j; END IF;
  INSERT INTO tb VALUES ('b', (_j->>'batch')::uuid, _j->>'hash');
  -- A2.9: لا دفعة جاهزةٌ خارج القائمة، وكلّ ما خرج بسبب.
  _g := pg_temp.as_user('approver', format('transfer_batch_get(%L)', pg_temp.v('b')));
  IF (_g->>'ready_left_out')::int <> 0 OR jsonb_array_length(_g->'lines') <> 3
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_g->'excluded') e WHERE e->>'code' IS NULL OR e->>'code' = 'ok')
     OR (SELECT string_agg(e->>'code', ',' ORDER BY e->>'child') FROM jsonb_array_elements(_g->'excluded') e)
        <> 'not_settled,refunded,disputed,child_left,child_frozen' THEN RAISE EXCEPTION 'FAIL — المستبعد: %', _g; END IF;
  -- فريق الدولة يرى الأسماء لا الأسباب ولا الحساب ولا مرجع البنك، ولا أحد يرى الكافل.
  _g := pg_temp.as_user('entry', format('transfer_batch_get(%L)', pg_temp.v('b')));
  IF (_g->'excluded')::text ~ 'code|note|paid' OR _g->'batch' ? 'bank_account_ref' OR _g::text ~ 'مستفيد|tw-|sponsor|@'
     OR jsonb_array_length(_g->'excluded') <> 5 THEN RAISE EXCEPTION 'FAIL — فريق الدولة رأى أكثر من حقّه: %', _g; END IF;
  IF (_g->'can')::text ~ 'true' THEN RAISE EXCEPTION 'FAIL — مُدخلٌ غير مسمّى عُرضت عليه خطوة: %', _g->'can'; END IF;
  RAISE NOTICE 'PASS — TB-02: التجهيز للمسمّى وحده، وصفر دفعةٍ جاهزةٍ خارجه بلا سبب';
END $$;

-- TB-03 إعادة البناء ثم الإرسال للاعتماد: ما رآه هو ما في القائمة وهو كلّ الجاهز.
DO $$
DECLARE _j JSONB; _h1 TEXT; _b UUID := pg_temp.v('b'); _r TEXT; _s TEXT;
BEGIN
  SELECT t INTO _h1 FROM tb WHERE k = 'b';
  _s := format('transfer_batch_submit(%L, %L)', _b, _h1);
  PERFORM pg_temp.want('زائر', 'anon', _s, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'pk_entry'] LOOP PERFORM pg_temp.want('إرسالٌ من خارج الفريق', _r, _s, 'not_found'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'supervisor', 'approver', 'plain'] LOOP PERFORM pg_temp.want('إرسالٌ من غير مسمّى', _r, _s, 'not_named'); END LOOP;
  PERFORM pg_temp.want('إرسالٌ بجلسةٍ ضعيفة', 'preparer', _s, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('تحويلٌ لا وجود له', 'preparer', format('transfer_batch_submit(%L, %L)', gen_random_uuid(), _h1), 'not_found');
  PERFORM pg_temp.want('بصمةٌ أخرى', 'preparer', format('transfer_batch_submit(%L, %L)', _b, repeat('0', 64)), 'stale_view');
  -- جهزت دفعةٌ رابعة بعد التجهيز: لا يُرسل ناقصاً.
  PERFORM pg_temp.settle(pg_temp.v('p3'), 1.5);
  PERFORM pg_temp.want('جاهزةٌ خارج القائمة', 'preparer', _s, 'stale_view');
  IF (pg_temp.as_user('preparer', format('transfer_batch_get(%L)', _b))->>'ready_left_out')::int <> 1 THEN RAISE EXCEPTION 'FAIL — لم تُعدّ الجاهزة الخارجة'; END IF;
  _j := pg_temp.as_user('preparer2', pg_temp.prep());
  IF (_j->>'batch')::uuid <> _b OR (_j->>'lines')::int <> 4 OR (_j->>'total')::numeric <> 135 OR _j->>'hash' = _h1 THEN RAISE EXCEPTION 'FAIL — إعادة البناء: %', _j; END IF;
  UPDATE tb SET t = _j->>'hash' WHERE k = 'b';
  PERFORM pg_temp.want('بصمةٌ قديمة بعد البناء', 'preparer', _s, 'stale_view');
  PERFORM pg_temp.want('الإرسال', 'preparer2', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('إرسالٌ ثانٍ', 'preparer2', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'bad_state');
  _j := pg_temp.as_user('preparer', pg_temp.prep());
  IF _j->>'code' <> 'batch_open' OR (_j->>'batch')::uuid <> _b THEN RAISE EXCEPTION 'FAIL — تحويلٌ ثانٍ لجهةٍ وعملةٍ واحدة: %', _j; END IF;
  -- عملةٌ أخرى تحويلٌ آخر.
  _j := pg_temp.as_user('preparer', pg_temp.prep('EUR'));
  IF NOT (_j->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — اليورو لم يُجهَّز: %', _j; END IF;
  INSERT INTO tb VALUES ('e', (_j->>'batch')::uuid, _j->>'hash');
  RAISE NOTICE 'PASS — TB-03: الإرسال لما رآه المُعِدّ ولكلّ الجاهز';
END $$;

-- TB-04 الإعادة والإلغاء.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _e UUID := pg_temp.v('e'); _r TEXT; _ret TEXT; _can TEXT;
BEGIN
  _ret := format('transfer_batch_return(%L, %L)', _b, 'راجعوا قائمة الشهر'); _can := format('transfer_batch_cancel(%L, %L)', _e, 'جُهّز خطأً هذا الشهر');
  PERFORM pg_temp.want('زائر', 'anon', _ret, 'no_grant'); PERFORM pg_temp.want('زائر', 'anon', _can, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'preparer'] LOOP
    PERFORM pg_temp.want('إعادةٌ من غير مدير', _r, _ret, 'not_authorised'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'pk_entry'] LOOP PERFORM pg_temp.want('إلغاءٌ من خارج الفريق', _r, _can, 'not_found'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'supervisor', 'preparer2'] LOOP PERFORM pg_temp.want('إلغاءٌ ممّن لم يُعدّه', _r, _can, 'not_named'); END LOOP;
  PERFORM pg_temp.want('إعادةٌ بجلسةٍ ضعيفة', 'plain', _ret, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('إعادةٌ بلا سبب', 'plain', format('transfer_batch_return(%L, %L)', _b, 'لا'), 'reason_required');
  PERFORM pg_temp.want('إعادة مسوّدة', 'plain', format('transfer_batch_return(%L, %L)', _e, 'سببٌ مكتوب'), 'bad_state');
  PERFORM pg_temp.want('الإعادة', 'plain', _ret, 'ok');
  IF (SELECT submitted_by FROM public.transfer_batches WHERE id = _b) IS NOT NULL OR (SELECT count(*) FROM public.transfer_batch_lines WHERE batch_id = _b AND released_at IS NULL) <> 4 THEN
    RAISE EXCEPTION 'FAIL — الإعادة حرّرت الأسطر أو أبقت المُرسِل'; END IF;
  PERFORM pg_temp.want('الإرسال ثانيةً', 'preparer2', format('transfer_batch_submit(%L, %L)', _b, (SELECT t FROM tb WHERE k = 'b')), 'ok');
  PERFORM pg_temp.want('إلغاءٌ بلا سبب', 'preparer', format('transfer_batch_cancel(%L, %L)', _e, ' '), 'reason_required');
  PERFORM pg_temp.want('الإلغاء ممّن أعدّه', 'preparer', _can, 'ok');
  PERFORM pg_temp.want('إلغاءٌ ثانٍ', 'preparer', _can, 'bad_state');
  IF NOT EXISTS (SELECT 1 FROM public.transfer_candidates('LK', NULL, 'EUR', NULL) c WHERE c.verdict = 'ok' AND NOT c.resent) THEN
    RAISE EXCEPTION 'FAIL — الإلغاء لم يحرّر الدفعة'; END IF;
  RAISE NOTICE 'PASS — TB-04: الإعادة لمدير بسبب، والإلغاء لمن أعدّ أو لمدير، والأسطر تتحرّر';
END $$;

-- TB-05 الاعتماد: كلّ رفضٍ بسببه، والمعتمِد لا يعتمد ما أدخل إثباته ولا ما أعدّه.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _h TEXT := (SELECT t FROM tb WHERE k = 'b'); _a TEXT; _r TEXT; _j JSONB; _set UUID; _new UUID; _ex UUID;
BEGIN
  _a := format('transfer_batch_authorise(%L, %L)', _b, _h);
  PERFORM pg_temp.want('زائر', 'anon', _a, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'preparer', 'confirmer'] LOOP
    PERFORM pg_temp.want('اعتمادٌ من غير مدير', _r, _a, 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('مديرٌ غير مسمّى', 'plain', _a, 'not_named');
  PERFORM pg_temp.want('المعتمِد بجلسةٍ ضعيفة', 'approver', _a, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('تحويلٌ لا وجود له', 'approver', format('transfer_batch_authorise(%L, %L)', gen_random_uuid(), _h), 'not_found');
  PERFORM pg_temp.want('بصمةٌ أخرى', 'approver', format('transfer_batch_authorise(%L, %L)', _b, repeat('0', 64)), 'stale_view');
  -- لا مسؤول حماية فعّال.
  UPDATE public.cc_safeguarding_officers SET revoked_at = now();
  PERFORM pg_temp.want('بلا مسؤول حماية', 'approver', _a, 'no_safeguarding_officer');
  UPDATE public.cc_safeguarding_officers SET revoked_at = NULL;
  -- أدخل المعتمِد كشف المزوّد لأحد الأسطر.
  SET LOCAL session_replication_role = replica;
  UPDATE public.payment_settlements SET recorded_by = pg_temp.who('approver') WHERE guest_support_id = pg_temp.v('g6');
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('المعتمِد أدخل الإثبات', 'approver', _a, 'same_person');
  SET LOCAL session_replication_role = replica;
  UPDATE public.payment_settlements SET recorded_by = pg_temp.who('finance') WHERE guest_support_id = pg_temp.v('g6');
  UPDATE public.transfer_batches SET editors = editors || pg_temp.who('approver') WHERE id = _b;
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('المعتمِد شارك في الإعداد', 'approver', _a, 'same_person');
  SET LOCAL session_replication_role = replica;
  UPDATE public.transfer_batches SET editors = array_remove(editors, pg_temp.who('approver')) WHERE id = _b;
  -- مالك الجهة صار مديراً ومعتمِداً في قاعدةٍ عُبث بها.
  UPDATE public.care_organizations SET owner_id = pg_temp.who('approver') WHERE id = pg_temp.org_a();
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('المعتمِد مالك الجهة', 'approver', _a, 'person_is_org');
  SET LOCAL session_replication_role = replica;
  UPDATE public.care_organizations SET owner_id = pg_temp.who('owner') WHERE id = pg_temp.org_a();
  SET LOCAL session_replication_role = origin;
  -- رُدّ جزءٌ أو حُجز طفلٌ أو جُمّد بعد الإرسال: لا يُعتمد.
  _j := pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(3), 'amount', 'المبلغ قيد المراجعة'));
  _ex := (_j->>'id')::uuid;
  INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (pg_temp.child(1), 'سببٌ لا يُعرض', pg_temp.who('officer'));
  _j := pg_temp.as_user('approver', _a);
  IF _j->>'code' <> 'line_changed' OR (_j->>'count')::int <> 2 THEN RAISE EXCEPTION 'FAIL — سطران تغيّرا: %', _j; END IF;
  SET LOCAL session_replication_role = replica;
  DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1);
  SET LOCAL session_replication_role = origin;
  PERFORM pg_temp.want('رفع الحجز', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _ex, 'تأكّد المبلغ'), 'ok');
  -- إعدادٌ جديد بعد الإرسال: يُبنى من جديد.
  SELECT setting_id INTO _set FROM public.transfer_batches WHERE id = _b;
  _new := pg_temp.open_a('wamy_bears', pg_temp.last_month());
  PERFORM pg_temp.want('الإعداد تغيّر', 'approver', _a, 'settings_changed');
  PERFORM pg_temp.want('إعادته', 'plain', format('transfer_batch_return(%L, %L)', _b, 'تغيّر الإعداد'), 'ok');
  PERFORM pg_temp.want('إرساله بالإعداد القديم', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _h), 'settings_changed');
  _j := pg_temp.as_user('preparer', pg_temp.prep());
  IF (_j->>'batch')::uuid <> _b OR _j->>'hash' = _h THEN RAISE EXCEPTION 'FAIL — البناء بالإعداد الجديد: %', _j; END IF;
  UPDATE tb SET t = _j->>'hash' WHERE k = 'b'; _h := _j->>'hash';
  PERFORM pg_temp.want('الإرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _h), 'ok');
  PERFORM pg_temp.want('تسجيلٌ قبل الاعتماد', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', public.transfer_today()), 'bad_state');
  PERFORM pg_temp.want('الاعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _h), 'ok');
  PERFORM pg_temp.want('اعتمادٌ ثانٍ', 'approver2', format('transfer_batch_authorise(%L, %L)', _b, _h), 'bad_state');
  -- ومنذ الاعتماد لا أحد يلغي ولا يعيد ولا يبني.
  PERFORM pg_temp.want('إلغاءٌ بعد الاعتماد', 'preparer', format('transfer_batch_cancel(%L, %L)', _b, 'سببٌ مكتوب'), 'bad_state');
  PERFORM pg_temp.want('إعادةٌ بعد الاعتماد', 'plain', format('transfer_batch_return(%L, %L)', _b, 'سببٌ مكتوب'), 'bad_state');
  PERFORM pg_temp.want('بناءٌ بعد الاعتماد', 'preparer', pg_temp.prep(), 'batch_open');
  RAISE NOTICE 'PASS — TB-05: الاعتماد لمن لم يُعدّ ولم يُدخل إثباتاً، ولا يمرّ عليه سطرٌ تغيّر';
END $$;

-- TB-06 «لم يُرسل»: مديرٌ ثالث يكتب أن المال لم يخرج.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _n TEXT; _r TEXT;
BEGIN
  _n := format('transfer_batch_not_sent(%L, %L)', _b, 'راجعت كشف البنك ولم يخرج مال');
  PERFORM pg_temp.want('زائر', 'anon', _n, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'entry', 'supervisor', 'preparer'] LOOP PERFORM pg_temp.want('لم يُرسل من غير مدير', _r, _n, 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('المعتمِد نفسه', 'approver', _n, 'same_person');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _n, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('سببٌ قصير', 'plain', format('transfer_batch_not_sent(%L, %L)', _b, 'لم يخرج'), 'reason_required');
  PERFORM pg_temp.want('لم يُرسل', 'plain', _n, 'ok');
  PERFORM pg_temp.want('ثانيةً', 'plain', _n, 'bad_state');
  IF NOT EXISTS (SELECT 1 FROM public.transfer_audit WHERE action = 'not_sent' AND entity_id = _b AND (detail->>'authorised_by')::uuid = pg_temp.who('approver')) THEN
    RAISE EXCEPTION 'FAIL — التدقيق لا يقول من كان قد اعتمد'; END IF;
  PERFORM pg_temp.want('اعتمادٌ من جديد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, (SELECT t FROM tb WHERE k = 'b')), 'ok');
  RAISE NOTICE 'PASS — TB-06: «لم يُرسل» لمديرٍ لم يعتمد ولم يُعدّ';
END $$;

-- TB-07 التسجيل: المعتمِد نفسه، والمبلغ بالسنت، وما رُدّ بعد الاعتماد تصحيحٌ لا رفض.
DO $$
DECLARE _b UUID := pg_temp.v('b'); _today DATE := public.transfer_today(); _r TEXT; _j JSONB; _ok BOOLEAN; _uid UUID := pg_temp.who('sponsor'); _q TEXT;
BEGIN
  -- رُدّت دفعةٌ كاملة، وحُجز طفلٌ وجُمّد، بعد الاعتماد.
  PERFORM pg_temp.payment_now(pg_temp.v('p3'), 'refunded', 40);
  _j := pg_temp.as_user('officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(2), 'safeguarding', 'ملاحظةٌ للمسؤول'));
  IF (_j->>'already_sent')::int <> 1 THEN RAISE EXCEPTION 'FAIL — لم يُقل إنّ سطراً أُرسل: %', _j; END IF;
  INSERT INTO tb VALUES ('ex2', (_j->>'id')::uuid);
  PERFORM pg_temp.want('زائر', 'anon', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today), 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'entry', 'supervisor', 'preparer', 'confirmer'] LOOP
    PERFORM pg_temp.want('تسجيلٌ من غير مدير', _r, format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today), 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('معتمِدٌ آخر', 'approver2', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today), 'other_approver');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today), 'mfa_required', 'aal1');
  PERFORM pg_temp.want('مرجعٌ ناقص', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, ' x ', _today), 'bad_bank_ref');
  PERFORM pg_temp.want('يومٌ لم يأتِ', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today + 1), 'bad_date');
  PERFORM pg_temp.want('قبل الاعتماد', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today - 1), 'bad_date');
  _j := pg_temp.as_user('approver', format('transfer_batch_record(%L, %L, 134.99, %L)', _b, 'REF-1', _today));
  IF _j->>'code' <> 'amount_mismatch' OR (_j->>'bank_amount')::numeric <> 134.99 OR (_j->>'total')::numeric <> 135 OR _j->>'currency' <> 'USD'
     OR NOT EXISTS (SELECT 1 FROM public.transfer_audit WHERE action = 'record_refused' AND entity_id = _b) THEN RAISE EXCEPTION 'FAIL — فرق السنت: %', _j; END IF;
  _j := pg_temp.as_user('approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-1', _today));
  IF NOT (_j->>'ok')::boolean OR (_j->>'rows')::int <> 4 OR (_j->>'corrections')::int <> 1 THEN RAISE EXCEPTION 'FAIL — التسجيل: %', _j; END IF;
  PERFORM pg_temp.want('تسجيلٌ ثانٍ', 'approver', format('transfer_batch_record(%L, %L, 135, %L)', _b, 'REF-2', _today), 'bad_state');
  PERFORM pg_temp.want('لم يُرسل بعد التسجيل', 'plain', format('transfer_batch_not_sent(%L, %L)', _b, 'راجعت كشف البنك ولم يخرج مال'), 'bad_state');
  IF (SELECT sum(amount) FROM public.disbursements WHERE batch_id = _b AND status = 'transferred' AND transferred_on = _today) <> 135
     OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
                 WHERE l.batch_id = _b AND (d.id IS NULL OR d.amount <> l.sent_amount OR d.orphan_id <> l.orphan_id OR d.sponsorship_id <> l.sponsorship_id)) THEN
    RAISE EXCEPTION 'FAIL — الصفوف لا تطابق الأسطر'; END IF;
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  IF jsonb_array_length(_j->'corrections') <> 1 OR (_j->'corrections'->0->>'amount')::numeric <> 40 OR _j->'batch'->>'bank_ref' <> 'REF-1' THEN
    RAISE EXCEPTION 'FAIL — التصحيح غير معروض: %', _j->'corrections'; END IF;
  -- الأسطر والمبالغ لا تتغيّر بعد الآن، والعميل لا يقرأ الجداول ولا يكتبها.
  _ok := false;
  BEGIN UPDATE public.transfer_batch_lines SET sent_amount = 1 WHERE batch_id = _b; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — سطرٌ مُرسل تغيّر'; END IF;
  -- الكافل: لا خبر عن تحويلٍ والدولة لم تُفتح (A1.4).
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SELECT string_agg(DISTINCT m->>'transfer', ',') INTO _q FROM public.sponsorships s,
    jsonb_array_elements(public.sponsorship_ledger(s.id)->'months') mm, jsonb_array_elements(mm->'payments') m WHERE s.sponsor_id = _uid;
  PERFORM set_config('request.jwt.claims', '', true);
  IF _q <> 'none' THEN RAISE EXCEPTION 'FAIL — الكافل قرأ خبر تحويلٍ لم يُعلن: %', _q; END IF;
  SELECT string_agg(title || ':' || COALESCE(entity, ''), ' | ') INTO _q FROM public.notifications WHERE user_id = _uid AND title NOT LIKE 'أهلاً بك%';
  IF _q IS NOT NULL THEN RAISE EXCEPTION 'FAIL — الكافل أُخطر: %', _q; END IF;
  RAISE NOTICE 'PASS — TB-07: التسجيل بالسنت، والردّ بعد الاعتماد تصحيحٌ بأربعين، ولا خبر للكافل';
END $$;

-- TB-08 المرجع لا يُستعمل مرّتين، والدفعة لا تدخل تحويلين، والرسم المخصوم من الجهة.
DO $$
DECLARE _j JSONB; _e UUID; _today DATE := public.transfer_today();
BEGIN
  IF EXISTS (SELECT 1 FROM public.transfer_candidates('LK', NULL, 'USD', NULL) c WHERE c.source_id IN (pg_temp.v('p1'), pg_temp.v('p2'), pg_temp.v('p3'), pg_temp.v('g6'))) THEN
    RAISE EXCEPTION 'FAIL — دفعةٌ أُرسلت عادت مرشّحة'; END IF;
  PERFORM pg_temp.want('لا جاهز', 'preparer', pg_temp.prep(), 'nothing_ready');
  PERFORM pg_temp.open_a('deducted', pg_temp.last_month());
  _j := pg_temp.as_user('preparer', pg_temp.prep('EUR')); _e := (_j->>'batch')::uuid;
  IF (_j->>'total')::numeric <> 28.5 THEN RAISE EXCEPTION 'FAIL — سياسة خصم الرسم: %', _j; END IF;
  PERFORM pg_temp.as_user('preparer', format('transfer_batch_submit(%L, %L)', _e, _j->>'hash'));
  PERFORM pg_temp.want('اعتماد اليورو', 'approver2', format('transfer_batch_authorise(%L, %L)', _e, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('مرجعٌ مستعمل', 'approver2', format('transfer_batch_record(%L, %L, 28.5, %L)', _e, ' ref-1 ', _today), 'bank_ref_used');
  PERFORM pg_temp.want('مرجعه الصحيح', 'approver2', format('transfer_batch_record(%L, %L, 28.5, %L)', _e, 'REF-EUR', _today), 'ok');
  RAISE NOTICE 'PASS — TB-08: مرجعٌ لكلّ تحويل، ودفعةٌ لتحويلٍ واحد';
END $$;

-- TB-09 الحجز: مراجعةٌ وحمايةٌ جوابهما واحد عند غير المسؤول، نظراً ومحاولة.
DO $$
DECLARE _r TEXT; _set TEXT; _j JSONB; _rev UUID; _safe UUID; _a JSONB; _b JSONB; _p UUID;
BEGIN
  _set := format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(4), 'review', 'ملاحظةٌ سرّيّة أولى');
  PERFORM pg_temp.want('زائر', 'anon', _set, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'preparer'] LOOP
    PERFORM pg_temp.want('حجزٌ من غير مدير', _r, _set, 'not_authorised');
    PERFORM pg_temp.want('قراءة الحجوز', _r, 'admin_transfer_exclusions(''LK'')', 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _set, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('لا وجود له', 'plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', gen_random_uuid(), 'review', 'ملاحظة'), 'not_found');
  PERFORM pg_temp.want('سببٌ للنظام وحده', 'plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'payment', pg_temp.v('p7'), 'refund_due', 'ملاحظة'), 'bad_reason');
  PERFORM pg_temp.want('بلا ملاحظة', 'plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(4), 'review', ' '), 'note_required');
  PERFORM pg_temp.want('الحماية لمسؤولها', 'plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(4), 'safeguarding', 'ملاحظةٌ طويلة'), 'not_officer');
  _rev := (pg_temp.as_user('plain', _set)->>'id')::uuid; _safe := pg_temp.v('ex2');
  PERFORM pg_temp.want('حجزٌ ثانٍ', 'plain', _set, 'already_held');
  -- المدير العاديّ: الرمز نفسه، ولا ملاحظة، ولا زرّ، والمحاولة بالجواب نفسه.
  _j := pg_temp.as_user('plain', 'admin_transfer_exclusions(''LK'')');
  SELECT x - 'id' - 'child' - 'since' INTO _a FROM jsonb_array_elements(_j->'items') x WHERE (x->>'id')::uuid = _rev;
  SELECT x - 'id' - 'child' - 'since' INTO _b FROM jsonb_array_elements(_j->'items') x WHERE (x->>'id')::uuid = _safe;
  IF _a IS DISTINCT FROM _b OR _a->>'reason' <> 'review' OR _a->>'note' IS NOT NULL OR (_a->>'lift')::boolean THEN RAISE EXCEPTION 'FAIL — المراجعة والحماية يختلفان: % / %', _a, _b; END IF;
  PERFORM pg_temp.want('رفع المراجعة', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _rev, 'انتهت المراجعة'), 'officer_only');
  PERFORM pg_temp.want('رفع الحماية', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _safe, 'انتهت المراجعة'), 'officer_only');
  IF EXISTS (SELECT 1 FROM public.transfer_audit WHERE to_jsonb(transfer_audit)::text ~ 'safeguarding|سرّيّة') THEN RAISE EXCEPTION 'FAIL — التدقيق كشف سبب الحماية أو ملاحظته'; END IF;
  _j := pg_temp.as_user('officer', 'admin_transfer_exclusions(''LK'')');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') x WHERE (x->>'id')::uuid = _safe AND x->>'reason' = 'safeguarding' AND x->>'note' IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يرى الحقيقة'; END IF;
  PERFORM pg_temp.want('الرفع بلا سبب', 'officer', format('admin_transfer_exclusion_lift(%L, %L)', _rev, 'لا'), 'reason_required');
  PERFORM pg_temp.want('الرفع', 'officer', format('admin_transfer_exclusion_lift(%L, %L)', _rev, 'انتهت المراجعة'), 'ok');
  PERFORM pg_temp.want('رفعٌ ثانٍ', 'officer', format('admin_transfer_exclusion_lift(%L, %L)', _rev, 'انتهت المراجعة'), 'not_found');

  -- «يُردّ لصاحبه» (A3.2): يخرج من الجاهز، ويرفعه ردُّ الدفعة كاملةً لا جزءٌ منها، أو قرار مدير.
  _p := pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', pg_temp.last_month() + 6, NULL, 'fake'); PERFORM pg_temp.settle(_p);
  INSERT INTO public.transfer_exclusions (payment_id, reason, note) VALUES (_p, 'refund_due', 'انتهت الكفالة ويُردّ المبلغ');
  IF (SELECT verdict FROM public.transfer_candidates('LK', NULL, 'USD', NULL) WHERE source_id = _p) <> 'refund_due' THEN RAISE EXCEPTION 'FAIL — وعد الردّ لم يمنع الإرسال'; END IF;
  PERFORM pg_temp.want('لا يُجهَّز', 'preparer', pg_temp.prep(), 'nothing_ready');
  PERFORM pg_temp.payment_now(_p, 'paid', 10);
  IF NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL) THEN RAISE EXCEPTION 'FAIL — ردٌّ جزئيّ رفع الوعد'; END IF;
  -- ردٌّ كامل بلا مبلغٍ في حدث المزوّد: الحالة وحدها تكفي.
  PERFORM pg_temp.payment_now(_p, 'refunded');
  IF EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = _p AND lifted_at IS NULL) THEN RAISE EXCEPTION 'FAIL — الردّ الكامل لم يرفع الوعد'; END IF;
  _p := pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', pg_temp.last_month() + 7, NULL, 'fake'); PERFORM pg_temp.settle(_p);
  INSERT INTO public.transfer_exclusions (payment_id, reason, note) VALUES (_p, 'refund_due', 'انتهت الكفالة ويُردّ المبلغ') RETURNING id INTO _rev;
  PERFORM pg_temp.want('قرار مديرٍ بسبب', 'plain', format('admin_transfer_exclusion_lift(%L, %L)', _rev, 'اختار الكافل أن تُرسل'), 'ok');
  IF (SELECT verdict FROM public.transfer_candidates('LK', NULL, 'USD', NULL) WHERE source_id = _p) <> 'ok' THEN RAISE EXCEPTION 'FAIL — بعد القرار ليست جاهزة'; END IF;
  INSERT INTO tb VALUES ('p10', _p);
  RAISE NOTICE 'PASS — TB-09: الحجز محايد، ووعد الردّ لا يرفعه إلا ردٌّ كامل أو قرار';
END $$;

-- TB-10 سجلّ الدعم والتحويل لا يأخذان المال نفسه، في الاتّجاهين.
DO $$
DECLARE _g UUID; _j JSONB; _al UUID; _t TEXT;
BEGIN
  IF pg_temp.as_user('finance', pg_temp.fund('guest_support', pg_temp.v('g6')))->>'code' <> 'source_in_transfer' THEN RAISE EXCEPTION 'FAIL — خُصّص شهر طفلٍ أُرسل'; END IF;
  _g := pg_temp.tf_claimed_guest(pg_temp.child(5), 25, 'USD', pg_temp.last_month() + 8, pg_temp.who('sponsor2')); PERFORM pg_temp.settle(_g, 1);
  -- لجهة الطفل إعدادٌ فعّال: شهره المربوط بكفالته يُرسل من هنا، فلا يُعرض للتخصيص ولا يُخصَّص، ولو لم يدخل تحويلاً بعد.
  SELECT string_agg(tb.k, ',') INTO _t FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_fund_sources(''LK'')')->'items') x
    JOIN (SELECT k, id FROM tb UNION ALL SELECT 'new', _g) tb ON tb.id = (x->>'id')::uuid;
  IF _t IS NOT NULL THEN RAISE EXCEPTION 'FAIL — شهرُ طفلٍ يُرسل عُرض للتخصيص: %', _t; END IF;
  PERFORM pg_temp.want('تخصيص شهرٍ يُرسل', 'finance', pg_temp.fund('guest_support', _g), 'source_in_transfer');
  IF (SELECT verdict FROM public.transfer_candidates('LK', NULL, 'USD', NULL) WHERE source_id = _g) <> 'ok' THEN RAISE EXCEPTION 'FAIL — شهرٌ لم يُخصَّص ليس جاهزاً'; END IF;
  -- مسوّدةُ تخصيصٍ من قبل الإعداد: بعضه خُصّص، فلا يُرسل كاملاً، ولا يُقال إنه أُنفق.
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, orphan_id, place_label, method, description, amount, currency, spent_on, recorded_by)
  VALUES ('guest_support', _g, 'child', 'LK', pg_temp.child(5), 'كولومبو', 'other', 'تخصيصٌ قبل الإعداد', 5, 'USD', public.transfer_today(), pg_temp.who('finance')) RETURNING id INTO _al;
  IF (SELECT verdict FROM public.transfer_candidates('LK', NULL, 'USD', NULL) WHERE source_id = _g) <> 'part_in_fund' THEN RAISE EXCEPTION 'FAIL — مالٌ مخصَّصٌ جاهزٌ للإرسال'; END IF;
  _j := pg_temp.as_user('preparer', pg_temp.prep());
  IF (_j->>'lines')::int <> 1 THEN RAISE EXCEPTION 'FAIL — المخصَّص دخل التحويل: %', _j; END IF;
  PERFORM pg_temp.want('إلغاء التخصيص', 'finance', format('admin_fund_allocation_void(%L, %L)', _al, 'أُلغي للاختبار'), 'ok');
  _j := pg_temp.as_user('preparer', pg_temp.prep());
  IF (_j->>'lines')::int <> 2 THEN RAISE EXCEPTION 'FAIL — بعد الإلغاء لم يعد جاهزاً: %', _j; END IF;
  PERFORM pg_temp.want('تخصيصٌ وهو في مسوّدة', 'finance', pg_temp.fund('guest_support', _g), 'source_in_transfer');
  -- القائمة: التغطية دفعةً دفعة، والسبب للمدير وحده.
  _j := pg_temp.as_user('plain', 'transfer_batches_list(''LK'')');
  IF (SELECT (x->>'sent')::int || '/' || (x->>'open')::int || '/' || (x->>'ready')::int || '/' || (x->>'out')::int FROM jsonb_array_elements(_j->'coverage') x WHERE x->>'currency' = 'USD') <> '4/2/0/5'
     OR (_j->'coverage')::text NOT LIKE '%out_by_code%' THEN RAISE EXCEPTION 'FAIL — التغطية: %', _j->'coverage'; END IF;
  _j := pg_temp.as_user('entry', 'transfer_batches_list(''LK'')');
  IF _j::text ~ 'out_by_code|safeguarding|review' OR _j->>'no_setting' IS NOT NULL OR (_j->'orgs'->0->>'can_prepare')::boolean THEN RAISE EXCEPTION 'FAIL — قائمة المُدخل: %', _j; END IF;
  IF (pg_temp.as_user('plain', 'transfer_batches_list(''PK'')')->>'no_setting')::int <> 1 THEN RAISE EXCEPTION 'FAIL — مدفوعةٌ بلا إعداد لم تُعدّ'; END IF;
  RAISE NOTICE 'PASS — TB-10: مالٌ واحد لدفترٍ واحد، والقائمة بأعدادها';
END $$;

-- TB-11 لا عميل يقرأ جداول التحويل أو يكتبها، ولا ينادي داخلها.
DO $$
DECLARE _t TEXT; _r TEXT;
BEGIN
  FOREACH _r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH _t IN ARRAY ARRAY['transfer_settings', 'payment_settlements', 'transfer_batches', 'transfer_batch_lines', 'transfer_returns',
                              'transfer_exclusions', 'transfer_slips', 'transfer_audit', 'disbursements'] LOOP
      IF has_table_privilege(_r, 'public.' || _t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') THEN RAISE EXCEPTION 'FAIL — % مفتوحٌ لـ %', _t, _r; END IF;
    END LOOP;
    SELECT string_agg(p.proname, ', ') INTO _t FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN ('transfer_candidates', 'transfer_sources', 'transfer_corrections', 'transfer_lock_sources', 'transfer_batch_lock',
                         'transfer_step_code', 'transfer_person', 'transfer_log', 'transfer_need_admin', 'transfer_lines_hash')
       AND has_function_privilege(_r, p.oid, 'EXECUTE');
    IF _t IS NOT NULL THEN RAISE EXCEPTION 'FAIL — % ينادي داخل التحويل: %', _r, _t; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — TB-11: الجداول والدوالّ الداخلية مغلقة';
END $$;
ROLLBACK;
