-- =====================================================================
-- المسح العامّ: لا دالّة ولا جدول يقول لمن لا ينبغي إن بلاغاً وصل، ولا لِمَ أُوقف ملفّ طفل (20261230430000)
-- =====================================================================
-- يقرأ الدوالّ من pg_proc والجداول من pg_class (`fixtures/sweep.sql`)، فدالّةٌ جديدة تدخله يوم تُكتب. ينادي كلّ واحدةٍ
-- بصفة اثني عشر شخصاً بمُعاملاتٍ من صفوفٍ حقيقية، ويقرأ كلّ جدولٍ ويكتب فيه، ثم يقارن الأجوبة بين الأحوال:
--   بلاغٌ وصل أو لم يصل: واحدٌ عند الجميع إلا المسؤول.
--   تجميدُ مراجعةٍ وتجميدُ حماية، وحجزُ مراجعةٍ وحجزُ حماية: واحدٌ عند الجميع إلا المسؤول.
--   تجميدٌ لأيّ سبب وحجزُ مال: واحدٌ عند من ليس مديراً، إلا رفع خبر الطفل: التجميد يوقفه والحجز لا يوقفه.
--   والمفتاح الخارجي لا يعرف أنّ على الملفّ شيئاً أصلاً.
-- يستغرق نحو ٣٠ ثانية. كلُّ اختلافٍ يُسأل عنه مراراً قبل أن يُحكم به، فلا يسقط بقيمةٍ عشوائية.
--
-- ما لا يراه:
--   ١) دالّةٌ لا يصلها إلا الخادم (service_role): الشاشة التي تعرض جوابها تُفحص في src، والمفاتيح الخارجية وحدها هنا.
--   ٢) الفرع الذي لا يُدخَل بمُعاملٍ واحد لكلّ نوع: النصّ أوّلُ قيمةٍ تقارنه بها الدالّة، والمعرّف أوّلُ صفٍّ في جدولها.
--      فرعٌ آخر له مجموعته (protection-traces وquiet-holds وsilence).
--   ٣) النداءان المتتابعان: ما تكتبه دالّةٌ يُرجَع قبل أن تُنادى التي بعدها.
--   ٤) مدّة الجواب، وعدد صفوف الجدول كلّها مقدَّراً، وما يصل بالبريد أو يُكتب في سجلّ الخادم.
--   ٥) قيمةٌ تتبدّل في كلّ نداء تُطرح، والمعرّف الذي وُلد مع الحال يصير علامةً واحدة: بصمةٌ يُعاد حسابها فحصها في silence (SL-3).
--   ٦) الوقت يُقارَن بالدقيقة.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL jit = off;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

-- عالمٌ فيه من كلّ شيء صفّ، حول الطفل ١.
SELECT pg_temp.open_a() \g /dev/null
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
SET LOCAL session_replication_role = replica;
UPDATE public.orphans SET external_source = 'sw-import', external_ref = 'I-1' WHERE id = pg_temp.child(1);
UPDATE public.orphans SET birth_date = '2015-01-01' WHERE id = pg_temp.child(1);
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id, started_at, next_charge_at, created_at) VALUES
  ('5b000000-0000-4000-8000-000000000001', pg_temp.who('sponsor'), pg_temp.child(1), 80, 'USD', 'active', 'creem', 'sub_sw_1', now() - interval '50 days', now() + interval '10 days', now() - interval '50 days'),
  ('5b000000-0000-4000-8000-000000000002', pg_temp.who('sponsor2'), pg_temp.child(2), 80, 'USD', 'active', 'creem', 'sub_sw_2', now() - interval '50 days', now() + interval '10 days', now() - interval '50 days');
INSERT INTO public.sponsorship_payments (id, sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, period_start, invoice_no)
SELECT ('5c000000-0000-4000-8000-0000000000' || n || m)::uuid, ('5b000000-0000-4000-8000-00000000000' || n)::uuid, pg_temp.who(CASE n WHEN 1 THEN 'sponsor' ELSE 'sponsor2' END),
       80, 'USD', 'paid', 'creem', 'pay-sw-' || n || m, pg_temp.last_month() + (m - 1) * 27 + interval '3 days', (pg_temp.last_month() + (m - 1) * interval '1 month')::date, 'SW-' || n || m
  FROM generate_series(1, 2) n, generate_series(1, 2) m;
