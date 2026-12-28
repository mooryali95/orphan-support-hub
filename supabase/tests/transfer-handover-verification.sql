-- الوصول والتسليم والتأكيد وما عاد (20261230203000) — إثبات: حساب الجهة وحده يسجّل، وشخصٌ ثالث يؤكّد،
-- وعشرون من خمسين ليست «وصلت»، وإيصالٌ واحد لا يخدم طفلين، والأسرة الغائبة لا تصنع إيصالاً، والعائد بخطوتين.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE TEMP TABLE tb (k TEXT PRIMARY KEY, id UUID, t TEXT);
GRANT ALL ON tb TO PUBLIC;
CREATE FUNCTION pg_temp.v(_k TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tb WHERE k = _k $$;

SELECT pg_temp.open_a();
INSERT INTO tb (k, id) SELECT 'p' || n, pg_temp.tf_paid(pg_temp.child(n), 50, 'USD', pg_temp.last_month() + 4, CASE n WHEN 1 THEN pg_temp.who('sponsor') END, 'fake') FROM generate_series(1, 4) n;
SELECT pg_temp.settle(id, 2) FROM tb;
-- كفالةٌ نشطة لطفلٍ لم يدفع كافله، وأخرى لطفلٍ محجوز: يظهر الاسمان في الجهة سواءً.
SET LOCAL session_replication_role = replica;
INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
SELECT pg_temp.who('sponsor2'), pg_temp.child(n), 50, 'USD', 'active', now() FROM generate_series(5, 6) n;
SET LOCAL session_replication_role = origin;
INSERT INTO tb VALUES ('b', pg_temp.send('REF-A'));
INSERT INTO tb SELECT 'd' || n, pg_temp.row_for(pg_temp.v('b'), n) FROM generate_series(1, 4) n;

-- TH-01 ما وصل: صاحب حساب الجهة وحده.
DO $$
DECLARE _r TEXT; _t DATE := public.transfer_today(); _b UUID := pg_temp.v('b'); _j JSONB; _rec TEXT;
BEGIN
  _rec := format('org_batch_received(%L, %L, 200, %L)', _b, _t, 'USD');
  PERFORM pg_temp.want('زائر', 'anon', _rec, 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', 'org_transfer_batches()', 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'guardian', 'viewer', 'entry', 'supervisor', 'plain', 'preparer', 'approver', 'confirmer', 'owner_pk'] LOOP
    PERFORM pg_temp.want('ليس صاحب الجهة', _r, _rec, 'not_found');
    IF _r <> 'owner_pk' THEN PERFORM pg_temp.want('قائمة الجهة', _r, 'org_transfer_batches()', 'not_found'); END IF;
  END LOOP;
  IF jsonb_array_length(pg_temp.as_user('owner_pk', 'org_transfer_batches()')->'batches') <> 0 THEN RAISE EXCEPTION 'FAIL — جهةٌ رأت تحويل غيرها'; END IF;
  PERFORM pg_temp.want('تسليمٌ قبل الوصول', 'owner', pg_temp.hand(pg_temp.v('d1'), 50, 'x'), 'received_first');
  PERFORM pg_temp.want('يومٌ قبل التحويل', 'owner', format('org_batch_received(%L, %L, 200, %L)', _b, _t - 1, 'USD'), 'bad_date');
  PERFORM pg_temp.want('يومٌ لم يأتِ', 'owner', format('org_batch_received(%L, %L, 200, %L)', _b, _t + 1, 'USD'), 'bad_date');
  PERFORM pg_temp.want('أكثر مما أُرسل', 'owner', format('org_batch_received(%L, %L, 200.01, %L)', _b, _t, 'USD'), 'bad_amount');
  PERFORM pg_temp.want('صفر', 'owner', format('org_batch_received(%L, %L, 0, %L)', _b, _t, 'USD'), 'bad_amount');
  PERFORM pg_temp.want('عملةٌ فاسدة', 'owner', format('org_batch_received(%L, %L, 200, %L)', _b, _t, 'usd'), 'bad_currency');
  PERFORM pg_temp.want('الوصول', 'owner', format('org_batch_received(%L, %L, 190, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('تصحيحه قبل التسليم', 'owner', format('org_batch_received(%L, %L, 180, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('تصحيحه قبل التسليم', 'owner', _rec, 'ok');
  _j := pg_temp.as_user('owner', 'org_transfer_batches()')->'batches'->0;
  IF jsonb_array_length(_j->'rows') <> 4 OR _j->'not_in' <> '["طفل 5", "طفل 6"]'::jsonb OR (_j->>'undistributed')::numeric <> 200
     OR _j::text ~ '"fees?[_"]|correction|sponsor|settle|paid|refund|tw-|مستفيد' THEN RAISE EXCEPTION 'FAIL — ما تراه الجهة: %', _j; END IF;
  RAISE NOTICE 'PASS — TH-01: الوصول من حساب الجهة وحده، ولا رسم ولا كافل في قائمتها';
END $$;

-- TH-02 التسليم: كلّ رفضٍ بسببه، والإيصال لطفله وحده.
DO $$
DECLARE _r TEXT; _t DATE := public.transfer_today(); _d1 UUID := pg_temp.v('d1'); _d2 UUID := pg_temp.v('d2'); _p1 TEXT; _p2 TEXT; _j JSONB;
BEGIN
  _p1 := pg_temp.upload(_d1, 'etag-one');
  IF _p1 !~ ('^' || _d1 || '/[0-9a-f-]{36}-slip\.jpg$') THEN RAISE EXCEPTION 'FAIL — المسار: %', _p1; END IF;
  PERFORM pg_temp.want('زائر', 'anon', pg_temp.hand(_d1, 50, _p1), 'no_grant');
  PERFORM pg_temp.want('زائر', 'anon', format('org_slip_upload_path(%L, %L)', _d1, 'a.jpg'), 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'guardian', 'viewer', 'entry', 'supervisor', 'plain', 'approver', 'confirmer', 'owner_pk'] LOOP
    PERFORM pg_temp.want('تسليمٌ من غير الجهة', _r, pg_temp.hand(_d1, 50, _p1), 'not_found');
    PERFORM pg_temp.want('مسارٌ لغير الجهة', _r, format('org_slip_upload_path(%L, %L)', _d1, 'a.jpg'), 'not_found');
  END LOOP;
  PERFORM pg_temp.want('نوعٌ غير مقبول', 'owner', format('org_slip_upload_path(%L, %L)', _d1, 'slip.exe'), 'slip_type');
  PERFORM pg_temp.want('يومٌ قبل أن يُرسل', 'owner', pg_temp.hand(_d1, 50, _p1, 'USD', _t - 1), 'bad_date');
  PERFORM pg_temp.want('سنتٌ ثالث', 'owner', pg_temp.hand(_d1, 49.999, _p1), 'bad_amount');
  PERFORM pg_temp.want('عملةٌ غير ما وصل', 'owner', pg_temp.hand(_d1, 50, _p1, 'LKR'), 'bad_currency');
  PERFORM pg_temp.want('أكثر مما وصل', 'owner', pg_temp.hand(_d1, 200.01, _p1), 'over_received');
  PERFORM pg_temp.want('بلا إيصال', 'owner', pg_temp.hand(_d1, 50, NULL), 'slip_missing');
  PERFORM pg_temp.want('إيصالٌ صدر لصفٍّ آخر', 'owner', pg_temp.hand(_d2, 50, _p1), 'slip_missing');
  PERFORM pg_temp.want('مسارٌ لم يصدره الخادم', 'owner', pg_temp.hand(_d1, 50, _d1 || '/' || gen_random_uuid() || '-slip.jpg'), 'slip_missing');
  _p2 := pg_temp.as_user('owner', format('org_slip_upload_path(%L, %L)', _d2, 'b.png'))->>'path';
  PERFORM pg_temp.want('مسارٌ لم يُرفع إليه شيء', 'owner', pg_temp.hand(_d2, 50, _p2), 'slip_missing');
  -- عشرون من خمسين: تُسجَّل ناقصةً ولا تُؤكَّد.
  _j := pg_temp.as_user('owner', pg_temp.hand(_d1, 20, _p1));
  IF NOT (_j->>'ok')::boolean OR NOT (_j->>'short')::boolean THEN RAISE EXCEPTION 'FAIL — النقص لم يُقل: %', _j; END IF;
  -- الصورة نفسها لطفلٍ آخر.
  PERFORM pg_temp.want('صورةٌ واحدة لطفلين', 'owner', pg_temp.hand(_d2, 50, pg_temp.upload(_d2, 'etag-one')), 'slip_reused');
  IF NOT EXISTS (SELECT 1 FROM public.transfer_audit WHERE action = 'slip_reused') THEN RAISE EXCEPTION 'FAIL — المحاولة لم تُكتب'; END IF;
  PERFORM pg_temp.want('تسليم الثاني', 'owner', pg_temp.hand(_d2, 50, pg_temp.upload(_d2)), 'ok');
  -- بعد التسليم: لا ينزل ما وصل عمّا سُلّم منه ولا تتغيّر عملته، وما بينهما يُصحَّح (في transfer-facts-verification).
  PERFORM pg_temp.want('أقلّ ممّا سُلّم', 'owner', format('org_batch_received(%L, %L, 69.99, %L)', pg_temp.v('b'), _t, 'USD'), 'below_handed');
  PERFORM pg_temp.want('تغيير عملته', 'owner', format('org_batch_received(%L, %L, 60000, %L)', pg_temp.v('b'), _t, 'LKR'), 'locked');
  RAISE NOTICE 'PASS — TH-02: إيصالٌ لكلّ طفل، والنقص مسجَّلٌ ظاهر';
END $$;

-- TH-03 الإيصال لا يُفتح إلا من بابه، وكلّ فتحٍ مسجَّل.
DO $$
DECLARE _r TEXT; _c TEXT := format('transfer_slip_open(%L)', pg_temp.v('d1')); _j JSONB; _n INT; _uid UUID;
BEGIN
  PERFORM pg_temp.want('زائر', 'anon', _c, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'pk_entry'] LOOP PERFORM pg_temp.want('فتحٌ لمن لا يحقّ له', _r, _c, 'not_found'); END LOOP;
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'confirmer', _c, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('إيصالٌ لم يُرفع', 'confirmer', format('transfer_slip_open(%L)', pg_temp.v('d4')), 'slip_missing');
  _j := pg_temp.as_user('confirmer', _c); PERFORM pg_temp.as_user('plain', _c); PERFORM pg_temp.as_user('plain', _c);
  IF _j->>'bucket' <> 'transfer-slips' OR _j->>'path' IS NULL THEN RAISE EXCEPTION 'FAIL — الفتح: %', _j; END IF;
  IF (SELECT count(*) FROM public.transfer_audit WHERE action = 'slip_open') <> 3
     OR (SELECT count(*) FROM public.child_access_log WHERE orphan_id = pg_temp.child(1) AND 'transfer_slip' = ANY (scopes)) <> 2 THEN
    RAISE EXCEPTION 'FAIL — فتحٌ بلا أثر'; END IF;
  -- وما من عميلٍ يقرأ الدلو أو يكتب فيه، ولا صاحب الجهة ولا الوليّ ولا المدير.
  FOREACH _r IN ARRAY ARRAY['owner', 'guardian', 'plain', 'confirmer'] LOOP
    _uid := pg_temp.who(_r);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    SET LOCAL ROLE authenticated;
    BEGIN SELECT count(*) INTO _n FROM storage.objects WHERE bucket_id = 'transfer-slips'; EXCEPTION WHEN insufficient_privilege THEN _n := 0; END;
    IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — % يقرأ الإيصالات من المخزن', _r; END IF;
    BEGIN
      INSERT INTO storage.objects (bucket_id, name) VALUES ('transfer-slips', 'x/' || gen_random_uuid()); _n := 1;
    EXCEPTION WHEN insufficient_privilege THEN _n := 0; END;
    IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — % يكتب في دلو الإيصالات', _r; END IF;
    RESET ROLE;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  RAISE NOTICE 'PASS — TH-03: بابٌ واحد للإيصال، وكلّ فتحٍ مكتوب';
END $$;

-- TH-04 التأكيد: الشخص الثالث وحده، ولا يُؤكَّد ناقصٌ ولا إيصالٌ تبدّل.
DO $$
DECLARE _r TEXT; _d1 UUID := pg_temp.v('d1'); _d2 UUID := pg_temp.v('d2'); _b UUID := pg_temp.v('b'); _j JSONB; _c1 TEXT; _c2 TEXT; _p TEXT; _swap RECORD;
BEGIN
  _c1 := format('transfer_confirm_delivery(%L)', _d1); _c2 := format('transfer_confirm_delivery(%L)', _d2);
  PERFORM pg_temp.want('زائر', 'anon', _c2, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'pk_entry'] LOOP PERFORM pg_temp.want('تأكيدٌ من خارج الفريق', _r, _c2, 'not_found'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'supervisor', 'plain', 'preparer', 'approver'] LOOP PERFORM pg_temp.want('تأكيدٌ من غير المسمّى', _r, _c2, 'not_named'); END LOOP;
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'confirmer', _c2, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('لم يُسلَّم بعد', 'confirmer', format('transfer_confirm_delivery(%L)', pg_temp.v('d3')), 'handover_missing');
  _j := pg_temp.as_user('confirmer', _c1);
  IF _j->>'code' <> 'short_handover' OR (_j->>'handed')::numeric <> 20 OR (_j->>'due')::numeric <> 50 THEN RAISE EXCEPTION 'FAIL — عشرون من خمسين: %', _j; END IF;
  -- المسمّى للتأكيد شارك في خطوةٍ قبله: كلّ مشاركةٍ على حدة، في قاعدةٍ عُبث بها.
  FOR _swap IN SELECT * FROM (VALUES
      ('أعدّ', format('UPDATE public.transfer_batches SET editors = editors || %L::uuid WHERE id = %L', pg_temp.who('confirmer'), _b)),
      ('اعتمد', format('UPDATE public.transfer_batches SET authorised_by = %L WHERE id = %L', pg_temp.who('confirmer'), _b)),
      ('سجّل الوصول', format('UPDATE public.transfer_batches SET received_by = %L WHERE id = %L', pg_temp.who('confirmer'), _b)),
      ('سجّل تسليماً', format('UPDATE public.disbursements SET handed_by = %L WHERE id = %L', pg_temp.who('confirmer'), _d1)),
      ('أدخل كشف المزوّد', format('UPDATE public.payment_settlements SET recorded_by = %L WHERE payment_id = %L', pg_temp.who('confirmer'), pg_temp.v('p4')))) v(what, sql) LOOP
    BEGIN
      SET LOCAL session_replication_role = replica;
      EXECUTE _swap.sql;
      SET LOCAL session_replication_role = origin;
      PERFORM pg_temp.want('المؤكِّد ' || _swap.what, 'confirmer', _c2, 'same_person');
      RAISE EXCEPTION 'undo' USING ERRCODE = 'P0002';
    EXCEPTION WHEN no_data_found THEN SET LOCAL session_replication_role = origin;
    END;
  END LOOP;
  -- تبدّل الملفّ بعد التسجيل، أو حُذف.
  UPDATE storage.objects SET metadata = '{"eTag": "\"other\""}' WHERE name = (SELECT slip_path FROM public.disbursements WHERE id = _d2);
  PERFORM pg_temp.want('إيصالٌ تبدّل', 'confirmer', _c2, 'slip_changed');
  DELETE FROM storage.objects WHERE name = (SELECT slip_path FROM public.disbursements WHERE id = _d2);
  PERFORM pg_temp.want('إيصالٌ حُذف', 'confirmer', _c2, 'slip_missing');
  PERFORM pg_temp.want('إعادة رفعه', 'owner', pg_temp.hand(_d2, 50, pg_temp.upload(_d2)), 'ok');
  -- لا يُؤكَّد إيصالٌ لم يفتحه المؤكِّد بعد آخر رفع: فتحُ القديم لا يكفي، ولا فتحُ غيره.
  PERFORM pg_temp.want('أُعيد رفعه ولم يُفتح', 'confirmer', _c2, 'slip_not_opened');
  PERFORM pg_temp.want('وفتحه غيرُه', 'plain', format('transfer_slip_open(%L)', _d2), 'ok');
  PERFORM pg_temp.want('لم يفتحه هو', 'confirmer', _c2, 'slip_not_opened');
  PERFORM pg_temp.seen(_d2); _j := pg_temp.as_user('confirmer', _c2);
  IF _j->>'status' <> 'delivered' OR (_j->>'closed')::boolean THEN RAISE EXCEPTION 'FAIL — التأكيد: %', _j; END IF;
  PERFORM pg_temp.want('تأكيدٌ ثانٍ لا يضرّ', 'confirmer', _c2, 'ok');
  PERFORM pg_temp.want('تعديل المؤكَّد', 'owner', pg_temp.hand(_d2, 50, 'x'), 'bad_state');
  -- تصحيح الناقص ثم تأكيده.
  PERFORM pg_temp.want('بقيّة المبلغ', 'owner', pg_temp.hand(_d1, 50, pg_temp.upload(_d1)), 'ok');
  PERFORM pg_temp.seen(_d1); PERFORM pg_temp.want('تأكيده', 'confirmer', _c1, 'ok');
  IF EXISTS (SELECT 1 FROM public.timeline_events WHERE orphan_id IN (pg_temp.child(1), pg_temp.child(2)))
     OR EXISTS (SELECT 1 FROM public.notifications WHERE user_id = pg_temp.who('sponsor') AND title NOT LIKE 'أهلاً بك%') THEN
    RAISE EXCEPTION 'FAIL — خبرٌ لكافلٍ قبل أن تُفتح الدولة'; END IF;
  RAISE NOTICE 'PASS — TH-04: المؤكِّد لم يشارك في شيء، ولا تأكيد لناقصٍ ولا لملفٍّ تبدّل، ولا خبر لكافل';
END $$;

-- TH-05 أسرةٌ لم يُوصل إليها، وطفلٌ لم يعد عند الجهة.
DO $$
DECLARE _d3 UUID := pg_temp.v('d3'); _j JSONB; _w TEXT; _prob TEXT; _n INT; _r TEXT;
BEGIN
  _w := format('transfer_family_wait(%L, %L)', _d3, 'سافرت الأسرة وتعود آخر الشهر');
  _prob := format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d3, 'family_unreachable');
  PERFORM pg_temp.want('زائر', 'anon', _w, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'pk_entry'] LOOP PERFORM pg_temp.want('انتظارٌ من خارج الفريق', _r, _w, 'not_found'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'plain', 'approver'] LOOP PERFORM pg_temp.want('انتظارٌ من غير المسمّى', _r, _w, 'not_named'); END LOOP;
  PERFORM pg_temp.want('لم تسجّل الجهة تعذّراً', 'confirmer', _w, 'problem_missing');
  PERFORM pg_temp.want('سببٌ لا نعرفه', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d3, 'lazy'), 'bad_problem');
  -- تسليمٌ سُجّل خطأً ثم سُحب: يبقى مكتوباً في التدقيق.
  PERFORM pg_temp.want('تسليمٌ خطأ', 'owner', pg_temp.hand(_d3, 50, pg_temp.upload(_d3)), 'ok');
  PERFORM pg_temp.want('انتظارٌ مع تسليم', 'confirmer', _w, 'handover_marked');
  PERFORM pg_temp.want('التعذّر', 'owner', _prob, 'ok');
  IF (SELECT handed_on FROM public.disbursements WHERE id = _d3) IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM public.transfer_audit WHERE action = 'handover_problem' AND (detail->'withdrawn'->>'amount')::numeric = 50) THEN
    RAISE EXCEPTION 'FAIL — سحب التسليم'; END IF;
  PERFORM pg_temp.want('بلا سبب', 'confirmer', format('transfer_family_wait(%L, %L)', _d3, 'لا'), 'reason_required');
  PERFORM pg_temp.want('الانتظار', 'confirmer', _w, 'ok');
  IF (SELECT status FROM public.disbursements WHERE id = _d3) <> 'waiting_family' THEN RAISE EXCEPTION 'FAIL — حالة الانتظار'; END IF;
  -- نصيبها محجوز: ما سُلّم منه لغيرها يُكتب كما وقع، ولا يُؤكَّد فيه شيءٌ حتى يقبله من لم يشارك. فإن كان خطأً وسُحب زال السؤال.
  _j := pg_temp.as_user('owner', pg_temp.hand(pg_temp.v('d4'), 50.01, pg_temp.upload(pg_temp.v('d4'))));
  IF _j->>'waits' IS DISTINCT FROM 'over' OR public.transfer_received_state(pg_temp.v('b')) <> 'short' THEN RAISE EXCEPTION 'FAIL — نصيب الغائب: %', _j; END IF;
  PERFORM pg_temp.want('سحبه', 'owner', format('org_undo_handover(%L)', pg_temp.v('d4')), 'ok');
  IF public.transfer_received_state(pg_temp.v('b')) <> 'ok' THEN RAISE EXCEPTION 'FAIL — سُحب الزائد وبقي السؤال'; END IF;
  -- لم يعد الطفل عندنا: بلاغٌ لمسؤول الحماية فوراً، مرّةً واحدة، بلا اسمه.
  FOR _n IN 1..2 LOOP PERFORM pg_temp.want('غادر الطفل', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', pg_temp.v('d4'), 'child_left'), 'ok'); END LOOP;
  SELECT count(*) INTO _n FROM public.cc_tickets t JOIN public.cc_conversations c ON c.id = t.conversation_id
   WHERE c.category = 'safeguarding' AND t.priority = 'urgent' AND c.country = 'LK' AND c.subject = 'لم يعد الطفل لدى الجهة الميدانية';
  IF _n <> 1 OR EXISTS (SELECT 1 FROM public.cc_messages m JOIN public.cc_conversations c ON c.id = m.conversation_id
       WHERE c.category = 'safeguarding' AND (m.body LIKE '%طفل 4%' OR m.body NOT LIKE '%TB-%')) THEN RAISE EXCEPTION 'FAIL — بلاغ المغادرة (%)', _n; END IF;
  RAISE NOTICE 'PASS — TH-05: الغائب حالةٌ معلنة ونصيبه محفوظ، والمغادرة بلاغٌ فوريّ بلا اسم';
END $$;

-- TH-06 المال العائد: المعتمِد يقترح، ومن لم يشارك يؤكّد، وعندها فقط تعود الدفعة مرشّحة.
DO $$
DECLARE _d4 UUID := pg_temp.v('d4'); _d2 UUID := pg_temp.v('d2'); _t DATE := public.transfer_today(); _p TEXT; _j JSONB; _ret UUID; _r TEXT; _dec TEXT; _b2 JSONB;
BEGIN
  _p := format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t, 'BACK-1', 'غادر الطفل وأعادت الجهة المبلغ');
  PERFORM pg_temp.want('زائر', 'anon', _p, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'preparer', 'confirmer', 'supervisor'] LOOP PERFORM pg_temp.want('اقتراحٌ من غير مدير', _r, _p, 'not_authorised'); END LOOP;
  PERFORM pg_temp.want('مديرٌ غير مسمّى', 'plain', _p, 'not_named');
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'approver', _p, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('سُلّم بإيصال', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d2, _t, 'BACK-1', 'سببٌ مكتوب'), 'bad_state');
  PERFORM pg_temp.want('أكثر من نصيبه', 'approver', format('transfer_return_propose(%L, %L, %L, 50.01, %L)', _d4, _t, 'BACK-1', 'سببٌ مكتوب'), 'bad_amount');
  PERFORM pg_temp.want('يومٌ لم يأتِ', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t + 1, 'BACK-1', 'سببٌ مكتوب'), 'bad_date');
  PERFORM pg_temp.want('مرجعٌ ناقص', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t, 'x', 'سببٌ مكتوب'), 'bad_bank_ref');
  PERFORM pg_temp.want('مرجع التحويل نفسه', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t, 'ref-a', 'سببٌ مكتوب'), 'bank_ref_used');
  PERFORM pg_temp.want('بلا سبب', 'approver', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t, 'BACK-1', ''), 'reason_required');
  -- صفٌّ عليه تسليمٌ بإيصال ولم يُؤكَّد: لا يُقترح إرجاعه.
  PERFORM pg_temp.want('الجهة سجّلت التسليم', 'owner', pg_temp.hand(_d4, 50, pg_temp.upload(_d4)), 'ok');
  PERFORM pg_temp.want('عليه تسليم', 'approver', _p, 'handover_marked');
  PERFORM pg_temp.want('ثم سحبته', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _d4, 'child_left'), 'ok');
  _j := pg_temp.as_user('approver', _p); _ret := (_j->>'id')::uuid;
  IF _ret IS NULL THEN RAISE EXCEPTION 'FAIL — الاقتراح: %', _j; END IF;
  -- الاقتراح وحده لا يحرّر شيئاً، ويوقف ما عداه.
  IF EXISTS (SELECT 1 FROM public.transfer_candidates('LK', NULL, NULL, NULL) WHERE source_id = pg_temp.v('p4')) THEN RAISE EXCEPTION 'FAIL — اقتراحٌ أعاد الدفعة مرشّحة'; END IF;
  PERFORM pg_temp.want('اقتراحٌ ثانٍ', 'approver2', format('transfer_return_propose(%L, %L, %L, 50, %L)', _d4, _t, 'BACK-2', 'سببٌ مكتوب'), 'return_pending');
  PERFORM pg_temp.want('تسليمٌ أثناءه', 'owner', pg_temp.hand(_d4, 50, 'x'), 'return_pending');
  PERFORM pg_temp.want('تأكيدٌ أثناءه', 'confirmer', format('transfer_confirm_delivery(%L)', _d4), 'return_pending');
  PERFORM pg_temp.want('انتظارٌ أثناءه', 'confirmer', format('transfer_family_wait(%L, %L)', _d4, 'سببٌ مكتوب'), 'return_pending');
  _dec := format('transfer_return_decide(%L, true, %L)', _ret, 'ظهر في كشف البنك');
  PERFORM pg_temp.want('زائر', 'anon', _dec, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer'] LOOP PERFORM pg_temp.want('قرارٌ من خارج الفريق', _r, _dec, 'not_found'); END LOOP;
  PERFORM pg_temp.want('المقترح نفسه', 'approver', _dec, 'same_person');
  PERFORM pg_temp.want('معتمِدٌ آخر', 'approver2', _dec, 'not_named');
  PERFORM pg_temp.want('بلا سبب', 'confirmer', format('transfer_return_decide(%L, true, %L)', _ret, ''), 'reason_required');
  -- رُفض أوّلاً: لم يظهر في البنك. فيُقترح من جديد بالمرجع نفسه.
  PERFORM pg_temp.want('الرفض', 'confirmer', format('transfer_return_decide(%L, false, %L)', _ret, 'لم يظهر في الكشف'), 'ok');
  PERFORM pg_temp.want('قرارٌ ثانٍ', 'confirmer', _dec, 'bad_state');
  _j := pg_temp.as_user('approver', _p); _ret := (_j->>'id')::uuid;
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _ret, 'ظهر في كشف البنك'));
  IF _j->>'state' <> 'confirmed' OR NOT (_j->>'closed')::boolean THEN RAISE EXCEPTION 'FAIL — التأكيد يغلق التحويل: %', _j; END IF;
  IF (SELECT closed_at FROM public.transfer_batches WHERE id = pg_temp.v('b')) IS NULL
     OR (SELECT count(*) FROM public.transfer_audit WHERE action = 'batch_closed') <> 1 THEN RAISE EXCEPTION 'FAIL — التحويل لم يُغلق: اثنان وصلا وواحدٌ ينتظر وواحدٌ عاد'; END IF;
  PERFORM pg_temp.want('ما وصل بعد الإغلاق', 'owner', format('org_batch_received(%L, %L, 200, %L)', pg_temp.v('b'), _t, 'USD'), 'batch_closed');
  -- الدفعة مرشّحةٌ بعلامتها، ومن اقترح إعادتها لا يعتمد إرسالها.
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month()));
  _b2 := pg_temp.as_user('preparer', format('transfer_batch_get(%L)', _j->>'batch'));
  IF jsonb_array_length(_b2->'lines') <> 1 OR NOT (_b2->'lines'->0->>'resent')::boolean THEN RAISE EXCEPTION 'FAIL — العائدة بلا علامتها: %', _b2->'lines'; END IF;
  PERFORM pg_temp.want('إرسالها', 'preparer', format('transfer_batch_submit(%L, %L)', _j->>'batch', _j->>'hash'), 'ok');
  PERFORM pg_temp.want('يعتمدها من أعادها', 'approver', format('transfer_batch_authorise(%L, %L)', _j->>'batch', _j->>'hash'), 'same_person');
  PERFORM pg_temp.want('يعتمدها غيره', 'approver2', format('transfer_batch_authorise(%L, %L)', _j->>'batch', _j->>'hash'), 'ok');
  PERFORM pg_temp.want('مرجع الإعادة لا يُستعمل', 'approver2', format('transfer_batch_record(%L, %L, 50, %L)', _j->>'batch', 'back-1', _t), 'bank_ref_used');
  -- الغائب وُجد: يُسلَّم ويُؤكَّد ولو أُغلق التحويل.
  PERFORM pg_temp.want('عادت الأسرة', 'owner', pg_temp.hand(pg_temp.v('d3'), 50, pg_temp.upload(pg_temp.v('d3'))), 'ok');
  PERFORM pg_temp.seen(pg_temp.v('d3')); PERFORM pg_temp.want('تأكيد وصولها', 'confirmer', format('transfer_confirm_delivery(%L)', pg_temp.v('d3')), 'ok');
  RAISE NOTICE 'PASS — TH-06: العائد بخطوتين، ومرجعه واحد، والمقترِح لا يعتمد إرساله ثانيةً';
