-- =====================================================================
-- ما لا يُقال لأحد، وضيفٌ يحفظ طفله (مسار «الصمت»)
-- =====================================================================
-- هجرةٌ واحدة بعد 20261230301000، وما قبلها مجمّد: كلّ دالّةٍ هنا أُخذت من القاعدة المبنيّة لا من ملفّها.

-- ---------------------------------------------------------------------
-- ١) ضيفٌ دفع أوّل شهرٍ وطفله ما زال محفوظاً له: يربطه بحسابه فيجده، مهما كان على ملفّه ساعةَ الربط.
-- التجميد بأسبابه الثلاثة والتعارض والتنبيه وحجز التحويل والطوارئ جوابُها واحد: كفالةٌ موقوفة
-- (`resume_needed`) لا يُخصم عليها شيء. ولا يصير شهرُه دعماً عامّاً إلا إذا انقضى الحجز أو سبقه إلى الطفل غيرُه.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.golden_accepts_new_support(_orphan uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- ضيفٌ دفع لهذا الطفل من قبل يربطه بحسابه: مالُه موجود وليس مالاً جديداً (`claim_guest_support_core`).
  SELECT current_setting('kahatayn.claim_under_hold', true) IS NOT DISTINCT FROM _orphan::text OR NOT (
    EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = _orphan)
    -- تحويلٌ محجوز على الطفل أو على جهته: لا مال جديد إلى حيث لا يُرسَل. الجواب محايدٌ كغيره.
    OR EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.orphan_id = _orphan AND e.lifted_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.orphans o JOIN public.transfer_exclusions e ON e.org_id = o.org_id AND e.lifted_at IS NULL
                WHERE o.id = _orphan)
    OR EXISTS (SELECT 1 FROM public.data_alerts a WHERE a.orphan_id = _orphan
               AND a.severity = 'critical' AND a.status IN ('open', 'confirmed'))
    OR EXISTS (SELECT 1 FROM public.data_conflicts d WHERE d.orphan_id = _orphan AND d.status = 'open')
    OR (EXISTS (SELECT 1 FROM public.orphans o JOIN public.country_data_sources s ON s.country_code = o.country_code
                 WHERE o.id = _orphan AND s.office_mode IN ('shadow', 'active'))
        AND EXISTS (SELECT 1 FROM public.orphan_field_observations f
                     WHERE f.orphan_id = _orphan
                       AND f.observed_at >= now() - make_interval(days => COALESCE(
                             (SELECT s.stale_after_days FROM public.orphans o
                                JOIN public.country_data_sources s ON s.country_code = o.country_code
                               WHERE o.id = _orphan), 180)))
        AND NOT EXISTS (SELECT 1 FROM public.orphan_source_links l WHERE l.orphan_id = _orphan AND l.role = 'office')));
$function$;

-- بلد الطفل رمزٌ في `country_code`، و`country` اسمٌ يُكتب بأكثر من صورة.
CREATE FUNCTION public.child_in_emergency(_orphan UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.orphans o JOIN public.countries c ON c.code = o.country_code
                  WHERE o.id = _orphan AND c.status = 'emergency')
