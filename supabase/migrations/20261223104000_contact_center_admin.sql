-- مركز التواصل، المجموعة ٤: وظيفة «التواصل» في الإدارة.
-- بطاقة الجهة بجدولها الزمني (الرسائل والمدفوعات والربط والموافقات والملاحظات)، وملاحظات
-- داخلية لا تُرسل أبداً، وردّ فردي من قالب خدمة يمرّ ببوابة الإرسال (cc_enqueue)، وكشف بريد
-- مدقَّق بحدّ يومي، وأحداث الارتداد والشكوى من مزوّد البريد (لدور الخدمة، بتوقيع على الخادم)
-- تضيف إيقافاً، وتأكيدات SPF وDKIM وDMARC اليدوية من المشرفين في سجلّ للإضافة فقط.
-- نطاق فرق الدول: كل دالة تفحص البلد قبل أي شيء، والجهة في دولة أخرى تعطي not_found كالمعدومة.

-- 1) الملاحظات الداخلية: للإضافة فقط، ولا تدخل أي رسالة.
CREATE TABLE public.cc_notes (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id UUID NOT NULL REFERENCES public.cc_contacts(id),
  author     UUID NOT NULL,
  body       TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_notes_contact_idx ON public.cc_notes (contact_id, at DESC);

-- 2) قوالب الخدمة للرد الفردي: بلا أي متغيّر طفل، فمستواها anonymous.
CREATE TABLE public.cc_service_templates (
  key       TEXT PRIMARY KEY CHECK (key ~ '^[a-z_]{3,40}$'),
  title_ar  TEXT NOT NULL,
  title_en  TEXT NOT NULL,
  body_ar   TEXT NOT NULL,
  body_en   TEXT NOT NULL,
  min_level TEXT NOT NULL DEFAULT 'anonymous' CHECK (min_level = 'anonymous'),
  active    BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO public.cc_service_templates (key, title_ar, title_en, body_ar, body_en) VALUES
  ('reply_received', 'وصلتنا رسالتك', 'We received your message',
   'شكراً لتواصلك مع كهاتين. وصلتنا رسالتك وسيعود إليك فريق الخدمة بالجواب في أقرب وقت.',
   'Thank you for contacting Kahatayn. We received your message and the service team will reply as soon as possible.'),
  ('payment_confirmed', 'تأكيد وصول دعمك', 'Your support was received',
   'نؤكد لك وصول دعمك. تجد الإيصال ومبلغه في صفحة الشكر أو في حسابك إن كان مرتبطاً.',
   'We confirm that your support was received. Your receipt and its amount are on the thanks page, or in your account if it is linked.'),
  ('claim_help', 'ربط دعمك بحساب', 'Linking your support to an account',
   'لربط دعمك بحساب افتح رابط الإيصال الذي وصلك بالبريد، ثم سجّل الدخول بالبريد نفسه الذي دفعت به.',
   'To link your support to an account, open the receipt link you received by email, then sign in with the same email you paid with.');

-- 3) أحداث مزوّد البريد: معرّف الحدث فريد فلا يتكرر الأثر، والبريد هاش فقط.
CREATE TABLE public.cc_provider_events (
  event_id     TEXT PRIMARY KEY CHECK (length(event_id) BETWEEN 1 AND 200),
  provider     TEXT NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,40}$'),
  type         TEXT NOT NULL CHECK (type IN ('hard_bounce','complaint','soft_bounce')),
  address_hash TEXT NOT NULL CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4) تأكيدات توثيق نطاق البريد اليدوية: للإضافة فقط.
