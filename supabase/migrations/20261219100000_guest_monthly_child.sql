-- =====================================================================
-- المرحلة ٤: كفالة طفلٍ شهرية للضيف، الدفع أولاً (docs/design/guest-monthly-child.ar.md)
--
--   • لا حجز قبل الدفع: البدء يفحص فقط. الحجز في `record_guest_payment` عند أوّل
--     دفعةٍ مؤكَّدة، بعد إعادة فحص الثقة وخلوّ الطفل وقفل صفّه.
--   • طفلٌ سُبق إليه أو صار ملفّه موسوماً: `needs_review`، والاشتراك يُلغى قبل أيّ
--     تحصيلٍ ثانٍ، ولا نقل صامت.
--   • لا تحصيل ثانٍ بلا مطالبة: عند `claim_deadline` توقف المطابقة الاشتراك لدى المزوّد.
--   • الحجز حتى `reserved_until`، والمطالبة تنشئ الكفالة بما دُفع فعلاً.
--   • لا يخرج للضيف اسمٌ ولا صورةٌ ولا معرّف طفل قبل المطالبة.
-- =====================================================================

ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS guest_supports_support_kind_check;
ALTER TABLE public.guest_supports ADD CONSTRAINT guest_supports_support_kind_check
  CHECK (support_kind IN ('qualification', 'in_kind', 'sponsorship'));

ALTER TABLE public.guest_supports
  ADD COLUMN IF NOT EXISTS subscription_status TEXT
    CHECK (subscription_status IS NULL OR subscription_status IN ('active', 'past_due', 'paused', 'canceled')),
  ADD COLUMN IF NOT EXISTS charges_count INTEGER NOT NULL DEFAULT 0 CHECK (charges_count >= 0),
  ADD COLUMN IF NOT EXISTS next_charge_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reserved_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claim_deadline TIMESTAMPTZ,
  -- إيقاف الاشتراك لدى المزوّد ينتظر المطابقة: `pending` ثم `done` أو يُعاد.
  ADD COLUMN IF NOT EXISTS sub_stop_state TEXT
    CHECK (sub_stop_state IS NULL OR sub_stop_state IN ('pending', 'done')),
  ADD COLUMN IF NOT EXISTS sub_stop_error TEXT,
  ADD COLUMN IF NOT EXISTS sub_stop_attempts INTEGER NOT NULL DEFAULT 0;

-- كفالة الطفل الشهرية للضيف تحمل الطفل والتكرار معاً، وغيرها لا.
ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS guest_supports_child_monthly_shape;
ALTER TABLE public.guest_supports ADD CONSTRAINT guest_supports_child_monthly_shape
  CHECK ((kind = 'child_monthly') = (support_kind = 'sponsorship')
         AND (kind <> 'child_monthly' OR (recurring AND target_type = 'orphan')));

-- حجزٌ حيّ واحد لكلّ طفل، وحجزٌ مدفوعٌ غير مطالَبٍ به واحدٌ لكلّ بريد.
CREATE INDEX IF NOT EXISTS idx_guest_supports_reserved
  ON public.guest_supports(orphan_id, reserved_until)
  WHERE kind = 'child_monthly' AND reserved_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_sub_stop
  ON public.guest_supports(updated_at) WHERE sub_stop_state = 'pending';

-- الإشعارات: تذكير ما قبل التحصيل الثاني.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_guest_mail_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_guest_mail_check
  CHECK (guest_mail IS NULL OR guest_mail IN ('first_report', 'day7', 'before_second'));

-- ---------------------------------------------------------------------
-- ١) خلوّ الطفل: منشور، ولا كفالة قائمة أو معلّقة، ولا حجز ضيفٍ حيّ لغير `_except`
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_child_free(_orphan UUID, _except UUID DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _orphan AND o.status = 'approved')
     AND NOT EXISTS (SELECT 1 FROM public.sponsorships s
                      WHERE s.orphan_id = _orphan AND s.status IN ('pending_payment', 'active', 'paused'))
     AND NOT EXISTS (SELECT 1 FROM public.guest_supports g
                      WHERE g.orphan_id = _orphan AND g.kind = 'child_monthly'
                        AND g.status = 'paid' AND g.reserved_until > now()
                        AND g.id IS DISTINCT FROM _except);
