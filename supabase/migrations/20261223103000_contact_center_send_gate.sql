-- =====================================================================
-- مركز التواصل، المرحلة الأولى، المجموعة ٣: بوابة الإرسال الواحدة.
-- Contact center phase 1, group 3: the single send gate.
-- التصميم: docs/design/contact-center.ar.md (القسم ١ والقسم ٣ والقسم ٥ والمرحلة الأولى).
--
-- القواعد:
--  * كل رسالة تمرّ بـ comm_can_send(contact, channel, purpose) مرة عند الإدراج
--    (cc_enqueue، الغلاف الوحيد حول notify) ومرة عند السحب (claim_email_batch).
--  * إيقاف البريد على مستوى المنصّة يغلب دائماً، حتى الرسائل التعاملية.
--  * الإيقاف الصلب (ارتداد، شكوى، محو، منع قانوني، وفاة) يمنع كل غرض. إيقاف
--    العضو أو الضيف وغياب الموافقة وسحبها تمنع كل غرض غير تعاملي.
--  * السقف: رسالتا جمع تبرّع في ٣٠ يوماً، وست رسائل غير تعاملية في الشهر
--    (الأغراض impact وfundraising وsurvey وpartner؛ الرد الفردي service لا يُعدّ).
--    رسائل الضيف تبقى بحدودها هي (ثلاث لكل دعم، لا شيء بعد اليوم ٢٣) فلا يطبّق
--    عليها السقف ولا الموافقة، لكنها تخضع للإيقاف الكامل وللإيقاف الصلب.
--  * مستوى الإفصاح للمستلم يُحسب من القاعدة، والقالب الذي يحتاج أكثر منه يفشل
--    مغلقاً عند الإدراج، ويُعلَّم skipped/visibility إن هبط المستوى قبل السحب.
--  * notifications تحمل contact_id، ويُشترط user_id أو contact_id.
-- =====================================================================

-- 1) توسيع notifications
ALTER TABLE public.notifications
  ADD COLUMN contact_id  UUID REFERENCES public.cc_contacts(id),
  ADD COLUMN purpose     TEXT REFERENCES public.cc_purposes(key),
  ADD COLUMN channel     TEXT NOT NULL DEFAULT 'email'
                         CHECK (channel IN ('email','sms','whatsapp','push')),
  ADD COLUMN campaign_id UUID,
  ADD COLUMN dedupe_key  TEXT CHECK (dedupe_key IS NULL OR length(dedupe_key) BETWEEN 1 AND 200),
  ADD COLUMN min_level   TEXT NOT NULL DEFAULT 'anonymous'
                         CHECK (min_level IN ('anonymous','guest_unclaimed','partner','member',
                                              'authorized_sponsor','staff'));

CREATE INDEX idx_notifications_contact_purpose
  ON public.notifications (contact_id, purpose, created_at DESC) WHERE contact_id IS NOT NULL;
CREATE UNIQUE INDEX uq_notifications_contact_dedupe
  ON public.notifications (contact_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- 2) الغرض الافتراضي لمسارات اليوم: المال تعاملي، والتقارير أثر، والباقي خدمة.
CREATE OR REPLACE FUNCTION public.cc_default_purpose(
  _kind public.notification_kind, _guest_mail TEXT, _entity TEXT, _user UUID)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN _guest_mail = 'refund' THEN 'transactional'
    WHEN _guest_mail IS NOT NULL THEN 'service'
    WHEN _user IS NULL AND _entity = 'guest_support' THEN 'transactional'
    WHEN _kind IN ('payment_succeeded','payment_failed','sponsorship_started',
                   'pledge_preparing','pledge_delivered') THEN 'transactional'
    WHEN _kind = 'report_published' THEN 'impact'
    ELSE 'service' END
$$;

-- رسالة ضيف: لها حدودها في دوال الضيف، فلا سقف ولا موافقة هنا.
CREATE OR REPLACE FUNCTION public.cc_is_guest_row(_guest_mail TEXT, _entity TEXT, _user UUID)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT _guest_mail IS NOT NULL OR (_user IS NULL AND _entity = 'guest_support')
$$;