CREATE TABLE public.cc_email_auth_checks (
  id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  record TEXT NOT NULL CHECK (record IN ('spf','dkim','dmarc')),
  domain TEXT NOT NULL CHECK (domain ~ '^[a-z0-9.-]{3,253}$'),
  state  TEXT NOT NULL CHECK (state IN ('confirmed','revoked')),
  note   TEXT NOT NULL CHECK (length(btrim(note)) BETWEEN 5 AND 500),
  actor  UUID NOT NULL,
  at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.cc_admin_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '%_append_only', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_notes_no_change BEFORE UPDATE OR DELETE ON public.cc_notes
  FOR EACH ROW EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_notes_no_truncate BEFORE TRUNCATE ON public.cc_notes
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_email_auth_no_change BEFORE UPDATE OR DELETE ON public.cc_email_auth_checks
  FOR EACH ROW EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_email_auth_no_truncate BEFORE TRUNCATE ON public.cc_email_auth_checks
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_admin_append_only();

ALTER TABLE public.cc_notes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_service_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_provider_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_email_auth_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_notes, public.cc_service_templates, public.cc_provider_events,
              public.cc_email_auth_checks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_notes_id_seq, public.cc_email_auth_checks_id_seq
  FROM PUBLIC, anon, authenticated;

-- 5) النطاق: الجهة المرئية أو not_found، ثم الصلاحية المطلوبة أو forbidden.
--    read: كل الفريق. reply: المشرف ومدخل البيانات. reveal: المشرف بجلسة قوية، أو المدير.
CREATE OR REPLACE FUNCTION public.cc_scoped(_id UUID, _need TEXT)
RETURNS public.cc_contacts LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts;
BEGIN
  SELECT * INTO _c FROM public.cc_contacts WHERE id = _id AND erased_at IS NULL;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.cc_can_see(_c.country) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF public.is_admin() OR _need = 'read'
     OR (_need = 'reply' AND public.country_can(_c.country, 'upload'))
     OR (_need = 'reveal' AND public.country_can(_c.country, 'manage')) THEN
    RETURN _c;
  END IF;
  RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.cc_scoped(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- الجهة ومن دُمج فيها.
CREATE OR REPLACE FUNCTION public.cc_family(_id UUID)
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.cc_contacts WHERE id = _id OR public.cc_resolve(id) = _id
$$;
REVOKE ALL ON FUNCTION public.cc_family(UUID) FROM PUBLIC, anon, authenticated;

-- البريد الصريح للجهة: يُقرأ داخل الدوال وحدها.
CREATE OR REPLACE FUNCTION public.cc_contact_email(_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT u.email FROM public.cc_contacts c JOIN auth.users u ON u.id = c.user_id WHERE c.id = _id),
    (SELECT g.payer_email FROM public.guest_supports g
       JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
      WHERE l.contact_id IN (SELECT public.cc_family(_id)) AND g.payer_email IS NOT NULL
      ORDER BY g.created_at DESC LIMIT 1))
$$;
REVOKE ALL ON FUNCTION public.cc_contact_email(UUID) FROM PUBLIC, anon, authenticated;

