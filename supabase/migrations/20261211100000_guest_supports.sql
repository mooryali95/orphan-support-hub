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
    CHECK (status IN ('pending_payment', 'paid', 'past_due', 'cancelled', 'refunded', 'disputed',
                      'claimed', 'needs_review')),
  -- دفعةٌ لا تطابق ما حُفظ عند البدء (مبلغ أو عملة أو مزوّد) تنتظر مراجعةً بشرية
  -- ولا تصلح للربط أبداً؛ والسبب يُكتب هنا.
  review_reason TEXT,
  -- ما رُدّ فعلاً (تراكمياً). الردّ الجزئيّ يُسجَّل هنا ولا يُلغي الدعم؛ الكامل وحده يُلغيه.
  refunded_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  -- الحالة قبل المنازعة: إن كسبناها عاد الدعم إليها (`dispute_won`).
  status_before_dispute TEXT,
  -- طابور الإدارة (`admin_guest_review_queue`): ما ينتظر المراجعة أو بعد ردٍّ أو منازعة
  -- يبقى ظاهراً حتى يقرّه مشرف بملاحظة؛ وكلّ حدثٍ ماليّ جديد يعيده إلى الطابور.
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID,
  review_note TEXT,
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
CREATE INDEX IF NOT EXISTS idx_guest_supports_review
  ON public.guest_supports(updated_at)
  WHERE reviewed_at IS NULL AND (status IN ('needs_review', 'disputed', 'refunded') OR refunded_amount > 0);

