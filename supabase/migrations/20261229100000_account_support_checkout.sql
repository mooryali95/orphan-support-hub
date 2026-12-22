-- =====================================================================
-- دفع الدعم من حسابٍ مسجَّل (التأهيل والعيني)
-- ---------------------------------------------------------------------
-- كان صاحب الحساب يسجّل تعهّداً بلا سبيلٍ إلى دفعه، والضيف وحده يدفع. الآن يدفع صاحب
-- الحساب بمسار الضيف نفسه (`guest_supports`)، ويحمل السجلّ من بدأه (`started_by`). ما دام
-- الدفع مؤكَّداً ومطابقاً يُربط بحسابه في معاملة الدفع نفسها، بلا رمزٍ ولا مطابقة بريد:
-- الحساب ثبت بجلسته حين بدأ. لا دور يُمنح، ولا بريد الدافع يُكشف.
-- =====================================================================

-- 1) من بدأ الدفع: يكتبه الخادم وحده لحظة الإنشاء (الجدول بلا سياسةٍ ولا منحٍ لعميل).
ALTER TABLE public.guest_supports
  ADD COLUMN IF NOT EXISTS started_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.guest_supports.started_by IS
  'الحساب الذي بدأ هذا الدفع بجلسته؛ يكتبه الخادم عند الإنشاء وحده.';
CREATE INDEX IF NOT EXISTS idx_guest_supports_started_by
  ON public.guest_supports (started_by) WHERE started_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_pledge
  ON public.guest_supports (pledge_id) WHERE pledge_id IS NOT NULL;

ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS guest_supports_claim_channel_check;
ALTER TABLE public.guest_supports ADD CONSTRAINT guest_supports_claim_channel_check
  CHECK (claim_channel IS NULL OR claim_channel IN ('email_otp', 'phone_otp', 'cross_email', 'account'));

-- 2) حدّ الضيف للضيف وحده؛ وصاحب الحساب بحدّ التعهّد اليوم (مليون، كما في createPledge).
CREATE OR REPLACE FUNCTION public.guest_supports_cap_check()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.started_by IS NOT NULL THEN
    IF NEW.amount > 1000000 THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  ELSIF NEW.amount > public.guest_amount_cap(NEW.currency) THEN
    RAISE EXCEPTION 'guest_amount_cap';
  END IF;
  RETURN NEW;
END $fn$;

