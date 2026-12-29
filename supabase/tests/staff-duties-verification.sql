-- =====================================================================
-- حسابا «مسؤول الحماية» و«المحاسب» المستقلّان — إثبات (20261230500000)
--   ١) التكليف: مديران، وعاملٌ ثانٍ، ولا يحمله من له دورٌ آخر يرى به أكثر.
--   ٢) مسؤول الحماية: البلاغ وطفله وحده؛ لا مال، ولا كافل، ولا ملفّ طفلٍ آخر.
--   ٣) المحاسب: المال ورقمٌ محاسبيّ؛ لا اسم ولا رمز الملفّ المنشور، ولا سبب حجز، ولا اعتماد.
--   ٤) ما زاد به كلٌّ منهما هو دوالّه وحدها، من الفهرس كلّه لا من قائمةٍ كُتبت باليد.
--   ٥) ولا دورٌ قائم يفتح شيئاً منها.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
\ir fixtures/reads.sql

CREATE FUNCTION pg_temp.must(_ok BOOLEAN, _what TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — %', _what; END IF; END $$;

INSERT INTO tw_people SELECT n, pg_temp.tf_user('tw-' || n || '@example.test', false, n <> 'nofactor')
  FROM unnest(ARRAY['guard', 'books', 'books2', 'nofactor']) n;
CREATE FUNCTION pg_temp.ask(_who TEXT, _duty TEXT, _grant BOOLEAN DEFAULT true, _by TEXT DEFAULT 'proposer') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_user(_by, format('admin_staff_duty_ask(%L, %L, %L, %L)', 'tw-' || _who || '@example.test', _duty, _grant, 'تكليفٌ لعتاد الاختبار')) $$;
CREATE FUNCTION pg_temp.decide(_request TEXT, _yes BOOLEAN DEFAULT true, _by TEXT DEFAULT 'decider') RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_user(_by, format('admin_staff_duty_decide(%L, %L, %L)', _request, _yes, 'راجعته واعتمدته')) $$;
CREATE FUNCTION pg_temp.duty(_who TEXT) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.as_user(_who, 'my_staff_duty()')->>'duty' $$;
CREATE FUNCTION pg_temp.report(_text TEXT, _child TEXT DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _id UUID := public.submit_safeguarding_report(_text, _child, 'معلّمة', NULL, NULL, NULL);
BEGIN RETURN (SELECT r.ticket_id FROM public.safeguarding_reports r WHERE r.id = _id); END $$;

SELECT pg_temp.open_a();
CREATE TEMP TABLE before_grant AS SELECT n, pg_temp.reads(pg_temp.who(n), 'aal2') AS j FROM unnest(ARRAY['guard', 'books']) n;

-- SD-01 التكليف
DO $$
DECLARE _j JSONB; _r TEXT; _n TEXT;
BEGIN
  FOREACH _n IN ARRAY ARRAY['stranger', 'supervisor', 'owner', 'guard', 'sponsor'] LOOP
    PERFORM pg_temp.must(pg_temp.ask('books', 'accountant', true, _n)->>'code' = 'not_authorised', _n || ' يكلّف حساباً');
  END LOOP;
  PERFORM pg_temp.want('جلسةٌ بلا خطوةٍ ثانية', 'proposer',
    $q$admin_staff_duty_ask('tw-books@example.test', 'accountant', true, 'تكليفٌ لعتاد الاختبار')$q$, 'mfa_required', 'aal1');
  PERFORM pg_temp.must(pg_temp.ask('nobody', 'accountant')->>'code' = 'person_unknown', 'بريدٌ لا حساب له');
  PERFORM pg_temp.must(pg_temp.ask('books', 'treasurer')->>'code' = 'bad_duty', 'دورٌ لا وجود له');
  PERFORM pg_temp.must(pg_temp.ask('plain', 'accountant')->>'code' = 'is_admin', 'مديرٌ يحمل الدور المستقلّ');
  PERFORM pg_temp.must(pg_temp.ask('viewer', 'accountant')->>'code' = 'has_other_role', 'عضو فريق دولةٍ يحمل دور المحاسب');
  PERFORM pg_temp.must(pg_temp.ask('owner', 'protection')->>'code' = 'has_other_role', 'صاحب جهةٍ مسؤول حماية');
  PERFORM pg_temp.must(pg_temp.ask('guardian', 'protection')->>'code' = 'has_other_role', 'وليّ طفلٍ مسؤول حماية');
  PERFORM pg_temp.must(pg_temp.ask('nofactor', 'accountant')->>'code' = 'no_factor', 'حسابٌ بلا خطوةٍ ثانية');
  PERFORM pg_temp.must(pg_temp.ask('books', 'accountant', false)->>'code' = 'not_holder', 'سُحب ما لم يُعطَ');

  _j := pg_temp.ask('books', 'accountant');
  PERFORM pg_temp.must((_j->>'ok')::boolean AND _j->>'state' = 'asked', 'لم يُطلب التكليف: ' || _j::text);
  _r := _j->>'request';
  PERFORM pg_temp.must(pg_temp.duty('books') IS NULL, 'الطلب وحده فتح الدور');
  PERFORM pg_temp.want('الشاشة قبل الاعتماد', 'books', 'accountant_overview(NULL)', 'not_authorised');
  PERFORM pg_temp.must(pg_temp.ask('books', 'protection')->>'code' = 'already_asked', 'طلبان على حسابٍ واحد');
  PERFORM pg_temp.must(pg_temp.decide(_r, true, 'proposer')->>'code' = 'same_admin', 'من طلب اعتمد');
  PERFORM pg_temp.must(pg_temp.decide(_r, true, 'supervisor')->>'code' = 'not_authorised', 'غير مديرٍ اعتمد');
  PERFORM pg_temp.must((pg_temp.decide(_r)->>'ok')::boolean AND pg_temp.duty('books') = 'accountant', 'مديران ولم يُفتح');
  PERFORM pg_temp.must(pg_temp.decide(_r)->>'code' = 'not_found', 'قُرّر الطلب مرّتين');
  PERFORM pg_temp.must(pg_temp.ask('books', 'protection')->>'code' = 'has_duty', 'حسابٌ واحد بالدورين');
  PERFORM pg_temp.must((pg_temp.decide(pg_temp.ask('guard', 'protection')->>'request')->>'ok')::boolean AND pg_temp.duty('guard') = 'protection', 'لم يُفتح دور الحماية');
  _r := pg_temp.ask('books2', 'accountant')->>'request';
  PERFORM pg_temp.must((pg_temp.decide(_r, false)->>'ok')::boolean AND pg_temp.duty('books2') IS NULL, 'الرفض فتح الدور');

  -- دورٌ أوسع جاء بعد التكليف يُغلقه، فلا يجتمعان.
  INSERT INTO public.country_staff (country_code, user_id, role) VALUES ('PK', pg_temp.who('books'), 'data_entry');
  PERFORM pg_temp.must(pg_temp.duty('books') IS NULL, 'محاسبٌ في فريق دولة');
  PERFORM pg_temp.want('والشاشة', 'books', 'accountant_overview(NULL)', 'not_authorised');
  DELETE FROM public.country_staff WHERE user_id = pg_temp.who('books');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('guard'), 'admin');
  PERFORM pg_temp.must(pg_temp.duty('guard') IS NULL, 'مسؤول حمايةٍ مستقلّ ومدير');
  DELETE FROM public.user_roles WHERE user_id = pg_temp.who('guard') AND role = 'admin';
  PERFORM pg_temp.must((SELECT count(*) FROM public.audit_log WHERE action LIKE 'staff_duty.%') >= 5, 'التكليف بلا أثر');
  RAISE NOTICE 'PASS — SD-01: التكليف بمديرين وعاملٍ ثانٍ، ولا يجتمع مع دورٍ أوسع';
END $$;

-- SD-02 مسؤول الحماية
CREATE TEMP TABLE sd (k TEXT PRIMARY KEY, id UUID);
INSERT INTO sd VALUES ('one', pg_temp.report('انقطع الطفل عن المدرسة منذ أسبوعين ولا يردّ أحد', 'TW-1')),
                      ('two', pg_temp.report('طلب شخصٌ صور أطفالٍ وقال إنه يعمل مع المنصّة'));
DO $$
DECLARE _one UUID := (SELECT id FROM sd WHERE k = 'one'); _two UUID := (SELECT id FROM sd WHERE k = 'two'); _j JSONB; _c TEXT;
BEGIN
  PERFORM pg_temp.must((SELECT count(*) FROM public.notifications WHERE user_id = pg_temp.who('guard') AND entity = 'safeguarding_report' AND link = '/protection') = 1, 'لم يُخبَر المسؤول المستقلّ مرّةً واحدة');
  PERFORM pg_temp.must((SELECT count(*) FROM public.notifications WHERE user_id = pg_temp.who('officer') AND entity = 'safeguarding_report') = 1, 'المسؤول المدير لم يعد يُخبَر');
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = pg_temp.who('plain') AND entity = 'safeguarding_report'), 'أُخبر مديرٌ غير مسؤول');
  PERFORM pg_temp.want('جلسةٌ بلا خطوةٍ ثانية', 'guard', 'protection_reports()', 'mfa_required', 'aal1');

  _j := pg_temp.as_user('guard', 'protection_reports()');
  PERFORM pg_temp.must(jsonb_array_length(_j->'reports') = 2, 'القائمة ناقصة: ' || _j::text);
  PERFORM pg_temp.must(_j::text NOT LIKE '%المدرسة%' AND _j::text NOT LIKE '%طفل 1%', 'القائمة تعرض نصّ البلاغ أو اسم الطفل قبل فتحه');
  _j := pg_temp.as_user('guard', format('protection_report_open(%L)', _one));
  PERFORM pg_temp.must(_j::text LIKE '%المدرسة%' AND _j->'child' = 'null'::jsonb, 'البلاغ لم يُفتح، أو جاء الطفل قبل ربطه');
  PERFORM pg_temp.must(EXISTS (SELECT 1 FROM public.cc_safeguarding_audit WHERE ticket = _one AND actor = pg_temp.who('guard') AND action = 'view'), 'الاطّلاع بلا أثر');

  PERFORM pg_temp.want('تجميدٌ بلا طفلٍ مربوط', 'guard', format('protection_child_freeze(%L, %L)', _one, 'حمايةً له حتى نتبيّن'), 'child_missing');
  PERFORM pg_temp.want('رقمٌ لا وجود له', 'guard', format('protection_report_child(%L, %L)', _one, 'TW-77'), 'child_unknown');
  PERFORM pg_temp.want('اسمٌ لا رقم', 'guard', format('protection_report_child(%L, %L)', _one, 'طفل 1'), 'child_unknown');
  PERFORM pg_temp.want('ربط الطفل', 'guard', format('protection_report_child(%L, %L)', _one, ' tw-1 '), 'ok');
  _j := pg_temp.as_user('guard', format('protection_report_open(%L)', _one))->'child';
  PERFORM pg_temp.must((SELECT array_agg(x ORDER BY x) FROM jsonb_object_keys(_j) x) = ARRAY['age', 'country', 'file', 'frozen', 'name'], 'بطاقة الطفل فيها غير الأساسيّ: ' || _j::text);
  PERFORM pg_temp.must(_j->>'name' = 'طفل 1' AND _j->>'file' = 'TW-1', 'بطاقة طفلٍ آخر');

  PERFORM pg_temp.want('إغلاقٌ قبل التصعيد', 'guard', format('protection_report_close(%L, %L)', _one, 'escalated_external'), 'escalation_required');
  PERFORM pg_temp.want('بدء المتابعة', 'guard', format('protection_report_follow(%L)', _one), 'ok');
  PERFORM pg_temp.must((SELECT status = 'pending' AND assignee = pg_temp.who('guard') AND first_responded_at IS NOT NULL FROM public.cc_tickets WHERE id = _one), 'المتابعة لم تُكتب');
  PERFORM pg_temp.want('تصعيدٌ بلا ملاحظة', 'guard', format('protection_report_escalate(%L, %L, NULL, %L)', _one, 'police', 'قصير'), 'note_required');
  PERFORM pg_temp.want('تصعيد', 'guard', format('protection_report_escalate(%L, %L, NULL, %L)', _one, 'child_services', 'أبلغنا خدمات الطفل هاتفيّاً'), 'ok');

  PERFORM pg_temp.want('تجميد', 'guard', format('protection_child_freeze(%L, %L)', _one, 'حمايةً له حتى نتبيّن'), 'ok');
  PERFORM pg_temp.must((SELECT reason_code = 'safeguarding' FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1)), 'لم يُجمَّد للحماية');
  _j := pg_temp.as_user('guard', 'protection_reports()');
  PERFORM pg_temp.must(jsonb_array_length(_j->'frozen') = 1, 'المجمَّد ليس في قائمته');
  -- المدير العاديّ يقرأ «مراجعة» ولا يعرف من جمّد.
  PERFORM pg_temp.must((SELECT detail->>'code' = 'review' FROM public.integrity_log WHERE kind = 'sec_orphan_frozen' AND orphan_id = pg_temp.child(1) ORDER BY at DESC LIMIT 1), 'سجلّ الإدارة يقول إنها حماية');
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.child_access_log WHERE viewer_id = pg_temp.who('guard')), 'اطّلاعه في سجلٍّ يقرؤه غير مسؤولي الحماية');
  PERFORM pg_temp.want('إغلاق', 'guard', format('protection_report_close(%L, %L)', _one, 'escalated_external'), 'ok');
  PERFORM pg_temp.want('خطوةٌ على مغلق', 'guard', format('protection_report_follow(%L)', _one), 'ticket_closed');
  PERFORM pg_temp.want('رفع التجميد بعد الإغلاق', 'guard', format('protection_child_unfreeze(%L, %L)', _one, 'زال ما جُمّد لأجله'), 'ok');
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1)), 'لم يُرفع');
  -- تجميد المستندات قرار الإدارة، لا يرفعه.
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) VALUES (pg_temp.child(1), 'مستندٌ ناقص', 'documents', pg_temp.who('plain'));
  PERFORM pg_temp.want('تجميد المستندات', 'guard', format('protection_child_unfreeze(%L, %L)', _one, 'ليس لي أن أرفعه'), 'not_frozen');
  DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(1);

  -- تذكرةٌ ليست بلاغ حماية كأنها لا وجود لها.
  UPDATE public.cc_tickets SET category = 'general' WHERE id = _two;
  FOREACH _c IN ARRAY ARRAY['protection_report_open(%L)', 'protection_report_follow(%L)', 'protection_report_child(%L, ''TW-2'')', 'protection_report_close(%L, ''answered'')'] LOOP
    PERFORM pg_temp.want('تذكرةٌ عاديّة', 'guard', format(_c, _two), 'not_found');
  END LOOP;
  UPDATE public.cc_tickets SET category = 'safeguarding' WHERE id = _two;
  PERFORM pg_temp.must(jsonb_array_length(pg_temp.as_user('guard', 'protection_log()')->'log') >= 6, 'سجلّه ناقص');

  -- لا يتصفّح الأطفال بالربط: لليوم حدّ.
  FOR _n IN 1..40 LOOP
    _j := pg_temp.as_user('guard', format('protection_report_child(%L, %L)', _two, 'TW-' || (1 + _n % 8)));
    EXIT WHEN _j->>'code' = 'too_many';
  END LOOP;
  PERFORM pg_temp.must(_j->>'code' = 'too_many', 'يفتح ما شاء من الأطفال بربطهم واحداً بعد واحد');
  UPDATE public.protection_report_children SET orphan_id = pg_temp.child(2) WHERE ticket_id = _two;
  RAISE NOTICE 'PASS — SD-02: مسؤول الحماية يتابع البلاغ وطفله وحده';