CREATE TABLE IF NOT EXISTS public.guest_claim_tokens (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  guest_support_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  -- 'browser': الرمز الذي بقي في المتصفّح عند البدء؛ 'email': رمز رابط بريد الإيصال.
  purpose TEXT NOT NULL DEFAULT 'browser' CHECK (purpose IN ('browser', 'email')),
  -- أوّل إرسالٍ لرمز الدخول: الحساب الذي يُنشئه هذا المسار يأتي بعده لا قبله.
  first_send_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- سجلّ إرسال رموز الدخول: ثلاثةٌ لكلّ رمزٍ في الساعة، وخمسةٌ لكلّ بريدٍ في اليوم.
CREATE TABLE IF NOT EXISTS public.guest_claim_sends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL REFERENCES public.guest_claim_tokens(token_hash) ON DELETE CASCADE,
  email TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guest_claim_sends_token ON public.guest_claim_sends(token_hash, sent_at);
CREATE INDEX IF NOT EXISTS idx_guest_claim_sends_email ON public.guest_claim_sends(email, sent_at);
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
ALTER TABLE public.guest_claim_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_claim_sends FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guest_claim_sends TO service_role;

-- بريد الإيصال يمرّ بطابور الإشعارات نفسه، فيتبع حجب بريد المنصّة. الضيف لا
-- حساب له، فالإشعار يحمل عنوانه بدل صاحبه؛ سياسات القراءة (user_id = auth.uid())
-- لا تطابق صفّاً بلا صاحب، فلا يراه أحدٌ غير الخادم.
ALTER TABLE public.notifications ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS recipient_email TEXT,
  ADD COLUMN IF NOT EXISTS recipient_locale TEXT;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_has_recipient;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_has_recipient
  CHECK (user_id IS NOT NULL OR recipient_email IS NOT NULL);

DROP FUNCTION IF EXISTS public.claim_email_batch(INTEGER, INTEGER, INTEGER);
CREATE FUNCTION public.claim_email_batch(
  _limit INTEGER DEFAULT 25,
  _lease_seconds INTEGER DEFAULT 300,
  _max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
  id UUID, recipient TEXT, kind public.notification_kind, title TEXT, body TEXT,
  link TEXT, unsubscribe_token UUID, attempts INTEGER, locale TEXT,
  -- بريد إيصال الضيف: المُصرِّف يصكّ رمز المطالبة لحظة الإرسال (guest_receipt_mail_token)،
  -- فلا يُحفظ الرمز صريحاً في أيّ جدول؛ والرابط هنا بلا رمز.
  guest_support_id UUID
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.sweep_email_outbox();

  RETURN QUERY
  WITH candidate AS (
    SELECT n.id
      FROM public.notifications n
     WHERE n.email_state = 'pending'
       AND n.email_attempts < _max_attempts
       AND (n.email_claimed_at IS NULL
            OR n.email_claimed_at < now() - make_interval(secs => _lease_seconds))
     ORDER BY n.created_at
     FOR UPDATE SKIP LOCKED
     LIMIT GREATEST(_limit, 0)
  ),
  claimed AS (
    UPDATE public.notifications n
       SET email_claimed_at = now(),
           email_attempts = n.email_attempts + 1
      FROM candidate c
     WHERE n.id = c.id
    RETURNING n.id, n.user_id, n.recipient_email, n.recipient_locale,
              n.kind, n.title, n.body, n.link, n.email_attempts, n.entity, n.entity_id
  )
  SELECT cl.id,
         COALESCE(u.email::text, cl.recipient_email),
         cl.kind,
         cl.title,
         cl.body,
         cl.link,
         -- بريد الإيصال للضيف رسالةٌ معاملاتية بلا اشتراكٍ يُلغى (NULL).
         p.unsubscribe_token,
         cl.email_attempts::INTEGER,
         CASE WHEN COALESCE(u.raw_user_meta_data->>'locale', cl.recipient_locale) = 'en'
              THEN 'en' ELSE 'ar' END,
         CASE WHEN cl.user_id IS NULL AND cl.entity = 'guest_support' THEN cl.entity_id END
    FROM claimed cl
    LEFT JOIN auth.users u ON u.id = cl.user_id
    LEFT JOIN public.notification_prefs p ON p.user_id = cl.user_id
   WHERE (cl.user_id IS NOT NULL AND u.email IS NOT NULL AND p.user_id IS NOT NULL)
      OR (cl.user_id IS NULL AND cl.recipient_email IS NOT NULL);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) TO service_role;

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
-- يقارن ما دُفع بما حُفظ عند البدء: المبلغ والعملة والمزوّد وجلسة الدفع.
-- ما لا يطابق يصير `needs_review` ولا يصلح للربط أبداً.
-- والدفعة لا تضيع بترتيب الأحداث: جلسةٌ أنهتها المطابقة (`cancelled` بلا دفع)
-- تُسجَّل مدفوعةً إن وصل نجاحها متأخّراً؛ ونجاحٌ يصل بعد ردٍّ أو منازعة يحفظ
-- بيانات الدفع ويُبقي الحالة كما هي (مردودة أو منازَعة)، بلا رمزٍ ولا بريد.
-- عند أوّل انتقالٍ إلى `paid` يُوضع بريد الإيصال في الطابور مرّةً واحدة، برابطٍ
-- بلا رمز: رمز المطالبة يصكّه المُصرِّف لحظة الإرسال (guest_receipt_mail_token)
-- ويحفظ تجزئته وحدها، والنصّ الصريح لا يوجد إلا في الرسالة الخارجة.
DROP FUNCTION IF EXISTS public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TEXT);
CREATE FUNCTION public.record_guest_payment(
  _guest UUID, _provider TEXT, _checkout_id TEXT, _payment_ref TEXT,
  _customer_id TEXT, _subscription_id TEXT, _email TEXT,
  _amount NUMERIC, _currency TEXT, _paid_at TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _g public.guest_supports;
  _email_n TEXT := lower(btrim(COALESCE(_email, '')));
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
  _reason TEXT;
  _next TEXT;
  _outcome TEXT;
  _was TEXT;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  -- سُجّل الدفع من قبل (أيّاً كانت الحالة بعده): إعادةٌ بلا أثر.
  IF _g.paid_at IS NOT NULL OR _g.status IN ('paid', 'claimed', 'needs_review') THEN
    RETURN jsonb_build_object('outcome', 'replay', 'receipt_no', _g.receipt_no);
  END IF;
  -- إلغاءٌ من المزوّد أو من المطابقة بلا دفع، أو ردٌّ/منازعةٌ سبقا النجاح: يُقبل.
  IF _g.status NOT IN ('pending_payment', 'cancelled', 'refunded', 'disputed', 'past_due') THEN
    RETURN jsonb_build_object('outcome', 'replay', 'receipt_no', _g.receipt_no);
  END IF;
  -- البريد شرط الربط لاحقاً؛ دفعٌ بلا بريدٍ من المزوّد خطأٌ يُعاد عليه الحدث.
  IF _email_n !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'payer_email_missing'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'amount_missing'; END IF;
  _was := _g.status;

  _reason := CASE
    WHEN _g.provider IS NOT NULL AND _provider IS DISTINCT FROM _g.provider THEN 'provider_mismatch'
    WHEN _g.provider_checkout_id IS NOT NULL AND NULLIF(_checkout_id, '') IS NOT NULL
         AND _checkout_id <> _g.provider_checkout_id THEN 'checkout_mismatch'
    WHEN _cur <> _g.currency THEN 'currency_mismatch'
    WHEN round(_amount, 2) <> _g.amount THEN 'amount_mismatch'
  END;

  _next := CASE
    WHEN _g.status IN ('refunded', 'disputed') THEN _g.status
    WHEN _reason IS NOT NULL THEN 'needs_review'
    ELSE 'paid'
  END;
  _outcome := CASE
    WHEN _g.status IN ('refunded', 'disputed') THEN 'recorded_after_reversal'
    WHEN _reason IS NOT NULL THEN 'needs_review'
    WHEN _g.status = 'cancelled' THEN 'recorded_late'
    ELSE 'recorded'
  END;

  UPDATE public.guest_supports
     SET status = _next,
         review_reason = _reason,
         provider = COALESCE(provider, _provider),
         provider_checkout_id = COALESCE(provider_checkout_id, NULLIF(_checkout_id, '')),
         provider_payment_id = NULLIF(_payment_ref, ''),
         provider_customer_id = NULLIF(_customer_id, ''),
         provider_subscription_id = NULLIF(_subscription_id, ''),
         payer_email = _email_n,
         paid_amount = round(_amount, 2),
         paid_currency = NULLIF(_cur, ''),
         paid_at = COALESCE(_paid_at, now()),
         receipt_no = 'G-' || to_char(COALESCE(_paid_at, now()), 'YYYYMM') || '-'
                      || upper(substr(replace(id::text, '-', ''), 1, 8)),
         -- ما لا يصير «مدفوعاً» يعود إلى طابور الإدارة فلا يبقى صامتاً.
         reviewed_at = CASE WHEN _next = 'paid' THEN reviewed_at END,
         updated_at = now()
   WHERE id = _guest
   RETURNING * INTO _g;

  IF _next <> 'paid' THEN
    -- لا ربط لدفعةٍ تنتظر مراجعة أو رُدّت: الرموز تُبطل.
    UPDATE public.guest_claim_tokens SET used_at = COALESCE(used_at, now())
     WHERE guest_support_id = _guest;
    RETURN jsonb_build_object('outcome', _outcome, 'receipt_no', _g.receipt_no,
                              'reason', _reason);
  END IF;

  -- إلغاءٌ سبق نجاحاً متأخّراً: الدعم لم يُدفع ولم يُربط قبله، فأيّ إبطالٍ للرمز
  -- جاء من الإلغاء وحده. يعود رمز المتصفّح صالحاً فتربط صفحة الشكر في التبويب نفسه.
  IF _was = 'cancelled' THEN
    UPDATE public.guest_claim_tokens SET used_at = NULL
     WHERE guest_support_id = _guest AND purpose = 'browser';
  END IF;

  -- الثلاثون يوماً تبدأ من الدفع لا من فتح الجلسة.
  UPDATE public.guest_claim_tokens
     SET expires_at = _g.paid_at + interval '30 days'
   WHERE guest_support_id = _guest AND used_at IS NULL;

  -- بريد الإيصال: مرّةً واحدة، بلا اسم طفلٍ ولا صورة. الرابط هنا بلا رمز؛ المُصرِّف
  -- يضيف `#t=` من رمزٍ يصكّه لحظة الإرسال.
  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                  WHERE n.entity = 'guest_support' AND n.entity_id = _guest AND n.user_id IS NULL) THEN
    INSERT INTO public.notifications
      (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id)
    VALUES (NULL, _g.payer_email, 'ar', 'other',
            'وصل دعمك — إيصال ' || _g.receipt_no || ' · Your support arrived',
            'المبلغ: ' || to_char(_g.paid_amount, 'FM999999990.00') || ' ' || _g.paid_currency
              || '. رقم الإيصال: ' || _g.receipt_no
              || '. افتح الرابط لترى إيصالك وتربطه بحسابٍ إن شئت (صالحٌ 30 يوماً).'
              || E'\n\n'
              || 'Amount: ' || to_char(_g.paid_amount, 'FM999999990.00') || ' ' || _g.paid_currency
              || '. Receipt: ' || _g.receipt_no
              || '. Open the link to see your receipt and link it to an account if you wish (valid 30 days).',
            '/support/thanks?g=' || _guest::text, 'guest_support', _guest);
  END IF;

  RETURN jsonb_build_object('outcome', _outcome, 'receipt_no', _g.receipt_no);
