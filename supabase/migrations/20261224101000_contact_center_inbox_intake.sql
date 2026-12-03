-- =====================================================================
-- مركز التواصل، المرحلة الثانية، المجموعة ١: نموذج الوارد والاستقبال.
-- Contact center phase 2, group 1: inbound data model and intake.
-- التصميم: docs/design/contact-center.ar.md (القسم ٣ والقسم ٨ والمرحلة الثانية).
--
-- القواعد:
--  * cc_conversations وcc_messages وcc_tickets وcc_ticket_events وcc_reply_tokens
--    وcc_intake_attempts: RLS مفعّلة بلا أيّ سياسة للعميل، والنص يبقى في الخادم.
--  * cc_ticket_events للإضافة فقط.
--  * المرفقات لا تُحفظ في هذه المرحلة: أسماؤها وحدها (attachment_names).
--  * رمز الرد في عنوان Reply-To يُصكّ لكل رسالة صادرة لحظة الإرسال، وتُحفظ تجزئته
--    وحدها (cc_reply_tokens). الرمز المنتهي أو المجهول يُرفض، ولا يفتح محادثة أخرى.
--  * بريد العميل المحتمل (lead) من النموذج أو الوارد غير مُثبت: يُحفظ نصّه في
--    lead_addresses (خارج cc_، بلا سياسة للعميل، يُقرأ داخل الدوال وحدها) وهاشه
--    هناك لا في cc_contacts.email_hash، فلا يحجز بريد عضو يؤكّده لاحقاً.
--  * رسالة النموذج لا تثبت ملكية البريد: sender_verified = false دائماً. البريد الوارد
--    يُعلَّم true حين يطابق المرسل بريد الجهة المعروف (حساب مؤكّد أو جهة بهاشها)، وهذا
--    تطابق عنوان لا إثبات هوية.
-- =====================================================================

-- 0) مصادر جديدة للجهات
ALTER TABLE public.cc_contacts DROP CONSTRAINT cc_contacts_source_check;
ALTER TABLE public.cc_contacts ADD CONSTRAINT cc_contacts_source_check
  CHECK (source IN ('auth','guest_support','support_pledge','admin','contact_form','inbound_email'));

-- 1) عناوين العملاء المحتملين (نصّ البريد خارج جداول cc_)
CREATE TABLE public.lead_addresses (
  contact_id UUID PRIMARY KEY REFERENCES public.cc_contacts(id),
  email      TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  email_hash TEXT NOT NULL UNIQUE CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2) المحادثات والرسائل والتذاكر
CREATE TABLE public.cc_conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id      UUID NOT NULL REFERENCES public.cc_contacts(id),
  channel         TEXT NOT NULL CHECK (channel IN ('email','form')),
  purpose         TEXT NOT NULL DEFAULT 'service' REFERENCES public.cc_purposes(key),
  category        TEXT NOT NULL DEFAULT 'general'
                  CHECK (category IN ('payment','claim','report','complaint','safeguarding','general')),
  restricted      BOOLEAN GENERATED ALWAYS AS (category = 'safeguarding') STORED,
  country         TEXT CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  subject         TEXT CHECK (subject IS NULL OR length(subject) <= 200),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_conversations_contact_idx ON public.cc_conversations (contact_id, last_message_at DESC);

CREATE TABLE public.cc_messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id     UUID NOT NULL REFERENCES public.cc_conversations(id),
  contact_id          UUID NOT NULL REFERENCES public.cc_contacts(id),
  direction           TEXT NOT NULL CHECK (direction IN ('in','out','note')),
  channel             TEXT NOT NULL CHECK (channel IN ('email','form','internal')),
  purpose             TEXT NOT NULL DEFAULT 'service' REFERENCES public.cc_purposes(key),
  body                TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
  attachment_names    TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(attachment_names) <= 20),
  sender_verified     BOOLEAN NOT NULL DEFAULT false,
  consent_text_version INTEGER,
  author              UUID,
  notification_id     UUID UNIQUE REFERENCES public.notifications(id) ON DELETE SET NULL,
  provider_message_id TEXT UNIQUE CHECK (provider_message_id IS NULL OR length(provider_message_id) <= 300),
  at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  purge_after         TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '3 years',
  CHECK (direction <> 'note' OR channel = 'internal'),
  CHECK (direction <> 'out' OR channel = 'email')
);
CREATE INDEX cc_messages_conversation_idx ON public.cc_messages (conversation_id, at);

