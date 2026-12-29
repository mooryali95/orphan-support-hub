-- =====================================================================
-- حسابان مستقلّان عن الإدارة: «مسؤول الحماية» و«المحاسب»
-- =====================================================================
-- ما وافق عليه صاحب المشروع (29 ديسمبر 2026):
--   مسؤول الحماية: البلاغات وبيانات طفلها الأساسية؛ يتابع ويصعّد ويغلق، ويجمّد ملفّه ويرفع التجميد.
--     لا مال، ولا كافلون، ولا ملفّات بقيّة الأطفال.
--   المحاسب: المدفوعات والتحويلات والاستردادات والتقارير؛ يطابق ويجهّز ويسجّل، والاعتماد لمدير.
--     لا اسم طفلٍ ولا صورته ولا قصّته، ولا بلاغات الحماية، والموقوف كلمةٌ بلا سبب.
-- صلاحيات الأدوار القائمة لا تتغيّر، و«مسؤول الحماية» المدير باقٍ كما هو.
--
-- الدور في جدولٍ وحده لا في `app_role`: قيمة التعداد لا تُحذف بعد إضافتها، وسياسةٌ قائمة لا تقرأ هذا الجدول، فلا
-- يفتح الدور شيئاً غير دوالّه. وحده `staff_duty_active` يجيب عنه، ويُغلقه في الحال دورٌ أوسع يأتي بعده.
--
-- الرجوع عنها: اسحب التكليف من الحسابين، فلا يبقى لأيٍّ منهما باب. وما يُنقض بهجرةٍ لاحقة: الدوالّ الجديدة تُسقط،
-- وما عُدّل من القائمة (آخر هذا الملف) يعود بنصّه. لا صفّ في جدولٍ قائم يتغيّر بهذه الهجرة.
-- =====================================================================

CREATE TABLE public.staff_duties (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  duty       TEXT NOT NULL CHECK (duty IN ('protection', 'accountant')),
  granted_by UUID NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
CREATE TABLE public.staff_duty_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  duty         TEXT NOT NULL CHECK (duty IN ('protection', 'accountant')),
  wants        BOOLEAN NOT NULL,
  reason       TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  requested_by UUID NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decision     TEXT CHECK (decision IN ('approved', 'rejected', 'withdrawn')),
  decided_by   UUID,
  decided_at   TIMESTAMPTZ,
  decide_note  TEXT,
  CHECK ((decision IS NULL) = (decided_by IS NULL)),
  CHECK (decision IS DISTINCT FROM 'approved' OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX ux_staff_duty_request_open ON public.staff_duty_requests (subject) WHERE decision IS NULL;
-- الطفل الذي يخصّه البلاغ: يربطه المسؤول برقم ملفّه. وما كان عليه من تجميد مستنداتٍ قبل تجميد الحماية يعود برفعها.
CREATE TABLE public.protection_report_children (
  ticket_id       UUID PRIMARY KEY REFERENCES public.cc_tickets(id) ON DELETE CASCADE,
  orphan_id       UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  linked_by       UUID NOT NULL,
  linked_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_protection_report_child ON public.protection_report_children (orphan_id);
CREATE TABLE public.protection_freeze_under (
  orphan_id UUID PRIMARY KEY REFERENCES public.orphans(id) ON DELETE CASCADE,
  reason    TEXT NOT NULL,
  frozen_by UUID
);
CREATE TABLE public.accounting_file_key (
  id  BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  key TEXT NOT NULL
);
INSERT INTO public.accounting_file_key (key) VALUES (gen_random_uuid()::text || gen_random_uuid()::text);

ALTER TABLE public.staff_duties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_duty_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protection_report_children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protection_freeze_under ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_file_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_duties, public.staff_duty_requests, public.protection_report_children,
  public.protection_freeze_under, public.accounting_file_key FROM PUBLIC, anon, authenticated;

ALTER TABLE public.cc_safeguarding_audit DROP CONSTRAINT cc_safeguarding_audit_action_check;
ALTER TABLE public.cc_safeguarding_audit ADD CONSTRAINT cc_safeguarding_audit_action_check CHECK (action IN
  ('grant', 'revoke', 'view', 'escalate', 'close', 'flag', 'freeze', 'unfreeze', 'erasure_wait', 'erasure_keep',
   'erasure_purge', 'grant_ask', 'revoke_ask', 'ask_rejected', 'ask_withdrawn', 'link', 'follow'));

-- ── من يحمل الدور ─────────────────────────────────────────────────────

-- ما يمنع الحساب من حمل دورٍ مستقلّ: دورٌ آخر يرى به ما لا يراه الدور.
CREATE FUNCTION public.staff_duty_block(_user UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN public.has_role(_user, 'admin') THEN 'is_admin'
    WHEN public.has_role(_user, 'care_org') OR public.has_role(_user, 'guardian')
      OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _user)
      OR EXISTS (SELECT 1 FROM public.office_members m WHERE m.user_id = _user)
      OR EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.owner_id = _user)
      OR EXISTS (SELECT 1 FROM public.orphans o WHERE o.guardian_id = _user)
      OR EXISTS (SELECT 1 FROM public.supervisor_profiles p WHERE p.user_id = _user AND p.active) THEN 'has_other_role' END
$$;

CREATE FUNCTION public.staff_duty_active(_user UUID, _duty TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff_duties d WHERE d.user_id = _user AND d.duty = _duty AND d.revoked_at IS NULL)
     AND public.staff_duty_block(_user) IS NULL
$$;

-- حارس كلّ دالّةٍ من دوالّ الدورين: الدور أوّلاً، ثم الخطوة الثانية.
CREATE FUNCTION public.staff_duty_need(_duty TEXT) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.staff_duty_active(auth.uid(), _duty) THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
END $$;

CREATE FUNCTION public.my_staff_duty() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('duty', (SELECT d.duty FROM public.staff_duties d
                                      WHERE d.user_id = auth.uid() AND public.staff_duty_active(d.user_id, d.duty)))
$$;

CREATE FUNCTION public.staff_duty_apply(_user UUID, _duty TEXT, _grant BOOLEAN) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _grant THEN
    INSERT INTO public.staff_duties (user_id, duty, granted_by) VALUES (_user, _duty, auth.uid())
    ON CONFLICT (user_id) DO UPDATE SET duty = EXCLUDED.duty, granted_by = EXCLUDED.granted_by, granted_at = now(), revoked_at = NULL;
  ELSE
    UPDATE public.staff_duties SET revoked_at = now() WHERE user_id = _user AND duty = _duty AND revoked_at IS NULL;
  END IF;
END $$;

-- لِمَ لا يُعطى هذا الحساب هذا الدور الآن. يُسأل عند الطلب وعند الاعتماد: قد يتغيّر الحساب بينهما.
CREATE FUNCTION public.staff_duty_code(_user UUID, _duty TEXT, _grant BOOLEAN) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT _grant THEN CASE WHEN NOT EXISTS (SELECT 1 FROM public.staff_duties d
        WHERE d.user_id = _user AND d.duty = _duty AND d.revoked_at IS NULL) THEN 'not_holder' END
    WHEN EXISTS (SELECT 1 FROM public.staff_duties d WHERE d.user_id = _user AND d.revoked_at IS NULL) THEN 'has_duty'
    WHEN public.staff_duty_block(_user) IS NOT NULL THEN public.staff_duty_block(_user)
    WHEN NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = _user AND f.status = 'verified') THEN 'no_factor' END
$$;

CREATE FUNCTION public.admin_staff_duties() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.transfer_need_admin();
  RETURN jsonb_build_object('ok', true,
    'holders', COALESCE((SELECT jsonb_agg(jsonb_build_object('who', public.transfer_signature(d.user_id), 'duty', d.duty,
        'since', d.granted_at, 'by', public.transfer_signature(d.granted_by), 'email', u.email,
        'active', public.staff_duty_active(d.user_id, d.duty)) ORDER BY d.duty, d.granted_at)
      FROM public.staff_duties d JOIN auth.users u ON u.id = d.user_id WHERE d.revoked_at IS NULL), '[]'::jsonb),
    'requests', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'who', public.transfer_signature(r.subject), 'duty', r.duty,
        'wants', r.wants, 'reason', r.reason, 'at', r.requested_at, 'by', public.transfer_signature(r.requested_by),
        'mine', r.requested_by = auth.uid()) ORDER BY r.requested_at, r.id)
      FROM public.staff_duty_requests r WHERE r.decision IS NULL), '[]'::jsonb));