$fn$;
REVOKE ALL ON FUNCTION public.child_in_emergency(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.block_sponsorship_in_emergency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('kahatayn.claim_under_hold', true) IS DISTINCT FROM NEW.orphan_id::text
     AND public.child_in_emergency(NEW.orphan_id) THEN
    RAISE EXCEPTION 'country_emergency' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.claim_guest_support_core(_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _g public.guest_supports; _paused BOOLEAN := false; _j JSONB;
BEGIN
  PERFORM public.guest_support_lock((SELECT guest_support_id FROM public.guest_claim_tokens WHERE token_hash = _token_hash));
  PERFORM 1 FROM public.guest_claim_tokens t WHERE t.token_hash = _token_hash FOR UPDATE;
  SELECT g.* INTO _g FROM public.guest_supports g WHERE g.kind = 'child_monthly' AND g.status = 'paid' AND g.reserved_until > now()
     AND g.id = (SELECT t.guest_support_id FROM public.guest_claim_tokens t WHERE t.token_hash = _token_hash);
  -- الجواب نفسه لكلّ مانع: موقوفةٌ بلا اشتراك، ولا يقول الجواب أيّ مانعٍ هو.
  IF FOUND AND (NOT public.golden_accepts_new_support(_g.orphan_id) OR public.child_in_emergency(_g.orphan_id)
                OR NOT EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _g.orphan_id AND o.status IN ('approved', 'fully_sponsored'))) THEN
    PERFORM set_config('kahatayn.claim_under_hold', _g.orphan_id::text, true);
    _paused := _g.subscription_status = 'active' AND _g.sub_stop_state IS NULL;
    IF _paused THEN UPDATE public.guest_supports SET sub_stop_state = 'pending' WHERE id = _g.id; END IF;
  END IF;
  _j := public.claim_guest_support_core_open(_token_hash);
  PERFORM set_config('kahatayn.claim_under_hold', '', true);
  -- لم يُربط، أو لا اشتراك عند المزوّد يُوقَف: لا يبقى أمرُ إيقاف.
  IF _paused AND (NOT COALESCE((_j->>'ok')::boolean, false) OR _g.provider_subscription_id IS NULL) THEN
    UPDATE public.guest_supports SET sub_stop_state = NULL WHERE id = _g.id;
  END IF;
  RETURN _j;
END $function$;

CREATE OR REPLACE FUNCTION public.claim_guest_support_core_open(_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- الطفل ثم الكفالة ثم الدعم ثم رمزه: كما يقفلها الدفع والردّ.
  PERFORM public.guest_support_lock((SELECT guest_support_id FROM public.guest_claim_tokens WHERE token_hash = _token_hash));
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF FOUND THEN SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id; END IF;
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

  -- هل ما زال الطفل محجوزاً لهذا الضيف؟ ملفٌّ أُعيد إلى المراجعة ما زال له، ومن غادر أو كفله غيره لا.
  _live := COALESCE(_g.reserved_until > now(), false)
           AND NOT EXISTS (SELECT 1 FROM public.sponsorships s
                            WHERE s.orphan_id = _g.orphan_id AND s.status IN ('active', 'paused')
                              AND NOT (s.sponsor_id = _uid AND s.type = 'one_time'));
  IF _live THEN
    -- كفالتُه بدفعةٍ واحدة للطفل نفسه تمّت بما دُفع، وطلبُه الذي لم يُدفع يُطوى: لصاحبٍ وطفلٍ كفالةٌ واحدة قائمة.
    PERFORM public.close_pending_payments(s.id, 'monthly_started') FROM public.sponsorships s
     WHERE s.orphan_id = _g.orphan_id AND s.sponsor_id = _uid AND s.status = 'pending_payment' AND NOT public.awaits_manual_transfer(s.id);
    UPDATE public.sponsorships s
       SET status = CASE WHEN s.status = 'pending_payment' THEN 'cancelled' ELSE 'completed' END::public.sponsorship_status, ended_at = now()
     WHERE s.orphan_id = _g.orphan_id AND s.sponsor_id = _uid
       AND (s.status IN ('active', 'paused') OR (s.status = 'pending_payment' AND NOT public.awaits_manual_transfer(s.id)));
    _live := public.guest_child_free(_g.orphan_id, _g.id)
             OR EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _g.orphan_id AND o.status NOT IN ('approved', 'archived')
                         AND NOT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.sponsor_id = _uid AND s.status = 'pending_payment'));
  END IF;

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
      'تجده وما دفعته في «أثري». إن لم تكن أنت من ربطه فتواصل معنا.', '/dashboard', 'guest_support', _g.id);
    RETURN jsonb_build_object('ok', true, 'code', 'claimed_general', 'pledge_id', _pledge,
                              'receipt_no', _g.receipt_no);
  END IF;

  _active := _g.subscription_status = 'active' AND _g.sub_stop_state IS NULL
             AND _g.claim_deadline > now();
  PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
  -- دفع بعملةٍ غير عملة حاجة الطفل: يُكتب ما يُقيَّد له بعملته بآخر سعرٍ محفوظ، وما يُحصَّل كما هو، كما تُنشأ كفالة
  -- صاحب الحساب. ولا سعر لها: يبقى المبلغ بعملته ولا يُحسب من حاجة الطفل (`recalc_orphan_funding`).
  INSERT INTO public.sponsorships
    (sponsor_id, orphan_id, type, amount, currency, charge_amount, charge_currency, fx_pair, fx_rate, fx_as_of, fx_source, status,
     started_at, next_charge_at, provider, provider_subscription_id)
  SELECT _uid, _g.orphan_id, 'monthly', COALESCE(q.converted, _g.paid_amount), CASE WHEN q.pair IS NULL THEN _g.paid_currency ELSE o.currency END,
         CASE WHEN q.pair IS NOT NULL THEN _g.paid_amount END, CASE WHEN q.pair IS NOT NULL THEN _g.paid_currency END,
         q.pair, q.rate, q.as_of, q.source,
         CASE WHEN _active THEN 'active' ELSE 'paused' END::public.sponsorship_status,
         _g.paid_at, CASE WHEN _active THEN _g.next_charge_at END,
         -- الموقوفة لا تحمل الاشتراك: لا تحصيل عليها دون اشتراكٍ جديد بموافقة صريحة.
         _g.provider, CASE WHEN _active THEN _g.provider_subscription_id END
    FROM public.orphans o
    LEFT JOIN LATERAL (SELECT f.* FROM public.fx_convert(_g.paid_currency, o.currency, _g.paid_amount) f
                        WHERE o.currency <> _g.paid_currency AND f.converted > 0 AND f.as_of IS NOT NULL AND f.source IS NOT NULL) q ON true
   WHERE o.id = _g.orphan_id
  RETURNING id INTO _sp;
  PERFORM set_config('kahatayn.paid_guest_claim', '', true);
  IF _active AND _g.provider_subscription_id IS NOT NULL THEN
    INSERT INTO public.sponsorship_billing
      (sponsorship_id, provider, customer_id, customer_email_hash, provider_status, provider_status_at,
       provider_status_since, next_charge_on, paid_period_start)
    VALUES (_sp, _g.provider, NULLIF(left(btrim(COALESCE(_g.provider_customer_id, '')), 200), ''),
            public.cc_email_hash(_g.payer_email), 'active', GREATEST(_g.subscription_status_at, _g.paid_at),
            GREATEST(_g.subscription_status_at, _g.paid_at), COALESCE(_g.next_charge_at, _g.paid_at + interval '1 month'), _g.paid_at)
    ON CONFLICT (sponsorship_id) DO NOTHING;
    -- بلا فاعل: الكافل لا يُكشف في سجلّ الطفل.
    INSERT INTO public.timeline_events (orphan_id, actor_id, event_type) VALUES (_g.orphan_id, NULL, 'sponsorship.started');
  END IF;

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
    'تجدها وما دفعته في «أثري». إن لم تكن أنت من ربطها فتواصل معنا.', '/dashboard', 'guest_support', _g.id);

  -- اشتراكٌ أُوقف عند المهلة لا يُستأنف تلقائياً: يحتاج موافقة صريحة من الكافل.
  RETURN jsonb_build_object('ok', true, 'code', CASE WHEN _active THEN 'claimed_child' ELSE 'resume_needed' END,
                            'sponsorship_id', _sp, 'receipt_no', _g.receipt_no);
