-- عتادٌ مشترك لاختباري «طفلٌ واحد وكافلٌ واحد»: يُضمَّن بعد transfer-fixture.sql داخل معاملة الاختبار.
-- كلّ فعلٍ هنا يمرّ من حيث يمرّ صاحبه: العضو والمدير بصلاحيته، والخادم بما ينادي به الخادم وحده.

-- نداءٌ بصفة عضوٍ أو مدير: جوابه، أو رمزُ رفضه في `code`.
CREATE FUNCTION pg_temp.fo_as(_who UUID, _call TEXT) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _was TEXT := current_setting('role'); _left TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', _who, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN EXECUTE 'SELECT to_jsonb(x) FROM public.' || _call || ' x' INTO _j;
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS _left = PG_EXCEPTION_DETAIL; _j := jsonb_build_object('code', SQLERRM, 'state', SQLSTATE, 'left', _left); END;
  PERFORM set_config('role', _was, true), set_config('request.jwt.claims', '', true);
  RETURN _j;
END $$;

-- طلب كفالةٍ كما يكتبه `createSponsorship`: المبلغ وما رآه من زيادة. الجواب معرّفُه، أو رمز الرفض.
CREATE FUNCTION pg_temp.fo_ask(_who UUID, _child UUID, _amount NUMERIC, _seen NUMERIC DEFAULT 0, _type TEXT DEFAULT 'monthly',
                               _pay TEXT DEFAULT NULL, _pay_amount NUMERIC DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE _id TEXT; _was TEXT := current_setting('role');
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', _who, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, type, excess_at_creation, charge_currency, charge_amount)
    VALUES (_who, _child, _amount, _type::public.sponsorship_type, _seen, _pay, _pay_amount) RETURNING id INTO _id;
  EXCEPTION WHEN OTHERS THEN _id := SQLERRM; END;
  PERFORM set_config('role', _was, true), set_config('request.jwt.claims', '', true);
  RETURN _id;
END $$;

-- فتحُ باب الدفع كما يفتحه `startCheckout`: السؤال أوّلاً، ثم صفّ الدفع المعلّق قبل أن يُعطى رابطٌ أو بيانات بنك.
CREATE FUNCTION pg_temp.fo_open(_s UUID, _kind TEXT, _tag TEXT DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _door JSONB := public.request_door(_s); _x public.sponsorships; _code TEXT := 'ok'; _left TEXT;
BEGIN
  SELECT * INTO _x FROM public.sponsorships WHERE id = _s;
  BEGIN
    INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id, idempotency_key)
    VALUES (_s, _x.sponsor_id, COALESCE(_x.charge_amount, _x.amount), COALESCE(_x.charge_currency, _x.currency), 'pending',
            CASE _kind WHEN 'card' THEN 'fake' ELSE 'manual' END, CASE _kind WHEN 'card' THEN COALESCE(_tag, 'co-' || gen_random_uuid()) END,
            _s || ':' || COALESCE(_tag, _kind || gen_random_uuid()));
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS _code = MESSAGE_TEXT, _left = PG_EXCEPTION_DETAIL; END;
  -- والسببان واحد، ومعه ما بقي وعملته: يقرؤه صاحبه في الحالين.
  IF _code <> _door->>'code' OR _code IN ('child_taken', 'request_too_big') AND _left IS DISTINCT FROM _door->>'left' THEN RAISE EXCEPTION 'FAIL — السؤال قال % والباب قال % (%)', _door, _code, _left; END IF;
  RETURN _code;
END $$;
-- خصمٌ وصل خبرُه من المزوّد، بمبلغ الصفحة التي دُفعت: مبلغُ الطلب الآن ما لم يُقل غيره. و`_page` رقمُ الصفحة حين يذكره الخبر.
CREATE FUNCTION pg_temp.fo_card(_s UUID, _ref TEXT, _at TIMESTAMPTZ DEFAULT now(), _amount NUMERIC DEFAULT NULL, _page TEXT DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.record_provider_charge(_s, 'fake', 'ev-' || _ref, _ref, _page, 'sub-' || _s, COALESCE(_amount, x.charge_amount, x.amount), COALESCE(x.charge_currency, x.currency), _at, _at)
    FROM public.sponsorships x WHERE x.id = _s $$;

-- صفحاتٌ فُتحت والقاعدةُ 20261230301000: لا يعرف أحدٌ ما رآه صاحبها ولا إلى متى تحجز. و`_amount` مبلغٌ غيّره يومها: تغيّر الطلب
-- وتحويلُه المنتظَر، وبقيت صفحةُ بطاقته وزيادته كما كانتا.
CREATE FUNCTION pg_temp.fo_old(_id UUID, _amount NUMERIC DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  UPDATE public.sponsorship_payments SET held_until = NULL, need_seen = NULL WHERE sponsorship_id = _id;
  UPDATE public.guest_supports SET held_until = NULL, need_seen = NULL WHERE id = _id;
  UPDATE public.sponsorships SET amount = _amount WHERE id = _id AND _amount IS NOT NULL;
  UPDATE public.sponsorship_payments SET amount = _amount WHERE sponsorship_id = _id AND _amount IS NOT NULL AND status = 'pending' AND provider = 'manual';
$$;

-- ضيفٌ على جهازٍ يفتح صفحة الدفع (`startGuestChildCheckout`): معرّفُه أو رمز الرفض.
CREATE FUNCTION pg_temp.fo_guest(_child UUID, _device TEXT, _amount NUMERIC DEFAULT 100, _currency TEXT DEFAULT 'USD') RETURNS text LANGUAGE plpgsql AS $$
DECLARE _g UUID; _h TEXT := md5(random()::text) || md5(random()::text);
BEGIN
  _g := public.create_guest_child_support(_child, _amount, _currency, _h, _device, 'SN', 'explicit');
  PERFORM public.attach_guest_checkout(_g, 'fake', 'gch-' || _g, 'card', 1);
  PERFORM set_config('fo.g' || replace(_g::text, '-', ''), _h, true);
  RETURN _g::text;
-- ما رُدّ عند التعليق وحده رُدّ بعد أن فُتحت له صفحةٌ عند المزوّد: البابُ يسأل قبلها.
EXCEPTION WHEN OTHERS THEN RETURN CASE WHEN _g IS NULL THEN '' ELSE 'after the page: ' END || SQLERRM;
END $$;
CREATE FUNCTION pg_temp.fo_guest_paid(_g UUID, _email TEXT, _at TIMESTAMPTZ DEFAULT now()) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.record_guest_payment(_g, 'fake', 'gch-' || _g, 'gpay-' || _g, 'cus-' || _g, 'gsub-' || _g, _email, x.amount, x.currency, _at)
    FROM public.guest_supports x WHERE x.id = _g $$;
-- رمز مطالبته كما في متصفّحه.
CREATE FUNCTION pg_temp.fo_token(_g UUID) RETURNS text LANGUAGE sql AS $$ SELECT current_setting('fo.g' || replace(_g::text, '-', '')) $$;

-- مضى وقت: تُزاح أوقات كلّ ما كُتب، فالمعاملة الواحدة لا يتقدّم فيها `now()`. وتدور ساعةُ إغلاق الصفحات.
CREATE FUNCTION pg_temp.fo_pass(_by INTERVAL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.sponsorships SET created_at = created_at - _by, started_at = started_at - _by, ended_at = ended_at - _by;
  UPDATE public.sponsorship_payments SET created_at = created_at - _by, held_until = held_until - _by, paid_at = paid_at - _by;
  UPDATE public.guest_supports SET created_at = created_at - _by, held_until = held_until - _by, paid_at = paid_at - _by,
         reserved_until = reserved_until - _by, claim_deadline = claim_deadline - _by, next_charge_at = next_charge_at - _by;
  UPDATE public.manual_transfer_recordings SET recorded_at = recorded_at - _by, value_date = value_date - (_by::text)::interval;
  UPDATE public.sponsorship_billing SET provider_status_at = provider_status_at - _by, provider_status_since = provider_status_since - _by;
  PERFORM set_config('session_replication_role', 'origin', true);
  PERFORM public.expire_stale_checkouts();
END $$;
