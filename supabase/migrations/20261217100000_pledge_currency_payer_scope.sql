-- عملة التعهّد بقاعدة بدء الدفع نفسها (`payment_route_currency_ok`): تُقبل عملة طريقةٍ
-- منشورة مفعّلة (live، بمزوّدٍ غير موقوف) لدولة الكافل أو DEFAULT فقط، لا أيّ نطاق.
-- فكافلٌ من بلدٍ لم تُنشر له طريقةٌ بعملةٍ ما لا يسجّل بها تعهّداً لأنها منشورةٌ لبلدٍ آخر.
-- دولة الكافل تُحمل على التعهّد؛ والربط بعد الدفع يحملها من جلسة الضيف.

ALTER TABLE public.support_pledges
  ADD COLUMN IF NOT EXISTS payer_country TEXT
    CHECK (payer_country IS NULL OR payer_country ~ '^[A-Z]{2}$');

CREATE OR REPLACE FUNCTION public.guard_pledge_currency()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _claim TEXT := NULLIF(current_setting('kahatayn.paid_guest_claim', true), '');
BEGIN
  -- القاعدة الواحدة للمال الجديد (`payment_currency_ok`)، كبدء دفع الضيف تماماً.
  IF public.payment_currency_ok(NEW.currency, NEW.payer_country, NEW.country_code, NEW.orphan_id) THEN
    RETURN NEW;
  END IF;
  -- ربط دعم ضيفٍ مدفوع: المال أُخذ فعلاً، فلا يُرفض لأن طريقةً أو مزوّداً تغيّر بعد
  -- الدفع. الاستثناء لهذا وحده: تعيّنه `claim_guest_support` داخل معاملتها، ويطابق
  -- دعماً مدفوعاً بالمبلغ والعملة المدفوعين نفسيهما.
  IF TG_OP = 'INSERT' AND _claim IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.guest_supports g
        WHERE g.id::text = _claim AND g.status = 'paid'
          AND g.paid_currency = NEW.currency AND g.paid_amount = NEW.amount
          AND g.payer_country IS NOT DISTINCT FROM NEW.payer_country) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'currency_not_payable' USING ERRCODE = '22023';
END $fn$;
REVOKE ALL ON FUNCTION public.guard_pledge_currency() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٤) المطالبة: الرمز + بريدٌ مؤكَّد يساوي بريد المزوّد، في معاملةٍ واحدة
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_guest_support(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _email TEXT; _confirmed TIMESTAMPTZ;
  _t public.guest_claim_tokens; _g public.guest_supports;
  _pledge UUID;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;

  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid'); END IF;
  IF _t.used_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'used'); END IF;
  IF _t.expires_at <= now() THEN RETURN jsonb_build_object('ok', false, 'code', 'expired'); END IF;
  IF _t.attempts >= 5 THEN RETURN jsonb_build_object('ok', false, 'code', 'locked'); END IF;

  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id FOR UPDATE;
  IF _g.status = 'claimed' THEN RETURN jsonb_build_object('ok', false, 'code', 'used'); END IF;
  IF _g.status <> 'paid' OR _g.paid_amount IS NULL OR _g.paid_currency IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_paid');
  END IF;

  SELECT lower(btrim(u.email)), u.email_confirmed_at INTO _email, _confirmed
    FROM auth.users u WHERE u.id = _uid;

  -- كلّ رفضٍ بعد هنا يُحسب محاولةً على الرمز: خمسٌ ثم يُقفل.
  IF _confirmed IS NULL THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_unconfirmed');
  END IF;
  IF _email IS NULL OR _g.payer_email IS NULL OR _email <> _g.payer_email THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_mismatch');
  END IF;

  -- الدعم العامّ يصير تعهّداً مدفوعاً باسم صاحبه، بما دُفع فعلاً (المبلغ والعملة معاً).
  -- المال مأخوذ: قاعدة عملة الطرق لا تُعاد عليه (استثناء `guard_pledge_currency`).
  PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, group_id, org_id, country_code, region,
     amount, currency, status, note, payer_country)
  VALUES (_uid, _g.support_kind, _g.target_type, _g.group_id, _g.org_id, _g.country_code, _g.region,
          _g.paid_amount, _g.paid_currency, 'fulfilled',
          'دفعةٌ إلكترونية بلا حساب، إيصال ' || COALESCE(_g.receipt_no, ''), _g.payer_country)
  RETURNING id INTO _pledge;
  PERFORM set_config('kahatayn.paid_guest_claim', '', true);

  UPDATE public.guest_supports
     SET status = 'claimed', claimed_by = _uid, claimed_at = now(),
         claim_channel = 'email_otp', pledge_id = _pledge, updated_at = now()
   WHERE id = _g.id;
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;

  -- إشعار الأمان: يصل البريد نفسه عبر طابور البريد.
  PERFORM public.notify(
    _uid, 'other', 'رُبط دعمك بحساب على كهاتين',
    'إن لم تكن أنت فتواصل معنا.', '/workspaces', 'guest_support', _g.id);

  -- الربط لا يمنح دوراً ولا يضيف إلى فريق دولة.
  RETURN jsonb_build_object('ok', true, 'code', 'claimed', 'pledge_id', _pledge,
                            'receipt_no', _g.receipt_no);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_guest_support(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_support(TEXT) TO authenticated;