-- التوقيع القديم يُحذف أوّلاً: توقيعان بوسائط افتراضية يجعلان نداء الضيف ملتبساً.
DROP FUNCTION public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION public.create_guest_support(
  _support_kind TEXT, _target_type TEXT, _target TEXT, _amount NUMERIC, _currency TEXT,
  _country TEXT DEFAULT NULL, _token_hash TEXT DEFAULT NULL, _ip_hash TEXT DEFAULT NULL,
  _payer_country TEXT DEFAULT NULL, _payer_country_source TEXT DEFAULT NULL,
  _account UUID DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _id UUID; _group UUID; _org UUID; _region TEXT; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _support_kind NOT IN ('qualification', 'in_kind') THEN RAISE EXCEPTION 'invalid_kind'; END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 1 THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  -- حدّ العملة نفسها يفرضه `guest_supports_cap_check` على الصفّ (وحدّ الحساب معه).
  IF _account IS NULL AND _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  IF _target_type = 'orphan' THEN
    -- كفالة طفلٍ بعينه لها مسارها (كفالةٌ مسجَّلة أو شهريّة الضيف)، لا هذا.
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
  IF NOT public.payment_currency_ok(_cur, _payer_country, _cc) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, group_id, org_id, region, country_code,
     amount, currency, recurring, ip_hash, payer_country, payer_country_source, started_by)
  VALUES ('general', _support_kind, _target_type, _group, _org, _region, _cc,
          round(_amount, 2), _cur, false, left(_ip_hash, 64),
          CASE WHEN upper(_payer_country) ~ '^[A-Z]{2}$' THEN upper(_payer_country) END,
          CASE WHEN _payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default')
               THEN _payer_country_source END,
          _account)
  RETURNING id INTO _id;

  -- الرمز يُصدر مع الجلسة ويُحفظ مجزّأً؛ لا يصلح لشيء قبل تأكيد الدفع،
  -- وصلاحيته تبدأ من الدفع (record_guest_payment).
  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_guest_support(
  TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_support(
  TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO service_role;

-- 3) الربط نفسه، مرّةً واحدة لمن طالب ومن دفع من حسابه: الدعم العامّ المدفوع يصير تعهّداً
-- باسم صاحبه بما دُفع فعلاً (المبلغ والعملة معاً)، والرموز المفتوحة تُستهلك. لا يُمنح لأحد.
CREATE FUNCTION public.guest_support_link(_guest UUID, _uid UUID, _channel TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _pledge UUID; _level TEXT; _office UUID;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF NOT FOUND OR _uid IS NULL OR _g.status <> 'paid' OR _g.claimed_by IS NOT NULL
     OR _g.paid_amount IS NULL OR _g.paid_currency IS NULL THEN
    RAISE EXCEPTION 'guest_not_linkable';
  END IF;
  -- مستوى الصندوق كما اختاره الدافع؛ مكتبٌ أُغلق بعد الدفع يعيد التعهّد إلى مستوى هدفه
  -- ولا يمنع الربط (المصدر الماليّ يبقى سجلّ الدفع بمستواه).
  _level := _g.fund_level; _office := _g.fund_office_id;
  IF _level = 'office' AND NOT EXISTS (
       SELECT 1 FROM public.offices f
        WHERE f.id = _office AND f.country_code = _g.country_code AND f.active) THEN
    _level := NULL; _office := NULL;
  END IF;

  -- المال مأخوذ: قاعدة عملة الطرق لا تُعاد عليه (استثناء `guard_pledge_currency`).
  PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, group_id, org_id, country_code, region,
     amount, currency, status, note, payer_country, fund_level, fund_office_id)
  VALUES (_uid, _g.support_kind, _g.target_type, _g.group_id, _g.org_id, _g.country_code, _g.region,
          _g.paid_amount, _g.paid_currency, 'fulfilled',
          CASE WHEN _channel = 'account' THEN 'دفعةٌ إلكترونية من الحساب، إيصال '
               ELSE 'دفعةٌ إلكترونية بلا حساب، إيصال ' END || COALESCE(_g.receipt_no, ''),
          _g.payer_country, _level, _office)
  RETURNING id INTO _pledge;
  PERFORM set_config('kahatayn.paid_guest_claim', '', true);

  UPDATE public.guest_supports
     SET status = 'claimed', claimed_by = _uid, claimed_at = now(),
         claim_channel = _channel, pledge_id = _pledge, updated_at = now()
   WHERE id = _g.id;
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
  RETURN _pledge;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_support_link(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

-- المطالبة كما هي: شروطها وأكوادها وإشعارها، والربط صار في الدالّة المشتركة.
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

  _pledge := public.guest_support_link(_g.id, _uid,
                                       CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END);

  -- إشعار الأمان: يصل البريد نفسه عبر طابور البريد.
  PERFORM public.notify(
    _uid, 'other', 'رُبط دعمك بحساب على كهاتين',
    'إن لم تكن أنت فتواصل معنا.', '/workspaces', 'guest_support', _g.id);

  -- الربط لا يمنح دوراً ولا يضيف إلى فريق دولة.
  RETURN jsonb_build_object('ok', true, 'code', 'claimed', 'pledge_id', _pledge,
                            'receipt_no', _g.receipt_no);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_guest_support_base(TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

-- 4) الدفع المؤكَّد من حساب: ربطٌ وإيصالٌ واحد إلى الحساب، أو لا شيء. أيّ تعذّرٍ يُبقي الدعم
-- مدفوعاً ورمزه صالحاً (كتلة الاستثناء)، فيصل صاحبه إيصالُ الضيف برابط المطالبة.
CREATE FUNCTION public.guest_link_started_account(_guest UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  IF NOT FOUND OR _g.kind <> 'general' OR _g.status <> 'paid' OR _g.started_by IS NULL THEN
    RETURN false;
  END IF;
  BEGIN
    -- الحساب قد يُحذف حذفاً ليّناً بين البدء والدفع: لا يُربط بحسابٍ لا يُدخَل إليه.
    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = _g.started_by AND u.deleted_at IS NULL) THEN
      RETURN false;
    END IF;
    PERFORM public.guest_support_link(_guest, _g.started_by, 'account');
    PERFORM public.notify(
      _g.started_by, 'payment_succeeded', 'وصل دعمك',
      'المبلغ: ' || to_char(_g.paid_amount, 'FM999999990.00') || ' ' || _g.paid_currency
        || '، دفعةٌ واحدة. رقم الإيصال: ' || _g.receipt_no || '. تجده في «أثري».',
      '/dashboard', 'guest_support', _guest);
    RETURN true;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'guest_link_started_account %: %', _guest, SQLERRM;
    RETURN false;
  END;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_link_started_account(UUID)
  FROM PUBLIC, anon, authenticated, service_role;

-- 5) دعمٌ مدفوعٌ مرّةً واحدة ولم يُسلَّم بعد: حالته «مكتمل» مالاً، والمكتب لم يعمل عليه بعد.
CREATE FUNCTION public.pledge_paid_undelivered(_pledge UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.support_pledges p
                   JOIN public.guest_supports g ON g.pledge_id = p.id AND g.status = 'claimed'
                  WHERE p.id = _pledge AND p.status = 'fulfilled')
     AND NOT EXISTS (SELECT 1 FROM public.pledge_deliveries d
                      WHERE d.pledge_id = _pledge AND d.stage = 'delivered')
$fn$;
REVOKE ALL ON FUNCTION public.pledge_paid_undelivered(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_paid_undelivered(UUID) TO service_role;

-- ما رُدّ من دفعة التعهّد المربوط (صفر لغيره): من يجهّزه أو يستقبله يرى ما بقي لا ما دُفع.
CREATE FUNCTION public.pledge_refunded(_pledge UUID)
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE((SELECT sum(g.refunded_amount) FROM public.guest_supports g WHERE g.pledge_id = _pledge), 0)
$fn$;
REVOKE ALL ON FUNCTION public.pledge_refunded(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_refunded(UUID) TO service_role;

-- إشعار الردّ لمن دفع من حسابه: إلى حسابه لا إلى بريد البطاقة (قد يكون لغيره)، وفي المنصّة ولو
-- كان البريد معلّقاً، مرّةً لكلّ حدث ردّ كإشعار الكفالة المسجّلة (20261228104000). ومن دفع من حسابه
-- ولم يُربط بعد (مبلغٌ مخالف في المراجعة) يُخبَر حسابه الذي بدأ به. ‏`false` لدعم الضيف وما طُولب به
-- بالرمز، ولحسابٍ حُذف حذفاً ليّناً: يبقى بريد الدافع كما كان.
CREATE FUNCTION public.account_refund_notice(_g public.guest_supports, _was NUMERIC)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _full BOOLEAN := _g.status = 'refunded'; _cur TEXT := COALESCE(_g.paid_currency, _g.currency);
  _uid UUID := CASE WHEN _g.claim_channel = 'account' THEN _g.claimed_by
                    WHEN _g.claimed_by IS NULL THEN _g.started_by END;
BEGIN
  IF _uid IS NULL OR NOT EXISTS (
       SELECT 1 FROM auth.users u WHERE u.id = _uid AND u.deleted_at IS NULL) THEN
    RETURN false;
  END IF;
  PERFORM public.notify(
    _uid, 'other',
    CASE WHEN _full THEN 'رُدّت دفعتك كاملة' ELSE 'رُدّ جزءٌ من دفعتك' END,
    'المبلغ المردود: ' || to_char(_g.refunded_amount - CASE WHEN _full THEN 0 ELSE _was END, 'FM999999990.00')
      || ' ' || _cur || '، إيصال ' || COALESCE(_g.receipt_no, '') || '. '
      -- والباقي «دعمٌ قائم» حين يكون كذلك: لا لدفعةٍ منازَعة أو تنتظر المراجعة.
      || CASE WHEN _full THEN 'انتهى هذا الدعم ولن نحصّل عنه شيئاً. '
              WHEN _g.status IN ('claimed', 'paid') THEN
                'يبقى ' || to_char(COALESCE(_g.paid_amount, _g.amount) - _g.refunded_amount, 'FM999999990.00')
                   || ' ' || _cur || ' دعماً قائماً. '
              ELSE '' END
      || 'يعود المبلغ إلى الوسيلة التي دُفع بها، بحسب مزوّد الدفع والمصرف.',
    '/dashboard', 'guest_support', _g.id);
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.account_refund_notice(public.guest_supports, NUMERIC)
  FROM PUBLIC, anon, authenticated, service_role;

-- 6) تعديلاتٌ بسطرٍ على دوالّ قائمة (الجسم الحيّ عبر pg_get_functiondef، كما في
-- 20261228109000): تبقى صلاحياتها، وما لا يطابق مرّةً واحدة بالضبط يوقف الهجرة.
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    -- الدفع: الربط قبل بريد الإيصال، فلا تصل دعوة مطالبةٍ لما رُبط.
    (1, 'public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamptz)',
     $a$  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                  WHERE n.entity = 'guest_support'$a$,
     $b$  -- بدأه حسابٌ مسجَّل: يُربط به الآن وإيصاله إشعارٌ في حسابه (guest_link_started_account).
  IF NOT public.guest_link_started_account(_guest)
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                  WHERE n.entity = 'guest_support'$b$),
    -- المكتب يرى المدفوع الذي ينتظر التسليم، ويسلّمه بمستنده.
    (2, 'public.office_open_pledges(uuid)',
     $a$WHERE p.status IN ('pending', 'active') AND$a$,
     $b$WHERE (p.status IN ('pending', 'active') OR public.pledge_paid_undelivered(p.id)) AND$b$),
    (3, 'public.office_open_pledges(uuid)',
     $a$'amount', p.amount,$a$, $b$'amount', p.amount - public.pledge_refunded(p.id), 'level', p.fund_level,$b$),
    (4, 'public.record_pledge_delivery(uuid,uuid,text,text,text)',
     $a$IF _p.status NOT IN ('active', 'pending') THEN$a$,
     $b$IF _p.status NOT IN ('active', 'pending') AND NOT public.pledge_paid_undelivered(_pledge) THEN$b$),
    (5, 'public.office_dashboard(uuid)', $a$sum(p.amount)$a$, $b$sum(p.amount - public.pledge_refunded(p.id))$b$),
    (6, 'public.office_dashboard(uuid)',
     $a$WHERE p.status IN ('pending', 'active') AND p.country_code = _o.country_code
           AND (_o.region IS NULL
                OR COALESCE(p.region, g.region, og.region, c.region) = _o.region)$a$,
     $b$WHERE (p.status IN ('pending', 'active') OR public.pledge_paid_undelivered(p.id))
           AND public.pledge_in_office(p.id, _office) AND p.fund_level IS DISTINCT FROM 'wamy_general'$b$),
    (7, 'public.org_incoming_pledges(uuid)',
     $a$'amount', p.amount,$a$, $b$'amount', p.amount - public.pledge_refunded(p.id),$b$),
    -- الردّ: لمن دفع من حسابه إشعارٌ في حسابه، ولغيره بريد الدافع بشروطه كما كان.
    (8, 'public.guest_refund_notice()',
     $a$  IF NEW.paid_at IS NULL OR NEW.payer_email IS NULL THEN RETURN NEW; END IF;$a$,
     $b$  IF NEW.paid_at IS NULL THEN RETURN NEW; END IF;
  IF public.account_refund_notice(NEW, OLD.refunded_amount) THEN RETURN NEW; END IF;
  IF NEW.payer_email IS NULL THEN RETURN NEW; END IF;$b$),
    -- الدعم المدفوع المربوط صفّان لمالٍ واحد: مصدره سجلّ الدفع (المبلغ ناقص المردود)، لا
    -- التعهّد المرآة، فلا يُحسب مرّتين ولا يُصرف مرّتين.
    (9, 'public.admin_fund_sources(text)',
     $a$WHERE p.country_code = _country AND p.status IN ('active', 'fulfilled')$a$,
     $b$WHERE p.country_code = _country AND p.status IN ('active', 'fulfilled')
               AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id)$b$),
    (10, 'public.fund_allocation_report(text)',
     $a$FROM public.support_pledges p WHERE p.status IN ('active', 'fulfilled')$a$,
     $b$FROM public.support_pledges p WHERE p.status IN ('active', 'fulfilled')
             AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id)$b$),
    (11, 'public.fund_source_scope(text,uuid)',
     $a$'available', p.amount, 'live', p.status IN ('active', 'fulfilled'))$a$,
     $b$'available', p.amount, 'live', p.status IN ('active', 'fulfilled')
               AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id))$b$),
    -- وما صُرف من التعهّد المرآة قبل هذه الهجرة محسوبٌ على سجلّ دفعه، فلا يُصرف المال ثانيةً.
    (12, 'public.fund_source_scope(text,uuid)',
     $a$'available', g.amount - g.refunded_amount,$a$,
     $b$'available', g.amount - g.refunded_amount - COALESCE((SELECT sum(a.amount)
               FROM public.fund_allocations a WHERE a.source_kind = 'pledge' AND a.source_id = g.pledge_id
                AND a.voided_at IS NULL), 0),$b$),
    -- حجزُ طفلٍ انقضى فصار دعماً لبلده (claimed_general): نطاقه نطاق تعهّده كما قيل لصاحبه، لا الطفل.
    (13, 'public.fund_source_scope(text,uuid)',
     $a$'level', COALESCE(g.fund_level, public.fund_level_of_target(g.target_type)),$a$,
     $b$'level', COALESCE(p.fund_level, g.fund_level, public.fund_level_of_target(g.target_type)),$b$),
    (14, 'public.fund_source_scope(text,uuid)',
     $a$'orphan', g.orphan_id,$a$, $b$'orphan', CASE WHEN p.id IS NULL THEN g.orphan_id END,$b$),
    (15, 'public.fund_source_scope(text,uuid)',
     $a$FROM public.guest_supports g WHERE g.id = _id;$a$,
     $b$FROM public.guest_supports g
      LEFT JOIN public.support_pledges p ON p.id = g.pledge_id AND g.kind = 'child_monthly'
     WHERE g.id = _id;$b$),
    -- مرجع التعهّد المرآة في كشف المكتب يعود إلى سجلّ دفعه.
    (16, 'public.fund_import_resolve(text)',
     $a$  RETURN _hits->0;$a$,
     $b$  RETURN COALESCE((SELECT jsonb_build_object('kind', 'guest_support', 'id', m.id)
                     FROM public.guest_supports m
                    WHERE _hits->0->>'kind' = 'pledge' AND m.pledge_id = (_hits->0->>'id')::uuid
                    ORDER BY m.created_at LIMIT 1), _hits->0);$b$),
    -- الكتالوج يقول أيّ دولةٍ يُحصَّل لها الآن، فلا تعرض الورقة دفعاً يُرفض بعد الضغط.
    (17, 'public.support_catalog(text)',
     $a$SELECT code, name_ar FROM public.countries$a$,
     $b$SELECT code, name_ar, status = 'active' AS payable FROM public.countries$b$),
    (18, 'public.support_catalog(text)',
     $a$jsonb_build_object('code', code, 'name', name_ar)$a$,
     $b$jsonb_build_object('code', code, 'name', name_ar, 'payable', payable)$b$),
    -- ما خُصّ به مكتبٌ لذلك المكتب وحده (ولو كان له نطاق منطقة)، و«عامّ بتقدير الندوة» دولته للتسوية
    -- وحدها: يسلّمه المشرف لا أيّ مكتب. تقرؤه الطابور والتسليم ولوحة المكتب.
    (19, 'public.pledge_in_office(uuid,uuid)',
     $a$AND (f.region IS NULL OR COALESCE(p.region, g.region, og.region, c.region, o.region) = f.region)$a$,
     $b$AND CASE p.fund_level WHEN 'office' THEN p.fund_office_id = f.id
                WHEN 'wamy_general' THEN public.is_admin()
                ELSE f.region IS NULL OR COALESCE(p.region, g.region, og.region, c.region, o.region) = f.region END$b$),
    -- منازعةٌ سبقت النجاح ثم كُسبت: الدفعة صارت مدفوعةً الآن، فتُربط بمن بدأها وإيصالها في حسابه.
    (20, 'public.mark_guest_payment_base(uuid,text,numeric)',
     $a$       WHERE guest_support_id = _guest AND expires_at > now();$a$,
     $b$       WHERE guest_support_id = _guest AND expires_at > now();
      IF public.guest_link_started_account(_guest) THEN _back := 'claimed'; END IF;$b$),
    -- الصرف تحت نوع الدعم كما يراه صاحبه: نوع تعهّده المربوط (حجزٌ انقضى صار تأهيلاً لبلده).
    (21, 'public.my_fund_allocations()',
     $a$SELECT 'guest_support', g.id, g.support_kind FROM$a$,
     $b$SELECT 'guest_support', g.id, COALESCE((SELECT m.kind FROM public.support_pledges m
                                                   WHERE m.id = g.pledge_id), g.support_kind) FROM$b$),
    -- مسوّدةٌ سُجّلت على التعهّد المرآة قبل هذه الهجرة: مصدرها انتقل إلى سجلّ دفعه، لا أنّه لم يُدفع.
    (22, 'public.admin_fund_allocation_approve(uuid,text)',
     $a$RETURN jsonb_build_object('ok', false, 'code', 'source_not_live');$a$,
     $b$RETURN jsonb_build_object('ok', false, 'code', CASE WHEN _a.source_kind = 'pledge' AND EXISTS (
        SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = _a.source_id AND m.status IN ('paid', 'claimed'))
      THEN 'source_moved' ELSE 'source_not_live' END);$b$),
    -- وأوّل صرفٍ أُعلن منه قبل الانتقال هو الأوّل: لا إشعار «أوّل» ثانٍ للمال نفسه.
    (23, 'public.fund_allocation_notify_first()',
     $a$  IF _contact IS NULL THEN RETURN NEW; END IF;$a$,
     $b$  IF _contact IS NULL OR (NEW.source_kind = 'guest_support' AND EXISTS (
       SELECT 1 FROM public.notifications n JOIN public.guest_supports g ON g.id = NEW.source_id
        WHERE n.contact_id = _contact AND n.dedupe_key = 'fund_first:pledge:' || g.pledge_id)) THEN
    RETURN NEW;
  END IF;$b$),
    -- بريد بطاقة من دفع من حسابه لم يثبت أنّه له: محو صاحب الحساب لا يوقف بريد غيره.
    (24, 'public.cc_contact_hashes(uuid)',
     $a$WHERE l.contact_id = _id) x$a$,
     $b$WHERE l.contact_id = _id AND g.claim_channel IS DISTINCT FROM 'account') x$b$),
    -- ومحو صاحب البريد يزيله من كلّ دفعةٍ حملته، ولو كانت في جهة غيره.
    (25, 'public.cc_dsr_erase(uuid,text,boolean)',
     $a$    FROM public.cc_identity_links l
   WHERE l.type = 'guest_support' AND l.value = g.id::text AND l.contact_id = _id
     AND (g.payer_email IS NOT NULL OR g.payer_phone_e164 IS NOT NULL);$a$,
     $b$   WHERE (g.payer_email IS NOT NULL OR g.payer_phone_e164 IS NOT NULL)
     AND (public.cc_email_hash(g.payer_email) = ANY (_hashes)
          OR EXISTS (SELECT 1 FROM public.cc_identity_links l
                      WHERE l.type = 'guest_support' AND l.value = g.id::text AND l.contact_id = _id));$b$),
    -- مقاييس الضيوف للضيوف: من دفع من حسابه ليس ضيفاً، ومبلغه باقٍ في العطاء (gifts).
    (26, 'public.cc_metrics_rollup(date)',
     $a$'guests_paid', NULL, 1 FROM public.guest_supports g
     WHERE $a$,
     $b$'guests_paid', NULL, 1 FROM public.guest_supports g
     WHERE g.started_by IS NULL AND $b$),
    (27, 'public.cc_metrics_rollup(date)',
     $a$'guests_claimed', NULL, 1 FROM public.guest_supports g
     WHERE $a$,
     $b$'guests_claimed', NULL, 1 FROM public.guest_supports g
     WHERE g.started_by IS NULL AND $b$)
  ) v(n, fn, old, new) ORDER BY n
  LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN
      RAISE EXCEPTION 'patch failed: %', _r.fn;
    END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;

