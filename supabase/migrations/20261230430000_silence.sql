-- =====================================================================
-- ما لا يُقال لأحد، وضيفٌ يحفظ طفله (مسار «الصمت»)
-- =====================================================================
-- هجرةٌ واحدة بعد 20261230301000، وما قبلها مجمّد: كلّ دالّةٍ هنا أُخذت من القاعدة المبنيّة لا من ملفّها.

-- ---------------------------------------------------------------------
-- ١) ضيفٌ دفع أوّل شهرٍ وطفله ما زال محفوظاً له: يربطه بحسابه فيجده، مهما كان على ملفّه ساعةَ الربط.
-- الجواب والحروف واحدة، على الملفّ شيءٌ أم لا. ومن ربط في مهلته بقي له اشتراكه: كفالةٌ كغيرها منذ تلك اللحظة، والتجميد
-- والحجز يوقفان خصمها كما يوقفان خصم أيّ كافل (`transfer_charge_stop_tick`)، والتعارض والتنبيه لا يوقفانه. ومن ربط بعد
-- المهلة وقد أُلغي اشتراكه: كفالةٌ تنتظر متابعته إلى نهاية الحجز (`claimed_late`). ولا يصير شهرُه دعماً عامّاً إلا إذا
-- انقضى الحجز، أو غادر الطفل، أو سبقه إليه غيرُه.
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

-- مالُه موجود وليس مالاً جديداً: لا يُسأل عمّا على ملفّ الطفل، ولا يسقط الربط بما يُكتب عليه في اللحظة نفسها.
CREATE OR REPLACE FUNCTION public.claim_guest_support_core(_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _j JSONB;
BEGIN
  PERFORM set_config('kahatayn.claim_under_hold', COALESCE((SELECT g.orphan_id::text FROM public.guest_supports g
    JOIN public.guest_claim_tokens t ON t.guest_support_id = g.id WHERE t.token_hash = _token_hash), ''), true);
  _j := public.claim_guest_support_core_open(_token_hash);
  PERFORM set_config('kahatayn.claim_under_hold', '', true);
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

  -- هل ما زال الطفل محجوزاً لهذا الضيف؟ ملفٌّ أُعيد إلى المراجعة ما زال له، ومن غادر أو كفله غيره لا. ومن أعطى مرّةً لا
  -- يأخذ مكاناً (`child_others`)، وطلبُه الشهريّ الذي لم يُدفع يطويه إدراجُ كفالته (`block_sponsorship_guest_reserved`).
  _live := COALESCE(_g.reserved_until > now(), false)
           AND EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _g.orphan_id AND o.status <> 'archived')
           AND public.child_others(_g.orphan_id, ARRAY['g:' || _g.id, 'd:' || _g.ip_hash], true) = 0;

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
         -- المتأخّرة لا تحمل الاشتراك الذي أُلغي: لا تحصيل عليها دون اشتراكٍ جديد بموافقة صريحة.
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
         -- المتأخّرة: الطفل محفوظٌ لها حتى `reserved_until` ثم يُفكّ (`guest_release_lapsed_resumes`).
         reserved_until = CASE WHEN _active THEN NULL ELSE reserved_until END,
         sub_stop_state = CASE WHEN _active OR provider_subscription_id IS NULL
                                    OR COALESCE(subscription_status, 'active') = 'canceled'
                                    OR sub_stop_state = 'done' THEN sub_stop_state ELSE 'pending' END
   WHERE id = _g.id;
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
  IF _active THEN
    PERFORM public.notify(_uid, 'other', 'رُبطت كفالتك بحساب على كهاتين',
      'تجدها وما دفعته في «أثري». إن لم تكن أنت من ربطها فتواصل معنا.', '/dashboard', 'guest_support', _g.id);
    RETURN jsonb_build_object('ok', true, 'code', 'claimed_child', 'sponsorship_id', _sp, 'receipt_no', _g.receipt_no);
  END IF;
  -- أُلغي اشتراكه عند المهلة: يُقال له ما حدث، وإلى متى يُحفظ له الطفل، وأين يتابع. ولا يُلام إن لم تُتابَع: قد يكون المانع منّا.
  PERFORM public.notify(_uid, 'other', 'رُبطت كفالتك، وخصمها الشهري متوقّف',
    'الطفل محفوظ لك حتى ' || public.notice_day(public.cc_local_day(_g.reserved_until))
      || '، وتتابعها من «أثري» قبل ذلك. وإن لم تُتابَع انتهت. إن تعذّرت المتابعة أو لم تكن أنت من ربطها فتواصل معنا.', '/dashboard', 'guest_claim_late', _g.id);
  RETURN jsonb_build_object('ok', true, 'code', 'resume_needed', 'sponsorship_id', _sp, 'receipt_no', _g.receipt_no);
END $function$;

-- كفالةٌ رُبطت بعد مهلتها وقد أُلغي اشتراكها: سطرٌ لها، ولا شيء لغيرها. الحكم كلّه هنا، ومنه وحده يقرأ صاحبُها موعدَه
-- (`my_giving_state`)، وتُفتح صفحة دفعها (`startCheckout`)، ويُعرف أن رفض بطاقته ليس شهراً متعثّراً، وتنتهي مدّتها.
-- `continue_by`: آخر يومٍ تُتابَع فيه، ما دام الحجز قائماً أو له صفحةُ بطاقةٍ مفتوحة ما زالت تقبل منه. فارغٌ حين مضى،
--   وحين طُلب إنهاؤها، وحين وصل ماله بغير عملتها وما زلنا نراجعه: لا يُطلب منه أن يدفع ثانيةً. `agreed`: مبلغها وعملتها ما زالا ما دفعه ضيفاً. `payer_country`: الدولة التي دفع منها يومها.
--   `last_day`: انقضى الحجز، أو مدّته صفحةٌ مفتوحة إلى ما بعده: يومُه معلّقٌ بها، فلا يُغلقها تعديلُ المبلغ (`sponsor_change_amount`).
CREATE FUNCTION public.claimed_late(_sponsorship UUID) RETURNS TABLE (continue_by date, agreed boolean, payer_country text, last_day boolean)
LANGUAGE sql STABLE SECURITY DEFINER ROWS 1 SET search_path = public AS $fn$
  SELECT CASE WHEN s.cancel_requested_at IS NULL AND s.cancel_effective_at IS NULL AND u.at > now()
                    AND NOT EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = s.id AND m.kind = 'currency_mismatch' AND m.status = 'open')
              THEN public.cc_local_day(u.at) END,
         COALESCE(s.charge_amount, s.amount) = g.paid_amount AND COALESCE(s.charge_currency, s.currency) = g.paid_currency, g.payer_country,
         g.reserved_until <= now() OR u.at > g.reserved_until
    FROM public.sponsorships s JOIN public.guest_supports g ON g.sponsorship_id = s.id
   CROSS JOIN LATERAL (SELECT GREATEST(g.reserved_until, (SELECT max(p.created_at) + public.child_hold_for('card') FROM public.sponsorship_payments p
           WHERE p.sponsorship_id = s.id AND p.status = 'pending')) AS at) u
   WHERE s.id = _sponsorship AND s.status = 'paused' AND s.provider_subscription_id IS NULL AND s.paused_until IS NULL
     AND g.kind = 'child_monthly' AND g.status = 'claimed' AND g.reserved_until IS NOT NULL
$fn$;
REVOKE ALL ON FUNCTION public.claimed_late(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claimed_late(UUID) TO service_role;

-- وموعدُها في حال عطائه، ويومُها الأخير، كلٌّ في مفتاحٍ وحده: `charge` كما كان لمن يقرؤه.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.my_giving_state()'::regprocedure);
  _old TEXT := $a$public.no_more_charges(s.id, 'stopped') <> '' THEN 'stopped' ELSE 'on' END)$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: my_giving_state'; END IF;
  EXECUTE replace(_def, _old, _old || $b$
             || COALESCE((SELECT jsonb_strip_nulls(jsonb_build_object('continue_by', l.continue_by, 'last_day', NULLIF(l.last_day, false))) FROM public.claimed_late(s.id) l), '{}'::jsonb)$b$);