$$;
REVOKE ALL ON FUNCTION public.guest_child_free(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_child_free(UUID, UUID) TO service_role;

-- الطفل المحجوز لضيفٍ لا يقبل كفالةً أخرى حتى ينتهي الحجز؛ مطالبة الحاجز نفسه تمرّ.
CREATE OR REPLACE FUNCTION public.block_sponsorship_guest_reserved()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  -- قفل صفّ الطفل يُسلسل هذه الإضافة مع `record_guest_payment` (الذي يقفله قبل الحجز)،
  -- فلا يفوت الفحصَ حجزٌ لم يُثبَّت بعد، ولا يفوت الحجزَ كفالةٌ لم تُثبَّت.
  PERFORM 1 FROM public.orphans WHERE id = NEW.orphan_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.guest_supports g
              WHERE g.orphan_id = NEW.orphan_id AND g.kind = 'child_monthly'
                AND g.status = 'paid' AND g.reserved_until > now()
                AND g.id::text IS DISTINCT FROM NULLIF(current_setting('kahatayn.paid_guest_claim', true), '')) THEN
    RAISE EXCEPTION 'child_reserved' USING ERRCODE = '42501',
      HINT = 'هذا الطفل محجوزٌ لكافلٍ دفع أوّل شهر وينتظر تسجيله.';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.block_sponsorship_guest_reserved() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS block_sponsorship_guest_reserved ON public.sponsorships;
CREATE TRIGGER block_sponsorship_guest_reserved BEFORE INSERT ON public.sponsorships
  FOR EACH ROW EXECUTE FUNCTION public.block_sponsorship_guest_reserved();

-- الحجز يُفكّ مع كلّ حالةٍ لا تُبقي مالاً قائماً بلا مراجعة: إلغاء، ردّ كامل، مراجعة.
CREATE OR REPLACE FUNCTION public.guest_child_release_on_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.kind = 'child_monthly' AND NEW.status IN ('cancelled', 'refunded', 'needs_review', 'disputed')
     AND NEW.status IS DISTINCT FROM OLD.status AND NEW.claimed_by IS NULL THEN
    NEW.reserved_until := NULL;
    -- اشتراكٌ قائم بلا صاحبٍ معروف يُوقف لدى المزوّد قبل أيّ تحصيلٍ آخر.
    IF NEW.provider_subscription_id IS NOT NULL
       AND COALESCE(NEW.subscription_status, 'active') <> 'canceled'
       AND NEW.sub_stop_state IS DISTINCT FROM 'done' THEN
      NEW.sub_stop_state := 'pending';
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_guest_child_release ON public.guest_supports;
CREATE TRIGGER trg_guest_child_release BEFORE UPDATE OF status ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.guest_child_release_on_status();

