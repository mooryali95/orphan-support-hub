-- =====================================================================
-- مركز التواصل، المرحلة الثانية، المجموعة ٣: الرد من التذكرة، والردود الجاهزة، وتذاكر الجهة.
-- Contact center phase 2, group 3: ticket replies, saved replies, contact tickets.
-- التصميم: docs/design/contact-center.ar.md (القسم ٨ والقسم ١٠ والمرحلة الثانية).
--
-- القواعد:
--  * الرد من التذكرة لغرض service وحده وبمستوى anonymous، عبر cc_enqueue فتنطبق البوابة
--    والتعليق والإيقاف. نص القالب من cc_service_templates أو نص حرّ بلا متغيرات ({{ مرفوض).
--  * الرسالة الصادرة تُسجَّل في cc_messages بمعرّف الإشعار، فيسكّ السحب رمز reply+ لها.
--    إن منعتها البوابة لا تُسجَّل رسالة صادرة ولا يُحسب رد أول، ويُعاد سبب المنع.
--  * العميل المحتمل (lead) عنوانه في lead_addresses: هاشه يدخل البوابة (الإيقاف يسري
--    عليه) ويثبت العنوان في cc_enqueue. cc_contact_address_hash هو المصدر الواحد.
--  * الردود الجاهزة نصوص مشتركة بلا متغيرات: العامة يكتبها المدير، وردود الدولة مشرفها.
--  * تذاكر الجهة في بطاقتها بعناوين مقنّعة، وتذاكر الحماية لضابطها وحده.
-- =====================================================================

-- 1) هاش عنوان الجهة: الحساب، ثم هاش الجهة، ثم عنوان العميل المحتمل.
CREATE OR REPLACE FUNCTION public.cc_contact_address_hash(_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.cc_user_email_hash(c.user_id), c.email_hash,
    (SELECT a.email_hash FROM public.lead_addresses a
      WHERE a.contact_id IN (SELECT public.cc_family(c.id)) ORDER BY a.created_at LIMIT 1))
    FROM public.cc_contacts c WHERE c.id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_contact_address_hash(UUID) FROM PUBLIC, anon, authenticated;

-- 2) البوابة وcc_enqueue كما هما، مع هاش العنوان الموحّد.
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

  _hash := public.cc_contact_address_hash(_c.id);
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
    IF _email IS NULL OR public.cc_email_hash(_email) IS DISTINCT FROM public.cc_contact_address_hash(_c.id) THEN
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

-- 3) الردود الجاهزة
CREATE TABLE public.cc_saved_replies (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title      TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 80),
  body_ar    TEXT NOT NULL CHECK (length(btrim(body_ar)) BETWEEN 1 AND 5000 AND position('{{' IN body_ar) = 0),
  body_en    TEXT CHECK (body_en IS NULL OR (length(btrim(body_en)) BETWEEN 1 AND 5000 AND position('{{' IN body_en) = 0)),
  country    TEXT CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  created_by UUID NOT NULL,
  updated_by UUID NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.cc_saved_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_saved_replies FROM PUBLIC, anon, authenticated;