END $patch$;
-- وتُقرأ مع كلّ عودةٍ إلى الصفحة لكفالةٍ أو اثنتين: لا يُترجم استعلامها مهما قُدّر له من صفوف (ثلثُ ثانيةٍ في كلّ قراءة).
ALTER FUNCTION public.my_giving_state() SET jit = off;

-- وتعديلُ المبلغ يُغلق صفحة الدفع المفتوحة، فلا يُقبل وموعدُه معلّقٌ بها: كان ينهي ما طلب صاحبُه أن يتابعه، أو يقرّب يومَه بلا أن يُقال له.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.sponsor_change_amount(uuid, numeric)'::regprocedure);
  _old TEXT := $a$ OR _s.cancel_effective_at IS NOT NULL THEN$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: sponsor_change_amount'; END IF;
  EXECUTE replace(_def, _old, $b$ OR _s.cancel_effective_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.claimed_late(_sponsorship) l WHERE l.last_day) THEN$b$);
END $patch$;

-- وشهرٌ ليس فيه إلا صفحةٌ أغلقناها نحن أو انقضت: لم يُدفع، ولم تُرفض فيه بطاقة. يُقال آخرُ ما وقع غيرها إن كان، ورفضُ البطاقة
-- يبقى رفضاً. وبصمةُ الإيصال مما كانت تُحسب منه: إيصالٌ صدر لا يتغيّر رقمُه. والأسبابُ نفسها `CLOSED` في payment-return.ts.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.sponsorship_ledger(uuid)'::regprocedure);
  _old TEXT := $a$           'payments', public.month_payments(_s.id, m.month),
$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: sponsorship_ledger'; END IF;
  EXECUTE replace(_def, _old, _old || $b$           'payment_status', CASE WHEN m.payment_status IS DISTINCT FROM 'failed' THEN m.payment_status ELSE (
              SELECT q.status FROM (
                SELECT p.status::text AS status, p.created_at FROM public.sponsorship_payments p
                 WHERE p.sponsorship_id = _s.id AND to_char(COALESCE(p.period_start, p.paid_at::date, p.created_at::date), 'YYYY-MM') = m.month
                   AND NOT (p.status = 'failed' AND COALESCE(p.failure_reason, '') IN ('sponsorship_cancelled', 'child_exit', 'child_taken', 'replaced',
                              'request_ended', 'paid_another_way', 'amount_changed', 'checkout_expired'))
                UNION ALL SELECT _g.status, _g.created_at WHERE to_char(_gm, 'YYYY-MM') = m.month) q
               ORDER BY q.created_at DESC LIMIT 1) END,
$b$);
END $patch$;

-- وبطاقةٌ رُفضت في صفحة متابعتها: لا شهرَ متعثّراً ولا بطاقةَ تُحدَّث، فلم تعد جاريةً بعد. يعيد المحاولة من الصفحة نفسها.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'record_provider_failure'));
  _old TEXT := $a$  IF public.sponsorship_ended_at(_s, now()) THEN
$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: record_provider_failure'; END IF;
  EXECUTE replace(_def, _old, $b$  IF public.sponsorship_ended_at(_s, now()) OR EXISTS (SELECT 1 FROM public.claimed_late(_s.id)) THEN
$b$);
END $patch$;

-- وخصمٌ وصل بعد موعد إنهائها وقبل أن يمرّ المُطابِق ينهيها في مكانه: فتُغلق صفحاتُها معها كما يغلقها، ولا تبقى صفحةٌ دُفعت «قيد التأكيد».
-- وأوّلُ خصمٍ يعيدها جارية، من صفحةٍ فُتحت قبل أن يتغيّر المبلغ أو معه في نافذةٍ أخرى: ما رآه ودفعه، وما يُخصم كلّ شهر، هو مبلغُها، كما
-- يكون لطلبٍ لم يبدأ (`request_as_paid`). وأوّلُه ما لم تسبقه دفعةٌ لها: شهرُها الأوّل دُفع ضيفاً.
DO $patch$
DECLARE _x RECORD; _def TEXT := pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'record_provider_charge'));
BEGIN
  FOR _x IN SELECT * FROM (VALUES
    ($a$        IF _taken THEN PERFORM public.close_pending_payments(_s.id, 'child_taken'); END IF;$a$,
     $b$        PERFORM public.close_pending_payments(_s.id, CASE WHEN _taken THEN 'child_taken' ELSE 'sponsorship_cancelled' END);$b$),
    ($a$  -- التحصيل على كفالةٍ منتهية أو بعملةٍ مخالفة لا يُقيَّد: يُرفع للإدارة.$a$,
     $b$  IF _s.started_at IS NOT NULL AND _s.charge_amount IS NULL AND _amt <> _s.amount AND NOT _other AND NOT public.sponsorship_ended_at(_s, _at)
     AND EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id AND p.provider = _provider AND p.amount = _amt AND p.currency = _cur)
     AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id AND p.status IN ('paid', 'refunded', 'disputed')) THEN
    UPDATE public.sponsorships s SET amount = _amt, excess_at_creation = GREATEST(_amt - o.monthly_need, 0), exceeds_gap = _amt > o.monthly_need
      FROM public.orphans o WHERE s.id = _s.id AND o.id = s.orphan_id RETURNING s.* INTO _s;
    _exp_amt := _amt;
  END IF;
  -- التحصيل على كفالةٍ منتهية أو بعملةٍ مخالفة لا يُقيَّد: يُرفع للإدارة.$b$)) v(old, new) LOOP
    IF length(_def) - length(replace(_def, _x.old, '')) <> length(_x.old) THEN RAISE EXCEPTION 'patch failed: record_provider_charge %', left(_x.old, 60); END IF;
    _def := replace(_def, _x.old, _x.new);
  END LOOP;
  EXECUTE _def;
END $patch$;

-- اشتراكٌ جديد وصل على كفالة، من أيّ طريقٍ كتبه. طُلب إنهاؤها أو انتهت: يُطلب إلغاؤه لدى المزوّد فوراً، وما دُفع به شهرٌ
-- كغيره. وإلا فقد عادت جارية، ولو سبق خبرُ الاشتراك خبرَ خصمه فقيل للخصم إنه قديم.
CREATE FUNCTION public.new_subscription_follows() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.status IN ('cancelled', 'completed') OR NEW.cancel_requested_at IS NOT NULL OR NEW.cancel_effective_at IS NOT NULL THEN
    NEW.provider_cancel_state := 'pending'; NEW.provider_cancel_mode := 'immediate';
    NEW.provider_cancel_error := NULL; NEW.provider_cancel_attempts := 0;
  ELSIF NEW.status = 'paused' AND OLD.provider_subscription_id IS NULL AND NEW.paused_until IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.sponsorship_billing b WHERE b.sponsorship_id = NEW.id AND b.provider_status = 'paused') THEN
    NEW.status := 'active';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.new_subscription_follows() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_new_subscription_follows BEFORE UPDATE OF provider_subscription_id ON public.sponsorships FOR EACH ROW
  WHEN (NEW.provider_subscription_id IS NOT NULL AND NEW.provider_subscription_id IS DISTINCT FROM OLD.provider_subscription_id)
  EXECUTE FUNCTION public.new_subscription_follows();

-- «ولن يُخصم منك شيء»: لا تُقال واشتراكُ الكفالة ما زال ينتظر إلغاءً لم يؤكّده المزوّد، إلا ساعةَ يُطلب الإلغاء.
CREATE OR REPLACE FUNCTION public.no_more_charges(_sponsorship uuid, _say text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.money_issues
                            WHERE sponsorship_id = _sponsorship AND kind = 'second_subscription' AND status = 'open')
                OR EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _sponsorship AND s.provider_subscription_id IS NOT NULL
                            AND (s.provider_cancel_state = 'failed' OR (s.provider_cancel_state = 'pending' AND s.provider_cancel_mode = 'immediate'))
                            AND COALESCE(s.cancel_requested_at, s.ended_at) < now())
              THEN '' ELSE _say END;
$function$;

-- وخصمٌ ثانٍ على بطاقته بعد أن ربط: يُقال لحسابه السطر الذي يُقال لكلّ خصمٍ بالخطأ، إلا أن يكون قد رُدّ قبل أن يصل خبرُه.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'guest_extra_charge'));
  _old TEXT := $a$    PERFORM public.apply_early_refunds(_g.sponsorship_id, _provider, _ref);