END $$;

-- المنح بمديرين دائماً. وسحب المحاسب في الحال؛ أمّا مسؤول الحماية فلا يُبعده مديرٌ وحده عن بلاغٍ قد يخصّه.
CREATE FUNCTION public.admin_staff_duty_ask(_email TEXT, _duty TEXT, _grant BOOLEAN, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _user UUID; _code TEXT; _id UUID;
BEGIN
  PERFORM public.transfer_need_admin();
  IF _duty IS NULL OR _duty NOT IN ('protection', 'accountant') OR _grant IS NULL THEN RETURN public.transfer_no('bad_duty'); END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 5 AND 500 THEN RETURN public.transfer_no('reason_required'); END IF;
  SELECT u.id INTO _user FROM auth.users u WHERE lower(u.email) = lower(btrim(COALESCE(_email, ''))) AND u.email_confirmed_at IS NOT NULL;
  IF _user IS NULL THEN RETURN public.transfer_no('person_unknown'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('staff_duty:' || _user::text, 3));
  _code := public.staff_duty_code(_user, _duty, _grant);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF NOT _grant AND _duty = 'accountant' THEN
    PERFORM public.staff_duty_apply(_user, _duty, false);
    PERFORM public.write_audit('staff_duty.revoke', 'user', _user, jsonb_build_object('duty', _duty, 'reason', btrim(_reason)));
    RETURN jsonb_build_object('ok', true, 'state', 'done');
  END IF;
  IF EXISTS (SELECT 1 FROM public.staff_duty_requests r WHERE r.subject = _user AND r.decision IS NULL) THEN
    RETURN public.transfer_no('already_asked');
  END IF;
  INSERT INTO public.staff_duty_requests (subject, duty, wants, reason, requested_by)
  VALUES (_user, _duty, _grant, btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.write_audit('staff_duty.' || CASE WHEN _grant THEN 'grant_ask' ELSE 'revoke_ask' END, 'user', _user,
    jsonb_build_object('duty', _duty, 'reason', btrim(_reason), 'request', _id));
  RETURN jsonb_build_object('ok', true, 'state', 'asked', 'request', _id);
END $$;

CREATE FUNCTION public.admin_staff_duty_decide(_request UUID, _approve BOOLEAN, _note TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.staff_duty_requests; _code TEXT; _out TEXT;
BEGIN
  PERFORM public.transfer_need_admin();
  IF _approve IS NULL OR length(btrim(COALESCE(_note, ''))) NOT BETWEEN 5 AND 500 THEN RETURN public.transfer_no('reason_required'); END IF;
  SELECT * INTO _r FROM public.staff_duty_requests WHERE id = _request AND decision IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN public.transfer_no('not_found'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('staff_duty:' || _r.subject::text, 3));
  IF _approve THEN
    IF _r.requested_by = auth.uid() THEN RETURN public.transfer_no('same_admin'); END IF;
    _code := public.staff_duty_code(_r.subject, _r.duty, _r.wants);
    IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
    PERFORM public.staff_duty_apply(_r.subject, _r.duty, _r.wants);
    _out := 'approved';
  ELSE
    _out := CASE WHEN _r.requested_by = auth.uid() THEN 'withdrawn' ELSE 'rejected' END;
  END IF;
  UPDATE public.staff_duty_requests SET decision = _out, decided_by = auth.uid(), decided_at = now(), decide_note = btrim(_note) WHERE id = _request;
  PERFORM public.write_audit('staff_duty.' || CASE WHEN NOT _approve THEN _out WHEN _r.wants THEN 'grant' ELSE 'revoke' END, 'user', _r.subject,
    jsonb_build_object('duty', _r.duty, 'reason', btrim(_note), 'request', _request));
  RETURN jsonb_build_object('ok', true, 'state', _out);
END $$;

-- ── مسؤول الحماية ─────────────────────────────────────────────────────
-- كلّ اطّلاعٍ وخطوةٍ في `cc_safeguarding_audit` وحده. لا يُكتب في `child_access_log`: يقرؤه غير مسؤولي الحماية، فيعرفون أنّ
-- على الطفل بلاغاً.

CREATE FUNCTION public.protection_ticket(_id UUID, _open BOOLEAN DEFAULT true, OUT refusal JSONB, OUT ticket public.cc_tickets)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.staff_duty_need('protection');
  SELECT * INTO ticket FROM public.cc_tickets t WHERE t.id = _id AND t.category = 'safeguarding' AND t.merged_into IS NULL FOR UPDATE;
  IF NOT FOUND THEN refusal := public.transfer_no('not_found');
  ELSIF _open AND ticket.status IN ('resolved', 'spam') THEN refusal := public.transfer_no('ticket_closed'); END IF;
END $$;

CREATE FUNCTION public.protection_stage(_t public.cc_tickets) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _t.status IN ('resolved', 'spam') THEN 'closed' WHEN _t.escalated_at IS NOT NULL THEN 'escalated'
              WHEN _t.first_responded_at IS NOT NULL THEN 'following' ELSE 'new' END
$$;

CREATE FUNCTION public.protection_ref(_ticket UUID) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.safeguarding_ref(_ticket), 'T-' || upper(left(_ticket::text, 8)))
$$;

CREATE FUNCTION public.protection_reports() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.staff_duty_need('protection');
  RETURN jsonb_build_object('ok', true,
    'reports', COALESCE((SELECT jsonb_agg(q.j ORDER BY q.closed, q.late DESC, q.at) FROM (
        SELECT t.status IN ('resolved', 'spam') AS closed, t.created_at AS at, l.late,
               jsonb_build_object('id', t.id, 'ref', public.protection_ref(t.id), 'stage', public.protection_stage(t), 'at', t.created_at,
                 'due', t.first_response_due, 'late', l.late, 'file', o.code) AS j
          FROM public.cc_tickets t CROSS JOIN LATERAL (SELECT public.protection_stage(t) = 'new' AND t.first_response_due < now() AS late) l
          LEFT JOIN public.protection_report_children c ON c.ticket_id = t.id LEFT JOIN public.orphans o ON o.id = c.orphan_id
         WHERE t.category = 'safeguarding' AND t.merged_into IS NULL
           AND (t.status NOT IN ('resolved', 'spam') OR t.resolved_at > now() - interval '90 days')
         ORDER BY closed, t.created_at LIMIT 200) q), '[]'::jsonb),
    'frozen', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', q.ticket_id, 'file', q.code, 'at', q.frozen_at) ORDER BY q.frozen_at) FROM (
        SELECT DISTINCT ON (o.id) c.ticket_id, o.code, z.frozen_at FROM public.protection_report_children c
          JOIN public.orphan_freezes z ON z.orphan_id = c.orphan_id AND z.reason_code <> 'documents'
          JOIN public.orphans o ON o.id = c.orphan_id ORDER BY o.id, c.linked_at DESC) q), '[]'::jsonb));