END $$;

-- SD-03 المحاسب
INSERT INTO sd VALUES ('p1', pg_temp.tf_paid(pg_temp.child(1), 50, 'USD', pg_temp.last_month() + 4, NULL, 'creem')),
                      ('p2', pg_temp.tf_paid(pg_temp.child(2), 70, 'USD', pg_temp.last_month() + 5, NULL, 'creem')),
                      ('p3', pg_temp.tf_paid(pg_temp.child(3), 30, 'USD', pg_temp.last_month() + 6, NULL, 'creem')),
                      ('p4', pg_temp.tf_paid(pg_temp.child(4), 40, 'USD', pg_temp.last_month() + 7, NULL, 'manual')),
                      ('own', pg_temp.tf_paid(pg_temp.child(5), 20, 'USD', pg_temp.last_month() + 7, pg_temp.who('books'), 'manual'));
-- مرجع المزوّد في العتاد فيه معرّف الكفالة؛ وفي الحقيقة رقمٌ من عنده لا يدلّ عليها.
SET LOCAL session_replication_role = replica;
UPDATE public.sponsorship_payments p SET provider_payment_id = 'tran_' || sd.k FROM sd WHERE p.id = sd.id AND p.provider <> 'manual';
SET LOCAL session_replication_role = origin;
DO $$ BEGIN PERFORM pg_temp.settle(id) FROM sd WHERE k = 'p3'; END $$;
CREATE FUNCTION pg_temp.all_he_reads() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(x::text, E'\n') FROM (VALUES
    (pg_temp.as_user('books', 'accountant_overview(NULL)')),
    (pg_temp.as_user('books', format('accountant_overview(%L)', pg_temp.last_month()))),
    (pg_temp.as_user('books', format('accountant_transfer(%L, %L)', pg_temp.org_a(), 'USD'))),
    (pg_temp.as_user('books', format('accountant_export(%L)', pg_temp.last_month())))) v(x) $$;
