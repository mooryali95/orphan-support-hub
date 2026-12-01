-- =====================================================================
-- الدعم بلا حساب: «ادعم الآن، ثم سجّل لترى أثرك» (المرحلتان ١ و٢)
-- ---------------------------------------------------------------------
-- الدفع لا يُحجب بالتسجيل. الضيف يدفع لدى المزوّد (الذي يجمع البريد)،
-- ودعمه يُحفظ هنا في جدولٍ مستقلّ: `sponsorships.sponsor_id` و
-- `support_pledges.supporter_id` يبقيان NOT NULL، فلا تتغيّر سياسات RLS
-- ولا الشاشات ولا الدوالّ التي تفترض مالكاً.
--
-- لا يُنسب دعمٌ إلى حساب إلا بشرطين معاً (claim_guest_support):
--   ١) رمز مطالبة لمرّةٍ واحدة، يُخزَّن مجزّأً (sha256) وصلاحيته ٣٠ يوماً؛
--   ٢) حسابٌ بريده مؤكَّد ويساوي البريد الذي أعاده المزوّد من الخادم.
-- الرمز وحده لا يربط، والبريد المكتوب باليد لا يُقبل أصلاً.
--
-- هذه المرحلة للدعم العامّ لمرّةٍ واحدة (دولة أو منطقة أو مجموعة أو مؤسّسة).
-- كفالة طفلٍ بعينه للضيف مرحلةٌ لاحقة: `kind` يحفظ مكانها، والدالّة ترفضها
-- الآن، فلا يُحجز طفلٌ ولا يُكفل مرّتين.
--
-- لا قناة في التصميم: `payer_email` اليوم، و`payer_phone_e164` لاحقاً
-- بالمنطق نفسه (`claim_channel`).
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.guest_supports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'general'
    CHECK (kind IN ('general', 'child_once', 'child_monthly')),
  support_kind TEXT NOT NULL CHECK (support_kind IN ('qualification', 'in_kind')),
  target_type TEXT NOT NULL CHECK (target_type IN ('country', 'region', 'group', 'institution', 'orphan')),
  orphan_id UUID REFERENCES public.orphans(id) ON DELETE RESTRICT,
  group_id UUID,
  org_id UUID,
  region TEXT,
  country_code TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  recurring BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'paid', 'past_due', 'cancelled', 'refunded', 'disputed', 'claimed')),
  -- ما أعاده المزوّد من الخادم وحده؛ لا يكتبه الداعم.
  payer_email TEXT CHECK (payer_email IS NULL OR payer_email = lower(btrim(payer_email))),
  payer_phone_e164 TEXT CHECK (payer_phone_e164 IS NULL OR payer_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  provider TEXT,
  provider_checkout_id TEXT,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  provider_payment_id TEXT,
  paid_amount NUMERIC(12, 2),
  paid_currency TEXT,
  paid_at TIMESTAMPTZ,
  receipt_no TEXT UNIQUE,
  pledge_id UUID REFERENCES public.support_pledges(id) ON DELETE SET NULL,
  sponsorship_id UUID REFERENCES public.sponsorships(id) ON DELETE SET NULL,
  claimed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  claim_channel TEXT CHECK (claim_channel IS NULL OR claim_channel IN ('email_otp', 'phone_otp')),
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- كفالة طفلٍ تحمل الطفل، والعامّ لا يحمله.
  CONSTRAINT guest_supports_orphan_matches_kind
    CHECK ((kind = 'general') = (orphan_id IS NULL)),
  CONSTRAINT guest_supports_claimed_consistent
    CHECK (status <> 'claimed' OR (claimed_by IS NOT NULL AND claimed_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_guest_supports_checkout
  ON public.guest_supports(provider, provider_checkout_id) WHERE provider_checkout_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_payment
  ON public.guest_supports(provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_subscription
  ON public.guest_supports(provider_subscription_id) WHERE provider_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_email
  ON public.guest_supports(payer_email) WHERE payer_email IS NOT NULL AND status <> 'claimed';
CREATE INDEX IF NOT EXISTS idx_guest_supports_pending
  ON public.guest_supports(created_at) WHERE status = 'pending_payment';

CREATE TABLE IF NOT EXISTS public.guest_claim_tokens (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  guest_support_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guest_claim_tokens_support
  ON public.guest_claim_tokens(guest_support_id);

-- RLS مفعّلة بلا سياسة: لا يقرأ الجدولين ولا يكتبهما إلا مفتاح الخدمة،
-- والمطالبة تمرّ بدالّةٍ معرَّفة الصلاحية وحدها.
ALTER TABLE public.guest_supports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_claim_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_supports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.guest_claim_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guest_supports TO service_role;
GRANT ALL ON public.guest_claim_tokens TO service_role;

-- الدفعة لا تُسجَّل في sponsorship_payments قبل المطالبة (sponsor_id فيها
-- NOT NULL)؛ والحدث الخام يحمل مرجع الضيف للتدقيق.
ALTER TABLE public.payment_events
  ADD COLUMN IF NOT EXISTS guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- ١) إنشاء دعم الضيف (مفتاح الخدمة وحده، بعد حدّ المعدّل في الخادم)
-- ---------------------------------------------------------------------
-- أقصى مبلغ لدفعة الضيف: ما فوقه يحتاج حساباً (حدٌّ ضدّ الاحتيال بالبطاقات).
CREATE OR REPLACE FUNCTION public.guest_amount_cap()
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $fn$ SELECT 1000::NUMERIC $fn$;

CREATE OR REPLACE FUNCTION public.create_guest_support(
  _support_kind TEXT, _target_type TEXT, _target TEXT, _amount NUMERIC,
  _currency TEXT, _country TEXT DEFAULT NULL, _token_hash TEXT DEFAULT NULL,
  _ip_hash TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _id UUID; _group UUID; _org UUID; _region TEXT; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _support_kind NOT IN ('qualification', 'in_kind') THEN RAISE EXCEPTION 'invalid_kind'; END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 1 THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  IF _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  IF _target_type = 'orphan' THEN
    -- كفالة طفلٍ بعينه للضيف مرحلةٌ لاحقة: لا حجز ولا كفالة بلا حساب الآن.
    RAISE EXCEPTION 'guest_child_not_supported';
  ELSIF _target_type = 'group' THEN
    SELECT g.id, g.country_code INTO _group, _cc FROM public.mirror_groups g
     WHERE g.id = _target::UUID AND g.deleted_at IS NULL;
    IF _group IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  ELSIF _target_type = 'institution' THEN
    SELECT c.id INTO _org FROM public.care_organizations c
     WHERE c.id = _target::UUID AND c.status = 'approved';
    IF _org IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    IF _support_kind = 'qualification' THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'region' THEN
    _region := NULLIF(btrim(_target), '');
    IF _region IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'country' THEN
    _cc := COALESCE(NULLIF(btrim(_target), ''), _country);
  ELSE
    RAISE EXCEPTION 'invalid_target_type';
  END IF;

  IF _cc IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _cc AND status = 'active') THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;

  -- عملة الضيف بقاعدة التعهّد نفسها (guard_pledge_currency)، فلا يُرفض الربط لاحقاً.
  IF NOT (_cur = public.unified_currency()
          OR _cur = (SELECT c.currency FROM public.countries c WHERE c.code = _cc)
          OR EXISTS (SELECT 1 FROM public.orphans o
                      WHERE o.country_code = _cc AND o.currency = _cur
                        AND o.status IN ('approved', 'fully_sponsored'))) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, group_id, org_id, region, country_code,
     amount, currency, recurring, ip_hash)
  VALUES ('general', _support_kind, _target_type, _group, _org, _region, _cc,
          round(_amount, 2), _cur, false, left(_ip_hash, 64))
  RETURNING id INTO _id;

  -- الرمز يُصدر مع الجلسة ويُحفظ مجزّأً؛ لا يصلح لشيء قبل تأكيد الدفع،
  -- وصلاحيته تبدأ من الدفع (record_guest_payment).
  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

-- جلسة المزوّد تُربط بالدعم بعد إنشائها.
CREATE OR REPLACE FUNCTION public.attach_guest_checkout(_guest UUID, _provider TEXT, _checkout_id TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  UPDATE public.guest_supports
     SET provider = _provider, provider_checkout_id = NULLIF(_checkout_id, ''), updated_at = now()
   WHERE id = _guest AND status = 'pending_payment';
$fn$;
REVOKE ALL ON FUNCTION public.attach_guest_checkout(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_guest_checkout(UUID, TEXT, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٢) تسجيل الدفع من الـwebhook وحده (ذرّيّ، والإعادة بلا أثر)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_guest_payment(
  _guest UUID, _provider TEXT, _checkout_id TEXT, _payment_ref TEXT,
  _customer_id TEXT, _subscription_id TEXT, _email TEXT,
  _amount NUMERIC, _currency TEXT, _paid_at TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _email_n TEXT := lower(btrim(COALESCE(_email, '')));
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  IF _g.status <> 'pending_payment' THEN
    RETURN jsonb_build_object('outcome', 'replay', 'receipt_no', _g.receipt_no);
  END IF;
  -- البريد شرط الربط لاحقاً؛ دفعٌ بلا بريدٍ من المزوّد خطأٌ يُعاد عليه الحدث.
  IF _email_n !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'payer_email_missing'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'amount_missing'; END IF;

  UPDATE public.guest_supports
     SET status = 'paid',
         provider = COALESCE(provider, _provider),
         provider_checkout_id = COALESCE(provider_checkout_id, NULLIF(_checkout_id, '')),
         provider_payment_id = NULLIF(_payment_ref, ''),
         provider_customer_id = NULLIF(_customer_id, ''),
         provider_subscription_id = NULLIF(_subscription_id, ''),
         payer_email = _email_n,
         paid_amount = _amount,
         paid_currency = upper(COALESCE(_currency, currency)),
         paid_at = COALESCE(_paid_at, now()),
         receipt_no = 'G-' || to_char(COALESCE(_paid_at, now()), 'YYYYMM') || '-'
                      || upper(substr(replace(id::text, '-', ''), 1, 8)),
         updated_at = now()
   WHERE id = _guest
   RETURNING * INTO _g;

  -- الثلاثون يوماً تبدأ من الدفع لا من فتح الجلسة.
  UPDATE public.guest_claim_tokens
     SET expires_at = _g.paid_at + interval '30 days'
   WHERE guest_support_id = _guest AND used_at IS NULL;

  RETURN jsonb_build_object('outcome', 'recorded', 'receipt_no', _g.receipt_no);
END $fn$;
REVOKE ALL ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  TO service_role;

-- الردّ والمنازعة: يُبطلان الرمز، ويُلغيان التعهّد المربوط إن رُبط.
CREATE OR REPLACE FUNCTION public.mark_guest_payment(_guest UUID, _status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _pledge UUID;
BEGIN
  IF _status NOT IN ('refunded', 'disputed', 'cancelled') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  UPDATE public.guest_supports
     SET status = _status, updated_at = now()
   WHERE id = _guest
   RETURNING pledge_id INTO _pledge;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  UPDATE public.guest_claim_tokens SET used_at = COALESCE(used_at, now())
   WHERE guest_support_id = _guest;
  IF _pledge IS NOT NULL THEN
    UPDATE public.support_pledges SET status = 'cancelled' WHERE id = _pledge;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٣) الإيصال العامّ: بالرمز وحده، بلا طفلٍ ولا بريدٍ كامل
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _t public.guest_claim_tokens;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens
   WHERE token_hash = _token_hash AND guest_support_id = _guest;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  RETURN jsonb_build_object(
    'status', _g.status,
    'amount', COALESCE(_g.paid_amount, _g.amount),
    'currency', COALESCE(_g.paid_currency, _g.currency),
    'country', _g.country_code,
    'support_kind', _g.support_kind,
    'receipt_no', _g.receipt_no,
    'paid_at', _g.paid_at,
    -- a•••@gmail.com: يكفي ليعرف الداعم أيّ بريد، ولا يكشفه لمن وجد الرابط.
    'email_hint', CASE WHEN _g.payer_email IS NULL THEN NULL
                       ELSE left(_g.payer_email, 1) || '•••@' || split_part(_g.payer_email, '@', 2) END,
    'claimable', _g.status = 'paid' AND _t.used_at IS NULL AND _t.expires_at > now() AND _t.attempts < 5
  );
END $fn$;
REVOKE ALL ON FUNCTION public.public_guest_receipt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_guest_receipt(UUID, TEXT) TO service_role;

-- بريد الدفع لمن يحمل الرمز: يحتاجه الخادم ليرسل رمز الدخول إليه (لا يُعاد للمتصفّح).
CREATE OR REPLACE FUNCTION public.guest_claim_target(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t public.guest_claim_tokens; _g public.guest_supports;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  IF _t.used_at IS NOT NULL THEN RETURN jsonb_build_object('code', 'used'); END IF;
  IF _t.expires_at <= now() THEN RETURN jsonb_build_object('code', 'expired'); END IF;
  IF _t.attempts >= 5 THEN RETURN jsonb_build_object('code', 'locked'); END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id;
  IF _g.status <> 'paid' THEN RETURN jsonb_build_object('code', 'not_paid'); END IF;
  RETURN jsonb_build_object('code', 'ok', 'email', _g.payer_email, 'guest_support_id', _g.id);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_target(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_target(TEXT) TO service_role;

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
  IF _g.status <> 'paid' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_paid'); END IF;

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

  -- الدعم العامّ يصير تعهّداً مدفوعاً باسم صاحبه، فيظهر في «بواباتي» كما هو.
  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, group_id, org_id, country_code, region,
     amount, currency, status, note)
  VALUES (_uid, _g.support_kind, _g.target_type, _g.group_id, _g.org_id, _g.country_code, _g.region,
          COALESCE(_g.paid_amount, _g.amount), _g.currency, 'fulfilled',
          'دفعةٌ إلكترونية بلا حساب، إيصال ' || COALESCE(_g.receipt_no, ''))
  RETURNING id INTO _pledge;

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

-- ---------------------------------------------------------------------
-- ٥) الجلسات المهجورة: تُنهى بعد يومين فلا يبقى صفٌّ معلّق
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_guest_checkouts(_older_than INTERVAL DEFAULT interval '2 days')
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.guest_supports SET status = 'cancelled', updated_at = now()
   WHERE status = 'pending_payment' AND created_at < now() - _older_than;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.expire_guest_checkouts(INTERVAL) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_guest_checkouts(INTERVAL) TO service_role;