$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: guest_extra_charge'; END IF;
  EXECUTE replace(_def, _old, _old || $b$    IF _g.claimed_by IS NOT NULL AND EXISTS (SELECT 1 FROM public.money_issues WHERE id = _issue AND status = 'open') THEN
      IF _g.sponsorship_id IS NOT NULL THEN
        PERFORM public.charge_mistake_notice(_g.sponsorship_id, COALESCE(_amount, _g.paid_amount), COALESCE(NULLIF(_currency, ''), _g.paid_currency), COALESCE(_at, now()), NULL);
      ELSE
        PERFORM public.notify(_g.claimed_by, 'other', 'خُصم من بطاقتك بالخطأ',
          'خُصم ' || public.notice_amount(COALESCE(_amount, _g.paid_amount), COALESCE(NULLIF(_currency, ''), _g.paid_currency)) || ' من بطاقتك'
            || CASE WHEN _at < now() - interval '3 days' THEN ' في ' || public.notice_month(public.cc_local_day(_at)) ELSE '' END
            || '، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك.', '/dashboard', 'guest_charge_mistake', _guest);
      END IF;
    END IF;
$b$);
END $patch$;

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
     WHERE g.kind = 'child_monthly' AND g.status = 'claimed' AND g.reserved_until <= now()
       AND EXISTS (SELECT 1 FROM public.claimed_late(s.id) l WHERE l.continue_by IS NULL)
       -- ولا تنتهي وماله عندنا نراجعه: بغير عملتها وصل، وما قيل له إلا ألا يدفع ثانيةً.
       AND NOT EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = s.id AND m.kind = 'currency_mismatch' AND m.status = 'open')
     ORDER BY g.reserved_until
     LIMIT GREATEST(_limit, 0)
     FOR NO KEY UPDATE OF o, s, g SKIP LOCKED
  LOOP
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = now(), end_reason = COALESCE(end_reason, 'not_resumed')
     WHERE id = _r.sponsorship_id;
    PERFORM public.close_pending_payments(_r.sponsorship_id, 'sponsorship_cancelled');
    UPDATE public.guest_supports SET reserved_until = NULL, updated_at = now() WHERE id = _r.guest_id;
    PERFORM public.notify(_r.sponsor_id, 'other', 'انتهت مدّة حفظ الطفل لك',
      -- ولا يُقال إن الطفل عاد متاحاً ولا أين يذهب شهرُه، ولا إن صاحبها لم يتابعها: قد يكون ملفّه موقوفاً، والسطر واحدٌ للجميع.
      'انقضت المدّة ولم يعد الخصم الشهري، فانتهت الكفالة. ما دفعته مسجَّلٌ في «أثري». وإن كان لك سؤالٌ فراسلنا.',
      '/dashboard', 'sponsorship_not_resumed', _r.sponsorship_id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $function$;

-- ---------------------------------------------------------------------
-- ٢) طفلٌ على ملفّه إيقافُ مراجعةٍ أو حماية لا يخرج إلا وموافقةُ مسؤول حمايةٍ قائم بين موافقاته.
-- يُسأل عند الموافقة، ويُسأل ثانيةً لحظة الخروج من أيّ طريق: قد يُجمَّد الملفّ أو يُنهى تكليف المسؤول بعدها.
-- ولا يُحكم به إلا على من يملك الإخراج أصلاً: صاحب الجهة والوليّ يقرآن رفضهما المعتاد، جُمّد الملفّ أم لا.
-- ---------------------------------------------------------------------
CREATE FUNCTION public.exit_needs_officer(_orphan UUID, _approvals UUID[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = _orphan AND z.reason_code <> 'documents')
     AND NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_officers o JOIN public.user_roles r ON r.user_id = o.user_id AND r.role = 'admin'
                      WHERE o.user_id = ANY (_approvals) AND o.revoked_at IS NULL)
$fn$;

CREATE FUNCTION public.guard_child_exit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT (public.is_admin() OR public.request_is_service()) THEN RETURN NEW; END IF;
  -- تجميدٌ يُكتب الآن في معاملةٍ أخرى يُنتظر: لا يخرج الطفل من بين يديه.
  PERFORM 1 FROM public.orphans WHERE id = OLD.id FOR UPDATE;
  -- المقفول يخرج بطلبٍ وموافقاته في طلبه، وغيره يخرجه مديرٌ بيده: هو صاحب الموافقة.
  IF public.exit_needs_officer(OLD.id, CASE WHEN public.unlock_context_allows(OLD.id, 'archive')
       THEN (SELECT r.approvals FROM public.unlock_requests r WHERE r.id::text = current_setting('kahatayn.unlock', true))
       ELSE ARRAY[auth.uid()] END) THEN
    RAISE EXCEPTION 'exit_needs_officer' USING ERRCODE = '42501', HINT = 'الملفّ قيد المراجعة، وخروج الطفل يحتاج موافقة مسؤول الحماية.';
  END IF;
  RETURN NEW;