END $$;

CREATE FUNCTION public.protection_report_open(_id UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _t public.cc_tickets;
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id, false);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  _t := _x.ticket;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket) VALUES (auth.uid(), 'view', _id);
  RETURN jsonb_build_object('ok', true, 'id', _id, 'ref', public.protection_ref(_id), 'stage', public.protection_stage(_t),
    'messages', COALESCE((SELECT jsonb_agg(jsonb_build_object('at', m.at, 'direction', m.direction, 'body', m.body) ORDER BY m.at, m.id)
      FROM public.cc_messages m WHERE m.conversation_id = _t.conversation_id
        OR m.conversation_id IN (SELECT s.conversation_id FROM public.cc_tickets s WHERE s.merged_into = _id)), '[]'::jsonb),
    'escalations', COALESCE((SELECT jsonb_agg(jsonb_build_object('to', e.escalated_to, 'reference', e.reference, 'note', e.note, 'at', e.at,
        'mine', e.officer = auth.uid()) ORDER BY e.at) FROM public.cc_safeguarding_escalations e WHERE e.ticket_id = _id), '[]'::jsonb),
    -- الأساسيّ وحده: بلا مدينةٍ ولا وليٍّ ولا جهةٍ ولا مبلغٍ ولا صورة.
    'child', (SELECT jsonb_build_object('file', o.code, 'name', o.display_name, 'country', o.country_code,
                 'age', EXTRACT(YEAR FROM age(public.transfer_today(), o.birth_date))::int,
                 'frozen', EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = o.id AND z.reason_code <> 'documents'))
               FROM public.protection_report_children c JOIN public.orphans o ON o.id = c.orphan_id WHERE c.ticket_id = _id));