-- هل يحرّر المستخدم ردود هذا النطاق؟ العامة للمدير، وردود الدولة للمدير أو مشرفها.
CREATE OR REPLACE FUNCTION public.cc_saved_reply_can_edit(_country TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin() OR (_country IS NOT NULL AND public.country_can(_country, 'manage'))
$$;
REVOKE ALL ON FUNCTION public.cc_saved_reply_can_edit(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_saved_reply_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin() OR EXISTS (
       SELECT 1 FROM public.country_staff s WHERE s.user_id = auth.uid())) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'body_ar', r.body_ar, 'body_en', r.body_en, 'country', r.country,
      'can_edit', public.cc_saved_reply_can_edit(r.country), 'updated_at', r.updated_at)
      ORDER BY r.country NULLS FIRST, r.title)
    FROM public.cc_saved_replies r
   WHERE r.active AND (r.country IS NULL OR public.cc_can_see(r.country))), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.cc_saved_reply_save(
  _id UUID, _title TEXT, _body_ar TEXT, _body_en TEXT, _country TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _old public.cc_saved_replies; _new UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  _country := NULLIF(upper(btrim(COALESCE(_country, ''))), '');
  IF length(btrim(COALESCE(_title, ''))) NOT BETWEEN 2 AND 80
     OR length(btrim(COALESCE(_body_ar, ''))) NOT BETWEEN 1 AND 5000
     OR length(COALESCE(_body_en, '')) > 5000
     OR position('{{' IN COALESCE(_body_ar, '') || COALESCE(_body_en, '')) > 0
     OR (_country IS NOT NULL AND _country !~ '^[A-Z]{2}$') THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  IF NOT public.cc_saved_reply_can_edit(_country) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _id IS NULL THEN
    INSERT INTO public.cc_saved_replies (title, body_ar, body_en, country, created_by, updated_by)
    VALUES (btrim(_title), btrim(_body_ar), NULLIF(btrim(COALESCE(_body_en, '')), ''), _country, auth.uid(), auth.uid())
    RETURNING id INTO _new;
  ELSE
    SELECT * INTO _old FROM public.cc_saved_replies WHERE id = _id AND active;
    IF NOT FOUND OR NOT (_old.country IS NULL OR public.cc_can_see(_old.country)) THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT public.cc_saved_reply_can_edit(_old.country) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
    UPDATE public.cc_saved_replies SET title = btrim(_title), body_ar = btrim(_body_ar),
           body_en = NULLIF(btrim(COALESCE(_body_en, '')), ''), country = _country,
           updated_by = auth.uid(), updated_at = now()
     WHERE id = _id RETURNING id INTO _new;
  END IF;
  PERFORM public.cc_log('saved_reply', NULL, jsonb_build_object('id', _new, 'country', _country,
    'op', CASE WHEN _id IS NULL THEN 'create' ELSE 'update' END));
  RETURN _new;
END $$;

CREATE OR REPLACE FUNCTION public.cc_saved_reply_archive(_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _old public.cc_saved_replies;
BEGIN
  SELECT * INTO _old FROM public.cc_saved_replies WHERE id = _id AND active;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (_old.country IS NULL OR public.cc_can_see(_old.country)) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.cc_saved_reply_can_edit(_old.country) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  UPDATE public.cc_saved_replies SET active = false, updated_by = auth.uid(), updated_at = now() WHERE id = _id;
  PERFORM public.cc_log('saved_reply', NULL, jsonb_build_object('id', _id, 'op', 'archive'));
END $$;

-- 4) الرد من التذكرة: قالب خدمة أو نص حرّ، لغرض service، عبر cc_enqueue.
--    عشرة ردود للتذكرة في اليوم. الصادر يُسجَّل فقط إن لم تمنعه البوابة.
CREATE OR REPLACE FUNCTION public.cc_ticket_reply(_id UUID, _template TEXT, _body TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act'); _cv public.cc_conversations;
        _c public.cc_contacts; _tpl public.cc_service_templates; _title TEXT; _text TEXT;
        _r JSONB; _n INTEGER; _m UUID;
BEGIN
  PERFORM public.cc_ticket_open_check(_t);
  IF (_template IS NULL) = (_body IS NULL) THEN RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _cv FROM public.cc_conversations WHERE id = _t.conversation_id;
  SELECT * INTO _c FROM public.cc_contacts WHERE id = public.cc_resolve(_cv.contact_id);
  IF _template IS NOT NULL THEN
    SELECT * INTO _tpl FROM public.cc_service_templates WHERE key = _template AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'bad_template' USING ERRCODE = '22023'; END IF;
    _title := CASE WHEN _c.locale = 'en' THEN _tpl.title_en ELSE _tpl.title_ar END;
    _text := CASE WHEN _c.locale = 'en' THEN _tpl.body_en ELSE _tpl.body_ar END;
  ELSE
    IF length(btrim(_body)) NOT BETWEEN 1 AND 5000 OR position('{{' IN _body) > 0 THEN
      RAISE EXCEPTION 'bad_body' USING ERRCODE = '22023';
    END IF;
    _title := CASE WHEN _c.locale = 'en' THEN 'A reply from the Kahatayn service team'
                   ELSE 'ردّ من فريق الخدمة في كهاتين' END;
    _text := btrim(_body);
  END IF;
  SELECT count(*) INTO _n FROM public.cc_ticket_events
   WHERE ticket_id = _id AND type = 'replied' AND at > now() - INTERVAL '1 day';
  IF _n >= 10 THEN RAISE EXCEPTION 'reply_cap' USING ERRCODE = '54000'; END IF;

  _r := public.cc_enqueue(_c.id, 'service', 'other'::public.notification_kind, _title, _text,
    NULL, 'cc_ticket', _t.id, 'email', 'anonymous', NULL, NULL,
    CASE WHEN _c.user_id IS NULL THEN public.cc_contact_email(_c.id) END);

  IF _r->>'state' IS DISTINCT FROM 'skipped' THEN
    INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, purpose, body, author, notification_id)
    VALUES (_cv.id, _cv.contact_id, 'out', 'email', 'service', _text, auth.uid(), (_r->>'id')::uuid)
    RETURNING id INTO _m;
    UPDATE public.cc_conversations SET last_message_at = now() WHERE id = _cv.id;
    IF _t.status IN ('open','pending') THEN
      UPDATE public.cc_tickets SET status = 'waiting_contact' WHERE id = _id;
    END IF;
  END IF;
  PERFORM public.cc_ticket_event(_id, 'replied', jsonb_build_object(
    'template', _template, 'free_text', _template IS NULL, 'state', _r->>'state', 'reason', _r->>'reason',
    'message', _m));
  PERFORM public.cc_log('ticket_reply', _c.id, jsonb_build_object('ticket', _id, 'template', _template,
    'notification_id', _r->>'id', 'state', _r->>'state', 'reason', _r->>'reason'));
  RETURN jsonb_build_object('state', _r->>'state', 'reason', _r->>'reason', 'message', _m);
END $$;

ALTER TABLE public.cc_ticket_events DROP CONSTRAINT cc_ticket_events_type_check;
ALTER TABLE public.cc_ticket_events ADD CONSTRAINT cc_ticket_events_type_check
  CHECK (type IN ('opened','inbound','reopened','status','assigned','priority','category','responded',
                  'note','merged','closed','escalated','replied'));

-- 5) تذاكر الجهة لبطاقتها: عناوين مقنّعة بلا نص، والحماية لضابطها وحده.
CREATE OR REPLACE FUNCTION public.cc_contact_tickets(_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts := public.cc_scoped(_id, 'read'); _officer BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'status', t.status, 'priority', t.priority, 'category', t.category, 'country', t.country,
      'subject_masked', public.cc_mask_text(v.subject), 'created_at', t.created_at,
      'merged_into', t.merged_into, 'close_reason', t.close_reason,
      'breach', public.cc_ticket_breach(t)) ORDER BY t.created_at DESC)
    FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
   WHERE v.contact_id IN (SELECT public.cc_family(_c.id))
     AND CASE WHEN t.category = 'safeguarding' THEN _officer ELSE public.cc_can_see(t.country) END), '[]'::jsonb);