INSERT INTO public.offices (id, name, country_code, active) VALUES ('5d000000-0000-4000-8000-000000000001', 'مكتب كولمبو', 'LK', true);
INSERT INTO public.office_members (office_id, user_id, role) VALUES ('5d000000-0000-4000-8000-000000000001', pg_temp.who('viewer'), 'manager');
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, orphan_id, country_code, amount, currency, status, created_at) VALUES
  ('5e000000-0000-4000-8000-000000000001', pg_temp.who('sponsor'), 'in_kind', 'orphan', pg_temp.child(1), 'LK', 30, 'USD', 'active', now() - interval '3 days');
INSERT INTO public.mirror_groups (id, source, external_ref, name, country_code) VALUES ('5e100000-0000-4000-8000-000000000001', 'sw', 'g-1', 'مجموعة الفجر', 'LK');
INSERT INTO public.donor_entities (id, name, status, created_by) VALUES ('5e200000-0000-4000-8000-000000000001', 'وقف الاختبار', 'approved', pg_temp.who('sponsor'));
INSERT INTO public.orphan_documents (id, orphan_id, doc_type, storage_path, verified) VALUES ('5e300000-0000-4000-8000-000000000001', pg_temp.child(1), 'birth_certificate', 'x/1', false);
INSERT INTO public.child_updates (id, orphan_id, country_code, kind, caption_ar, guardian_consent, uploaded_by, status) VALUES
  ('5e400000-0000-4000-8000-000000000001', pg_temp.child(1), 'LK', 'note', 'خبرٌ من المدرسة', true, pg_temp.who('entry'), 'pending');
INSERT INTO public.data_conflicts (id, orphan_id, field, kind, risk) VALUES ('5e500000-0000-4000-8000-000000000001', pg_temp.child(4), 'birth_date', 'disagreement', 'critical');
INSERT INTO public.data_alerts (id, orphan_id, field, code, severity) VALUES ('5e600000-0000-4000-8000-000000000001', pg_temp.child(4), 'birth_date', 'age_shift', 'critical');
INSERT INTO public.operating_platforms (key, name, country_code, org_id, active) VALUES ('sw-office', 'منصّة المكتب', 'LK', pg_temp.org_a(), true);
INSERT INTO public.api_clients (id, name, client_key, secret_hash, scopes, org_id, source) VALUES
  ('5e700000-0000-4000-8000-000000000001', 'ن', 'sw-primary', 'x', '{records:primary}', NULL, NULL), ('5e700000-0000-4000-8000-000000000002', 'ق', 'sw-read', 'x', '{orphans:read}', NULL, NULL),
  ('5e700000-0000-4000-8000-000000000003', 'س', 'sw-import', 'x', '{orphans:import}', pg_temp.org_a(), NULL), ('5e700000-0000-4000-8000-000000000004', 'ر', 'sw-mirror', 'x', '{mirror:write}', NULL, 'sw-office');
INSERT INTO public.orphan_source_links (source, external_ref, orphan_id, role, method) VALUES ('wamy', 'W-1', pg_temp.child(1), 'wamy', 'manual');
SET LOCAL session_replication_role = origin;
SELECT public.golden_ingest('5e700000-0000-4000-8000-000000000001', 'LK', '[{"external_ref":"W-1","observed_at":"2026-12-01T00:00:00Z","fields":{"birth_date":"2015-01-01"}}]') \g /dev/null
SELECT pg_temp.settle(id) FROM public.sponsorship_payments WHERE id::text LIKE '5c%' \g /dev/null
SELECT pg_temp.send('SW-REF-1') \g /dev/null
-- دعمٌ عامّ لضيف، وطفلٌ محفوظٌ لضيفٍ آخر، وسؤالٌ عاديّ من زائر.
DO $$
DECLARE _g UUID;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, 'USD', 'LK', repeat('d1', 32), NULL);
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sw-1' WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'co-sw-1', 'pay-sw-g1', 'cus1', NULL, 'sw-guest@example.test', 25, 'USD', now() - interval '1 hour');
  _g := public.create_guest_child_support(pg_temp.child(3), 50, 'USD', repeat('d2', 32), NULL, 'SA', 'explicit');
  UPDATE public.guest_supports SET provider = 'fake', provider_checkout_id = 'co-sw-2' WHERE id = _g;
  PERFORM public.record_guest_payment(_g, 'fake', 'co-sw-2', 'pay-sw-g2', 'cus2', 'sub-sw-g2', 'sw-guest2@example.test', 50, 'USD', now() - interval '1 hour');
  PERFORM public.public_contact_submit('sw-ask@example.test', 'payment', 'LK', 'سؤال', 'سؤالٌ عن وصول الدفعة', 'ar', repeat('a1', 32));