END $$;

-- الربط برقم الملفّ كاملاً: لا بحث بالاسم ولا قائمة. وحدٌّ لليوم، فلا يُفتح به ملفٌّ بعد ملفّ.
CREATE FUNCTION public.protection_report_child(_id UUID, _code TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _child UUID;
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  SELECT o.id INTO _child FROM public.orphans o WHERE upper(o.code) = upper(btrim(COALESCE(_code, ''))) LIMIT 1;
  IF _child IS NULL THEN RETURN public.transfer_no('child_unknown'); END IF;
  IF EXISTS (SELECT 1 FROM public.protection_report_children c WHERE c.ticket_id = _id AND c.orphan_id = _child) THEN
    RETURN jsonb_build_object('ok', true);
  END IF;
  -- المال والملفّ محجوزان به: يُرفع التجميد قبل أن يُنقل البلاغ إلى طفلٍ آخر، وإلا بقي بلا من يرفعه.
  IF EXISTS (SELECT 1 FROM public.protection_report_children c JOIN public.orphan_freezes z ON z.orphan_id = c.orphan_id
              WHERE c.ticket_id = _id AND z.reason_code <> 'documents') THEN
    RETURN public.transfer_no('child_frozen');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('protection_link:' || auth.uid()::text, 3));
  IF (SELECT count(*) FROM public.cc_safeguarding_audit a WHERE a.actor = auth.uid() AND a.action = 'link'
        AND a.at > now() - interval '24 hours') >= 20 THEN
    RETURN public.transfer_no('too_many');
  END IF;
  INSERT INTO public.protection_report_children (ticket_id, orphan_id, linked_by) VALUES (_id, _child, auth.uid())
  ON CONFLICT (ticket_id) DO UPDATE SET orphan_id = EXCLUDED.orphan_id, linked_by = EXCLUDED.linked_by, linked_at = now();
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, ticket) VALUES (auth.uid(), 'link', _child, _id);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.protection_report_follow(_id UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD;
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  UPDATE public.cc_tickets SET status = 'pending', assignee = auth.uid(), first_responded_at = COALESCE(first_responded_at, now()) WHERE id = _id;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket) VALUES (auth.uid(), 'follow', _id);
  PERFORM public.cc_ticket_event(_id, 'status', jsonb_build_object('from', (_x.ticket).status, 'to', 'pending'));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.protection_report_escalate(_id UUID, _to TEXT, _reference TEXT, _note TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _e BIGINT;
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  IF _to IS NULL OR _to NOT IN ('wamy_safeguarding_lead', 'country_office_lead', 'child_services', 'police', 'other')
     OR length(COALESCE(_reference, '')) > 200 THEN RETURN public.transfer_no('bad_input'); END IF;
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 10 AND 2000 THEN RETURN public.transfer_no('note_required'); END IF;
  INSERT INTO public.cc_safeguarding_escalations (ticket_id, officer, escalated_to, reference, note)
  VALUES (_id, auth.uid(), _to, NULLIF(btrim(COALESCE(_reference, '')), ''), btrim(_note)) RETURNING id INTO _e;
  UPDATE public.cc_tickets SET escalated_at = COALESCE(escalated_at, now()), first_responded_at = COALESCE(first_responded_at, now()) WHERE id = _id;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason) VALUES (auth.uid(), 'escalate', _id, _to);
  PERFORM public.cc_ticket_event(_id, 'escalated', jsonb_build_object('to', _to, 'escalation', _e));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.protection_report_close(_id UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD;
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  IF _reason IS NULL OR _reason NOT IN ('answered', 'no_response', 'out_of_scope', 'escalated_external') THEN RETURN public.transfer_no('bad_input'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_escalations e WHERE e.ticket_id = _id) THEN RETURN public.transfer_no('escalation_required'); END IF;
  UPDATE public.cc_tickets SET status = 'resolved', close_reason = _reason, resolved_at = now() WHERE id = _id;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason) VALUES (auth.uid(), 'close', _id, _reason);
  PERFORM public.cc_ticket_event(_id, 'closed', jsonb_build_object('reason', _reason));
  RETURN jsonb_build_object('ok', true);
END $$;

