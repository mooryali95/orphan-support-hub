-- دليلُ التحويل (20261230200000 إلى 20261230210000) — إثبات: فرقُ الصرف لا يمضي صامتاً ولا يقيسه من شارك، والإيصال يُفتح
-- ويُردّ، والقائمة تقول ما عاد وما وصل ناقصاً، والسجلّ والكشوف تكفي من يغلق الشهر، ولا أثر فيها لبلاغ حماية.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: جاء % وأُريد %', _label, COALESCE(_got, 'لا شيء'), COALESCE(_want, 'لا شيء'); END IF; END $$;
CREATE FUNCTION pg_temp.pay(_n INTEGER, _amount NUMERIC, _fee NUMERIC DEFAULT 0) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _p UUID := pg_temp.tf_paid(pg_temp.child(_n), _amount, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor'), 'fake');
BEGIN PERFORM pg_temp.settle(_p, _fee); RETURN _p; END $$;
CREATE FUNCTION pg_temp.rate(_by TEXT, _rate NUMERIC) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _x RECORD;
BEGIN
  -- سعرٌ واحد للعملتين في اليوم: ما سبقه يصير سعر أمس وما قبله.
  DELETE FROM public.fx_rates WHERE base = 'USD' AND quote = 'LKR' AND public.fx_source_is_seed(source);
  FOR _x IN SELECT id FROM public.fx_rates WHERE base = 'USD' AND quote = 'LKR' ORDER BY as_of LOOP UPDATE public.fx_rates SET as_of = as_of - 1 WHERE id = _x.id; END LOOP;
  PERFORM pg_temp.as_user(_by, format('admin_set_fx_rate(%L, %L, %L, %L, %L)', 'USD', 'LKR', _rate, public.transfer_today(), 'نشرة البنك المركزي'));
END $$;
CREATE FUNCTION pg_temp.doubt(_b UUID) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', x->>'received_state', x->>'rate_doubt') FROM (SELECT pg_temp.as_user('plain', format('transfer_batch_get(%L)', _b))->'batch' AS x) q $$;
SAVEPOINT clean;

-- TE-01 الحالة التي رآها المراجع: نقصٌ بنحو عشرةٍ في المئة أُغلق عليه التحويل صامتاً. الآن: 3%، ولا يقيس السعرُ عملَ كاتبه.
DO $$
DECLARE _b UUID; _t DATE := public.transfer_today(); _w TEXT; _rec TEXT; _far TEXT;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 100); PERFORM pg_temp.pay(2, 125); PERFORM pg_temp.rate('plain', 610);
  _b := pg_temp.send('REF-TE1');
  _far := format('org_batch_received(%L, %L, 124000, %L)', _b, _t, 'LKR'); _rec := format('org_batch_received(%L, %L, 134000, %L)', _b, _t, 'LKR');
  PERFORM pg_temp.want('وصل ناقصاً 9.7%', 'owner', _far, 'ok');
  PERFORM pg_temp.is('لا يمضي صامتاً', pg_temp.doubt(_b), 'unverified far');
  PERFORM pg_temp.want('وصل بفرق 2.4%', 'owner', _rec, 'ok');
  PERFORM pg_temp.is('رسمُ بنكٍ مراسل يمضي', pg_temp.doubt(_b), 'ok');
  -- كاتبُ السعر: من اعتمد التحويل، ومن سُمّي ولم يعمل فيه، ومن رفع كشف المزوّد الذي فيه.
  FOREACH _w IN ARRAY ARRAY['approver', 'approver2', 'finance'] LOOP
    PERFORM pg_temp.rate(_w, 610); PERFORM pg_temp.want('سُجّل بعد سعره', 'owner', _rec, 'ok');
    PERFORM pg_temp.is('لا يقيس السعرُ ما لكاتبه يدٌ فيه: ' || _w, pg_temp.doubt(_b), 'unverified writer');
  END LOOP;
  -- ومديرٌ يملك الجهة.
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin');
  PERFORM pg_temp.rate('owner', 610); DELETE FROM public.user_roles WHERE user_id = pg_temp.who('owner') AND role = 'admin';
  PERFORM pg_temp.want('سُجّل بعد سعر مالكها', 'owner', _rec, 'ok'); PERFORM pg_temp.is('ولا سعرُ من يملك الجهة', pg_temp.doubt(_b), 'unverified writer');
  -- سعرٌ قفز في الشهر نفسه: قولُ واحدٍ لا يكفي، ولو وافق ما وصل.
  PERFORM pg_temp.rate('decider', 550); PERFORM pg_temp.want('وصل على سعرٍ قفز', 'owner', _far, 'ok');
  PERFORM pg_temp.is('السعر القافز لا يُصدّق وحده', pg_temp.doubt(_b), 'unverified jump');
  PERFORM pg_temp.want('ويقبله من لم يشارك', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك المراسل'), 'ok');
  PERFORM pg_temp.is('قُبل', pg_temp.doubt(_b), 'accepted jump');
  PERFORM pg_temp.is('ولوحةُ الأسعار تسمّي كاتبه', (SELECT x->>'writer' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_fx_overview()')->'rates') x WHERE x->>'base' = 'USD' AND x->>'quote' = 'LKR'), 't•••@example.test');
  RAISE NOTICE 'PASS — TE-01: ما بعُد عن السعر يُقال، والسعر لا يقيس عمل كاتبه، ولا يكفي وحده إن قفز';
END $$;
ROLLBACK TO clean;

-- TE-02 القائمة تقول ما عاد وما وصل ناقصاً، والتغطية تقول المبالغ لا العدد وحده.
DO $$
DECLARE _b UUID; _j JSONB; _t DATE := public.transfer_today(); _x JSONB;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 45); PERFORM pg_temp.pay(2, 55);
  _b := pg_temp.send('REF-TE2'); PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 100, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(pg_temp.row_for(_b, 2), 55, pg_temp.upload(pg_temp.row_for(_b, 2))), 'ok');
  PERFORM pg_temp.seen(pg_temp.row_for(_b, 2)); PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', pg_temp.row_for(_b, 2)), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 45, %L)', pg_temp.row_for(_b, 1), _t, 'BACK-TE2', 'لم تُوجد الأسرة'));
  PERFORM pg_temp.want('عاد', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'ظهر في الكشف'), 'ok');
  _x := pg_temp.as_user('plain', 'transfer_batches_list(''LK'')')->'batches'->0;
  PERFORM pg_temp.is('أُغلق وفيه ما عاد', concat_ws(' ', _x->>'closed', _x->>'delivered', _x->>'returned', _x->'back'->0->>'kind', _x->'back'->0->>'sum', _x->'back'->0->>'currency', _x->>'arrived_short'), 'true 1 1 return 45.00 USD false');
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(3), 100, 'EUR', pg_temp.last_month() + 4, NULL, 'fake')); _b := pg_temp.send('REF-TE2B', 'EUR');
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 80, %L)', _b, _t, 'EUR'), 'ok');
  _j := pg_temp.as_user('plain', 'transfer_batches_list(''LK'')');
  PERFORM pg_temp.is('ويُقال إنه وصل ناقصاً', (SELECT x->>'arrived_short' FROM jsonb_array_elements(_j->'batches') x WHERE x->>'id' = _b::text), 'true');
  PERFORM pg_temp.is('والتغطية بالمبالغ', (SELECT concat_ws(' ', (x->'sums'->>'sent')::numeric, (x->'sums'->>'ready')::numeric) FROM jsonb_array_elements(_j->'coverage') x WHERE x->>'currency' = 'USD'), '55.00 45.00');
  RAISE NOTICE 'PASS — TE-02: «اكتملت» لا تُخفي ما عاد ولا ما نقص، وكلّ عددٍ بمبلغه';