END $fn$;
-- بعد `guard_locked_orphan`: المقفول يقول «مقفول» كما كان، جُمّد أم لا.
CREATE TRIGGER trg_guard_child_exit BEFORE UPDATE OF status ON public.orphans FOR EACH ROW
  WHEN (NEW.status = 'archived' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.guard_child_exit();
REVOKE ALL ON FUNCTION public.exit_needs_officer(UUID, UUID[]), public.guard_child_exit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_unlock(_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.unlock_requests; _me UUID := auth.uid(); _wait BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF public.approver_needs_mfa(NULL) THEN RETURN public.mfa_refusal('unlock_approve', NULL, jsonb_build_object('request', _request)); END IF;
  SELECT * INTO _r FROM public.unlock_requests WHERE id = _request FOR UPDATE;
  IF _r.id IS NULL OR _r.status <> 'pending' THEN RAISE EXCEPTION 'request_not_pending'; END IF;
  IF _r.requested_by = _me THEN
    RETURN public.four_eyes_refusal('unlock_approve', _r.orphan_id, jsonb_build_object('request', _request));
  END IF;
  IF _me = ANY (_r.approvals) THEN RAISE EXCEPTION 'already_approved'; END IF;
  _r.approvals := _r.approvals || _me;
  -- اكتمل العدد وليس فيهم مسؤول حماية: يبقى الطلب مفتوحاً له.
  _wait := cardinality(_r.approvals) >= public.unlock_quorum() AND _r.op IN ('archive', 'rowad_delete')
           AND public.exit_needs_officer(_r.orphan_id, _r.approvals);
  IF cardinality(_r.approvals) >= public.unlock_quorum() AND NOT _wait THEN
    UPDATE public.unlock_requests SET approvals = _r.approvals, status = 'approved',
           approved_at = now(), expires_at = now() + interval '15 minutes'
     WHERE id = _request;
  ELSE
    UPDATE public.unlock_requests SET approvals = _r.approvals WHERE id = _request;
  END IF;
  PERFORM public.log_integrity('unlock_approved', _r.orphan_id,
    jsonb_build_object('request', _request, 'approvals', cardinality(_r.approvals)));
  RETURN jsonb_build_object('ok', true, 'approvals', cardinality(_r.approvals), 'quorum', public.unlock_quorum())
         || CASE WHEN _wait THEN jsonb_build_object('needs_officer', true) ELSE '{}'::jsonb END;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_apply_unlock(_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.unlock_requests; _before JSONB; _after JSONB; _k TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF public.approver_needs_mfa(NULL) THEN RETURN public.mfa_refusal('unlock_apply', NULL, jsonb_build_object('request', _request)); END IF;
  SELECT * INTO _r FROM public.unlock_requests WHERE id = _request FOR UPDATE;
  IF _r.id IS NULL OR _r.status <> 'approved' THEN RAISE EXCEPTION 'request_not_approved'; END IF;
  IF _r.expires_at <= now() THEN
    UPDATE public.unlock_requests SET status = 'expired' WHERE id = _request;
    RETURN jsonb_build_object('ok', false, 'code', 'expired');
  END IF;
  -- جُمّد الملفّ بعد الاعتماد أو انتهى تكليف المسؤول الذي وافق: يعود الطلب إلى انتظار مسؤول حماية.
  IF _r.op = 'archive' AND public.exit_needs_officer(_r.orphan_id, _r.approvals) THEN
    UPDATE public.unlock_requests SET status = 'pending', approved_at = NULL, expires_at = NULL WHERE id = _request;
    RETURN jsonb_build_object('ok', false, 'code', 'exit_needs_officer');
  END IF;
  IF _r.op NOT IN ('edit', 'archive', 'unlock') THEN RAISE EXCEPTION 'op_applies_in_operating_platform'; END IF;

  SELECT to_jsonb(o) - 'story' - 'photo_url' INTO _before FROM public.orphans o WHERE o.id = _r.orphan_id;
  PERFORM set_config('kahatayn.unlock', _request::text, true);

  IF _r.op = 'edit' THEN
    -- القيم تُحوَّل بأنواع أعمدتها عبر سجلٍّ مُعبّأ، لا بنصٍّ يُلصق في الاستعلام.
    FOR _k IN SELECT jsonb_object_keys(_r.patch) LOOP
      EXECUTE format('UPDATE public.orphans SET %1$I = (jsonb_populate_record(NULL::public.orphans, $1)).%1$I WHERE id = $2', _k)
        USING _r.patch, _r.orphan_id;
    END LOOP;
  ELSIF _r.op = 'archive' THEN
    UPDATE public.orphans SET status = 'archived' WHERE id = _r.orphan_id;
  ELSE
    DELETE FROM public.orphan_locks WHERE orphan_id = _r.orphan_id;
  END IF;

  PERFORM set_config('kahatayn.unlock', '', true);
  UPDATE public.unlock_requests SET status = 'applied', applied_at = now() WHERE id = _request;
  IF _r.discrepancy_id IS NOT NULL THEN
    UPDATE public.integrity_discrepancies SET status = 'accepted', decided_by = auth.uid(), decided_at = now()
     WHERE id = _r.discrepancy_id;
  END IF;
  SELECT to_jsonb(o) - 'story' - 'photo_url' INTO _after FROM public.orphans o WHERE o.id = _r.orphan_id;
  PERFORM public.log_integrity('unlock_applied', _r.orphan_id,
    jsonb_build_object('request', _request, 'op', _r.op,
      'changed', (SELECT COALESCE(jsonb_object_agg(k, jsonb_build_object('was', _before->k, 'now', _after->k)), '{}')
                    FROM jsonb_object_keys(_after) k WHERE _before->k IS DISTINCT FROM _after->k)));
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_grant_payload(_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.unlock_requests; _o public.orphans; _country TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _r FROM public.unlock_requests WHERE id = _request FOR UPDATE;
  IF _r.id IS NULL OR _r.status <> 'approved' OR _r.expires_at <= now() THEN
    RAISE EXCEPTION 'request_not_approved';
  END IF;
  IF _r.op NOT IN ('rowad_update', 'rowad_delete') THEN RAISE EXCEPTION 'op_not_for_operating_platform'; END IF;
  IF _r.op = 'rowad_delete' AND public.exit_needs_officer(_r.orphan_id, _r.approvals) THEN RAISE EXCEPTION 'exit_needs_officer' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _r.orphan_id;
  IF _o.external_source IS NULL OR _o.external_ref IS NULL THEN RAISE EXCEPTION 'orphan_not_linked'; END IF;
  SELECT country_code INTO _country FROM public.operating_platforms WHERE key = _o.external_source;
  UPDATE public.unlock_requests SET status = 'granted', applied_at = now() WHERE id = _request;
  PERFORM public.log_integrity('grant_issued', _r.orphan_id,
    jsonb_build_object('request', _request, 'op', _r.op, 'source', _o.external_source), _o.external_source);
  RETURN jsonb_build_object(
    'iss', 'kahatayn', 'aud', 'rowad:' || COALESCE(_country, '??'),
    'sub', 'students/' || _o.external_ref,
    'op', CASE _r.op WHEN 'rowad_delete' THEN 'delete' ELSE 'update' END,
    'fields', COALESCE((SELECT jsonb_agg(k) FROM jsonb_object_keys(_r.patch) k), '[]'::jsonb),
    'request_id', _request, 'approved_by', to_jsonb(_r.approvals),
    'exp', extract(epoch FROM _r.expires_at)::bigint,
    'jti', gen_random_uuid());
END $function$;

-- ---------------------------------------------------------------------
-- ٣) من جمّد ملفّ طفلٍ لا يُسمّى لمديرٍ عادي، ولا يُستخرج: بصمة السطر تُحسب من وقته وفاعله ومن بصمة ما قبله، والمديرون
-- معدودون، فمن يقرأ أيّ بصمةٍ ويجرّب الأسماء يعرف من جمّد قبلها. فالبصمة للمسؤول وحده، ولا يحسبها أحدٌ من الواجهة.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_integrity_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _officer BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  -- الطلبات المعتمدة التي انتهت نافذتها تظهر «منتهية» (القراءة لا تكتب).
  RETURN jsonb_build_object(
    'requests', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'orphan_id', r.orphan_id, 'orphan', o.display_name, 'code', o.code,
        'op', r.op, 'patch', r.patch, 'reason', r.reason, 'document', r.document,
        'status', CASE WHEN r.status = 'approved' AND r.expires_at <= now() THEN 'expired' ELSE r.status END,
        'approvals', cardinality(r.approvals), 'quorum', public.unlock_quorum(),
        'mine', r.requested_by = auth.uid(), 'i_approved', auth.uid() = ANY (r.approvals),
        'expires_at', r.expires_at, 'created_at', r.created_at) ORDER BY r.created_at DESC)
      FROM public.unlock_requests r JOIN public.orphans o ON o.id = r.orphan_id
     WHERE r.created_at > now() - interval '90 days'), '[]'::jsonb),
    'discrepancies', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', d.id, 'orphan_id', d.orphan_id, 'orphan', o.display_name, 'code', o.code,
        'source', d.source, 'changes', d.changes, 'created_at', d.created_at) ORDER BY d.created_at DESC)
      FROM public.integrity_discrepancies d JOIN public.orphans o ON o.id = d.orphan_id
     WHERE d.status = 'open'), '[]'::jsonb),
    'recent', COALESCE((SELECT jsonb_agg(x ORDER BY (x->>'id')::bigint DESC) FROM (
        SELECT jsonb_build_object('id', l.id, 'at', l.at, 'kind', l.kind, 'orphan_id', l.orphan_id,
               'source', l.source, 'hash', CASE WHEN _officer THEN left(l.hash, 12) END) AS x
          FROM public.integrity_log l ORDER BY l.id DESC LIMIT 30) t), '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.integrity_verify()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r public.integrity_log; _prev TEXT := 'genesis'; _n BIGINT := 0;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  FOR _r IN SELECT * FROM public.integrity_log ORDER BY id LOOP
    IF _r.prev_hash <> _prev OR _r.hash <> public.integrity_row_hash(_r.prev_hash, _r.at, _r.actor,
         _r.kind, _r.orphan_id, _r.source, _r.detail) THEN
      RETURN jsonb_build_object('ok', false, 'checked', _n, 'broken_at', _r.id);
    END IF;
    _prev := _r.hash; _n := _n + 1;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'checked', _n);
END $function$;

REVOKE ALL ON FUNCTION public.integrity_row_hash(TEXT, TIMESTAMPTZ, UUID, TEXT, UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.integrity_row_hash(TEXT, TIMESTAMPTZ, UUID, TEXT, UUID, TEXT, JSONB) TO service_role;

-- ---------------------------------------------------------------------
-- ٤) لا يُقال لمفتاحٍ خارجي إن ملفّاً مجمَّد: يُجاب كأيّ سجلّ، وما وصل يُحفظ في ملاحظات المصدر ولا يبلغ الملف
-- (golden_evaluate يقف عند التجميد)، ويُقيَّم حين يُرفع التجميد. والمدير وحده يُقال له كم ملفّاً ينتظر.
-- وعددُ التعارضات المفتوحة لا يخرج لمفتاح: تغييرٌ حرج لم يزده كان جواباً بأن الملف مجمَّد.
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_frozen_field_obs ON public.orphan_field_observations;

