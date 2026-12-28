-- لكلّ طفلٍ كافلٌ واحد لكلّ جزءٍ من حاجته (20261230400000): الحالات التي وقعت، واحدةً واحدة.
-- والتتابعات العشوائية للقاعدة نفسها في child-places-verification.sql.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
\ir fixtures/funders-fixture.sql
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
CREATE TEMP TABLE fo_p AS SELECT t.tag, pg_temp.tf_user('of-' || t.tag || '@example.test', t.tag LIKE 'admin%', t.tag LIKE 'admin%') AS id
  FROM unnest(ARRAY['ali', 'badr', 'omar', 'admin1', 'admin2']) t(tag);
GRANT SELECT ON fo_p TO PUBLIC;
CREATE FUNCTION pg_temp.who(_tag TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM fo_p WHERE tag = _tag $$;
-- طفلٌ جديد لكلّ حالة، فلا تؤثّر حالةٌ في أخرى.
CREATE FUNCTION pg_temp.child(_code TEXT, _need NUMERIC DEFAULT 100, _region TEXT DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _id UUID := gen_random_uuid();
BEGIN
  INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code, region, org_id)
  VALUES (_id, 'OF-' || _code, 'اسمٌ سرّيّ ' || _code, _need, 'USD', 'approved', now(), 'SN', 'SN', _region,
          (SELECT org_id FROM public.transfer_settings WHERE status = 'active' AND country_code = 'SN' LIMIT 1));
  RETURN _id;
END $$;
SELECT pg_temp.tf_open('SN');
CREATE FUNCTION pg_temp.need(_ok BOOLEAN, _what TEXT, _more TEXT DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — % %', _what, COALESCE(_more, '؟'); END IF; END $$;
CREATE FUNCTION pg_temp.state_of(_who TEXT, _s UUID) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE((SELECT x FROM jsonb_array_elements(pg_temp.fo_as(pg_temp.who(_who), 'my_requests()')) x WHERE x->>'id' = _s::text), '{}') $$;
CREATE FUNCTION pg_temp.told(_s UUID, _entity TEXT) RETURNS int LANGUAGE sql STABLE AS $$
  SELECT count(*)::int FROM public.notifications WHERE entity_id = _s AND entity = _entity $$;

-- ١) عضوان وصفحتا بطاقةٍ على طفلٍ واحد: الثاني يُردّ قبل الصفحة. وإن فتح صفحةً لا تحجز ثم دفعا، فالمتأخّر يعود ماله ويُقال له.
DO $$
DECLARE _c UUID := pg_temp.child('1'); _a UUID; _b UUID; _r JSONB;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card') = 'ok', 'الأوّل لم يُفتح له');
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'card') = 'child_taken', 'فُتحت صفحتا دفعٍ لحاجةٍ واحدة');
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'bank') = 'child_taken', 'أُعطي بيانات بنكٍ وغيرُه يدفع');
  PERFORM pg_temp.need(pg_temp.state_of('badr', _b)->>'state' = 'taken' AND pg_temp.state_of('ali', _a)->>'state' = 'may_pay', 'حالُ الطلبين');
  -- صفحةٌ لا تحجز (بقيت من قبل): يدفعها الثاني بعد الأوّل.
  PERFORM pg_temp.need(pg_temp.fo_card(_a, 'p1a')->>'outcome' = 'recorded', 'دفعُ من حجز');
  _r := pg_temp.fo_card(_b, 'p1b');
  PERFORM pg_temp.need(_r->>'reason' = 'charge_after_end' AND _r->>'cancel_subscription' IS NOT NULL, 'خُصم من كافلين لحاجةٍ واحدة', _r::text);
  PERFORM pg_temp.need((SELECT funded_monthly FROM public.orphans WHERE id = _c) = 100, 'مُوّل الطفل فوق حاجته');
  PERFORM pg_temp.need((SELECT status = 'cancelled' AND end_reason = 'child_taken' FROM public.sponsorships WHERE id = _b), 'طلبُ من سُبق لم ينتهِ');
  PERFORM pg_temp.need(pg_temp.told(_b, 'sponsorship_transfer_taken') = 1 AND pg_temp.told(_b, 'sponsorship') + pg_temp.told(_b, 'sponsorship_charge_mistake') = 0,
    'لم يُقل له إن ماله يعود لأن غيره سبقه، أو قيل «بالخطأ» وهو من دفع، أو بُشّر');
  PERFORM pg_temp.need(pg_temp.state_of('badr', _b) @> '{"state": "returning", "currency": "USD"}' AND (pg_temp.state_of('badr', _b)->>'amount')::numeric = 100,
    'صفحتُه لا تقول إن ماله يُردّ', pg_temp.state_of('badr', _b)::text);
  -- ومن سُبق يبدأ بطفلٍ آخر، ومن كفل لا يُعرض عليه طلبٌ لم يبدأ.
  PERFORM pg_temp.need(pg_temp.state_of('ali', _a) = '{}', 'كفالةٌ جارية بين الطلبات');
  RAISE NOTICE 'PASS — عضوان على طفلٍ واحد: لا تُفتح صفحتان، ومن دُفع بعد غيره يعود ماله ويُقال له ويقرؤه';
END $$;

-- ٢) طلبٌ له صفحةُ بطاقةٍ قديمة ثم حوّل صاحبُه بنكياً: يُسجَّل ما وصل. والصفحة المفتوحة وحدها لا تنتظر تحويلاً.
DO $$
DECLARE _c UUID := pg_temp.child('2'); _a UUID; _r JSONB; _t TEXT;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid;
  PERFORM pg_temp.fo_open(_a, 'card');
  _t := format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-2');
  PERFORM pg_temp.need(pg_temp.fo_as(pg_temp.who('admin1'), _t)->>'state' = '55000', 'سُجّل تحويلٌ وصفحةُ البطاقة مفتوحة وحدها');
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'bank') = 'ok', 'اختار التحويل بعد البطاقة فرُفض');
  _r := pg_temp.state_of('ali', _a);
  PERFORM pg_temp.need(_r->>'state' = 'may_pay' AND (_r->>'announced')::boolean AND (_r->>'held_until')::timestamptz = now() + interval '14 days',
    'صفحة بيانات البنك لا تقول إلى متى يُحجز', _r::text);
  PERFORM pg_temp.need((pg_temp.fo_as(pg_temp.who('admin1'), format('admin_decision_context(%L, %L)', 'transfer', _a))->>'awaiting')::boolean, 'صفحة المدير: لا ينتظر تحويلاً', pg_temp.fo_as(pg_temp.who('admin1'), format('admin_decision_context(%L, %L)', 'transfer', _a))::text);
  _r := pg_temp.fo_as(pg_temp.who('admin1'), _t);
  PERFORM pg_temp.need(_r->>'state' = 'recorded', 'تحويلٌ وصل ولا يستطيع أحدٌ أن يسجّله', _r::text);
  PERFORM pg_temp.need(pg_temp.state_of('ali', _a)->>'state' = 'recorded', 'لا يُقال له إن تحويله وصل');
  _r := pg_temp.fo_as(pg_temp.who('admin2'), _t);
  PERFORM pg_temp.need(_r->>'state' = 'confirmed' AND NOT _r ? 'returned', 'لم يُؤكَّد', _r::text);
  PERFORM pg_temp.need((SELECT status FROM public.sponsorships WHERE id = _a) = 'active', 'أُكّد ولم تبدأ');
  -- ولا تُفتح صفحةٌ لكفالةٍ بدأت، ولا لطلبٍ أُغلق قبلها بلحظة، شهرياً كان أو لمرّة. وصاحبها يعرف السبب.
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card') = 'sponsorship_not_due', 'فُتحت صفحةٌ ثانية لكفالةٍ بدأت');
  FOREACH _t IN ARRAY ARRAY['monthly', 'one_time'] LOOP
    _a := pg_temp.fo_ask(pg_temp.who('ali'), pg_temp.child('2.' || _t), 100, 0, _t)::uuid; PERFORM pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_cancel_sponsorship(%L)', _a));
    PERFORM pg_temp.need(pg_temp.fo_open(_a, 'bank') = 'sponsorship_ended' AND pg_temp.fo_open(_a, 'card') = 'sponsorship_ended', 'فُتحت صفحةٌ على طلبٍ أُغلق', _t);
  END LOOP;
  RAISE NOTICE 'PASS — التحويل يُسجَّل وإن سبقته صفحةُ بطاقة، ولا يُسجَّل وصفحتُه مفتوحة وحدها';