END $fn$;
REVOKE ALL ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  TO service_role;

-- رمز رابط بريد الإيصال يُصكّ لحظة الإرسال: المُصرِّف يولّده في الذاكرة، ويحفظ هنا
-- تجزئته وحدها، ثم يضع النصّ الصريح في الرسالة الخارجة فقط. يصحّ لإشعارٍ مُطالَبٍ به
-- الآن (في مهلة الإرسال) لدعمٍ مدفوعٍ غير مربوط؛ وإلا يُرسل الرابط بلا رمز.
-- كلّ محاولة إرسالٍ تصكّ رمزاً جديداً ولا تحذف السابق: المزوّد يطرح المكرَّر بمعرّف
-- الإشعار، فقد تكون الرسالة الواصلة هي الأولى.
CREATE OR REPLACE FUNCTION public.guest_receipt_mail_token(_notification UUID, _token_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _gid UUID; _g public.guest_supports;
BEGIN
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT n.entity_id INTO _gid FROM public.notifications n
   WHERE n.id = _notification AND n.user_id IS NULL AND n.entity = 'guest_support'
     AND n.email_state = 'pending' AND n.email_claimed_at IS NOT NULL;
  IF _gid IS NULL THEN RETURN false; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _gid;
  IF _g.status <> 'paid' OR _g.paid_at IS NULL THEN RETURN false; END IF;
  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at, purpose)
  VALUES (_token_hash, _gid, _g.paid_at + interval '30 days', 'email')
  ON CONFLICT (token_hash) DO NOTHING;
  RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_receipt_mail_token(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_receipt_mail_token(UUID, TEXT) TO service_role;

-- الردّ والمنازعة والإلغاء بحرّاس حالة:
--   refunded: الردّ الجزئيّ (`_amount` أقلّ ممّا بقي) يُسجَّل في `refunded_amount`
--             ولا يُلغي الدعم؛ الكامل (أو بلا مبلغ) نهائيّ من أيّ حالة؛
--   disputed: من غير المردود والمنازَع، وتُحفظ الحالة قبلها؛
--   dispute_won: من المنازَع وحده، يعود إلى ما كان (والمربوط يستعيد تعهّده)؛
--   cancelled: من الجلسة المعلّقة وحدها، ولا يُبطل الرمز: الحالة وحدها تمنع
--              الربط، ونجاحٌ متأخّر يعيده صالحاً.
-- الردّ الكامل والمنازعة يُبطلان الرموز ويُلغيان تعهّد المربوط، ويعيدان الدعم إلى
-- طابور الإدارة. ويصل الردّ قبل النجاح؟ تتغيّر الحالة الآن، و`record_guest_payment`
-- يحفظ الدفع بعدها دون أن يعيدها إلى `paid`.
DROP FUNCTION IF EXISTS public.mark_guest_payment(UUID, TEXT);
CREATE FUNCTION public.mark_guest_payment(_guest UUID, _status TEXT, _amount NUMERIC DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _base NUMERIC; _back TEXT;
BEGIN
  IF _status NOT IN ('refunded', 'disputed', 'cancelled', 'dispute_won') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;
  IF _amount IS NOT NULL AND _amount <= 0 THEN RAISE EXCEPTION 'invalid_amount'; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;

  IF _status = 'dispute_won' THEN
    IF _g.status <> 'disputed' THEN
      RETURN jsonb_build_object('outcome', 'ignored', 'status', _g.status);
    END IF;
    _back := COALESCE(_g.status_before_dispute,
                      CASE WHEN _g.claimed_by IS NOT NULL THEN 'claimed'
                           WHEN _g.paid_at IS NOT NULL THEN 'paid' ELSE 'pending_payment' END);
    -- نجاحٌ سُجّل والدعم منازَع: إن لم يُطابق من قبل فهو مدفوعٌ الآن.
    IF _back IN ('pending_payment', 'cancelled', 'past_due') AND _g.paid_at IS NOT NULL THEN
      _back := CASE WHEN _g.review_reason IS NOT NULL THEN 'needs_review' ELSE 'paid' END;
    END IF;
    UPDATE public.guest_supports
       SET status = _back, status_before_dispute = NULL, reviewed_at = NULL, updated_at = now()
     WHERE id = _guest;
    IF _back = 'claimed' AND _g.pledge_id IS NOT NULL THEN
      UPDATE public.support_pledges SET status = 'fulfilled'
       WHERE id = _g.pledge_id AND status = 'cancelled';
    ELSIF _back = 'paid' THEN
      UPDATE public.guest_claim_tokens SET used_at = NULL
       WHERE guest_support_id = _guest AND expires_at > now();
    END IF;
    RETURN jsonb_build_object('outcome', 'applied', 'status', _back, 'from', 'disputed');
  END IF;

  IF _g.status = 'refunded'
     OR (_status = 'disputed' AND _g.status = 'disputed')
     OR (_status = 'cancelled' AND _g.status <> 'pending_payment') THEN
    RETURN jsonb_build_object('outcome', 'ignored', 'status', _g.status);
  END IF;

  IF _status = 'cancelled' THEN
    UPDATE public.guest_supports SET status = 'cancelled', updated_at = now() WHERE id = _guest;
    RETURN jsonb_build_object('outcome', 'applied', 'status', 'cancelled', 'from', _g.status);
  END IF;

  IF _status = 'refunded' AND _amount IS NOT NULL THEN
    _base := COALESCE(_g.paid_amount, _g.amount);
    IF _g.refunded_amount + round(_amount, 2) < _base THEN
      UPDATE public.guest_supports
         SET refunded_amount = refunded_amount + round(_amount, 2),
             reviewed_at = NULL, updated_at = now()
       WHERE id = _guest;
      RETURN jsonb_build_object('outcome', 'partial_refund', 'status', _g.status,
                                'refunded_amount', _g.refunded_amount + round(_amount, 2));
    END IF;
  END IF;

  UPDATE public.guest_supports
     SET status = _status,
         status_before_dispute = CASE WHEN _status = 'disputed' THEN _g.status ELSE status_before_dispute END,
         refunded_amount = CASE WHEN _status = 'refunded'
                                THEN GREATEST(refunded_amount, COALESCE(paid_amount, amount))
                                ELSE refunded_amount END,
         reviewed_at = NULL,
         updated_at = now()
   WHERE id = _guest;
  UPDATE public.guest_claim_tokens SET used_at = COALESCE(used_at, now())
   WHERE guest_support_id = _guest;
  IF _g.pledge_id IS NOT NULL THEN
    UPDATE public.support_pledges SET status = 'cancelled'
     WHERE id = _g.pledge_id AND status <> 'cancelled';
  END IF;
  RETURN jsonb_build_object('outcome', 'applied', 'status', _status, 'from', _g.status);
END $fn$;
REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC) TO service_role;

-- ---------------------------------------------------------------------
-- ٣) الإيصال العامّ: بالرمز وحده، بلا طفلٍ ولا بريدٍ كامل
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _t public.guest_claim_tokens; _held BOOLEAN;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens
   WHERE token_hash = _token_hash AND guest_support_id = _guest;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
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
    'claimable', _g.status = 'paid' AND _t.used_at IS NULL AND _t.expires_at > now() AND _t.attempts < 5,
    -- هل يصل بريد الإيصال فعلاً؟ لا يَعِد النصّ ببريدٍ والبريد محجوب.
    'receipt_emailed', NOT COALESCE(_held, true) AND EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.entity = 'guest_support' AND n.entity_id = _guest AND n.user_id IS NULL
         AND n.email_state IN ('pending', 'sent'))
  );