-- التجميد كتجميد المسؤول المدير: السبب بحقيقته في سجلّ الحماية، وفي سجلّ الإدارة «مراجعة».
CREATE FUNCTION public.protection_child_freeze(_id UUID, _note TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _child UUID; _old public.orphan_freezes; _why TEXT := btrim(COALESCE(_note, ''));
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  SELECT c.orphan_id INTO _child FROM public.protection_report_children c WHERE c.ticket_id = _id;
  IF _child IS NULL THEN RETURN public.transfer_no('child_missing'); END IF;
  IF length(_why) NOT BETWEEN 10 AND 500 THEN RETURN public.transfer_no('note_required'); END IF;
  SELECT * INTO _old FROM public.orphan_freezes z WHERE z.orphan_id = _child FOR UPDATE;
  IF _old.reason_code <> 'documents' THEN RETURN public.transfer_no('already_frozen'); END IF;
  DELETE FROM public.protection_freeze_under WHERE orphan_id = _child;
  IF _old.orphan_id IS NOT NULL THEN
    INSERT INTO public.protection_freeze_under (orphan_id, reason, frozen_by) VALUES (_child, _old.reason, _old.frozen_by);
  END IF;
  INSERT INTO public.orphan_freezes AS z (orphan_id, reason, reason_code, frozen_by) VALUES (_child, _why, 'safeguarding', auth.uid())
  ON CONFLICT (orphan_id) DO UPDATE SET reason = EXCLUDED.reason, reason_code = EXCLUDED.reason_code, frozen_by = EXCLUDED.frozen_by;
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, ticket, reason) VALUES (auth.uid(), 'freeze', _child, _id, 'safeguarding: ' || _why);
  PERFORM public.security_event('orphan_frozen', jsonb_build_object('code', 'review'), _child);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.protection_child_unfreeze(_id UUID, _note TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _child UUID; _code TEXT; _under public.protection_freeze_under; _why TEXT := btrim(COALESCE(_note, ''));
BEGIN
  SELECT * INTO _x FROM public.protection_ticket(_id, false);
  IF _x.refusal IS NOT NULL THEN RETURN _x.refusal; END IF;
  SELECT c.orphan_id INTO _child FROM public.protection_report_children c WHERE c.ticket_id = _id;
  SELECT z.reason_code INTO _code FROM public.orphan_freezes z WHERE z.orphan_id = _child FOR UPDATE;
  IF COALESCE(_code, 'documents') = 'documents' THEN RETURN public.transfer_no('not_frozen'); END IF;
  IF length(_why) NOT BETWEEN 10 AND 500 THEN RETURN public.transfer_no('note_required'); END IF;
  DELETE FROM public.protection_freeze_under u WHERE u.orphan_id = _child RETURNING * INTO _under;
  IF _under.orphan_id IS NOT NULL THEN
    UPDATE public.orphan_freezes SET reason = _under.reason, reason_code = 'documents', frozen_by = _under.frozen_by WHERE orphan_id = _child;
  ELSE
    DELETE FROM public.orphan_freezes WHERE orphan_id = _child;
  END IF;
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, ticket, reason) VALUES (auth.uid(), 'unfreeze', _child, _id, _code || ': ' || _why);
  PERFORM public.security_event('orphan_unfrozen', jsonb_build_object('code', 'review'), _child);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.protection_log() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.staff_duty_need('protection');
  RETURN jsonb_build_object('ok', true, 'log', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', q.id, 'step', q.action, 'at', q.at,
      'ref', public.protection_ref(q.ticket), 'file', o.code) ORDER BY q.id DESC)
    FROM (SELECT * FROM public.cc_safeguarding_audit a WHERE a.actor = auth.uid() AND a.ticket IS NOT NULL ORDER BY a.id DESC LIMIT 50) q
    LEFT JOIN public.orphans o ON o.id = q.subject), '[]'::jsonb));
END $$;

-- والبلاغ يُخبِر المسؤول المستقلّ كما يخبر المدير المسؤول، برابط شاشته.
CREATE FUNCTION public.protection_alert(_again INTERVAL DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u UUID; _n INTEGER := 0; _entity TEXT := CASE WHEN _again IS NULL THEN 'safeguarding_report' ELSE 'safeguarding_overdue' END;
BEGIN
  FOR _u IN SELECT d.user_id FROM public.staff_duties d
     WHERE d.duty = 'protection' AND public.staff_duty_active(d.user_id, 'protection')
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = d.user_id AND n.entity = _entity
                          AND CASE WHEN _again IS NULL THEN n.read_at IS NULL AND n.created_at > now() - INTERVAL '1 hour'
                                   ELSE n.created_at > now() - _again END)
  LOOP
    PERFORM public.notify(_u, 'other',
      CASE WHEN _again IS NULL THEN 'بلاغ حماية ينتظر قراءتك' ELSE 'بلاغ حماية تأخّر الردّ عليه' END,
      CASE WHEN _again IS NULL THEN 'وصل بلاغ إلى طابور حماية الطفل. اضغط لتفتحه.'
           ELSE 'مضى وقت الردّ الأوّل على بلاغٍ في طابور حماية الطفل. اضغط لتفتحه.' END,
      '/protection', _entity, NULL);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;

-- ── المحاسب ───────────────────────────────────────────────────────────