-- 6) الجدول الزمني: بلا معرّف طفل ولا اسمه ولا صورته. عنوان الرسالة يظهر لقوالب الخدمة
--    وحدها، وما عداها يُعرض بغرضه ونوعه فقط.
CREATE OR REPLACE FUNCTION public.cc_contact_timeline(_id UUID, _limit INTEGER DEFAULT 100)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts;
BEGIN
  _c := public.cc_scoped(_id, 'read');
  RETURN jsonb_build_object(
    'contact', public.cc_contact_card(_c.id),
    'items', COALESCE((SELECT jsonb_agg(x.item ORDER BY x.at DESC) FROM (
      SELECT t.at, t.item FROM (
        SELECT n.created_at AS at, jsonb_build_object('type', 'message', 'at', n.created_at,
                 'purpose', n.purpose, 'channel', n.channel, 'kind', n.kind,
                 'state', n.email_state, 'reason', n.email_skip_reason,
                 'title', CASE WHEN n.purpose = 'service' AND n.entity = 'cc_reply' THEN n.title END) AS item
          FROM public.notifications n
         WHERE n.contact_id IN (SELECT public.cc_family(_c.id))
        UNION ALL
        SELECT g.created_at, jsonb_build_object('type', 'payment', 'at', g.created_at, 'source', 'guest',
                 'amount', COALESCE(g.paid_amount, g.amount), 'currency', COALESCE(g.paid_currency, g.currency),
                 'refunded_amount', g.refunded_amount, 'status', g.status, 'country', g.country_code,
                 'receipt_no', g.receipt_no)
          FROM public.guest_supports g
          JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
         WHERE l.contact_id IN (SELECT public.cc_family(_c.id))
        UNION ALL
        SELECT g.claimed_at, jsonb_build_object('type', 'claim', 'at', g.claimed_at,
                 'receipt_no', g.receipt_no, 'country', g.country_code)
          FROM public.guest_supports g
          JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
         WHERE l.contact_id IN (SELECT public.cc_family(_c.id)) AND g.claimed_at IS NOT NULL
        UNION ALL
        SELECT p.created_at, jsonb_build_object('type', 'payment', 'at', p.created_at, 'source', 'pledge',
                 'amount', p.amount, 'currency', p.currency, 'status', p.status)
          FROM public.support_pledges p
          JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
         WHERE l.contact_id IN (SELECT public.cc_family(_c.id))
        UNION ALL
        SELECT e.at, jsonb_build_object('type', 'consent', 'at', e.at, 'purpose', e.purpose,
                 'channel', e.channel, 'action', e.action, 'source', e.source)
          FROM public.cc_consent_events e
         WHERE e.contact_id IN (SELECT public.cc_family(_c.id))
        UNION ALL
        SELECT o.at, jsonb_build_object('type', 'note', 'at', o.at, 'body', o.body,
                 'mine', o.author = auth.uid())
          FROM public.cc_notes o
         WHERE o.contact_id IN (SELECT public.cc_family(_c.id))
      ) t ORDER BY t.at DESC LIMIT LEAST(GREATEST(COALESCE(_limit, 100), 1), 300)) x), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_timeline(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_timeline(UUID, INTEGER) TO authenticated;

-- 7) ملاحظة داخلية.
CREATE OR REPLACE FUNCTION public.cc_note_add(_id UUID, _body TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _n BIGINT;
BEGIN
  _c := public.cc_scoped(_id, 'reply');
  IF _body IS NULL OR length(btrim(_body)) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'bad_note' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_notes (contact_id, author, body) VALUES (_c.id, auth.uid(), btrim(_body))
  RETURNING id INTO _n;
  PERFORM public.cc_log('note', _c.id, jsonb_build_object('note_id', _n));
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.cc_note_add(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_note_add(UUID, TEXT) TO authenticated;

-- 8) قوالب الخدمة لمن يرد.
CREATE OR REPLACE FUNCTION public.cc_service_templates_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin() OR EXISTS (
       SELECT 1 FROM public.country_staff s WHERE s.user_id = auth.uid())) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('key', key, 'title_ar', title_ar,
           'title_en', title_en, 'body_ar', body_ar, 'body_en', body_en) ORDER BY key)
    FROM public.cc_service_templates WHERE active), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_service_templates_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_service_templates_list() TO authenticated;