END $$;

-- ٣) تحويلٌ أُعلن ولم يصل: يحجز ١٤ يوماً معلنة ثم يخلو الطفل، والتكرار لا يمدّه. وما وصل بعد أن سُبق يُقيَّد ويُردّ.
DO $$
DECLARE _k INTEGER; _c UUID := pg_temp.child('3'); _a UUID; _b UUID; _r JSONB; _t TEXT; _i UUID;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid;
  PERFORM pg_temp.fo_open(_a, 'bank', 'manual');
  PERFORM pg_temp.need(pg_temp.fo_guest(_c, 'dev-3') = 'child_taken', 'ضيفٌ أُرسل ليدفع وغيرُه أعلن تحويلاً');
  PERFORM pg_temp.fo_pass('10 days');
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'bank', 'again') = 'ok', 'أعاد الإعلان فرُفض');
  PERFORM pg_temp.need((SELECT max(held_until) FROM public.sponsorship_payments WHERE sponsorship_id = _a) = now() + interval '4 days', 'التكرار مدّ الحجز');
  PERFORM pg_temp.fo_pass('5 days');
  PERFORM pg_temp.need(public.guest_child_free(_c), 'من أعلن تحويلاً ولم يرسله أغلق الطفل بلا نهاية');
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'card') = 'ok', 'انتهى الحجز ولم يُفتح لغيره');
  PERFORM pg_temp.need(pg_temp.fo_card(_b, 'p3b')->>'outcome' = 'recorded', 'لم يُقيَّد');
  _t := format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-3');
  PERFORM pg_temp.need(pg_temp.fo_as(pg_temp.who('admin1'), _t)->>'state' = 'recorded', 'مالٌ وصل متأخّراً لا طريق له');
  _r := pg_temp.fo_as(pg_temp.who('admin2'), _t);
  PERFORM pg_temp.need((_r->>'returned')::boolean, 'قُبل كافلان لحاجةٍ واحدة', _r::text);
  PERFORM pg_temp.need((SELECT funded_monthly FROM public.orphans WHERE id = _c) = 100, 'فوق الحاجة');
  SELECT id INTO _i FROM public.money_issues WHERE sponsorship_id = _a AND kind = 'refund_due' AND status = 'open' AND amount = 100;
  PERFORM pg_temp.need(_i IS NOT NULL AND pg_temp.told(_a, 'sponsorship_transfer_taken') = 1 AND pg_temp.told(_a, 'sponsorship') = 0, 'لا بندَ ردٍّ أو لا خبر');
  PERFORM pg_temp.need(pg_temp.state_of('ali', _a)->>'state' = 'returning', 'حالُه لا تقول إن ماله يُردّ', pg_temp.state_of('ali', _a)::text);
  -- وطريقه إلى صاحبه هو الردّ البنكيّ بمديرين.
  _r := pg_temp.fo_as(pg_temp.who('admin1'), format('admin_bank_refund_record(%L, %L, %L, %L, %L)', _i, public.transfer_today(), 'OF-3-B', 'رُدّ من حساب الندوة', 100));
  PERFORM pg_temp.need(COALESCE(_r->>'ok', '') = 'true', 'لا طريق إلى ردّه', _r::text);
  _r := pg_temp.fo_as(pg_temp.who('admin2'), format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'راجعت الكشف', pg_temp.tf_out(_i)));
  PERFORM pg_temp.need(COALESCE(_r->>'ok', '') = 'true' AND pg_temp.state_of('ali', _a)->>'state' = 'returned', 'رُدّ ولم يُقل', _r::text || pg_temp.state_of('ali', _a)::text);
  -- والمديران يقرآن قبل الضغط ما سيقع بعده، بيوم القيد لا بيوم القراءة، ويُقال لهما إن غيره عند الطفل الآن.
  FOR _k IN 1..2 LOOP
    _c := pg_temp.child('3.' || _k); _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'bank', 'manual'); PERFORM pg_temp.fo_pass('15 days');
    _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_b, 'card');
    _r := pg_temp.fo_as(pg_temp.who('admin1'), format('admin_decision_context(%L, %L)', 'transfer', _a));
    PERFORM pg_temp.need(_r @> '{"goes_back": false, "other_now": true}', 'قبل أن يُعرف يومُ القيد', _r::text);
    _t := format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today() - CASE _k WHEN 1 THEN 10 ELSE 0 END, 'OF-3.' || _k);
    PERFORM pg_temp.fo_as(pg_temp.who('admin1'), _t);
    _r := pg_temp.fo_as(pg_temp.who('admin2'), format('admin_decision_context(%L, %L)', 'transfer', _a));
    PERFORM pg_temp.need(_r @> jsonb_build_object('goes_back', _k = 2, 'other_now', true), 'ما قيل للثاني قبل أن يؤكّد', _k || _r::text);
    _r := pg_temp.fo_as(pg_temp.who('admin2'), _t);
    PERFORM pg_temp.need(_r->>'state' = 'confirmed' AND COALESCE((_r->>'returned')::boolean, false) = (_k = 2), 'وقع غيرُ ما قيل', _k || _r::text);
  END LOOP;
  RAISE NOTICE 'PASS — التحويل المعلن يحجز مدّةً معلنة ولا تُمدّ بالتكرار، وما وصل متأخّراً يُقيَّد ويُردّ بمديرين';
END $$;

-- ٤) تسجيلٌ على غير طلبه يُسحب بسبب، ما لم يؤكَّد. وطلبٌ لم يُدفع تُنهيه الإدارة بسبب، لا وصفحتُه مفتوحة ولا ومالٌ مسجَّل.
DO $$
DECLARE _c UUID := pg_temp.child('4'); _a UUID; _r JSONB; _t TEXT; _d UUID := pg_temp.who('admin1');
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_as(_d, format('admin_transfer_recording_withdraw(%L, %L)', _a, 'سُجّل على غير صاحبه'))->>'code' = 'nothing_recorded', 'سُحب ما لم يُسجَّل');
  PERFORM pg_temp.fo_open(_a, 'bank');
  _t := format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-4');
  PERFORM pg_temp.fo_as(_d, _t);
  PERFORM pg_temp.fo_pass('20 days');
  PERFORM pg_temp.need(NOT public.guest_child_free(_c), 'تحويلٌ وصل وينتظر الثاني وخلا الطفل');
  PERFORM pg_temp.need(pg_temp.fo_as(_d, format('admin_request_end(%L, %L)', _a, 'لم يصل شيء'))->>'code' = 'money_recorded', 'أُنهي طلبٌ سُجّل ماله');
  PERFORM pg_temp.need(pg_temp.fo_as(_d, format('admin_transfer_recording_withdraw(%L, %L)', _a, ' '))->>'code' = 'reason_required', 'سُحب بلا سبب');
  PERFORM pg_temp.need(pg_temp.fo_as(pg_temp.who('ali'), format('admin_transfer_recording_withdraw(%L, %L)', _a, 'سُجّل على غير صاحبه'))->>'state' = '42501', 'سحبه غيرُ مدير');
  _r := pg_temp.fo_as(_d, format('admin_transfer_recording_withdraw(%L, %L)', _a, 'سُجّل على غير صاحبه'));
  PERFORM pg_temp.need((_r->>'ok')::boolean, 'سُجّل على غير طلبه ولا يستطيع أحدٌ سحبه', _r::text);
  PERFORM pg_temp.need(EXISTS (SELECT 1 FROM public.audit_log WHERE action = 'payment.manual_withdrawn' AND entity_id = _a AND actor_id = _d AND meta->>'bank_reference' = 'OF-4'), 'سحبٌ بلا أثر');
  PERFORM pg_temp.need(public.guest_child_free(_c) AND pg_temp.state_of('ali', _a)->>'state' = 'may_pay', 'سُحب وبقي أثرُه على الطفل أو صاحبه', pg_temp.state_of('ali', _a)::text);
  PERFORM pg_temp.fo_open(_a, 'card');
  PERFORM pg_temp.need(pg_temp.fo_as(_d, format('admin_request_end(%L, %L)', _a, 'لم يصل شيء'))->>'code' = 'page_open', 'أُنهي وصفحته مفتوحة');
  PERFORM pg_temp.fo_pass('25 hours');
  _r := pg_temp.fo_as(_d, format('admin_request_end(%L, %L)', _a, 'لم يصل شيء'));
  PERFORM pg_temp.need((_r->>'ok')::boolean AND pg_temp.told(_a, 'sponsorship_request_ended') = 1, 'لم يُنهَ', _r::text);
  PERFORM pg_temp.need(pg_temp.state_of('ali', _a)->>'state' = 'ended' AND pg_temp.fo_as(_d, format('admin_request_end(%L, %L)', _a, 'لم يصل شيء'))->>'code' = 'not_pending', 'أُنهي مرّتين');
  -- وإن وصل مالُه بعد ذلك يُسجَّل ويعود إليه.
  _t := format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-4B');
  PERFORM pg_temp.need(pg_temp.fo_as(_d, _t)->>'state' = 'recorded', 'مالٌ وصل لطلبٍ أُنهي ولا طريق له');
  PERFORM pg_temp.need(pg_temp.state_of('ali', _a)->>'state' = 'recorded', 'مالُه عندنا ويقرأ أنّ طلبه انتهى');
  PERFORM pg_temp.need((pg_temp.fo_as(pg_temp.who('admin2'), _t)->>'returned')::boolean, 'لم يُردّ');
  PERFORM pg_temp.need(public.guest_child_free(_c) AND pg_temp.told(_a, 'sponsorship_transfer_back') = 1, 'أخذ مكاناً، أو لم يُقل له');
  PERFORM pg_temp.need(pg_temp.fo_as(_d, format('admin_transfer_recording_withdraw(%L, %L)', _a, 'بعد التأكيد'))->>'code' = 'nothing_recorded', 'سُحب ما أُكّد');
  RAISE NOTICE 'PASS — ما سُجّل خطأً يُسحب قبل التأكيد، والطلب الذي لم يُدفع تُنهيه الإدارة، وما وصل بعده يُردّ';