-- رقم الملفّ المنشور (`orphans.code`) مكتوبٌ بجانب اسم الطفل في صفحته العامّة، فمن عرفه عرف الاسم. هذا رقمٌ للحسابات
-- ثابتٌ لكلّ طفل، لا يُحسب بلا مفتاحٍ لا يقرؤه أحد.
CREATE FUNCTION public.accounting_file_no(_orphan UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'F-' || upper(left(encode(sha256(convert_to(k.key || _orphan::text, 'UTF8')), 'hex'), 10)) FROM public.accounting_file_key k
$$;

-- ما لم يدخل تحويلاً بعد، بثلاث كلماتٍ لا غير: جاهز، أو لم يُطابَق، أو موقوف. كلّ سببٍ آخر «موقوف»، فلا يدلّ على حماية.
CREATE FUNCTION public.accountant_waiting(_org UUID DEFAULT NULL)
RETURNS TABLE (org_id UUID, country TEXT, currency TEXT, file TEXT, month DATE, amount NUMERIC, state TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
  SELECT x.org_id, x.country_code, x.currency, public.accounting_file_no(x.orphan_id), x.month, x.free,
         CASE COALESCE(x.reason, 'ok') WHEN 'ok' THEN 'ready' WHEN 'not_settled' THEN 'unmatched' ELSE 'held' END
    FROM public.payment_places(NULL, _org, NULL, true) x
   WHERE x.batch_id IS NULL AND x.setting_id IS NOT NULL AND NOT x.outside AND x.free > 0 AND x.reason IS DISTINCT FROM 'before_start'
$$;

CREATE FUNCTION public.accountant_payments(_month DATE)
RETURNS TABLE (source_id UUID, ref TEXT, provider_ref TEXT, file TEXT, country TEXT, month DATE, paid_on DATE, currency TEXT, paid NUMERIC,
               refunded NUMERIC, state TEXT, fee NUMERIC, net NUMERIC, settled_on DATE, payout_ref TEXT, by_bank BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.source_id, COALESCE(p.invoice_no, g.receipt_no), COALESCE(p.provider_payment_id, g.provider_payment_id),
         public.accounting_file_no(x.orphan_id), x.country_code, x.month, x.paid_on, x.currency, x.paid, x.refunded, x.state,
         z.fee, z.net, z.settled_on, z.payout_ref, COALESCE(p.provider, g.provider) = 'manual'
    FROM public.paid_sums x
    LEFT JOIN public.sponsorship_payments p ON x.kind = 'payment' AND p.id = x.source_id
    LEFT JOIN public.guest_supports g ON x.kind = 'guest_support' AND g.id = x.source_id
    LEFT JOIN public.payment_settlements z ON z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = x.source_id
   WHERE x.paid_on >= _month AND x.paid_on < (_month + interval '1 month')::date
$$;

CREATE FUNCTION public.accountant_overview(_month DATE DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
DECLARE _m DATE := date_trunc('month', COALESCE(_month, public.transfer_today()))::date;
BEGIN
  PERFORM public.staff_duty_need('accountant');
  RETURN (WITH pay AS MATERIALIZED (SELECT * FROM public.accountant_payments(_m)),
               wait AS MATERIALIZED (SELECT * FROM public.accountant_waiting())
  SELECT jsonb_build_object('ok', true, 'month', to_char(_m, 'YYYY-MM'),
    'payments', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', q.source_id, 'ref', q.ref, 'provider_ref', q.provider_ref, 'file', q.file,
        'paid_on', q.paid_on, 'currency', q.currency, 'paid', q.paid, 'refunded', q.refunded, 'state', q.state, 'fee', q.fee, 'net', q.net,
        'settled_on', q.settled_on, 'by_bank', q.by_bank) ORDER BY q.settled_on IS NOT NULL, q.paid_on, q.ref)
      FROM (SELECT * FROM pay ORDER BY settled_on IS NOT NULL, paid_on, ref LIMIT 500) q), '[]'::jsonb),
    'payments_count', (SELECT count(*) FROM pay),
    'unmatched', (SELECT count(*) FROM pay WHERE settled_on IS NULL AND NOT by_bank AND state <> 'refunded'),
    'totals', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', q.currency, 'paid', q.paid, 'refunded', q.refunded, 'fee', q.fee, 'net', q.net) ORDER BY q.currency)
      FROM (SELECT currency, sum(paid) AS paid, sum(refunded) AS refunded, COALESCE(sum(fee), 0) AS fee, COALESCE(sum(net), 0) AS net FROM pay GROUP BY 1) q), '[]'::jsonb),
    'orgs', COALESCE((SELECT jsonb_agg(jsonb_build_object('org_id', t.org_id, 'org', c.name, 'country', t.country_code, 'currency', w.currency,
        'can_prepare', public.transfer_step_code(t.id, 'prepare') IS NULL, 'ready', w.ready, 'ready_sum', w.ready_sum,
        'unmatched', w.unmatched, 'held', w.held) ORDER BY c.name, t.org_id, w.currency)
      FROM public.transfer_settings t JOIN public.care_organizations c ON c.id = t.org_id
      JOIN (SELECT org_id, country, currency, count(*) FILTER (WHERE state = 'ready') AS ready, COALESCE(sum(amount) FILTER (WHERE state = 'ready'), 0) AS ready_sum,
                   count(*) FILTER (WHERE state = 'unmatched') AS unmatched, count(*) FILTER (WHERE state = 'held') AS held
              FROM wait GROUP BY 1, 2, 3) w ON w.org_id = t.org_id AND w.country = t.country_code
     WHERE t.status = 'active'), '[]'::jsonb),
    'batches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'batch_no', b.batch_no, 'org_id', b.org_id, 'org', c.name, 'country', b.country_code,
        'currency', b.currency, 'month', to_char(b.month, 'YYYY-MM'), 'total', b.total, 'status', b.status, 'hash', b.lines_hash,
        'lines', (SELECT count(*) FROM public.transfer_batch_lines l WHERE l.batch_id = b.id),
        'mine', auth.uid() = ANY (b.editors), 'transferred_on', b.transferred_on) ORDER BY b.created_at DESC)
      FROM (SELECT * FROM public.transfer_batches b WHERE b.status <> 'cancelled' ORDER BY b.created_at DESC LIMIT 60) b
      JOIN public.care_organizations c ON c.id = b.org_id), '[]'::jsonb),
    'refunds', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'ref', p.invoice_no, 'file', public.accounting_file_no(s.orphan_id),
        'currency', p.currency, 'due', x.promised, 'paid_on', x.paid_on, 'own', p.sponsor_id = auth.uid(),
        'recorded', (SELECT jsonb_build_object('amount', r.amount, 'on', r.returned_on, 'reference', r.bank_reference, 'mine', r.recorded_by = auth.uid())
                       FROM public.bank_refunds r WHERE r.payment_id = p.id AND r.status = 'recorded')) ORDER BY m.created_at, m.id)
      FROM public.money_issues m JOIN public.sponsorship_payments p ON p.id::text = m.detail->>'source_id' AND m.detail->>'source' = 'payment'
      JOIN public.sponsorships s ON s.id = p.sponsorship_id
      CROSS JOIN LATERAL (SELECT y.promised, y.paid_on FROM public.payment_places(NULL, NULL, ARRAY[p.sponsorship_id]) y WHERE y.source_id = p.id) x
     WHERE m.kind = 'refund_due' AND m.provider = 'manual' AND m.status = 'open'
       AND (x.promised > 0 OR EXISTS (SELECT 1 FROM public.bank_refunds r WHERE r.payment_id = p.id AND r.status = 'recorded'))), '[]'::jsonb)));
