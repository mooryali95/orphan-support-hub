-- مال الكفالات الذي لم يُصرف (sponsorship_balance) — إثبات: حسابٌ واحد بكلّ عملةٍ وحدها، أجزاؤه بجواره
-- تُجمع إليه، ويقرؤه رأس النظرة العامّة ولوحة العملات والملخّص من المكان نفسه.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE FUNCTION pg_temp.fund(_kind TEXT, _id UUID, _amount NUMERIC) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user('finance', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, %L, %L, %L)',
  _kind, _id, 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', _amount, 'USD', public.transfer_today()));
BEGIN
  IF _j->>'id' IS NULL THEN RAISE EXCEPTION 'لم يُسجَّل التخصيص: %', _j; END IF;
  RETURN (_j->>'id')::uuid;
END $$;
-- حساب عملةٍ واحدة كما يقرؤه المدير في النظرة العامّة، بترتيب الأجزاء ثم الحاصل.
CREATE FUNCTION pg_temp.parts(_cur TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT (SELECT string_agg(trim_scale((x->>k)::numeric)::text, ' ' ORDER BY n)
            FROM unnest(ARRAY['received', 'refunded', 'disputed', 'fees', 'sent', 'came_back', 'allocated', 'allocated_draft', 'unsettled', 'undisbursed'])
                 WITH ORDINALITY AS q(k, n))
    FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_overview()')->'money_by_currency') x WHERE x->>'currency' = _cur $$;
CREATE FUNCTION pg_temp.is(_label TEXT, _got TEXT, _want TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION 'FAIL — %: أُريد % وجاء %', _label, _want, _got; END IF; END $$;
-- ما تعرضه اللوحة هو الحساب نفسه بكلّ أجزائه، وأجزاؤه تُجمع إلى حاصله، والملخّص يقرأ المحصَّل والمصروف منه.
CREATE FUNCTION pg_temp.agree(_label TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _o JSONB := pg_temp.as_user('plain', 'admin_overview()'); _m JSONB := pg_temp.as_user('plain', 'admin_support_summary(12)')->'money'; _x RECORD; _r JSONB;
BEGIN
  IF jsonb_array_length(_o->'money_by_currency') <> (SELECT count(*) FROM public.sponsorship_balance()) THEN
    RAISE EXCEPTION 'FAIL — %: عملات اللوحة غير عملات الحساب', _label; END IF;
  FOR _x IN SELECT * FROM public.sponsorship_balance() LOOP
    IF _x.received - _x.refunded - _x.disputed - _x.fees - _x.sent + _x.came_back - _x.allocated <> _x.undisbursed THEN
      RAISE EXCEPTION 'FAIL — %: أجزاء % لا تُجمع إلى حاصلها: %', _label, _x.currency, _x; END IF;
    SELECT x INTO _r FROM jsonb_array_elements(_o->'money_by_currency') x WHERE x->>'currency' = _x.currency;
    IF NOT _r @> (to_jsonb(_x) || jsonb_build_object('collected', _x.received - _x.refunded - _x.disputed, 'disbursed', _x.sent - _x.came_back)) THEN
      RAISE EXCEPTION 'FAIL — %: اللوحة تعرض غير الحساب في %: % / %', _label, _x.currency, _r, _x; END IF;
    PERFORM pg_temp.is(_label || ': محصَّل الملخّص ' || _x.currency,
      (SELECT sum((y->>'amount')::numeric)::numeric(14,2)::text FROM jsonb_array_elements(_m) y WHERE y->>'measure' = 'collected' AND y->>'currency' = _x.currency),
      NULLIF((_x.received - _x.refunded - _x.disputed)::numeric(14,2), 0)::text);
    PERFORM pg_temp.is(_label || ': مصروف الملخّص ' || _x.currency,
      (SELECT sum((y->>'amount')::numeric)::numeric(14,2)::text FROM jsonb_array_elements(_m) y WHERE y->>'measure' = 'disbursed' AND y->>'currency' = _x.currency),
      NULLIF((_x.sent - _x.came_back)::numeric(14,2), 0)::text);
  END LOOP;
  -- الأرقام القديمة تخلط العملات: لا يُسمّى شيءٌ منها رصيداً.
  IF _o->'money' ? 'balance' OR EXISTS (SELECT 1 FROM jsonb_array_elements(_o->'money_by_currency') x WHERE x ? 'balance') THEN
    RAISE EXCEPTION 'FAIL — %: بقي رقمٌ اسمه رصيد', _label; END IF;
END $$;

SAVEPOINT world;

-- SB-01: ضيفٌ ربط شهره، وردٌّ جزئيّ، ورسوم، ونزاع، ودفعةٌ بلا كشف، وتخصيصٌ معتمد ومسوّدة وملغى.
DO $$
DECLARE _m DATE := pg_temp.last_month(); _p UUID; _g UUID; _f UUID; _s UUID; _b UUID; _d UUID; _j JSONB;
BEGIN
  _p := pg_temp.tf_paid(pg_temp.child(1), 100, 'USD', _m + 3); PERFORM pg_temp.settle(_p, 3);
  PERFORM pg_temp.is('دفعةٌ برسمها', pg_temp.parts('USD'), '100 0 0 3 0 0 0 0 0 97'); PERFORM pg_temp.agree('دفعةٌ برسمها');
  PERFORM pg_temp.payment_now(_p, 'paid', 20);
  PERFORM pg_temp.is('ردٌّ جزئيّ', pg_temp.parts('USD'), '100 20 0 3 0 0 0 0 0 77'); PERFORM pg_temp.agree('ردٌّ جزئيّ');
  _g := pg_temp.tf_claimed_guest(pg_temp.child(2), 50, 'USD', _m + 4, pg_temp.who('sponsor2'));
  PERFORM pg_temp.is('أوّل شهر الضيف بلا كشف', pg_temp.parts('USD'), '150 20 0 3 0 0 0 0 50 127');
  PERFORM pg_temp.settle(_g, 1.50);
  PERFORM pg_temp.is('أوّل شهر الضيف برسمه', pg_temp.parts('USD'), '150 20 0 4.5 0 0 0 0 0 125.5'); PERFORM pg_temp.agree('أوّل شهر الضيف');
  PERFORM pg_temp.payment_now(pg_temp.tf_paid(pg_temp.child(3), 30, 'USD', _m + 5), 'disputed');
  PERFORM pg_temp.is('نزاع', pg_temp.parts('USD'), '180 20 30 4.5 0 0 0 0 0 125.5'); PERFORM pg_temp.agree('نزاع');
  -- سجلّ الدعم: المعتمد يُطرح، والمسوّدة تحجز مثله ويُذكر قدرها، والملغى لا يُعدّ.
  _p := pg_temp.tf_paid(pg_temp.child(5), 40, 'USD', _m + 5); PERFORM pg_temp.settle(_p, 0);
  _s := (SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _p);
  _f := pg_temp.fund('sponsorship', _s, 12); PERFORM pg_temp.want('اعتماد التخصيص', 'plain', format('admin_fund_allocation_approve(%L, %L)', _f, 'رأيت كشف المكتب'), 'ok');
  PERFORM pg_temp.is('تخصيصٌ معتمد', pg_temp.parts('USD'), '220 20 30 4.5 0 0 12 0 0 153.5');
  _f := pg_temp.fund('sponsorship', _s, 5);
  PERFORM pg_temp.is('ومسوّدة', pg_temp.parts('USD'), '220 20 30 4.5 0 0 17 5 0 148.5'); PERFORM pg_temp.agree('تخصيص');
  PERFORM pg_temp.want('إلغاء المسوّدة', 'plain', format('admin_fund_allocation_void(%L, %L)', _f, 'سُجّلت خطأً'), 'ok');
  PERFORM pg_temp.is('وملغاة', pg_temp.parts('USD'), '220 20 30 4.5 0 0 12 0 0 153.5');
  -- دعمٌ لمكانٍ ليس لطفل: ليس من هذا المال، لا هو ولا تخصيصه.
  INSERT INTO public.guest_supports (kind, support_kind, target_type, country_code, amount, currency, recurring, status, provider, provider_payment_id,
    paid_amount, paid_currency, paid_at, receipt_no)
  VALUES ('general', 'qualification', 'country', 'LK', 70, 'USD', false, 'paid', 'fake', 'sb-place', 70, 'USD', _m + 6, 'G-SB-PLACE') RETURNING id INTO _g;
  PERFORM pg_temp.fund('guest_support', _g, 9);
  PERFORM pg_temp.is('دعمُ مكان', pg_temp.parts('USD'), '220 20 30 4.5 0 0 12 0 0 153.5'); PERFORM pg_temp.agree('دعمُ مكان');
  -- شهرُ ضيفٍ خُصّص منه على تعهّده قبل أن يصير كفالة: ما خُصّص من التعهّد هو من هذا الشهر نفسه، في الحساب وفي مكانه.
  _g := pg_temp.tf_claimed_guest(pg_temp.child(6), 50, 'USD', _m + 7, pg_temp.who('sponsor2')); PERFORM pg_temp.settle(_g, 0);
  INSERT INTO public.support_pledges (supporter_id, kind, target_type, orphan_id, country_code, amount, currency, status)
  VALUES (pg_temp.who('sponsor2'), 'qualification', 'orphan', pg_temp.child(6), 'LK', 50, 'USD', 'active') RETURNING id INTO _s;
  _f := pg_temp.fund('pledge', _s, 15); PERFORM pg_temp.want('اعتماد ما على التعهّد', 'plain', format('admin_fund_allocation_approve(%L, %L)', _f, 'رأيت كشف المكتب'), 'ok');
  PERFORM pg_temp.is('تعهّدٌ وحده ليس من مال الكفالات', pg_temp.parts('USD'), '270 20 30 4.5 0 0 12 0 0 203.5');
  UPDATE public.guest_supports SET pledge_id = _s WHERE id = _g;
  PERFORM pg_temp.is('وهو منه حين يكون تعهّدَ شهرِ ضيف', pg_temp.parts('USD'), '270 20 30 4.5 0 0 27 0 0 188.5'); PERFORM pg_temp.agree('تعهّدُ الضيف');
  PERFORM pg_temp.is('ومكانه يقوله', (SELECT x.in_fund::text FROM public.payment_places(NULL, NULL, ARRAY[(SELECT sponsorship_id FROM public.guest_supports WHERE id = _g)]) x WHERE x.source_id = _g), '15.00');
  RAISE NOTICE 'PASS SB-01 — كلّ جزءٍ في مكانه، وأجزاؤه تُجمع إلى حاصله';
END $$;

ROLLBACK TO SAVEPOINT world;

-- SB-02: ما أُرسل وما عاد: بعملته كاملاً، وناقصاً، وبعملة الجهة. وعملتان لا تلتقيان.
DO $$
DECLARE _m DATE := pg_temp.last_month(); _t DATE := public.transfer_today(); _b UUID; _d UUID; _j JSONB;
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  PERFORM pg_temp.open_a();
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(1), 100, 'USD', _m + 3, NULL, 'fake'));
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(2), 60, 'USD', _m + 3, NULL, 'fake'));
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(3), 30, 'EUR', _m + 3, NULL, 'fake'));
  _b := pg_temp.send('SB-1');
  PERFORM pg_temp.is('أُرسل كلّه', pg_temp.parts('USD'), '160 0 0 0 160 0 0 0 0 0');
  PERFORM pg_temp.is('والعملة الأخرى وحدها', pg_temp.parts('EUR'), '30 0 0 0 0 0 0 0 0 30');
  _d := pg_temp.row_for(_b, 1);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 100, %L)', _d, _t, 'BACK-1', 'ردّه البنك'));
  PERFORM pg_temp.is('إعادةٌ لم يؤكّدها ثانٍ لا تُعدّ', pg_temp.parts('USD'), '160 0 0 0 160 0 0 0 0 0');
  PERFORM pg_temp.want('إعادة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('عاد كاملاً', pg_temp.parts('USD'), '160 0 0 0 160 100 0 0 0 100'); PERFORM pg_temp.agree('عاد كاملاً');
  -- وصل الباقي بعملة الجهة، ثم أُعيد بها نصفُه: يُحسب بنسبته ممّا أُرسل. ثم عاد باقيه.
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 18000, %L)', _b, _t, 'LKR'), 'ok');
  _d := pg_temp.row_for(_b, 2);
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 9000, %L)', _d, _t, 'BACK-2', 'أعادت الجهة نصفه'));
  PERFORM pg_temp.want('إعادة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('عاد نصفه بعملة الجهة', pg_temp.parts('USD'), '160 0 0 0 160 130 0 0 0 130'); PERFORM pg_temp.agree('عاد نصفه');
  _j := pg_temp.as_user('approver', format('transfer_remainder_propose(%L, %L, %L, %L)', _b, _t, 'BACK-3', 'أعادت الجهة باقيه'));
  PERFORM pg_temp.want('إعادة الباقي', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.is('عاد كلّه بعملة الجهة', pg_temp.parts('USD'), '160 0 0 0 160 160 0 0 0 160'); PERFORM pg_temp.agree('عاد كلّه');
  PERFORM pg_temp.is('والعملة الأخرى كما هي', pg_temp.parts('EUR'), '30 0 0 0 0 0 0 0 0 30');
  -- رُدّت الدفعة بعد إرسالها: تحمّلتها الندوة من مالها، فيُقرأ سالباً ولا يُصفَّر.
  _b := pg_temp.send('SB-2', 'EUR');
  PERFORM pg_temp.payment_now((SELECT payment_id FROM public.disbursements WHERE id = pg_temp.row_for(_b, 3)), 'refunded', 30);
  PERFORM pg_temp.is('رُدّ بعد إرساله', pg_temp.parts('EUR'), '30 30 0 0 30 0 0 0 0 -30'); PERFORM pg_temp.agree('رُدّ بعد إرساله');
  RAISE NOTICE 'PASS SB-02 — ما خرج وما عاد بعملته، ولا تُجمع عملتان';
END $$;

ROLLBACK TO SAVEPOINT world;

-- SB-03: شهرٌ كامل بعشرة أطفال أُغلق وسُوّي: ردودٌ ونزاع وحجزٌ وحوالةٌ ردّها البنك وضيفٌ ربط شهره وطفلٌ انتقل وعملتان.
CREATE OR REPLACE FUNCTION pg_temp.child(_n INTEGER) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('ac000000-0000-4000-8000-' || lpad(_n::text, 12, '0'))::uuid $$;
INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
SELECT pg_temp.child(n), 'TW-' || n, 'طفل ' || n, pg_temp.org_a(), 'سريلانكا', 'LK', 200, 'USD', 'approved', now() FROM generate_series(10, 11) n;
UPDATE public.orphans SET currency = 'LKR', monthly_need = 60000 WHERE id = pg_temp.child(7);
-- كفالةُ بطاقةٍ بدأت بخصمٍ سجّله المزوّد، وتجديدها، وما يصل بعدهما من ردٍّ ونزاع: بدوالّ المنصّة نفسها.
CREATE FUNCTION pg_temp.live(_n INTEGER, _on DATE, _amount NUMERIC, _fee NUMERIC DEFAULT NULL, _cur TEXT DEFAULT 'USD', _sponsor TEXT DEFAULT 'sponsor') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID; _at TIMESTAMPTZ := _on::timestamptz + interval '9 hours'; _j JSONB;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, provider, created_at)
  VALUES (pg_temp.who(_sponsor), pg_temp.child(_n), _amount, _cur, 'pending_payment', 'fake', _at) RETURNING id INTO _s;
  PERFORM set_config('session_replication_role', 'origin', true);
  _j := public.record_provider_charge(_s, 'fake', 'ev-1-' || _s, 'pay-1-' || _s, NULL, 'sub-' || _s, _amount, _cur, _at, _at);
  IF _j->>'outcome' <> 'recorded' THEN RAISE EXCEPTION 'لم يُسجَّل الخصم: %', _j; END IF;
  IF _fee IS NOT NULL THEN PERFORM pg_temp.settle((_j->>'payment_id')::uuid, _fee); END IF;
  RETURN _s;
END $$;
CREATE FUNCTION pg_temp.renew(_s UUID, _on DATE, _fee NUMERIC) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _x public.sponsorships; _at TIMESTAMPTZ := _on::timestamptz + interval '9 hours';
BEGIN
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  _j := public.record_provider_charge(_s, 'fake', 'ev-2-' || _s, 'pay-2-' || _s, NULL, 'sub-' || _s, _x.amount, _x.currency, _at, _at);
  IF _j->>'outcome' <> 'recorded' THEN RAISE EXCEPTION 'لم يُسجَّل التجديد: %', _j; END IF;
  PERFORM pg_temp.settle((_j->>'payment_id')::uuid, _fee);
END $$;
CREATE FUNCTION pg_temp.after(_s UUID, _k TEXT, _status TEXT, _amount NUMERIC DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  SELECT public.mark_provider_payment(_s, 'fake', 'pay-' || _k || '-' || _s, NULL, _status, _amount, 'e-' || _status || _k || _s, 'r-' || _status || _k || _s, 'USD') $$;
CREATE FUNCTION pg_temp.prepare() RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', pg_temp.last_month())) $$;
CREATE FUNCTION pg_temp.deliver(_row UUID, _amount NUMERIC, _cur TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.want('تسليم', 'owner', pg_temp.hand(_row, _amount, pg_temp.upload(_row), _cur), 'ok');
  PERFORM pg_temp.seen(_row); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _row), 'ok');
END $$;
DO $$
DECLARE _m DATE := pg_temp.last_month(); _t DATE := public.transfer_today(); _j JSONB; _i UUID; _b UUID; _b2 UUID; _bl UUID; _d UUID; _r UUID; _x RECORD;
        s1 UUID; s3 UUID; s4 UUID; s5 UUID; s6 UUID; s10 UUID; _org_c CONSTANT UUID := 'aa000000-0000-4000-8000-00000000000c';
BEGIN
  PERFORM pg_temp.as_user('decider', format('admin_set_fx_rate(%L, %L, 300, %L, %L)', 'USD', 'LKR', LEAST(_t, current_date), 'نشرة البنك المركزي'));
  -- ١: شهرٌ سابق صُرف من سجلّ الدعم قبل أن يكون للجهة إعداد، ثم تجديد.
  s1 := pg_temp.live(1, _m - 25, 50);
  PERFORM pg_temp.want('اعتماد التخصيص', 'plain', format('admin_fund_allocation_approve(%L, %L)', pg_temp.fund('sponsorship', s1, 50), 'رأيت كشف المكتب'), 'ok');
  PERFORM pg_temp.open_a('deducted', _m);
  INSERT INTO public.care_organizations (id, owner_id, name, status, country_code) VALUES (_org_c, pg_temp.who('stranger'), 'دارٌ ثانية', 'approved', 'LK');
  PERFORM pg_temp.renew(s1, _m + 5, 1.75);
  -- ٢: كافلان.
  PERFORM pg_temp.live(2, _m + 1, 30, 0.33); PERFORM pg_temp.live(2, _m + 2, 20.01, 0.01, 'USD', 'sponsor2');
  -- ٣: تجديدٌ رُدّ كلّه قبل التحويل، وشهره الأوّل من قبل الإعداد.
  s3 := pg_temp.live(3, _m - 26, 100); PERFORM pg_temp.renew(s3, _m + 7, 3); PERFORM pg_temp.after(s3, '2', 'refunded');
  -- ٤: نوزع فيه بعد التحويل. ٥ و٦: ملفٌّ محجوز فقرّرت الإدارة الردّ، بالمزوّد وبالبنك.
  s4 := pg_temp.live(4, _m + 3, 60, 2); s5 := pg_temp.live(5, _m + 3, 70, 2);
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, provider, created_at)
  VALUES (pg_temp.who('sponsor2'), pg_temp.child(6), 80, 'USD', 'pending_payment', 'manual', _m::timestamptz) RETURNING id INTO s6;
  PERFORM set_config('session_replication_role', 'origin', true);
  PERFORM pg_temp.as_user('plain', format('confirm_manual_transfer(%L, 80, %L, %L, %L)', s6, 'USD', _m + 2, 'BANK-IN-6'));
  PERFORM pg_temp.as_user('finance', format('confirm_manual_transfer(%L, 80, %L, %L, %L)', s6, 'USD', _m + 2, 'BANK-IN-6'));
  -- ٧ بالروبية. ٨ انتقل إلى جهةٍ أخرى بعد دفعته، بفكّ قفله من ثلاثة.
  PERFORM pg_temp.live(7, _m + 8, 15000.50, 450.25, 'LKR'); PERFORM pg_temp.live(8, _m + 8, 40, 1);
  _r := (pg_temp.as_user('plain', format('admin_request_unlock(%L, %L, %L, %L)', pg_temp.child(8), 'unlock', '{}', 'انتقل الطفل إلى دارٍ أخرى بقرار')) #>> '{}')::uuid;
  PERFORM pg_temp.as_user('proposer', format('admin_approve_unlock(%L)', _r)); PERFORM pg_temp.as_user('decider', format('admin_approve_unlock(%L)', _r));
  PERFORM pg_temp.as_user('plain', format('admin_apply_unlock(%L)', _r));
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  UPDATE public.orphans SET org_id = _org_c WHERE id = pg_temp.child(8);
  -- ١٠: انتهت كفالته بعد دفعها. ١١: ضيفٌ ربط شهره.
  s10 := pg_temp.live(10, _m + 9, 25, 0.5);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('sponsor'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now() WHERE id = s10; PERFORM set_config('request.jwt.claims', '', true);
  PERFORM pg_temp.settle(pg_temp.tf_claimed_guest(pg_temp.child(11), 45, 'USD', _m + 6, pg_temp.who('sponsor2')), 1.5);
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by, frozen_at)
  SELECT pg_temp.child(n), 'سببٌ لا يُعرض', 'documents', pg_temp.who('officer'), now() - interval '32 days' FROM generate_series(5, 6) n;
  PERFORM public.transfer_charge_stop_tick(); PERFORM public.charge_held_month_tick();
  FOR _x IN SELECT * FROM public.charge_pauses_due() LOOP PERFORM public.mark_charge_pause_result(_x.stop_id, 'pause', 'ok', NULL); END LOOP;
  PERFORM public.transfer_charge_stop_tick(); PERFORM public.charge_held_month_tick();
  FOR _x IN SELECT id FROM public.money_issues WHERE kind = 'charge_held_month' LOOP
    PERFORM pg_temp.want('قرار المحجوز', 'plain', pg_temp.tf_decide(_x.id, 'refund', 'طال الانتظار فنردّ'), 'ok'); END LOOP;
  PERFORM pg_temp.after(s5, '1', 'refunded', 70);
  SELECT id INTO STRICT _i FROM public.money_issues WHERE sponsorship_id = s6 AND kind = 'refund_due';
  PERFORM pg_temp.want('ردٌّ بالبنك', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t - 1, 'OUT-6', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)), 'ok');
  PERFORM pg_temp.want('وثانٍ', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
  -- تحويل الدولار: رُدّ بعضُ دفعة ١ بعد اعتماده، ونوزع في ٤ بعد إرساله، وردّ البنك نصيب ١٠.
  _j := pg_temp.prepare(); _b := (_j->>'batch')::uuid;
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.after(s1, '2', 'refunded', 10);
  PERFORM pg_temp.want('تسجيل', 'approver', format('transfer_batch_record(%L, %L, %L, %L)', _b, 'WIRE-USD', _j->>'total', _t), 'ok');
  PERFORM pg_temp.after(s4, '1', 'disputed');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 24.50, %L)', pg_temp.row_for(_b, 10), _t, 'BACK-10', 'ردّه البنك'));
  PERFORM pg_temp.want('إعادة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, %L, %L)', _b, _t, (SELECT (public.transfer_effective_total(_b) * 300)::numeric(14,2)), 'LKR'), 'ok');
  FOR _x IN SELECT d.id, d.orphan_id, public.transfer_row_due(d.id) AS due FROM public.disbursements d WHERE d.batch_id = _b AND d.status = 'transferred' ORDER BY d.amount LOOP
    IF _x.orphan_id = pg_temp.child(11) THEN
      PERFORM pg_temp.want('لم تُبلَغ', 'owner', format('org_mark_handover(%L, NULL, NULL, NULL, NULL, %L)', _x.id, 'family_unreachable'), 'ok');
      PERFORM pg_temp.want('انتظار', 'confirmer', format('transfer_family_wait(%L, %L)', _x.id, 'سافرت الأسرة وتعود آخر الشهر'), 'ok');
    ELSE PERFORM pg_temp.deliver(_x.id, _x.due, 'LKR'); END IF;
  END LOOP;
  -- تحويل الروبية، ثم ما ردّه البنك يُرسل ثانيةً.
  _bl := pg_temp.send('WIRE-LKR', 'LKR');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 14550.25, %L)', _bl, _t, 'LKR'), 'ok');
  PERFORM pg_temp.deliver(pg_temp.row_for(_bl, 7), 14550.25, 'LKR');
  _j := pg_temp.prepare(); _b2 := (_j->>'batch')::uuid;
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b2, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('اعتماد', 'approver2', format('transfer_batch_authorise(%L, %L)', _b2, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('تسجيل', 'approver2', format('transfer_batch_record(%L, %L, %L, %L)', _b2, 'WIRE-USD-2', _j->>'total', _t), 'ok');
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, %L, %L)', _b2, _t, _j->>'total', 'USD'), 'ok');
  FOR _x IN SELECT d.id, d.amount FROM public.disbursements d WHERE d.batch_id = _b2 LOOP PERFORM pg_temp.deliver(_x.id, _x.amount, 'USD'); END LOOP;
  PERFORM pg_temp.is('التحويلات الثلاثة أُغلقت', (SELECT count(*)::text FROM public.transfer_batches WHERE closed_at IS NOT NULL), '3');

  -- دُفع 670.01، ورُدّ 260 (١: 10، ٣: 100، ٥: 70، ٦: 80)، ونوزع في 60، ورسومه 12.09، وخرج 248.42 وعاد 24.50، وصُرف 50 من السجلّ.
  PERFORM pg_temp.is('دولار الشهر', pg_temp.parts('USD'), '670.01 260 60 12.09 248.42 24.5 50 0 150 64');
  PERFORM pg_temp.is('روبية الشهر', pg_temp.parts('LKR'), '15000.5 0 0 450.25 14550.25 0 0 0 0 0');
  PERFORM pg_temp.agree('الشهر المغلق');
  RAISE NOTICE 'PASS SB-03 — شهرٌ مغلق بعشرة أطفال: 64.00 دولاراً لم تُصرف، ولا روبية';
END $$;

ROLLBACK TO SAVEPOINT world;

-- SB-04: الحساب والأماكن (payment_places) يقولان الشيء نفسه حيث يلتقي سجلّ الدعم والردّ والوصول الناقص. وحيث يختلف
-- المعنى يُسمّى الفرق: الأماكن ما يستحقّه الطفل، والحساب ما بقي من المال فعلاً بعد ما تتحمّله الندوة.
CREATE FUNCTION pg_temp.places(_cur TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', trim_scale(sum(q.in_fund)), trim_scale(sum(q.promised)), trim_scale(sum(q.refunded)), trim_scale(sum(q.handed)), trim_scale(sum(q.lost)), trim_scale(sum(q.free)))
    FROM public.payment_places() q WHERE q.currency = _cur $$;
DO $$
DECLARE _m DATE := pg_temp.last_month(); _t DATE := public.transfer_today(); _p UUID; _s UUID; _i UUID; _b UUID; _d UUID; _j JSONB;
BEGIN
  -- بدأ صرفها من السجلّ ولا إعداد للجهة بعد، ثم حُجز ملفّ الطفل شهراً: لا يُسأل عن مالٍ لا يعرف أحدٌ أسُوّي باليد أم لا. ثم
  -- فُتح إعدادها من شهره، فصار باقيه معروفاً: وُعد كافلُه بالباقي وحده، ثم خرجت حوالته ورآها الثاني.
  _p := pg_temp.tf_paid(pg_temp.child(1), 100, 'USD', _m + 1); PERFORM pg_temp.settle(_p, 0);
  _s := (SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _p);
  PERFORM pg_temp.want('اعتماد 40', 'plain', format('admin_fund_allocation_approve(%L, %L)', pg_temp.fund('sponsorship', _s, 40), 'رأيت كشف المكتب'), 'ok');
  PERFORM pg_temp.is('خُصّص بعضها', pg_temp.parts('USD') || ' | ' || pg_temp.places('USD'), '100 0 0 0 0 0 40 0 0 60 | 40 0 0 0 0 60');
  INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by, frozen_at) VALUES (pg_temp.child(1), 'سببٌ لا يُعرض', 'documents', pg_temp.who('officer'), now() - interval '32 days');
  PERFORM public.transfer_charge_stop_tick(); PERFORM public.charge_held_month_tick();
  PERFORM pg_temp.is('بلا إعدادٍ لا سؤال', (SELECT count(*)::text FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month'), '0');
  PERFORM pg_temp.open_a('wamy_bears', _m);
  PERFORM public.charge_held_month_tick();
  SELECT id INTO STRICT _i FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'charge_held_month';
  PERFORM pg_temp.want('يُردّ', 'decider', pg_temp.tf_decide(_i, 'refund', 'طال الانتظار فنردّ'), 'ok');
  PERFORM pg_temp.is('الموعود بردّه ما زال عندنا', pg_temp.parts('USD') || ' | ' || pg_temp.places('USD'), '100 0 0 0 0 0 40 0 0 60 | 40 60 0 0 0 0');
  SELECT id INTO STRICT _i FROM public.money_issues WHERE sponsorship_id = _s AND kind = 'refund_due';
  PERFORM pg_temp.want('ردٌّ بالبنك', 'plain', format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, _t, 'OUT-SB4', 'رُدّ من حساب الندوة', pg_temp.tf_due(_i)), 'ok');
  PERFORM pg_temp.want('وثانٍ', 'finance', format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'رأيته في الكشف', pg_temp.tf_out(_i)), 'ok');
  PERFORM pg_temp.is('رُدّ الباقي وحده', pg_temp.parts('USD') || ' | ' || pg_temp.places('USD'), '100 60 0 0 0 0 40 0 0 0 | 40 0 60 0 0 0');
  PERFORM pg_temp.agree('ردٌّ بعد تخصيص');
  -- وصل 95 من 100 بعملته وقُبل: ما ضاع في الطريق خرج ولم يعد. ثم عاد نصيبُ طفلٍ بقدر ما وصل منه.
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(2), 50, 'EUR', _m + 3, NULL, 'fake')); PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(3), 50, 'EUR', _m + 3, NULL, 'fake'));
  _b := pg_temp.send('SB-4', 'EUR');
  PERFORM pg_temp.want('وصل ناقصاً', 'owner', format('org_batch_received(%L, %L, 95, %L)', _b, _t, 'EUR'), 'ok');
  PERFORM pg_temp.want('القبول', 'approver2', format('transfer_received_accept(%L, %L)', _b, 'أخذ البنك المراسل رسمه وإشعاره عندي'), 'ok');
  PERFORM pg_temp.is('وصل ناقصاً وقُبل', pg_temp.parts('EUR') || ' | ' || pg_temp.places('EUR'), '100 0 0 0 100 0 0 0 0 0 | 0 0 0 0 5 0');
  _d := pg_temp.row_for(_b, 2); PERFORM pg_temp.want('تسليم النصيب', 'owner', pg_temp.hand(_d, 47.50, pg_temp.upload(_d), 'EUR'), 'ok');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('تأكيد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  _j := pg_temp.as_user('approver', format('transfer_return_propose(%L, %L, %L, 47.50, %L)', pg_temp.row_for(_b, 3), _t, 'BACK-SB4', 'أعادته الجهة'));
  PERFORM pg_temp.want('إعادة', 'confirmer', format('transfer_return_decide(%L, true, %L)', _j->>'id', 'رأيته في الحساب'), 'ok');
  -- للطفل خمسون تُرسل له من جديد، وعندنا 47.50: الباقي تتحمّله الندوة، ويقرؤه الحساب ولا يُخفيه.
  PERFORM pg_temp.is('وعاد نصيبٌ ناقص', pg_temp.parts('EUR') || ' | ' || pg_temp.places('EUR'), '100 0 0 0 100 47.5 0 0 0 47.5 | 0 0 0 47.5 2.5 50');
  PERFORM pg_temp.agree('وصولٌ ناقص');
  RAISE NOTICE 'PASS SB-04 — الحساب والأماكن يتّفقان حيث يلتقي السجلّ والردّ والوصول الناقص';
END $$;

ROLLBACK TO SAVEPOINT world;

-- SB-05: المسدَّد في قائمة الكفلاء، وما في ملخّص الكافل، وسجلّاته، والمحصَّل في النظرة العامّة: رقمٌ واحد. كفالةٌ رُدّ ثلثها،
-- وأوّل شهرٍ دفعه ضيفاً، وشهرٌ بعملةٍ أخرى، وشهرٌ نُوزع فيه، وشهرٌ قديم خارج مدّة الملخّص.
DO $$
DECLARE _m DATE := date_trunc('month', public.transfer_today())::date; _me UUID := pg_temp.who('sponsor'); _p UUID; _r JSONB; _d JSONB; _led JSONB;
BEGIN
  _p := pg_temp.tf_paid(pg_temp.child(1), 100, 'USD', _m, _me); PERFORM pg_temp.payment_now(_p, 'paid', 30);
  PERFORM pg_temp.tf_claimed_guest(pg_temp.child(2), 45, 'USD', _m, _me);
  PERFORM pg_temp.tf_paid(pg_temp.child(3), 20, 'EUR', _m, _me, 'fake');
  PERFORM pg_temp.payment_now(pg_temp.tf_paid(pg_temp.child(4), 60, 'USD', _m, _me), 'disputed');
  PERFORM pg_temp.tf_paid(pg_temp.child(5), 7, 'USD', (_m - interval '3 months')::date, _me);
  SELECT x INTO _r FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_list(''sponsors'', NULL, 200, 0)')->'rows') x WHERE (x->>'id')::uuid = _me;
  PERFORM pg_temp.is('المسدَّد بعد ما رُدّ ومعه شهر الضيف', _r->>'paid_by_currency', jsonb_build_array(
    jsonb_build_object('amount', 20.00, 'currency', 'EUR'), jsonb_build_object('amount', 122.00, 'currency', 'USD'))::text);
  SELECT x INTO _r FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_overview()')->'sponsor_rows') x WHERE (x->>'id')::uuid = _me;
  PERFORM pg_temp.is('والنظرة العامّة مثلها', (SELECT x->>'amount' FROM jsonb_array_elements(_r->'paid_by_currency') x WHERE x->>'currency' = 'USD'), '122.00');
  PERFORM pg_temp.is('وهو المحصَّل كلّه', (SELECT x->>'collected' FROM jsonb_array_elements(pg_temp.as_user('plain', 'admin_overview()')->'money_by_currency') x WHERE x->>'currency' = 'USD'), '122.00');
  -- وسجلّاته واحداً واحداً تُجمع إليه.
  SELECT jsonb_agg(pg_temp.as_user('sponsor', format('sponsorship_ledger(%L)', s.id))) INTO _led FROM public.sponsorships s WHERE s.sponsor_id = _me;
  PERFORM pg_temp.is('وسجلّاته', (SELECT sum((x->'totals'->>'paid')::numeric)::text FROM jsonb_array_elements(_led) x WHERE x->'sponsorship'->>'currency' = 'USD'), '122.00');
  -- والملخّص يقول ما دُفع في مدّته: بلا الشهر القديم.
  _d := pg_temp.as_user('sponsor', 'my_monthly_digest()');
  PERFORM pg_temp.is('الملخّص بكلّ عملةٍ وحدها', _d->>'gave', jsonb_build_array(
    jsonb_build_object('amount', 20.00, 'currency', 'EUR'), jsonb_build_object('amount', 115.00, 'currency', 'USD'))::text);
  IF _d ? 'paid' THEN RAISE EXCEPTION 'FAIL — بقي في الملخّص رقمٌ يخلط العملات'; END IF;
  -- وتحليلات التواصل: القيمة الدائمة صافي ما رُدّ من الدفعة المسجَّلة أيضاً.
  _d := pg_temp.as_user('plain', 'cc_analytics(NULL, 90)');
  PERFORM pg_temp.is('القيمة الدائمة صافية', (SELECT x->>'total' FROM jsonb_array_elements(_d->'ltv') x WHERE x->>'currency' = 'USD'), '122.00');
  RAISE NOTICE 'PASS SB-05 — ما دفعه الكافل رقمٌ واحد في القائمة والملخّص والسجلّ والمحصَّل';
END $$;
ROLLBACK;