DO $$
DECLARE _j JSONB; _t TEXT; _b TEXT; _hash TEXT; _w RECORD; _i UUID; _code TEXT;
BEGIN
  PERFORM pg_temp.want('جلسةٌ بلا خطوةٍ ثانية', 'books', 'accountant_overview(NULL)', 'mfa_required', 'aal1');
  _j := pg_temp.as_user('books', format('accountant_overview(%L)', pg_temp.last_month()));
  PERFORM pg_temp.must(jsonb_array_length(_j->'payments') = 5, 'المدفوعات ناقصة: ' || _j::text);

  -- لم يُسمَّ بعد في إعداد الجهة: يقرأ ولا يجهّز.
  _t := format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month());
  PERFORM pg_temp.want('تجهيزٌ بلا تسمية', 'books', _t, 'not_named');
  PERFORM pg_temp.must(public.transfer_people_code('LK', pg_temp.org_a(), ARRAY[pg_temp.who('books')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')]) IS NULL, 'لا يُسمّى المحاسب مجهِّزاً');
  PERFORM pg_temp.must(public.transfer_people_code('LK', pg_temp.org_a(), ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('books')], ARRAY[pg_temp.who('confirmer')]) = 'role_mismatch', 'يُسمّى المحاسب معتمِداً');
  PERFORM pg_temp.must(public.transfer_people_code('LK', pg_temp.org_a(), ARRAY[pg_temp.who('preparer')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('books')]) = 'role_mismatch', 'يُسمّى المحاسب مؤكِّداً');
  PERFORM pg_temp.must(public.transfer_people_code('LK', pg_temp.org_a(), ARRAY[pg_temp.who('guard')], ARRAY[pg_temp.who('approver')], ARRAY[pg_temp.who('confirmer')]) = 'role_mismatch', 'يُسمّى مسؤول الحماية مجهِّزاً');
  SET LOCAL session_replication_role = replica;
  UPDATE public.transfer_settings SET preparers = preparers || pg_temp.who('books') WHERE org_id = pg_temp.org_a() AND status = 'active';
  SET LOCAL session_replication_role = origin;

  -- المطابقة بكشف المزوّد: ما تساوى يُطابَق، وما لم يتساوَ يعود بسببه.
  _j := pg_temp.as_user('books', format('transfer_settlement_import(%L::jsonb, %L, false)', jsonb_build_array(
    jsonb_build_object('payment_ref', 'tran_p1', 'currency', 'USD', 'gross', '50', 'fee', '2', 'net', '48', 'settled_on', public.transfer_today(), 'payout_ref', 'PO-9'),
    jsonb_build_object('payment_ref', 'tran_p2',
                       'currency', 'USD', 'gross', '69', 'fee', '2', 'net', '67', 'settled_on', public.transfer_today(), 'payout_ref', 'PO-9')), repeat('c', 64)));
  PERFORM pg_temp.must(_j->'rows'->0->>'code' = 'created' AND _j->'rows'->1->>'code' = 'gross_mismatch', 'المطابقة: ' || _j::text);

  -- لا اسم ولا رمز الملفّ المنشور ولا معرّف طفلٍ ولا كافل، في كلّ ما يقرؤه.
  _t := pg_temp.all_he_reads();
  PERFORM pg_temp.must(_t !~ 'طفل [0-9]' AND _t NOT LIKE '%TW-%' AND _t NOT LIKE '%ac000000-%' AND _t NOT LIKE '%@%', 'في شاشة المحاسب ما يدلّ على الطفل أو الكافل: ' || left(_t, 1500));
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM public.sponsorships s WHERE position(s.id::text IN _t) > 0 OR position(s.sponsor_id::text IN _t) > 0), 'في شاشته معرّف كفالةٍ أو كافل');
  PERFORM pg_temp.must(_t ~ 'F-[0-9A-F]{8}', 'لا رقم محاسبيّاً');

  -- الموقوف كلمةٌ واحدة: مراجعةٌ أو مستندٌ أو حمايةٌ أو حجز مبلغ، الحروف نفسها.
  FOR _w IN SELECT * FROM (VALUES ('review'), ('documents'), ('safeguarding')) v(code) LOOP
    INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) VALUES (pg_temp.child(3), 'سببٌ لا يُعرض', _w.code, pg_temp.who('officer'));
    _t := pg_temp.all_he_reads();
    DELETE FROM public.orphan_freezes WHERE orphan_id = pg_temp.child(3);
    PERFORM pg_temp.must(_t LIKE '%"held"%' AND _t NOT LIKE '%سببٌ لا يُعرض%' AND _t !~ 'review|safeguarding|documents|frozen', 'المحاسب يقرأ سبب الإيقاف: ' || _w.code);
    PERFORM pg_temp.must(COALESCE(_hash, md5(_t)) = md5(_t), 'المحاسب يفرّق بين سببٍ وآخر: ' || _w.code);
    _hash := md5(_t);
  END LOOP;
  FOREACH _code IN ARRAY ARRAY['review', 'safeguarding', 'family'] LOOP
    INSERT INTO public.transfer_exclusions (orphan_id, reason, note, created_by) VALUES (pg_temp.child(3), _code, 'سببٌ لا يُعرض', pg_temp.who('officer'));
    _t := pg_temp.all_he_reads();
    SET LOCAL session_replication_role = replica;
    DELETE FROM public.transfer_exclusions WHERE orphan_id = pg_temp.child(3);
    SET LOCAL session_replication_role = origin;
    PERFORM pg_temp.must(md5(_t) = _hash, 'المحاسب يفرّق بين تجميدٍ وحجز: ' || _code);
  END LOOP;

  -- يجهّز ويرسل للاعتماد، ولا يعتمد ولا يسجّل ولا يفتح شاشة الأسماء.
  _j := pg_temp.as_user('books', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()));
  _b := _j->>'batch';
  PERFORM pg_temp.must((_j->>'lines')::int = 2 AND (_j->>'total')::numeric = 80, 'التجهيز: ' || _j::text);
  PERFORM pg_temp.want('إرسال', 'books', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
  FOREACH _code IN ARRAY ARRAY[format('transfer_batch_authorise(%L, %L)', _b, _j->>'hash'), format('transfer_batch_record(%L, %L, 80, %L)', _b, 'REF-1', public.transfer_today()),
      format('transfer_batch_get(%L)', _b), format('transfer_batch_screen(%L)', _b), format('transfer_batch_log(%L)', _b), format('transfer_batches_list(%L)', 'LK')] LOOP
    _j := pg_temp.as_user('books', _code);
    PERFORM pg_temp.must((_j->>'ok')::boolean IS FALSE, 'فُتح للمحاسب ' || _code || ': ' || left(_j::text, 300));
  END LOOP;
  PERFORM pg_temp.want('ويعتمده مدير', 'approver', format('transfer_batch_authorise(%L, %L)', _b, (SELECT lines_hash FROM public.transfer_batches WHERE id = _b::uuid)), 'ok');
  RAISE NOTICE 'PASS — SD-03: المحاسب يطابق ويجهّز برقمٍ محاسبيّ، ولا يعرف الطفل ولا سبب الإيقاف، ولا يعتمد';

  -- الاسترداد: يسجّله، ويؤكّده مدير.
  PERFORM public.refund_due_open(p.sponsorship_id, 'payment', p.id) FROM public.sponsorship_payments p WHERE p.id IN (SELECT id FROM sd WHERE k IN ('p4', 'own'));
  SELECT id INTO _i FROM public.money_issues WHERE kind = 'refund_due' AND detail->>'source_id' = (SELECT id::text FROM sd WHERE k = 'own');
  PERFORM pg_temp.want('استرداد دفعته هو', 'books', format('accountant_refund_record(%L, %L, %L, %L, 20)', _i, public.transfer_today(), 'OUT-0', 'رُدّ من حساب الندوة'), 'own_payment');
  SELECT id INTO _i FROM public.money_issues WHERE kind = 'refund_due' AND detail->>'source_id' = (SELECT id::text FROM sd WHERE k = 'p4');
  _j := pg_temp.as_user('books', 'accountant_overview(NULL)')->'refunds';
  PERFORM pg_temp.must(_j::text LIKE '%' || _i || '%' AND _j::text LIKE '%40%', 'الاسترداد ليس في قائمته: ' || _j::text);
  PERFORM pg_temp.want('أكثر ممّا يُردّ', 'books', format('accountant_refund_record(%L, %L, %L, %L, 41)', _i, public.transfer_today(), 'OUT-1', 'رُدّ من حساب الندوة'), 'over_due');
  PERFORM pg_temp.want('تسجيل', 'books', format('accountant_refund_record(%L, %L, %L, %L, 40)', _i, public.transfer_today(), 'OUT-1', 'رُدّ من حساب الندوة'), 'ok');
  PERFORM pg_temp.want('ولا يؤكّد', 'books', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'وصل الكافل', (SELECT id FROM public.bank_refunds WHERE bank_reference = 'OUT-1')), 'not_authorised');
  PERFORM pg_temp.must((SELECT status = 'paid' FROM public.sponsorship_payments WHERE id = (SELECT id FROM sd WHERE k = 'p4')), 'التسجيل وحده ردّ الدفعة');
  PERFORM pg_temp.want('ويؤكّده مدير', 'plain', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'وصل الكافل', (SELECT id FROM public.bank_refunds WHERE bank_reference = 'OUT-1')), 'ok');
  PERFORM pg_temp.must((SELECT count(*) = 1 FROM public.transfer_audit WHERE action = 'accountant_export' AND actor = pg_temp.who('books') AND id = (SELECT max(id) FROM public.transfer_audit WHERE action = 'accountant_export')), 'التنزيل بلا أثر');
  RAISE NOTICE 'PASS — SD-04: الاسترداد يسجّله المحاسب ويؤكّده مدير';