END $$;

-- TH-07 عملتان: المستحقّ نصيبٌ ممّا وصل مقرَّبٌ إلى أسفل إلى ما يُدفع في اليد، والباقي يعود مسجَّلاً قبل أن يُغلق.
DO $$
DECLARE _b UUID; _d UUID[]; _j JSONB; _t DATE := public.transfer_today(); _i INT; _x RECORD; _ret UUID;
BEGIN
  FOR _i IN 1..3 LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 40, 'EUR', pg_temp.last_month() + 4, NULL, 'fake'), 1); END LOOP;
  _b := pg_temp.send('REF-EUR', 'EUR');
  _d := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2), pg_temp.row_for(_b, 3)];
  PERFORM pg_temp.want('وصل بالروبية', 'owner', format('org_batch_received(%L, %L, 40000, %L)', _b, _t, 'LKR'), 'ok');
  _j := pg_temp.as_user('owner', pg_temp.hand(_d[1], 13332, pg_temp.upload(_d[1]), 'LKR'));
  IF (_j->>'short')::boolean THEN RAISE EXCEPTION 'FAIL — لا يُعرف النصيب قبل أن يُقبل ما وصل، فلا يُسمّى ناقصاً: %', _j; END IF;
  -- لا سعر عند المنصّة لهذه العملة: لا يُؤكَّد على المبلغ شيءٌ حتى يقبله مديرٌ لم يشارك.
  PERFORM pg_temp.want('ما وصل لم يُصدَّق', 'confirmer', format('transfer_confirm_delivery(%L)', _d[1]), 'received_unverified');
  PERFORM pg_temp.want('يقبله مدير', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك بالروبية'), 'ok');
  IF NOT (SELECT (r->>'short')::boolean FROM jsonb_array_elements(pg_temp.as_user('owner', 'org_transfer_batches()')->'batches') x, jsonb_array_elements(x->'rows') r
           WHERE r->>'id' = _d[1]::text) THEN RAISE EXCEPTION 'FAIL — أقلّ من النصيب بروبيةٍ لم يُعدّ ناقصاً'; END IF;
  PERFORM pg_temp.want('الناقص', 'confirmer', format('transfer_confirm_delivery(%L)', _d[1]), 'short_handover');
  FOR _i IN 1..2 LOOP
    PERFORM pg_temp.want('النصيب', 'owner', pg_temp.hand(_d[_i], 13333, pg_temp.upload(_d[_i]), 'LKR'), 'ok');
    PERFORM pg_temp.seen(_d[_i]); PERFORM pg_temp.want('تأكيده', 'confirmer', format('transfer_confirm_delivery(%L)', _d[_i]), 'ok');
  END LOOP;
  PERFORM pg_temp.want('الباقي وفي التحويل صفٌّ معلَّق', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-R', 'سببٌ مكتوب'), 'rows_open');
  -- أعادت الجهة أقلّ من نصيب الثالث: لا يُغلق حتى يُسجَّل الفرق عائداً.
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 13000, %L)', _d[3], _t, 'BACK-3', 'لم تُوجد الأسرة'));
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'ظهر في كشف البنك'));
  IF (_j->>'closed')::boolean THEN RAISE EXCEPTION 'FAIL — أُغلق وعند الجهة ٣٣٣ روبية: %', _j; END IF;
  _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b));
  IF (_j->'account'->>'undistributed')::numeric <> 334 THEN RAISE EXCEPTION 'FAIL — ما بقي عند الجهة: %', _j->'account'; END IF;
  _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-R', 'أعادت الجهة ما بقي'));
  -- 333 من نصيب الثالث. والروبيةُ الرابعة والثلاثون باقي التقريب، ليست نصيبَ أحد: لا تُطلب ولا تُسجَّل، ويُسمّيها التحويل حين يُغلق.
  IF (_j->>'amount')::numeric <> 333 OR _j->>'currency' <> 'LKR' THEN RAISE EXCEPTION 'FAIL — الباقي يحسبه الخادم: %', _j; END IF;
  IF (SELECT (x->>'leftover')::numeric FROM jsonb_array_elements(pg_temp.as_user('owner', 'org_transfer_batches()')->'batches') x WHERE x->>'id' = _b::text) IS DISTINCT FROM 333
     OR (pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'account'->>'leftover')::numeric IS DISTINCT FROM 333 THEN
    RAISE EXCEPTION 'FAIL — ما تطلبه شاشةُ الجهة غيرُ ما يسجّله المدير'; END IF;
  _ret := (_j->>'id')::uuid;
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _ret, 'ظهر في كشف البنك'));
  IF NOT (_j->>'closed')::boolean OR (SELECT closed_at FROM public.transfer_batches WHERE id = _b) IS NULL THEN RAISE EXCEPTION 'FAIL — لم يُغلق بعد تسجيل الباقي: %', _j; END IF;
  IF (pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'account'->>'remainder')::numeric <> 1 THEN RAISE EXCEPTION 'FAIL — باقي التقريب لا يُسمّى'; END IF;
  PERFORM pg_temp.want('لا باقي بعده', 'approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-RR', 'سببٌ مكتوب'), 'bad_state');
  RAISE NOTICE 'PASS — TH-07: بعملتين، وكلّ نصيبٍ حتى آخر روبيةٍ قبل الإغلاق';