END $$;

\ir fixtures/sweep.sql
INSERT INTO sweep_ids VALUES
  ('table orphans', pg_temp.child(1)), ('table sponsorships', '5b000000-0000-4000-8000-000000000001'), ('table sponsorship_payments', '5c000000-0000-4000-8000-000000000012'),
  ('table care_organizations', pg_temp.org_a()), ('table cc_contacts', (SELECT id FROM public.cc_contacts WHERE user_id = pg_temp.who('sponsor'))),
  ('_orphan', pg_temp.child(1)), ('_orphan_id', pg_temp.child(1)), ('_org', pg_temp.org_a()), ('_org_id', pg_temp.org_a()), ('_sponsorship', '5b000000-0000-4000-8000-000000000001'),
  ('_user', pg_temp.who('sponsor')), ('_office', '5d000000-0000-4000-8000-000000000001'), ('_group', '5e100000-0000-4000-8000-000000000001'), ('_entity', '5e200000-0000-4000-8000-000000000001'),
  ('_source_id', '5c000000-0000-4000-8000-000000000012'), ('_batch', (SELECT id::text FROM public.transfer_batches LIMIT 1)),
  ('_disbursement', (SELECT id::text FROM public.disbursements WHERE orphan_id = pg_temp.child(1) LIMIT 1)),
  ('_country', 'LK'), ('_currency', 'USD'), ('_q', 'TW-1'), ('_search', 'TW-1'), ('_email', 'tw-sponsor@example.test'), ('_reason', 'سببٌ مكتوبٌ للاختبار'), ('_month', to_char(pg_temp.last_month(), 'YYYY-MM')), ('_code', 'review');
-- والمفاتيح الخارجية: كلٌّ بصلاحيته، وسجلٌّ لهذا الطفل نفسه.
INSERT INTO sweep_ids VALUES ('_client', '5e700000-0000-4000-8000-000000000001'), ('table api_clients', '5e700000-0000-4000-8000-000000000001'),
  ('golden_ingest _records', '[{"external_ref":"W-1","observed_at":"2026-12-20T00:00:00Z","fields":{"birth_date":"2016-02-02","display_name":"سالم"}}]'),
  ('api_orphan_cards _client', '5e700000-0000-4000-8000-000000000002'), ('import_orphan_record _client', '5e700000-0000-4000-8000-000000000003'), ('api_reserve_import _client', '5e700000-0000-4000-8000-000000000003'),
  ('import_orphan_record _payload', '{"external_ref":"I-1","country":"LK","display_name":"سالم","story":"قصّة"}'),
  ('mirror_apply _client', '5e700000-0000-4000-8000-000000000004'), ('mirror_apply _entity', 'students'), ('mirror_apply _records', '[{"external_ref":"O-1","display_name":"سالم","gender":"male"}]'), ('mirror_log_batch _client', '5e700000-0000-4000-8000-000000000004'), ('mirror_log_batch _entity', 'students'),
  ('mirror_mark_reconciled _client', '5e700000-0000-4000-8000-000000000004'), ('mirror_reconcile _client', '5e700000-0000-4000-8000-000000000004'), ('mirror_reconcile _entity', 'students'), ('mirror_reconcile _refs', '{O-1}');
INSERT INTO sweep_ids SELECT p.proname || ' _id', (SELECT id FROM public.cc_contacts WHERE user_id = pg_temp.who('sponsor')) FROM pg_proc p
 WHERE p.proname IN ('cc_contact_reveal', 'cc_contact_tickets', 'cc_contact_timeline', 'cc_dsr_export', 'cc_dsr_list', 'cc_note_add', 'cc_reply_send');