-- 7) الإيصال: ما رُبط بالحساب من نفسه يُقال كذلك (`by_account`)، بلا تلميحٍ إلى بريد الدافع،
-- وإيصاله إشعار الحساب لا بريد الضيف.
CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r JSONB; _g public.guest_supports; _held BOOLEAN; _mine BOOLEAN;
BEGIN
  _r := public.public_guest_receipt_monthly(_guest, _token_hash);
  IF _r IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  _mine := COALESCE(_g.claim_channel = 'account', false);
  RETURN _r || jsonb_build_object(
    'by_account', _mine,
    'email_hint', CASE WHEN _mine THEN 'null'::jsonb ELSE _r->'email_hint' END,
    'refunded_amount', _g.refunded_amount,
    'refund_state', CASE
      WHEN _g.status = 'refunded' THEN 'full'
      WHEN _g.refunded_amount > 0 THEN 'partial'
      ELSE 'none' END,
    'receipt_emailed', NOT COALESCE(_held, true) AND EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.entity = 'guest_support' AND n.entity_id = _guest
         AND CASE WHEN _mine THEN n.user_id = _g.claimed_by AND n.kind = 'payment_succeeded'
                  ELSE n.user_id IS NULL AND n.guest_mail IS DISTINCT FROM 'refund' END
         AND n.email_state IN ('pending', 'sent')));
