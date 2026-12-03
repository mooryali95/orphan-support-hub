-- =====================================================================
-- مركز التواصل، المرحلة الأولى، المجموعة ٢: الموافقة والإيقاف ورمز الإلغاء المجزّأ.
-- Contact center phase 1, group 2: consent purposes, versioned consent texts,
-- append only consent log, suppressions synced both ways, hashed unsubscribe tokens.
-- التصميم: docs/design/contact-center.ar.md (القسم ٣ والقسم ٥ والمرحلة الأولى).
--
-- القواعد:
--  * ستة أغراض ثابتة؛ transactional وحده legal_mandatory فلا يُسحب (إيصال المال واجب).
--  * cc_consent_events للإضافة فقط؛ منح غرض بأساس consent يحتاج نصاً معتمداً
--    بنسخته، واعتماد النص من مشرف غير كاتبه، والنص المعتمد لا يتغيّر.
--  * cc_suppressions بهاش العنوان فقط، ومتزامن في الاتجاهين مع
--    notification_prefs.email_enabled ومع guest_mail_optouts. الإيقاف الأشمل يغلب:
--    إعادة العضو تفعيل بريده تمحو إيقافه هو (optout_all) فقط، ولا تمحو ارتداداً
--    أو شكوى أو طلب محو أو منعاً قانونياً.
--  * notification_prefs.unsubscribe_token النصّي يُحذف. الرموز القائمة تُنقل هاشاتٍ
--    إلى cc_unsubscribe_tokens فتبقى روابط الرسائل السابقة عاملة، وكل رسالة جديدة
--    تحمل رمزاً يُصكّ لحظة المطالبة بها في claim_email_batch ولا يُحفظ إلا هاشه.
-- =====================================================================

-- 1) الأغراض
CREATE TABLE public.cc_purposes (
  key             TEXT PRIMARY KEY
                  CHECK (key IN ('transactional','service','impact','fundraising','survey','partner')),
  legal_mandatory BOOLEAN NOT NULL,
  default_basis   TEXT NOT NULL
                  CHECK (default_basis IN ('consent','contract','legitimate_interest','legal_obligation')),
  label_ar        TEXT NOT NULL,
  label_en        TEXT NOT NULL
);
INSERT INTO public.cc_purposes (key, legal_mandatory, default_basis, label_ar, label_en) VALUES
  ('transactional', true,  'legal_obligation', 'الإيصالات ورسائل الدفع', 'Receipts and payment messages'),
  ('service',       false, 'contract',         'الرد على طلباتك وخدمة كفالتك', 'Replies and sponsorship service'),
  ('impact',        false, 'legitimate_interest', 'تقارير الأثر', 'Impact reports'),
  ('fundraising',   false, 'consent',          'دعوات الدعم والحملات', 'Fundraising appeals'),
  ('survey',        false, 'consent',          'الاستبيانات', 'Surveys'),
  ('partner',       false, 'consent',          'رسائل الشركاء', 'Partner messages');

CREATE OR REPLACE FUNCTION public.cc_purposes_frozen()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_purposes_fixed' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_purposes_no_change BEFORE INSERT OR UPDATE OR DELETE ON public.cc_purposes
  FOR EACH ROW EXECUTE FUNCTION public.cc_purposes_frozen();

-- 2) نصوص الموافقة بنسخها
CREATE TABLE public.cc_consent_texts (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose        TEXT NOT NULL REFERENCES public.cc_purposes(key),
  channel        TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email','sms','whatsapp','push')),
  version        INTEGER NOT NULL CHECK (version > 0),
  body_ar        TEXT NOT NULL CHECK (length(btrim(body_ar)) BETWEEN 10 AND 4000),
  body_en        TEXT NOT NULL CHECK (length(btrim(body_en)) BETWEEN 10 AND 4000),
  effective_from TIMESTAMPTZ,
  created_by     UUID NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by    UUID,
  approved_at    TIMESTAMPTZ,
  UNIQUE (purpose, channel, version),
  CHECK (approved_by IS NULL OR approved_by <> created_by),
  CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);

CREATE OR REPLACE FUNCTION public.cc_consent_text_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.approved_by IS NOT NULL THEN
      RAISE EXCEPTION 'cc_consent_text_approved' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.approved_by IS NOT NULL THEN
    RAISE EXCEPTION 'cc_consent_text_approved' USING ERRCODE = '42501';
  END IF;
  IF NEW.purpose <> OLD.purpose OR NEW.channel <> OLD.channel OR NEW.version <> OLD.version
     OR NEW.created_by <> OLD.created_by THEN
    RAISE EXCEPTION 'cc_consent_text_identity' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cc_consent_texts_guard BEFORE UPDATE OR DELETE ON public.cc_consent_texts
  FOR EACH ROW EXECUTE FUNCTION public.cc_consent_text_guard();