-- جهة الرسالة: من المستخدم، أو من دعم الضيف، أو من هاش العنوان.
CREATE OR REPLACE FUNCTION public.cc_notification_contact(
  _user UUID, _email TEXT, _entity TEXT, _entity_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _hash TEXT;
BEGIN
  IF _user IS NOT NULL THEN
    RETURN public.cc_resolve(public.cc_member_contact(_user));
  END IF;
  IF _entity = 'guest_support' AND _entity_id IS NOT NULL THEN
    SELECT contact_id INTO _id FROM public.cc_identity_links
     WHERE type = 'guest_support' AND value = _entity_id::text;
    IF _id IS NULL THEN _id := public.cc_link_guest_support(_entity_id); END IF;
    IF _id IS NOT NULL THEN RETURN public.cc_resolve(_id); END IF;
  END IF;
  _hash := public.cc_email_hash(_email);
  IF _hash IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO _id FROM public.cc_contacts WHERE email_hash = _hash;
  IF _id IS NULL THEN
    INSERT INTO public.cc_contacts (kind, email_hash, source) VALUES ('lead', _hash, 'admin')
    ON CONFLICT (email_hash) DO NOTHING RETURNING id INTO _id;
    IF _id IS NULL THEN SELECT id INTO _id FROM public.cc_contacts WHERE email_hash = _hash; END IF;
  END IF;
  RETURN public.cc_resolve(_id);
END $$;
REVOKE ALL ON FUNCTION public.cc_notification_contact(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_notification_fill()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.contact_id IS NULL THEN
    NEW.contact_id := public.cc_notification_contact(NEW.user_id, NEW.recipient_email,
                                                     NEW.entity, NEW.entity_id);
  END IF;
  IF NEW.purpose IS NULL THEN
    NEW.purpose := public.cc_default_purpose(NEW.kind, NEW.guest_mail, NEW.entity, NEW.user_id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_notification_fill() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_cc_notification_fill BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.cc_notification_fill();

-- تعبئة ما سبق، ثم القيد.
UPDATE public.notifications n
   SET contact_id = public.cc_notification_contact(n.user_id, n.recipient_email, n.entity, n.entity_id)
 WHERE n.contact_id IS NULL;
UPDATE public.notifications n
   SET purpose = public.cc_default_purpose(n.kind, n.guest_mail, n.entity, n.user_id)
 WHERE n.purpose IS NULL;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_has_contact CHECK (user_id IS NOT NULL OR contact_id IS NOT NULL);

-- 3) مستويات الإفصاح
CREATE OR REPLACE FUNCTION public.cc_level_rank(_level TEXT)
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _level WHEN 'anonymous' THEN 0 WHEN 'guest_unclaimed' THEN 1 WHEN 'partner' THEN 1
                     WHEN 'member' THEN 2 WHEN 'authorized_sponsor' THEN 3 WHEN 'staff' THEN 4 END
$$;

CREATE OR REPLACE FUNCTION public.cc_recipient_level(_contact UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts;
BEGIN
  SELECT * INTO _c FROM public.cc_contacts WHERE id = public.cc_resolve(_contact);
  IF NOT FOUND OR _c.erased_at IS NOT NULL THEN RETURN 'anonymous'; END IF;
  IF _c.user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _c.user_id AND r.role = 'admin')
       OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _c.user_id) THEN
      RETURN 'staff';
    END IF;
    IF EXISTS (SELECT 1 FROM public.sponsorships s
                WHERE s.sponsor_id = _c.user_id AND s.status = 'active') THEN
      RETURN 'authorized_sponsor';
    END IF;
    RETURN 'member';
  END IF;
  IF _c.kind = 'partner' THEN RETURN 'partner'; END IF;
  IF EXISTS (SELECT 1 FROM public.cc_identity_links l
              WHERE l.contact_id = _c.id AND l.type = 'guest_support') THEN
    RETURN 'guest_unclaimed';
  END IF;
  RETURN 'anonymous';
END $$;
REVOKE ALL ON FUNCTION public.cc_recipient_level(UUID) FROM PUBLIC, anon, authenticated;

-- يطابق levelAllows في src/lib/comms/visibility.ts. حقول الطفل (authorized_sponsor)
-- لغرضي service وimpact فقط، والشريك لا يتلقى إلا قوالب المجهول والشريك.
CREATE OR REPLACE FUNCTION public.cc_level_allows(_recipient TEXT, _required TEXT, _purpose TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _recipient IS NULL OR _required IS NULL OR public.cc_level_rank(_required) IS NULL THEN false
    WHEN _required = 'authorized_sponsor' AND _purpose NOT IN ('service','impact') THEN false
    WHEN _recipient = 'partner' THEN _required IN ('anonymous','partner')
    WHEN _required = 'partner' THEN _recipient IN ('partner','staff')
    ELSE public.cc_level_rank(_recipient) >= public.cc_level_rank(_required) END
$$;

-- 4) البوابة. ترجع 'ok' أو سبب المنع.
CREATE OR REPLACE FUNCTION public.cc_gate(
  _contact UUID, _channel TEXT, _purpose TEXT,
  _exclude UUID DEFAULT NULL, _guest BOOLEAN DEFAULT false, _min_level TEXT DEFAULT 'anonymous')
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _c public.cc_contacts; _p public.cc_purposes; _held BOOLEAN; _hash TEXT;
  _enabled BOOLEAN; _cur public.cc_consent_current; _n INTEGER;
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN 'platform_hold'; END IF;

  SELECT * INTO _p FROM public.cc_purposes WHERE key = _purpose;
  IF NOT FOUND THEN RETURN 'unknown_purpose'; END IF;
  IF _channel IS DISTINCT FROM 'email' THEN RETURN 'channel_unavailable'; END IF;

  SELECT * INTO _c FROM public.cc_contacts WHERE id = public.cc_resolve(_contact);
  IF NOT FOUND THEN RETURN 'no_contact'; END IF;
  IF _c.erased_at IS NOT NULL THEN RETURN 'erased'; END IF;

  IF NOT public.cc_level_allows(public.cc_recipient_level(_c.id), _min_level, _purpose) THEN
    RETURN 'visibility';
  END IF;

  _hash := COALESCE(public.cc_user_email_hash(_c.user_id), _c.email_hash);
  IF public.cc_hard_suppressed(_hash) THEN RETURN 'suppressed'; END IF;
  IF _p.legal_mandatory THEN RETURN 'ok'; END IF;

  -- الإيقاف الكامل للعضو أو للضيف يمنع كل غرض غير تعاملي.
  IF _c.user_id IS NOT NULL THEN
    SELECT email_enabled INTO _enabled FROM public.notification_prefs WHERE user_id = _c.user_id;
    IF _enabled IS FALSE THEN RETURN 'user_unsubscribed'; END IF;
  END IF;
  IF _hash IS NOT NULL AND EXISTS (SELECT 1 FROM public.cc_suppressions s
                                    WHERE s.address_hash = _hash AND s.channel = _channel) THEN
    RETURN 'opted_out';
  END IF;
  IF _guest THEN RETURN 'ok'; END IF;

  SELECT * INTO _cur FROM public.cc_consent_current
   WHERE contact_id = _c.id AND channel = _channel AND purpose = _purpose;
  IF FOUND AND _cur.action = 'withdraw' THEN RETURN 'consent_withdrawn'; END IF;
  IF _p.default_basis = 'consent' AND (NOT FOUND OR _cur.action NOT IN ('grant','confirm')) THEN
    RETURN 'no_consent';
  END IF;

  IF _purpose = 'fundraising' THEN
    SELECT count(*) INTO _n FROM public.notifications n
     WHERE n.contact_id = _c.id AND n.channel = _channel AND n.purpose = 'fundraising'
       AND n.created_at > now() - INTERVAL '30 days'
       AND n.email_state <> 'skipped' AND n.id IS DISTINCT FROM _exclude;
    IF _n >= 2 THEN RETURN 'cap_fundraising'; END IF;
  END IF;
  IF _purpose IN ('impact','fundraising','survey','partner') THEN
    SELECT count(*) INTO _n FROM public.notifications n
     WHERE n.contact_id = _c.id AND n.channel = _channel
       AND n.purpose IN ('impact','fundraising','survey','partner')
       AND n.created_at >= date_trunc('month', now())
       AND n.email_state <> 'skipped' AND n.id IS DISTINCT FROM _exclude;
    IF _n >= 6 THEN RETURN 'cap_monthly'; END IF;
  END IF;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.cc_gate(UUID, TEXT, TEXT, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.comm_can_send(_contact UUID, _channel TEXT, _purpose TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.cc_gate(_contact, _channel, _purpose)
$$;
REVOKE ALL ON FUNCTION public.comm_can_send(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.comm_can_send(UUID, TEXT, TEXT) TO service_role;

-- 5) cc_enqueue: الغلاف الوحيد حول notify، ومسار الجهة التي لا حساب لها.
--    القالب الذي يحتاج مستوى أعلى من المستلم يفشل مغلقاً (cc_visibility_denied).
CREATE OR REPLACE FUNCTION public.cc_enqueue(
  _contact   UUID,
  _purpose   TEXT,
  _kind      public.notification_kind,
  _title     TEXT,
  _body      TEXT DEFAULT NULL,
  _link      TEXT DEFAULT NULL,
  _entity    TEXT DEFAULT NULL,
  _entity_id UUID DEFAULT NULL,
  _channel   TEXT DEFAULT 'email',
  _min_level TEXT DEFAULT 'anonymous',
  _campaign  UUID DEFAULT NULL,
  _dedupe    TEXT DEFAULT NULL,
  _email     TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _id UUID; _reason TEXT; _level TEXT; _state public.email_state;
BEGIN
  SELECT * INTO _c FROM public.cc_contacts WHERE id = public.cc_resolve(_contact);
  IF NOT FOUND OR _c.erased_at IS NOT NULL THEN
    RAISE EXCEPTION 'cc_no_contact' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_purposes WHERE key = _purpose) THEN
    RAISE EXCEPTION 'cc_unknown_purpose' USING ERRCODE = '22023';
  END IF;
  _level := public.cc_recipient_level(_c.id);
  IF NOT public.cc_level_allows(_level, _min_level, _purpose) THEN
    RAISE EXCEPTION 'cc_visibility_denied' USING ERRCODE = '42501',
      DETAIL = format('recipient %s, template needs %s', _level, _min_level);
  END IF;

  IF _dedupe IS NOT NULL THEN
    SELECT n.id INTO _id FROM public.notifications n
     WHERE n.contact_id = _c.id AND n.dedupe_key = _dedupe;
    IF _id IS NOT NULL THEN
      RETURN jsonb_build_object('id', _id, 'state', 'duplicate', 'reason', 'dedupe');
    END IF;
  END IF;

  _reason := public.cc_gate(_c.id, _channel, _purpose, NULL, false, _min_level);

  IF _c.user_id IS NOT NULL THEN
    _id := public.notify(_c.user_id, _kind, _title, _body, _link, _entity, _entity_id);
    UPDATE public.notifications
       SET contact_id = _c.id, purpose = _purpose, channel = _channel, campaign_id = _campaign,
           dedupe_key = _dedupe, min_level = _min_level,
           email_state = CASE WHEN _reason <> 'ok' AND email_state = 'pending'
                              THEN 'skipped'::public.email_state ELSE email_state END,
           email_skip_reason = CASE WHEN _reason <> 'ok' AND email_state = 'pending'
                                    THEN _reason ELSE email_skip_reason END
     WHERE id = _id
    RETURNING email_state, email_skip_reason INTO _state, _reason;
  ELSE
    IF _email IS NULL OR public.cc_email_hash(_email) IS DISTINCT FROM _c.email_hash THEN
      RAISE EXCEPTION 'cc_no_address' USING ERRCODE = '22023';
    END IF;
    _state := CASE WHEN _reason = 'ok' THEN 'pending' ELSE 'skipped' END;
    _reason := NULLIF(_reason, 'ok');
    INSERT INTO public.notifications
      (user_id, contact_id, recipient_email, recipient_locale, kind, title, body, link,
       entity, entity_id, purpose, channel, campaign_id, dedupe_key, min_level,
       email_state, email_skip_reason)
    VALUES (NULL, _c.id, btrim(_email), _c.locale, _kind, _title, _body, _link,
            _entity, _entity_id, _purpose, _channel, _campaign, _dedupe, _min_level,
            _state, _reason)
    RETURNING id INTO _id;
  END IF;

  RETURN jsonb_build_object('id', _id, 'state', _state, 'reason', _reason);
END $$;
REVOKE ALL ON FUNCTION public.cc_enqueue(UUID, TEXT, public.notification_kind, TEXT, TEXT, TEXT, TEXT, UUID,
                                         TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_enqueue(UUID, TEXT, public.notification_kind, TEXT, TEXT, TEXT, TEXT, UUID,
                                            TEXT, TEXT, UUID, TEXT, TEXT) TO service_role;

-- 6) السحب: البوابة مرة ثانية قبل كل إرسال (الإيقاف أو السحب أو هبوط المستوى بعد الإدراج).
CREATE OR REPLACE FUNCTION public.cc_gate_pending()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.notifications n
     SET email_state = 'skipped', email_skip_reason = g.reason
    FROM (SELECT p.id,
                 CASE WHEN p.contact_id IS NULL THEN 'ok'
                      ELSE public.cc_gate(p.contact_id, p.channel, p.purpose, p.id,
                                          public.cc_is_guest_row(p.guest_mail, p.entity, p.user_id),
                                          p.min_level) END AS reason
            FROM public.notifications p
           WHERE p.email_state = 'pending') g
   WHERE n.id = g.id AND g.reason <> 'ok';
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.cc_gate_pending() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_email_batch(
  _limit integer DEFAULT 25, _lease_seconds integer DEFAULT 300, _max_attempts integer DEFAULT 5)
 RETURNS TABLE(id uuid, recipient text, kind notification_kind, title text, body text, link text,
               unsubscribe_token uuid, attempts integer, locale text, guest_support_id uuid)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.sweep_email_outbox();
  PERFORM public.cc_gate_pending();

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
         CASE WHEN cl.user_id IS NOT NULL THEN public.cc_unsubscribe_mint(cl.user_id) END,
         cl.email_attempts::INTEGER,
         CASE WHEN COALESCE(u.raw_user_meta_data->>'locale', cl.recipient_locale) = 'en'
              THEN 'en' ELSE 'ar' END,
         CASE WHEN cl.user_id IS NULL AND cl.entity = 'guest_support' THEN cl.entity_id END
    FROM claimed cl
    LEFT JOIN auth.users u ON u.id = cl.user_id
    LEFT JOIN public.notification_prefs p ON p.user_id = cl.user_id
   WHERE (cl.user_id IS NOT NULL AND u.email IS NOT NULL AND p.user_id IS NOT NULL)
      OR (cl.user_id IS NULL AND cl.recipient_email IS NOT NULL);
END $function$;
REVOKE ALL ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) TO service_role;

-- 7) القائمة المسموح لها بالكتابة في notifications، يقرؤها اختبار القاعدة.
--    notify وcc_enqueue هما البوابة؛ مسارات الضيف لها حدودها الثابتة وتمرّ
--    ببوابة السحب (cc_gate_pending) كغيرها.
CREATE OR REPLACE FUNCTION public.cc_notification_writers()
RETURNS TEXT[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['notify','cc_enqueue',
               'record_guest_payment_base','guest_enqueue_reminders',
               'guest_enqueue_monthly_reminders','claim_guest_support_cross','guest_refund_notice']
$$;