CREATE OR REPLACE FUNCTION public.golden_ingest_core(_role text, _source text, _country text, _records jsonb, _actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cfg public.country_data_sources; _r JSONB; _ref TEXT; _at TIMESTAMPTZ; _fields JSONB;
  _orphan UUID; _k TEXT; _v JSONB; _fa public.field_authority; _prev TIMESTAMPTZ;
  _observed INTEGER := 0; _unlinked INTEGER := 0; _skipped JSONB := '[]'::jsonb; _i INTEGER := -1;
  _touched TEXT[]; _held TEXT[] := '{}';
BEGIN
  -- من رفع الدفعة: يُقرأ في الملاحظة والتنبيه، فيُمنع أن يعتمد الشخص نفسه ما رفعه.
  PERFORM set_config('golden.actor', COALESCE(_actor::text, ''), true);
  IF _role NOT IN ('wamy', 'office') THEN RETURN jsonb_build_object('ok', false, 'code', 'role_unknown'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'country_unknown');
  END IF;
  IF jsonb_typeof(_records) <> 'array' OR jsonb_array_length(_records) = 0 OR jsonb_array_length(_records) > 2000 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'rows_invalid');
  END IF;
  IF _role = 'wamy' THEN
    _source := 'wamy';
  ELSE
    SELECT * INTO _cfg FROM public.country_data_sources WHERE country_code = _country;
    IF _cfg.office_mode IS NULL OR _cfg.office_mode = 'none' OR _cfg.office_source IS DISTINCT FROM _source THEN
      RETURN jsonb_build_object('ok', false, 'code', 'office_source_inactive');
    END IF;
  END IF;

  FOR _r IN SELECT * FROM jsonb_array_elements(_records) LOOP
    _i := _i + 1;
    _ref := NULLIF(btrim(COALESCE(_r->>'external_ref', '')), '');
    _fields := _r->'fields';
    IF jsonb_typeof(_r) <> 'object' OR _ref IS NULL OR length(_ref) > 120 OR jsonb_typeof(_fields) IS DISTINCT FROM 'object' THEN
      _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'reason', 'record_invalid');
      CONTINUE;
    END IF;
    BEGIN
      _at := COALESCE(NULLIF(_r->>'observed_at', '')::timestamptz, now());
    EXCEPTION WHEN others THEN
      _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'reason', 'observed_at_invalid');
      CONTINUE;
    END;
    IF _at > now() + interval '1 day' THEN
      _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'reason', 'observed_at_future');
      CONTINUE;
    END IF;

    SELECT orphan_id INTO _orphan FROM public.orphan_source_links WHERE source = _source AND external_ref = _ref;
    IF _orphan IS NULL THEN
      INSERT INTO public.source_link_queue AS q (role, source, external_ref, country_code, record, candidates)
      VALUES (_role, _source, _ref, _country, _r, public.golden_link_candidates(_source, _country, _fields))
      ON CONFLICT (source, external_ref) DO UPDATE SET record = EXCLUDED.record,
        candidates = EXCLUDED.candidates, country_code = EXCLUDED.country_code, updated_at = now()
        WHERE q.status = 'pending';
      _unlinked := _unlinked + 1;
      CONTINUE;
    END IF;
    IF (SELECT country_code FROM public.orphans WHERE id = _orphan) IS DISTINCT FROM _country
       AND NOT (_fields ? 'country') THEN
      _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'reason', 'country_mismatch');
      CONTINUE;
    END IF;

    IF public.orphan_frozen(_orphan) THEN
      _held := _held || _ref;
    END IF;

    _touched := '{}';
    FOR _k, _v IN SELECT * FROM jsonb_each(_fields) LOOP
      SELECT * INTO _fa FROM public.field_authority WHERE field = _k;
      IF _fa.field IS NULL THEN
        _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'field', _k, 'reason', 'field_unknown');
        CONTINUE;
      END IF;
      IF _fa.owner = 'platform' OR (_fa.owner <> _role AND _fa.verifier IS DISTINCT FROM _role) THEN
        _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'field', _k, 'reason', 'field_not_from_source');
        CONTINUE;
      END IF;
      _v := public.golden_normalize(_k, _v);
      IF _v IS NULL THEN CONTINUE; END IF;  -- الغياب ليس حذفاً
      IF NOT public.golden_valid(_k, _v) THEN
        _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'field', _k, 'reason', 'value_invalid');
        CONTINUE;
      END IF;
      SELECT observed_at INTO _prev FROM public.orphan_field_observations
       WHERE orphan_id = _orphan AND field = _k AND role = _role;
      IF _prev IS NOT NULL AND _at < _prev THEN
        _skipped := _skipped || jsonb_build_object('index', _i, 'ref', _ref, 'field', _k, 'reason', 'older_than_known');
        CONTINUE;
      END IF;
      INSERT INTO public.orphan_field_observations AS f (orphan_id, field, role, source, value, observed_at, received_at, received_by)
      VALUES (_orphan, _k, _role, _source, _v, _at, now(), _actor)
      ON CONFLICT (orphan_id, field, role) DO UPDATE SET source = EXCLUDED.source, value = EXCLUDED.value,
        observed_at = EXCLUDED.observed_at, received_at = now(), received_by = EXCLUDED.received_by;
      _observed := _observed + 1;
      _touched := _touched || _k;
    END LOOP;
    -- الدولة أوّلاً: تحدّد وضع المكتب الذي تُقيَّم به بقية الحقول.
    IF 'country' = ANY(_touched) THEN PERFORM public.golden_evaluate(_orphan, 'country'); END IF;
    FOREACH _k IN ARRAY _touched LOOP
      IF _k <> 'country' THEN PERFORM public.golden_evaluate(_orphan, _k); END IF;
    END LOOP;
  END LOOP;

  INSERT INTO public.audit_log (actor_id, action, entity, entity_id, meta)
  VALUES (_actor, 'golden_ingest', 'countries', NULL,
          jsonb_build_object('country', _country, 'role', _role, 'source', _source,
                             'records', jsonb_array_length(_records), 'observed', _observed, 'unlinked', _unlinked, 'held', cardinality(_held)));

  RETURN jsonb_build_object('ok', true, 'observed', _observed, 'unlinked', _unlinked,
    'skipped_count', jsonb_array_length(_skipped),
    'skipped', COALESCE((SELECT jsonb_agg(x) FROM (SELECT x FROM jsonb_array_elements(_skipped) x LIMIT 50) s), '[]'::jsonb),
    'open_conflicts', (SELECT count(*) FROM public.data_conflicts d JOIN public.orphans o ON o.id = d.orphan_id
                        WHERE d.status = 'open' AND o.country_code = _country))
    || CASE WHEN public.is_admin() THEN jsonb_build_object('held', cardinality(_held)) ELSE '{}'::jsonb END;
END $function$;

CREATE OR REPLACE FUNCTION public.golden_ingest(_client uuid, _country text, _records jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c public.api_clients;
BEGIN
  SELECT * INTO _c FROM public.api_clients c WHERE c.id = _client AND c.active AND c.revoked_at IS NULL;
  IF _c.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'client_not_permitted'); END IF;
  IF 'records:primary' = ANY(_c.scopes) THEN
    RETURN public.golden_ingest_core('wamy', 'wamy', _country, _records, NULL) - 'open_conflicts';
  ELSIF 'records:verify' = ANY(_c.scopes) THEN
    RETURN public.golden_ingest_core('office', _c.source, _country, _records, NULL) - 'open_conflicts';
  END IF;
  RETURN jsonb_build_object('ok', false, 'code', 'client_not_permitted');
END $function$;