END $$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['cc_saved_reply_list()','cc_saved_reply_save(uuid,text,text,text,text)',
    'cc_saved_reply_archive(uuid)','cc_ticket_reply(uuid,text,text)','cc_contact_tickets(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- 6) رفع تذكرة إلى طابور حماية الطفل: باتجاه واحد، لكل من يرى التذكرة (حتى المشاهد)،
--    بسبب مكتوب. تصير عاجلة، يُلغى إسنادها، وتخرج من وصول فريق الدولة فوراً.
--    لا رجوع عنها إلا بإغلاق ضابط الحماية بعد تصعيد.
ALTER TABLE public.cc_safeguarding_audit DROP CONSTRAINT cc_safeguarding_audit_action_check;
ALTER TABLE public.cc_safeguarding_audit ADD CONSTRAINT cc_safeguarding_audit_action_check
  CHECK (action IN ('grant','revoke','view','escalate','close','flag'));

CREATE OR REPLACE FUNCTION public.cc_ticket_flag_safeguarding(_id UUID, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'read'); _d TIMESTAMPTZ[];
BEGIN
  IF _t.category = 'safeguarding' THEN RETURN; END IF;  -- مرفوعة مسبقاً: لا شيء يتغيّر
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  _d := public.cc_sla_due(now(), 'safeguarding', 'urgent');
  UPDATE public.cc_tickets SET category = 'safeguarding', priority = 'urgent', assignee = NULL,
         status = CASE WHEN status IN ('resolved','spam') AND merged_into IS NULL THEN 'open' ELSE status END,
         resolved_at = CASE WHEN merged_into IS NULL THEN NULL ELSE resolved_at END,
         close_reason = CASE WHEN merged_into IS NULL THEN NULL ELSE close_reason END,
         first_responded_at = NULL, first_response_due = _d[1], resolve_due = _d[2]
   WHERE id = _id;
  UPDATE public.cc_conversations SET category = 'safeguarding' WHERE id = _t.conversation_id;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason)
  VALUES (auth.uid(), 'flag', _id, btrim(_reason));
  PERFORM public.cc_ticket_event(_id, 'category', jsonb_build_object('from', _t.category, 'to', 'safeguarding',
    'priority_from', _t.priority, 'assignee_from', _t.assignee));
END $$;
REVOKE ALL ON FUNCTION public.cc_ticket_flag_safeguarding(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_ticket_flag_safeguarding(UUID, TEXT) TO authenticated;