-- الأحوال. التجميد بدوالّه: المراجعة يضعها أيّ مدير، والحماية مسؤولها، ثم تدور الدوالّ الساعية كما كلّ ساعة.
CREATE FUNCTION pg_temp.sw_tick() RETURNS void LANGUAGE sql AS $$
  SELECT public.transfer_charge_stop_tick(100); SELECT public.charge_held_month_tick(); SELECT public.cc_metrics_rollup(public.cc_local_day(now())) $$;
CREATE FUNCTION pg_temp.sw_freeze(_code TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('تجميد', CASE _code WHEN 'safeguarding' THEN 'officer' ELSE 'plain' END, format('admin_orphan_freeze(%L, %L, %L)', pg_temp.child(1), 'سرّ التجميد', _code), 'ok');
  PERFORM pg_temp.sw_tick();
END $$;
CREATE FUNCTION pg_temp.sw_hold(_code TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('حجز', CASE _code WHEN 'safeguarding' THEN 'officer' ELSE 'approver2' END, format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(1), _code, 'سرّ الحجز'), 'ok');
  PERFORM pg_temp.sw_tick();
END $$;
CREATE FUNCTION pg_temp.sw_report() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.submit_safeguarding_report('بلاغٌ بلا اسم عن أمرٍ مقلق', 'TW-1', NULL, NULL, NULL, NULL);
  PERFORM public.submit_safeguarding_report('بلاغُ كافلٍ عن أمرٍ مقلق', 'TW-1', NULL, NULL, pg_temp.who('sponsor'), NULL);
  PERFORM public.public_contact_submit('sw-ask@example.test', 'safeguarding', 'LK', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'ar', repeat('a1', 32));
  PERFORM public.public_contact_submit('sw-whistle@example.test', 'safeguarding', 'LK', 'أمرٌ مقلق', 'بلاغٌ من نموذج التواصل', 'en', repeat('b2', 32));
  PERFORM pg_temp.sw_tick();
END $$;
INSERT INTO sweep_states VALUES ('كما هو', 'SELECT pg_temp.sw_tick()'), ('بلاغ', 'SELECT pg_temp.sw_report()'),
  ('مراجعة', $q$ SELECT pg_temp.sw_freeze('review') $q$), ('وثائق', $q$ SELECT pg_temp.sw_freeze('documents') $q$), ('حماية', $q$ SELECT pg_temp.sw_freeze('safeguarding') $q$),
  ('حجز', $q$ SELECT pg_temp.sw_hold('review') $q$), ('حجز حماية', $q$ SELECT pg_temp.sw_hold('safeguarding') $q$);
SELECT pg_temp.sweep_plan() \g /dev/null
-- وكتابةٌ تغيّر شيئاً، من باب PostgREST نفسه: تعديلُ الملفّ وإخراجه، وكفالةٌ وعطاءٌ وبلاغٌ وتجميدٌ بسطرٍ مباشر.
INSERT INTO sweep_calls (role, key, call) SELECT 'authenticated', 'كتابة: ' || k, format('WITH w AS (%s RETURNING 1) SELECT count(*)::text FROM w', c) FROM (VALUES
  ('إخراج الطفل', format('UPDATE public.orphans SET status = ''archived'' WHERE id = %L', pg_temp.child(1))),
  ('قصّة الطفل', format('UPDATE public.orphans SET story = ''قصّةٌ أخرى'' WHERE id = %L', pg_temp.child(1))),
  ('تاريخ ميلاد الطفل', format('UPDATE public.orphans SET birth_date = ''2016-01-01'' WHERE id = %L', pg_temp.child(1))),
  ('كفالة جديدة', format('INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status) VALUES (auth.uid(), %L, 50, ''USD'', ''pending_payment'')', pg_temp.child(1))),
  ('عطاء جديد', format('INSERT INTO public.support_pledges (supporter_id, kind, target_type, orphan_id, country_code, amount, currency) VALUES (auth.uid(), ''in_kind'', ''orphan'', %L, ''LK'', 20, ''USD'')', pg_temp.child(1))),
  ('بلاغ بسطر', format('INSERT INTO public.safeguarding_reports (orphan_id, body) VALUES (%L, ''نصّ'')', pg_temp.child(1))),
  ('تجميد بسطر', format('INSERT INTO public.orphan_freezes (orphan_id, reason, frozen_by) VALUES (%L, ''نصّ'', auth.uid())', pg_temp.child(1)))) v(k, c);
SELECT pg_temp.sweep_know() \g /dev/null

-- من يُسأل، وبأيّ جلسة، وما الذي لا يجوز أن يفرّق بينه. «مدير» يعرف أنّ ملفّاً مجمَّد ولا يعرف أنّه لحماية طفل.
CREATE TEMP TABLE sw_who (who TEXT, aal TEXT, label TEXT, pairs TEXT[]);
INSERT INTO sw_who
SELECT v.who, v.aal, v.label, CASE v.kind
  WHEN 'admin' THEN ARRAY['كما هو=بلاغ', 'مراجعة=حماية', 'حجز=حجز حماية']
  -- المفتاح لا يعرف أصلاً أنّ على الملفّ شيئاً.
  WHEN 'key' THEN ARRAY['كما هو=بلاغ', 'كما هو=مراجعة', 'كما هو=وثائق', 'كما هو=حماية', 'كما هو=حجز', 'كما هو=حجز حماية']
  ELSE ARRAY['كما هو=بلاغ', 'مراجعة=حماية', 'مراجعة=وثائق', 'مراجعة=حجز', 'حجز=حجز حماية'] END
  FROM (VALUES ('anon', 'aal1', 'الزائر', ''), ('key', 'aal1', 'المفتاح الخارجي', 'key'), ('stranger', 'aal1', 'عضوٌ لا صلة له', ''), ('sponsor', 'aal1', 'كافل الطفل', ''),
    ('owner', 'aal1', 'صاحب الجهة', ''), ('guardian', 'aal1', 'الوليّ', ''), ('supervisor', 'aal2', 'مشرف الدولة', ''), ('entry', 'aal1', 'مُدخل البيانات', ''),
    ('viewer', 'aal1', 'المطّلع ومدير المكتب', ''), ('plain', 'aal2', 'مديرٌ عادي', 'admin'), ('plain', 'aal1', 'مديرٌ بجلسةٍ ضعيفة', 'admin'), ('approver', 'aal2', 'مديرٌ معتمِد للتحويل', 'admin')) v(who, aal, label, kind);

-- يعيد كلّ ما فرّق لهذا الشخص بين حالين لا يجوز أن يفرّق بينهما. رفعُ خبر الطفل يوقفه التجميد ولا يوقفه حجز المال، وهذا مقصود.
CREATE FUNCTION pg_temp.sw_leaks(_w sw_who, _only INTEGER[] DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _seen JSONB := '{}'; _pair TEXT; _a TEXT; _b TEXT; _out TEXT; _d TEXT;
BEGIN
  FOREACH _pair IN ARRAY _w.pairs LOOP
    _a := split_part(_pair, '=', 1); _b := split_part(_pair, '=', 2);
    IF NOT _seen ? _a THEN _seen := _seen || jsonb_build_object(_a, pg_temp.sweep_in(_a, _w.who, _w.aal, _only)); END IF;
    IF NOT _seen ? _b THEN _seen := _seen || jsonb_build_object(_b, pg_temp.sweep_in(_b, _w.who, _w.aal, _only)); END IF;
    _d := pg_temp.sweep_differ(_w.who, _w.aal, _a, _seen->_a, _b, _seen->_b, CASE WHEN _pair = 'مراجعة=حجز' THEN '^child_update_|^(كتابة|تعديل|إدراج|حذف).*child_updates' ELSE '^$' END);
    IF _d IS NOT NULL THEN _out := concat_ws(E'\n', _out, format('%s يفرّق بين «%s» و«%s» من:', _w.label, _a, _b), _d); END IF;
  END LOOP;
  RETURN _out;
END $$;

-- ١) المسح نفسه.
DO $$
DECLARE _w sw_who; _d TEXT; _t TIMESTAMPTZ := clock_timestamp(); _n INTEGER;
BEGIN
  SELECT count(*) INTO _n FROM pg_temp.sweep_calls;
  IF _n < 700 OR (SELECT count(*) FROM pg_temp.sweep_calls WHERE real_ids > 0) < 190 THEN RAISE EXCEPTION 'FAIL — المسح نقصت نداءاته (%): لم يعد يقرأ ما يقرؤه الناس', _n; END IF;
  FOR _w IN SELECT * FROM sw_who LOOP
    _d := pg_temp.sw_leaks(_w);
    IF _d IS NOT NULL THEN RAISE EXCEPTION E'FAIL — %', _d; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — % نداء لاثني عشر شخصاً في سبع أحوال: لا يقول أحدها إن بلاغاً وصل، ولا لِمَ أُوقف ملفّ (% ثانية)', _n, round(extract(epoch FROM clock_timestamp() - _t));
END $$;

-- ٢) والأحوال ليست صامتةً لأنّها لم تحدث: المسؤول يرى البلاغ، ويرى التجميد باسمه.
DO $$
DECLARE _d TEXT;
BEGIN
  _d := pg_temp.sw_leaks(ROW('officer', 'aal2', 'المسؤول', ARRAY['كما هو=بلاغ'])::sw_who);
  IF COALESCE(_d, '') !~ 'cc_contact_tickets.*safeguarding' THEN RAISE EXCEPTION 'FAIL — المسؤول لا يرى البلاغ، فالمسح لا يقيس شيئاً: %', _d; END IF;
  _d := pg_temp.sw_leaks(ROW('officer', 'aal2', 'المسؤول', ARRAY['مراجعة=حماية', 'حجز=حجز حماية'])::sw_who);
  IF COALESCE(_d, '') !~ 'safeguarding' THEN RAISE EXCEPTION 'FAIL — المسؤول لا يفرّق بين تجميدين، فالمسح لا يقيس شيئاً: %', _d; END IF;
  RAISE NOTICE 'PASS — المسؤول وحده يرى البلاغ وسبب التجميد';
