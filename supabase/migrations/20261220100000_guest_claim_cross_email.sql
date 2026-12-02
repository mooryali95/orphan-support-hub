-- ربط دعم الضيف بحسابٍ ببريدٍ مختلف (docs/design/claim-different-email.ar.md).
--
-- ثلاثة إثباتاتٍ معاً، ولا يكفي أيٌّ منها وحده: رمز المطالبة، ورمزٌ من ستّة أرقام
-- إلى بريد الدفع (عشر دقائق، تجزئته وحدها محفوظة، لا حساب ولا جلسة)، وحسابٌ
-- داخلٌ بالطريق العاديّ. ثم موافقةٌ صريحة. الحسابات المرفوعة (دورٌ غير الداعم،
-- فريق دولة، دخولٌ من الندوة) لا تستقبل هذا الربط: `elevated_account`.
-- منطق الربط نفسه لا يتكرّر: `claim_guest_support_cross` تتحقّق ثم تنادي
-- `claim_guest_support`، التي تقبل البريد المختلف فقط إن وجدت إثباتاً تُحقِّق منه
-- في المعاملة نفسها (`guest_cross_proof_live`).

ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS guest_supports_claim_channel_check;
ALTER TABLE public.guest_supports ADD CONSTRAINT guest_supports_claim_channel_check
  CHECK (claim_channel IS NULL OR claim_channel IN ('email_otp', 'phone_otp', 'cross_email'));

