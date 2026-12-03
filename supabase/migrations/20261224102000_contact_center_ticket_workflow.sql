-- =====================================================================
-- مركز التواصل، المرحلة الثانية، المجموعة ٢: سير التذاكر وحماية الطفل.
-- Contact center phase 2, group 2: ticket workflow and safeguarding.
-- التصميم: docs/design/contact-center.ar.md (القسم ٨ والقسم ١٠ والمرحلة الثانية).
--
-- القواعد:
--  * كل دالة تفحص نطاق التذكرة قبل أيّ شيء (cc_ticket_scoped): تذكرة في دولة أخرى
--    أو مقيّدة أو معدومة تعطي not_found نفسه.
--  * فئة حماية الطفل (restricted) لا يراها إلا مدير يحمل علامة ضابط الحماية
--    (cc_safeguarding_officers، يمنحها مدير آخر بسبب، ومدقّقة)، ولا يراها فريق دولة أبداً.
--  * لا تُغلق تذكرة حماية بلا سجل تصعيد (cc_safeguarding_escalations، للإضافة فقط).
--  * SLA: حماية الطفل والعاجل بساعات الساعة، وما عداهما بساعات عمل بسيطة
--    (الأحد إلى الخميس، ٨ إلى ١٦ بتوقيت الرياض، بلا عطل رسمية). يطابقه
--    src/lib/contact-center/tickets.ts.
--  * القائمة لا تعرض نصّ الرسالة أبداً، والعنوان مقنّع (cc_mask_text) لأن الوارد قد يحمل
--    اسم طفل. النص في عرض التذكرة وحده، لمن يملك العمل عليها.
--  * الملاحظة الداخلية رسالة note بلا إشعار، فلا تُرسل أبداً (قيد على الجدول).
-- =====================================================================

-- 1) أعمدة سير العمل
ALTER TABLE public.cc_tickets
  ADD COLUMN merged_into  UUID REFERENCES public.cc_tickets(id),
  ADD COLUMN close_reason TEXT CHECK (close_reason IS NULL OR close_reason IN
    ('answered','no_response','duplicate','spam','out_of_scope','escalated_external')),
  ADD COLUMN escalated_at TIMESTAMPTZ,
  ADD CONSTRAINT cc_tickets_not_self_merged CHECK (merged_into IS NULL OR merged_into <> id);

ALTER TABLE public.cc_ticket_events DROP CONSTRAINT cc_ticket_events_type_check;
ALTER TABLE public.cc_ticket_events ADD CONSTRAINT cc_ticket_events_type_check
  CHECK (type IN ('opened','inbound','reopened','status','assigned','priority','category','responded',
                  'note','merged','closed','escalated'));

-- الملاحظة لا تحمل إشعاراً أبداً.
ALTER TABLE public.cc_messages ADD CONSTRAINT cc_messages_note_never_sent
  CHECK (direction <> 'note' OR notification_id IS NULL);