END $$;

-- SD-05 ما زاد به كلٌّ منهما دوالّه وحدها. القراءة من الفهرس كلّه: كلّ جدولٍ وكلّ دالّةٍ بلا مُعامل أو بمعرّفٍ من العالَم.
INSERT INTO reads_with SELECT 'uuid', id::text FROM (VALUES (pg_temp.child(1)), (pg_temp.child(2)), (pg_temp.org_a())) v(id);
INSERT INTO reads_with SELECT 'uuid', id::text FROM sd;
INSERT INTO reads_with SELECT 'uuid', id::text FROM public.transfer_batches;
INSERT INTO reads_with SELECT 'uuid', sponsorship_id::text FROM public.sponsorship_payments WHERE id IN (SELECT id FROM sd);
INSERT INTO reads_with VALUES ('text', 'LK'), ('text', 'TW-1'), ('text', 'safeguarding'), ('text,text', 'NULL, ''LK''');
DO $$
DECLARE _who TEXT; _with JSONB; _without JSONB; _again JSONB; _new TEXT; _leak TEXT;
BEGIN
  FOREACH _who IN ARRAY ARRAY['guard', 'books'] LOOP
    _with := pg_temp.reads(pg_temp.who(_who), 'aal2');
    BEGIN
      UPDATE public.staff_duties SET revoked_at = now() WHERE user_id = pg_temp.who(_who);
      _without := pg_temp.reads(pg_temp.who(_who), 'aal2');
      -- قراءتان بلا تغييرٍ بينهما: ما اختلف بينهما رقمٌ جديد كلّ مرّة (تسلسلٌ أو معرّفٌ عشوائيّ)، لا بابٌ فُتح.
      _again := pg_temp.reads(pg_temp.who(_who), 'aal2');
      RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL; END;
    SELECT string_agg(k, E'\n' ORDER BY k) INTO _new FROM jsonb_object_keys(_with) k
     WHERE _with->k IS DISTINCT FROM _without->k AND _again->k IS NOT DISTINCT FROM _without->k
       AND k !~ CASE _who WHEN 'guard' THEN '^(my_staff_duty|protection_[a-z_]+)\(' ELSE '^(my_staff_duty|accountant_[a-z_]+)\(' END;
    PERFORM pg_temp.must(_new IS NULL, 'الدور فتح لـ' || _who || E' غير دوالّه:\n' || _new);
    PERFORM pg_temp.must((SELECT count(*) FROM jsonb_object_keys(_with) k WHERE _with->k IS DISTINCT FROM _without->k) >= 3, 'المقارنة لم ترَ دوالّ ' || _who);
  END LOOP;
  -- مسؤول الحماية: لا مبلغ ولا كافل ولا جهة في دوالّه.
  SELECT string_agg(k || ' ' || left(q.j->>k, 200), E'\n') INTO _leak FROM (SELECT pg_temp.reads(pg_temp.who('guard'), 'aal2') AS j) q, jsonb_object_keys(q.j) k
   WHERE k LIKE 'protection_%' AND (q.j->>k ~ 'amount|currency|USD|sponsor|دار الرحمة|طفل [3-7]');
  PERFORM pg_temp.must(_leak IS NULL, E'في دوالّ الحماية مالٌ أو كافلٌ أو طفلٌ آخر:\n' || _leak);
  RAISE NOTICE 'PASS — SD-05: كلّ دورٍ زاد بدوالّه وحدها، من الفهرس كلّه';