END $$;

-- ٥) خبرُ خصمٍ وقع داخل حجزه يصل بعد أن فتح غيرُه: ماله أسبق. والآخر يُردّ إن دفع.
DO $$
DECLARE _c UUID := pg_temp.child('5'); _a UUID; _b UUID; _at TIMESTAMPTZ;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
  PERFORM pg_temp.fo_pass('26 hours'); _at := now() - interval '20 hours';
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid; PERFORM pg_temp.need(pg_temp.fo_open(_b, 'card') = 'ok', 'انتهى حجزٌ وبقي');
  PERFORM pg_temp.need(pg_temp.fo_card(_a, 'p5a', _at)->>'outcome' = 'recorded', 'دفع داخل حجزه ورُدّ لأن خبره تأخّر');
  PERFORM pg_temp.need(pg_temp.fo_card(_b, 'p5b')->>'reason' = 'charge_after_end', 'كافلان');
  RAISE NOTICE 'PASS — يُحكم في الخصم بوقته لا بوقت وصول خبره';
END $$;

-- ٦) نقصت الحاجة والصفحة مفتوحة ولا أحد على الطفل: ماله يُقبل، والزيادة تُكتب وتُقال. وقبل أن يفتحها يُقال «أكبر» لا «سبقك غيرك».
DO $$
DECLARE _c UUID := pg_temp.child('6'); _a UUID; _b UUID; _g UUID; _r JSONB;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
  UPDATE public.orphans SET monthly_need = 60 WHERE id = _c;
  PERFORM pg_temp.need(pg_temp.fo_card(_a, 'p6a')->>'outcome' = 'recorded', 'رُدّ ماله ولا أحد غيره على الطفل');
  PERFORM pg_temp.need((SELECT exceeds_gap AND excess_at_creation = 40 FROM public.sponsorships WHERE id = _a) AND pg_temp.told(_a, 'sponsorship_need_fell') = 1, 'زادت كفالته عن الحاجة بصمت');
  _c := pg_temp.child('6b'); _a := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid;
  UPDATE public.orphans SET monthly_need = 60 WHERE id = _c;
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card') = 'request_too_big', 'قيل له سبقك غيرك ولا أحد');
  _r := pg_temp.state_of('badr', _a);
  PERFORM pg_temp.need(_r->>'state' = 'too_big' AND (_r->>'room')::numeric = 60 AND _r->>'need_currency' = 'USD', 'لا يُقال كم بقي', _r::text);
  -- والضيف كالعضو، وبالكلمات نفسها: دفع لحاجةٍ رآها، ونقصت قبل أن يربط. ومن ربط والحاجة كما رآها لا يُقال له شيء.
  _c := pg_temp.child('6c'); _g := pg_temp.fo_guest(_c, 'd6', 100)::uuid; PERFORM pg_temp.fo_guest_paid(_g, 'of-ali@example.test');
  UPDATE public.orphans SET monthly_need = 60 WHERE id = _c;
  _r := pg_temp.fo_as(pg_temp.who('ali'), format('claim_guest_support(%L)', pg_temp.fo_token(_g))); _b := (_r->>'sponsorship_id')::uuid;
  PERFORM pg_temp.need((SELECT exceeds_gap AND excess_at_creation = 40 FROM public.sponsorships WHERE id = _b) AND pg_temp.told(_b, 'sponsorship_need_fell') = 1, 'زادت كفالة الضيف عن الحاجة بصمت', _r::text);
  PERFORM pg_temp.need((SELECT count(DISTINCT (title, body, link = '/sponsorships/' || entity_id)) = 1 AND bool_and(body LIKE '%40%') FROM public.notifications WHERE entity = 'sponsorship_need_fell' AND entity_id IN (_a, _b)), 'قيل للضيف غير ما قيل للعضو');
  _c := pg_temp.child('6d'); _g := pg_temp.fo_guest(_c, 'd7', 100)::uuid; PERFORM pg_temp.fo_guest_paid(_g, 'of-omar@example.test');
  _r := pg_temp.fo_as(pg_temp.who('omar'), format('claim_guest_support(%L)', pg_temp.fo_token(_g)));
  PERFORM pg_temp.need((_r->>'ok')::boolean AND pg_temp.told((_r->>'sponsorship_id')::uuid, 'sponsorship_need_fell') = 0, 'قيل نقصت ولم تنقص', _r::text);
  RAISE NOTICE 'PASS — نقصُ الحاجة لا يردّ مالاً ولا يُكتم، ولا يُقال إن أحداً سبقه، والضيف فيه كالعضو';
END $$;