END $fn$;
REVOKE ALL ON FUNCTION public.public_guest_receipt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_guest_receipt(UUID, TEXT) TO service_role;

-- 8) تعهّداتي: ما جاء من دفعةٍ واحدة يقول ذلك وتاريخَ دفعه وما رُدّ منه، فلا يُعرض «كلّ شهر».
CREATE OR REPLACE FUNCTION public.my_pledges()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', p.id, 'kind', p.kind, 'target_type', p.target_type, 'amount', p.amount,
           'currency', p.currency, 'status', p.status, 'created_at', p.created_at,
           'country_code', p.country_code,
           'once', once.guest_id IS NOT NULL, 'paid_at', once.paid_at,
           'refunded_amount', COALESCE(once.refunded_amount, 0),
           'target', CASE p.target_type
                       WHEN 'orphan' THEN (SELECT display_name FROM public.orphans WHERE id = p.orphan_id)
                       WHEN 'group' THEN (SELECT name FROM public.mirror_groups WHERE id = p.group_id)
                       WHEN 'institution' THEN (SELECT name FROM public.care_organizations WHERE id = p.org_id)
                       WHEN 'region' THEN p.region
                       ELSE (SELECT name_ar FROM public.countries WHERE code = p.country_code)
                     END,
           'deliveries', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                             'stage', d.stage, 'at', d.created_at, 'documented', d.proof_path IS NOT NULL,
                             -- مكان التسليم من سجلّه نفسه: دولة المكتب المسلِّم
                             'place', k.name_ar, 'place_code', f.country_code)
                           ORDER BY d.created_at, (d.stage = 'delivered'))
                             FROM public.pledge_deliveries d
                             JOIN public.offices f ON f.id = d.office_id
                             LEFT JOIN public.countries k ON k.code = f.country_code
                            WHERE d.pledge_id = p.id), '[]'::jsonb))
         ORDER BY p.created_at DESC), '[]'::jsonb)
    FROM public.support_pledges p
    LEFT JOIN LATERAL (SELECT g.id AS guest_id, g.paid_at, g.refunded_amount FROM public.guest_supports g
                        WHERE g.pledge_id = p.id ORDER BY g.created_at LIMIT 1) once ON true
   WHERE p.supporter_id = auth.uid();