-- 3) سجل الموافقة، للإضافة فقط
CREATE TABLE public.cc_consent_events (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id   UUID NOT NULL REFERENCES public.cc_contacts(id),
  channel      TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email','sms','whatsapp','push')),
  purpose      TEXT NOT NULL REFERENCES public.cc_purposes(key),
  action       TEXT NOT NULL CHECK (action IN ('grant','withdraw','confirm')),
  basis        TEXT NOT NULL CHECK (basis IN ('consent','contract','legitimate_interest','legal_obligation')),
  text_version INTEGER,
  source       TEXT NOT NULL CHECK (source IN ('member','admin','unsubscribe','guest_stop','checkout','import')),
  evidence     JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor        UUID,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_consent_events_contact_idx ON public.cc_consent_events (contact_id, channel, purpose, id DESC);

CREATE OR REPLACE FUNCTION public.cc_consent_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_consent_events_append_only' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_consent_events_no_change BEFORE UPDATE OR DELETE ON public.cc_consent_events
  FOR EACH ROW EXECUTE FUNCTION public.cc_consent_immutable();
CREATE TRIGGER cc_consent_events_no_truncate BEFORE TRUNCATE ON public.cc_consent_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_consent_immutable();

-- الأدلة هاشات فقط: لا عنوان ولا متصفح نصاً.
CREATE OR REPLACE FUNCTION public.cc_consent_event_check()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _k TEXT;
BEGIN
  FOR _k IN SELECT jsonb_object_keys(NEW.evidence) LOOP
    IF _k NOT IN ('ip_hash','ua_hash','doi_hash','note') THEN
      RAISE EXCEPTION 'cc_consent_evidence_key %', _k USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF NEW.action = 'withdraw'
     AND (SELECT legal_mandatory FROM public.cc_purposes WHERE key = NEW.purpose) THEN
    RAISE EXCEPTION 'cc_consent_mandatory' USING ERRCODE = '22023';
  END IF;
  IF NEW.action IN ('grant','confirm') AND NEW.basis = 'consent' AND NOT EXISTS (
       SELECT 1 FROM public.cc_consent_texts t
        WHERE t.purpose = NEW.purpose AND t.channel = NEW.channel
          AND t.version = NEW.text_version AND t.approved_by IS NOT NULL
          AND (t.effective_from IS NULL OR t.effective_from <= NEW.at)) THEN
    RAISE EXCEPTION 'cc_consent_text_required' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cc_consent_events_check BEFORE INSERT ON public.cc_consent_events
  FOR EACH ROW EXECUTE FUNCTION public.cc_consent_event_check();

-- آخر حدث لكل (جهة، قناة، غرض).
CREATE VIEW public.cc_consent_current WITH (security_invoker = true) AS
  SELECT DISTINCT ON (contact_id, channel, purpose)
         contact_id, channel, purpose, action, basis, text_version, source, at
    FROM public.cc_consent_events
   ORDER BY contact_id, channel, purpose, id DESC;

-- 4) الإيقاف
CREATE TABLE public.cc_suppressions (
  address_hash TEXT NOT NULL CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  channel      TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email','sms','whatsapp','push')),
  scope        TEXT NOT NULL CHECK (scope IN ('all','marketing')),
  reason       TEXT NOT NULL
               CHECK (reason IN ('optout_all','hard_bounce','complaint','erasure','legal','deceased')),
  source       TEXT NOT NULL CHECK (source IN ('member','guest_stop','unsubscribe','admin','provider','sync')),
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (address_hash, channel, scope, reason)
);