-- 9) رد فردي من قالب خدمة عبر cc_enqueue (والبوابة فيها). ثلاثة ردود للجهة في اليوم.
CREATE OR REPLACE FUNCTION public.cc_reply_send(_id UUID, _template TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _t public.cc_service_templates; _r JSONB; _n INTEGER;
BEGIN
  _c := public.cc_scoped(_id, 'reply');
  SELECT * INTO _t FROM public.cc_service_templates WHERE key = _template AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'bad_template' USING ERRCODE = '22023'; END IF;
  SELECT count(*) INTO _n FROM public.cc_audit
   WHERE action = 'reply' AND contact_id = _c.id AND at > now() - INTERVAL '1 day';
  IF _n >= 3 THEN RAISE EXCEPTION 'reply_cap' USING ERRCODE = '54000'; END IF;

  _r := public.cc_enqueue(
    _c.id, 'service', 'other'::public.notification_kind,
    CASE WHEN _c.locale = 'en' THEN _t.title_en ELSE _t.title_ar END,
    CASE WHEN _c.locale = 'en' THEN _t.body_en ELSE _t.body_ar END,
    NULL, 'cc_reply', NULL, 'email', _t.min_level, NULL, NULL,
    CASE WHEN _c.user_id IS NULL THEN public.cc_contact_email(_c.id) END);
  PERFORM public.cc_log('reply', _c.id, jsonb_build_object('template', _t.key,
    'notification_id', _r->>'id', 'state', _r->>'state', 'reason', _r->>'reason'));
  RETURN _r;
END $$;
REVOKE ALL ON FUNCTION public.cc_reply_send(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_reply_send(UUID, TEXT) TO authenticated;

-- 10) كشف البريد: سبب مكتوب، ويُسجَّل بهاش البريد لا نصّه، وعشرة كشوف للفرد في اليوم.
CREATE OR REPLACE FUNCTION public.cc_contact_reveal(_id UUID, _reason TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _email TEXT; _n INTEGER;
BEGIN
  _c := public.cc_scoped(_id, 'reveal');
  IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO _n FROM public.cc_audit
   WHERE action = 'reveal' AND actor = auth.uid() AND at > now() - INTERVAL '1 day';
  IF _n >= public.cc_reveal_daily_cap() THEN RAISE EXCEPTION 'reveal_cap' USING ERRCODE = '54000'; END IF;
  _email := public.cc_contact_email(_c.id);
  IF _email IS NULL THEN RAISE EXCEPTION 'no_address' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.cc_log('reveal', _c.id, jsonb_build_object('reason', btrim(_reason),
    'email_hash', public.cc_email_hash(_email)));
  RETURN _email;
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_reveal(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_reveal(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_reveal_daily_cap()
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$ SELECT 10 $$;

-- 11) حدث مزوّد البريد (لدور الخدمة وحده؛ التوقيع يُفحص في /api/comms/email-events).
--     الارتداد الصلب والشكوى يضيفان إيقافاً عاماً، والارتداد المؤقت يُسجَّل بلا إيقاف.
CREATE OR REPLACE FUNCTION public.cc_provider_event(_provider TEXT, _event_id TEXT, _type TEXT, _email TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _h TEXT := public.cc_email_hash(_email); _new INTEGER; _contact UUID;
BEGIN
  IF _h IS NULL OR _type NOT IN ('hard_bounce','complaint','soft_bounce') THEN
    RAISE EXCEPTION 'bad_event' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_provider_events (event_id, provider, type, address_hash)
  VALUES (_event_id, _provider, _type, _h) ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS _new = ROW_COUNT;
  IF _new = 0 THEN RETURN jsonb_build_object('duplicate', true, 'suppressed', false); END IF;
  IF _type IN ('hard_bounce','complaint') THEN
    INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
    VALUES (_h, 'email', 'all', _type, 'provider') ON CONFLICT DO NOTHING;
  END IF;
  SELECT c.id INTO _contact FROM public.cc_contacts c
   WHERE c.email_hash = _h OR public.cc_user_email_hash(c.user_id) = _h LIMIT 1;
  PERFORM public.cc_log('provider_event', public.cc_resolve(_contact),
    jsonb_build_object('provider', _provider, 'type', _type, 'email_hash', _h));
  RETURN jsonb_build_object('duplicate', false, 'suppressed', _type <> 'soft_bounce');
END $$;
REVOKE ALL ON FUNCTION public.cc_provider_event(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_provider_event(TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 12) توثيق نطاق البريد: تأكيد يدوي من مشرف بعد فحص DNS بنفسه، ويُسحب بسبب.
CREATE OR REPLACE FUNCTION public.admin_email_auth_set(_record TEXT, _domain TEXT, _state TEXT, _note TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id BIGINT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _record NOT IN ('spf','dkim','dmarc') OR _state NOT IN ('confirmed','revoked')
     OR lower(btrim(COALESCE(_domain, ''))) !~ '^[a-z0-9.-]{3,253}$'
     OR length(btrim(COALESCE(_note, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_email_auth_checks (record, domain, state, note, actor)
  VALUES (_record, lower(btrim(_domain)), _state, btrim(_note), auth.uid()) RETURNING id INTO _id;
  PERFORM public.cc_log('email_auth_' || _state, NULL,
    jsonb_build_object('record', _record, 'domain', lower(btrim(_domain))));
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_email_auth_set(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_email_auth_set(TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_email_auth_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('record', r.record, 'domain', r.domain,
           'state', r.state, 'note', r.note, 'at', r.at, 'mine', r.actor = auth.uid()) ORDER BY r.record)
    FROM (SELECT DISTINCT ON (record) * FROM public.cc_email_auth_checks ORDER BY record, id DESC) r),
    '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.admin_email_auth_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_email_auth_overview() TO authenticated;