$fn$;
REVOKE ALL ON FUNCTION public.my_pledges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pledges() TO authenticated, service_role;

-- 9) التعهّد البديل بعملة طريقةٍ منشورة لدولة الداعم: حين لا طريقة لهذا المبلغ أو كان التحصيل
--    معلّقاً، يُسجَّل التعهّد بالعملة التي رآها لا بغيرها. الدولة معلنةٌ من صاحبها كما عند
--    الضيف، ولا تفتح إلا عملةً منشورة لها (`payment_currency_ok`)، وتُحفظ على التعهّد.
DROP FUNCTION IF EXISTS public.create_support_pledge(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, INTEGER);
CREATE FUNCTION public.create_support_pledge(
  _kind TEXT, _target_type TEXT, _target TEXT, _amount NUMERIC, _country TEXT DEFAULT NULL,
  _note TEXT DEFAULT NULL, _currency TEXT DEFAULT 'EUR', _elapsed INTEGER DEFAULT NULL,
  _payer_country TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _id UUID;
  _orphan UUID; _group UUID; _org UUID; _region TEXT; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, 'EUR')));
  _payer TEXT := CASE WHEN upper(btrim(_payer_country)) ~ '^[A-Z]{2}$' THEN upper(btrim(_payer_country)) END;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;

  IF _target_type = 'orphan' THEN
    -- طفلٌ معتمدٌ فقط؛ ودولته من سجلّه (ثم مجموعته). دولة العميل لا تُقبل إلا حين لا يعرفها السجلّ.
    SELECT o.id INTO _orphan FROM public.orphans o
     WHERE o.id = _target::UUID AND o.status = 'approved';
    IF _orphan IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := COALESCE(public.target_country_code(_orphan, NULL, NULL), _country);
  ELSIF _target_type = 'group' THEN
    SELECT g.id, g.country_code INTO _group, _cc FROM public.mirror_groups g
     WHERE g.id = _target::UUID AND g.deleted_at IS NULL;
    IF _group IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  ELSIF _target_type = 'institution' THEN
    SELECT c.id, c.country_code INTO _org, _cc FROM public.care_organizations c
     WHERE c.id = _target::UUID AND c.status = 'approved';
    IF _org IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := COALESCE(_cc, _country);
  ELSIF _target_type = 'region' THEN
    _region := NULLIF(btrim(_target), '');
    IF _region IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'country' THEN
    _cc := COALESCE(NULLIF(btrim(_target), ''), _country);
  ELSE
    RAISE EXCEPTION 'invalid_target_type';
  END IF;

  -- الدعم لا يُفتح إلا في دولةٍ مفعّلة أو من دول الشبكة.
  IF _cc IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries
                                 WHERE code = _cc AND (status = 'active' OR in_network)) THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;

  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, orphan_id, group_id, org_id, country_code, region,
     amount, currency, note, elapsed_seconds, payer_country)
  VALUES (_uid, _kind, _target_type, _orphan, _group, _org, _cc, _region,
          _amount, _cur, NULLIF(btrim(_note), ''),
          CASE WHEN _elapsed IS NULL THEN NULL ELSE LEAST(86400, GREATEST(0, _elapsed)) END, _payer)
  RETURNING id INTO _id;
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_support_pledge(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, INTEGER, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_support_pledge(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, INTEGER, TEXT)
  TO authenticated, service_role;