END $$;

-- أسطر جهةٍ وعملة: ما في التحويل المفتوح، وما لم يدخله. رقمٌ محاسبيّ ومبلغ، ولا اسم.
CREATE FUNCTION public.accountant_transfer(_org UUID, _currency TEXT) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
DECLARE _b public.transfer_batches;
BEGIN
  PERFORM public.staff_duty_need('accountant');
  SELECT * INTO _b FROM public.transfer_batches b WHERE b.org_id = _org AND b.currency = _currency AND b.status IN ('draft', 'submitted', 'authorised');
  RETURN jsonb_build_object('ok', true, 'batch', _b.id,
    'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('line_no', l.line_no, 'file', public.accounting_file_no(l.orphan_id),
        'month', to_char(l.month, 'YYYY-MM'), 'paid', l.paid, 'refunded', l.refunded, 'fee', l.fee, 'sent', l.sent_amount) ORDER BY l.line_no)
      FROM public.transfer_batch_lines l WHERE l.batch_id = _b.id), '[]'::jsonb),
    'waiting', COALESCE((SELECT jsonb_agg(jsonb_build_object('file', w.file, 'month', to_char(w.month, 'YYYY-MM'), 'amount', w.amount, 'state', w.state)
        ORDER BY w.state DESC, w.month, w.file, w.amount) FROM public.accountant_waiting(_org) w WHERE w.currency = _currency), '[]'::jsonb));
END $$;

CREATE FUNCTION public.accountant_export(_month DATE) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET jit = off AS $$
DECLARE _m DATE; _rows JSONB;
BEGIN
  PERFORM public.staff_duty_need('accountant');
  IF _month IS NULL THEN RETURN public.transfer_no('bad_month'); END IF;
  _m := date_trunc('month', _month)::date;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('ref', q.ref, 'provider_ref', q.provider_ref, 'file', q.file, 'country', q.country,
           'month', to_char(q.month, 'YYYY-MM'), 'paid_on', q.paid_on, 'currency', q.currency, 'paid', q.paid, 'refunded', q.refunded,
           'fee', q.fee, 'net', q.net, 'settled_on', q.settled_on, 'payout_ref', q.payout_ref, 'batch_no', b.batch_no, 'sent', l.sent_amount,
           'bank_ref', b.bank_ref, 'transferred_on', b.transferred_on) ORDER BY q.paid_on, q.ref), '[]'::jsonb) INTO _rows
    FROM public.accountant_payments(_m) q
    LEFT JOIN public.transfer_batch_lines l ON l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = q.source_id
    LEFT JOIN public.transfer_batches b ON b.id = l.batch_id;
  PERFORM public.transfer_log('accountant_export', 'payment', NULL, NULL, NULL, jsonb_build_object('month', _m, 'rows', jsonb_array_length(_rows)));
  RETURN jsonb_build_object('ok', true, 'rows', _rows);
END $$;

CREATE FUNCTION public.accountant_strong() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.staff_duty_active(auth.uid(), 'accountant') THEN RETURN false; END IF;
  PERFORM public.staff_duty_need('accountant');
  RETURN true;
END $$;

-- ── ما يُعدَّل من القائم: بابٌ للمحاسب وحده، وما لغيره بنصّه ─────────────
-- كلّ تعديلٍ يُحرس بعدد مرّات نصّه القديم: دالّةٌ تغيّرت بعد كتابة هذا الملف توقف الهجرة ولا تُعدَّل على غير ما قُرئ.
DO $do$
DECLARE _f RECORD; _def TEXT; _n INTEGER;
BEGIN
  FOR _f IN SELECT * FROM (VALUES
      ('public.transfer_step_code(uuid,text)', $q$OR (_step <> 'approve' AND EXISTS$q$,
       $q$OR (_step = 'prepare' AND public.staff_duty_active(auth.uid(), 'accountant'))
              OR (_step <> 'approve' AND EXISTS$q$),
      ('public.transfer_people_code(text,uuid,uuid[],uuid[],uuid[])', $q$unnest(_preparers) p WHERE NOT public.has_role(p, 'admin')$q$,
       $q$unnest(_preparers) p WHERE NOT public.has_role(p, 'admin') AND NOT public.staff_duty_active(p, 'accountant')$q$),
      ('public.transfer_batch_prepare(text,uuid,text,date)', $q$IF NOT public.transfer_country_member(_country) THEN$q$,
       $q$IF NOT public.transfer_country_member(_country) AND NOT public.accountant_strong() THEN$q$),
      ('public.transfer_batch_submit(uuid,text)', $q$IF NOT public.transfer_batch_visible(_batch) THEN$q$,
       $q$IF NOT public.accountant_strong() AND NOT public.transfer_batch_visible(_batch) THEN$q$),
      ('public.admin_transfer_settings()', $q$WHERE s.role IN ('supervisor', 'data_entry')) x)$q$,
       $q$WHERE s.role IN ('supervisor', 'data_entry')
            UNION ALL SELECT d.user_id, 'accountant', NULL FROM public.staff_duties d
             WHERE d.duty = 'accountant' AND public.staff_duty_active(d.user_id, 'accountant')) x)$q$),
      ('public.safeguarding_alert(interval)', $q$EXISTS (SELECT 1 FROM public.safeguarding_officers_active());$q$,
       $q$EXISTS (SELECT 1 FROM public.safeguarding_officers_active())
          OR EXISTS (SELECT 1 FROM public.staff_duties d WHERE d.duty = 'protection' AND public.staff_duty_active(d.user_id, 'protection'));$q$),
      ('public.safeguarding_alert(interval)', $q$  RETURN _n;$q$, $q$  RETURN _n + public.protection_alert(_again);$q$)
    ) v(fn, was, now_is)
  LOOP
    _def := pg_get_functiondef(_f.fn::regprocedure);
    _n := (length(_def) - length(replace(_def, _f.was, ''))) / length(_f.was);
    IF _n <> 1 OR position(_f.now_is IN _def) > 0 THEN
      RAISE EXCEPTION '% changed: edit «%» by hand (found % times, expected 1)', _f.fn, _f.was, _n;
    END IF;
    EXECUTE replace(_def, _f.was, _f.now_is);
  END LOOP;

  -- الاسترداد البنكيّ: الجسم واحدٌ للمدير وللمحاسب، والباب لكلٍّ بابه. يُنقل الجسم إلى دالّتين لا يناديهما عميل.
  _def := pg_get_functiondef('public.bank_refund_target(uuid)'::regprocedure);
  IF position('  PERFORM public.transfer_need_admin();' IN _def) = 0 THEN RAISE EXCEPTION 'bank_refund_target changed: split it by hand'; END IF;
  EXECUTE replace(replace(_def, 'public.bank_refund_target(', 'public.bank_refund_found('), '  PERFORM public.transfer_need_admin();', '');
  _def := pg_get_functiondef('public.admin_bank_refund_record(uuid,date,text,text,numeric)'::regprocedure);
  IF position('FROM public.bank_refund_target(_issue)' IN _def) = 0 THEN RAISE EXCEPTION 'admin_bank_refund_record changed: split it by hand'; END IF;
  EXECUTE replace(replace(_def, 'public.admin_bank_refund_record(', 'public.bank_refund_write('), 'public.bank_refund_target(', 'public.bank_refund_found(');