-- ---------------------------------------------------------------------
-- ٢) البدء: يفحص ولا يحجز
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_guest_child_support(
  _orphan UUID, _amount NUMERIC, _currency TEXT, _token_hash TEXT,
  _ip_hash TEXT DEFAULT NULL, _payer_country TEXT DEFAULT NULL, _payer_country_source TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _id UUID; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount <> trunc(_amount) THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  IF _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  SELECT o.country_code INTO _cc FROM public.orphans o WHERE o.id = _orphan AND o.status = 'approved';
  IF _cc IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _cc AND status = 'active') THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;
  IF NOT public.golden_accepts_new_support(_orphan) THEN RAISE EXCEPTION 'file_under_verification'; END IF;
  IF NOT public.guest_child_free(_orphan) THEN RAISE EXCEPTION 'child_taken'; END IF;
  IF NOT public.payment_currency_ok(_cur, _payer_country, _cc, _orphan) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, orphan_id, country_code, amount, currency, recurring,
     ip_hash, payer_country, payer_country_source)
  VALUES ('child_monthly', 'sponsorship', 'orphan', _orphan, _cc, round(_amount, 2), _cur, true,
          left(_ip_hash, 64),
          CASE WHEN upper(_payer_country) ~ '^[A-Z]{2}$' THEN upper(_payer_country) END,
          CASE WHEN _payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default')
               THEN _payer_country_source END)
  RETURNING id INTO _id;

  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_guest_child_support(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_child_support(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

-- ---------------------------------------------------------------------
-- ٣) الدفع: الحجز عند أوّل دفعة، ولا تحصيل ثانٍ بلا مطالبة
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regprocedure('public.record_guest_payment_base(uuid, text, text, text, text, text, text, numeric, text, timestamptz)') IS NULL THEN
    ALTER FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  RENAME TO record_guest_payment_base;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.record_guest_payment_base(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_guest_payment(
  _guest UUID, _provider TEXT, _checkout_id TEXT, _payment_ref TEXT,
  _customer_id TEXT, _subscription_id TEXT, _email TEXT,
  _amount NUMERIC, _currency TEXT, _paid_at TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _g public.guest_supports;
  _r JSONB;
  _email_n TEXT := lower(btrim(COALESCE(_email, '')));
  _reason TEXT;
  _at TIMESTAMPTZ;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  IF _g.kind <> 'child_monthly' THEN
    RETURN public.record_guest_payment_base(_guest, _provider, _checkout_id, _payment_ref,
      _customer_id, _subscription_id, _email, _amount, _currency, _paid_at);
  END IF;

  -- تحصيلٌ آخر على اشتراكٍ دُفع أوّله: قبل المطالبة لا يقع أصلاً، فإن وصل فهو مالٌ
  -- بلا صاحبٍ معروف: يُرفع للإدارة ويُوقف الاشتراك. بعد المطالبة يتبع الكفالة
  -- (`guest_event_route`)، فلا يصل هنا إلا إعادةً.
  IF _g.paid_at IS NOT NULL THEN
    -- بعد المطالبة: التحصيل الجديد للكفالة، يقيّده المعالج بـ record_provider_charge.
    IF public.guest_event_route(_guest, NULLIF(_payment_ref, '')) IS NOT NULL AND NULLIF(_payment_ref, '') IS NOT NULL THEN
      RETURN jsonb_build_object('outcome', 'route_sponsorship', 'receipt_no', _g.receipt_no,
                                'sponsorship_id', public.guest_event_route(_guest, _payment_ref));
    END IF;
    IF NULLIF(_payment_ref, '') IS NOT NULL AND _payment_ref IS DISTINCT FROM _g.provider_payment_id
       AND _g.claimed_by IS NULL AND _g.status IN ('paid', 'needs_review') THEN
      UPDATE public.guest_supports
         SET status = 'needs_review',
             review_reason = COALESCE(review_reason, 'charge_before_claim'),
             charges_count = charges_count + 1,
             sub_stop_state = CASE WHEN sub_stop_state = 'done' THEN 'done' ELSE 'pending' END,
             reviewed_at = NULL, updated_at = now()
       WHERE id = _guest;
      RETURN jsonb_build_object('outcome', 'needs_review', 'receipt_no', _g.receipt_no,
                                'reason', 'charge_before_claim');
    END IF;
    -- بعد المطالبة بلا كفالةٍ تحمل هذا الاشتراك (دعمٌ عامّ، أو كفالةٌ موقوفة تنتظر
    -- الاستئناف): مالٌ لا يُسجَّل صامتاً. إلى الطابور، والاشتراك يُوقف.
    IF NULLIF(_payment_ref, '') IS NOT NULL AND _payment_ref IS DISTINCT FROM _g.provider_payment_id
       AND _g.claimed_by IS NOT NULL THEN
      UPDATE public.guest_supports
         SET review_reason = 'charge_after_claim',
             charges_count = charges_count + 1,
             sub_stop_state = CASE WHEN provider_subscription_id IS NULL THEN sub_stop_state
                                   WHEN sub_stop_state = 'done' THEN 'done' ELSE 'pending' END,
             reviewed_at = NULL, updated_at = now()
       WHERE id = _guest;
      RETURN jsonb_build_object('outcome', 'needs_review', 'receipt_no', _g.receipt_no,
                                'reason', 'charge_after_claim');
    END IF;
    RETURN jsonb_build_object('outcome', 'replay', 'receipt_no', _g.receipt_no);
  END IF;

  _r := public.record_guest_payment_base(_guest, _provider, _checkout_id, _payment_ref,
    _customer_id, _subscription_id, _email, _amount, _currency, _paid_at);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF _g.paid_at IS NULL THEN RETURN _r; END IF;

  UPDATE public.guest_supports
     SET charges_count = 1,
         subscription_status = CASE WHEN provider_subscription_id IS NOT NULL THEN 'active' END
   WHERE id = _guest;

  IF _g.status <> 'paid' THEN
    -- مالٌ لا يُطابق أو بعد ردّ: لا حجز، والاشتراك يُوقف.
    UPDATE public.guest_supports
       SET reserved_until = NULL,
           sub_stop_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending' END
     WHERE id = _guest;
    RETURN _r;
  END IF;

  -- لا سبيل لتجاوز الطفل: قفل صفّه، ثم الثقة والخلوّ داخل المعاملة نفسها.
  PERFORM 1 FROM public.orphans WHERE id = _g.orphan_id FOR UPDATE;
  _reason := CASE
    WHEN NOT public.golden_accepts_new_support(_g.orphan_id) THEN 'child_flagged'
    WHEN NOT public.guest_child_free(_g.orphan_id, _g.id) THEN 'child_taken'
    WHEN EXISTS (SELECT 1 FROM public.guest_supports x
                  WHERE x.payer_email = _g.payer_email AND x.id <> _g.id
                    AND x.kind = 'child_monthly' AND x.status = 'paid'
                    AND x.claimed_by IS NULL AND x.reserved_until > now()) THEN 'email_reservation_limit'
  END;

  IF _reason IS NOT NULL THEN
    -- لا نقل صامت: الضيف يختار عند المطالبة طفلاً آخر في البلد نفسه أو استرداداً كاملاً،
    -- عبر الطابور الإداري. الرموز تبقى صالحةً للإيصال لا للربط (حالة needs_review).
    UPDATE public.guest_supports
       SET status = 'needs_review', review_reason = _reason, reviewed_at = NULL, updated_at = now()
     WHERE id = _guest;
    RETURN jsonb_build_object('outcome', 'needs_review', 'receipt_no', _g.receipt_no, 'reason', _reason);
  END IF;

  _at := _g.paid_at;
  UPDATE public.guest_supports
     SET claim_deadline = _at + interval '25 days',
         reserved_until = _at + interval '39 days',
         next_charge_at = _at + interval '1 month',
         updated_at = now()
   WHERE id = _guest;
  -- الرابط يبقى صالحاً للمطالبة طوال الحجز، ثم لربط الدفعة دعماً عامّاً.
  UPDATE public.guest_claim_tokens
     SET expires_at = _at + interval '60 days'
   WHERE guest_support_id = _guest AND used_at IS NULL;
  RETURN _r || jsonb_build_object('reserved', true);
END $fn$;
REVOKE ALL ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_guest_payment(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ)
  TO service_role;

-- حدثٌ على دعم ضيفٍ صار كفالة: تحصيلاتٌ لاحقة وحالات الاشتراك تتبع الكفالة.
-- الدفعة الأولى (ردّها ومنازعتها) تبقى على إيصال الضيف.
CREATE OR REPLACE FUNCTION public.guest_event_route(_guest UUID, _payment_ref TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.sponsorship_id FROM public.guest_supports g
   WHERE g.id = _guest AND g.kind = 'child_monthly' AND g.status = 'claimed'
     AND g.sponsorship_id IS NOT NULL
     AND (_payment_ref IS NULL OR _payment_ref IS DISTINCT FROM g.provider_payment_id)
     -- كفالةٌ موقوفة بلا اشتراك (انتظار الاستئناف) لا تستقبل تحصيلاً ولا حالة.
     AND EXISTS (SELECT 1 FROM public.sponsorships s
                  WHERE s.id = g.sponsorship_id
                    AND s.provider_subscription_id IS NOT DISTINCT FROM g.provider_subscription_id
                    AND s.provider_subscription_id IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.guest_event_route(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_event_route(UUID, TEXT) TO service_role;

-- حالة الاشتراك قبل المطالبة كما يعلنها المزوّد. لا تغيّر حالة المال.
CREATE OR REPLACE FUNCTION public.guest_subscription_event(_guest UUID, _state TEXT, _subscription_id TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports;
BEGIN
  IF _state NOT IN ('active', 'past_due', 'paused', 'canceled') THEN RAISE EXCEPTION 'invalid_state'; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  IF _g.kind <> 'child_monthly' THEN RETURN jsonb_build_object('outcome', 'ignored'); END IF;
  -- بعد المطالبة: حالة الاشتراك للكفالة بقواعدها العادية.
  IF _g.status = 'claimed' AND public.guest_event_route(_guest) IS NOT NULL THEN
    IF _state IN ('paused', 'canceled') THEN
      PERFORM public.record_provider_subscription_state(_g.sponsorship_id,
        CASE _state WHEN 'canceled' THEN 'cancelled' ELSE 'paused' END,
        COALESCE(_subscription_id, _g.provider_subscription_id));
    END IF;
    UPDATE public.guest_supports SET subscription_status = _state, updated_at = now() WHERE id = _guest;
    RETURN jsonb_build_object('outcome', 'routed', 'sponsorship_id', _g.sponsorship_id);
  END IF;
  UPDATE public.guest_supports
     SET subscription_status = _state,
         sub_stop_state = CASE WHEN _state IN ('paused', 'canceled') AND sub_stop_state = 'pending'
                               THEN 'done' ELSE sub_stop_state END,
         -- إلغاءٌ لدى المزوّد قبل المطالبة يفكّ الحجز كما يفكّه إلغاء الضيف.
         reserved_until = CASE WHEN _state = 'canceled' AND claimed_by IS NULL THEN NULL
                               ELSE reserved_until END,
         -- تعثّرٌ قبل المطالبة لا يقع (لا تحصيل ثانٍ)؛ إن وصل فإلى الطابور.
         reviewed_at = CASE WHEN _state = 'past_due' THEN NULL ELSE reviewed_at END,
         review_reason = CASE WHEN _state = 'past_due' AND review_reason IS NULL
                              THEN 'past_due_before_claim' ELSE review_reason END,
         status = CASE WHEN _state = 'past_due' AND status = 'paid' THEN 'needs_review' ELSE status END,
         updated_at = now()
   WHERE id = _guest;
  RETURN jsonb_build_object('outcome', 'applied', 'state', _state);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_subscription_event(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_subscription_event(UUID, TEXT, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٤) المطابقة: اشتراكاتٌ تُوقف لدى المزوّد قبل التحصيل الثاني
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_subscription_stops_due(_limit INTEGER DEFAULT 100)
RETURNS TABLE (guest_support_id UUID, provider TEXT, provider_subscription_id TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  -- مهلة المطالبة انقضت بلا مطالبة: يُطلب الإيقاف.
  UPDATE public.guest_supports g
     SET sub_stop_state = 'pending', updated_at = now()
   WHERE g.kind = 'child_monthly' AND g.status = 'paid' AND g.claimed_by IS NULL
     AND g.claim_deadline <= now() AND g.provider_subscription_id IS NOT NULL
     AND g.sub_stop_state IS NULL
     AND COALESCE(g.subscription_status, 'active') NOT IN ('paused', 'canceled');
  RETURN QUERY
    SELECT g.id, g.provider, g.provider_subscription_id
      FROM public.guest_supports g
     -- بلا شرط المطالبة: إيقافٌ طُلب يُنفَّذ ولو طالب الضيف بعده (دعمٌ عامّ أو انتظار استئناف).
     WHERE g.sub_stop_state = 'pending' AND g.provider_subscription_id IS NOT NULL
     ORDER BY g.updated_at
     LIMIT GREATEST(_limit, 0);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_subscription_stops_due(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_subscription_stops_due(INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_guest_subscription_stop(_guest UUID, _ok BOOLEAN, _error TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  UPDATE public.guest_supports
     SET sub_stop_state = CASE WHEN _ok THEN 'done' ELSE 'pending' END,
         subscription_status = CASE WHEN _ok THEN 'canceled' ELSE subscription_status END,
         sub_stop_error = CASE WHEN _ok THEN NULL ELSE left(_error, 500) END,
         sub_stop_attempts = sub_stop_attempts + 1,
         -- ثلاث محاولاتٍ فاشلة: إلى طابور الإدارة.
         reviewed_at = CASE WHEN NOT _ok AND sub_stop_attempts + 1 >= 3 THEN NULL ELSE reviewed_at END,
         updated_at = now()
   WHERE id = _guest AND sub_stop_state = 'pending';
END $fn$;
REVOKE ALL ON FUNCTION public.mark_guest_subscription_stop(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_subscription_stop(UUID, BOOLEAN, TEXT) TO service_role;

-- تذكيرٌ واحد قبل موعد التحصيل الثاني (اليوم ٢١، قبل المهلة بأربعة أيام)، ضمن الحدّ
-- والإيقاف البريدي وقائمة الامتناع. لا اسم ولا صورة.
CREATE OR REPLACE FUNCTION public.guest_enqueue_monthly_reminders(_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN; _n INTEGER := 0; _r RECORD;
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN 0; END IF;
  FOR _r IN
    SELECT g.id, g.payer_email, g.receipt_no
      FROM public.guest_supports g
     WHERE g.kind = 'child_monthly' AND g.status = 'paid' AND g.claimed_by IS NULL
       AND g.payer_email IS NOT NULL
       AND g.paid_at <= now() - interval '21 days' AND g.paid_at > now() - interval '23 days'
       AND g.claim_deadline > now()
       AND NOT EXISTS (SELECT 1 FROM public.guest_mail_optouts o WHERE o.email = g.payer_email)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.entity_id = g.id AND n.guest_mail = 'before_second')
     ORDER BY g.paid_at
     LIMIT GREATEST(_limit, 0)
  LOOP
    IF (SELECT count(*) FROM public.notifications n
         WHERE n.entity = 'guest_support' AND n.entity_id = _r.id AND n.user_id IS NULL)
       >= public.guest_mail_cap() THEN
      CONTINUE;
    END IF;
    INSERT INTO public.notifications
      (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id, guest_mail)
    VALUES (NULL, _r.payer_email, 'ar', 'other',
            'لم تُكمل التسجيل بعد · You have not signed up yet',
            'لم تُكمل التسجيل، ولن نحصّل الشهر الثاني حتى تسجّل (إيصال ' || COALESCE(_r.receipt_no, '-')
            || '). سجّل برمزٍ يصل بريدك لتتعرّف على من تكفله.'
            || E'\n\n'
            || 'You have not signed up yet, and we will not charge the second month until you do (receipt '
            || COALESCE(_r.receipt_no, '-') || '). Sign up with a code sent to your email to meet who you sponsor.',
            '/claim', 'guest_support', _r.id, 'before_second')
    ON CONFLICT DO NOTHING;
    IF FOUND THEN _n := _n + 1; END IF;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_enqueue_monthly_reminders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_enqueue_monthly_reminders(INTEGER) TO service_role;

-- ---------------------------------------------------------------------
-- ٥) الإلغاء بلا حساب: بالرمز نفسه، يوقف المال ويفكّ الحجز
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_cancel_monthly(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports;
BEGIN
  -- عمداً بلا فحص used_at/expires_at: الإلغاء يوقف المال ولا يمنح شيئاً، فيبقى متاحاً
  -- بأيّ رمزٍ صدر لهذا الدعم (٢٥٦ بت، مخزّنٌ مُجزّأً) حتى يطالب صاحبه.
  IF NOT EXISTS (SELECT 1 FROM public.guest_claim_tokens t
                  WHERE t.token_hash = _token_hash AND t.guest_support_id = _guest) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF _g.kind <> 'child_monthly' OR _g.claimed_by IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_cancellable');
  END IF;
  IF COALESCE(_g.subscription_status, '') = 'canceled' AND _g.reserved_until IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'code', 'already');
  END IF;
  -- الدفعة الأولى تبقى دعماً للطفل؛ الإلغاء يوقف ما بعدها ويفكّ الحجز.
  UPDATE public.guest_supports
     SET reserved_until = NULL,
         subscription_status = CASE WHEN provider_subscription_id IS NULL THEN 'canceled'
                                    ELSE subscription_status END,
         sub_stop_state = CASE WHEN provider_subscription_id IS NOT NULL AND sub_stop_state IS DISTINCT FROM 'done'
                               THEN 'pending' ELSE sub_stop_state END,
         status = CASE WHEN status = 'pending_payment' THEN 'cancelled' ELSE status END,
         updated_at = now()
   WHERE id = _guest;
  RETURN jsonb_build_object('ok', true, 'code', 'cancelled');
END $fn$;
REVOKE ALL ON FUNCTION public.guest_cancel_monthly(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_cancel_monthly(UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٦) الإيصال: البلد والحجز والمهلة فقط، بلا طفل
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regprocedure('public.public_guest_receipt_base(uuid, text)') IS NULL THEN
    ALTER FUNCTION public.public_guest_receipt(UUID, TEXT) RENAME TO public_guest_receipt_base;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.public_guest_receipt_base(UUID, TEXT) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r JSONB; _g public.guest_supports;
BEGIN
  _r := public.public_guest_receipt_base(_guest, _token_hash);
  IF _r IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  IF _g.kind <> 'child_monthly' THEN RETURN _r; END IF;
  -- لا orphan_id ولا اسم ولا صورة: البلد يكفي حتى المطالبة.
  RETURN _r || jsonb_build_object(
    'kind', 'child_monthly',
    'recurring', true,
    'reserved', _g.status = 'paid' AND _g.reserved_until > now(),
    'claim_deadline', _g.claim_deadline,
    'subscription_status', _g.subscription_status,
    'cancellable', _g.claimed_by IS NULL AND COALESCE(_g.subscription_status, '') <> 'canceled'
                   AND _g.status IN ('paid', 'pending_payment'),
    'claimable', (_r->>'claimable')::boolean);
END $fn$;
REVOKE ALL ON FUNCTION public.public_guest_receipt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_guest_receipt(UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٧) المطالبة: الكفالة بما دُفع، أو دعمٌ عامّ لبلد الطفل بعد فكّ الحجز
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regprocedure('public.claim_guest_support_base(text)') IS NULL THEN
    ALTER FUNCTION public.claim_guest_support(TEXT) RENAME TO claim_guest_support_base;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.claim_guest_support_base(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_guest_support(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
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
  IF _email IS NULL OR _g.payer_email IS NULL OR _email <> _g.payer_email THEN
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
       SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = 'email_otp',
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
     SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = 'email_otp',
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

-- ---------------------------------------------------------------------
-- ٨) الردّ والمنازعة: الدفعة الأولى على إيصال الضيف، وما بعد المطالبة على الكفالة
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regprocedure('public.mark_guest_payment_base(uuid, text, numeric)') IS NULL THEN
    ALTER FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC) RENAME TO mark_guest_payment_base;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.mark_guest_payment_base(UUID, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.mark_guest_payment(
  _guest UUID, _status TEXT, _amount NUMERIC DEFAULT NULL, _payment_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _sp UUID; _g public.guest_supports; _r JSONB;
BEGIN
  _sp := public.guest_event_route(_guest, NULLIF(_payment_ref, ''));
  IF _sp IS NOT NULL AND NULLIF(_payment_ref, '') IS NOT NULL AND _status IN ('refunded', 'disputed') THEN
    SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
    PERFORM public.mark_provider_payment(_sp, _g.provider, _payment_ref, NULL, _status);
    RETURN jsonb_build_object('outcome', 'routed', 'sponsorship_id', _sp);
  END IF;
  _r := public.mark_guest_payment_base(_guest, _status, _amount);
  -- ردٌّ كامل أو منازعةٌ للدفعة الأولى بعد المطالبة: الكفالة التي أنشأتها تنتهي،
  -- واشتراكها يُلغى لدى المزوّد فوراً، ويبقى الدعم في طابور الإدارة.
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF FOUND AND _g.kind = 'child_monthly' AND _g.sponsorship_id IS NOT NULL
     AND _g.status IN ('refunded', 'disputed') THEN
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = COALESCE(ended_at, now()),
           end_reason = COALESCE(end_reason, 'admin'), paused_until = NULL, next_charge_at = NULL,
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _g.sponsorship_id AND status IN ('pending_payment', 'active', 'paused');
    UPDATE public.guest_supports
       SET reserved_until = NULL, reviewed_at = NULL,
           review_reason = COALESCE(review_reason, 'first_payment_' || _status || '_after_claim')
     WHERE id = _guest;
    RETURN COALESCE(_r, '{}'::jsonb) || jsonb_build_object('sponsorship_ended', _g.sponsorship_id);
  END IF;
  RETURN _r;
END $fn$;
REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٩) كفالةٌ موقوفة تنتظر الاستئناف لا تحبس الطفل بلا نهاية
-- ---------------------------------------------------------------------
-- مطالبةٌ بعد المهلة تُنشئ كفالةً موقوفة بلا اشتراك (لا تحصيل دون موافقة). إن لم
-- تُستأنف حتى `reserved_until` تنتهي ويعود الطفل إلى الاقتراحات. يشغّلها المُطابِق.
CREATE OR REPLACE FUNCTION public.guest_release_lapsed_resumes(_limit INTEGER DEFAULT 100)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r RECORD; _n INTEGER := 0;
BEGIN
  FOR _r IN
    SELECT g.id AS guest_id, s.id AS sponsorship_id, s.sponsor_id
      FROM public.guest_supports g
      JOIN public.sponsorships s ON s.id = g.sponsorship_id
     WHERE g.kind = 'child_monthly' AND g.status = 'claimed'
       AND g.reserved_until IS NOT NULL AND g.reserved_until <= now()
       AND s.status = 'paused' AND s.provider_subscription_id IS NULL AND s.paused_until IS NULL
     ORDER BY g.reserved_until
     LIMIT GREATEST(_limit, 0)
     FOR UPDATE OF g, s SKIP LOCKED
  LOOP
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = now(), end_reason = COALESCE(end_reason, 'provider_cancelled')
     WHERE id = _r.sponsorship_id;
    UPDATE public.guest_supports SET reserved_until = NULL, updated_at = now() WHERE id = _r.guest_id;
    PERFORM public.notify(_r.sponsor_id, 'other', 'انتهت مدّة حفظ الطفل لك',
      'لم تُستأنف الكفالة الشهرية قبل نهاية المدّة، فعاد الطفل متاحاً للكفالة. أوّل شهرٍ دفعته يبقى دعماً له.',
      '/dashboard', 'sponsorship', _r.sponsorship_id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_release_lapsed_resumes(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_release_lapsed_resumes(INTEGER) TO service_role;

-- ---------------------------------------------------------------------
-- ١٠) طابور الإدارة: تحصيلٌ بعد مطالبةٍ بلا كفالة جارية يظهر للمراجعة
-- ---------------------------------------------------------------------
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
             'stop_failed', g.sub_stop_state = 'pending' AND g.sub_stop_attempts >= 3,
             'stop_error', CASE WHEN g.sub_stop_attempts >= 3 THEN g.sub_stop_error END,
             'email_hint', CASE WHEN g.payer_email IS NULL THEN NULL
                                ELSE left(g.payer_email, 1) || '•••@' || split_part(g.payer_email, '@', 2) END)
           ORDER BY g.updated_at)
      FROM (SELECT * FROM public.guest_supports
             WHERE reviewed_at IS NULL
               AND (status IN ('needs_review', 'disputed', 'refunded') OR refunded_amount > 0
                    OR (status = 'claimed' AND review_reason IS NOT NULL)
                    OR (sub_stop_state = 'pending' AND sub_stop_attempts >= 3))
             ORDER BY updated_at LIMIT 200) g), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_review_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_review_queue() TO authenticated;

-- ---------------------------------------------------------------------
-- ١١) حدّ الرسائل الثلاث: الكفالة الشهرية تحفظ مكان تذكير ما قبل التحصيل الثاني
-- ---------------------------------------------------------------------
-- الإيصال + تذكير اليوم ٧ + تذكير ما قبل التحصيل الثاني = ثلاث؛ فلا تذكير «أوّل تقرير»
-- للكفالة الشهرية، حتى لا يسقط التذكير الذي يسبق المال.
CREATE OR REPLACE FUNCTION public.guest_enqueue_reminders(_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN; _n INTEGER := 0; _r RECORD; _amount TEXT;
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN 0; END IF;

  FOR _r IN
    SELECT g.id, g.paid_amount, g.paid_currency, g.receipt_no, g.payer_email, m.kind
      FROM public.guest_supports g
      CROSS JOIN LATERAL (
        SELECT 'first_report'::text AS kind
         WHERE EXISTS (SELECT 1 FROM public.office_reports r
                         JOIN public.offices o ON o.id = r.office_id
                        WHERE o.country_code = g.country_code
                          AND r.status = 'published'
                          AND r.published_at > g.paid_at)
           AND g.kind IS DISTINCT FROM 'child_monthly'
        UNION ALL
        SELECT 'day7' WHERE g.paid_at <= now() - interval '7 days'
      ) m
     WHERE g.status = 'paid'
       AND g.claimed_by IS NULL
       AND g.payer_email IS NOT NULL
       AND g.paid_at > now() - interval '23 days'
       AND NOT EXISTS (SELECT 1 FROM public.guest_mail_optouts o WHERE o.email = g.payer_email)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.entity_id = g.id AND n.guest_mail = m.kind)
     ORDER BY g.paid_at
     LIMIT GREATEST(_limit, 0)
  LOOP
    -- العدّ داخل الحلقة: تذكيران مستحقّان معاً لا يتجاوزان الحدّ.
    IF (SELECT count(*) FROM public.notifications n
         WHERE n.entity = 'guest_support' AND n.entity_id = _r.id AND n.user_id IS NULL)
       >= public.guest_mail_cap() THEN
      CONTINUE;
    END IF;
    _amount := to_char(_r.paid_amount, 'FM999999990.00') || ' ' || _r.paid_currency;
    INSERT INTO public.notifications
      (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id, guest_mail)
    VALUES (NULL, _r.payer_email, 'ar', 'other',
            CASE _r.kind
              WHEN 'first_report' THEN 'وصل تقريرٌ جديد من الميدان · A new field report is in'
              ELSE 'أثر دعمك ينتظرك · Your impact is waiting' END,
            CASE _r.kind
              WHEN 'first_report' THEN
                'نشر مكتبٌ في البلد الذي دعمته تقريراً جديداً بعد دعمك (إيصال ' || COALESCE(_r.receipt_no, '-')
                || '، ' || _amount || '). سجّل لتقرأه على المنصّة؛ لا نرسل محتواه بالبريد.'
                || E'\n\n'
                || 'An office in the country you supported published a new report after your gift (receipt '
                || COALESCE(_r.receipt_no, '-') || ', ' || _amount || '). Sign up to read it on the platform; we never send its content by email.'
              ELSE
                'مرّ أسبوعٌ على دعمك (إيصال ' || COALESCE(_r.receipt_no, '-') || '، ' || _amount
                || '). سجّل برمزٍ يصل بريدك لترى أثرك وإيصالاتك في مكانٍ واحد. لا حاجة لكلمة مرور.'
                || E'\n\n'
                || 'It has been a week since your gift (receipt ' || COALESCE(_r.receipt_no, '-') || ', ' || _amount
                || '). Sign up with a code sent to your email to see your impact and receipts in one place. No password needed.'
            END,
            '/claim', 'guest_support', _r.id, _r.kind)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN _n := _n + 1; END IF;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_enqueue_reminders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_enqueue_reminders(INTEGER) TO service_role;