END $$;

-- SD-06 ولا دورٌ قائم يفتح شيئاً منها، ولا الزائر، ولا كلٌّ منهما دوالّ الآخر.
DO $$
DECLARE _who TEXT; _call TEXT; _j JSONB; _one UUID := (SELECT id FROM sd WHERE k = 'one');
        _p TEXT[] := ARRAY['protection_reports()', 'protection_log()', format('protection_report_open(%L)', _one), format('protection_report_follow(%L)', _one),
          format('protection_report_child(%L, %L)', _one, 'TW-1'), format('protection_report_escalate(%L, %L, NULL, %L)', _one, 'police', 'أبلغناهم هاتفيّاً اليوم'),
          format('protection_report_close(%L, %L)', _one, 'answered'), format('protection_child_freeze(%L, %L)', _one, 'سببٌ مكتوب للتجميد'), format('protection_child_unfreeze(%L, %L)', _one, 'سببٌ مكتوب للرفع')];
        _a TEXT[] := ARRAY['accountant_overview(NULL)', format('accountant_transfer(%L, %L)', pg_temp.org_a(), 'USD'), format('accountant_export(%L)', pg_temp.last_month()),
          format('accountant_refund_record(%L, %L, %L, %L, 1)', _one, public.transfer_today(), 'OUT-7', 'رُدّ من حساب الندوة')];