-- ٧) الزيادة ما رآه واختاره، وما دون وحدةٍ من عملة الدفع تقريبٌ. وطلبٌ أكبر ممّا بقي يُقال له كم بقي.
DO $$
DECLARE _c UUID := pg_temp.child('7'); _a UUID; _b UUID; _x TEXT; _q RECORD;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 60)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
  _x := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100);
  PERFORM pg_temp.need(_x = 'request_too_big', 'سُجّل طلبٌ فوق ما بقي ولم يره صاحبه', _x);
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 40)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'card') = 'ok' AND NOT (SELECT exceeds_gap FROM public.sponsorships WHERE id = _b), 'الجزء الباقي لا يُكفل');
  PERFORM pg_temp.need(pg_temp.fo_ask(pg_temp.who('omar'), _c, 50, 50) = 'child_reserved', 'سُجّل على طفلٍ يدفع له غيره الآن');
  PERFORM pg_temp.fo_card(_a, 'p7a'); PERFORM pg_temp.fo_card(_b, 'p7b');
  -- ومن اختار أن يزيد على طفلٍ اكتمل يُقبل كما رآه.
  _a := pg_temp.fo_ask(pg_temp.who('omar'), _c, 30, 30)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card') = 'ok' AND pg_temp.fo_card(_a, 'p7c')->>'outcome' = 'recorded', 'اختار الزيادة ورُفضت');
  -- وعملةٌ أخرى: كسرُ التحويل ليس زيادة، والشهريّ الصحيح هو ما يدفعه لا مقابلُه.
  INSERT INTO public.fx_rates (base, quote, rate, as_of, source) VALUES ('EUR', 'USD', 1.0837, current_date, 'اختبار');
  _c := pg_temp.child('7b', 46); UPDATE public.orphans SET currency = 'EUR' WHERE id = _c;
  SELECT * INTO _q FROM public.fx_convert('USD', 'EUR', 50);
  _x := pg_temp.fo_ask(pg_temp.who('ali'), _c, _q.converted, 0, 'monthly', 'USD', 50);
  PERFORM pg_temp.need(_x ~ '^[0-9a-f-]{36}$', 'رُفضت كفالةٌ بعملةٍ أخرى لأن مقابلها كسر', _x);
  PERFORM pg_temp.need((SELECT amount = 46.13 AND NOT exceeds_gap AND excess_at_creation = 0 FROM public.sponsorships WHERE id = _x::uuid) AND pg_temp.fo_open(_x::uuid, 'card') = 'ok', 'عُدّ كسرُ التحويل زيادةً');
  PERFORM pg_temp.need(pg_temp.fo_ask(pg_temp.who('badr'), pg_temp.child('7c'), 50, 0, 'monthly', 'XOF', 50.5) LIKE '%must be whole%', 'قُبل مبلغٌ شهريّ بكسر');
  -- وما بقي وهو دون وحدةٍ من عملة الدفع لا يُدفع: الطفل مكفول، لا «ينتظر» بقيّةً لا يأخذها أحد. وما فوقها يُعرض كما هو.
  INSERT INTO public.fx_rates (base, quote, rate, as_of, source) VALUES ('USD', 'LKR', 300.5, current_date, 'اختبار') ON CONFLICT DO NOTHING;
  FOR _q IN SELECT * FROM (VALUES ('7d', 'EUR', 93, 100, true), ('7e', 'LKR', 30200, 100, true), ('7f', 'LKR', 31000, 100, false)) v(code, cur, need, pay, full_) LOOP
    _c := pg_temp.child(_q.code, _q.need); UPDATE public.orphans SET currency = _q.cur WHERE id = _c;
    _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, (SELECT converted FROM public.fx_convert('USD', _q.cur, _q.pay)), 0, 'monthly', 'USD', _q.pay)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
    PERFORM pg_temp.need((public.child_offer(_c)->>'state' = 'reserved') = _q.full_ AND ((public.child_offer(_c)->>'room')::numeric = 0) = _q.full_, 'بقيّةٌ لا تُدفع وغيرُه يدفع', public.child_offer(_c)::text);
    PERFORM pg_temp.fo_card(_a, 'p' || _q.code);
    PERFORM pg_temp.need((public.child_offer(_c)->>'state' = 'full') = _q.full_ AND ((SELECT status FROM public.orphans WHERE id = _c) = 'fully_sponsored') = _q.full_, 'بقيّةٌ لا تُدفع عُدّت حاجة', public.child_offer(_c)::text);
    PERFORM pg_temp.need((SELECT (r->>'gap')::numeric > 0 FROM jsonb_array_elements(public.list_orphan_cards(_search => 'OF-' || _q.code)->'rows') r) <> _q.full_
      AND (public.list_orphan_cards(_search => 'OF-' || _q.code, _funding => 'open')->>'total')::int = (NOT _q.full_)::int AND (public.list_orphan_cards(_search => 'OF-' || _q.code, _funding => 'full')->>'total')::int = _q.full_::int, 'الدليل يعرضه منتظراً', _q.code);
    PERFORM pg_temp.need(EXISTS (SELECT 1 FROM public.suggest_orphans_for_amount(1, NULL, 10) x WHERE x.id = _c) <= (NOT _q.full_), 'اقتُرحت بقيّةٌ لا تُدفع', _q.code);
  END LOOP;
  -- والقرار واحد: لا دالّة تقارن المموَّل بالحاجة وحدها.
  SELECT string_agg(proname, ', ') INTO _x FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind = 'f'
     AND prosrc ~ '(funded_monthly|_sum)[^,;\n]{0,24}(>=|<) *\w*\.?monthly_need|monthly_need *> *\w*\.?funded_monthly|monthly_need - \w*\.?funded_monthly[^;\n]{0,40}(>|<=) 0';
  PERFORM pg_temp.need(_x IS NULL, 'دالّةٌ تحكم وحدها هل اكتمل الطفل:', _x);
  RAISE NOTICE 'PASS — الزيادة ما اختاره صاحبها، والتقريب ليس زيادةً ولا بقيّة، ومن طلب أكثر ممّا بقي يُقال له';
END $$;

-- ٨) من يحجز ثلاثة أطفالٍ بلا دفعٍ لا يحجز رابعاً: يُفتح له ولا يُغلق على غيره، ولا يُقال له إنه محجوز.
DO $$
DECLARE _i INTEGER; _s UUID; _g TEXT; _c UUID;
BEGIN
  FOR _i IN 1..4 LOOP
    _c := pg_temp.child('8' || _i); _s := pg_temp.fo_ask(pg_temp.who('omar'), _c, 100)::uuid;
    PERFORM pg_temp.need(pg_temp.fo_open(_s, 'bank') = 'ok', 'لم يُفتح');
    PERFORM pg_temp.need(public.guest_child_free(_c) = (_i = 4), 'حسابٌ واحد أغلق أكثر من ثلاثة', _i::text);
  END LOOP;
  PERFORM pg_temp.need(NOT pg_temp.state_of('omar', _s) ? 'held_until' AND pg_temp.state_of('omar', _s) ? 'announced', 'قيل له إن الطفل محجوز وليس محجوزاً');
  FOR _i IN 5..8 LOOP
    _c := pg_temp.child('8' || _i); _g := pg_temp.fo_guest(_c, 'dev-8');
    PERFORM pg_temp.need((SELECT held_until IS NULL FROM public.guest_supports WHERE id = _g::uuid) = (_i = 8), 'جهازٌ واحد أغلق أكثر من ثلاثة', _i::text || _g);
  END LOOP;
  RAISE NOTICE 'PASS — ثلاثة حجوزٍ غير مدفوعة لحسابٍ أو جهازٍ واحد، وما بعدها يُفتح ولا يحجز';
END $$;