CREATE OR REPLACE FUNCTION public.admin_orphan_unfreeze(_orphan uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _code TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.orphans WHERE id = _orphan FOR NO KEY UPDATE;
  SELECT reason_code INTO _code FROM public.orphan_freezes WHERE orphan_id = _orphan FOR UPDATE;
  -- الرفع قرارٌ يعيد المال إلى الملف: بعاملٍ ثانٍ كبقية القرارات.
  IF public.approver_needs_mfa(NULL) THEN
    RETURN public.mfa_refusal('orphan_unfreeze', _orphan, jsonb_build_object('code',
      CASE _code WHEN 'documents' THEN 'documents' ELSE 'review' END));
  END IF;
  IF _code IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_frozen'); END IF;
  -- المدير لا يعرف أمراجعةٌ هي أم حماية، فلا يرفع أيّاً منهما بلا مسؤول.
  IF _code <> 'documents' AND NOT public.cc_is_safeguarding_officer() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'officer_only');
  END IF;
  DELETE FROM public.orphan_freezes WHERE orphan_id = _orphan;
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
  VALUES (auth.uid(), 'unfreeze', _orphan, _code);
  PERFORM public.security_event('orphan_unfrozen', jsonb_build_object('code',
    CASE _code WHEN 'documents' THEN 'documents' ELSE 'review' END), _orphan);
  -- ما وصل والملفّ مجمَّد يُقيَّم الآن بالقواعد نفسها؛ الدولة أوّلاً كما في الاستقبال.
  PERFORM public.golden_evaluate(_orphan, f.field)
     FROM (SELECT x.field FROM public.orphan_field_observations x WHERE x.orphan_id = _orphan
            GROUP BY x.field ORDER BY x.field = 'country' DESC, x.field) f;
  RETURN jsonb_build_object('ok', true);
END $function$;

-- ---------------------------------------------------------------------
-- ٥) من له SELECT على جدولٍ يقرأ عددَه المقدَّر ولو حُجبت صفوفه، ويقرأ كم فيه من كلّ قيمة: فيعرف أنّ بلاغاً وصل، ويفرّق
-- بين تجميدٍ وحجز. وهذه جداول لا تقرؤها شاشةٌ مباشرةً، بل دوالُّها: فلا قراءة عليها أصلاً.
-- ---------------------------------------------------------------------
REVOKE SELECT ON public.safeguarding_reports, public.orphan_freezes, public.integrity_log, public.audit_log, public.data_conflicts
  FROM authenticated;
-- وجرس الإشعارات يقرأ جدوله مباشرةً، وفيه إشعارات المسؤولين عن البلاغات: لا يُحصى ما في أعمدته. وتغييرُ النوع إلى نفسه يمحو
-- ما أُحصي من قبل ولا يعيد كتابة الجدول.
ALTER TABLE public.notifications ALTER COLUMN title TYPE text, ALTER COLUMN body TYPE text, ALTER COLUMN link TYPE text, ALTER COLUMN entity TYPE text;
DO $$
DECLARE _c NAME;
BEGIN
  FOR _c IN SELECT attname FROM pg_attribute WHERE attrelid = 'public.notifications'::regclass AND attnum > 0 AND NOT attisdropped LOOP
    EXECUTE format('ALTER TABLE public.notifications ALTER COLUMN %I SET STATISTICS 0', _c);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- ٦) ساعات العمل لوقتٍ فارغ أو لا نهائي كانت تدور بلا نهاية، وينفّذها كلّ زائر. والدولة في المقاييس والتحليلات
-- رمزٌ لا اسم: orphans.country اسمٌ عربي، فكان تجميع أيّ يومٍ فيه كفالة يسقط على عمودٍ من حرفين.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cc_business_add(_start timestamp with time zone, _hours integer)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE _t TIMESTAMP := _start AT TIME ZONE 'Asia/Riyadh'; _left NUMERIC := _hours * 60;
        _end TIMESTAMP; _take NUMERIC; _dow INTEGER;
BEGIN
  IF _start IS NULL OR _hours IS NULL OR NOT isfinite(_start) THEN RETURN NULL; END IF;
  IF _hours <= 0 THEN RETURN _start; END IF;
  LOOP
    _dow := extract(dow FROM _t)::int;  -- 0 الأحد
    IF _dow BETWEEN 0 AND 4 AND _t >= date_trunc('day', _t) + INTERVAL '8 hours'
       AND _t < date_trunc('day', _t) + INTERVAL '16 hours' THEN
      _end := date_trunc('day', _t) + INTERVAL '16 hours';
      _take := LEAST(_left, extract(epoch FROM _end - _t) / 60);
      _t := _t + make_interval(secs => _take * 60);
      _left := _left - _take;
      EXIT WHEN _left <= 0;
    ELSIF _dow BETWEEN 0 AND 4 AND _t < date_trunc('day', _t) + INTERVAL '8 hours' THEN
      _t := date_trunc('day', _t) + INTERVAL '8 hours';
    ELSE
      _t := date_trunc('day', _t) + INTERVAL '1 day 8 hours';
    END IF;
  END LOOP;
  RETURN _t AT TIME ZONE 'Asia/Riyadh';
END $function$;