BEGIN
  FOREACH _who IN ARRAY ARRAY['anon', 'stranger', 'sponsor', 'guardian', 'owner', 'viewer', 'entry', 'supervisor', 'plain', 'finance', 'officer', 'guard', 'books'] LOOP
    FOREACH _call IN ARRAY CASE _who WHEN 'guard' THEN _a WHEN 'books' THEN _p ELSE _p || _a END LOOP
      _j := pg_temp.as_user(_who, _call);
      PERFORM pg_temp.must(_j->>'code' = CASE _who WHEN 'anon' THEN 'no_grant' ELSE 'not_authorised' END, _who || ' فتح ' || _call || ': ' || left(_j::text, 300));
    END LOOP;
  END LOOP;
  FOREACH _call IN ARRAY ARRAY['admin_staff_duties()', format('admin_staff_duty_decide(%L, true, %L)', _one, 'سببٌ مكتوب')] LOOP
    FOREACH _who IN ARRAY ARRAY['stranger', 'supervisor', 'guard', 'books'] LOOP
      PERFORM pg_temp.want(_call, _who, _call, 'not_authorised');
    END LOOP;
  END LOOP;
  PERFORM pg_temp.must(NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
     AND c.relname IN ('staff_duties', 'staff_duty_requests', 'protection_report_children', 'protection_freeze_under', 'accounting_file_key')
     AND (NOT c.relrowsecurity OR has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE') OR has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE'))), 'جدولٌ منها يُقرأ أو يُكتب مباشرة');
  PERFORM pg_temp.must(NOT has_function_privilege('authenticated', 'public.accounting_file_no(uuid)', 'EXECUTE'), 'أيّ حسابٍ يحسب الرقم المحاسبيّ لطفلٍ يعرفه');
  RAISE NOTICE 'PASS — SD-06: لا دورٌ قائم ولا زائرٌ يفتح دوالّ الدورين';