-- ٩) ضيفٌ فتح صفحتين على جهازه ودفع أيّهما: يُقبل وتُترك الأخرى. وضيفٌ آخر يُردّ قبل الدفع، ومن دفع مرّتين يُقال «مرّتين».
DO $$
DECLARE _c UUID; _g1 UUID; _g2 UUID; _r JSONB; _i INTEGER;
BEGIN
  FOR _i IN 1..2 LOOP
    _c := pg_temp.child('9' || _i);
    _g1 := pg_temp.fo_guest(_c, 'dev-9' || _i)::uuid; _g2 := pg_temp.fo_guest(_c, 'dev-9' || _i)::uuid;
    PERFORM pg_temp.need(pg_temp.fo_guest(_c, 'dev-other') = 'child_taken', 'صفحتان لشخصين على طفلٍ واحد');
    _r := pg_temp.fo_guest_paid(CASE _i WHEN 1 THEN _g1 ELSE _g2 END, 'of9' || _i || '@example.test');
    PERFORM pg_temp.need((_r->>'reserved')::boolean, 'رُدّ ضيفٌ بسبب صفحته هو', _r::text);
    PERFORM pg_temp.need((SELECT status FROM public.guest_supports WHERE id = CASE _i WHEN 1 THEN _g2 ELSE _g1 END) = 'cancelled', 'بقيت صفحته الأخرى');
    _r := pg_temp.fo_guest_paid(CASE _i WHEN 1 THEN _g2 ELSE _g1 END, 'of9' || _i || '@example.test');
    PERFORM pg_temp.need(_r->>'reason' = 'paid_twice', 'دفع مرّتين وقيل سبقك غيرك', _r::text);
    -- وإيصاله يقول ذلك، ولا يقول إن الطفل لم يعد متاحاً.
    _r := public.public_guest_receipt(CASE _i WHEN 1 THEN _g2 ELSE _g1 END, pg_temp.fo_token(CASE _i WHEN 1 THEN _g2 ELSE _g1 END));
    PERFORM pg_temp.need(COALESCE((_r->>'paid_twice')::boolean, false), 'إيصال الدفعة الثانية', _r::text);
    _r := public.public_guest_receipt(CASE _i WHEN 1 THEN _g1 ELSE _g2 END, pg_temp.fo_token(CASE _i WHEN 1 THEN _g1 ELSE _g2 END));
    PERFORM pg_temp.need((_r->>'reserved')::boolean AND NOT (_r->>'paid_twice')::boolean, 'إيصال الدفعة الأولى', _r::text);
    -- «ومكانه محفوظٌ لك» تُقال ما دام محفوظاً: رُدّت الأولى فلم يعد له شيء.
    PERFORM public.mark_guest_payment(CASE _i WHEN 1 THEN _g1 ELSE _g2 END, 'refunded', NULL);
    _r := public.public_guest_receipt(CASE _i WHEN 1 THEN _g2 ELSE _g1 END, pg_temp.fo_token(CASE _i WHEN 1 THEN _g2 ELSE _g1 END));
    PERFORM pg_temp.need(_r->>'status' = 'needs_review' AND NOT (_r->>'paid_twice')::boolean, 'رُدّت الأولى ويُقال إن الطفل محفوظٌ له', _r::text);
  END LOOP;
  -- وإن ربط الأولى قبل أن تصل الثانية فالطفل له كذلك. وحين تنتهي كفالته لا يعود له.
  FOR _i IN 3..4 LOOP
    _c := pg_temp.child('9' || _i); _g1 := pg_temp.fo_guest(_c, 'dev-9' || _i)::uuid; _g2 := pg_temp.fo_guest(_c, 'dev-9' || _i)::uuid;
    PERFORM pg_temp.fo_guest_paid(_g1, 'of-badr@example.test');
    _r := pg_temp.fo_as(pg_temp.who('badr'), format('claim_guest_support(%L)', pg_temp.fo_token(_g1)));
    PERFORM pg_temp.need(_r->>'code' = 'claimed_child', 'لم تُربط الأولى', _r::text);
    IF _i = 4 THEN
      UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'admin' WHERE id = (_r->>'sponsorship_id')::uuid;
      PERFORM pg_temp.fo_guest_paid(pg_temp.fo_guest(_c, 'dev-9x')::uuid, 'of9x@example.test');
    END IF;
    PERFORM pg_temp.fo_guest_paid(_g2, 'of-badr@example.test');
    _r := public.public_guest_receipt(_g2, pg_temp.fo_token(_g2));
    PERFORM pg_temp.need((_r->>'paid_twice')::boolean = (_i = 3), 'الثانية بعد ربط الأولى', _i || ' ' || _r::text);
    UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'admin' WHERE orphan_id = _c AND status = 'active';
    PERFORM pg_temp.need(NOT (public.public_guest_receipt(_g2, pg_temp.fo_token(_g2))->>'paid_twice')::boolean, 'انتهت كفالته ويُقال إن الطفل محفوظٌ له');
  END LOOP;
  RAISE NOTICE 'PASS — صفحتا الجهاز الواحد لشخصٍ واحد، وغيرُه يُردّ قبل الدفع، ومن دفع مرّتين يُسمّى باسمه';
END $$;

-- ١٠) من أعطى مرّةً يكفل شهرياً، وما أعطاه يبقى. ومن فتح طلباً ثم دفع ضيفاً ينتهي طلبه بربط شهره.
DO $$
DECLARE _c UUID := pg_temp.child('10'); _once UUID; _m UUID; _g UUID; _r JSONB; _ali UUID := pg_temp.who('ali');
BEGIN
  _once := pg_temp.fo_ask(_ali, _c, 25, 0, 'one_time')::uuid; PERFORM pg_temp.fo_open(_once, 'card');
  PERFORM pg_temp.need(pg_temp.fo_card(_once, 'p10o')->>'outcome' = 'recorded' AND public.guest_child_free(_c), 'عطاءُ المرّة أخذ مكاناً من الحاجة الشهرية');
  _r := pg_temp.fo_as(_ali, format('child_offer(%L)', _c));
  PERFORM pg_temp.need((_r->>'gave_once')::boolean AND _r->>'mine' IS NULL AND _r->>'state' = 'open', 'لا يُقال له قبل المبلغ إنه أعطى', _r::text);
  _m := pg_temp.fo_ask(_ali, _c, 100)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_m, 'card') = 'ok' AND pg_temp.fo_card(_m, 'p10m')->>'outcome' = 'recorded', 'أعطى مرّةً فلا يكفل');
  PERFORM pg_temp.need((SELECT status = 'active' FROM public.sponsorships WHERE id = _once) AND (SELECT count(*) = 2 FROM public.payment_places(NULL, NULL, ARRAY[_once, _m]) WHERE refunded = 0 AND promised = 0), 'عطاؤه الأوّل تغيّر');
  PERFORM pg_temp.need(pg_temp.fo_ask(_ali, _c, 10) !~ '^[0-9a-f-]{36}$', 'كفالتان شهريّتان لعضوٍ واحد');
  _c := pg_temp.child('10b'); _m := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid;
  _g := pg_temp.fo_guest(_c, 'dev-10')::uuid; PERFORM pg_temp.fo_guest_paid(_g, 'of-badr@example.test');
  _r := pg_temp.fo_as(pg_temp.who('badr'), format('claim_guest_support(%L)', pg_temp.fo_token(_g)));
  PERFORM pg_temp.need(_r->>'code' = 'claimed_child', 'اصطدم الربط بطلبه القديم', _r::text);
  PERFORM pg_temp.need((SELECT status = 'cancelled' AND end_reason = 'replaced' FROM public.sponsorships WHERE id = _m) AND (SELECT funded_monthly FROM public.orphans WHERE id = _c) = 100, 'بقي طلبه القديم');
  RAISE NOTICE 'PASS — من أعطى مرّةً يكفل شهرياً ولا يضيع ما أعطى، والربط يحلّ محلّ طلبٍ لم يُدفع';
END $$;