CREATE OR REPLACE FUNCTION public.cc_sla_due(_from timestamp with time zone, _category text, _priority text)
 RETURNS timestamp with time zone[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT CASE WHEN _category = 'safeguarding' OR _priority = 'urgent'
    THEN ARRAY[_from + make_interval(hours => h[1]), _from + make_interval(hours => h[2])]
    ELSE ARRAY[public.cc_business_add(_from, h[1]), public.cc_business_add(_from, h[2])] END
  FROM (SELECT public.cc_sla_hours(_category, _priority) AS h) s WHERE isfinite(_from)
$function$;

REVOKE ALL ON FUNCTION public.cc_business_add(TIMESTAMPTZ, INTEGER), public.cc_sla_due(TIMESTAMPTZ, TEXT, TEXT),
  public.cc_sla_hours(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_business_add(TIMESTAMPTZ, INTEGER), public.cc_sla_due(TIMESTAMPTZ, TEXT, TEXT),
  public.cc_sla_hours(TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.cc_metrics_rollup(_day date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _n INTEGER;
        _from TIMESTAMPTZ := (_day::timestamp AT TIME ZONE 'Asia/Riyadh');
        _to   TIMESTAMPTZ := ((_day + 1)::timestamp AT TIME ZONE 'Asia/Riyadh');
BEGIN
  DELETE FROM public.cc_daily_metrics WHERE day = _day;
  INSERT INTO public.cc_daily_metrics (day, country, metric, currency, value)
  SELECT _day, COALESCE(x.country, 'ZZ'), x.metric, COALESCE(x.currency, ''), sum(x.v)
  FROM (
    SELECT c.country, 'contacts_new' AS metric, NULL::text AS currency, 1::numeric AS v
      FROM public.cc_contacts c
     WHERE c.created_at >= _from AND c.created_at < _to AND c.merged_into IS NULL AND NOT public.cc_contact_protected(c.id)
    UNION ALL
    SELECT g.country_code, 'guests_paid', NULL, 1 FROM public.guest_supports g
     WHERE g.started_by IS NULL AND g.paid_at >= _from AND g.paid_at < _to
    UNION ALL
    SELECT g.country_code, 'guests_claimed', NULL, 1 FROM public.guest_supports g
     WHERE g.started_by IS NULL AND g.claimed_at >= _from AND g.claimed_at < _to
    UNION ALL
    SELECT o.country_code, 'sponsorships_started', NULL, 1
      FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE s.started_at >= _from AND s.started_at < _to
    UNION ALL
    SELECT o.country_code, 'sponsorships_ended', NULL, 1
      FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE s.ended_at >= _from AND s.ended_at < _to
    UNION ALL
    SELECT v.country, CASE m.direction WHEN 'in' THEN 'messages_in' ELSE 'messages_out' END, NULL, 1
      FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
     WHERE m.at >= _from AND m.at < _to AND m.direction IN ('in','out') AND NOT v.restricted
    UNION ALL
    SELECT t.country, 'tickets_opened', NULL, 1 FROM public.cc_tickets t
     WHERE t.created_at >= _from AND t.created_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'tickets_resolved', NULL, 1 FROM public.cc_tickets t
     WHERE t.resolved_at >= _from AND t.resolved_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'first_responses', NULL, 1 FROM public.cc_tickets t
     WHERE t.first_responded_at >= _from AND t.first_responded_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'first_response_minutes', NULL,
           round(greatest(extract(epoch FROM t.first_responded_at - t.created_at), 0) / 60.0, 2)
      FROM public.cc_tickets t
     WHERE t.first_responded_at >= _from AND t.first_responded_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT g.country_code, 'gifts_count', g.paid_currency, 1 FROM public.guest_supports g
     WHERE g.paid_at >= _from AND g.paid_at < _to AND g.paid_amount IS NOT NULL
       AND g.paid_currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT g.country_code, 'gifts_amount', g.paid_currency, g.paid_amount FROM public.guest_supports g
     WHERE g.paid_at >= _from AND g.paid_at < _to AND g.paid_amount IS NOT NULL
       AND g.paid_currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT o.country_code, 'gifts_count', p.currency, 1
      FROM public.sponsorship_payments p
      JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
     WHERE p.status = 'paid' AND p.paid_at >= _from AND p.paid_at < _to AND p.currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT o.country_code, 'gifts_amount', p.currency, p.amount
      FROM public.sponsorship_payments p
      JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
     WHERE p.status = 'paid' AND p.paid_at >= _from AND p.paid_at < _to AND p.currency ~ '^[A-Z]{3}$'
  ) x
  WHERE x.v >= 0
  GROUP BY COALESCE(x.country, 'ZZ'), x.metric, COALESCE(x.currency, '');
  GET DIAGNOSTICS _n = ROW_COUNT;
  INSERT INTO public.cc_metrics_runs (day, rolled_at) VALUES (_day, now())
  ON CONFLICT (day) DO UPDATE SET rolled_at = now();
  RETURN _n;
END $function$;

CREATE OR REPLACE FUNCTION public.cc_analytics(_country text, _days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c TEXT := NULLIF(upper(btrim(COALESCE(_country, ''))), '');
        _d INTEGER := least(greatest(COALESCE(_days, 30), 7), 365);
        _since DATE := public.cc_local_day(now()) - least(greatest(COALESCE(_days, 30), 7), 365) + 1;
        _admin BOOLEAN := public.is_admin();
        _totals JSONB; _gifts JSONB; _cohorts JSONB; _ltv JSONB; _quality JSONB; _rolled TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _c IS NOT NULL AND _c !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'bad_country' USING ERRCODE = '22023'; END IF;
  -- بلا بلد: المدير وحده. ببلد: المدير أو من يقرأ ذلك البلد.
  IF NOT (_admin OR (_c IS NOT NULL AND public.country_can(_c, 'read'))) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_object_agg(m.metric, public.cc_cell(m.v::bigint)), '{}'::jsonb) INTO _totals
    FROM (SELECT metric, sum(value) AS v FROM public.cc_daily_metrics
           WHERE day >= _since AND (_c IS NULL OR country = _c) AND currency = ''
             AND metric NOT IN ('first_response_minutes')
           GROUP BY metric) m;
  -- متوسط زمن أول رد بالدقائق، يظهر إن ظهر عدد الردود.
  _totals := _totals || jsonb_build_object('first_response_avg_minutes', (
    SELECT public.cc_cell_amount(sum(value) FILTER (WHERE metric = 'first_responses')::bigint,
             sum(value) FILTER (WHERE metric = 'first_response_minutes')
             / NULLIF(sum(value) FILTER (WHERE metric = 'first_responses'), 0))
      FROM public.cc_daily_metrics
     WHERE day >= _since AND (_c IS NULL OR country = _c)
       AND metric IN ('first_responses','first_response_minutes')));

  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', g.currency,
           'count', public.cc_cell(g.n::bigint), 'amount', public.cc_cell_amount(g.n::bigint, g.amount))
           ORDER BY g.currency), '[]'::jsonb) INTO _gifts
    FROM (SELECT currency, sum(value) FILTER (WHERE metric = 'gifts_count') AS n,
                 sum(value) FILTER (WHERE metric = 'gifts_amount') AS amount
            FROM public.cc_daily_metrics
           WHERE day >= _since AND (_c IS NULL OR country = _c) AND currency <> ''
           GROUP BY currency) g;

  -- الأفواج: الكفالات حسب شهر البدء في آخر اثني عشر شهراً، وكم بقي نشطاً بعد ١ و٣ و٦ أشهر.
  -- خانة لم يحن وقتها تحمل "pending"، والمخفية null.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'month', to_char(k.m, 'YYYY-MM'), 'size', public.cc_cell(k.size),
           'm1', CASE WHEN k.m + INTERVAL '2 months' <= now() THEN public.cc_cell(k.r1) ELSE '"pending"'::jsonb END,
           'm3', CASE WHEN k.m + INTERVAL '4 months' <= now() THEN public.cc_cell(k.r3) ELSE '"pending"'::jsonb END,
           'm6', CASE WHEN k.m + INTERVAL '7 months' <= now() THEN public.cc_cell(k.r6) ELSE '"pending"'::jsonb END)
           ORDER BY k.m), '[]'::jsonb) INTO _cohorts
    FROM (SELECT date_trunc('month', s.started_at AT TIME ZONE 'Asia/Riyadh') AS m,
                 count(*) AS size,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '1 month') AS r1,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '3 months') AS r3,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '6 months') AS r6
            FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
           WHERE s.started_at IS NOT NULL AND s.started_at >= date_trunc('month', now()) - INTERVAL '11 months'
             AND (_c IS NULL OR o.country_code = _c)
           GROUP BY 1) k;

  -- القيمة الدائمة: لكل عملة على حدة، صافي المدفوع بعد الاسترداد مقسوماً على عدد الداعمين.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', l.currency,
           'donors', public.cc_cell(l.donors), 'total', public.cc_cell_amount(l.donors, l.total),
           'per_donor', public.cc_cell_amount(l.donors, l.total / NULLIF(l.donors, 0)))
           ORDER BY l.currency), '[]'::jsonb) INTO _ltv
    FROM (SELECT y.currency, count(DISTINCT y.donor) AS donors, sum(y.net) AS total FROM (
            SELECT g.paid_currency AS currency,
                   COALESCE(l.contact_id::text, 'g:' || g.id::text) AS donor,
                   greatest(g.paid_amount - COALESCE(g.refunded_amount, 0), 0) AS net
              FROM public.guest_supports g
              LEFT JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
             WHERE g.paid_at IS NOT NULL AND g.paid_amount IS NOT NULL AND g.paid_currency ~ '^[A-Z]{3}$'
               AND (_c IS NULL OR g.country_code = _c)
            UNION ALL
            SELECT p.currency, 'u:' || p.sponsor_id::text, p.amount - LEAST(p.refunded_amount, p.amount)
              FROM public.sponsorship_payments p
              JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
             WHERE p.status = 'paid' AND p.currency ~ '^[A-Z]{3}$' AND (_c IS NULL OR o.country_code = _c)
          ) y GROUP BY y.currency) l;

  -- جودة البيانات: أعداد ما يحتاج متابعة، لا أسماء.
  _quality := jsonb_build_object(
    'contacts_without_country', CASE WHEN _c IS NULL THEN public.cc_cell((
       SELECT count(*) FROM public.cc_contacts
        WHERE country IS NULL AND merged_into IS NULL AND erased_at IS NULL AND NOT public.cc_contact_protected(id))) END,
    'members_without_confirmed_email', public.cc_cell((
       SELECT count(*) FROM public.cc_contacts
        WHERE kind = 'member' AND email_hash IS NULL AND merged_into IS NULL AND erased_at IS NULL
          AND (_c IS NULL OR country = _c))),
    'paid_guests_unlinked', public.cc_cell((
       SELECT count(*) FROM public.guest_supports g
        WHERE g.paid_at IS NOT NULL AND g.payer_email IS NOT NULL AND (_c IS NULL OR g.country_code = _c)
          AND NOT EXISTS (SELECT 1 FROM public.cc_identity_links l
                           WHERE l.type = 'guest_support' AND l.value = g.id::text))),
    'email_collisions_30d', public.cc_cell((
       SELECT count(*) FROM public.cc_audit a JOIN public.cc_contacts c ON c.id = a.contact_id
        WHERE a.action = 'email_collision' AND a.at > now() - INTERVAL '30 days'
          AND (_c IS NULL OR c.country = _c))),
    'open_tickets_over_30d', public.cc_cell((
       SELECT count(*) FROM public.cc_tickets t
        WHERE t.status IN ('open','pending','waiting_contact') AND t.category <> 'safeguarding'
          AND t.created_at < now() - INTERVAL '30 days' AND (_c IS NULL OR t.country = _c))),
    'bodies_past_retention', public.cc_cell((
       SELECT count(*) FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
        WHERE public.cc_body_due(m.id) AND (_c IS NULL OR v.country = _c))));

  IF _c IS NOT NULL THEN _quality := _quality - 'contacts_without_country'; END IF;
  SELECT max(rolled_at) INTO _rolled FROM public.cc_metrics_runs;
  PERFORM public.cc_log('analytics_view', NULL, jsonb_build_object('country', _c, 'days', _d));
  RETURN jsonb_build_object('country', _c, 'days', _d, 'since', _since, 'rolled_at', _rolled,
    'small_hidden', NOT _admin, 'totals', _totals, 'gifts', _gifts, 'cohorts', _cohorts,
    'ltv', _ltv, 'quality', _quality);