-- 5) رموز الإلغاء المجزّأة
CREATE TABLE public.cc_unsubscribe_tokens (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  origin     TEXT NOT NULL CHECK (origin IN ('legacy','minted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_unsubscribe_tokens_user_idx ON public.cc_unsubscribe_tokens (user_id);

ALTER TABLE public.cc_purposes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_consent_texts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_consent_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_suppressions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_purposes, public.cc_consent_texts, public.cc_consent_events,
              public.cc_suppressions, public.cc_unsubscribe_tokens, public.cc_consent_current
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_consent_events_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_token_hash(_token UUID)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _token IS NULL THEN NULL
              ELSE encode(sha256(convert_to(_token::text, 'UTF8')), 'hex') END
$$;

-- 6) نقل الرموز القائمة هاشاتٍ ثم حذف العمود النصي
INSERT INTO public.cc_unsubscribe_tokens (token_hash, user_id, origin)
SELECT public.cc_token_hash(p.unsubscribe_token), p.user_id, 'legacy'
  FROM public.notification_prefs p
 WHERE p.unsubscribe_token IS NOT NULL
ON CONFLICT (token_hash) DO NOTHING;

DROP INDEX IF EXISTS public.uq_notification_prefs_token;
ALTER TABLE public.notification_prefs DROP COLUMN unsubscribe_token;

-- يصكّ رمزاً جديداً لمستخدم ويحفظ هاشه فقط؛ للخادم وحده.
CREATE OR REPLACE FUNCTION public.cc_unsubscribe_mint(_user UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t UUID := gen_random_uuid();
BEGIN
  IF _user IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.cc_unsubscribe_tokens (token_hash, user_id, origin)
  VALUES (public.cc_token_hash(_t), _user, 'minted');
  RETURN _t;
END $$;
REVOKE ALL ON FUNCTION public.cc_unsubscribe_mint(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_unsubscribe_mint(UUID) TO service_role;

-- 7) المزامنة في الاتجاهين
CREATE OR REPLACE FUNCTION public.cc_user_email_hash(_uid UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.cc_email_hash(u.email) FROM auth.users u WHERE u.id = _uid
$$;
REVOKE ALL ON FUNCTION public.cc_user_email_hash(UUID) FROM PUBLIC, anon, authenticated;

-- إيقافٌ شامل غير إيقاف العضو نفسه (ارتداد، شكوى، محو، قانوني، وفاة) يُبقي البريد مطفأً.
CREATE OR REPLACE FUNCTION public.cc_hard_suppressed(_hash TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _hash IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.cc_suppressions s
     WHERE s.address_hash = _hash AND s.channel = 'email' AND s.scope = 'all'
       AND s.reason <> 'optout_all')
$$;
REVOKE ALL ON FUNCTION public.cc_hard_suppressed(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_prefs_before()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_user_email_hash(NEW.user_id);
BEGIN
  IF NEW.email_enabled AND _h IS NOT NULL AND (
       public.cc_hard_suppressed(_h)
       OR (TG_OP = 'INSERT' AND EXISTS (
             SELECT 1 FROM public.cc_suppressions s
              WHERE s.address_hash = _h AND s.channel = 'email' AND s.scope = 'all'))) THEN
    NEW.email_enabled := false;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_prefs_before() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_prefs_before BEFORE INSERT OR UPDATE OF email_enabled ON public.notification_prefs
  FOR EACH ROW EXECUTE FUNCTION public.cc_prefs_before();

CREATE OR REPLACE FUNCTION public.cc_prefs_after()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_user_email_hash(NEW.user_id); _src TEXT;
BEGIN
  IF _h IS NULL OR (TG_OP = 'UPDATE' AND NEW.email_enabled = OLD.email_enabled) THEN RETURN NEW; END IF;
  _src := COALESCE(current_setting('cc.suppress_source', true), '');
  IF _src = '' THEN _src := 'member'; END IF;
  IF NOT NEW.email_enabled THEN
    -- مزامنةٌ من إيقاف قائم لا تضيف صفاً ثانياً.
    IF _src <> 'sync' AND NOT EXISTS (
         SELECT 1 FROM public.cc_suppressions s
          WHERE s.address_hash = _h AND s.channel = 'email' AND s.scope = 'all') THEN
      INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
      VALUES (_h, 'email', 'all', 'optout_all', _src) ON CONFLICT DO NOTHING;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- العضو المؤكَّد بريده أعاد التفعيل بنفسه: يُمحى إيقافه هو فقط، وإيقاف الضيف للبريد نفسه.
    DELETE FROM public.cc_suppressions
     WHERE address_hash = _h AND channel = 'email' AND reason = 'optout_all';
    DELETE FROM public.guest_mail_optouts o WHERE public.cc_email_hash(o.email) = _h;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_prefs_after() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_prefs_after AFTER INSERT OR UPDATE OF email_enabled ON public.notification_prefs
  FOR EACH ROW EXECUTE FUNCTION public.cc_prefs_after();

-- إيقاف الضيف يخصّ التذكيرات (غرض تسويقي)، فيُسجَّل بنطاق marketing.
CREATE OR REPLACE FUNCTION public.cc_guest_optout_sync()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _h := public.cc_email_hash(NEW.email);
    IF _h IS NOT NULL THEN
      INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
      VALUES (_h, 'email', 'marketing', 'optout_all', 'guest_stop') ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;
  _h := public.cc_email_hash(OLD.email);
  DELETE FROM public.cc_suppressions
   WHERE address_hash = _h AND channel = 'email' AND scope = 'marketing' AND reason = 'optout_all';
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.cc_guest_optout_sync() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_guest_optout_sync AFTER INSERT OR DELETE ON public.guest_mail_optouts
  FOR EACH ROW EXECUTE FUNCTION public.cc_guest_optout_sync();

-- والاتجاه الآخر: إيقافٌ جديد يصل إلى التفضيلات وإلى قائمة الضيف.
CREATE OR REPLACE FUNCTION public.cc_suppression_sync()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.channel <> 'email' THEN RETURN NEW; END IF;
  IF NEW.scope = 'all' THEN
    PERFORM set_config('cc.suppress_source', 'sync', true);
    UPDATE public.notification_prefs p SET email_enabled = false, updated_at = now()
      FROM auth.users u
     WHERE u.id = p.user_id AND p.email_enabled AND public.cc_email_hash(u.email) = NEW.address_hash;
    PERFORM set_config('cc.suppress_source', '', true);
  END IF;
  INSERT INTO public.guest_mail_optouts (email)
  SELECT DISTINCT lower(btrim(g.payer_email)) FROM public.guest_supports g
   WHERE g.payer_email IS NOT NULL AND public.cc_email_hash(g.payer_email) = NEW.address_hash
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_suppression_sync() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_suppression_sync AFTER INSERT ON public.cc_suppressions
  FOR EACH ROW EXECUTE FUNCTION public.cc_suppression_sync();

-- البدء: كل من أطفأ بريده وكل إيقاف ضيف قائم.
INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
SELECT DISTINCT public.cc_email_hash(u.email), 'email', 'all', 'optout_all', 'member'
  FROM public.notification_prefs p JOIN auth.users u ON u.id = p.user_id
 WHERE NOT p.email_enabled AND public.cc_email_hash(u.email) IS NOT NULL
ON CONFLICT DO NOTHING;
INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
SELECT DISTINCT public.cc_email_hash(o.email), 'email', 'marketing', 'optout_all', 'guest_stop'
  FROM public.guest_mail_optouts o WHERE public.cc_email_hash(o.email) IS NOT NULL
ON CONFLICT DO NOTHING;

-- 8) الإلغاء برمز: الهاش يطابَق، والرد نجاح أو فشل فقط.
CREATE OR REPLACE FUNCTION public.unsubscribe_by_token(_token UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID;
BEGIN
  SELECT user_id INTO _uid FROM public.cc_unsubscribe_tokens
   WHERE token_hash = public.cc_token_hash(_token);
  IF _uid IS NULL THEN RETURN false; END IF;
  INSERT INTO public.notification_prefs (user_id) VALUES (_uid) ON CONFLICT (user_id) DO NOTHING;
  PERFORM set_config('cc.suppress_source', 'unsubscribe', true);
  UPDATE public.notification_prefs SET email_enabled = false, updated_at = now()
   WHERE user_id = _uid;
  PERFORM set_config('cc.suppress_source', '', true);
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.unsubscribe_by_token(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unsubscribe_by_token(UUID) TO anon, authenticated;

-- الواجهة لم تعد تتسلّم رمزاً.
CREATE OR REPLACE FUNCTION public.my_notification_prefs()
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
DECLARE _row public.notification_prefs;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'my_notification_prefs: تحتاج جلسة' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.notification_prefs (user_id) VALUES (auth.uid())
  ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO _row FROM public.notification_prefs WHERE user_id = auth.uid();
  RETURN jsonb_build_object(
    'email_enabled', _row.email_enabled,
    'muted_kinds', to_jsonb(_row.muted_kinds));
END $fn$;
REVOKE ALL ON FUNCTION public.my_notification_prefs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_notification_prefs() TO authenticated;

-- 9) المُصرِّف: الرمز يُصكّ لحظة المطالبة. التوقيع كما هو.
CREATE OR REPLACE FUNCTION public.claim_email_batch(
  _limit INTEGER DEFAULT 25,
  _lease_seconds INTEGER DEFAULT 300,
  _max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
  id UUID, recipient TEXT, kind public.notification_kind, title TEXT, body TEXT,
  link TEXT, unsubscribe_token UUID, attempts INTEGER, locale TEXT,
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
END $fn$;
REVOKE ALL ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) TO service_role;

-- 10) نصوص الموافقة: يكتب مشرف ويعتمد آخر.
CREATE OR REPLACE FUNCTION public.cc_consent_text_draft(
  _purpose TEXT, _channel TEXT, _body_ar TEXT, _body_en TEXT, _effective_from TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v INTEGER; _id UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO _v FROM public.cc_consent_texts
   WHERE purpose = _purpose AND channel = COALESCE(_channel, 'email');
  INSERT INTO public.cc_consent_texts (purpose, channel, version, body_ar, body_en, effective_from, created_by)
  VALUES (_purpose, COALESCE(_channel, 'email'), _v, _body_ar, _body_en, _effective_from, auth.uid())
  RETURNING id INTO _id;
  PERFORM public.cc_log('consent_text_draft', NULL,
    jsonb_build_object('text', _id, 'purpose', _purpose, 'version', _v));
  RETURN jsonb_build_object('id', _id, 'version', _v);
END $$;
REVOKE ALL ON FUNCTION public.cc_consent_text_draft(TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_consent_text_draft(TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_consent_text_approve(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_consent_texts;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _t FROM public.cc_consent_texts WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF _t.approved_by IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'already_approved'); END IF;
  IF _t.created_by = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'same_admin'); END IF;
  UPDATE public.cc_consent_texts
     SET approved_by = auth.uid(), approved_at = now(), effective_from = COALESCE(effective_from, now())
   WHERE id = _id;
  PERFORM public.cc_log('consent_text_approve', NULL, jsonb_build_object('text', _id));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.cc_consent_text_approve(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_consent_text_approve(UUID) TO authenticated;

-- آخر نص معتمد نافذ لغرض وقناة.
CREATE OR REPLACE FUNCTION public.cc_consent_text_current(_purpose TEXT, _channel TEXT DEFAULT 'email')
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('version', t.version, 'body_ar', t.body_ar, 'body_en', t.body_en)
    FROM public.cc_consent_texts t
   WHERE t.purpose = _purpose AND t.channel = COALESCE(_channel, 'email')
     AND t.approved_by IS NOT NULL AND t.effective_from <= now()
   ORDER BY t.version DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.cc_consent_text_current(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_consent_text_current(TEXT, TEXT) TO authenticated;

-- 11) تسجيل الموافقة
CREATE OR REPLACE FUNCTION public.cc_consent_record(
  _contact UUID, _purpose TEXT, _action TEXT, _source TEXT,
  _channel TEXT DEFAULT 'email', _basis TEXT DEFAULT NULL, _text_version INTEGER DEFAULT NULL,
  _evidence JSONB DEFAULT '{}'::jsonb)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b TEXT := _basis;
BEGIN
  IF _b IS NULL THEN
    SELECT CASE WHEN _action = 'withdraw' THEN default_basis
                WHEN default_basis = 'consent' OR _text_version IS NOT NULL THEN 'consent'
                ELSE default_basis END
      INTO _b FROM public.cc_purposes WHERE key = _purpose;
  END IF;
  INSERT INTO public.cc_consent_events
    (contact_id, channel, purpose, action, basis, text_version, source, evidence, actor)
  VALUES (_contact, COALESCE(_channel, 'email'), _purpose, _action, _b, _text_version, _source,
          COALESCE(_evidence, '{}'::jsonb), auth.uid());
  PERFORM public.cc_log('consent_' || _action, _contact,
    jsonb_build_object('purpose', _purpose, 'channel', COALESCE(_channel, 'email'),
                       'source', _source, 'version', _text_version));
END $$;
REVOKE ALL ON FUNCTION public.cc_consent_record(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB)
  FROM PUBLIC, anon, authenticated;

-- المشرف يسجّل موافقة جاءت خارج المنصة (نموذج ورقي مثلاً) مع ملاحظة.
CREATE OR REPLACE FUNCTION public.cc_consent_set(
  _contact UUID, _purpose TEXT, _action TEXT, _text_version INTEGER DEFAULT NULL,
  _note TEXT DEFAULT NULL, _channel TEXT DEFAULT 'email')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _note IS NULL OR length(btrim(_note)) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'note_required');
  END IF;
  SELECT public.cc_resolve(id) INTO _id FROM public.cc_contacts WHERE id = _contact;
  IF _id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  PERFORM public.cc_consent_record(_id, _purpose, _action, 'admin', _channel, NULL, _text_version,
    jsonb_build_object('note', left(btrim(_note), 500)));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.cc_consent_set(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_consent_set(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

-- حالة جهة: الأغراض كلها مع آخر حدث، والإيقاف. الغرض الإلزامي يظهر ممنوحاً دائماً.
CREATE OR REPLACE FUNCTION public.cc_consent_state(_contact UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'purposes', (SELECT jsonb_agg(jsonb_build_object(
        'purpose', p.key, 'legal_mandatory', p.legal_mandatory,
        'granted', p.legal_mandatory OR COALESCE(cur.action IN ('grant','confirm'),
                     p.default_basis IN ('contract','legitimate_interest')),
        'action', cur.action, 'basis', COALESCE(cur.basis, p.default_basis),
        'text_version', cur.text_version, 'at', cur.at) ORDER BY p.key)
      FROM public.cc_purposes p
      LEFT JOIN public.cc_consent_current cur
        ON cur.contact_id = _contact AND cur.channel = 'email' AND cur.purpose = p.key),
    'suppressed', COALESCE((SELECT jsonb_agg(jsonb_build_object('scope', s.scope, 'reason', s.reason, 'at', s.at))
        FROM public.cc_suppressions s JOIN public.cc_contacts c ON c.email_hash = s.address_hash
       WHERE c.id = _contact), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.cc_consent_state(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_contact_consent(_contact UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _country TEXT; _id UUID;
BEGIN
  SELECT public.cc_resolve(id), country INTO _id, _country FROM public.cc_contacts WHERE id = _contact;
  IF _id IS NULL OR NOT public.cc_can_see(_country) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true) || public.cc_consent_state(_id);
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_consent(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_consent(UUID) TO authenticated;

-- العضو يرى ويغيّر أغراضه.
CREATE OR REPLACE FUNCTION public.my_comm_prefs()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'my_comm_prefs: تحتاج جلسة' USING ERRCODE = '42501'; END IF;
  _id := public.cc_resolve(public.cc_member_contact(auth.uid()));
  RETURN public.cc_consent_state(_id);
END $$;
REVOKE ALL ON FUNCTION public.my_comm_prefs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_comm_prefs() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_comm_prefs(_purpose TEXT, _grant BOOLEAN, _text_version INTEGER DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _mandatory BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'set_my_comm_prefs: تحتاج جلسة' USING ERRCODE = '42501'; END IF;
  SELECT legal_mandatory INTO _mandatory FROM public.cc_purposes WHERE key = _purpose;
  IF _mandatory IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'unknown_purpose'); END IF;
  IF _mandatory THEN RETURN jsonb_build_object('ok', false, 'error', 'mandatory'); END IF;
  _id := public.cc_resolve(public.cc_member_contact(auth.uid()));
  BEGIN
    PERFORM public.cc_consent_record(_id, _purpose, CASE WHEN _grant THEN 'grant' ELSE 'withdraw' END,
      'member', 'email', NULL, _text_version, '{}'::jsonb);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'text_required');
  END;
  RETURN jsonb_build_object('ok', true) || public.cc_consent_state(_id);
END $$;
REVOKE ALL ON FUNCTION public.set_my_comm_prefs(TEXT, BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_comm_prefs(TEXT, BOOLEAN, INTEGER) TO authenticated;

-- 12) إيقاف يضعه المشرف (ارتداد، شكوى، محو، قانوني، وفاة) بسبب مكتوب. لا يُرفع من هنا.
CREATE OR REPLACE FUNCTION public.cc_suppression_add(_email TEXT, _reason TEXT, _scope TEXT, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_email_hash(_email);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _h IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_email'); END IF;
  IF _note IS NULL OR length(btrim(_note)) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'note_required');
  END IF;
  INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
  VALUES (_h, 'email', _scope, _reason, 'admin') ON CONFLICT DO NOTHING;
  PERFORM public.cc_log('suppression_add', (SELECT id FROM public.cc_contacts WHERE email_hash = _h),
    jsonb_build_object('hash', _h, 'reason', _reason, 'scope', _scope, 'note', left(btrim(_note), 500)));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.cc_suppression_add(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_suppression_add(TEXT, TEXT, TEXT, TEXT) TO authenticated;