CREATE TABLE IF NOT EXISTS public.guest_claim_email_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL REFERENCES public.guest_claim_tokens(token_hash) ON DELETE CASCADE,
  guest_support_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- sha256(id || ':' || الرمز): الرمز نفسه لا يُحفظ.
  code_hash TEXT NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  send_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guest_claim_email_proofs_token
  ON public.guest_claim_email_proofs(token_hash, user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_guest_claim_email_proofs_user
  ON public.guest_claim_email_proofs(user_id, created_at);

-- سجلّ الربط العابر: للإلحاق فقط، بلا بريدٍ صريح.
CREATE TABLE IF NOT EXISTS public.guest_claim_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_support_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  payer_email_hash TEXT NOT NULL CHECK (payer_email_hash ~ '^[0-9a-f]{64}$'),
  payer_hint TEXT NOT NULL,
  account_hint TEXT NOT NULL,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guest_claim_transfers_created ON public.guest_claim_transfers(created_at);

ALTER TABLE public.guest_claim_email_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_claim_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_claim_email_proofs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.guest_claim_transfers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guest_claim_email_proofs TO service_role;
GRANT SELECT, INSERT ON public.guest_claim_transfers TO service_role;

CREATE OR REPLACE FUNCTION public.guest_claim_transfers_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
BEGIN
  -- حذف الحساب يفرّغ user_id وحده (ON DELETE SET NULL)؛ غير ذلك ممنوع.
  IF TG_OP = 'UPDATE' AND NEW.user_id IS NULL AND OLD.user_id IS NOT NULL
     AND (to_jsonb(NEW) - 'user_id') = (to_jsonb(OLD) - 'user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'guest_claim_transfers_append_only' USING ERRCODE = '42501';
END $fn$;
DROP TRIGGER IF EXISTS trg_guest_claim_transfers_append_only ON public.guest_claim_transfers;
CREATE TRIGGER trg_guest_claim_transfers_append_only
  BEFORE UPDATE OR DELETE ON public.guest_claim_transfers
  FOR EACH ROW EXECUTE FUNCTION public.guest_claim_transfers_append_only();

-- تلميح البريد: الحرف الأوّل والنطاق.
CREATE OR REPLACE FUNCTION public.guest_email_hint(_email TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE WHEN _email IS NULL THEN NULL
              ELSE left(_email, 1) || '•••@' || split_part(_email, '@', 2) END
$fn$;
REVOKE ALL ON FUNCTION public.guest_email_hint(TEXT) FROM PUBLIC, anon, authenticated;

-- حسابٌ مرفوع: دورٌ غير الداعم، أو فريق دولة، أو دخولٌ من الندوة.
CREATE OR REPLACE FUNCTION public.guest_claim_elevated(_uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role <> 'sponsor')
      OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _uid)
      OR EXISTS (SELECT 1 FROM public.sso_identities i WHERE i.user_id = _uid)
$fn$;
REVOKE ALL ON FUNCTION public.guest_claim_elevated(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_elevated(UUID) TO service_role;

-- إثباتٌ تُحقِّق منه في هذه المعاملة نفسها ولم يُستهلك: لا يبقى صالحاً بعدها.
CREATE OR REPLACE FUNCTION public.guest_cross_proof_live(_guest UUID, _uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT _uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.guest_claim_email_proofs p
     WHERE p.guest_support_id = _guest AND p.user_id = _uid
       AND p.id::text = current_setting('app.guest_cross_proof', true)
       AND p.verified_at = now() AND p.consumed_at IS NULL)
$fn$;
REVOKE ALL ON FUNCTION public.guest_cross_proof_live(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- بدء الإثبات (الخادم وحده، بعد التحقّق من جلسة المستخدم): يعيد الرمز والبريد إلى
-- الخادم ليرسله، ويشارك حدود `guest_claim_sends`، وثلاثة إثباتاتٍ لكلّ حسابٍ في اليوم.
CREATE OR REPLACE FUNCTION public.guest_claim_proof_begin(_token_hash TEXT, _uid UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _t public.guest_claim_tokens; _g public.guest_supports; _u auth.users;
  _code TEXT; _send UUID; _proof UUID := gen_random_uuid(); _pin TEXT;
BEGIN
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' OR _uid IS NULL THEN
    RETURN jsonb_build_object('code', 'invalid');
  END IF;
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id;
  _code := public.guest_claim_state(_t, _g);
  IF _code <> 'ok' THEN RETURN jsonb_build_object('code', _code); END IF;
  IF _g.payer_email IS NULL THEN RETURN jsonb_build_object('code', 'invalid'); END IF;

  SELECT * INTO _u FROM auth.users WHERE id = _uid;
  IF _u.id IS NULL THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  IF _u.email_confirmed_at IS NULL THEN RETURN jsonb_build_object('code', 'email_unconfirmed'); END IF;
  IF lower(btrim(_u.email)) = _g.payer_email THEN RETURN jsonb_build_object('code', 'same_email'); END IF;
  IF public.guest_claim_elevated(_uid) THEN RETURN jsonb_build_object('code', 'elevated_account'); END IF;

  IF (SELECT count(*) FROM public.guest_claim_email_proofs
       WHERE user_id = _uid AND created_at > now() - interval '1 day') >= 3 THEN
    RETURN jsonb_build_object('code', 'account_limited');
  END IF;
  IF (SELECT count(*) FROM public.guest_claim_sends
       WHERE token_hash = _token_hash AND sent_at > now() - interval '1 hour') >= 3
     OR (SELECT count(*) FROM public.guest_claim_sends
          WHERE email = _g.payer_email AND sent_at > now() - interval '1 day') >= 5 THEN
    RETURN jsonb_build_object('code', 'rate_limited');
  END IF;

  INSERT INTO public.guest_claim_sends (token_hash, email) VALUES (_token_hash, _g.payer_email)
  RETURNING id INTO _send;
  -- رمزٌ واحدٌ حيّ لكلّ رابطٍ وحساب: الجديد يُبطل ما قبله لهذا الحساب وحده.
  UPDATE public.guest_claim_email_proofs SET consumed_at = now()
   WHERE token_hash = _token_hash AND user_id = _uid AND consumed_at IS NULL;
  _pin := lpad(((('x' || substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8))::bit(32)::bigint)
                % 1000000)::text, 6, '0');
  INSERT INTO public.guest_claim_email_proofs
    (id, token_hash, guest_support_id, user_id, code_hash, send_id, expires_at)
  VALUES (_proof, _token_hash, _g.id, _uid,
          encode(sha256(convert_to(_proof::text || ':' || _pin, 'UTF8')), 'hex'),
          _send, now() + interval '10 minutes');
  RETURN jsonb_build_object('code', 'ok', 'email', _g.payer_email, 'pin', _pin,
                            'proof_id', _proof, 'send_id', _send,
                            'email_hint', public.guest_email_hint(_g.payer_email),
                            'account_hint', public.guest_email_hint(lower(btrim(_u.email))));
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_proof_begin(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_proof_begin(TEXT, UUID) TO service_role;

-- فشل الإرسال لدى المزوّد: تُردّ الحصّة (حدّ الإرسال وحدّ الحساب معاً).
CREATE OR REPLACE FUNCTION public.guest_claim_proof_send_failed(_proof UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _send UUID;
BEGIN
  DELETE FROM public.guest_claim_email_proofs WHERE id = _proof AND verified_at IS NULL
  RETURNING send_id INTO _send;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.guest_claim_sends WHERE id = _send;
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_proof_send_failed(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_proof_send_failed(UUID) TO service_role;

-- منطق الربط المشترك، مع قبول الإثبات العابر (القاعدة ثم كفالة الطفل الشهرية).
CREATE OR REPLACE FUNCTION public.claim_guest_support_base(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _cross BOOLEAN := false;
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
  -- ربطٌ ببريدٍ مختلف: إثباتٌ تحقّقته `claim_guest_support_cross` في المعاملة نفسها.
  _cross := public.guest_cross_proof_live(_g.id, _uid);
  IF NOT _cross AND (_email IS NULL OR _g.payer_email IS NULL OR _email <> _g.payer_email) THEN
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
         claim_channel = CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END, pledge_id = _pledge, updated_at = now()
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

REVOKE ALL ON FUNCTION public.claim_guest_support_base(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_guest_support(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _cross BOOLEAN := false;
  _t public.guest_claim_tokens; _g public.guest_supports;
  _email TEXT; _confirmed TIMESTAMPTZ;
  _sp UUID; _live BOOLEAN; _active BOOLEAN; _pledge UUID;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF FOUND THEN SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id FOR UPDATE; END IF;
  IF NOT FOUND OR _g.kind <> 'child_monthly' THEN
    RETURN public.claim_guest_support_base(_token_hash);
  END IF;

  IF _t.used_at IS NOT NULL OR _g.status = 'claimed' THEN RETURN jsonb_build_object('ok', false, 'code', 'used'); END IF;
  IF _t.expires_at <= now() THEN RETURN jsonb_build_object('ok', false, 'code', 'expired'); END IF;
  IF _t.attempts >= 5 THEN RETURN jsonb_build_object('ok', false, 'code', 'locked'); END IF;
  IF _g.status <> 'paid' OR _g.paid_amount IS NULL OR _g.paid_currency IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_paid');
  END IF;
  SELECT lower(btrim(u.email)), u.email_confirmed_at INTO _email, _confirmed
    FROM auth.users u WHERE u.id = _uid;
  -- الشروط نفسها في المرحلة ٣: كلّ رفضٍ هنا محاولةٌ على الرمز، خمسٌ ثم يُقفل.
  IF _confirmed IS NULL THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_unconfirmed');
  END IF;
  -- ربطٌ ببريدٍ مختلف: إثباتٌ تحقّقته `claim_guest_support_cross` في المعاملة نفسها.
  _cross := public.guest_cross_proof_live(_g.id, _uid);
  IF NOT _cross AND (_email IS NULL OR _g.payer_email IS NULL OR _email <> _g.payer_email) THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_mismatch');
  END IF;

  -- هل ما زال الطفل محجوزاً لهذا الضيف؟ قفل صفّه أوّلاً.
  PERFORM 1 FROM public.orphans WHERE id = _g.orphan_id FOR UPDATE;
  _live := COALESCE(_g.reserved_until > now(), false)
           AND public.golden_accepts_new_support(_g.orphan_id)
           AND public.guest_child_free(_g.orphan_id, _g.id);

  IF NOT _live THEN
    -- انتهى الحجز أو سُبق: الدفعة الأولى دعمٌ عامّ لبلد الطفل بما دُفع، والاشتراك موقوف.
    PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
    INSERT INTO public.support_pledges
      (supporter_id, kind, target_type, country_code, amount, currency, status, note, payer_country)
    VALUES (_uid, 'qualification', 'country', _g.country_code, _g.paid_amount, _g.paid_currency, 'fulfilled',
            'أوّل شهرٍ من كفالةٍ بلا حساب انتهى حجزها، إيصال ' || COALESCE(_g.receipt_no, ''), _g.payer_country)
    RETURNING id INTO _pledge;
    PERFORM set_config('kahatayn.paid_guest_claim', '', true);
    UPDATE public.guest_supports
       SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END,
           pledge_id = _pledge, reserved_until = NULL, updated_at = now(),
           sub_stop_state = CASE WHEN provider_subscription_id IS NOT NULL
                                  AND COALESCE(subscription_status, 'active') NOT IN ('paused', 'canceled')
                                  AND sub_stop_state IS DISTINCT FROM 'done' THEN 'pending' ELSE sub_stop_state END
     WHERE id = _g.id;
    UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
    PERFORM public.notify(_uid, 'other', 'رُبط دعمك بحساب على كهاتين',
      'إن لم تكن أنت فتواصل معنا.', '/workspaces', 'guest_support', _g.id);
    RETURN jsonb_build_object('ok', true, 'code', 'claimed_general', 'pledge_id', _pledge,
                              'receipt_no', _g.receipt_no);
  END IF;

  _active := _g.subscription_status = 'active' AND _g.sub_stop_state IS NULL
             AND _g.claim_deadline > now();
  PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
  INSERT INTO public.sponsorships
    (sponsor_id, orphan_id, type, amount, currency, status,
     started_at, next_charge_at, provider, provider_subscription_id)
  SELECT _uid, _g.orphan_id, 'monthly', _g.paid_amount, _g.paid_currency,
         CASE WHEN _active THEN 'active' ELSE 'paused' END::public.sponsorship_status,
         _g.paid_at, CASE WHEN _active THEN _g.next_charge_at END,
         -- الموقوفة لا تحمل الاشتراك: لا تحصيل عليها دون اشتراكٍ جديد بموافقة صريحة.
         _g.provider, CASE WHEN _active THEN _g.provider_subscription_id END
  RETURNING id INTO _sp;
  PERFORM set_config('kahatayn.paid_guest_claim', '', true);

  UPDATE public.guest_supports
     SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END,
         sponsorship_id = _sp, updated_at = now(),
         -- الموقوفة: الطفل محفوظٌ لها حتى `reserved_until` ثم يُفكّ (`guest_release_lapsed_resumes`).
         reserved_until = CASE WHEN _active THEN NULL ELSE reserved_until END,
         sub_stop_state = CASE WHEN _active OR provider_subscription_id IS NULL
                                    OR COALESCE(subscription_status, 'active') = 'canceled'
                                    OR sub_stop_state = 'done' THEN sub_stop_state ELSE 'pending' END
   WHERE id = _g.id;
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
  PERFORM public.notify(_uid, 'other', 'رُبطت كفالتك بحساب على كهاتين',
    'إن لم تكن أنت فتواصل معنا.', '/workspaces', 'guest_support', _g.id);

  -- اشتراكٌ أُوقف عند المهلة لا يُستأنف تلقائياً: يحتاج موافقة صريحة من الكافل.
  RETURN jsonb_build_object('ok', true, 'code', CASE WHEN _active THEN 'claimed_child' ELSE 'resume_needed' END,
                            'sponsorship_id', _sp, 'receipt_no', _g.receipt_no);
END $fn$;

REVOKE ALL ON FUNCTION public.claim_guest_support(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_support(TEXT) TO authenticated;

-- الربط العابر بجلسة المستخدم: الرمز + إثبات بريد الدفع + الموافقة، ثم منطق الربط المشترك.
CREATE OR REPLACE FUNCTION public.claim_guest_support_cross(
  _token_hash TEXT, _code TEXT, _consent BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _t public.guest_claim_tokens; _g public.guest_supports; _p public.guest_claim_email_proofs;
  _state TEXT; _attempts INTEGER; _r JSONB; _account TEXT;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;
  IF _consent IS NOT TRUE THEN RETURN jsonb_build_object('ok', false, 'code', 'consent_required'); END IF;
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid'); END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id FOR UPDATE;
  _state := public.guest_claim_state(_t, _g);
  IF _state <> 'ok' THEN RETURN jsonb_build_object('ok', false, 'code', _state); END IF;
  IF public.guest_claim_elevated(_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'elevated_account');
  END IF;
  -- حسابٌ فعّل التحقّق الثنائي يربط بجلسة aal2 فقط.
  IF COALESCE(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' AND EXISTS (
       SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = _uid AND f.status = 'verified') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'mfa_required');
  END IF;

  SELECT * INTO _p FROM public.guest_claim_email_proofs
   WHERE token_hash = _token_hash AND user_id = _uid AND consumed_at IS NULL
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'proof_required'); END IF;

  IF _p.expires_at <= now() OR _code IS NULL OR _code !~ '^[0-9]{6}$'
     OR encode(sha256(convert_to(_p.id::text || ':' || _code, 'UTF8')), 'hex') <> _p.code_hash THEN
    -- رمزٌ خاطئ أو منتهٍ: محاولةٌ على رمز المطالبة، خمسٌ ثم يُقفل.
    UPDATE public.guest_claim_email_proofs SET attempts = attempts + 1 WHERE id = _p.id;
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1
     WHERE token_hash = _token_hash RETURNING attempts INTO _attempts;
    RETURN jsonb_build_object('ok', false, 'code', CASE WHEN _attempts >= 5 THEN 'locked' ELSE 'bad_code' END);
  END IF;

  UPDATE public.guest_claim_email_proofs SET verified_at = now() WHERE id = _p.id;
  -- علامةٌ محلّية للمعاملة تسمّي الإثبات المقبول؛ تُمحى بعد الربط مباشرة.
  PERFORM set_config('app.guest_cross_proof', _p.id::text, true);
  _r := public.claim_guest_support(_token_hash);
  PERFORM set_config('app.guest_cross_proof', '', true);
  -- الإثبات لا يُستعمل مرّتين، نجح الربط أم لا.
  UPDATE public.guest_claim_email_proofs SET consumed_at = now()
   WHERE token_hash = _token_hash AND consumed_at IS NULL;
  IF NOT COALESCE((_r->>'ok')::boolean, false) THEN RETURN _r; END IF;

  SELECT lower(btrim(u.email)) INTO _account FROM auth.users u WHERE u.id = _uid;
  INSERT INTO public.guest_claim_transfers
    (guest_support_id, user_id, payer_email_hash, payer_hint, account_hint, ip_hash)
  VALUES (_g.id, _uid, encode(sha256(convert_to(_g.payer_email, 'UTF8')), 'hex'),
          public.guest_email_hint(_g.payer_email), public.guest_email_hint(_account), NULL);

  -- إشعار بريد الدفع عبر الطابور (يتبع حجب بريد المنصّة)، بلا رابطٍ ولا طفل.
  INSERT INTO public.notifications
    (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id)
  VALUES (NULL, _g.payer_email, 'ar', 'other',
          'رُبط دعمك بحسابٍ آخر · Your support was linked to another account',
          'رُبط دعمك (إيصال ' || COALESCE(_g.receipt_no, '') || ') بالحساب '
            || public.guest_email_hint(_account) || '. إن لم تكن أنت فراسلنا.',
          NULL, 'guest_claim_transfer', _g.id);
  -- إشعار أمانٍ لصاحب الحساب (الربط نفسه أرسل إشعاره العامّ).
  PERFORM public.notify(_uid, 'other', 'رُبط دعمٌ دُفع ببريدٍ آخر بحسابك',
    'البريد: ' || public.guest_email_hint(_g.payer_email) || '. إن لم تكن أنت فتواصل معنا.',
    '/workspaces', 'guest_support', _g.id);
  RETURN _r || jsonb_build_object('cross', true);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_guest_support_cross(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_support_cross(TEXT, TEXT, BOOLEAN) TO authenticated;

-- للمشرف: الربط العابر للاطّلاع، بلا بريدٍ صريح.
CREATE OR REPLACE FUNCTION public.admin_guest_claim_transfers(_limit INTEGER DEFAULT 50)
RETURNS TABLE (id UUID, guest_support_id UUID, receipt_no TEXT, payer_hint TEXT,
               account_hint TEXT, created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT x.id, x.guest_support_id, g.receipt_no, x.payer_hint, x.account_hint, x.created_at
      FROM public.guest_claim_transfers x JOIN public.guest_supports g ON g.id = x.guest_support_id
     ORDER BY x.created_at DESC LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_claim_transfers(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_guest_claim_transfers(INTEGER) TO authenticated;