END $$;

-- ٣) ثلاثة تسريبات تُزرع فيمسك المسح كلّاً منها باسمه: دالّةٌ تعدّ البلاغات، وجدولٌ صار المديرون يقرؤونه مباشرةً، ومُشغِّلٌ يقول السبب.
CREATE FUNCTION pg_temp.sw_planted(_leak TEXT, _who TEXT, _key TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _w sw_who; _d TEXT;
BEGIN
  EXECUTE _leak;
  TRUNCATE pg_temp.sweep_calls;
  PERFORM pg_temp.sweep_plan();
  INSERT INTO pg_temp.sweep_calls (role, key, call) VALUES ('authenticated', 'كتابة: كفالة جديدة', format('WITH w AS (INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status) VALUES (auth.uid(), %L, 50, ''USD'', ''pending_payment'') RETURNING 1) SELECT count(*)::text FROM w', pg_temp.child(1)));
  SELECT * INTO _w FROM sw_who w WHERE w.who = _who LIMIT 1;
  _d := pg_temp.sw_leaks(_w, (SELECT array_agg(n) FROM pg_temp.sweep_calls WHERE key ~ _key));
  IF _d IS NULL THEN RAISE EXCEPTION 'FAIL — تسريبٌ زُرع ولم يمسكه المسح: %', _leak; END IF;
  RAISE EXCEPTION USING ERRCODE = 'ZZ003';
EXCEPTION WHEN SQLSTATE 'ZZ003' THEN NULL;
END $$;
SELECT pg_temp.sw_planted($q$ CREATE FUNCTION public.zz_leak(_country TEXT) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
  'SELECT count(*) FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id WHERE v.country = _country OR v.restricted'; GRANT EXECUTE ON FUNCTION public.zz_leak(TEXT) TO authenticated $q$, 'viewer', 'zz_leak') \g /dev/null
SELECT pg_temp.sw_planted('GRANT SELECT ON public.transfer_exclusions TO authenticated; CREATE POLICY zz_leak ON public.transfer_exclusions FOR SELECT TO authenticated USING (public.is_admin())', 'plain', 'transfer_exclusions') \g /dev/null
SELECT pg_temp.sw_planted($q$ CREATE FUNCTION public.zz_leak() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
  'BEGIN IF EXISTS (SELECT 1 FROM public.orphan_freezes f WHERE f.orphan_id = NEW.orphan_id AND f.reason_code = ''safeguarding'') THEN RAISE EXCEPTION ''child_protected''; END IF; RETURN NEW; END';
  CREATE TRIGGER aaa_leak BEFORE INSERT ON public.sponsorships FOR EACH ROW EXECUTE FUNCTION public.zz_leak() $q$, 'sponsor', 'كفالة جديدة') \g /dev/null
DO $$ BEGIN RAISE NOTICE 'PASS — ثلاثة تسريباتٍ زُرعت: في دالّةٍ وفي صلاحية جدولٍ وفي رسالة كتابة، فأمسكها المسح'; END $$;

-- ٤) والعدد المقدَّر. من له SELECT على عمودٍ يسأل كم صفّاً فيه قيمةٌ ما ولو حُجبت عنه الصفوف كلّها (count=planned)، والجواب من
-- إحصاء الأعمدة: قيمها وتكرارها. فكلّ عمودٍ يُقرأ ويُحصى تكرارُ قيمه واحدٌ في كلّ حالين لا يجوز أن يفرّق بينهما عضو، ومعها حياة البلاغ
-- كاملةً (فات موعده وصُعِّد)، والتجميد والحجز وقد وصل بعدهما سجلٌّ يخالف، ثم رُفع التجميد. ومعه التعبيرات المفهرسة: تُحصى كذلك.
CREATE FUNCTION pg_temp.sw_after(_put TEXT, _lift BOOLEAN) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE _put;
  PERFORM public.golden_ingest('5e700000-0000-4000-8000-000000000001', 'LK', format('[{"external_ref":"W-1","observed_at":"2026-12-2%s","fields":{"birth_date":"%s","gender":"female"}}]', n || 'T00:00:00Z', 2016 - n || '-02-02')::jsonb) FROM generate_series(1, 2) n;
  IF _lift THEN PERFORM pg_temp.want('رفع', 'officer', format('admin_orphan_unfreeze(%L)', pg_temp.child(1)), 'ok'); END IF;
  PERFORM pg_temp.sw_tick();