CREATE TABLE public.cc_tickets (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id    UUID NOT NULL UNIQUE REFERENCES public.cc_conversations(id),
  status             TEXT NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','pending','waiting_contact','resolved','spam')),
  priority           TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  category           TEXT NOT NULL
                     CHECK (category IN ('payment','claim','report','complaint','safeguarding','general')),
  assignee           UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  country            TEXT CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  first_response_due TIMESTAMPTZ NOT NULL,
  resolve_due        TIMESTAMPTZ NOT NULL,
  first_responded_at TIMESTAMPTZ,
  resolved_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_tickets_queue_idx ON public.cc_tickets (status, first_response_due)
  WHERE status IN ('open','pending');

CREATE TABLE public.cc_ticket_events (
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id UUID NOT NULL REFERENCES public.cc_tickets(id),
  actor     UUID,
  type      TEXT NOT NULL CHECK (type IN ('opened','inbound','reopened','status','assigned','priority','category','responded')),
  data      JSONB NOT NULL DEFAULT '{}'::jsonb,
  at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_ticket_events_ticket_idx ON public.cc_ticket_events (ticket_id, id);

CREATE OR REPLACE FUNCTION public.cc_ticket_events_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_ticket_events_append_only' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_ticket_events_no_change BEFORE UPDATE OR DELETE ON public.cc_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.cc_ticket_events_immutable();
CREATE TRIGGER cc_ticket_events_no_truncate BEFORE TRUNCATE ON public.cc_ticket_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_ticket_events_immutable();

-- رموز الرد: التجزئة وحدها، لكل رسالة صادرة رمز.
CREATE TABLE public.cc_reply_tokens (
  hash            TEXT PRIMARY KEY CHECK (hash ~ '^[0-9a-f]{64}$'),
  message_id      UUID NOT NULL UNIQUE REFERENCES public.cc_messages(id),
  conversation_id UUID NOT NULL REFERENCES public.cc_conversations(id),
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- محاولات الاستقبال لحدّ المعدل: تجزئات فقط.
CREATE TABLE public.cc_intake_attempts (
  id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind     TEXT NOT NULL CHECK (kind IN ('form_ip','form_email','inbound_email')),
  key_hash TEXT NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_intake_attempts_key_idx ON public.cc_intake_attempts (kind, key_hash, at DESC);

ALTER TABLE public.lead_addresses     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_conversations   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_messages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_tickets         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_ticket_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_reply_tokens    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_intake_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_addresses, public.cc_conversations, public.cc_messages, public.cc_tickets,
              public.cc_ticket_events, public.cc_reply_tokens, public.cc_intake_attempts
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_ticket_events_id_seq, public.cc_intake_attempts_id_seq
  FROM PUBLIC, anon, authenticated;

-- 3) أدوات داخلية
CREATE OR REPLACE FUNCTION public.cc_token_hash(_token TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT encode(sha256(convert_to(_token, 'UTF8')), 'hex')
$$;

-- مواعيد SLA بالساعات (تطابق src/lib/contact-center/inbox.ts): حماية الطفل ساعة للرد الأول.
CREATE OR REPLACE FUNCTION public.cc_sla_hours(_category TEXT, _priority TEXT)
RETURNS INTEGER[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _category = 'safeguarding' THEN ARRAY[1, 24]
    WHEN _priority = 'urgent' THEN ARRAY[4, 24]
    WHEN _priority = 'high'   THEN ARRAY[8, 48]
    WHEN _priority = 'low'    THEN ARRAY[48, 120]
    ELSE ARRAY[24, 72] END
$$;

-- حدّ المعدل: يسجّل المحاولة ويعيد false متى تجاوزت الحدّ في الساعة.
CREATE OR REPLACE FUNCTION public.cc_intake_allow(_kind TEXT, _key_hash TEXT, _per_hour INTEGER)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_kind || ':' || _key_hash, 0));
  SELECT count(*) INTO _n FROM public.cc_intake_attempts
   WHERE kind = _kind AND key_hash = _key_hash AND at > now() - INTERVAL '1 hour';
  IF _n >= _per_hour THEN RETURN false; END IF;
  INSERT INTO public.cc_intake_attempts (kind, key_hash) VALUES (_kind, _key_hash);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cc_intake_allow(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;

-- الجهة لبريد غير مُثبت: جهة معروفة بهاشها (عضو أو ضيف) أو عميل محتمل؛ وإلا جهة lead جديدة.
CREATE OR REPLACE FUNCTION public.cc_contact_for_address(_email TEXT, _source TEXT, _locale TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_email_hash(_email); _id UUID;
BEGIN
  IF _h IS NULL OR length(btrim(_email)) > 320 OR btrim(_email) !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'bad_email' USING ERRCODE = '22023';
  END IF;
  SELECT public.cc_resolve(c.id) INTO _id FROM public.cc_contacts c
   WHERE c.email_hash = _h AND c.erased_at IS NULL LIMIT 1;
  IF _id IS NULL THEN
    SELECT public.cc_resolve(c.id) INTO _id FROM public.cc_contacts c
     WHERE c.user_id IS NOT NULL AND c.erased_at IS NULL AND public.cc_user_email_hash(c.user_id) = _h LIMIT 1;
  END IF;
  IF _id IS NULL THEN
    SELECT public.cc_resolve(l.contact_id) INTO _id FROM public.lead_addresses l WHERE l.email_hash = _h;
  END IF;
  IF _id IS NULL THEN
    INSERT INTO public.cc_contacts (kind, source, locale)
    VALUES ('lead', _source, CASE WHEN _locale = 'en' THEN 'en' ELSE 'ar' END)
    RETURNING id INTO _id;
    INSERT INTO public.lead_addresses (contact_id, email, email_hash) VALUES (_id, lower(btrim(_email)), _h);
    PERFORM public.cc_log('lead_created', _id, jsonb_build_object('source', _source, 'email_hash', _h));
  END IF;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_for_address(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- هل البريد مُثبت لهذه الجهة (حساب مؤكّد أو دافع ضيف)؟ بريد العميل المحتمل ليس مُثبتاً.
CREATE OR REPLACE FUNCTION public.cc_address_verified(_contact UUID, _hash TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.cc_contacts c WHERE c.id = _contact AND c.email_hash = _hash)
      OR EXISTS (SELECT 1 FROM public.cc_contacts c JOIN auth.users u ON u.id = c.user_id
                  WHERE c.id = _contact AND u.email_confirmed_at IS NOT NULL
                    AND public.cc_email_hash(u.email) = _hash)
$$;
REVOKE ALL ON FUNCTION public.cc_address_verified(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- محادثة جديدة مع تذكرتها وأول حدث.
CREATE OR REPLACE FUNCTION public.cc_conversation_open(
  _contact UUID, _channel TEXT, _category TEXT, _country TEXT, _subject TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cv UUID; _t UUID; _cat TEXT := COALESCE(_category, 'general');
        _prio TEXT := CASE WHEN COALESCE(_category, 'general') = 'safeguarding' THEN 'urgent' ELSE 'normal' END;
        _h INTEGER[];
BEGIN
  _h := public.cc_sla_hours(_cat, _prio);
  INSERT INTO public.cc_conversations (contact_id, channel, category, country, subject)
  VALUES (_contact, _channel, _cat, _country, NULLIF(left(btrim(COALESCE(_subject, '')), 200), ''))
  RETURNING id INTO _cv;
  INSERT INTO public.cc_tickets (conversation_id, priority, category, country, first_response_due, resolve_due)
  VALUES (_cv, _prio, _cat, _country, now() + make_interval(hours => _h[1]), now() + make_interval(hours => _h[2]))
  RETURNING id INTO _t;
  INSERT INTO public.cc_ticket_events (ticket_id, type, data)
  VALUES (_t, 'opened', jsonb_build_object('channel', _channel, 'category', _cat, 'priority', _prio));
  RETURN _cv;
END $$;
REVOKE ALL ON FUNCTION public.cc_conversation_open(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- أسماء المرفقات وحدها: تُقصّ وتُحدّ ولا يُحفظ محتوى.
CREATE OR REPLACE FUNCTION public.cc_clean_names(_names TEXT[])
RETURNS TEXT[] LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(array_agg(left(regexp_replace(n, '[[:cntrl:]]', '', 'g'), 200)), '{}')
    FROM (SELECT n FROM unnest(COALESCE(_names, '{}')) n WHERE length(btrim(n)) > 0 LIMIT 20) s
$$;

-- 4) نموذج التواصل العام (لدور الخدمة؛ captcha يُفحص في /api/comms/contact قبل النداء).
CREATE OR REPLACE FUNCTION public.public_contact_submit(
  _email TEXT, _category TEXT, _country TEXT, _subject TEXT, _body TEXT,
  _locale TEXT, _ip_hash TEXT, _consent_version INTEGER DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_email_hash(_email); _contact UUID; _cv UUID; _m UUID;
BEGIN
  IF _category IS NULL OR _category NOT IN ('payment','claim','report','complaint','safeguarding','general')
     OR (_country IS NOT NULL AND _country !~ '^[A-Z]{2}$')
     OR length(btrim(COALESCE(_body, ''))) NOT BETWEEN 10 AND 5000
     OR length(COALESCE(_subject, '')) > 200
     OR _ip_hash IS NULL OR _ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  IF _h IS NULL THEN RAISE EXCEPTION 'bad_email' USING ERRCODE = '22023'; END IF;
  -- خمس رسائل في الساعة لكل عنوان شبكة، وثلاث لكل بريد.
  IF NOT public.cc_intake_allow('form_ip', _ip_hash, 5)
     OR NOT public.cc_intake_allow('form_email', _h, 3) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;
  _contact := public.cc_contact_for_address(_email, 'contact_form', _locale);
  _cv := public.cc_conversation_open(_contact, 'form', _category, _country, _subject);
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body,
                                  sender_verified, consent_text_version)
  VALUES (_cv, _contact, 'in', 'form', btrim(_body), false, _consent_version)
  RETURNING id INTO _m;
  PERFORM public.cc_log('form_submit', _contact, jsonb_build_object('conversation', _cv, 'category', _category));
  RETURN jsonb_build_object('conversation_id', _cv, 'message_id', _m);
END $$;
REVOKE ALL ON FUNCTION public.public_contact_submit(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_contact_submit(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER)
  TO service_role;

-- 5) البريد الوارد (لدور الخدمة؛ التوقيع يُفحص في /api/comms/inbound).
--    برمز رد: المحادثة نفسها، والمنتهي أو المجهول مرفوض. بلا رمز: محادثة جديدة.
CREATE OR REPLACE FUNCTION public.cc_inbound_ingest(
  _provider_message_id TEXT, _from_email TEXT, _reply_token TEXT, _subject TEXT, _body TEXT,
  _attachment_names TEXT[] DEFAULT '{}')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_email_hash(_from_email); _tok public.cc_reply_tokens; _cv public.cc_conversations;
        _contact UUID; _cvid UUID; _t public.cc_tickets; _m UUID;
BEGIN
  IF _provider_message_id IS NULL OR length(_provider_message_id) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  IF _h IS NULL THEN RAISE EXCEPTION 'bad_email' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.cc_messages WHERE provider_message_id = _provider_message_id) THEN
    RETURN jsonb_build_object('duplicate', true);
  END IF;

  IF _reply_token IS NOT NULL THEN
    SELECT * INTO _tok FROM public.cc_reply_tokens WHERE hash = public.cc_token_hash(_reply_token);
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown_token' USING ERRCODE = 'P0002'; END IF;
    IF _tok.expires_at <= now() THEN RAISE EXCEPTION 'expired_token' USING ERRCODE = '22023'; END IF;
    SELECT * INTO _cv FROM public.cc_conversations WHERE id = _tok.conversation_id;
    _contact := public.cc_resolve(_cv.contact_id);
    _cvid := _cv.id;
  END IF;

  -- ثلاثون رسالة في الساعة لكل مرسل.
  IF NOT public.cc_intake_allow('inbound_email', _h, 30) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  IF _cvid IS NULL THEN
    _contact := public.cc_contact_for_address(_from_email, 'inbound_email', 'ar');
    _cvid := public.cc_conversation_open(_contact, 'email', 'general',
               (SELECT country FROM public.cc_contacts WHERE id = _contact), _subject);
  END IF;

  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, attachment_names,
                                  sender_verified, provider_message_id)
  VALUES (_cvid, _contact, 'in', 'email',
          left(COALESCE(NULLIF(btrim(_body), ''), '(بلا نص / no text)'), 20000),
          public.cc_clean_names(_attachment_names),
          public.cc_address_verified(_contact, _h), _provider_message_id)
  RETURNING id INTO _m;
  UPDATE public.cc_conversations SET last_message_at = now() WHERE id = _cvid;

  SELECT * INTO _t FROM public.cc_tickets WHERE conversation_id = _cvid FOR UPDATE;
  IF _tok.hash IS NOT NULL THEN
    IF _t.status IN ('resolved','waiting_contact') THEN
      UPDATE public.cc_tickets SET status = 'open', resolved_at = NULL, updated_at = now() WHERE id = _t.id;
      INSERT INTO public.cc_ticket_events (ticket_id, type, data)
      VALUES (_t.id, CASE WHEN _t.status = 'resolved' THEN 'reopened' ELSE 'inbound' END,
              jsonb_build_object('message', _m, 'from', _t.status));
    ELSE
      INSERT INTO public.cc_ticket_events (ticket_id, type, data) VALUES (_t.id, 'inbound', jsonb_build_object('message', _m));
    END IF;
  END IF;
  PERFORM public.cc_log('inbound_email', _contact, jsonb_build_object('conversation', _cvid,
    'threaded', _tok.hash IS NOT NULL, 'attachments_dropped', cardinality(public.cc_clean_names(_attachment_names))));
  RETURN jsonb_build_object('duplicate', false, 'conversation_id', _cvid, 'message_id', _m,
                            'threaded', _tok.hash IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.cc_inbound_ingest(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_inbound_ingest(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[]) TO service_role;

-- 6) الصادر: رسالة صادرة مرتبطة بإشعارها (تستعملها ردود المحادثة في المجموعة التالية).
CREATE OR REPLACE FUNCTION public.cc_message_out(_conversation UUID, _notification UUID, _body TEXT, _author UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _m UUID; _contact UUID;
BEGIN
  SELECT contact_id INTO _contact FROM public.cc_conversations WHERE id = _conversation;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, author, notification_id, sender_verified)
  VALUES (_conversation, _contact, 'out', 'email', _body, _author, _notification, true)
  RETURNING id INTO _m;
  UPDATE public.cc_conversations SET last_message_at = now() WHERE id = _conversation;
  RETURN _m;
END $$;
REVOKE ALL ON FUNCTION public.cc_message_out(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- رمز الرد يُصكّ لحظة الإرسال (المُصرِّف)، وتُحفظ تجزئته. إشعار بلا رسالة صادرة: false.
CREATE OR REPLACE FUNCTION public.cc_reply_mail_token(_notification UUID, _token_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _m public.cc_messages;
BEGIN
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'bad_hash' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _m FROM public.cc_messages WHERE notification_id = _notification AND direction = 'out';
  IF NOT FOUND THEN RETURN false; END IF;
  -- إعادة المحاولة تستبدل الرمز: الرسالة الخارجة فعلاً تحمل آخر رمز.
  DELETE FROM public.cc_reply_tokens WHERE message_id = _m.id;
  INSERT INTO public.cc_reply_tokens (hash, message_id, conversation_id, expires_at)
  VALUES (_token_hash, _m.id, _m.conversation_id, now() + INTERVAL '60 days');
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cc_reply_mail_token(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_reply_mail_token(UUID, TEXT) TO service_role;

-- 7) بريد الجهة: العميل المحتمل يُقرأ من lead_addresses داخل الدوال وحدها.
CREATE OR REPLACE FUNCTION public.cc_contact_email(_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT u.email FROM public.cc_contacts c JOIN auth.users u ON u.id = c.user_id WHERE c.id = _id),
    (SELECT g.payer_email FROM public.guest_supports g
       JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
      WHERE l.contact_id IN (SELECT public.cc_family(_id)) AND g.payer_email IS NOT NULL
      ORDER BY g.created_at DESC LIMIT 1),
    (SELECT a.email FROM public.lead_addresses a WHERE a.contact_id IN (SELECT public.cc_family(_id))
      ORDER BY a.created_at DESC LIMIT 1))
$$;
REVOKE ALL ON FUNCTION public.cc_contact_email(UUID) FROM PUBLIC, anon, authenticated;

-- نصّ الموافقة الظاهر في النموذج (لدور الخدمة، للمسار العام).
GRANT EXECUTE ON FUNCTION public.cc_consent_text_current(TEXT, TEXT) TO service_role;