-- 2) ضباط الحماية: علامة على حساب مدير، يمنحها ويسحبها مدير آخر، وسجلّها للإضافة فقط.
CREATE TABLE public.cc_safeguarding_officers (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by UUID NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE public.cc_safeguarding_audit (
  id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor   UUID,
  action  TEXT NOT NULL CHECK (action IN ('grant','revoke','view','escalate','close')),
  subject UUID,
  ticket  UUID,
  reason  TEXT,
  at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- سجل التصعيد الإلزامي: إلى من، ومرجعه، وملاحظة. للإضافة فقط.
CREATE TABLE public.cc_safeguarding_escalations (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id  UUID NOT NULL REFERENCES public.cc_tickets(id),
  officer    UUID NOT NULL,
  escalated_to TEXT NOT NULL CHECK (escalated_to IN
    ('wamy_safeguarding_lead','country_office_lead','child_services','police','other')),
  reference  TEXT CHECK (reference IS NULL OR length(reference) <= 200),
  note       TEXT NOT NULL CHECK (length(btrim(note)) BETWEEN 10 AND 2000),
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_safeguarding_escalations_ticket_idx ON public.cc_safeguarding_escalations (ticket_id, at);

CREATE TRIGGER cc_safeguarding_audit_no_change BEFORE UPDATE OR DELETE ON public.cc_safeguarding_audit
  FOR EACH ROW EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_safeguarding_audit_no_truncate BEFORE TRUNCATE ON public.cc_safeguarding_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_safeguarding_escalations_no_change BEFORE UPDATE OR DELETE ON public.cc_safeguarding_escalations
  FOR EACH ROW EXECUTE FUNCTION public.cc_admin_append_only();
CREATE TRIGGER cc_safeguarding_escalations_no_truncate BEFORE TRUNCATE ON public.cc_safeguarding_escalations
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_admin_append_only();

ALTER TABLE public.cc_safeguarding_officers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_safeguarding_audit       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_safeguarding_escalations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_safeguarding_officers, public.cc_safeguarding_audit,
              public.cc_safeguarding_escalations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_safeguarding_audit_id_seq, public.cc_safeguarding_escalations_id_seq
  FROM PUBLIC, anon, authenticated;

-- ضابط حماية الآن: مدير (بجلسته القوية كما يفرض is_admin) وعلامته سارية.
CREATE OR REPLACE FUNCTION public.cc_is_safeguarding_officer()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin() AND EXISTS (
    SELECT 1 FROM public.cc_safeguarding_officers o
     WHERE o.user_id = auth.uid() AND o.revoked_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.cc_is_safeguarding_officer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_is_safeguarding_officer() TO authenticated;

-- المنح والسحب: مدير لمدير آخر لا لنفسه، بسبب مكتوب، ويُدقَّق.
CREATE OR REPLACE FUNCTION public.admin_safeguarding_officer_set(_user UUID, _grant BOOLEAN, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _user IS NULL OR _user = auth.uid() THEN RAISE EXCEPTION 'not_self' USING ERRCODE = '42501'; END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  IF _grant THEN
    IF NOT public.has_role(_user, 'admin') THEN RAISE EXCEPTION 'not_admin' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.cc_safeguarding_officers (user_id, granted_by)
    VALUES (_user, auth.uid())
    ON CONFLICT (user_id) DO UPDATE SET granted_by = auth.uid(), granted_at = now(), revoked_at = NULL;
  ELSE
    UPDATE public.cc_safeguarding_officers SET revoked_at = now()
     WHERE user_id = _user AND revoked_at IS NULL;
  END IF;
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
  VALUES (auth.uid(), CASE WHEN _grant THEN 'grant' ELSE 'revoke' END, _user, btrim(_reason));
END $$;
REVOKE ALL ON FUNCTION public.admin_safeguarding_officer_set(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_safeguarding_officer_set(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_safeguarding_officers()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'user_id', o.user_id, 'email_masked', public.mask_email(u.email),
      'granted_at', o.granted_at, 'active', o.revoked_at IS NULL, 'me', o.user_id = auth.uid())
      ORDER BY o.granted_at DESC)
    FROM public.cc_safeguarding_officers o JOIN auth.users u ON u.id = o.user_id), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.admin_safeguarding_officers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_safeguarding_officers() TO authenticated;

-- 3) SLA بساعات عمل بسيطة: الأحد إلى الخميس، ٨ إلى ١٦ بتوقيت الرياض (بلا توقيت صيفي).
CREATE OR REPLACE FUNCTION public.cc_business_add(_start TIMESTAMPTZ, _hours INTEGER)
RETURNS TIMESTAMPTZ LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE _t TIMESTAMP := _start AT TIME ZONE 'Asia/Riyadh'; _left NUMERIC := _hours * 60;
        _end TIMESTAMP; _take NUMERIC; _dow INTEGER;
BEGIN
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
END $$;

-- المواعيد: [أول رد، الحل]. حماية الطفل والعاجل بساعات الساعة.
CREATE OR REPLACE FUNCTION public.cc_sla_due(_from TIMESTAMPTZ, _category TEXT, _priority TEXT)
RETURNS TIMESTAMPTZ[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _category = 'safeguarding' OR _priority = 'urgent'
    THEN ARRAY[_from + make_interval(hours => h[1]), _from + make_interval(hours => h[2])]
    ELSE ARRAY[public.cc_business_add(_from, h[1]), public.cc_business_add(_from, h[2])] END
  FROM (SELECT public.cc_sla_hours(_category, _priority) AS h) s
$$;

-- علامات التجاوز: الرد الأول متأخر أو لم يأتِ بعد موعده، والحل كذلك.
CREATE OR REPLACE FUNCTION public.cc_ticket_breach(_t public.cc_tickets)
RETURNS JSONB LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'first_response', COALESCE(_t.first_responded_at, now()) > _t.first_response_due
                      AND _t.status <> 'spam' AND _t.merged_into IS NULL
                      AND NOT (_t.first_responded_at IS NULL AND _t.status = 'resolved'),
    'resolution', COALESCE(_t.resolved_at, now()) > _t.resolve_due
                  AND _t.status <> 'spam' AND _t.merged_into IS NULL,
    'escalation', _t.category = 'safeguarding' AND _t.escalated_at IS NULL
                  AND now() > _t.first_response_due)
$$;

-- التذاكر الجديدة تأخذ مواعيدها بساعات العمل.
CREATE OR REPLACE FUNCTION public.cc_ticket_sla_fill()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE _d TIMESTAMPTZ[];
BEGIN
  _d := public.cc_sla_due(NEW.created_at, NEW.category, NEW.priority);
  NEW.first_response_due := _d[1];
  NEW.resolve_due := _d[2];
  RETURN NEW;
END $$;
CREATE TRIGGER cc_tickets_sla_fill BEFORE INSERT ON public.cc_tickets
  FOR EACH ROW EXECUTE FUNCTION public.cc_ticket_sla_fill();

-- أول رسالة صادرة تسجّل الرد الأول.
CREATE OR REPLACE FUNCTION public.cc_ticket_on_out()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  IF NEW.direction = 'out' THEN
    UPDATE public.cc_tickets SET first_responded_at = NEW.at, updated_at = now()
     WHERE conversation_id = NEW.conversation_id AND first_responded_at IS NULL
    RETURNING id INTO _id;
    IF _id IS NOT NULL THEN
      INSERT INTO public.cc_ticket_events (ticket_id, actor, type, data)
      VALUES (_id, NEW.author, 'responded', jsonb_build_object('message', NEW.id));
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_ticket_on_out() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_messages_first_response AFTER INSERT ON public.cc_messages
  FOR EACH ROW EXECUTE FUNCTION public.cc_ticket_on_out();

-- 4) قناع النص: كل كلمة حرفها الأول ثم نقاط، فلا يظهر اسم في القائمة.
--    يطابق maskText في src/lib/contact-center/tickets.ts.
CREATE OR REPLACE FUNCTION public.cc_mask_text(_s TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(string_agg(left(w, 1) || repeat('•', LEAST(GREATEST(char_length(w) - 1, 1), 3)), ' ' ORDER BY i), '')
    FROM regexp_split_to_table(btrim(COALESCE(_s, '')), '\s+') WITH ORDINALITY AS x(w, i)
   WHERE w <> ''
$$;

-- 5) النطاق: التذكرة المرئية أو not_found، ثم الصلاحية أو forbidden.
--    read: من يرى البلد. act: المدير، أو المشرف ومدخل البيانات في البلد.
--    المقيّدة: ضابط الحماية وحده، للقراءة والعمل، وغيره not_found.
CREATE OR REPLACE FUNCTION public.cc_ticket_scoped(_id UUID, _need TEXT)
RETURNS public.cc_tickets LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets;
BEGIN
  SELECT * INTO _t FROM public.cc_tickets WHERE id = _id;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF _t.category = 'safeguarding' THEN
    IF public.cc_is_safeguarding_officer() THEN RETURN _t; END IF;
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.cc_can_see(_t.country) THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF _need = 'read' OR public.is_admin() OR public.country_can(_t.country, 'upload') THEN RETURN _t; END IF;
  RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.cc_ticket_scoped(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- هل يملك مستخدم آخر العمل على تذكرة؟ (للإسناد)
CREATE OR REPLACE FUNCTION public.cc_user_can_act(_user UUID, _t public.cc_tickets)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _t.category = 'safeguarding' THEN
      public.has_role(_user, 'admin') AND EXISTS (
        SELECT 1 FROM public.cc_safeguarding_officers o WHERE o.user_id = _user AND o.revoked_at IS NULL)
    ELSE public.has_role(_user, 'admin') OR EXISTS (
        SELECT 1 FROM public.country_staff s WHERE s.user_id = _user AND s.country_code = _t.country
           AND s.role IN ('supervisor','data_entry')) END
$$;
REVOKE ALL ON FUNCTION public.cc_user_can_act(UUID, public.cc_tickets) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_ticket_event(_t UUID, _type TEXT, _data JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.cc_ticket_events (ticket_id, actor, type, data) VALUES (_t, auth.uid(), _type, COALESCE(_data, '{}'));
  UPDATE public.cc_tickets SET updated_at = now() WHERE id = _t;
$$;
REVOKE ALL ON FUNCTION public.cc_ticket_event(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_ticket_open_check(_t public.cc_tickets)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF _t.merged_into IS NOT NULL OR _t.status IN ('resolved','spam') THEN
    RAISE EXCEPTION 'ticket_closed' USING ERRCODE = '22023';
  END IF;
END $$;

-- 6) الإجراءات
CREATE OR REPLACE FUNCTION public.cc_ticket_assign(_id UUID, _assignee UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act');
BEGIN
  PERFORM public.cc_ticket_open_check(_t);
  IF _assignee IS NOT NULL AND NOT public.cc_user_can_act(_assignee, _t) THEN
    RAISE EXCEPTION 'bad_assignee' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_tickets SET assignee = _assignee WHERE id = _id;
  PERFORM public.cc_ticket_event(_id, 'assigned', jsonb_build_object('from', _t.assignee, 'to', _assignee));
END $$;

CREATE OR REPLACE FUNCTION public.cc_ticket_set_status(_id UUID, _status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act');
BEGIN
  IF _status IS NULL OR _status NOT IN ('open','pending','waiting_contact') THEN
    RAISE EXCEPTION 'bad_status' USING ERRCODE = '22023';  -- الإغلاق والمزعج عبر cc_ticket_close
  END IF;
  IF _t.merged_into IS NOT NULL THEN RAISE EXCEPTION 'ticket_closed' USING ERRCODE = '22023'; END IF;
  IF _t.status = _status THEN RETURN; END IF;
  UPDATE public.cc_tickets SET status = _status, resolved_at = NULL,
         close_reason = CASE WHEN _t.status IN ('resolved','spam') THEN NULL ELSE close_reason END
   WHERE id = _id;
  PERFORM public.cc_ticket_event(_id, CASE WHEN _t.status IN ('resolved','spam') THEN 'reopened' ELSE 'status' END,
                                 jsonb_build_object('from', _t.status, 'to', _status));
END $$;

-- الأولوية تعيد حساب المواعيد من وقت الفتح. حماية الطفل تبقى عاجلة.
CREATE OR REPLACE FUNCTION public.cc_ticket_set_priority(_id UUID, _priority TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act'); _d TIMESTAMPTZ[];
BEGIN
  IF _priority IS NULL OR _priority NOT IN ('low','normal','high','urgent') THEN
    RAISE EXCEPTION 'bad_priority' USING ERRCODE = '22023';
  END IF;
  IF _t.category = 'safeguarding' AND _priority <> 'urgent' THEN
    RAISE EXCEPTION 'safeguarding_urgent' USING ERRCODE = '22023';
  END IF;
  PERFORM public.cc_ticket_open_check(_t);
  IF _t.priority = _priority THEN RETURN; END IF;
  _d := public.cc_sla_due(_t.created_at, _t.category, _priority);
  UPDATE public.cc_tickets SET priority = _priority, first_response_due = _d[1], resolve_due = _d[2] WHERE id = _id;
  PERFORM public.cc_ticket_event(_id, 'priority', jsonb_build_object('from', _t.priority, 'to', _priority));
END $$;

-- ملاحظة داخلية: رسالة note بلا إشعار، لا تُرسل أبداً.
CREATE OR REPLACE FUNCTION public.cc_ticket_note(_id UUID, _body TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act'); _cv public.cc_conversations; _m UUID;
BEGIN
  IF length(btrim(COALESCE(_body, ''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'bad_note' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _cv FROM public.cc_conversations WHERE id = _t.conversation_id;
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, author)
  VALUES (_cv.id, _cv.contact_id, 'note', 'internal', btrim(_body), auth.uid())
  RETURNING id INTO _m;
  PERFORM public.cc_ticket_event(_id, 'note', jsonb_build_object('message', _m));
  RETURN _m;
END $$;

-- دمج المكرر: التذكرتان للجهة نفسها وفي الطابور نفسه؛ المصدر يُغلق بسبب duplicate
-- ويشير إلى الهدف، ورسائله تظهر في عرض الهدف.
CREATE OR REPLACE FUNCTION public.cc_ticket_merge(_source UUID, _target UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_tickets := public.cc_ticket_scoped(_source, 'act');
        _g public.cc_tickets := public.cc_ticket_scoped(_target, 'act');
BEGIN
  IF _s.id = _g.id THEN RAISE EXCEPTION 'bad_merge' USING ERRCODE = '22023'; END IF;
  PERFORM public.cc_ticket_open_check(_s);
  PERFORM public.cc_ticket_open_check(_g);
  IF (_s.category = 'safeguarding') <> (_g.category = 'safeguarding')
     OR public.cc_resolve((SELECT contact_id FROM public.cc_conversations WHERE id = _s.conversation_id))
        <> public.cc_resolve((SELECT contact_id FROM public.cc_conversations WHERE id = _g.conversation_id)) THEN
    RAISE EXCEPTION 'bad_merge' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_tickets SET merged_into = _g.id, status = 'resolved', close_reason = 'duplicate',
         resolved_at = now() WHERE id = _s.id;
  PERFORM public.cc_ticket_event(_s.id, 'merged', jsonb_build_object('into', _g.id));
  PERFORM public.cc_ticket_event(_g.id, 'merged', jsonb_build_object('from', _s.id));
END $$;

-- الإغلاق بسبب. حماية الطفل لا تُغلق بلا تصعيد مسجّل.
CREATE OR REPLACE FUNCTION public.cc_ticket_close(_id UUID, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act');
BEGIN
  IF _reason IS NULL OR _reason NOT IN ('answered','no_response','spam','out_of_scope','escalated_external') THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';  -- duplicate عبر cc_ticket_merge
  END IF;
  PERFORM public.cc_ticket_open_check(_t);
  IF _t.category = 'safeguarding' THEN
    IF _reason = 'spam' THEN RAISE EXCEPTION 'safeguarding_not_spam' USING ERRCODE = '22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_escalations WHERE ticket_id = _id) THEN
      RAISE EXCEPTION 'escalation_required' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason) VALUES (auth.uid(), 'close', _id, _reason);
  END IF;
  UPDATE public.cc_tickets SET status = CASE WHEN _reason = 'spam' THEN 'spam' ELSE 'resolved' END,
         close_reason = _reason, resolved_at = now() WHERE id = _id;
  PERFORM public.cc_ticket_event(_id, 'closed', jsonb_build_object('reason', _reason));
END $$;

-- التصعيد: لضابط الحماية وحده، يُعدّ ردّاً أول، ويُدقَّق.
CREATE OR REPLACE FUNCTION public.cc_safeguarding_escalate(_id UUID, _to TEXT, _reference TEXT, _note TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'act'); _e BIGINT;
BEGIN
  IF _t.category <> 'safeguarding' THEN RAISE EXCEPTION 'not_safeguarding' USING ERRCODE = '22023'; END IF;
  IF _to IS NULL OR _to NOT IN ('wamy_safeguarding_lead','country_office_lead','child_services','police','other')
     OR length(btrim(COALESCE(_note, ''))) NOT BETWEEN 10 AND 2000
     OR length(COALESCE(_reference, '')) > 200 THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_safeguarding_escalations (ticket_id, officer, escalated_to, reference, note)
  VALUES (_id, auth.uid(), _to, NULLIF(btrim(COALESCE(_reference, '')), ''), btrim(_note))
  RETURNING id INTO _e;
  UPDATE public.cc_tickets SET escalated_at = COALESCE(escalated_at, now()),
         first_responded_at = COALESCE(first_responded_at, now()) WHERE id = _id;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason) VALUES (auth.uid(), 'escalate', _id, _to);
  PERFORM public.cc_ticket_event(_id, 'escalated', jsonb_build_object('to', _to, 'escalation', _e));
  RETURN _e;
END $$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['cc_ticket_assign(uuid,uuid)','cc_ticket_set_status(uuid,text)',
    'cc_ticket_set_priority(uuid,text)','cc_ticket_note(uuid,text)','cc_ticket_merge(uuid,uuid)',
    'cc_ticket_close(uuid,text)','cc_safeguarding_escalate(uuid,text,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- 7) القائمة: بلا نصّ رسالة، والعنوان مقنّع. views: unassigned, mine, open, breached, closed, safeguarding.
--    طابور الحماية لضابطها وحده؛ غيره يحصل على قائمة فارغة كأنها لا توجد.
CREATE OR REPLACE FUNCTION public.cc_ticket_list(_view TEXT, _limit INTEGER DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _officer BOOLEAN := public.cc_is_safeguarding_officer(); _admin BOOLEAN := public.is_admin();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _view IS NULL OR _view NOT IN ('unassigned','mine','open','breached','closed','safeguarding') THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  IF _view = 'safeguarding' AND NOT _officer THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(row ORDER BY due) FROM (
    SELECT jsonb_build_object(
      'id', t.id, 'status', t.status, 'priority', t.priority, 'category', t.category, 'country', t.country,
      'assigned', t.assignee IS NOT NULL, 'assigned_to_me', COALESCE(t.assignee = auth.uid(), false),
      'subject_masked', public.cc_mask_text(c.subject), 'channel', c.channel,
      'created_at', t.created_at, 'first_response_due', t.first_response_due, 'resolve_due', t.resolve_due,
      'first_responded_at', t.first_responded_at, 'resolved_at', t.resolved_at,
      'merged_into', t.merged_into, 'close_reason', t.close_reason,
      'breach', public.cc_ticket_breach(t)) AS row,
      CASE WHEN t.first_responded_at IS NULL THEN t.first_response_due ELSE t.resolve_due END AS due
      FROM public.cc_tickets t JOIN public.cc_conversations c ON c.id = t.conversation_id
     WHERE (CASE WHEN _view = 'safeguarding' THEN t.category = 'safeguarding'
                 ELSE t.category <> 'safeguarding' AND (_admin OR public.cc_can_see(t.country)) END)
       AND CASE _view
             WHEN 'unassigned' THEN t.assignee IS NULL AND t.status IN ('open','pending')
             WHEN 'mine' THEN t.assignee = auth.uid() AND t.status NOT IN ('resolved','spam')
             WHEN 'open' THEN t.status NOT IN ('resolved','spam')
             WHEN 'breached' THEN t.status NOT IN ('resolved','spam')
                  AND ((public.cc_ticket_breach(t)->>'first_response')::boolean
                       OR (public.cc_ticket_breach(t)->>'resolution')::boolean)
             WHEN 'closed' THEN t.status IN ('resolved','spam')
             ELSE t.status NOT IN ('resolved','spam') OR t.resolved_at > now() - INTERVAL '30 days' END
     ORDER BY due LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200)) s), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_ticket_list(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_ticket_list(TEXT, INTEGER) TO authenticated;

-- 8) عرض التذكرة: النص لمن يملك العمل عليها؛ المشاهد يرى البيانات الوصفية ونصّاً محجوباً.
--    يشمل رسائل التذاكر المدموجة فيها. عرض تذكرة حماية يُدقَّق.
CREATE OR REPLACE FUNCTION public.cc_ticket_get(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_id, 'read'); _c public.cc_conversations;
        _body BOOLEAN; _can_act BOOLEAN;
BEGIN
  SELECT * INTO _c FROM public.cc_conversations WHERE id = _t.conversation_id;
  _can_act := _t.category = 'safeguarding' OR public.is_admin() OR public.country_can(_t.country, 'upload');
  _body := _can_act;
  IF _t.category = 'safeguarding' THEN
    INSERT INTO public.cc_safeguarding_audit (actor, action, ticket) VALUES (auth.uid(), 'view', _id);
  END IF;
  RETURN jsonb_build_object(
    'id', _t.id, 'status', _t.status, 'priority', _t.priority, 'category', _t.category, 'country', _t.country,
    'contact_id', _c.contact_id, 'channel', _c.channel,
    'subject', CASE WHEN _body THEN _c.subject ELSE public.cc_mask_text(_c.subject) END,
    'assigned_to_me', COALESCE(_t.assignee = auth.uid(), false), 'assigned', _t.assignee IS NOT NULL,
    'created_at', _t.created_at, 'first_response_due', _t.first_response_due, 'resolve_due', _t.resolve_due,
    'first_responded_at', _t.first_responded_at, 'resolved_at', _t.resolved_at,
    'merged_into', _t.merged_into, 'close_reason', _t.close_reason, 'escalated_at', _t.escalated_at,
    'breach', public.cc_ticket_breach(_t), 'can_act', _can_act, 'body_withheld', NOT _body,
    'messages', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'direction', m.direction, 'channel', m.channel, 'at', m.at,
        'sender_verified', m.sender_verified, 'mine', COALESCE(m.author = auth.uid(), false),
        'from_merged', m.conversation_id <> _c.id,
        'attachments', cardinality(m.attachment_names),
        'body', CASE WHEN _body THEN m.body ELSE NULL END) ORDER BY m.at)
      FROM public.cc_messages m
     WHERE m.conversation_id = _c.id
        OR m.conversation_id IN (SELECT s.conversation_id FROM public.cc_tickets s WHERE s.merged_into = _t.id)),
      '[]'::jsonb),
    'events', COALESCE((SELECT jsonb_agg(jsonb_build_object('type', e.type, 'at', e.at, 'mine', COALESCE(e.actor = auth.uid(), false),
        'data', e.data - 'message') ORDER BY e.id) FROM public.cc_ticket_events e WHERE e.ticket_id = _t.id), '[]'::jsonb),
    'escalations', CASE WHEN _t.category = 'safeguarding' THEN COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'to', x.escalated_to, 'reference', x.reference, 'note', x.note, 'at', x.at, 'mine', x.officer = auth.uid())
        ORDER BY x.at) FROM public.cc_safeguarding_escalations x WHERE x.ticket_id = _t.id), '[]'::jsonb) ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.cc_ticket_get(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_ticket_get(UUID) TO authenticated;