END $function$;

CREATE OR REPLACE FUNCTION public.guest_release_lapsed_resumes(_limit integer DEFAULT 100)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r RECORD; _n INTEGER := 0;
BEGIN
  FOR _r IN
    SELECT g.id AS guest_id, s.id AS sponsorship_id, s.sponsor_id
      FROM public.guest_supports g
      JOIN public.sponsorships s ON s.id = g.sponsorship_id
      JOIN public.orphans o ON o.id = s.orphan_id
     WHERE g.kind = 'child_monthly' AND g.status = 'claimed'
       AND g.reserved_until IS NOT NULL AND g.reserved_until <= now()
       AND s.status = 'paused' AND s.provider_subscription_id IS NULL AND s.paused_until IS NULL
     ORDER BY g.reserved_until
     LIMIT GREATEST(_limit, 0)
     FOR NO KEY UPDATE OF o, s, g SKIP LOCKED
  LOOP
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = now(), end_reason = COALESCE(end_reason, 'not_resumed')
     WHERE id = _r.sponsorship_id;
    UPDATE public.guest_supports SET reserved_until = NULL, updated_at = now() WHERE id = _r.guest_id;
    PERFORM public.notify(_r.sponsor_id, 'other', 'انتهت مدّة حفظ الطفل لك',
      -- ولا يُقال إن الطفل عاد متاحاً ولا أين يذهب شهرُه: قد يكون ملفّه موقوفاً، والسطر واحدٌ للجميع.
      'لم تُستأنف الكفالة الشهرية قبل نهاية المدّة فانتهت. ما دفعته مسجَّلٌ في «أثري».',
      '/dashboard', 'sponsorship_not_resumed', _r.sponsorship_id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $function$;