END $fn$;
REVOKE ALL ON FUNCTION public.public_guest_receipt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_guest_receipt(UUID, TEXT) TO service_role;

-- حالة الرمز (مشتركة): invalid | used | expired | locked | not_paid | ok
CREATE OR REPLACE FUNCTION public.guest_claim_state(_t public.guest_claim_tokens, _g public.guest_supports)
RETURNS TEXT LANGUAGE sql STABLE SET search_path = public AS $fn$
  SELECT CASE
    WHEN _t.token_hash IS NULL THEN 'invalid'
    WHEN _t.used_at IS NOT NULL OR _g.status = 'claimed' THEN 'used'
    WHEN _t.expires_at <= now() THEN 'expired'
    WHEN _t.attempts >= 5 THEN 'locked'
    WHEN _g.status <> 'paid' THEN 'not_paid'
    ELSE 'ok'
  END
$fn$;
REVOKE ALL ON FUNCTION public.guest_claim_state(public.guest_claim_tokens, public.guest_supports)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_state(public.guest_claim_tokens, public.guest_supports)
  TO service_role;

-- حسابٌ «عاديّ» يجوز أن تُصدر له جلسةٌ من رمز البريد: داعمٌ بلا دورٍ آخر، بلا فريق
-- دولة، بلا دخولٍ من الندوة، بلا مصادقة ثنائية.
CREATE OR REPLACE FUNCTION public.guest_plain_account(_uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role <> 'sponsor')
     AND NOT EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.sso_identities i WHERE i.user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = _uid)