END $$;
ROLLBACK TO clean;

-- TE-03 المؤكِّد يردّ إيصالاً لا يطابق: يعود الصفّ إلى الجهة بسببه، ولا تعود الصورة نفسها.
DO $$
DECLARE _b UUID; _d UUID; _no TEXT; _t DATE := public.transfer_today(); _r TEXT; _o JSONB;
BEGIN
  PERFORM pg_temp.open_a(); PERFORM pg_temp.pay(1, 50); _b := pg_temp.send('REF-TE3'); _d := pg_temp.row_for(_b, 1);
  _no := format('transfer_slip_refuse(%L, %L)', _d, 'الاسم على الإيصال ليس لهذه الأسرة');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 50, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('لا إيصال بعد', 'confirmer', _no, 'handover_missing');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d, 'photo-1')), 'ok');
  PERFORM pg_temp.want('زائر', 'anon', _no, 'no_grant');
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'viewer', 'pk_entry'] LOOP PERFORM pg_temp.want('ردٌّ من خارج الفريق', _r, _no, 'not_found'); END LOOP;
  FOREACH _r IN ARRAY ARRAY['entry', 'plain', 'preparer', 'approver'] LOOP PERFORM pg_temp.want('ردٌّ من غير المسمّى', _r, _no, 'not_named'); END LOOP;
  PERFORM pg_temp.want('جلسةٌ ضعيفة', 'confirmer', _no, 'mfa_required', 'aal1');
  PERFORM pg_temp.want('ولم يفتحه', 'confirmer', _no, 'slip_not_opened');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('بلا سبب', 'confirmer', format('transfer_slip_refuse(%L, %L)', _d, 'لا'), 'reason_required');
  PERFORM pg_temp.want('ردّه', 'confirmer', _no, 'ok');
  _o := pg_temp.as_user('owner', 'org_transfer_batches()')->'batches'->0->'rows'->0;
  PERFORM pg_temp.is('عاد إلى الجهة بسببه', concat_ws(' ', _o->>'handed_on', _o->>'slip', _o->>'slip_refused'), 'false الاسم على الإيصال ليس لهذه الأسرة');
  PERFORM pg_temp.want('والصورة المردودة', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d, 'photo-1')), 'slip_same');
  PERFORM pg_temp.want('إيصالٌ آخر', 'owner', pg_temp.hand(_d, 50, pg_temp.upload(_d, 'photo-2')), 'ok');
  PERFORM pg_temp.is('وزال السبب', pg_temp.as_user('owner', 'org_transfer_batches()')->'batches'->0->'rows'->0->>'slip_refused', NULL);
  PERFORM pg_temp.want('فتحُه القديمَ لا يكفي', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'slip_not_opened');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('ثم يُؤكَّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  PERFORM pg_temp.want('ولا يُردّ بعد تأكيده', 'confirmer', _no, 'bad_state');
  PERFORM pg_temp.is('والردّ مكتوب', (SELECT concat_ws(' ', (detail->>'amount')::numeric, reason) FROM public.transfer_audit WHERE action = 'slip_refuse'), '50.00 الاسم على الإيصال ليس لهذه الأسرة');
  RAISE NOTICE 'PASS — TE-03: لا يُؤكَّد إيصالٌ لم يُفتح، وما لا يطابق يعود إلى الجهة بسببه';
END $$;
ROLLBACK TO clean;

-- TE-04 سجلّ التحويل والكشوف: من فعل ماذا ومتى وبكم، لمديرٍ بعاملين لا يملك الجهة، ولا يُعرف منها أنّ بلاغاً فُتح.
DO $$
DECLARE _b UUID; _d UUID; _j JSONB; _t DATE := public.transfer_today(); _r TEXT; _log TEXT; _csv TEXT; _x JSONB; _p UUID;
BEGIN
  UPDATE public.profiles SET full_name = 'أمل المعتمِدة' WHERE id = pg_temp.who('approver');
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100, 4); PERFORM pg_temp.pay(2, 60); _b := pg_temp.send('REF-TE4'); _d := pg_temp.row_for(_b, 1);
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 160, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 100, pg_temp.upload(_d)), 'ok'); PERFORM pg_temp.seen(_d);
  PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  _log := format('transfer_batch_log(%L)', _b); _csv := format('admin_transfer_export(%L, %L, %L)', 'LK', _t - 40, _t);
  FOREACH _r IN ARRAY ARRAY[_log, _csv] LOOP
    PERFORM pg_temp.want('زائر', 'anon', _r, 'no_grant'); PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _r, 'mfa_required', 'aal1');
    PERFORM pg_temp.want('فريق الدولة', 'confirmer', _r, 'not_authorised'); PERFORM pg_temp.want('الجهة', 'owner', _r, 'not_authorised');
  END LOOP;
  _j := pg_temp.as_user('plain', _log);
  -- وبعد «لم يعد الطفل عندنا» يُفتح بلاغٌ لمسؤول الحماية: السجلّ يقول ما قالته الجهة وحده، ولا يقول إنّ بلاغاً فُتح.
  PERFORM pg_temp.want('غادر الطفل', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', pg_temp.row_for(_b, 2), 'child_left'), 'ok');
  PERFORM pg_temp.is('ما زاد في السجلّ', (SELECT string_agg(x->>'action', ',') FROM jsonb_array_elements(pg_temp.as_user('plain', _log)->'rows') WITH ORDINALITY q(x, n) WHERE n > jsonb_array_length(_j->'rows')), 'handover_problem');
  IF NOT EXISTS (SELECT 1 FROM public.transfer_audit WHERE action = 'child_left_ticket') THEN RAISE EXCEPTION 'عتاد: لم يُفتح بلاغ'; END IF;
  SELECT x INTO _x FROM jsonb_array_elements(_j->'rows') x WHERE x->>'action' = 'authorise';
  PERFORM pg_temp.is('من اعتمد باسمه', _x->>'who', 'أمل المعتمِدة · t•••@example.test');
  SELECT x INTO _x FROM jsonb_array_elements(_j->'rows') x WHERE x->>'action' = 'record';
  PERFORM pg_temp.is('والتسجيل بمبلغه ومرجعه', concat_ws(' ', (_x->>'amount')::numeric, _x->>'currency', _x->>'bank_ref'), '160.00 USD REF-TE4');
  SELECT x INTO _x FROM jsonb_array_elements(_j->'rows') x WHERE x->>'action' = 'handover';
  PERFORM pg_temp.is('والتسليم بسطره', concat_ws(' ', (_x->>'line_no' IS NOT NULL)::text, (_x->>'amount')::numeric, _x->>'currency'), 'true 100.00 USD');
  IF _j::text ~ 'slip\.jpg|طفل \d' THEN RAISE EXCEPTION 'FAIL — مسار صورةٍ أو اسم طفلٍ في السجلّ: %', _j; END IF;
  _j := pg_temp.as_user('plain', _csv);
  PERFORM pg_temp.is('سطران', jsonb_array_length(_j->'rows')::text, '2');
  SELECT x INTO _x FROM jsonb_array_elements(_j->'rows') x WHERE x->>'child_file' = 'TW-1';
  PERFORM pg_temp.is('والسطر كاملٌ من الدفع إلى التأكيد', concat_ws(' ', (_x->>'paid')::numeric, (_x->>'sent')::numeric, _x->>'bank_ref', _x->>'status', (_x->>'handed_amount')::numeric, _x->>'authorised_by', _x->>'confirmed_by'),
    '100.00 100.00 REF-TE4 delivered 100.00 أمل المعتمِدة · t•••@example.test t•••@example.test');
  IF _j::text ~ 'طفل \d|slip' THEN RAISE EXCEPTION 'FAIL — اسم طفلٍ في الكشف: %', _j; END IF;
  PERFORM pg_temp.is('وتصديره مكتوب', (SELECT detail->>'rows' FROM public.transfer_audit WHERE action = 'export'), '2');
  PERFORM pg_temp.want('مدّةٌ مقلوبة', 'plain', format('admin_transfer_export(%L, %L, %L)', 'LK', _t, _t - 1), 'bad_date');
  -- ومديرٌ يملك الجهة لا يقرأ سجلّها ولا سطورها.
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin'); INSERT INTO auth.mfa_factors (user_id, status) VALUES (pg_temp.who('owner'), 'verified') ON CONFLICT DO NOTHING;
  PERFORM pg_temp.want('مديرٌ يملكها', 'owner', _log, 'not_found'); PERFORM pg_temp.is('ولا سطورها', pg_temp.as_user('owner', _csv)->>'rows', '[]');
  RAISE NOTICE 'PASS — TE-04: السجلّ والكشف يكفيان من يغلق الشهر، بلا اسم طفلٍ ولا أثر بلاغ';
END $$;
ROLLBACK TO clean;

-- TE-05 تصدير المدفوعات يقول ما في الدفتر: الرسم من الكشف، والمردود، والصافي، وأوّل شهر الضيف، ورقم التحويل.
DO $$
DECLARE _p UUID; _p2 UUID; _g UUID; _b UUID; _j JSONB; _x JSONB;
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100, 4.35);
  _p2 := pg_temp.tf_paid(pg_temp.child(2), 80, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor'), 'fake'); PERFORM pg_temp.payment_now(_p2, 'paid', 30);
  _g := pg_temp.tf_claimed_guest(pg_temp.child(3), 45, 'USD', pg_temp.last_month() + 4, pg_temp.who('sponsor2'));
  _b := pg_temp.send('REF-TE5'); _j := pg_temp.as_user('plain', 'admin_export(''payments'')');
  SELECT x INTO _x FROM jsonb_array_elements(_j) x WHERE x->>'orphan_code' = 'TW-1';
  PERFORM pg_temp.is('مُرسلةٌ بكشفها', concat_ws(' ', _x->>'kind', (_x->>'amount')::numeric, (_x->>'fee')::numeric, (_x->>'net')::numeric, _x->>'payout_ref', (_x->>'transfer_no' = (SELECT batch_no FROM public.transfer_batches WHERE id = _b))::text, _x->>'transfer_status', (_x->>'sent')::numeric), 'payment 100.00 4.35 95.65 PO-1 true recorded 100.00');
  SELECT x INTO _x FROM jsonb_array_elements(_j) x WHERE x->>'orphan_code' = 'TW-2';
  PERFORM pg_temp.is('ومردودٌ بعضها ولا كشف لها', concat_ws(' ', (_x->>'refunded')::numeric, COALESCE(_x->>'fee', 'لا يُعرف'), COALESCE(_x->>'net', 'لا يُعرف')), '30.00 لا يُعرف لا يُعرف');
  SELECT x INTO _x FROM jsonb_array_elements(_j) x WHERE x->>'orphan_code' = 'TW-3';
  PERFORM pg_temp.is('وأوّل شهر الضيف فيها', concat_ws(' ', _x->>'kind', (_x->>'amount')::numeric, (_x->>'invoice_no' LIKE 'G-%')::text), 'guest_first_month 45.00 true');
  RAISE NOTICE 'PASS — TE-05: التصدير يطابق الدفتر';
END $$;
ROLLBACK TO clean;

-- TE-06 ما على الندوة أن تضيفه، ولمَ: رسومٌ تتحمّلها، وردودٌ بعد الإرسال، وما خرج ولم يعد.
DO $$
DECLARE _b UUID; _j JSONB; _x JSONB; _p UUID; _t DATE := public.transfer_today();
BEGIN
  PERFORM pg_temp.open_a(); _p := pg_temp.pay(1, 100, 4); PERFORM pg_temp.pay(2, 60, 2); _b := pg_temp.send('REF-TE6');
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 140, %L)', _b, _t, 'USD'), 'ok');
  PERFORM pg_temp.want('يقبله', 'plain', format('transfer_received_accept(%L, %L)', _b, 'رأيت إشعار البنك'), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 52.5, %L)', pg_temp.row_for(_b, 2), _t, 'BACK-TE6', 'لم تُوجد الأسرة'));
  PERFORM pg_temp.want('عاد نصيبه', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'ظهر في الكشف'), 'ok');
  PERFORM pg_temp.payment_now(_p, 'paid', 35); PERFORM pg_temp.pay(3, 90);
  SELECT x INTO _x FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_overview()')->'money_by_currency') x WHERE x->>'currency' = 'USD';
  PERFORM pg_temp.is('للأطفال', (_x->'owed'->>'children')::numeric::text, '150.00');
  PERFORM pg_temp.is('ولِمَ لا يكفي ما عندنا', concat_ws(' ', (_x->'owed'->>'fees')::numeric, (_x->'owed'->>'refunds')::numeric, (_x->'owed'->>'lost')::numeric), '6.00 35.00 7.50');
  PERFORM pg_temp.is('والحساب يُغلق', ((_x->'owed'->>'children')::numeric + (_x->'owed'->>'promised')::numeric + (_x->'owed'->>'outside')::numeric - (_x->'owed'->>'fees')::numeric - (_x->'owed'->>'refunds')::numeric - (_x->'owed'->>'lost')::numeric)::text, (_x->>'undisbursed')::numeric::text);
  RAISE NOTICE 'PASS — TE-06: ما على الندوة أن تضيفه يُسمّى بأسبابه';
END $$;
ROLLBACK;