-- ١١) ما يُعرض هو ما يُقبل: الدليل والاقتراح والصفحة والخارطة تقرأ القرار نفسه.
DO $$
DECLARE _c UUID; _part UUID; _free UUID; _s UUID; _x JSONB; _bad TEXT; _i INTEGER;
BEGIN
  -- منطقةٌ من تسعة: خمسةٌ خالون، وواحدٌ مكفول، وواحدٌ يحجزه ضيفٌ دفع، وواحدٌ صفحته مفتوحة، وواحدٌ بقي نصفه.
  FOR _i IN 1..9 LOOP
    _c := pg_temp.child('11' || _i, 100, 'منطقةٌ واحدة');
    CASE _i WHEN 1 THEN _s := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_s, 'card'); PERFORM pg_temp.fo_card(_s, 'p11a');
            WHEN 2 THEN PERFORM pg_temp.fo_guest_paid(pg_temp.fo_guest(_c, 'dev-11a')::uuid, 'of11@example.test');
            WHEN 3 THEN _s := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_s, 'card');
            WHEN 4 THEN _s := pg_temp.fo_ask(pg_temp.who('ali'), _c, 50)::uuid; PERFORM pg_temp.fo_open(_s, 'card'); _part := _c;
            WHEN 5 THEN _free := _c; ELSE NULL; END CASE;
  END LOOP;
  _x := public.child_offer(_c);
  PERFORM pg_temp.need(_x @> '{"state": "open", "guest": true, "room": 100}' AND public.child_offer(_part) @> '{"state": "part", "guest": false, "room": 50}', 'صفحة الطفل قبل المبلغ', _x::text);
  -- لكلّ طفلٍ منشور: القائمة والاقتراح والصفحة تقول ما يقوله الحساب من الجداول.
  -- وما دون وحدةٍ من عملة من يدفع عليه (أو من عملته هو) لا يبقى.
  WITH truth AS (SELECT q.id, CASE WHEN q.room < q.monthly_need AND q.room < q.unit THEN 0 ELSE q.room END AS room FROM (
    SELECT o.id, o.monthly_need, GREATEST(1, (SELECT max(s.amount / s.charge_amount) FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.status <> 'cancelled')) AS unit, GREATEST(o.monthly_need
             - COALESCE((SELECT sum(s.amount) FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.type <> 'one_time' AND s.status IN ('active', 'paused')), 0)
             - COALESCE((SELECT sum(s.amount) FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.type <> 'one_time' AND s.status = 'pending_payment'
                          AND EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = s.id AND p.status = 'pending' AND p.held_until > now())), 0), 0)
           * (NOT EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.orphan_id = o.id AND g.kind = 'child_monthly'
                           AND (g.status = 'paid' AND g.reserved_until > now() OR g.status = 'pending_payment' AND g.held_until > now())))::int AS room
      FROM public.orphans o WHERE o.country_code = 'SN' AND o.status IN ('approved', 'fully_sponsored')) q),
  cards AS (SELECT (r->>'id')::uuid AS id, (r->>'gap')::numeric AS gap, COALESCE((r->>'reserved')::boolean, false) AS reserved
              FROM generate_series(0, 300, 60) p(at), jsonb_array_elements(public.list_orphan_cards(_country => 'SN', _limit => 60, _offset => p.at)->'rows') r),
  open_list AS (SELECT (r->>'id')::uuid AS id FROM generate_series(0, 300, 60) p(at), jsonb_array_elements(public.list_orphan_cards(_country => 'SN', _funding => 'open', _limit => 60, _offset => p.at)->'rows') r)
  SELECT string_agg(o.code || ' ' || t.room || '/' || COALESCE(c.gap::text, '-') || '/' || (public.child_offer(o.id)->>'room'), ', ') INTO _bad
    FROM truth t JOIN public.orphans o USING (id) LEFT JOIN cards c USING (id) LEFT JOIN open_list l USING (id)
   WHERE c.gap IS DISTINCT FROM t.room OR (public.child_offer(o.id)->>'room')::numeric <> t.room OR (l.id IS NOT NULL) <> (t.room > 0)
      OR c.reserved <> (t.room = 0 AND o.status <> 'fully_sponsored')
      -- والصفحة تسمّيه كما تسمّيه بطاقته: محجوزٌ أو اكتمل، دفع من حجزه أو لم يدفع بعد.
      OR public.child_offer(o.id)->>'state' <> CASE WHEN t.room = o.monthly_need THEN 'open' WHEN t.room > 0 THEN 'part' WHEN c.reserved THEN 'reserved' ELSE 'full' END
      OR public.guest_child_free(o.id) <> (t.room = o.monthly_need AND o.status = 'approved');
  PERFORM pg_temp.need(_bad IS NULL, 'ما يُعرض غيرُ ما يُقبل', _bad);
  -- والاقتراح: لا يُقترح من لا يسع أحداً، وما يُقال «بقي» هو ما بقي.
  SELECT string_agg(x.code, ', ') INTO _bad FROM (SELECT id, code, gap FROM public.suggest_orphans_for_amount(50, NULL, 48)
    UNION ALL SELECT id, code, gap FROM public.suggest_orphans_for_sponsor(50, NULL, 48)) x JOIN public.orphans o USING (id) WHERE x.gap <= 0 OR x.gap <> public.child_room(x.id);
  PERFORM pg_temp.need(_bad IS NULL AND EXISTS (SELECT 1 FROM public.suggest_orphans_for_amount(50, NULL, 48) WHERE id = _part), 'الاقتراح يعرض ما لا يُقبل', _bad);
  -- والخارطة: عددُ من ينتظر في الدولة والمنطقة هو عدد القائمة التي يفتحها رابطُها.
  FOR _x IN SELECT c FROM jsonb_array_elements(public.geo_stats()->'countries') c WHERE c->>'country' = 'SN' LOOP
    PERFORM pg_temp.need((_x->>'waiting')::int = (public.list_orphan_cards(_country => 'SN', _funding => 'open')->>'total')::int, 'رقم الدولة غير قائمتها', _x->>'waiting');
    SELECT string_agg(r->>'region' || ' ' || COALESCE(r->>'waiting', '-'), ', ') INTO _bad FROM jsonb_array_elements(_x->'regions') r
     WHERE NOT (r->>'small')::boolean AND (r->>'waiting')::int IS DISTINCT FROM (public.list_orphan_cards(_country => 'SN', _region => r->>'region', _funding => 'open')->>'total')::int;
    PERFORM pg_temp.need(_bad IS NULL AND (SELECT count(*) FROM jsonb_array_elements(_x->'regions') r WHERE r->>'region' = 'منطقةٌ واحدة' AND (r->>'waiting')::int = 6) = 1, 'رقم المنطقة غير قائمتها', COALESCE(_bad, _x->>'regions'));
  END LOOP;
  RAISE NOTICE 'PASS — الدليل والاقتراح وصفحة الطفل والخارطة تعرض ما يقبله الباب، لا أكثر';
END $$;

-- ١٢) ما رآه صاحب الطلب لا يكتبه متصفّحه بعد ذلك، ومن يزيد كفالته لا يأخذ ما يكفله غيره.
DO $$
DECLARE _k INTEGER; _c UUID := pg_temp.child('12'); _a UUID; _b UUID; _r JSONB; _ok BOOLEAN := false; _t TEXT;
BEGIN
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 60)::uuid; _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 40)::uuid;
  PERFORM pg_temp.fo_open(_b, 'bank');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who('ali'), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.sponsorships SET excess_at_creation = 1000 WHERE id = _a; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  RESET ROLE;
  PERFORM pg_temp.need(_ok, 'كتب المتصفّح ما رآه صاحبه');
  _r := pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_change_amount(%L, 100)', _a));
  PERFORM pg_temp.need(_r->>'code' = 'request_too_big' AND _r->>'left' = '60.00 USD', 'زاد كفالته على ما يدفعه غيره', _r::text);
  -- وصفحةُ البطاقة بالمبلغ القديم لا تُعاد إليه بعد أن أنقصه.
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card', 'old') = 'ok', 'لم تُفتح صفحته');
  _r := pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_change_amount(%L, 50)', _a));
  PERFORM pg_temp.need((_r->>'changed')::boolean AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments WHERE sponsorship_id = _a AND status = 'pending'), 'صفحتُه بالمبلغ القديم', _r::text);
  PERFORM pg_temp.need(pg_temp.fo_open(_a, 'card', 'old') = 'ok', 'لا تُفتح له صفحةٌ بمبلغه الجديد');
  PERFORM pg_temp.need((SELECT amount FROM public.sponsorship_payments WHERE sponsorship_id = _a AND status = 'pending') = 50, 'الصفحة الجديدة بالمبلغ القديم');

  -- ومن دفع من صفحته القديمة: ما رآه ودفعه ويُخصم كلّ شهر هو مبلغ كفالته، لا رقمٌ دونه يكمّله غيره. فإن أخذ غيره الباقي عاد ماله كلّه.
  FOR _k IN 1..3 LOOP
    _c := pg_temp.child('12.' || _k, CASE _k WHEN 3 THEN 60 ELSE 100 END);
    _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100, CASE _k WHEN 3 THEN 40 ELSE 0 END)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
    PERFORM pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_change_amount(%L, 60)', _a));
    IF _k = 2 THEN _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 40)::uuid; PERFORM pg_temp.fo_card(_b, 'p12b'); END IF;
    _r := pg_temp.fo_card(_a, 'p12.' || _k, now(), 100);
    PERFORM pg_temp.need(_r->>'outcome' = CASE _k WHEN 2 THEN 'refused' ELSE 'recorded' END, 'دفع من صفحته القديمة', _k || _r::text);
    IF _k = 2 THEN PERFORM pg_temp.need(pg_temp.told(_a, 'sponsorship_transfer_taken') = 1 AND (SELECT funded_monthly FROM public.orphans WHERE id = _c) = 40, 'سبقه غيره إلى ما ترك'); CONTINUE; END IF;
    PERFORM pg_temp.fo_card(_a, 'p12.' || _k || 'n', now() + interval '1 month', 100);
    PERFORM pg_temp.need((SELECT amount = 100 AND excess_at_creation = CASE _k WHEN 3 THEN 40 ELSE 0 END FROM public.sponsorships WHERE id = _a) AND (SELECT funded_monthly FROM public.orphans WHERE id = _c) = 100
      AND NOT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _a) AND pg_temp.told(_a, 'sponsorship_need_fell') = 0, 'كفالتُه تقرأ أقلّ ممّا يُخصم منه', _k || (SELECT row_to_json(s)::text FROM public.sponsorships s WHERE id = _a));
  END LOOP;

  -- وكلُّ نوعٍ من الطلبات، انتهت صفحتُه قبل أن يغيّر مبلغه أو لم تنتهِ، وعُرف ما رآه عليها أو فُتحت قبل القاعدة: ما دفعه يُقيَّد وهو مبلغه.
  FOREACH _t IN ARRAY ARRAY['monthly', 'partial', 'one_time'] LOOP FOR _k IN 0..3 LOOP
    _a := pg_temp.fo_ask(pg_temp.who('ali'), pg_temp.child('12' || _t || _k), 100, 0, _t)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
    IF _k % 2 = 1 THEN PERFORM pg_temp.fo_old(_a); END IF;
    IF _k >= 2 THEN PERFORM pg_temp.fo_pass('26 hours'); END IF;
    PERFORM pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_change_amount(%L, 60)', _a));
    BEGIN _r := pg_temp.fo_card(_a, 'p12' || _t || _k, now(), 100); EXCEPTION WHEN OTHERS THEN _r := jsonb_build_object('error', SQLERRM); END;
    PERFORM pg_temp.need(_r->>'outcome' = 'recorded' AND (SELECT status = 'active' AND amount = 100 AND excess_at_creation = 0 AND NOT exceeds_gap FROM public.sponsorships WHERE id = _a)
      AND NOT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _a), 'مالٌ وصل ولم يُقيَّد كما هو', _t || ' ' || _k || ' ' || _r::text);
  END LOOP; END LOOP;

  -- ومن اختار زيادةً على طفلٍ مكفول لا يدفع لطفلٍ صار كلُّه لضيف: زيادتُه ليست مكاناً.
  _c := pg_temp.child('13');
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_card(_a, 'full-13');
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100, 100)::uuid;
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'bank') = 'ok', 'الزيادة التي اختارها لا تُقبل');
  -- وما أنقصه من مبلغه نقص من زيادته: لا يبقى له رقمٌ لم يعد يدفعه.
  _r := pg_temp.fo_as(pg_temp.who('badr'), format('sponsor_change_amount(%L, 70)', _b));
  PERFORM pg_temp.need((SELECT excess_at_creation FROM public.sponsorships WHERE id = _b) = 70, 'الزيادة بعد إنقاص المبلغ', _r::text);
  UPDATE public.sponsorship_payments SET status = 'failed' WHERE sponsorship_id = _b;
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now() WHERE id = _a;
  PERFORM pg_temp.need(pg_temp.fo_guest(_c, 'd13') ~ '^[0-9a-f]{8}-', 'الطفل خالٍ ولا يدخله ضيف');
  PERFORM pg_temp.need(pg_temp.fo_open(_b, 'card') = 'child_taken', 'فُتحت له صفحةٌ على طفلٍ كلُّه لضيف');
  RAISE NOTICE 'PASS — ما رآه صاحب الطلب ثابت، والزيادة لا تأخذ مكان غيره';