$fn$;
REVOKE ALL ON FUNCTION public.guest_plain_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_plain_account(UUID) TO service_role;

-- قبل إرسال رمز الدخول إلى بريد الدفع (الخادم وحده):
--   * لبريدٍ له حسابٌ سابق لا يُرسل رمز: `sign_in_required`، فيدخل صاحبه من
--     مسار الدخول العاديّ (بقواعد aal2) ثم يربط بـclaim_guest_support؛
--   * ثلاثة إرسالاتٍ لكلّ رمزٍ في الساعة، وخمسةٌ لكلّ بريدٍ في اليوم.
-- الإرسال يُحجز هنا (فلا يتجاوز طلبان متزامنان الحدّ)، ويُردّ بـ`guest_claim_send_failed`
-- إن فشل الإرسال لدى المزوّد، فلا يُحسب على الحدّ إلا رمزٌ أُرسل فعلاً.
-- البريد الكامل يعود إلى الخادم وحده ليرسل إليه؛ والمتصفّح يرى التلميح.
CREATE OR REPLACE FUNCTION public.guest_claim_begin(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t public.guest_claim_tokens; _g public.guest_supports; _code TEXT; _hint TEXT; _send UUID;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id;
  _code := public.guest_claim_state(_t, _g);
  IF _code <> 'ok' THEN RETURN jsonb_build_object('code', _code); END IF;
  _hint := left(_g.payer_email, 1) || '•••@' || split_part(_g.payer_email, '@', 2);

  IF EXISTS (SELECT 1 FROM auth.users u
              WHERE lower(btrim(u.email)) = _g.payer_email
                AND (_t.first_send_at IS NULL OR u.created_at < _t.first_send_at)) THEN
    RETURN jsonb_build_object('code', 'sign_in_required', 'email_hint', _hint);
  END IF;

  IF (SELECT count(*) FROM public.guest_claim_sends
       WHERE token_hash = _token_hash AND sent_at > now() - interval '1 hour') >= 3
     OR (SELECT count(*) FROM public.guest_claim_sends
          WHERE email = _g.payer_email AND sent_at > now() - interval '1 day') >= 5 THEN
    RETURN jsonb_build_object('code', 'rate_limited', 'email_hint', _hint);
  END IF;

  INSERT INTO public.guest_claim_sends (token_hash, email) VALUES (_token_hash, _g.payer_email)
  RETURNING id INTO _send;
  -- يبقى بعد فشل الإرسال: ليس حصّةً، وإنما حدٌّ أدنى لعمر الحساب الذي تُسلَّم له جلسة.
  UPDATE public.guest_claim_tokens SET first_send_at = COALESCE(first_send_at, now())
   WHERE token_hash = _token_hash;
  RETURN jsonb_build_object('code', 'ok', 'email', _g.payer_email, 'email_hint', _hint,
                            'send_id', _send);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_begin(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_begin(TEXT) TO service_role;

-- فشل إرسال رمز الدخول لدى المزوّد: تُردّ الحصّة المحجوزة.
CREATE OR REPLACE FUNCTION public.guest_claim_send_failed(_token_hash TEXT, _send UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  DELETE FROM public.guest_claim_sends WHERE id = _send AND token_hash = _token_hash;
  RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_send_failed(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_send_failed(TEXT, UUID) TO service_role;

-- قبل التحقّق من الرمز: البريد للخادم وحده، بشرط أن يكون رمزٌ قد أُرسل.
CREATE OR REPLACE FUNCTION public.guest_claim_target(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t public.guest_claim_tokens; _g public.guest_supports; _code TEXT;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash;
  IF NOT FOUND THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id;
  _code := public.guest_claim_state(_t, _g);
  IF _code <> 'ok' THEN RETURN jsonb_build_object('code', _code); END IF;
  IF _t.first_send_at IS NULL THEN RETURN jsonb_build_object('code', 'invalid'); END IF;
  RETURN jsonb_build_object('code', 'ok', 'email', _g.payer_email, 'guest_support_id', _g.id);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_target(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_target(TEXT) TO service_role;

-- رمز دخولٍ خاطئ أو منتهٍ يُحسب محاولةً على رمز المطالبة: خمسٌ ثم يُقفل. الخادم
-- لا يناديها لحدّ معدّل المزوّد أو خطأ شبكة (guest-claim-flow.ts).
CREATE OR REPLACE FUNCTION public.guest_claim_bad_code(_token_hash TEXT)
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  UPDATE public.guest_claim_tokens SET attempts = attempts + 1
   WHERE token_hash = _token_hash AND used_at IS NULL
  RETURNING attempts;
$fn$;
REVOKE ALL ON FUNCTION public.guest_claim_bad_code(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_bad_code(TEXT) TO service_role;

-- بعد التحقّق من رمز الدخول: هل يجوز تسليم الجلسة؟ فقط لحسابٍ أنشأه هذا المسار
-- (بعد أوّل إرسال)، مؤكَّدٍ ببريد الدفع نفسه، وعاديٍّ (guest_plain_account).
CREATE OR REPLACE FUNCTION public.guest_claim_session_allowed(_token_hash TEXT, _uid UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t public.guest_claim_tokens; _g public.guest_supports; _u auth.users;
BEGIN
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash;
  IF NOT FOUND OR _t.first_send_at IS NULL THEN RETURN 'invalid'; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id;
  SELECT * INTO _u FROM auth.users WHERE id = _uid;
  IF _u.id IS NULL OR _u.email_confirmed_at IS NULL
     OR lower(btrim(_u.email)) IS DISTINCT FROM _g.payer_email THEN
    RETURN 'email_mismatch';
  END IF;
  IF _u.created_at < _t.first_send_at OR NOT public.guest_plain_account(_uid) THEN
    RETURN 'sign_in_required';
  END IF;
  RETURN 'ok';
END $fn$;
REVOKE ALL ON FUNCTION public.guest_claim_session_allowed(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_session_allowed(TEXT, UUID) TO service_role;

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
  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, group_id, org_id, country_code, region,
     amount, currency, status, note)
  VALUES (_uid, _g.support_kind, _g.target_type, _g.group_id, _g.org_id, _g.country_code, _g.region,
          _g.paid_amount, _g.paid_currency, 'fulfilled',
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
-- الإنهاء لا يمحو شيئاً: نجاحٌ يصل بعده يُسجَّل مدفوعاً (record_guest_payment).
CREATE OR REPLACE FUNCTION public.expire_guest_checkouts(_older_than INTERVAL DEFAULT interval '2 days')
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.guest_supports SET status = 'cancelled', updated_at = now()
   WHERE status = 'pending_payment' AND paid_at IS NULL AND created_at < now() - _older_than;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.expire_guest_checkouts(INTERVAL) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_guest_checkouts(INTERVAL) TO service_role;

-- ---------------------------------------------------------------------
-- ٦) طابور الإدارة: لا يبقى دعم ضيفٍ ينتظر المراجعة أو بعد ردٍّ أو منازعة صامتاً
-- ---------------------------------------------------------------------
-- يظهر في لوحة «دعم بلا حساب» (`GuestReviewPanel`) حتى يقرّه مشرفٌ بملاحظة؛ وكلّ
-- حدثٍ ماليّ جديد (ردٌّ جزئيّ أو كامل، منازعة، دفعةٌ لا تطابق) يعيده إليه.
-- البريد يُعرض تلميحاً: المشرف يطابق برقم الإيصال ومرجع المزوّد.
CREATE OR REPLACE FUNCTION public.admin_guest_review_queue()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', g.id, 'status', g.status, 'review_reason', g.review_reason,
             'amount', g.amount, 'currency', g.currency,
             'paid_amount', g.paid_amount, 'paid_currency', g.paid_currency,
             'refunded_amount', g.refunded_amount, 'receipt_no', g.receipt_no,
             'provider', g.provider, 'provider_payment_id', g.provider_payment_id,
             'paid_at', g.paid_at, 'updated_at', g.updated_at, 'country', g.country_code,
             'claimed', g.claimed_by IS NOT NULL,
             'email_hint', CASE WHEN g.payer_email IS NULL THEN NULL
                                ELSE left(g.payer_email, 1) || '•••@' || split_part(g.payer_email, '@', 2) END)
           ORDER BY g.updated_at)
      FROM (SELECT * FROM public.guest_supports
             WHERE reviewed_at IS NULL
               AND (status IN ('needs_review', 'disputed', 'refunded') OR refunded_amount > 0)
             ORDER BY updated_at LIMIT 200) g), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_review_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_review_queue() TO authenticated;

-- قرار المشرف: `acknowledge` يُقرّ البند بملاحظةٍ تقول ما فُعل؛ و`dispute_won` يسجّل
-- منازعةً كسبناها (المزوّد لا يرسل حدثاً لها) فيعود الدعم إلى حالته قبلها.
CREATE OR REPLACE FUNCTION public.admin_guest_review_resolve(_guest UUID, _action TEXT, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n TEXT := btrim(COALESCE(_note, '')); _r JSONB; _status TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _action NOT IN ('acknowledge', 'dispute_won') THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_guest_review_resolve: a note says what was done' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO _status FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found' USING ERRCODE = 'P0002'; END IF;
  IF _action = 'dispute_won' THEN
    IF _status <> 'disputed' THEN RAISE EXCEPTION 'not_disputed' USING ERRCODE = '22023'; END IF;
    _r := public.mark_guest_payment(_guest, 'dispute_won');
  END IF;
  UPDATE public.guest_supports
     SET reviewed_at = now(), reviewed_by = auth.uid(), review_note = _n
   WHERE id = _guest
  RETURNING status INTO _status;
  PERFORM public.write_audit('guest_support.reviewed', 'guest_support', _guest,
    jsonb_build_object('action', _action, 'status', _status, 'note', _n));
  RETURN jsonb_build_object('ok', true, 'status', _status);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_review_resolve(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_review_resolve(UUID, TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------
-- ٧) حساباتٌ غير مؤكَّدة أنشأها إرسال رمز الدخول ولم يُكمل صاحبها
-- ---------------------------------------------------------------------
-- `signInWithOtp` ينشئ صفّاً غير مؤكَّد في auth.users. ما لم يُدخل رمزه خلال سبعة
-- أيام يُحذف من المطابقة الدورية (بواجهة الإدارة لا بـSQL). بحذرٍ شديد:
--   * غير مؤكَّد، ولم يدخل قطّ، ولم يُحذف، وأقدم من المهلة؛
--   * أُنشئ خلال عشر دقائق من إرسالٍ مسجَّل لبريده في هذا المسار (guest_claim_sends)؛
--   * لا دور غير «داعم»، ولا فريق دولة، ولا دخول من الندوة، ولا مصادقة ثنائية،
--     ولا تعهّد ولا كفالة ولا دعم ضيفٍ مربوط.
CREATE OR REPLACE FUNCTION public.guest_stale_claim_users(
  _older_than INTERVAL DEFAULT interval '7 days', _limit INTEGER DEFAULT 100)
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT u.id FROM auth.users u
   WHERE u.email_confirmed_at IS NULL
     AND u.last_sign_in_at IS NULL
     AND u.created_at < now() - GREATEST(_older_than, interval '7 days')
     AND EXISTS (SELECT 1 FROM public.guest_claim_sends s
                  WHERE s.email = lower(btrim(u.email))
                    AND u.created_at >= s.sent_at
                    AND u.created_at < s.sent_at + interval '10 minutes')
     AND public.guest_plain_account(u.id)
     AND NOT EXISTS (SELECT 1 FROM public.support_pledges p WHERE p.supporter_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.sponsorships sp WHERE sp.sponsor_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.claimed_by = u.id)
   ORDER BY u.created_at
   LIMIT GREATEST(LEAST(_limit, 500), 0)
$fn$;
REVOKE ALL ON FUNCTION public.guest_stale_claim_users(INTERVAL, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_stale_claim_users(INTERVAL, INTEGER) TO service_role;