END $$;

-- TH-08 تحويلٌ ارتدّ كلّه قبل أن يصل: تعود صفوفه ويُغلق بلا «وصل».
DO $$
DECLARE _b UUID; _j JSONB; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(1), 70, 'GBP', pg_temp.last_month() + 4, NULL, 'fake'), 1);
  _b := pg_temp.send('REF-GBP', 'GBP');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 70, %L)', pg_temp.row_for(_b, 1), _t, 'BACK-GBP', 'ردّ البنك التحويل'));
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'ظهر في كشف البنك'));
  IF NOT (_j->>'closed')::boolean THEN RAISE EXCEPTION 'FAIL — المرتدّ لم يُغلق: %', _j; END IF;
  RAISE NOTICE 'PASS — TH-08: المرتدّ يعود ويُغلق';
END $$;

-- TH-09 لا يُطلب من الجهة تسليمُ كسرٍ لا يُدفع: 62,000 فرنكٍ على ثلاثة، وشهران بروبيةٍ لها سنتات. يُسلَّم الصحيح ويُؤكَّد كاملاً،
-- ويُغلق التحويل من آخر تأكيد، ويُسمّى ما بقي من التقريب. وما نقص عن الصحيح واحداً ناقصٌ.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _i INT; _x RECORD;
BEGIN
  FOR _x IN SELECT * FROM (VALUES ('CHF', 'XOF', ARRAY[30, 30, 30]::numeric[], 62000, 20666, 2.00), ('LKR', 'LKR', ARRAY[15072.33, 9043.40]::numeric[], 24115.73, NULL, 0.73),
                                  ('CAD', 'USD', ARRAY[10, 10, 10]::numeric[], 20, 6.66, 0.02)) v(cur, got, paid, received, each, rest) LOOP
    FOR _i IN 1..array_length(_x.paid, 1) LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), _x.paid[_i], _x.cur, pg_temp.last_month() + 4, NULL, 'fake'), 0); END LOOP;
    _b := pg_temp.send('REF-' || _x.cur, _x.cur);
    PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, %L, %L)', _b, _t, _x.received, _x.got), 'ok');
    IF public.transfer_received_state(_b) = 'unverified' THEN PERFORM pg_temp.want('يقبله مدير', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok'); END IF;
    FOR _i IN 1..array_length(_x.paid, 1) LOOP
      _d := pg_temp.row_for(_b, _i);
      SELECT x->'row' INTO _j FROM jsonb_array_elements(pg_temp.as_user('owner', format('transfer_batch_get(%L)', _b))->'lines') x WHERE x->'row'->>'id' = _d::text;
      IF (_j->>'due')::numeric <> COALESCE(_x.each, floor(_x.paid[_i])) THEN RAISE EXCEPTION 'FAIL — المطلوب من الجهة بعملة %: %', _x.got, _j; END IF;
      _j := pg_temp.as_user('owner', pg_temp.hand(_d, (_j->>'due')::numeric - public.cash_unit(_x.got), pg_temp.upload(_d), _x.got));
      IF NOT (_j->>'short')::boolean THEN RAISE EXCEPTION 'FAIL — أقلّ من الصحيح بواحدٍ لم يُعدّ ناقصاً: %', _j; END IF;
      PERFORM pg_temp.want('الصحيح', 'owner', pg_temp.hand(_d, COALESCE(_x.each, floor(_x.paid[_i])), pg_temp.upload(_d), _x.got), 'ok');
      PERFORM pg_temp.seen(_d); _j := pg_temp.as_user('confirmer', format('transfer_confirm_delivery(%L)', _d));
      IF NOT (_j->>'ok')::boolean OR (_j->>'closed')::boolean IS DISTINCT FROM (_i = array_length(_x.paid, 1)) THEN RAISE EXCEPTION 'FAIL — تأكيد الصحيح بعملة %: %', _x.got, _j; END IF;
    END LOOP;
    _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'account';
    IF (_j->>'remainder')::numeric <> _x.rest THEN RAISE EXCEPTION 'FAIL — باقي التقريب بعملة %: %', _x.got, _j; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — TH-09: ما يُطلب من الجهة يُدفع في اليد، وباقي التقريب مسمّى';
END $$;

-- TH-10 صُحّح ما وصل بعد أن أُكّد تسليمُ أسرةٍ على نصيبها الأوّل: ما زاد لها تسلّمه الجهة ثانيةً أو تعيده؛ وهنا تعيده: يُطلب
-- منها مرّةً واحدة، ويُغلق التحويل بعودته. ومن عاد نصيبُه في التحويل نفسه لا يبقى محبوساً. ونقصٌ اقتُرح قبل التصحيح لا يُؤكَّد بمبلغه القديم.
CREATE FUNCTION pg_temp.tell(_b UUID, _in NUMERIC, _cur TEXT, _code TEXT DEFAULT 'ok') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('وصل ' || _in, 'owner', format('org_batch_received(%L, %L, %L, %L)', _b, public.transfer_today(), _in, _cur), _code);
  IF _code = 'ok' AND public.transfer_received_state(_b) IN ('short', 'unverified') THEN
    PERFORM pg_temp.want('يقبله مدير', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok'); END IF;
END $$;
CREATE FUNCTION pg_temp.give(_d UUID, _a NUMERIC, _cur TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('سُلّم ' || _a, 'owner', pg_temp.hand(_d, _a, pg_temp.upload(_d), _cur), 'ok');
  PERFORM pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _d));
  PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
END $$;
-- يقترحه المعتمِد ويؤكّده الثالث: ما يحسبه الخادم هو المتوقَّع، وهل أُغلق به.
CREATE FUNCTION pg_temp.back_ok(_call TEXT, _amount NUMERIC, _closed BOOLEAN) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user('approver', _call);
BEGIN
  IF (SELECT r.amount FROM public.transfer_returns r WHERE r.id = (_j->>'id')::uuid) IS DISTINCT FROM _amount THEN RAISE EXCEPTION 'FAIL — المطلوب من الجهة % والمتوقَّع %', _j, _amount; END IF;
  _j := pg_temp.as_user('confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'ظهر في كشف البنك'));
  IF (_j->>'closed')::boolean IS DISTINCT FROM _closed THEN RAISE EXCEPTION 'FAIL — إغلاقُ التحويل بعد %: %', _amount, _j; END IF;
END $$;
DO $$
DECLARE _b UUID; _d UUID[]; _j JSONB; _t DATE := public.transfer_today(); _x RECORD; _i INT; _rest TEXT := 'transfer_remainder_propose(%L, %L, %L, %L)';
BEGIN
  -- ١) بعملته وبغيرها: سُلّم الأوّل على ما قيل أوّلاً، ثم زيد. ثم يُغلق.
  FOR _x IN SELECT * FROM (VALUES ('AUD', 'AUD', 2, 96, 48, 100, 50, 2), ('SGD', 'LKR', 3, 45000, 15000, 45600, 15200, 200)) v(cur, got, n, first, due1, later, due2, rest) LOOP
    FOR _i IN 1.._x.n LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 50, _x.cur, pg_temp.last_month() + 4, NULL, 'fake'), 0); END LOOP;
    _b := pg_temp.send('REF-' || _x.cur, _x.cur); _d := ARRAY(SELECT pg_temp.row_for(_b, i) FROM generate_series(1, _x.n) i);
    PERFORM pg_temp.tell(_b, _x.first, _x.got); PERFORM pg_temp.give(_d[1], _x.due1, _x.got);
    PERFORM pg_temp.tell(_b, _x.later, _x.got);
    -- وبعد التسليم لا تتغيّر عملة ما وصل. ويُنقَص، فينتظر مديراً لم يشارك ولو قارب السعر، حتى يعود كاملاً أو يُقبل.
    PERFORM pg_temp.tell(_b, _x.later - 1, _x.got); PERFORM pg_temp.tell(_b, _x.later, 'EUR', 'locked'); PERFORM pg_temp.tell(_b, _x.later, _x.got);
    FOR _i IN 2.._x.n LOOP PERFORM pg_temp.give(_d[_i], _x.due2, _x.got); END LOOP;
    IF (SELECT closed_at FROM public.transfer_batches WHERE id = _b) IS NOT NULL THEN RAISE EXCEPTION 'FAIL — أُغلق وعند الجهة % %', _x.rest, _x.got; END IF;
    -- وما زاد نصيبُ أسرةٍ بعينها: لا يعود بلا اسمها، فلا يُقرأ ضائعاً ولا يُقال إنها أخذته. تقول الجهة إنها لم تجدها، فيعود من سطرها.
    PERFORM pg_temp.want('لا يعود بلا اسم أسرته', 'approver', format(_rest, _b, _t, 'BACK-' || _x.cur, 'أعادت الجهة ما زاد'), 'rows_open');
    PERFORM pg_temp.want('لم تُوجد الأسرة ثانيةً', 'owner', format('org_rest_problem(%L, %L)', _d[1], 'family_unreachable'), 'ok');
    PERFORM pg_temp.back_ok(format('transfer_return_propose(%L, %L, %L, %L, %L)', _d[1], _t, 'BACK-' || _x.cur, _x.rest, 'أعادت الجهة ما زاد'), _x.rest, true);
    _j := pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'account';
    IF (_j->>'undistributed')::numeric + (_j->>'leftover')::numeric + (_j->>'remainder')::numeric <> 0 THEN RAISE EXCEPTION 'FAIL — حسابُ ما أُغلق: %', _j; END IF;
  END LOOP;
  -- ٢) والثاني عاد بعضُ نصيبه: تعيد الجهة ما زاد للأوّل باسمه، ثم ما بقي من نصيب الثاني، فيُغلق ويعود شهرُه جاهزاً كاملاً.
  FOR _i IN 1..2 LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 50, 'NZD', pg_temp.last_month() + 4, NULL, 'fake'), 0); END LOOP;
  _b := pg_temp.send('REF-NZD', 'NZD'); _d := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2)];
  PERFORM pg_temp.tell(_b, 96, 'NZD'); PERFORM pg_temp.give(_d[1], 48, 'NZD'); PERFORM pg_temp.tell(_b, 100, 'NZD');
  PERFORM pg_temp.back_ok(format('transfer_return_propose(%L, %L, %L, 45, %L)', _d[2], _t, 'BACK-NZD-2', 'لم تُوجد الأسرة'), 45, false);
  PERFORM pg_temp.want('لم تُوجد أسرة الأوّل ثانيةً', 'owner', format('org_rest_problem(%L, %L)', _d[1], 'family_unreachable'), 'ok');
  PERFORM pg_temp.back_ok(format('transfer_return_propose(%L, %L, %L, 2, %L)', _d[1], _t, 'BACK-NZD-1', 'أعادت الجهة ما زاد له'), 2, false);
  PERFORM pg_temp.back_ok(format(_rest, _b, _t, 'BACK-NZD', 'أعادت الجهة ما بقي عندها'), 5, true);
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'NZD', pg_temp.last_month()));
  IF (_j->>'total')::numeric IS DISTINCT FROM 50 THEN RAISE EXCEPTION 'FAIL — شهرُ من عاد نصيبُه لا يُجهَّز: %', _j; END IF;
  -- ٣) نقصٌ اقتُرح ثم صُحّح ما وصل: لا يُؤكَّد بمبلغه القديم. يُرفض، ويُقترح من جديد بمبلغه اليوم، أو تعيد الجهة الباقي.
  FOR _i IN 1..2 LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 50, 'BGN', pg_temp.last_month() + 4, NULL, 'fake'), 0); END LOOP;
  _b := pg_temp.send('REF-BGN', 'BGN'); _d := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2)];
  PERFORM pg_temp.tell(_b, 90, 'BGN');
  PERFORM pg_temp.back_ok(format('transfer_return_propose(%L, %L, %L, 40, %L)', _d[1], _t, 'BACK-BGN-1', 'لم تُوجد الأسرة'), 40, false);
  _j := pg_temp.as_user('approver', format('transfer_shortfall_propose(%L, %L)', _d[1], 'رسمٌ أخذه البنك'));
  IF (_j->>'amount')::numeric <> 5 THEN RAISE EXCEPTION 'FAIL — النقص: %', _j; END IF;
  PERFORM pg_temp.tell(_b, 100, 'BGN');
  PERFORM pg_temp.want('نقصٌ تغيّر بعد اقتراحه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'نتحمّله'), 'gap_changed');
  PERFORM pg_temp.want('يُرفض', 'confirmer', format('transfer_return_decide(%L, false, %L)', _j->>'id', 'تغيّر النقص'), 'ok');
  PERFORM pg_temp.give(_d[2], 50, 'BGN');
  BEGIN
    PERFORM pg_temp.back_ok(format(_rest, _b, _t, 'BACK-BGN', 'أعادت الجهة الباقي'), 10, true);
    RAISE EXCEPTION 'undo' USING ERRCODE = 'MC009';
  EXCEPTION WHEN SQLSTATE 'MC009' THEN NULL; END;
  PERFORM pg_temp.back_ok(format('transfer_shortfall_propose(%L, %L)', _d[1], 'رسمٌ أخذه البنك'), 10, true);
  -- ٤) ونقصٌ أُكّد ثم زاد ما وصل: يُقترح ما زاد من جديد، ولا خطأٌ خام.
  FOR _i IN 1..2 LOOP PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(_i), 50, 'BRL', pg_temp.last_month() + 4, NULL, 'fake'), 0); END LOOP;
  _b := pg_temp.send('REF-BRL', 'BRL'); _d := ARRAY[pg_temp.row_for(_b, 1), pg_temp.row_for(_b, 2)];
  PERFORM pg_temp.tell(_b, 90, 'BRL');
  PERFORM pg_temp.back_ok(format('transfer_return_propose(%L, %L, %L, 40, %L)', _d[1], _t, 'BACK-BRL-1', 'لم تُوجد الأسرة'), 40, false);
  PERFORM pg_temp.back_ok(format('transfer_shortfall_propose(%L, %L)', _d[1], 'رسمٌ أخذه البنك'), 5, false);
  PERFORM pg_temp.tell(_b, 100, 'BRL'); PERFORM pg_temp.give(_d[2], 50, 'BRL');
  PERFORM pg_temp.back_ok(format(_rest, _b, _t, 'BACK-BRL', 'أعادت الجهة الباقي'), 5, true);
  RAISE NOTICE 'PASS — TH-10: ما وصل يُصحَّح بعد التسليم، ويُغلق التحويل حين يُحسب ماله كلّه';
END $$;
ROLLBACK;