END $$;

-- ١٣) ما سُجّل من مالٍ يجده المدير الثاني أوّلاً، وإن أغلق صاحبه طلبه أو سبقته مئة صفحةٍ مهجورة.
DO $$
DECLARE _c UUID := pg_temp.child('14'); _told UUID; _got UUID; _d UUID := pg_temp.who('admin1'); _x JSONB; _in BOOLEAN; _card UUID; _n INTEGER;
BEGIN
  FOR _i IN 1..101 LOOP
    _got := pg_temp.fo_ask(pg_temp.who('ali'), pg_temp.child('14.' || _i), 100)::uuid;
    UPDATE public.sponsorships SET created_at = now() - interval '90 days' WHERE id = _got;
  END LOOP;
  _told := pg_temp.fo_ask(pg_temp.who('badr'), _c, 10)::uuid; PERFORM pg_temp.fo_open(_told, 'bank');
  -- ومن يدفع الآن بالبطاقة لا ينتظر تحويلاً: لا يُعدّ ولا يُعرض، حتى تُغلق صفحته.
  _card := pg_temp.fo_ask(pg_temp.who('omar'), pg_temp.child('16'), 100)::uuid; _n := (pg_temp.fo_as(pg_temp.who('admin2'), 'admin_awaiting_transfers()')->>'total')::int;
  PERFORM pg_temp.fo_open(_card, 'card');
  PERFORM pg_temp.need((pg_temp.fo_as(pg_temp.who('admin2'), 'admin_awaiting_transfers()')->>'total')::int = _n - 1, 'عُدّ من يدفع بالبطاقة بين من ينتظر تحويله');
  PERFORM public.close_pending_payments(_card, 'checkout_expired');
  PERFORM pg_temp.need((pg_temp.fo_as(pg_temp.who('admin2'), 'admin_awaiting_transfers()')->>'total')::int = _n, 'أُغلقت صفحته ولم يعد إلى القائمة');
  _got := pg_temp.fo_ask(pg_temp.who('ali'), pg_temp.child('15'), 100)::uuid; PERFORM pg_temp.fo_open(_got, 'bank');
  PERFORM pg_temp.fo_as(_d, format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _got, 'USD', public.transfer_today(), 'OF-13'));
  PERFORM pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_cancel_sponsorship(%L)', _got));
  PERFORM pg_temp.need((SELECT status = 'cancelled' FROM public.sponsorships WHERE id = _got), 'لم يُلغَ');
  _x := pg_temp.fo_as(pg_temp.who('admin2'), 'admin_awaiting_transfers()');
  PERFORM pg_temp.need(_x->'rows'->0 @> jsonb_build_object('id', _got, 'mark', 'recorded') AND EXISTS (SELECT 1 FROM jsonb_array_elements(_x->'rows') WITH ORDINALITY r(v, n) WHERE v->>'id' = _told::text AND v->>'mark' = 'announced'
    AND n < (SELECT min(o.n) FROM jsonb_array_elements(_x->'rows') WITH ORDINALITY o(v, n) WHERE o.v->>'mark' = 'asked')), 'المسجَّل ثم المُعلَن ثم الباقي', _x::text);
  PERFORM pg_temp.need((_x->>'total')::int >= jsonb_array_length(_x->'rows') AND jsonb_array_length(_x->'rows') <= 100, 'العدد');
  PERFORM pg_temp.need(pg_temp.fo_as(pg_temp.who('ali'), 'admin_awaiting_transfers()')->>'state' = '42501', 'قرأها غيرُ مدير');
  _in := pg_temp.fo_as(pg_temp.who('admin2'), 'admin_decision_inbox()')::text LIKE '%' || _got || '%';
  PERFORM pg_temp.need(_in, 'مالٌ وصل ولا يظهر في صندوق القرارات');
  RAISE NOTICE 'PASS — ما سُجّل من مالٍ أوّلُ القائمة وفي الصندوق وإن أُغلق طلبه';