END $function$;

-- ملخّص الدعم وأشهر التقارير كانا يقرآن الاسم مكان الرمز: «بلدٌ صغير» في الأوّل لا يُعرف، فتُعرض أعداده.
DO $patch$
DECLARE _p RECORD; _def TEXT;
BEGIN
  FOR _p IN SELECT * FROM (VALUES
      ('public.admin_support_summary(integer)', 'SELECT upper(btrim(o.country)) AS cc, count(*) AS n', 'SELECT o.country_code AS cc, count(*) AS n'),
      ('public.my_office_report_months()', 'SELECT COALESCE(o.country_code, upper(btrim(o.country))) AS cc', 'SELECT o.country_code AS cc')) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_p.fn::regprocedure);
    IF length(_def) - length(replace(_def, _p.old, '')) <> length(_p.old) THEN RAISE EXCEPTION 'patch failed: %', _p.fn; END IF;
    EXECUTE replace(_def, _p.old, _p.new);
  END LOOP;
END $patch$;


-- §7) قائمةٌ تُقرأ مرّتين بترتيبٍ واحد: مرشّحون بلا اسمٍ وبريدٍ يُقنَّع سواءً يُرتَّبون بمعرّفهم.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.admin_safeguarding_candidates()'::regprocedure); _old TEXT := 'ORDER BY q.name NULLS LAST, q.mail)';
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: admin_safeguarding_candidates'; END IF;
  EXECUTE replace(_def, _old, 'ORDER BY q.name NULLS LAST, q.mail, q.id)');
END $patch$;

-- §8) اليوم والشهر في الإشعار بالكلام وبيوم الرياض. كان الإيقاف والإنهاء يكتبان «2027-01-25» بيوم UTC، والتقرير «2026-10».
CREATE OR REPLACE FUNCTION public.notice_day(_day DATE)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT extract(day FROM _day)::int || ' ' || public.notice_month(_day);
$$;
REVOKE ALL ON FUNCTION public.notice_day(DATE) FROM PUBLIC, anon, authenticated;
DO $patch$
DECLARE _p RECORD; _def TEXT;
BEGIN
  FOR _p IN SELECT * FROM (VALUES
      ('public.sponsor_cancel_sponsorship(uuid,text,text)', $a$'تنتهي الكفالة في ' || to_char(_effective AT TIME ZONE 'UTC', 'YYYY-MM-DD')$a$, $a$'تنتهي الكفالة في ' || public.notice_day(public.cc_local_day(_effective))$a$),
      ('public.sponsor_cancel_sponsorship(uuid,text,text)', $a$'تبقى الكفالة جاريةً حتى ' || to_char(_effective AT TIME ZONE 'UTC', 'YYYY-MM-DD')$a$, $a$'تبقى الكفالة جاريةً حتى ' || public.notice_day(public.cc_local_day(_effective))$a$),
      ('public.sponsor_pause_sponsorship(uuid,integer)', $a$to_char(_until AT TIME ZONE 'UTC', 'YYYY-MM-DD')$a$, $a$public.notice_day(public.cc_local_day(_until))$a$),
      ('public.review_progress_report(uuid,text,text)', $a$THEN ' ' || _period ELSE$a$, $a$THEN ' ' || public.notice_month((_period || '-01')::date) ELSE$a$)) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_p.fn::regprocedure);
    IF length(_def) - length(replace(_def, _p.old, '')) <> length(_p.old) THEN RAISE EXCEPTION 'patch failed: %', _p.fn; END IF;
    EXECUTE replace(_def, _p.old, _p.new);
  END LOOP;
END $patch$;

-- §9) من كتب من /contact وحده (عنوانه في `lead_addresses`) يُعثر عليه ببريده ويُعرض مقنّعاً، ومن فتح حساباً بعدها
-- صفّان يدلّ كلٌّ على الآخر. لا دمج. وما يُعرف من بلاغٍ وحده لا يُذكر، ولا أنّ له صفّاً، إلا للمسؤول.
CREATE FUNCTION public.cc_same_address(_id UUID)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  -- بفهارسها وحدها: البطاقة تُحسب لكلّ صفٍّ في القائمة، و`cc_family` تقرأ الجدول كلّه.
  WITH h AS (SELECT COALESCE(public.cc_user_email_hash(c.user_id), c.email_hash, (SELECT a.email_hash FROM public.lead_addresses a WHERE a.contact_id = c.id)) AS v
               FROM public.cc_contacts c WHERE c.id = _id),
  k AS (SELECT public.cc_resolve(c.id) AS id FROM h JOIN public.cc_contacts c ON c.email_hash = h.v
        UNION SELECT public.cc_resolve(a.contact_id) FROM h JOIN public.lead_addresses a ON a.email_hash = h.v)
  SELECT COALESCE(jsonb_agg(c.id ORDER BY c.id), '[]'::jsonb) FROM k JOIN public.cc_contacts c ON c.id = k.id
   WHERE c.id <> public.cc_resolve(_id) AND c.erased_at IS NULL AND public.cc_can_see(c.country) AND public.cc_contact_visible(c.id)
$$;
REVOKE ALL ON FUNCTION public.cc_same_address(UUID) FROM PUBLIC, anon, authenticated;
DO $patch$
DECLARE _p RECORD; _def TEXT;
BEGIN
  FOR _p IN SELECT * FROM (VALUES
      ('public.cc_contact_search(text,text,text,integer)', 'SELECT public.cc_resolve(x.id) FROM public.cc_contacts x WHERE x.email_hash = _hash)',
       'SELECT public.cc_resolve(x.id) FROM public.cc_contacts x WHERE x.email_hash = _hash
                               UNION ALL SELECT public.cc_resolve(l.contact_id) FROM public.lead_addresses l WHERE l.email_hash = _hash)'),
      ('public.cc_contact_card(uuid)', 'ORDER BY g.created_at DESC LIMIT 1))),',
       'ORDER BY g.created_at DESC LIMIT 1),
        (SELECT a.email FROM public.lead_addresses a WHERE a.contact_id = c.id))),
    ''same_address'', public.cc_same_address(c.id),')) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_p.fn::regprocedure);
    IF length(_def) - length(replace(_def, _p.old, '')) <> length(_p.old) THEN RAISE EXCEPTION 'patch failed: %', _p.fn; END IF;
    EXECUTE replace(_def, _p.old, _p.new);
  END LOOP;
END $patch$;

-- §10) حدُّ نموذج التواصل كان يعدّ البلاغ مع الرسائل العاديّة، فمن جرّب بريد غيره ورُدّ عرف أنّه كتب ولا يجد له المديرُ رسالة.
-- البلاغ يُعدّ وحده، بالحدّ الذي لصفحة /safeguarding (عشرةٌ في الساعة لكلّ شبكة)، ولا يُردّ بعدد ما وصل من عنوانه.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.public_contact_submit(text,text,text,text,text,text,text,integer)'::regprocedure);
  _old TEXT := $a$  IF NOT public.cc_intake_allow('form_ip', _ip_hash, 5)
     OR NOT public.cc_intake_allow('form_email', _h, 3) THEN
$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: public_contact_submit'; END IF;
  EXECUTE replace(_def, _old, $b$  -- والبلاغ يُعدّ وحده، ولا يُعدّ لبريده: ردُّه يدلّ عليه.
  IF (_category = 'safeguarding' AND NOT public.cc_intake_allow('report_ip', _ip_hash, 10))
     OR (_category <> 'safeguarding' AND (NOT public.cc_intake_allow('form_ip', _ip_hash, 5) OR NOT public.cc_intake_allow('form_email', _h, 3))) THEN
$b$);
END $patch$;