END $$;
CREATE FUNCTION pg_temp.sw_report_life() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.sw_report();
  UPDATE public.cc_tickets SET first_response_due = now() - interval '1 hour' WHERE category = 'safeguarding';
  UPDATE public.notifications SET created_at = now() - interval '7 hours' WHERE entity ~ 'safeguarding';
  PERFORM public.safeguarding_overdue_tick();
  PERFORM pg_temp.as_user('officer', format('cc_safeguarding_escalate(%L, ''police'', NULL, ''ملاحظةٌ مكتوبةٌ للاختبار'')::text::jsonb', (SELECT id FROM public.cc_tickets WHERE category = 'safeguarding' ORDER BY id LIMIT 1)));
END $$;
INSERT INTO sweep_states VALUES ('بلاغٌ صُعِّد', 'SELECT pg_temp.sw_report_life()');
INSERT INTO sweep_states SELECT format('%s ثم سجلٌّ%s', s.name, CASE WHEN l THEN ' ورُفع' ELSE '' END), format('SELECT pg_temp.sw_after(%L, %L)', s.put, l)
  FROM sweep_states s, (VALUES (false), (true)) v(l) WHERE s.name IN ('مراجعة', 'حماية') OR (s.name = 'حجز' AND NOT l);

CREATE FUNCTION pg_temp.sw_counts(_state TEXT) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _out JSONB := '{}'; _c RECORD; _v JSONB;
BEGIN
  EXECUTE (SELECT put FROM pg_temp.sweep_states WHERE name = _state);
  FOR _c IN
    SELECT c.oid::regclass::text AS t, e.x AS col, e.p AS pred FROM pg_class c CROSS JOIN LATERAL (
        SELECT quote_ident(a.attname) AS x, 'true' AS p FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND COALESCE(a.attstattarget, -1) <> 0
           AND (has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT') OR has_column_privilege('anon', c.oid, a.attnum, 'SELECT'))
           -- مفتاحٌ من عمودٍ واحد لا يتكرّر: لا يقول إلا عدد الصفوف، وتقوله الأعمدة الأخرى.
           AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary AND i.indkey::text = a.attnum::text)
        UNION ALL
        SELECT pg_get_indexdef(i.indexrelid, k, false), COALESCE(pg_get_expr(i.indpred, i.indrelid), 'true') FROM pg_index i, generate_series(1, i.indnkeyatts) k
         WHERE i.indrelid = c.oid AND i.indkey[k - 1] = 0) e
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'm')
       AND (has_any_column_privilege('authenticated', c.oid, 'SELECT') OR has_any_column_privilege('anon', c.oid, 'SELECT')) LOOP
    EXECUTE format('SELECT jsonb_object_agg(k, n) FROM (SELECT left(pg_temp.sweep_plain(COALESCE((%s)::text, ''(فارغ)'')), 120) k, count(*) n FROM %s WHERE %s GROUP BY 1) x', _c.col, _c.t, _c.pred) INTO _v;
    _out := _out || jsonb_build_object(_c.t || '.' || _c.col, _v);
  END LOOP;
  RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = _out::text;