END $$;
-- ١٤) صفحةٌ واحدة لا تقول شيئين: السجلّ يحمل حال الطلب نفسَها، وشهرٌ وصل فيه مالٌ لم يُقيَّد يحمل قدره وأين صار.
CREATE FUNCTION pg_temp.ledger_of(_who TEXT, _s UUID) RETURNS jsonb LANGUAGE sql AS $$ SELECT pg_temp.fo_as(pg_temp.who(_who), format('sponsorship_ledger(%L)', _s)) $$;
CREATE FUNCTION pg_temp.one_voice(_who TEXT, _s UUID, _state TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _r JSONB := pg_temp.state_of(_who, _s); _l JSONB := pg_temp.ledger_of(_who, _s);
BEGIN PERFORM pg_temp.need(_r->>'state' = _state AND _l->'request' = _r, 'السجلّ وحالُ الطلب مختلفان في ' || _state, _r::text || ' / ' || COALESCE(_l->>'request', '-')); END $$;
DO $$
DECLARE _c UUID := pg_temp.child('v1'); _a UUID; _b UUID; _l JSONB; _m JSONB; _i UUID;
BEGIN
  -- صفحةٌ انتهت مدّتها فأُغلق صفّها، وسبقه غيرُه، ثم دُفعت: صفُّه «متعثّر» ومالُه عندنا.
  _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.one_voice('ali', _a, 'may_pay');
  PERFORM pg_temp.fo_open(_a, 'card'); PERFORM pg_temp.fo_pass('25 hours');
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_b, 'card'); PERFORM pg_temp.fo_card(_b, 'p15b');
  PERFORM pg_temp.one_voice('ali', _a, 'taken');
  PERFORM pg_temp.fo_card(_a, 'p15a');
  PERFORM pg_temp.need((SELECT count(*) = 1 AND bool_and(status = 'failed') FROM public.sponsorship_payments WHERE sponsorship_id = _a), 'الحالة المفحوصة لم تقع');
  PERFORM pg_temp.one_voice('ali', _a, 'returning');
  -- وخصمان على الطلب نفسه: يُقال ما وصل كلُّه، لا آخره.
  PERFORM pg_temp.fo_card(_a, 'p15a2');
  PERFORM pg_temp.need((pg_temp.state_of('ali', _a)->>'amount')::numeric = 200, 'وصل خصمان وقيل واحد', pg_temp.state_of('ali', _a)::text);
  -- وما رُدّ منه لا يُقال إنه سيعود: يبقى الباقي، وشهرُه يقول القدرين.
  PERFORM public.mark_provider_payment(_a, 'fake', 'p15a', NULL, 'refunded', 100, 'e15a', 'r15a', 'USD');
  PERFORM public.mark_provider_payment(_a, 'fake', 'p15a2', NULL, 'refunded', 40, 'e15b', 'r15b', 'USD');
  PERFORM pg_temp.one_voice('ali', _a, 'returning');
  PERFORM pg_temp.need((pg_temp.state_of('ali', _a)->>'amount')::numeric = 60, 'رُدّ بعضه ويُقال إنه سيعود كلّه', pg_temp.state_of('ali', _a)::text);
  PERFORM pg_temp.need((SELECT jsonb_object_agg(state, amount) FROM public.refused_money(_a)) @> '{"returning": 60, "returned": 140}', 'ما عاد وما بقي', (SELECT jsonb_agg(r) FROM public.refused_money(_a) r)::text);
  -- وتحويلٌ وصل بعدها يُقال قبل ما عاد وانتهى أمرُه.
  PERFORM public.mark_provider_payment(_a, 'fake', 'p15a2', NULL, 'refunded', 60, 'e15c', 'r15c', 'USD');
  PERFORM pg_temp.one_voice('ali', _a, 'returned');
  PERFORM pg_temp.need((pg_temp.state_of('ali', _a)->>'amount')::numeric = 200, 'عاد كلُّه', pg_temp.state_of('ali', _a)::text);
  PERFORM pg_temp.fo_as(pg_temp.who('admin1'), format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-15'));
  PERFORM pg_temp.one_voice('ali', _a, 'recorded');
  -- وبعد أن يؤكَّد ويعود: المعلن ما بقي من ردّه كذلك.
  PERFORM pg_temp.fo_as(pg_temp.who('admin2'), format('confirm_manual_transfer(%L, 100, %L, %L, %L)', _a, 'USD', public.transfer_today(), 'OF-15'));
  _i := (SELECT id FROM public.money_issues WHERE sponsorship_id = _a AND kind = 'refund_due' AND status = 'open');
  PERFORM pg_temp.fo_as(pg_temp.who('admin1'), format('admin_bank_refund_record(%L, %L, %L, %L, 30)', _i, public.transfer_today(), 'RB-15', 'رُدّ بعضه'));
  PERFORM pg_temp.fo_as(pg_temp.who('admin2'), format('admin_bank_refund_decide(%L, true, %L, %L)', _i, 'راجعت الكشف', pg_temp.tf_out(_i)));
  PERFORM pg_temp.one_voice('ali', _a, 'returning');
  PERFORM pg_temp.need((pg_temp.state_of('ali', _a)->>'amount')::numeric = 70, 'رُدّ بعضُ التحويل ويُقال إنه سيعود كلّه', pg_temp.state_of('ali', _a)::text);
  -- ألغى طلبه وصفحتُه مفتوحة ثم دفعها.
  _c := pg_temp.child('v2'); _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
  PERFORM pg_temp.fo_as(pg_temp.who('ali'), format('sponsor_cancel_sponsorship(%L)', _a));
  PERFORM pg_temp.one_voice('ali', _a, 'ended');
  PERFORM pg_temp.fo_card(_a, 'p16'); PERFORM pg_temp.one_voice('ali', _a, 'returning');
  -- وكفالةٌ جارية لا طلب لها. رُفض خصمُ شهرها ثم انتهت ثم وصل: شهرُه المتعثّر يحمل ما وصل، لا «لم يُخصم».
  _c := pg_temp.child('v3'); _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'card');
  PERFORM pg_temp.fo_card(_a, 'p17', now() - interval '40 days');
  PERFORM pg_temp.need(NOT pg_temp.ledger_of('ali', _a) ? 'request' OR pg_temp.ledger_of('ali', _a)->'request' = 'null', 'كفالةٌ بدأت ويقال إنها طلب');
  PERFORM public.record_provider_failure(_a, 'fake', 'ev-f17', 'p17f', 'sub-' || _a, 100, 'USD', 'declined', now() - interval '5 days', NULL, now() - interval '5 days');
  _m := (SELECT x FROM jsonb_array_elements(pg_temp.ledger_of('ali', _a)->'months') x WHERE x->>'payment_status' = 'failed');
  PERFORM pg_temp.need(_m IS NOT NULL AND _m->>'arrived' IS NULL, 'شهرٌ متعثّر لم يصل فيه شيء', _m::text);
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now() - interval '1 day', end_reason = 'child_exit' WHERE id = _a;
  PERFORM public.record_provider_charge(_a, 'fake', 'ev-l17', 'p17l', NULL, 'sub-' || _a, 100, 'USD', now(), now() - interval '5 days');
  _m := (SELECT x FROM jsonb_array_elements(pg_temp.ledger_of('ali', _a)->'months') x WHERE x->>'payment_status' = 'failed');
  PERFORM pg_temp.need(_m->'arrived' @> '[{"state": "returning", "currency": "USD"}]' AND (_m->'arrived'->0->>'amount')::numeric = 100, 'وصل مالُ شهرٍ ويقول سجلُّه إنه لم يُدفع وحده', _m::text);
  -- ولا نصَّ في القاعدة يقول عن دفعةٍ إنه لم يُخصم منها شيء.
  PERFORM pg_temp.need(NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind = 'f'
    AND regexp_replace(prosrc, '--[^\n]*', '', 'g') ~ 'لم (يُخصم|يُدفع شيء|نحصّل|نخصم)'), 'نصٌّ يقول «لم يُخصم منك شيء»');
  -- ومن حجز ولم يدفع لم يكفل: دفع بعد حجزه وغيرُه فتح صفحةً وحدها، ثم خلا الطفل ودفع ثانيةً. لا يُقال له إن غيره كفله، ولا في الثانية إن المكان لم يبق.
  _c := pg_temp.child('v4'); _a := pg_temp.fo_ask(pg_temp.who('ali'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_a, 'card'); PERFORM pg_temp.fo_pass('25 hours');
  _b := pg_temp.fo_ask(pg_temp.who('badr'), _c, 100)::uuid; PERFORM pg_temp.fo_open(_b, 'card'); PERFORM pg_temp.fo_card(_a, 'p18'); PERFORM pg_temp.fo_pass('25 hours');
  PERFORM pg_temp.need(pg_temp.told(_a, 'sponsorship_transfer_taken') = 1 AND NOT EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _a AND body ~ 'سبق|غيرك|كُفل')
    AND pg_temp.fo_as(pg_temp.who('omar'), format('child_offer(%L)', _c))->>'state' = 'open', 'قيل له إن غيره كفله ولم يكفله أحد', (SELECT string_agg(body, ' / ') FROM public.notifications WHERE entity_id = _a));
  PERFORM pg_temp.fo_card(_a, 'p18b');
  PERFORM pg_temp.need(pg_temp.told(_a, 'sponsorship_transfer_taken') = 1 AND pg_temp.told(_a, 'sponsorship_transfer_back') = 1, 'الطفل خالٍ وقيل له إن المكان لم يبق');
  RAISE NOTICE 'PASS — السجلّ وحالُ الطلب مصدرٌ واحد، وما وصل ولم يُقيَّد يُقال قدرُه وأين صار';
END $$;
DO $$ BEGIN RAISE NOTICE '── جميع فحوص الكافل الواحد اجتازت ──'; END $$;
ROLLBACK;