END $do$;

CREATE OR REPLACE FUNCTION public.bank_refund_target(_issue UUID, OUT refusal JSONB, OUT payment public.sponsorship_payments, OUT due NUMERIC)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT * INTO _x FROM public.bank_refund_found(_issue);
  refusal := _x.refusal; payment := _x.payment; due := _x.due;
END $$;
CREATE OR REPLACE FUNCTION public.admin_bank_refund_record(_issue UUID, _returned_on DATE, _reference TEXT, _note TEXT, _amount NUMERIC) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.transfer_need_admin();
  RETURN public.bank_refund_write(_issue, _returned_on, _reference, _note, _amount);
END $$;
-- يسجّل ما خرج من البنك؛ ولا يُردّ شيءٌ ولا يُبلَّغ الكافل حتى يؤكّده مدير (`admin_bank_refund_decide`).
CREATE FUNCTION public.accountant_refund_record(_issue UUID, _returned_on DATE, _reference TEXT, _note TEXT, _amount NUMERIC) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.staff_duty_need('accountant');
  IF EXISTS (SELECT 1 FROM public.money_issues m JOIN public.sponsorship_payments p ON p.id::text = m.detail->>'source_id'
              WHERE m.id = _issue AND p.sponsor_id = auth.uid()) THEN RETURN public.transfer_no('own_payment'); END IF;
  RETURN public.bank_refund_write(_issue, _returned_on, _reference, _note, _amount);
END $$;

-- ── الصلاحيات: ما يُنادى من الشاشات وحده ───────────────────────────────
REVOKE ALL ON FUNCTION public.staff_duty_block(UUID), public.staff_duty_active(UUID, TEXT), public.staff_duty_need(TEXT), public.my_staff_duty(),
  public.staff_duty_apply(UUID, TEXT, BOOLEAN), public.staff_duty_code(UUID, TEXT, BOOLEAN), public.admin_staff_duties(),
  public.admin_staff_duty_ask(TEXT, TEXT, BOOLEAN, TEXT), public.admin_staff_duty_decide(UUID, BOOLEAN, TEXT),
  public.protection_ticket(UUID, BOOLEAN), public.protection_stage(public.cc_tickets), public.protection_ref(UUID), public.protection_reports(),
  public.protection_report_open(UUID), public.protection_report_child(UUID, TEXT), public.protection_report_follow(UUID),
  public.protection_report_escalate(UUID, TEXT, TEXT, TEXT), public.protection_report_close(UUID, TEXT), public.protection_child_freeze(UUID, TEXT),
  public.protection_child_unfreeze(UUID, TEXT), public.protection_log(), public.protection_alert(INTERVAL), public.accounting_file_no(UUID),
  public.accountant_waiting(UUID), public.accountant_payments(DATE), public.accountant_overview(DATE), public.accountant_transfer(UUID, TEXT),
  public.accountant_export(DATE), public.accountant_strong(), public.bank_refund_found(UUID),
  public.bank_refund_write(UUID, DATE, TEXT, TEXT, NUMERIC), public.accountant_refund_record(UUID, DATE, TEXT, TEXT, NUMERIC)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_duty(), public.admin_staff_duties(), public.admin_staff_duty_ask(TEXT, TEXT, BOOLEAN, TEXT),
  public.admin_staff_duty_decide(UUID, BOOLEAN, TEXT), public.protection_reports(), public.protection_report_open(UUID),
  public.protection_report_child(UUID, TEXT), public.protection_report_follow(UUID), public.protection_report_escalate(UUID, TEXT, TEXT, TEXT),
  public.protection_report_close(UUID, TEXT), public.protection_child_freeze(UUID, TEXT), public.protection_child_unfreeze(UUID, TEXT),
  public.protection_log(), public.accountant_overview(DATE), public.accountant_transfer(UUID, TEXT), public.accountant_export(DATE),
  public.accountant_refund_record(UUID, DATE, TEXT, TEXT, NUMERIC) TO authenticated;