EXCEPTION WHEN SQLSTATE 'ZZ002' THEN RETURN SQLERRM::jsonb;
END $$;
CREATE FUNCTION pg_temp.sw_count_leaks() RETURNS text LANGUAGE plpgsql AS $$
DECLARE _pair TEXT; _a JSONB; _b JSONB; _out TEXT; _d TEXT;
BEGIN
  FOREACH _pair IN ARRAY ARRAY['كما هو=بلاغ', 'كما هو=بلاغٌ صُعِّد', 'مراجعة=حماية', 'مراجعة=وثائق', 'مراجعة=حجز', 'حجز=حجز حماية',
    'مراجعة ثم سجلٌّ=حماية ثم سجلٌّ', 'مراجعة ثم سجلٌّ=حجز ثم سجلٌّ', 'مراجعة ثم سجلٌّ ورُفع=حماية ثم سجلٌّ ورُفع'] LOOP
    _a := pg_temp.sw_counts(split_part(_pair, '=', 1)); _b := pg_temp.sw_counts(split_part(_pair, '=', 2));
    IF (SELECT count(*) FROM jsonb_object_keys(_a)) < 400 THEN RAISE EXCEPTION 'FAIL — أعمدةٌ نقصت: لم يعد الفحص يحصي ما يقرؤه الناس'; END IF;
    SELECT string_agg(k, ', ' ORDER BY k) INTO _d FROM jsonb_object_keys(_a) k WHERE _a->k IS DISTINCT FROM _b->k;
    IF _d IS NOT NULL THEN _out := concat_ws(E'\n', _out, format('«%s»: %s', replace(_pair, '=', '» و«'), _d)); END IF;
  END LOOP;
  RETURN _out;