END $$;

-- SD-07 السحب: المحاسب يسحبه مديرٌ وحده في الحال، ومسؤول الحماية بمديرين.
DO $$
DECLARE _j JSONB;
BEGIN
  PERFORM pg_temp.must(pg_temp.ask('books', 'accountant', false)->>'state' = 'done' AND pg_temp.duty('books') IS NULL, 'لم يُسحب دور المحاسب في الحال');
  PERFORM pg_temp.want('الشاشة بعد السحب', 'books', 'accountant_overview(NULL)', 'not_authorised');
  PERFORM pg_temp.want('والتجهيز ولو بقي اسمه', 'books', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()), 'not_found');
  _j := pg_temp.ask('guard', 'protection', false);
  PERFORM pg_temp.must(_j->>'state' = 'asked' AND pg_temp.duty('guard') = 'protection', 'مديرٌ وحده أبعد مسؤول الحماية');
  PERFORM pg_temp.must((pg_temp.decide(_j->>'request')->>'ok')::boolean AND pg_temp.duty('guard') IS NULL, 'لم يُسحب بعد اعتماد مديرين');
  PERFORM pg_temp.want('وشاشته', 'guard', 'protection_reports()', 'not_authorised');
  RAISE NOTICE 'PASS — SD-07: السحب يُغلق كلّ شيء في الحال';
END $$;
ROLLBACK;