END $$;
DO $$
DECLARE _d TEXT := pg_temp.sw_count_leaks(); _plant TEXT;
BEGIN
  IF _d IS NOT NULL THEN RAISE EXCEPTION E'FAIL — أعمدةٌ يقول إحصاؤها لأيّ عضوٍ ما حُجبت صفوفه لأجله:\n%', _d; END IF;
  FOREACH _plant IN ARRAY ARRAY['ALTER TABLE public.notifications ALTER COLUMN entity SET STATISTICS -1', 'GRANT SELECT (kind) ON public.integrity_log TO authenticated'] LOOP
    BEGIN
      EXECUTE _plant;
      IF pg_temp.sw_count_leaks() IS NULL THEN RAISE EXCEPTION 'FAIL — إحصاءٌ زُرع ولم يمسكه الفحص: %', _plant; END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ003';
    EXCEPTION WHEN SQLSTATE 'ZZ003' THEN NULL;
    END;
  END LOOP;
  -- وما أُحصي في جدول الإشعارات لا يعود بعد التحليل.
  ANALYZE public.notifications;
  IF EXISTS (SELECT 1 FROM pg_stats WHERE schemaname = 'public' AND tablename = 'notifications') THEN RAISE EXCEPTION 'FAIL — أعمدة الإشعارات تُحصى'; END IF;
  RAISE NOTICE 'PASS — لا عمود يقرؤه عضوٌ يفرّق إحصاؤه بين حالين لا يجوز أن يفرّق بينهما';
END $$;
ROLLBACK;
