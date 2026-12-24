-- =====================================================================
-- الحماية والإشعارات
--   ١) بلاغ صفحة الحماية يفتح تذكرةً في طابور مسؤولي الحماية، ويُخبَر من يستطيع فتحه. ولا يعرف
--      غيرهم أنّه وصل، ولا يمحو نصّه محوُ بياناتٍ ولا كنس.
--   ٢) الجهة والوليّ لا يقرآن صفوف الكفالات؛ والإيقاف لا يترك أثراً يقرآنه.
--   ٣) للتجميد رمز سبب: «مراجعة» و«حماية» سواءٌ عند المدير، وحقيقتهما للمسؤول وحده.
--   ٤) لا إشعار يحمل اسم طفل: لا في عنوانه ولا نصّه ولا بريده.
-- =====================================================================

-- ── ١) بلاغات الحماية ────────────────────────────────────────────────

-- المسؤول الفعّال: مُسمّى لم يُسحب، وما زال مديراً. من نُزع عنه الدور لا يفتح الطابور فلا يُعدّ.
CREATE FUNCTION public.safeguarding_officers_active() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT o.user_id FROM public.cc_safeguarding_officers o
   WHERE o.revoked_at IS NULL
     AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = o.user_id AND r.role = 'admin')
$fn$;
REVOKE ALL ON FUNCTION public.safeguarding_officers_active() FROM PUBLIC, anon, authenticated;

-- تنبيه بلا مضمون: للمسؤولين المفعّلين، فإن لم يكن أحدٌ فللإدارة كلّها أنّ بلاغاً ينتظر.
-- بمدّةٍ هو تذكيرٌ بما فات وقته: مرّةً في المدّة ولو قُرئ ما قبله.
CREATE FUNCTION public.safeguarding_alert(_again interval DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _u UUID; _n INTEGER := 0;
        _officers BOOLEAN := EXISTS (SELECT 1 FROM public.safeguarding_officers_active());
        _entity TEXT := CASE WHEN _again IS NULL THEN 'safeguarding_report' ELSE 'safeguarding_overdue' END;
BEGIN
  FOR _u IN
    SELECT DISTINCT r.user_id FROM public.user_roles r
     WHERE r.role = 'admin'
       AND (NOT _officers OR r.user_id IN (SELECT public.safeguarding_officers_active()))
       -- تنبيهٌ واحد لم يُقرأ في الساعة يكفي؛ ومن قرأه يُخبَر بما يصل بعده.
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.user_id = r.user_id AND n.entity = _entity
                          AND CASE WHEN _again IS NULL
                                THEN n.read_at IS NULL AND n.created_at > now() - INTERVAL '1 hour'
                                ELSE n.created_at > now() - _again END)
  LOOP
    PERFORM public.notify(_u, 'other',
      CASE WHEN NOT _officers THEN 'بلاغ حماية ينتظر مسؤولاً'
           WHEN _again IS NULL THEN 'بلاغ حماية ينتظر قراءتك' ELSE 'بلاغ حماية تأخّر الردّ عليه' END,
      CASE WHEN NOT _officers
             THEN 'وصل بلاغ حماية ومكان مسؤول الحماية شاغر، فلا يقرؤه أحد الآن. سمّوه من «التواصل».'
           WHEN _again IS NULL THEN 'وصل بلاغ إلى طابور حماية الطفل. اضغط لتفتحه.'
           ELSE 'مضى وقت الردّ الأوّل على بلاغٍ في طابور حماية الطفل. اضغط لتفتحه.' END,
      -- المسؤول يصل إلى طابوره نفسه؛ وغيره لا طابور له، فيصل إلى حيث يُسمّى المسؤول.
      CASE WHEN _officers THEN '/admin?tab=contacts&view=safeguarding' ELSE '/admin?tab=contacts' END,
      _entity, NULL);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_alert(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.safeguarding_alert(interval) TO service_role;

-- كلّ ساعة: بلاغٌ فات وقت ردّه ولم يُجَب ولم يُصعَّد يُذكَّر به. كلّ ستّ ساعات ما لم يفتحه مسؤول، ثم مرّةً في اليوم.
-- لا يعيد عدداً: سجلّ التشغيل تقرؤه الإدارة كلّها، ورقمٌ فيه يقول إنّ بلاغاً وصل.
CREATE FUNCTION public.safeguarding_overdue_tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _late BIGINT; _unseen BIGINT;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE NOT EXISTS (
           SELECT 1 FROM public.cc_safeguarding_audit a WHERE a.ticket = t.id AND a.action = 'view'))
    INTO _late, _unseen
    FROM public.cc_tickets t
   WHERE t.category = 'safeguarding' AND t.status NOT IN ('resolved', 'spam')
     AND t.first_responded_at IS NULL AND t.escalated_at IS NULL AND t.first_response_due < now();
  IF _late > 0 THEN
    PERFORM public.safeguarding_alert(CASE WHEN _unseen > 0 THEN INTERVAL '6 hours' ELSE INTERVAL '24 hours' END);
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_overdue_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.safeguarding_overdue_tick() TO service_role;

-- كلّ تذكرة حماية تُنبِّه من أيّ بابٍ دخلت: هذه الصفحة، أو «تواصل معنا»، أو تحويلٌ من طابورٍ آخر.
CREATE FUNCTION public.cc_ticket_safeguarding_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.category = NEW.category THEN RETURN NULL; END IF;
  -- التذكرة أولى من إشعارها: خللٌ في الإشعار لا يُسقط البلاغ.
  BEGIN
    PERFORM public.safeguarding_alert();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'safeguarding_alert failed: %', SQLSTATE;
  END;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.cc_ticket_safeguarding_alert() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_tickets_safeguarding_alert AFTER INSERT OR UPDATE OF category ON public.cc_tickets
  FOR EACH ROW WHEN (NEW.category = 'safeguarding') EXECUTE FUNCTION public.cc_ticket_safeguarding_alert();

-- باب طابور الحماية لما يُكتب داخل القاعدة: تذكرةٌ عاجلة مقيّدة ورسالتها، والتنبيه من المُشغِّل.
-- بلا جهة تواصل تُفتح جهةٌ مجهولة، لأنّ المحادثة لا تقوم بغير جهة.
CREATE FUNCTION public.safeguarding_ticket_open(
  _body text, _subject text, _contact uuid DEFAULT NULL, _country text DEFAULT NULL,
  _at timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _cv UUID; _t UUID;
BEGIN
  IF length(btrim(COALESCE(_body, ''))) = 0 THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  IF _contact IS NULL THEN
    INSERT INTO public.cc_contacts (kind, source) VALUES ('lead', 'contact_form') RETURNING id INTO _contact;
  END IF;
  _cv := public.cc_conversation_open(_contact, 'form', 'safeguarding', _country, _subject);
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, sender_verified, at)
  VALUES (_cv, _contact, 'in', 'form', left(btrim(_body), 20000), false, _at);
  SELECT id INTO _t FROM public.cc_tickets WHERE conversation_id = _cv;
  IF _at < now() THEN
    UPDATE public.cc_conversations SET created_at = _at, last_message_at = _at WHERE id = _cv;
    UPDATE public.cc_tickets SET created_at = _at WHERE id = _t;
  END IF;
  RETURN _t;
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_ticket_open(text, text, uuid, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.safeguarding_ticket_open(text, text, uuid, text, timestamptz) TO service_role;

-- نصّ بلاغ الصفحة وجهة صاحبه: حسابه، ثم بريده، ثم جهةٌ مجهولة.
CREATE FUNCTION public.safeguarding_report_ticket(
  _concern text, _child_ref text, _reporter_name text, _reporter_contact text,
  _reporter uuid, _at timestamptz, _wave boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _contact UUID; _body TEXT;
BEGIN
  BEGIN
    _contact := public.cc_member_contact(_reporter);
    IF _contact IS NULL AND _reporter_contact ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
      _contact := public.cc_contact_for_address(_reporter_contact, 'contact_form', NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- البلاغ أولى من نسبته: يُفتح بجهةٍ مجهولة، ووسيلة التواصل مكتوبةٌ في نصّه.
    _contact := NULL;
  END;
  -- صفٌّ قديم كُتب قبل أن يُقَصّ الفراغ قد يكون بلا نصّ: يُنقل ويُقال ذلك، ولا يوقف النقل كلّه.
  _body := CASE WHEN _wave THEN E'وصل هذا البلاغ ضمن موجةٍ من البلاغات في ساعةٍ واحدة.\n\n' ELSE '' END
    || COALESCE(NULLIF(btrim(_concern, E' \t\r\n'), ''), 'بلاغٌ بلا نصّ.')
    || COALESCE(E'\n\nرمز الملفّ أو رابطه: ' || _child_ref, '')
    || COALESCE(E'\n\nاسم المبلِّغ: ' || _reporter_name, '')
    || COALESCE(E'\n\nوسيلة التواصل: ' || _reporter_contact, '');
  RETURN public.safeguarding_ticket_open(_body, 'بلاغ من صفحة حماية الطفل', _contact, NULL, _at);
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_report_ticket(text, text, text, text, uuid, timestamptz, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.safeguarding_report_ticket(text, text, text, text, uuid, timestamptz, boolean) TO service_role;

-- نصّ البلاغ في تذكرته وحدها؛ والجدول القديم يبقى سجلّ وصولٍ يشير إليها.
ALTER TABLE public.safeguarding_reports
  ALTER COLUMN concern DROP NOT NULL,
  ADD COLUMN ticket_id uuid UNIQUE REFERENCES public.cc_tickets(id);

-- ما كُتب قبل اليوم يُنقل مرّةً بتاريخ وصوله، ولا يبقى نصّه في مكانين.
DO $$
DECLARE _r RECORD;
BEGIN
  FOR _r IN SELECT * FROM public.safeguarding_reports WHERE ticket_id IS NULL ORDER BY created_at LOOP
    UPDATE public.safeguarding_reports
       SET ticket_id = public.safeguarding_report_ticket(
             _r.concern, _r.child_ref, _r.reporter_name, _r.reporter_contact, _r.reporter_id, _r.created_at),
           concern = NULL, child_ref = NULL, reporter_name = NULL, reporter_contact = NULL
     WHERE id = _r.id;
  END LOOP;
END $$;

ALTER TABLE public.safeguarding_reports
  ADD CONSTRAINT safeguarding_reports_reaches_queue CHECK (ticket_id IS NOT NULL);

DROP POLICY IF EXISTS "safeguarding_reports_admin_read" ON public.safeguarding_reports;
CREATE POLICY "safeguarding_reports_officer_read" ON public.safeguarding_reports
  FOR SELECT TO authenticated USING ((select public.cc_is_safeguarding_officer()));

ALTER TABLE public.cc_intake_attempts DROP CONSTRAINT cc_intake_attempts_kind_check;
ALTER TABLE public.cc_intake_attempts ADD CONSTRAINT cc_intake_attempts_kind_check
  CHECK (kind IN ('form_ip', 'form_email', 'inbound_email', 'report_ip'));

-- الحدّ لكلّ مُرسِلٍ وحده (عشرة في الساعة من الجهاز، وعشرون من الحساب)، يحسبه الخادم من عنوانٍ لا يكتبه المُرسِل.
-- كان الحدّ واحداً للمنصّة كلّها، فيُغلق من يُغرقها باب الإبلاغ على الجميع. فلا حدّ إجماليّ يردّ بلاغاً:
-- ما زاد على مئتين في الساعة يُقبل ويُكتب فيه أنّه من موجة.
DROP FUNCTION public.submit_safeguarding_report(text, text, text, text);
CREATE FUNCTION public.submit_safeguarding_report(
  _concern text, _child_ref text, _reporter_name text, _reporter_contact text,
  _reporter uuid, _ip_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id uuid;
BEGIN
  _concern := btrim(coalesce(_concern, ''));
  IF char_length(_concern) < 20 OR char_length(_concern) > 5000 THEN
    RAISE EXCEPTION 'concern_length' USING ERRCODE = '22023';
  END IF;
  IF (_ip_hash IS NOT NULL AND NOT public.cc_intake_allow('report_ip', _ip_hash, 10))
     OR (_reporter IS NOT NULL AND (SELECT count(*) FROM public.safeguarding_reports
          WHERE reporter_id = _reporter AND created_at > now() - interval '1 hour') >= 20) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.safeguarding_reports (reporter_id, ticket_id)
  VALUES (_reporter, public.safeguarding_report_ticket(_concern,
          nullif(left(btrim(coalesce(_child_ref, '')), 200), ''),
          nullif(left(btrim(coalesce(_reporter_name, '')), 200), ''),
          nullif(left(btrim(coalesce(_reporter_contact, '')), 200), ''),
          _reporter, now(),
          (SELECT count(*) FROM public.safeguarding_reports WHERE created_at > now() - interval '1 hour') >= 200))
  RETURNING id INTO _id;
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.submit_safeguarding_report(text, text, text, text, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_safeguarding_report(text, text, text, text, uuid, text) TO service_role;

-- المرجع الذي يحمله المُبلِّغ ويجده المسؤول على التذكرة: لا يدلّ وحده على شيء.
CREATE FUNCTION public.safeguarding_ref(_ticket uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT 'H-' || upper(left(r.id::text, 8)) FROM public.safeguarding_reports r WHERE r.ticket_id = _ticket
$fn$;
REVOKE ALL ON FUNCTION public.safeguarding_ref(uuid) FROM PUBLIC, anon, authenticated;

-- الجاهزية تعدّ من يستطيع القراءة فعلاً: مسؤولٌ نُزع عنه دور الإدارة لا يفتح الطابور.
CREATE OR REPLACE FUNCTION public.admin_safeguarding_officer_ready()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_build_object(
      'active', count(*),
      'named', COALESCE(jsonb_agg(public.mask_email(u.email) ORDER BY o.granted_at), '[]'::jsonb))
    FROM public.cc_safeguarding_officers o
    JOIN auth.users u ON u.id = o.user_id
   WHERE o.user_id IN (SELECT public.safeguarding_officers_active()));
END $fn$;

-- ── ١ب) البلاغ لا يُعرف ممّا حوله ────────────────────────────────────
-- المدير الذي ليس مسؤول حماية لا يقرأ البلاغ، ولا يعرف من رقمٍ أو جهةٍ أو رسالةٍ أنّه وصل.

-- جهةٌ لا يعرفها أحدٌ إلا ببلاغها: زائرٌ لا حساب له ولا عطاء ولا رسالة أخرى.
CREATE FUNCTION public.cc_contact_protected(_contact uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.cc_contacts c
     WHERE c.id = _contact AND c.user_id IS NULL AND c.source IN ('contact_form', 'inbound_email')
       AND EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.contact_id = c.id AND v.restricted)
       AND NOT EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.contact_id = c.id AND NOT v.restricted)
       AND NOT EXISTS (SELECT 1 FROM public.cc_identity_links l WHERE l.contact_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM public.cc_contacts m WHERE m.merged_into = c.id))
$fn$;
REVOKE ALL ON FUNCTION public.cc_contact_protected(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.cc_contact_visible(_contact uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT NOT public.cc_contact_protected(_contact) OR public.cc_is_safeguarding_officer()
$fn$;
REVOKE ALL ON FUNCTION public.cc_contact_visible(uuid) FROM PUBLIC, anon, authenticated;

-- إشعارات الحماية كلّها بكيانٍ يبدأ بـsafeguarding: التنبيه، وردّ المسؤول، وطلب المحو.
CREATE FUNCTION public.notification_protected(_entity text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT COALESCE(_entity, '') LIKE 'safeguarding%'
$fn$;
REVOKE ALL ON FUNCTION public.notification_protected(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_protected(text) TO service_role;

UPDATE public.notifications n SET entity = 'safeguarding_ticket'
  FROM public.cc_tickets t
 WHERE n.entity = 'cc_ticket' AND t.id = n.entity_id AND t.category = 'safeguarding';

-- الشرائح: جهة البلاغ لا تُعدّ في شيء. والموقوفة كالجارية، فلا يعرف فريق الدولة الإيقاف من عدد (وانظر ٢).
CREATE OR REPLACE VIEW public.cc_segment_facts AS
SELECT c.id AS contact_id, c.country, c.payer_country, c.kind, c.lifecycle, c.locale,
  COALESCE((SELECT count(*) FROM public.sponsorships s
             WHERE c.user_id IS NOT NULL AND s.sponsor_id = c.user_id AND s.status IN ('active', 'paused')), 0)::integer
    AS active_sponsorships,
  EXISTS (SELECT 1 FROM public.guest_supports g
            JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
           WHERE l.contact_id = c.id AND g.claimed_at IS NOT NULL) AS claimed,
  EXISTS (SELECT 1 FROM public.guest_supports g
            JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
           WHERE l.contact_id = c.id AND (COALESCE(g.refunded_amount, 0) > 0 OR g.status = 'refunded')) AS has_refund,
  (SELECT CURRENT_DATE - max(x.at)::date FROM (
      SELECT g.paid_at AS at FROM public.guest_supports g
        JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
       WHERE l.contact_id = c.id AND g.paid_at IS NOT NULL
      UNION ALL
      SELECT p.created_at FROM public.support_pledges p
        JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
       WHERE l.contact_id = c.id AND p.status = 'active') x) AS days_since_gift
  FROM public.cc_contacts c
 WHERE c.merged_into IS NULL AND c.erased_at IS NULL AND NOT public.cc_contact_protected(c.id);

-- ما يُمحى من بلاغ: لا مدّة له حتى تعتمدها الجهة القانونية، ولا يمحوه غير مسؤول الحماية.
INSERT INTO public.data_retention_policy (entity, basis, retain_months, note) VALUES
  ('cc_conversations.safeguarding', 'vital_interest', NULL,
   'بلاغات حماية الطفل: نصّ البلاغ ورسائله وعنوان صاحبه لا يُحذف شيءٌ منها آلياً. لا مدّة لها حتى تعتمدها الجهة القانونية، ولا يمحو النصّ إلا مسؤول الحماية بسببٍ مكتوب بعد طلب محو.')
ON CONFLICT (entity) DO UPDATE SET basis = EXCLUDED.basis, retain_months = EXCLUDED.retain_months,
  note = EXCLUDED.note, updated_at = now();

ALTER TABLE public.cc_safeguarding_audit DROP CONSTRAINT cc_safeguarding_audit_action_check;
ALTER TABLE public.cc_safeguarding_audit ADD CONSTRAINT cc_safeguarding_audit_action_check
  CHECK (action IN ('grant', 'revoke', 'view', 'escalate', 'close', 'flag', 'freeze', 'unfreeze',
                    'erasure_wait', 'erasure_keep', 'erasure_purge',
                    'grant_ask', 'revoke_ask', 'ask_rejected', 'ask_withdrawn'));

-- نصّ المحادثة المقيّدة لا يمسحه مسارٌ ولا كنسٌ ولا محو: وحدها دالّة المسؤول ترفع العلم لمعاملتها.
CREATE FUNCTION public.cc_safeguarding_text_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF current_setting('cc.safeguarding_purge', true) = 'on' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_TABLE_NAME = 'cc_messages' THEN
    IF EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.id = OLD.conversation_id AND v.restricted) THEN
      RAISE EXCEPTION 'safeguarding_text' USING ERRCODE = '42501';
    END IF;
  ELSIF OLD.restricted THEN
    RAISE EXCEPTION 'safeguarding_text' USING ERRCODE = '42501';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $fn$;
REVOKE ALL ON FUNCTION public.cc_safeguarding_text_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_messages_safeguarding_text
  BEFORE DELETE OR UPDATE OF body, body_purged_at, attachment_names, conversation_id ON public.cc_messages
  FOR EACH ROW EXECUTE FUNCTION public.cc_safeguarding_text_guard();
CREATE TRIGGER cc_conversations_safeguarding_text
  BEFORE DELETE OR UPDATE OF subject ON public.cc_conversations
  FOR EACH ROW EXECUTE FUNCTION public.cc_safeguarding_text_guard();

CREATE FUNCTION public.cc_safeguarding_erasure_waiting(_ticket uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE((SELECT a.action = 'erasure_wait' FROM public.cc_safeguarding_audit a
                    WHERE a.ticket = _ticket AND a.action LIKE 'erasure%' ORDER BY a.id DESC LIMIT 1), false)
$fn$;
REVOKE ALL ON FUNCTION public.cc_safeguarding_erasure_waiting(uuid) FROM PUBLIC, anon, authenticated;

-- محو جهةٍ لها بلاغ (`cc_dsr_erase`): يبقى البلاغ كما هو، ويُكتب فيه أنّ المحو طُلب وعنوانُ صاحبه قبل
-- أن يزول، ويُخبَر المسؤولون. والمدير الذي محا يقرأ الجواب نفسه الذي يقرؤه لجهةٍ بلا بلاغ؛ فإن لم
-- يكن مسؤولٌ مفعّل لم يُخبَر غيره، ويبقى الطلب على التذكرة لمن يُسمّى بعده.
CREATE FUNCTION public.cc_safeguarding_erasure_wait(_contact uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r RECORD; _u UUID; _found BOOLEAN := false; _email TEXT := lower(btrim(public.cc_contact_email(_contact)));
BEGIN
  -- بلاغاته، وكلّ بلاغٍ كُتب فيه عنوانه: من أبلغ بلا دخولٍ أو من حسابٍ آخر كتب بريده في النصّ نفسه.
  FOR _r IN SELECT t.id, t.conversation_id, v.contact_id, v.contact_id = _contact AS own FROM public.cc_tickets t
              JOIN public.cc_conversations v ON v.id = t.conversation_id
             WHERE v.restricted AND (v.contact_id = _contact
                OR (_email IS NOT NULL AND EXISTS (SELECT 1 FROM public.cc_messages m
                     WHERE m.conversation_id = v.id AND m.direction = 'in' AND strpos(lower(m.body), _email) > 0))) LOOP
    _found := true;
    INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body)
    VALUES (_r.conversation_id, _r.contact_id, 'note', 'internal',
      CASE WHEN _r.own THEN 'طلب صاحب هذا البلاغ محو بياناته، ومُحي ما سواه. نصّ البلاغ باقٍ ينتظر قرار مسؤول الحماية.'
           ELSE 'طُلب محو بيانات صاحب عنوانٍ مكتوبٍ في هذا البلاغ، ومُحي ما سواه. النصّ باقٍ ينتظر قرار مسؤول الحماية.' END
        || COALESCE(E'\nعنوانه قبل المحو: ' || _email, ''));
    INSERT INTO public.cc_safeguarding_audit (actor, action, ticket) VALUES (auth.uid(), 'erasure_wait', _r.id);
  END LOOP;
  IF NOT _found THEN RETURN; END IF;
  FOR _u IN SELECT public.safeguarding_officers_active() LOOP
    -- الطلب مكتوبٌ على التذكرة: خللٌ في الإشعار لا يُسقط المحو، ولا يكشف لمن محا أنّ بلاغاً وراءه.
    BEGIN
      PERFORM public.notify(_u, 'other', 'طلب محوٍ ينتظر قرارك',
        'طلب صاحب بلاغ حماية محو بياناته، ونصّ البلاغ باقٍ. اضغط لتفتحه.',
        '/admin?tab=contacts&view=safeguarding', 'safeguarding_erasure', NULL);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'safeguarding_erasure notice failed: %', SQLSTATE;
    END;
  END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION public.cc_safeguarding_erasure_wait(uuid) FROM PUBLIC, anon, authenticated;

-- من يقرأ البلاغات يغيّره اثنان: يطلب مديرٌ ويعتمد مديرٌ غيره. كان مديرٌ واحد يسحب المسؤول ويسمّي
-- زميله، فيقرأ البلاغَ من قد يكون البلاغُ عنه، ولا يعلم أحد.
CREATE TABLE public.cc_safeguarding_officer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  wants boolean NOT NULL, -- نعم: تسمية. لا: سحب.
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('approved', 'rejected', 'withdrawn')),
  decided_by uuid,
  decided_at timestamptz,
  CHECK ((decision IS NULL) = (decided_at IS NULL) AND (decision IS NULL) = (decided_by IS NULL)),
  CHECK (decision IS DISTINCT FROM 'approved' OR decided_by NOT IN (requested_by, subject))
);
CREATE UNIQUE INDEX cc_safeguarding_officer_requests_open
  ON public.cc_safeguarding_officer_requests (subject) WHERE decision IS NULL;
ALTER TABLE public.cc_safeguarding_officer_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_safeguarding_officer_requests FROM PUBLIC, anon, authenticated;

-- الطلب يعرفه المديرون كلّهم، وفيهم المعنيّ والمسؤولون: تغيير من يقرأ البلاغات لا يقع في صمت.
CREATE FUNCTION public.safeguarding_officer_notice(_to uuid[], _title text, _body text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _u UUID;
BEGIN
  FOR _u IN SELECT DISTINCT x FROM unnest(_to) x
             WHERE x IS DISTINCT FROM auth.uid() AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = x) LOOP
    PERFORM public.notify(_u, 'other', _title, _body, '/admin?tab=contacts', 'safeguarding_officer', NULL);
  END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_officer_notice(uuid[], text, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.safeguarding_officer_apply(_user uuid, _grant boolean, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF _grant THEN
    INSERT INTO public.cc_safeguarding_officers (user_id, granted_by)
    VALUES (_user, auth.uid())
    ON CONFLICT (user_id) DO UPDATE SET granted_by = auth.uid(), granted_at = now(), revoked_at = NULL;
  ELSE
    UPDATE public.cc_safeguarding_officers SET revoked_at = now() WHERE user_id = _user AND revoked_at IS NULL;
  END IF;
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
  VALUES (auth.uid(), CASE WHEN _grant THEN 'grant' ELSE 'revoke' END, _user, btrim(_reason));
END $fn$;
REVOKE ALL ON FUNCTION public.safeguarding_officer_apply(uuid, boolean, text) FROM PUBLIC, anon, authenticated;

-- أوّل تسميةٍ حين لا مسؤول فعّالاً تقع في الحال: طابورٌ لا يقرؤه أحد أشدّ خطراً. وما سواها طلبٌ يعتمده مديرٌ آخر.
DROP FUNCTION public.admin_safeguarding_officer_set(uuid, boolean, text);
CREATE FUNCTION public.admin_safeguarding_officer_set(_user uuid, _grant boolean, _reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _active INTEGER; _is BOOLEAN;
BEGIN
  -- الدور وحده أوّلاً: `is_admin` تردّ مديراً ترك خطوته الثانية بـ«ليس لك»، والحقّ أنّها تنقصه.
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF _user IS NULL OR _user = auth.uid() THEN RAISE EXCEPTION 'not_self' USING ERRCODE = '42501'; END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  IF _grant IS NULL THEN RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023'; END IF;
  IF _grant AND NOT public.has_role(_user, 'admin') THEN RAISE EXCEPTION 'not_admin' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('safeguarding_officers', 3));
  SELECT count(*), COALESCE(bool_or(x = _user), false) INTO _active, _is
    FROM public.safeguarding_officers_active() x;
  IF _grant = _is THEN
    RAISE EXCEPTION '%', CASE WHEN _grant THEN 'already_officer' ELSE 'not_officer' END USING ERRCODE = '22023';
  END IF;
  IF NOT _grant AND _active = 1 THEN RAISE EXCEPTION 'last_officer' USING ERRCODE = '22023'; END IF;
  IF _active = 0 THEN
    PERFORM public.safeguarding_officer_apply(_user, true, _reason);
    PERFORM public.safeguarding_officer_notice(ARRAY[_user], 'أصبحت مسؤول حماية',
      'سمّاك مديرٌ لقراءة بلاغات حماية الطفل. افتح «التواصل» لترى الطابور.');
    RETURN 'done';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cc_safeguarding_officer_requests WHERE subject = _user AND decision IS NULL) THEN
    RAISE EXCEPTION 'already_asked' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_safeguarding_officer_requests (subject, wants, reason, requested_by)
  VALUES (_user, _grant, btrim(_reason), auth.uid());
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
  VALUES (auth.uid(), CASE WHEN _grant THEN 'grant_ask' ELSE 'revoke_ask' END, _user, btrim(_reason));
  PERFORM public.safeguarding_officer_notice(
    ARRAY(SELECT user_id FROM public.user_roles WHERE role = 'admin'),
    'طلب تغيير مسؤول الحماية',
    CASE WHEN _grant THEN 'طلب مديرٌ تسمية مسؤول حمايةٍ جديد، وينتظر اعتماد مديرٍ غيره. راجعه من «التواصل».'
         ELSE 'طلب مديرٌ سحب تكليف مسؤول حماية، وينتظر اعتماد مديرٍ غيره. راجعه من «التواصل».' END);
  RETURN 'asked';
END $fn$;
REVOKE ALL ON FUNCTION public.admin_safeguarding_officer_set(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_safeguarding_officer_set(uuid, boolean, text) TO authenticated;

-- الاعتماد لمديرٍ غير الطالب وغير المعنيّ. والطالب يسحب طلبه، والمعنيّ لا يقرّر في نفسه.
CREATE FUNCTION public.admin_safeguarding_officer_decide(_request uuid, _approve boolean, _reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r public.cc_safeguarding_officer_requests; _active INTEGER; _is BOOLEAN; _out TEXT;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF _approve IS NULL OR length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('safeguarding_officers', 3));
  SELECT * INTO _r FROM public.cc_safeguarding_officer_requests WHERE id = _request AND decision IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF _r.subject = auth.uid() THEN RAISE EXCEPTION 'not_self' USING ERRCODE = '42501'; END IF;
  IF _approve AND _r.requested_by = auth.uid() THEN RAISE EXCEPTION 'same_person' USING ERRCODE = '42501'; END IF;
  IF _approve THEN
    SELECT count(*), COALESCE(bool_or(x = _r.subject), false) INTO _active, _is
      FROM public.safeguarding_officers_active() x;
    IF _r.wants AND NOT public.has_role(_r.subject, 'admin') THEN
      RAISE EXCEPTION 'not_admin' USING ERRCODE = '22023';
    END IF;
    IF NOT _r.wants AND _is AND _active = 1 THEN RAISE EXCEPTION 'last_officer' USING ERRCODE = '22023'; END IF;
    PERFORM public.safeguarding_officer_apply(_r.subject, _r.wants, _reason);
    _out := 'approved';
  ELSE
    _out := CASE WHEN _r.requested_by = auth.uid() THEN 'withdrawn' ELSE 'rejected' END;
    INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
    VALUES (auth.uid(), 'ask_' || _out, _r.subject, btrim(_reason));
  END IF;
  UPDATE public.cc_safeguarding_officer_requests
     SET decision = _out, decided_by = auth.uid(), decided_at = now() WHERE id = _request;
  PERFORM public.safeguarding_officer_notice(
    ARRAY(SELECT public.safeguarding_officers_active()) || _r.subject || _r.requested_by,
    CASE WHEN _approve THEN 'تغيّر مسؤولو الحماية' ELSE 'لم يتغيّر مسؤولو الحماية' END,
    CASE WHEN NOT _approve THEN 'أُغلق طلب تغيير مسؤول الحماية بلا اعتماد. التفصيل في «التواصل».'
         WHEN _r.wants THEN 'اعتمد مديران تسمية مسؤول حمايةٍ جديد. الأسماء في «التواصل».'
         ELSE 'اعتمد مديران سحب تكليف مسؤول حماية. الأسماء في «التواصل».' END);
  RETURN _out;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_safeguarding_officer_decide(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_safeguarding_officer_decide(uuid, boolean, text) TO authenticated;

-- قرار المسؤول في طلب المحو: يمحو نصّ البلاغ بعد إغلاقه (وإغلاقه يلزمه تصعيدٌ مكتوب)، أو يُبقيه. وكلاهما بسبب.
CREATE FUNCTION public.cc_safeguarding_erasure_settle(_ticket uuid, _purge boolean, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t public.cc_tickets := public.cc_ticket_scoped(_ticket, 'act');
BEGIN
  IF _t.category <> 'safeguarding' THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF _purge IS NULL OR length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.cc_tickets WHERE id = _ticket FOR UPDATE;
  IF NOT public.cc_safeguarding_erasure_waiting(_ticket) THEN
    RAISE EXCEPTION 'no_erasure_request' USING ERRCODE = '22023';
  END IF;
  IF _purge THEN
    IF (SELECT status FROM public.cc_tickets WHERE id = _ticket) <> 'resolved' THEN
      RAISE EXCEPTION 'close_first' USING ERRCODE = '22023';
    END IF;
    PERFORM set_config('cc.safeguarding_purge', 'on', true);
    UPDATE public.cc_messages SET body = public.cc_purged_text(), body_purged_at = now(), attachment_names = '{}'
     WHERE conversation_id = _t.conversation_id AND body_purged_at IS NULL;
    UPDATE public.cc_conversations SET subject = NULL WHERE id = _t.conversation_id;
    PERFORM set_config('cc.safeguarding_purge', 'off', true);
  END IF;
  INSERT INTO public.cc_safeguarding_audit (actor, action, ticket, reason)
  VALUES (auth.uid(), CASE WHEN _purge THEN 'erasure_purge' ELSE 'erasure_keep' END, _ticket, btrim(_reason));
END $fn$;
REVOKE ALL ON FUNCTION public.cc_safeguarding_erasure_settle(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_safeguarding_erasure_settle(uuid, boolean, text) TO authenticated;

-- تعديلاتٌ بسطرٍ على دوالّ قائمة (الجسم الحيّ عبر pg_get_functiondef، كما في 20261229100000):
-- تبقى صلاحياتها، وما لا يطابق مرّةً واحدة بالضبط يوقف الهجرة.
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    -- جهة البلاغ «غير موجودة» لغير المسؤول، بالجواب نفسه الذي يقرؤه لمعرّفٍ لا جهة له.
    (1, 'public.cc_scoped(uuid,text)',
     'IF NOT FOUND OR auth.uid() IS NULL', 'IF NOT FOUND OR auth.uid() IS NULL OR NOT public.cc_contact_visible(_id)'),
    (2, 'public.cc_contact_get(uuid)',
     'IF NOT FOUND OR auth.uid() IS NULL', 'IF NOT FOUND OR auth.uid() IS NULL OR NOT public.cc_contact_visible(_id)'),
    (3, 'public.cc_contact_search(text,text,text,integer)',
     'AND c.merged_into IS NULL AND c.erased_at IS NULL',
     'AND c.merged_into IS NULL AND c.erased_at IS NULL AND public.cc_contact_visible(c.id)'),
    (4, 'public.cc_contact_consent(uuid)',
     'FROM public.cc_contacts WHERE id = _contact;',
     'FROM public.cc_contacts WHERE id = _contact AND public.cc_contact_visible(id);'),
    (5, 'public.cc_consent_set(uuid,text,text,integer,text,text)',
     'FROM public.cc_contacts WHERE id = _contact;',
     'FROM public.cc_contacts WHERE id = _contact AND public.cc_contact_visible(id);'),
    (6, 'public.cc_contact_sample_state(uuid)',
     'WHERE c.id = _contact;', 'WHERE c.id = _contact AND public.cc_contact_visible(c.id);'),
    (7, 'public.cc_contact_mark_sample(uuid,boolean,text)',
     'WHERE id = _contact;', 'WHERE id = _contact AND public.cc_contact_visible(id);'),
    (8, 'public.cc_dsr_check(uuid,text)',
     'IF NOT FOUND OR _c.merged_into IS NOT NULL', 'IF NOT FOUND OR _c.merged_into IS NOT NULL OR NOT public.cc_contact_visible(_id)'),
    (9, 'public.cc_dsr_list(uuid)',
     'WHERE r.contact_id = _id)', 'WHERE r.contact_id = _id AND public.cc_contact_visible(_id))'),
    (10, 'public.cc_merge_propose(uuid,uuid,text)',
     'AND merged_into IS NULL AND erased_at IS NULL)',
     'AND merged_into IS NULL AND erased_at IS NULL AND public.cc_contact_visible(id))'),
    (11, 'public.cc_merge_decide(uuid,boolean)',
     $a$IF NOT FOUND OR _p.state <> 'proposed'$a$,
     $b$IF NOT FOUND OR _p.state <> 'proposed' OR NOT public.cc_contact_visible(_p.from_contact)
     OR NOT public.cc_contact_visible(_p.into_contact)$b$),
    (12, 'public.cc_merge_proposals_open()',
     $a$WHERE p.state IN ('proposed','approved')$a$,
     $b$WHERE p.state IN ('proposed','approved')
       AND public.cc_contact_visible(p.from_contact) AND public.cc_contact_visible(p.into_contact)$b$),
    -- عددٌ يزيد واحداً يوم البلاغ يقوله.
    (13, 'public.cc_metrics_rollup(date)',
     'c.created_at < _to AND c.merged_into IS NULL',
     'c.created_at < _to AND c.merged_into IS NULL AND NOT public.cc_contact_protected(c.id)'),
    (14, 'public.cc_analytics(text,integer)',
     'WHERE country IS NULL AND merged_into IS NULL AND erased_at IS NULL)',
     'WHERE country IS NULL AND merged_into IS NULL AND erased_at IS NULL AND NOT public.cc_contact_protected(id))'),
    -- وحين يكتب صاحب البلاغ رسالةً عادية تبدأ جهته يومها، فلا يدلّ تاريخها على ما سبقها.
    (15, 'public.cc_contact_for_address(text,text,text)',
     $a$  RETURN _id;$a$,
     $b$  IF public.cc_contact_protected(_id) THEN
    UPDATE public.cc_contacts SET created_at = now(), source = _source,
           locale = CASE WHEN _locale IN ('ar', 'en') THEN _locale ELSE locale END WHERE id = _id;
  END IF;
  RETURN _id;$b$),
    -- رسائل الحماية: لا تُعدّ في طابورٍ ولا في سجلّ جهةٍ إلا للمسؤول.
    (16, 'public.cc_ticket_reply(uuid,text,text)',
     $a$NULL, 'cc_ticket', _t.id,$a$,
     $b$NULL, CASE WHEN _t.category = 'safeguarding' THEN 'safeguarding_ticket' ELSE 'cc_ticket' END, _t.id,$b$),
    (17, 'public.cc_contact_timeline(uuid,integer)',
     'WHERE n.contact_id IN (SELECT public.cc_family(_c.id))',
     $b$WHERE n.contact_id IN (SELECT public.cc_family(_c.id))
           AND (NOT public.notification_protected(n.entity) OR public.cc_is_safeguarding_officer())$b$),
    (18, 'public.admin_notifications_queue()',
     'DECLARE _held BOOLEAN;', 'DECLARE _held BOOLEAN; _officer BOOLEAN := public.cc_is_safeguarding_officer();'),
    (19, 'public.admin_notifications_queue()',
     'count(*) AS c FROM public.notifications GROUP BY 1',
     'count(*) AS c FROM public.notifications
         WHERE _officer OR NOT public.notification_protected(entity) GROUP BY 1'),
    (20, 'public.admin_notifications_queue()',
     $a$(SELECT count(*) FROM public.notifications WHERE email_state = 'pending')$a$,
     $b$(SELECT count(*) FROM public.notifications WHERE email_state = 'pending'
                          AND (_officer OR NOT public.notification_protected(entity)))$b$),
    (21, 'public.admin_notifications_queue()',
     $a$(SELECT min(created_at) FROM public.notifications WHERE email_state = 'pending')$a$,
     $b$(SELECT min(created_at) FROM public.notifications WHERE email_state = 'pending'
                          AND (_officer OR NOT public.notification_protected(entity)))$b$),
    (22, 'public.admin_notifications_queue()',
     $a$(SELECT * FROM public.notifications WHERE email_state = 'failed'$a$,
     $b$(SELECT * FROM public.notifications WHERE email_state = 'failed'
               AND (_officer OR NOT public.notification_protected(entity))$b$),
    (23, 'public.system_health()',
     $a$FROM public.notifications WHERE email_state = 'pending')$a$,
     $b$FROM public.notifications
                   WHERE email_state = 'pending' AND NOT public.notification_protected(entity))$b$),
    (24, 'public.system_health()',
     $a$FROM public.notifications WHERE email_state = 'failed')$a$,
     $b$FROM public.notifications
                  WHERE email_state = 'failed' AND NOT public.notification_protected(entity))$b$),
    (25, 'public.system_health()',
     $a$WHERE email_state = 'sent' AND email_sent_at$a$,
     $b$WHERE email_state = 'sent' AND NOT public.notification_protected(entity) AND email_sent_at$b$),
    (26, 'public._ops_checks()',
     $a$WHERE email_state = 'failed' AND created_at$a$,
     $b$WHERE email_state = 'failed' AND NOT public.notification_protected(entity) AND created_at$b$),
    -- الكنس لا يمسّ محادثةً مقيّدة، ولا تعدّها الجودة «تجاوزت مدّتها».
    (27, 'public.cc_body_due(uuid)',
     'SELECT m.body_purged_at IS NULL AND (',
     $b$SELECT m.body_purged_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.cc_conversations r WHERE r.id = m.conversation_id AND r.restricted)
     AND ($b$),
    -- المسؤول يرى أنّ طلب محوٍ ينتظره، ولو أُغلقت التذكرة قبل شهور.
    (28, 'public.cc_ticket_list(text,integer)',
     $a$'breach', public.cc_ticket_breach(t)) AS row,$a$,
     $b$'breach', public.cc_ticket_breach(t), 'escalated', t.escalated_at IS NOT NULL,
      'ref', CASE WHEN t.category = 'safeguarding' THEN public.safeguarding_ref(t.id) END,
      'erasure_waiting', t.category = 'safeguarding' AND public.cc_safeguarding_erasure_waiting(t.id)) AS row,$b$),
    (29, 'public.cc_ticket_list(text,integer)',
     $a$OR t.resolved_at > now() - INTERVAL '30 days' END$a$,
     $b$OR t.resolved_at > now() - INTERVAL '30 days'
                  OR public.cc_safeguarding_erasure_waiting(t.id) END$b$),
    (30, 'public.cc_ticket_get(uuid)',
     $a$'can_act', _can_act,$a$,
     $b$'can_act', _can_act,
    'ref', CASE WHEN _t.category = 'safeguarding' THEN public.safeguarding_ref(_id) END,
    'erasure_waiting', _t.category = 'safeguarding' AND public.cc_safeguarding_erasure_waiting(_id),$b$)
  ) v(n, fn, old, new) ORDER BY n
  LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN
      RAISE EXCEPTION 'patch failed: % (%)', _r.fn, _r.n;
    END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;

-- ── ١ج) الطفل لا يُربط بجهته أمام الناس ──────────────────────────────
-- اسم الجهة ومدينتها مع اسم الطفل وعمره وبلده يكفي ليُعرف في بلدته. فالبطاقة العامّة تقول إنّ له جهةً
-- ميدانية معتمدة، ومعرّف الجهة لمن بينه وبين الطفل صلة: كافله، وجهته، والإدارة.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.orphan_view_core(uuid)'::regprocedure);
        _old TEXT := $a$'org_id', CASE WHEN _safe THEN _o.org_id END,$a$;
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN
    RAISE EXCEPTION 'patch failed: orphan_view_core';
  END IF;
  EXECUTE replace(_def, _old, $b$'org_id', CASE WHEN _manage OR public.is_admin() OR public.sponsors_orphan(_orphan) THEN _o.org_id END,
    'org_approved', EXISTS (SELECT 1 FROM public.care_organizations g WHERE g.id = _o.org_id AND g.status = 'approved'),$b$);
  -- واقتراحات الكافل يقرؤها كلّ حسابٍ مسجَّل: أطفالٌ لم يكفلهم بعد، فبلا جهتهم.
  _def := pg_get_functiondef('public.suggest_orphans_for_sponsor(numeric,text,integer)'::regprocedure);
  _old := 'CASE WHEN c.safe THEN c.org_id END AS m_org';
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN
    RAISE EXCEPTION 'patch failed: suggest_orphans_for_sponsor';
  END IF;
  EXECUTE replace(_def, _old, 'NULL::uuid AS m_org');
END $patch$;

-- كلّ حسابٍ مسجَّل، ولو بلا دور، كان يقرأ بريد كلّ جهةٍ معتمدة وهاتفها ورقم ترخيصها ومعرّف مالكها. فالصفّ كاملاً
-- لصاحب الجهة وللإدارة؛ وما يُعلن منها (الاسم والمدينة والنبذة) تقرؤه صفحة الجهات بمفتاحها العامّ كما كانت.
DROP POLICY IF EXISTS "orgs_read_auth" ON public.care_organizations;
CREATE POLICY "orgs_read_auth" ON public.care_organizations
  FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) OR (select public.is_admin()));

-- ── ٢) صفوف الكفالات للكافل والإدارة وحدهما ──────────────────────────
-- لا شاشة للجهة ولا للوليّ تقرأ هذا الجدول: قوائمهما من `org_orphans`
-- و`guardian_children_overview`، وفيهما مجموعٌ لا يفرّق بين جاريةٍ وموقوفة.

DROP POLICY IF EXISTS "sponsorships_read" ON public.sponsorships;
CREATE POLICY "sponsorships_read" ON public.sponsorships
  FOR SELECT TO authenticated
  USING (sponsor_id = (select auth.uid()) OR (select public.is_admin()));

-- قفل العملة كان يقرأ الكفالات بصلاحية صاحب الملف؛ وقد أُغلقت دونه، فيسأل القاعدة نعم أو لا.
-- ولا تُجيب إلا من يدير الملف، ولا تفرّق بين حالات الكفالة القائمة.
CREATE FUNCTION public.orphan_currency_locked(_orphan uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT public.can_manage_orphan(_orphan) AND EXISTS (
    SELECT 1 FROM public.sponsorships s
     WHERE s.orphan_id = _orphan AND s.status IN ('pending_payment', 'active', 'paused'))
$fn$;
REVOKE ALL ON FUNCTION public.orphan_currency_locked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.orphan_currency_locked(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_orphan_currency()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.currency IS NOT DISTINCT FROM OLD.currency THEN
    RETURN NEW;
  END IF;
  NEW.currency := upper(btrim(COALESCE(NEW.currency, '')));
  IF NEW.currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'orphan: currency must be a three-letter code' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.currency IS DISTINCT FROM OLD.currency
     AND current_user IN ('authenticated', 'anon') AND NOT public.is_admin()
     AND (OLD.status IN ('approved', 'fully_sponsored') OR public.orphan_currency_locked(OLD.id)) THEN
    RAISE EXCEPTION 'orphan: the currency is fixed once the file is published'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;

-- المموَّل ما كان بعملة حاجة الطفل وحده: 500 جنيه ليست 500 دولار. وما بعملةٍ أخرى بلا سعرٍ يُقال بجانبه ولا يُجمع إليه.
-- والإيقاف لا يغيّر المموَّل ولا الحالة، فلا يُكتب الصفّ: وإلا تحرّك `updated_at` الذي تقرؤه الجهة.
CREATE FUNCTION public.child_funding_apply(_orphan UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _sum NUMERIC(12,2);
BEGIN
  SELECT COALESCE(SUM(s.amount),0) INTO _sum FROM public.sponsorships s JOIN public.orphans c ON c.id = s.orphan_id AND c.currency = s.currency
    WHERE s.orphan_id = _orphan AND s.type IN ('monthly','partial') AND s.status IN ('active','paused');
  UPDATE public.orphans o SET funded_monthly = _sum, status = n.status
    FROM (SELECT x.id, CASE WHEN x.status IN ('approved','fully_sponsored')
                 THEN (CASE WHEN x.monthly_need > 0 AND _sum >= x.monthly_need
                            THEN 'fully_sponsored' ELSE 'approved' END)::public.orphan_status
                 ELSE x.status END AS status
            FROM public.orphans x WHERE x.id = _orphan) n
   WHERE o.id = n.id AND (o.funded_monthly, o.status) IS DISTINCT FROM (_sum, n.status);
END $fn$;
REVOKE ALL ON FUNCTION public.child_funding_apply(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.recalc_orphan_funding()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.child_funding_apply(COALESCE(NEW.orphan_id, OLD.orphan_id));
  RETURN NULL;
END; $fn$;

-- غيّر مديرٌ عملة الملف: ما كان مموَّلاً بالعملة السابقة لا يُقرأ بالجديدة.
CREATE FUNCTION public.child_currency_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.child_funding_apply(NEW.id);
  RETURN NULL;
END; $fn$;
REVOKE ALL ON FUNCTION public.child_currency_changed() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_child_currency_changed AFTER UPDATE OF currency ON public.orphans
  FOR EACH ROW WHEN (NEW.currency IS DISTINCT FROM OLD.currency) EXECUTE FUNCTION public.child_currency_changed();
-- وما جُمع قبل هذا الإصدار بعملةٍ أخرى يُعاد حسابه.
UPDATE public.sponsorships s SET currency = s.currency
  FROM public.orphans c WHERE c.id = s.orphan_id AND c.currency <> s.currency AND s.status IN ('active', 'paused');

CREATE OR REPLACE FUNCTION public.mark_sponsorship_excess()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE _gap NUMERIC(12,2);
BEGIN
  SELECT GREATEST(monthly_need - funded_monthly, 0) INTO _gap
    FROM public.orphans WHERE id = NEW.orphan_id AND currency = NEW.currency;
  IF _gap IS NULL THEN RETURN NEW; END IF;
  NEW.exceeds_gap := NEW.amount > _gap;
  NEW.excess_at_creation := GREATEST(NEW.amount - _gap, 0);
  RETURN NEW;
END $fn$;

-- ملفٌّ موثّق لا يقبل كفالةً جديدة لا يكون كذلك إلا لحجز ماله: يقرؤه غير الإدارة كما يقرأ الملف
-- المجمّد، فلا يُعرف أيّهما.
CREATE FUNCTION public.golden_trust_shown(_orphan uuid, _admin boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN _admin OR t->>'state' NOT IN ('verified', 'legacy', 'stale') OR public.golden_accepts_new_support(_orphan)
              THEN t ELSE t || '{"state": "flagged"}'::jsonb END
    FROM (SELECT public.golden_trust(_orphan) AS t) x
$fn$;
REVOKE ALL ON FUNCTION public.golden_trust_shown(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- فريق الدولة يقرأ الجارية والموقوفة رقماً واحداً؛ والإدارة تقرأ كلّ حالةٍ باسمها.
CREATE OR REPLACE FUNCTION public.admin_child_overview(_orphan uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _o public.orphans; _admin BOOLEAN := public.is_admin();
BEGIN
  SELECT * INTO _o FROM public.orphans WHERE id = _orphan;
  IF _o.id IS NULL OR NOT public.country_can(_o.country_code, 'read') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object(
    'ok', true, 'id', _o.id, 'code', _o.code, 'name', _o.display_name,
    'country', _o.country_code, 'status', _o.status,
    'currency', COALESCE(_o.currency, (SELECT p.currency FROM public.platform_settings p LIMIT 1)),
    'need', _o.monthly_need, 'funded', _o.funded_monthly,
    -- كفالاتٌ جارية بعملةٍ لا سعر لها إلى عملة حاجته: لا تدخل في المموَّل.
    'funded_other', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', x.currency, 'amount', x.amount) ORDER BY x.currency)
      FROM (SELECT s.currency, sum(s.amount) AS amount FROM public.sponsorships s
             WHERE s.orphan_id = _o.id AND s.currency <> _o.currency AND s.type IN ('monthly', 'partial')
               AND s.status IN ('active', 'paused') GROUP BY s.currency) x), '[]'::jsonb),
    'org', (SELECT c.name FROM public.care_organizations c WHERE c.id = _o.org_id),
    'verification', public.public_verification(_o.id),
    'trust', public.golden_trust_shown(_o.id, _admin)->>'state',
    'accepts', public.golden_accepts_new_support(_o.id),
    'documents', public.orphan_verification(_o.id),
    'needs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'category', n.category, 'title', n.title, 'amount', n.monthly_amount) ORDER BY n.created_at)
      FROM public.orphan_needs n WHERE n.orphan_id = _o.id), '[]'::jsonb),
    'sponsorships', COALESCE((SELECT jsonb_object_agg(status, n)
      FROM (SELECT CASE WHEN s.status = 'paused' AND NOT _admin THEN 'active'
                        ELSE s.status::text END AS status, count(*) n
              FROM public.sponsorships s
             WHERE s.orphan_id = _o.id GROUP BY 1) x), '{}'::jsonb),
    'open_conflicts', (SELECT count(*) FROM public.data_conflicts d
                        WHERE d.orphan_id = _o.id AND d.status = 'open'),
    'updates', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', u.id, 'kind', u.kind, 'status', u.status, 'caption', u.caption_ar,
        'created_at', u.created_at, 'reviewed_at', u.reviewed_at) ORDER BY u.created_at DESC)
      FROM (SELECT * FROM public.child_updates WHERE orphan_id = _o.id
             ORDER BY created_at DESC LIMIT 30) u), '[]'::jsonb));
END $fn$;

-- خصمٌ وقع بالخطأ (20261230300000) إشعارُه إشعار مالٍ كإشعار كلّ شهر: غرضُه غرضُه، ومن ليس مديراً يقرأ
-- سطره في «سجلّ الجهة» كسطر شهرٍ عاديّ، ولو كان صاحبه كتم بريد الدفعات. ويصله هو بنصّه.
CREATE FUNCTION public.cc_message_line(n public.notifications)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN n.entity IS DISTINCT FROM 'sponsorship_charge_mistake' OR public.is_admin()
    THEN jsonb_build_object('kind', n.kind, 'state', n.email_state, 'reason', n.email_skip_reason)
    WHEN EXISTS (SELECT 1 FROM public.notification_prefs p WHERE p.user_id = n.user_id AND 'payment_succeeded' = ANY (p.muted_kinds))
    THEN '{"kind": "payment_succeeded", "state": "skipped", "reason": "kind_muted"}'::jsonb
    ELSE jsonb_build_object('kind', 'payment_succeeded', 'state', n.email_state, 'reason', n.email_skip_reason) END
$fn$;
REVOKE ALL ON FUNCTION public.cc_message_line(public.notifications) FROM PUBLIC, anon, authenticated;

-- وفي مركز التواصل كذلك: عدد الشرائح (`cc_segment_facts` أعلاه)، ومرحلة الجهة، ومستوى من يستلم. والجهة
-- تقرأ «ليسوا في هذا التحويل» من `org_transfer_batches` بالقاعدة نفسها (20261230203000).
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.cc_refresh(uuid)', $a$WHERE s.sponsor_id = _c.user_id AND s.status = 'active')$a$,
                                $b$WHERE s.sponsor_id = _c.user_id AND s.status IN ('active', 'paused'))$b$),
    ('public.cc_recipient_level(uuid)', $a$WHERE s.sponsor_id = _c.user_id AND s.status = 'active')$a$,
                                        $b$WHERE s.sponsor_id = _c.user_id AND s.status IN ('active', 'paused'))$b$),
    -- أخوات `admin_child_overview`: القائمة ومرشّحها وعدّها، وملفّ الطفل، وعدد كلّ حالٍ في الدولة.
    ('public.admin_children_search(text, text, text, text, integer, integer)',
      $a$public.golden_trust(o.id)$a$, $b$public.golden_trust_shown(o.id, (SELECT public.is_admin()))$b$),
    ('public.country_child_file(uuid)', $a$public.golden_trust(_o.id)$a$, $b$public.golden_trust_shown(_o.id, public.is_admin())$b$),
    ('public.admin_data_health()', $a$public.golden_trust(o.id)$a$, $b$public.golden_trust_shown(o.id, (SELECT public.is_admin()))$b$),
    ('public.cc_default_purpose(notification_kind, text, text, uuid)', $a$WHEN _guest_mail = 'refund' THEN$a$,
      $b$WHEN _guest_mail = 'refund' OR _entity = 'sponsorship_charge_mistake' THEN$b$),
    ('public.cc_contact_timeline(uuid, integer)', $a$n.channel, 'kind', n.kind,
                 'state', n.email_state, 'reason', n.email_skip_reason,$a$, $b$n.channel,$b$),
    ('public.cc_contact_timeline(uuid, integer)', $a$n.entity = 'cc_reply' THEN n.title END) AS item$a$,
      $b$n.entity = 'cc_reply' THEN n.title END) || public.cc_message_line(n) AS item$b$)
  ) v(fn, old, new)
  LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN
      RAISE EXCEPTION 'patch failed: %', _r.fn;
    END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;
DO $$ BEGIN
  PERFORM public.cc_refresh(c.id) FROM public.cc_contacts c
   WHERE EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.sponsor_id = c.user_id AND s.status = 'paused');
END $$;

-- ── ٣) سبب التجميد ───────────────────────────────────────────────────
-- ما جُمّد قبل اليوم «مراجعة»: لا نعرف سببه، فلا يُكشف نصّه إلا للمسؤول.

ALTER TABLE public.orphan_freezes
  ADD COLUMN reason_code text NOT NULL DEFAULT 'review'
    CHECK (reason_code IN ('review', 'documents', 'safeguarding'));

DROP POLICY IF EXISTS "orphan_freezes_admin" ON public.orphan_freezes;
CREATE POLICY "orphan_freezes_officer_read" ON public.orphan_freezes
  FOR SELECT TO authenticated USING ((select public.cc_is_safeguarding_officer()));

-- من جمّد أو رفع أو حاول الرفع: اسم مسؤول الحماية على الصفّ يقول إنّ التجميد حماية لا مراجعة. فلا يُسمّى
-- لغير المسؤولين إلا في «وثائق»، وتقول الشاشة «الإدارة». وما لا رمز فيه كُتب قبل اليوم فلا يُعرف سببه.
CREATE FUNCTION public.freeze_actor_hidden(_kind text, _detail jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT (_kind IN ('sec_orphan_frozen', 'sec_orphan_unfrozen')
          OR (_kind = 'sec_mfa_required' AND COALESCE(_detail->>'action', '') = 'orphan_unfreeze'))
     AND (COALESCE(_detail->>'code', '') <> 'documents' OR COALESCE(_detail, '{}'::jsonb) ? 'reason')
$fn$;
REVOKE ALL ON FUNCTION public.freeze_actor_hidden(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.freeze_actor_hidden(text, jsonb) TO authenticated, service_role;

-- سجلّ السلامة متسلسل البصمات فلا تُعدَّل صفوفه: صفوف التجميد هذه فيه لا يقرؤها إلا المسؤول.
DROP POLICY IF EXISTS "il_admin" ON public.integrity_log;
CREATE POLICY "il_admin" ON public.integrity_log
  FOR SELECT TO authenticated
  USING ((select public.is_admin())
     AND (NOT public.freeze_actor_hidden(kind, detail) OR (select public.cc_is_safeguarding_officer())));

DROP FUNCTION public.admin_orphan_freeze(uuid, text);
CREATE FUNCTION public.admin_orphan_freeze(_orphan uuid, _reason text, _code text DEFAULT 'review')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _officer BOOLEAN := public.cc_is_safeguarding_officer(); _note TEXT := btrim(COALESCE(_reason, ''));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _code IS NULL OR _code NOT IN ('review', 'documents', 'safeguarding') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_code');
  END IF;
  IF _note = '' OR length(_note) > 500 THEN RETURN jsonb_build_object('ok', false, 'code', 'note_required'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orphans WHERE id = _orphan) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'orphan_unknown');
  END IF;
  -- مراجعةٌ أو حماية لا يبدّلها غير المسؤول؛ والجواب واحدٌ فيهما، فلا يُعرف أيّهما.
  INSERT INTO public.orphan_freezes AS z (orphan_id, reason, reason_code, frozen_by)
  VALUES (_orphan, _note, _code, auth.uid())
  ON CONFLICT (orphan_id) DO UPDATE
     -- `frozen_at` بدء التجميد لا آخر تعديلٍ لسببه: به يُعدّ الشهر الذي يقرّر بعده مدير. ووقت التعديل في السجلّ.
     SET reason = EXCLUDED.reason, reason_code = EXCLUDED.reason_code, frozen_by = EXCLUDED.frozen_by
   WHERE z.reason_code = 'documents' OR _officer;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'already_frozen'); END IF;
  -- السبب بحقيقته في سجلّ الحماية وحده؛ وفي السجلّ الذي تقرؤه الإدارة ما يظهر لها.
  INSERT INTO public.cc_safeguarding_audit (actor, action, subject, reason)
  VALUES (auth.uid(), 'freeze', _orphan, _code || ': ' || _note);
  PERFORM public.security_event('orphan_frozen', jsonb_build_object('code',
    CASE _code WHEN 'documents' THEN 'documents' ELSE 'review' END), _orphan);
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_orphan_freeze(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_orphan_freeze(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_orphan_unfreeze(_orphan uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _code TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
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
  RETURN jsonb_build_object('ok', true);
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_security_switches(_orphan uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _officer BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('ok', true, 'sso_disabled', public.sso_disabled(),
    'frozen', (SELECT jsonb_build_object(
                 'code', CASE WHEN _officer OR z.reason_code = 'documents' THEN z.reason_code ELSE 'review' END,
                 'reason', CASE WHEN _officer OR z.reason_code = 'documents' THEN z.reason END,
                 'at', z.frozen_at,
                 'can_lift', _officer OR z.reason_code = 'documents')
                 FROM public.orphan_freezes z WHERE z.orphan_id = _orphan));
END $fn$;
-- سجلّ القرارات: نصّ التجميد القديم للمسؤول وحده.
CREATE OR REPLACE FUNCTION public.admin_decision_log(_orphan uuid DEFAULT NULL::uuid, _kind text DEFAULT NULL::text, _before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _before_id text DEFAULT NULL::text, _limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _n INTEGER := LEAST(GREATEST(COALESCE(_limit, 30), 1), 100); _rows JSONB;
        _officer BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _kind IS NOT NULL AND _kind NOT IN ('decisions', 'security') THEN
    RAISE EXCEPTION 'kind_unknown' USING ERRCODE = '22023';
  END IF;
  WITH ev AS (
    (SELECT l.id::text AS id, 'audit' AS src, l.created_at AS at, l.actor_id AS actor, l.action,
            CASE WHEN l.entity = 'orphans' THEN l.entity_id END AS orphan_id,
            l.meta->>'field' AS field, l.meta->'was' AS was, l.meta->'value' AS val,
            -- ما يُفهم به القرار؛ الملاحظة الحرّة لا تُعاد.
            jsonb_strip_nulls(jsonb_build_object(
              'choice', l.meta->>'choice', 'signal', l.meta->>'signal', 'severity', l.meta->>'severity',
              'status', l.meta->>'status', 'decision', l.meta->>'decision', 'from', l.meta->>'from',
              'to', l.meta->>'to', 'role', l.meta->>'role', 'records', l.meta->'records',
              'country', l.meta->>'country')) AS detail
       FROM public.audit_log l
      WHERE COALESCE(_kind, 'decisions') = 'decisions'
        AND (_orphan IS NULL OR (l.entity = 'orphans' AND l.entity_id = _orphan))
        AND (_before_at IS NULL OR (l.created_at, l.id::text) < (_before_at, _before_id))
      ORDER BY l.created_at DESC, l.id DESC LIMIT _n + 1)
    UNION ALL
    -- «أُبقيت القيمة»: الحسم بـkeep لا يكتب سطر تدقيق، فيُقرأ من التعارض نفسه.
    (SELECT d.id::text, 'conflict', d.resolved_at, d.resolved_by, 'golden_conflict_keep', d.orphan_id,
            d.field, d.current_value, COALESCE(d.proposed_value, d.office_value, d.wamy_value), '{}'::jsonb
       FROM public.data_conflicts d
      WHERE d.resolution = 'kept' AND d.resolved_at IS NOT NULL
        AND COALESCE(_kind, 'decisions') = 'decisions'
        AND (_orphan IS NULL OR d.orphan_id = _orphan)
        AND (_before_at IS NULL OR (d.resolved_at, d.id::text) < (_before_at, _before_id))
      ORDER BY d.resolved_at DESC, d.id DESC LIMIT _n + 1)
    UNION ALL
    (SELECT 'i' || lpad(g.id::text, 19, '0'), 'security', g.at, g.actor, g.kind, g.orphan_id, NULL, NULL, NULL,
            jsonb_strip_nulls(jsonb_build_object('action', g.detail->>'action', 'code', g.detail->>'code',
                                                 'reason', CASE WHEN g.kind <> 'sec_orphan_frozen' OR _officer
                                                                  THEN g.detail->>'reason' END)) AS detail
       FROM public.integrity_log g
      WHERE g.kind LIKE 'sec\_%' AND COALESCE(_kind, 'security') = 'security'
        AND (_orphan IS NULL OR g.orphan_id = _orphan)
        AND (_before_at IS NULL OR (g.at, 'i' || lpad(g.id::text, 19, '0')) < (_before_at, _before_id))
      ORDER BY g.at DESC, g.id DESC LIMIT _n + 1)
  ), page AS (
    SELECT ev.*, COALESCE(NULLIF(btrim(p.full_name), ''), u.email) AS actor_name,
           o.code AS code, o.country_code AS country
      FROM ev
      LEFT JOIN public.profiles p ON p.id = ev.actor
      LEFT JOIN auth.users u ON u.id = ev.actor
      LEFT JOIN public.orphans o ON o.id = ev.orphan_id
     ORDER BY ev.at DESC, ev.id DESC
     LIMIT _n + 1)
  SELECT jsonb_agg(jsonb_build_object(
           'id', id, 'src', src, 'at', at, 'actor', actor_name, 'action', action, 'orphan_id', orphan_id,
           'code', code, 'country', COALESCE(country, detail->>'country'), 'field', field,
           'from', was, 'to', val, 'detail', detail) ORDER BY at DESC, id DESC)
    INTO _rows FROM page;
  _rows := COALESCE(_rows, '[]'::jsonb);
  RETURN jsonb_build_object(
    'rows', CASE WHEN jsonb_array_length(_rows) > _n THEN _rows - _n ELSE _rows END,
    'has_more', jsonb_array_length(_rows) > _n);
END $function$;

-- ── ٤) إشعاراتٌ بلا اسم طفل ───────────────────────────────────────────
-- الكافل يصل إلى صفحة كفالته، والجهة والإدارة إلى رمز الملفّ. والاسم خلف الدخول وحده.
-- وما يكتبه المراجع بيده لا يخرج في إشعارٍ أبداً، ولا يُفحص بحثاً عن اسم: لا فاحص يعرف كلّ كتابةٍ لاسم.
-- يقول الإشعار إنّ السبب في مساحة الجهة، وتجده هناك عند الملفّ نفسه (`org_orphans.review_notes`).

-- ملاحظات الإدارة على الملفّ لجهته وحدها: كلّ تقريرٍ أُعيد وما زال ينتظر التصحيح، وآخر تعديلٍ حُسم بملاحظة.
CREATE OR REPLACE FUNCTION public.org_orphans()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', o.id, 'code', o.code, 'display_name', o.display_name,
    'city', o.city, 'country', o.country, 'region', o.region,
    'status', o.status, 'monthly_need', o.monthly_need,
    'funded_monthly', o.funded_monthly, 'currency', o.currency,
    'created_at', o.created_at, 'rejection_code', o.rejection_code,
    'rejection_reason', o.rejection_reason, 'photo_consent', o.photo_consent,
    'pending_fields', COALESCE((SELECT jsonb_agg(k ORDER BY k)
                                  FROM public.orphan_pending_edits pe,
                                       jsonb_object_keys(pe.changes) k
                                 WHERE pe.orphan_id = o.id), '[]'::jsonb),
    'needs_pending_review', (SELECT count(*) FROM public.orphan_needs n
                              WHERE n.orphan_id = o.id AND NOT n.text_reviewed),
    'review_notes', (SELECT COALESCE(jsonb_agg(x.note ORDER BY x.at DESC), '[]'::jsonb) FROM (
        SELECT r.reviewed_at AS at, jsonb_build_object('kind', 'report_returned', 'period', r.period,
                                                       'note', r.review_note, 'at', r.reviewed_at) AS note
          FROM public.progress_reports r
         WHERE r.orphan_id = o.id AND r.status = 'rejected' AND btrim(r.review_note) <> ''
        UNION ALL
        (SELECT a.created_at, jsonb_build_object('kind', replace(a.action, 'orphan.', ''),
                                                 'note', a.meta->>'note', 'at', a.created_at)
           FROM public.audit_log a
          WHERE a.entity_id = o.id AND a.entity = 'orphan'
            AND a.action IN ('orphan.edit_approved', 'orphan.edit_rejected') AND a.meta->>'note' IS NOT NULL
          ORDER BY a.created_at DESC LIMIT 1)) x)
  ) ORDER BY o.created_at DESC), '[]'::jsonb)
  FROM public.orphans o
  WHERE auth.uid() IS NOT NULL AND public.owns_org(o.org_id);
$function$;

CREATE FUNCTION public.sponsorship_file_code(_sponsorship uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT o.code FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
   WHERE s.id = _sponsorship
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_file_code(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_file_code(uuid) TO service_role;

-- سبب خروج الطفل على صفحة الكفالة لصاحبها وحده، ورمزاً لا نصّاً: الصفحة تكتبه بلغته.
CREATE FUNCTION public.my_sponsorship_exit_reason(_sponsorship uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT o.exit_reason FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
   WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid() AND s.end_reason = 'child_exit'
$fn$;
REVOKE ALL ON FUNCTION public.my_sponsorship_exit_reason(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_sponsorship_exit_reason(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.end_sponsorships_on_child_exit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _s        RECORD;
  _ended    INTEGER := 0;
  _live     INTEGER := 0;
  _ids      UUID[];
  _unsent   JSONB;
  _moved    JSONB;
  _delay    INTERVAL := CASE WHEN NEW.exit_reason = 'deceased' THEN interval '14 days' ELSE interval '3 days' END;
BEGIN
  FOR _s IN SELECT * FROM public.sponsorships
             WHERE orphan_id = NEW.id AND status IN ('pending_payment', 'active', 'paused')
             ORDER BY id FOR NO KEY UPDATE LOOP
    UPDATE public.sponsorships
       SET status = CASE WHEN _s.status = 'pending_payment' THEN 'cancelled'::public.sponsorship_status
                         ELSE 'completed'::public.sponsorship_status END,
           ended_at = now(), end_reason = 'child_exit', paused_until = NULL,
           provider_cancel_state = CASE WHEN _s.provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN _s.provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _s.id;
    PERFORM public.close_pending_payments(_s.id, 'child_exit');
    _ended := _ended + 1;

    IF _s.status = 'pending_payment' THEN
      PERFORM public.notify(_s.sponsor_id, 'other',
        'أُغلق طلب كفالتك',
        'أُغلق طلب كفالة لم تكتمل، ولن يُطلب منك أيّ دفع. التفاصيل في صفحة الكفالة.',
        '/sponsorships/' || _s.id, 'sponsorship', _s.id);
    ELSE
      _live := _live + 1;
      PERFORM public.notify(_s.sponsor_id, 'other',
        'انتهت كفالتك',
        'انتهت كفالة طفل تكفله' || public.no_more_charges(_s.id, '، ولن يُخصم منك شيء بعدها') || '. التفاصيل في صفحة الكفالة.',
        '/sponsorships/' || _s.id, 'sponsorship', _s.id);
      INSERT INTO public.sponsor_exit_followups (sponsorship_id, sponsor_id, orphan_id, amount, currency, due_at)
      VALUES (_s.id, _s.sponsor_id, NEW.id, _s.amount, _s.currency, now() + _delay)
      ON CONFLICT (sponsorship_id) DO NOTHING;
    END IF;
  END LOOP;

  -- ما دُفع له ولم يُرسل، ولو من كفالةٍ انتهت قبل خروجه: القرار فيه يُفتح الآن، والبند يذكر أشهره ومبلغه.
  SELECT array_agg(id) INTO _ids FROM public.sponsorships WHERE orphan_id = NEW.id AND status <> 'pending_payment';
  PERFORM public.charge_hold_touch(_ids);
  SELECT jsonb_agg(u.line ORDER BY u.month, u.source_id) FILTER (WHERE NOT u.undecided),
         jsonb_agg(u.line ORDER BY u.month, u.source_id) FILTER (WHERE u.undecided) INTO _unsent, _moved
    FROM (SELECT n.*, jsonb_build_object('month', to_char(n.month, 'YYYY-MM'), 'amount', n.amount, 'currency', n.currency) AS line
            FROM public.sponsorships_unsent(_ids) n) u;
  IF _ended > 0 OR COALESCE(_unsent, _moved) IS NOT NULL THEN
    INSERT INTO public.money_issues (kind, orphan_id, detail)
    VALUES ('child_exit', NEW.id, jsonb_build_object('reason', NEW.exit_reason, 'note', NEW.exit_note, 'ended', _ended, 'live', _live)
                                  || jsonb_strip_nulls(jsonb_build_object('unsent', _unsent, 'undecided', _moved)));
  END IF;
  PERFORM public.log_integrity('child_exit', NEW.id,
    jsonb_build_object('reason', NEW.exit_reason, 'sponsorships_ended', _ended));
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.send_due_exit_followups()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _j UUID; _f RECORD; _c RECORD; _n INTEGER := 0; _e UUID; _contact UUID; _res JSONB;
        _title TEXT; _body TEXT; _link TEXT; _entity TEXT; _eid UUID;
BEGIN
  SELECT id INTO _j FROM public.cc_journeys WHERE key = 'exit_followup' AND status = 'approved';

  INSERT INTO public.cc_journey_enrollments (journey_key, journey_id, entity, entity_id, sponsorship_id, next_at)
  SELECT 'exit_followup', _j, 'sponsorship', f.sponsorship_id, f.sponsorship_id, f.due_at
    FROM public.sponsor_exit_followups f
   WHERE f.sent_at IS NULL
  ON CONFLICT (journey_key, entity, entity_id, contact_id) DO NOTHING;

  FOR _f IN SELECT * FROM public.sponsor_exit_followups
             WHERE sent_at IS NULL AND due_at <= now()
             ORDER BY due_at FOR UPDATE SKIP LOCKED LOOP
    SELECT id INTO _e FROM public.cc_journey_enrollments
     WHERE journey_key = 'exit_followup' AND entity = 'sponsorship' AND entity_id = _f.sponsorship_id;

    SELECT s.id, s.gap, s.currency INTO _c
      FROM public.suggest_orphans_for_amount(_f.amount, _f.orphan_id, 10) s
     WHERE s.currency = _f.currency
       AND NOT EXISTS (SELECT 1 FROM public.sponsorships x
                        WHERE x.orphan_id = s.id AND x.sponsor_id = _f.sponsor_id
                          AND x.status IN ('pending_payment', 'active', 'paused'))
     LIMIT 1;

    IF _c.id IS NOT NULL THEN
      _title := 'طفل ينتظر كافلاً';
      _body := 'إن أردت أن يستمرّ عطاؤك، ففي الدليل طفل ينتظر من يكفله، والمتبقّي من احتياجه الشهري '
               || trim(to_char(_c.gap, 'FM999999990.##')) || ' ' || _c.currency
               || '. لا التزام عليك، واختر متى شئت.';
      _link := '/orphans/' || _c.id; _entity := 'orphan'; _eid := _c.id;
    ELSE
      _title := 'أطفال ينتظرون كافلاً';
      _body := 'إن أردت أن يستمرّ عطاؤك، ففي الدليل ملفات معتمدة تنتظر. لا التزام عليك، واختر متى شئت.';
      _link := '/orphans'; _entity := NULL; _eid := NULL;
    END IF;

    _contact := public.cc_member_contact(_f.sponsor_id);
    _res := NULL;
    IF _contact IS NOT NULL THEN
      BEGIN
        _res := public.cc_enqueue(_contact, 'service', 'other', _title, _body, _link, _entity, _eid,
                                  'email', 'anonymous', NULL, 'journey:exit_followup:' || _f.sponsorship_id);
      EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN
        _res := jsonb_build_object('state', 'refused', 'reason', SQLERRM);
      END;
    END IF;

    UPDATE public.sponsor_exit_followups SET sent_at = now(), suggested_orphan = _c.id
     WHERE sponsorship_id = _f.sponsorship_id;
    IF _e IS NOT NULL THEN
      UPDATE public.cc_journey_enrollments
         SET contact_id = COALESCE(_contact, contact_id), step = 1, last_step = 'suggest', updated_at = now()
       WHERE id = _e;
      PERFORM public.cc_journey_event(_e, 'step', 'suggest',
        COALESCE(_res->>'state', 'no_contact'), NULLIF(_res->>'id', '')::uuid);
      PERFORM public.cc_journey_end(_e,
        CASE WHEN _res ? 'id' THEN 'completed' ELSE 'exited' END,
        CASE WHEN _res ? 'id' THEN 'done' WHEN _res IS NULL THEN 'no_contact' ELSE 'refused' END);
    END IF;
    _n := _n + 1;
    _c := NULL; _e := NULL;
  END LOOP;
  RETURN _n;
END $function$;

CREATE OR REPLACE FUNCTION public.apply_due_sponsorship_transitions()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r RECORD; _cancelled INTEGER := 0; _resumed INTEGER := 0;
BEGIN
  -- الطفل وكفالته معاً أو لا هذه المرّة: لا ينتظر الدور أحداً وهو يمسك كفالاتٍ أخرى.
  FOR _r IN SELECT s.id, s.sponsor_id, s.cancel_effective_at FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
             WHERE s.status IN ('active', 'paused') AND s.cancel_effective_at IS NOT NULL
               AND s.cancel_effective_at <= now()
             FOR NO KEY UPDATE OF o, s SKIP LOCKED LOOP
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = _r.cancel_effective_at,
           end_reason = COALESCE(end_reason, 'sponsor_cancelled'), paused_until = NULL
     WHERE id = _r.id;
    PERFORM public.close_pending_payments(_r.id, 'sponsorship_cancelled');
    PERFORM public.notify(_r.sponsor_id, 'other',
      'انتهت كفالتك',
      'انتهت الكفالة كما طلبت بعد آخر شهر مدفوع' || public.no_more_charges(_r.id, '، ولن يُخصم منك شيء بعدها') || '. شكراً لما قدّمت.',
      '/sponsorships/' || _r.id, 'sponsorship', _r.id);
    _cancelled := _cancelled + 1;
  END LOOP;

  FOR _r IN SELECT s.id, s.sponsor_id FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
             WHERE s.status = 'paused' AND s.paused_until IS NOT NULL AND s.paused_until <= now()
             FOR NO KEY UPDATE OF o, s SKIP LOCKED LOOP
    UPDATE public.sponsorships SET status = 'active', paused_until = NULL WHERE id = _r.id;
    PERFORM public.notify(_r.sponsor_id, 'other',
      'استُؤنفت كفالتك',
      'انتهت مدّة الإيقاف المؤقّت، وعادت الكفالة جارية.',
      '/sponsorships/' || _r.id, 'sponsorship', _r.id);
    _resumed := _resumed + 1;
  END LOOP;

  RETURN jsonb_build_object('cancelled', _cancelled, 'resumed', _resumed);
END $function$;

CREATE OR REPLACE FUNCTION public.sponsor_pause_sponsorship(_sponsorship uuid, _months integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _s public.sponsorships%ROWTYPE; _until TIMESTAMPTZ;
BEGIN
  IF _months IS NULL OR _months < 1 OR _months > 3 THEN
    RAISE EXCEPTION 'sponsor_pause: between one and three months' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _s FROM public.sponsorship_lock((SELECT s.id FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid()));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sponsor_pause: no such sponsorship' USING ERRCODE = 'P0002';
  END IF;
  IF _s.status <> 'active' OR _s.cancel_effective_at IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_pause: only an ongoing sponsorship can pause (%)', _s.status
      USING ERRCODE = '55000';
  END IF;
  IF _s.provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_pause: card subscriptions cannot be paused yet'
      USING ERRCODE = '0A000';
  END IF;

  -- الإيقاف يبدأ بعد ما دُفع: الشهر المدفوع يصل الطفلَ كاملاً.
  _until := GREATEST(now(), COALESCE(public.sponsorship_paid_through(_sponsorship), now()))
            + make_interval(months => _months);
  UPDATE public.sponsorships SET status = 'paused', paused_until = _until WHERE id = _sponsorship;

  PERFORM public.write_audit('sponsorship.paused', 'sponsorship', _sponsorship,
    jsonb_build_object('months', _months, 'until', _until));
  PERFORM public.notify_sponsorship_watchers(_sponsorship,
    'كفالة الملفّ ' || public.sponsorship_file_code(_sponsorship) || ' موقوفة مؤقّتاً',
    'أوقف الكافل كفالته مؤقّتاً، وتُستأنف تلقائياً في '
      || to_char(_until AT TIME ZONE 'UTC', 'YYYY-MM-DD') || '.');
  RETURN jsonb_build_object('status', 'paused', 'paused_until', _until);
END $function$;

CREATE OR REPLACE FUNCTION public.sponsor_resume_sponsorship(_sponsorship uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _s public.sponsorships%ROWTYPE;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock((SELECT s.id FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid()));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sponsor_resume: no such sponsorship' USING ERRCODE = 'P0002';
  END IF;
  -- إيقاف المزوّد (paused_until فارغ) لا يُرفع من هنا.
  IF _s.status <> 'paused' OR _s.paused_until IS NULL THEN
    RAISE EXCEPTION 'sponsor_resume: not paused by the sponsor' USING ERRCODE = '55000';
  END IF;
  UPDATE public.sponsorships SET status = 'active', paused_until = NULL WHERE id = _sponsorship;
  PERFORM public.write_audit('sponsorship.resumed', 'sponsorship', _sponsorship,
    jsonb_build_object('by', 'sponsor'));
  PERFORM public.notify_sponsorship_watchers(_sponsorship,
    'استُؤنفت كفالة الملفّ ' || public.sponsorship_file_code(_sponsorship),
    'رفع الكافل الإيقاف المؤقّت.');
  RETURN jsonb_build_object('status', 'active');
END $function$;

CREATE OR REPLACE FUNCTION public.sponsor_cancel_sponsorship(_sponsorship uuid, _reason text DEFAULT NULL::text, _note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _s         public.sponsorships%ROWTYPE;
  _effective TIMESTAMPTZ;
  _immediate BOOLEAN;
  _provider  BOOLEAN;
  _note_c    TEXT := NULLIF(btrim(COALESCE(_note, '')), '');
BEGIN
  IF _reason IS NOT NULL AND _reason NOT IN ('financial', 'another_child', 'dissatisfied', 'temporary', 'other') THEN
    RAISE EXCEPTION 'sponsor_cancel: unknown reason %', _reason USING ERRCODE = '22023';
  END IF;
  IF length(COALESCE(_note_c, '')) > 500 THEN
    RAISE EXCEPTION 'sponsor_cancel: note too long' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO _s FROM public.sponsorship_lock((SELECT s.id FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid()));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sponsor_cancel: no such sponsorship' USING ERRCODE = 'P0002';
  END IF;
  IF _s.status IN ('cancelled', 'completed') THEN
    RAISE EXCEPTION 'sponsor_cancel: already ended' USING ERRCODE = '55000';
  END IF;
  IF _s.cancel_effective_at IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_cancel: already scheduled' USING ERRCODE = '55000';
  END IF;

  _provider := _s.provider_subscription_id IS NOT NULL;

  IF _s.status = 'pending_payment' THEN
    _immediate := true;
    _effective := now();
  ELSE
    _effective := GREATEST(now(), COALESCE(public.sponsorship_paid_through(_sponsorship), now()));
    _immediate := _effective <= now();
  END IF;

  UPDATE public.sponsorships
     SET cancel_requested_at = now(), cancel_effective_at = _effective,
         cancel_reason = _reason, cancel_note = _note_c,
         status = CASE WHEN _immediate THEN 'cancelled'::public.sponsorship_status ELSE status END,
         ended_at = CASE WHEN _immediate THEN now() ELSE ended_at END,
         end_reason = CASE WHEN _immediate THEN 'sponsor_cancelled' ELSE end_reason END,
         paused_until = CASE WHEN _immediate THEN NULL ELSE paused_until END,
         provider_cancel_state = CASE WHEN _provider THEN 'pending' ELSE provider_cancel_state END,
         provider_cancel_mode = CASE WHEN _provider THEN
                                  -- خصمٌ أوقفناه نحن لا آخرَ مدّةٍ له عند المزوّد: يُلغى اشتراكه الآن.
                                  (CASE WHEN _immediate OR (_s.status = 'paused' AND public.sponsorship_stop_live(_sponsorship))
                                        THEN 'immediate' ELSE 'scheduled' END)
                                ELSE provider_cancel_mode END
   WHERE id = _sponsorship;

  IF _immediate THEN
    PERFORM public.close_pending_payments(_sponsorship, 'sponsorship_cancelled');
  END IF;

  PERFORM public.write_audit('sponsorship.cancel_requested', 'sponsorship', _sponsorship,
    jsonb_build_object('reason', _reason, 'note', _note_c, 'effective_at', _effective,
                       'immediate', _immediate, 'provider_cancel', _provider,
                       'from', _s.status));

  IF _s.status <> 'pending_payment' THEN
    PERFORM public.notify_sponsorship_watchers(_sponsorship,
      'كافل أنهى كفالة الملفّ ' || public.sponsorship_file_code(_sponsorship),
      'تنتهي الكفالة في ' || to_char(_effective AT TIME ZONE 'UTC', 'YYYY-MM-DD')
        || ' بعد آخر شهرٍ مدفوع. ' || COALESCE('السبب: ' || (CASE _reason
             WHEN 'financial' THEN 'ظرفٌ مالي' WHEN 'another_child' THEN 'كفالة طفلٍ آخر'
             WHEN 'dissatisfied' THEN 'عدم رضا' WHEN 'temporary' THEN 'توقّفٌ مؤقّت'
             WHEN 'other' THEN 'آخر' END) || '.', ''));
    PERFORM public.notify(_s.sponsor_id, 'other',
      'سُجّل إنهاء كفالتك',
      'تبقى الكفالة جاريةً حتى ' || to_char(_effective AT TIME ZONE 'UTC', 'YYYY-MM-DD')
        || ' ثم تنتهي' || public.no_more_charges(_sponsorship, '، ولا يُخصم منك شيء بعدها') || '.',
      '/sponsorships/' || _sponsorship, 'sponsorship', _sponsorship);
  END IF;

  RETURN jsonb_build_object('status', CASE WHEN _immediate THEN 'cancelled' ELSE _s.status::text END,
                            'effective_at', _effective, 'immediate', _immediate,
                            'provider_cancel', _provider);
END $function$;

CREATE OR REPLACE FUNCTION public.sponsor_change_amount(_sponsorship uuid, _amount numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _s public.sponsorships%ROWTYPE; _min NUMERIC; _max NUMERIC;
BEGIN
  SELECT min_sponsorship, max_sponsorship INTO _min, _max FROM public.platform_settings WHERE id;
  IF _amount IS NULL OR _amount < COALESCE(_min, 5) OR _amount > COALESCE(_max, 100000)
     OR _amount <> round(_amount, 2) THEN
    RAISE EXCEPTION 'sponsor_change_amount: amount out of range' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _s FROM public.sponsorship_lock((SELECT s.id FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid()));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sponsor_change_amount: no such sponsorship' USING ERRCODE = 'P0002';
  END IF;
  IF _s.status NOT IN ('pending_payment', 'active', 'paused') OR _s.cancel_effective_at IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: sponsorship is ending' USING ERRCODE = '55000';
  END IF;
  IF _s.provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: card subscriptions cannot change amount yet'
      USING ERRCODE = '0A000';
  END IF;
  -- شروط التحصيل بعملةٍ أخرى مثبّتة عند الإنشاء (charge_amount بسعرٍ محفوظ):
  -- تغيير المقيَّد وحده يفصله عن المحصَّل، فيُرفض وتُنشأ كفالةٌ بمبلغٍ جديد.
  IF _s.charge_currency IS NOT NULL OR _s.charge_amount IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: charge terms are fixed in another currency'
      USING ERRCODE = '55000';
  END IF;
  IF _amount = _s.amount THEN
    RETURN jsonb_build_object('amount', _amount, 'changed', false);
  END IF;

  UPDATE public.sponsorships SET amount = _amount WHERE id = _sponsorship;
  -- التحويل المنتظَر يُنتظر بالمبلغ الجديد.
  UPDATE public.sponsorship_payments SET amount = _amount
   WHERE sponsorship_id = _sponsorship AND status = 'pending'
     AND COALESCE(provider, 'manual') = 'manual';

  PERFORM public.write_audit('sponsorship.amount_changed', 'sponsorship', _sponsorship,
    jsonb_build_object('from', _s.amount, 'to', _amount, 'currency', _s.currency));
  IF _s.status <> 'pending_payment' THEN
    PERFORM public.notify_sponsorship_watchers(_sponsorship,
      'تغيّر مبلغ كفالة الملفّ ' || public.sponsorship_file_code(_sponsorship),
      'من ' || _s.amount || ' إلى ' || _amount || ' ' || _s.currency || ' شهرياً، من الدفعة القادمة.');
  END IF;
  RETURN jsonb_build_object('amount', _amount, 'changed', true);
END $function$;

CREATE OR REPLACE FUNCTION public.review_orphan(_id uuid, _decision text, _code rejection_code DEFAULT NULL::rejection_code, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _prev public.orphan_status; _owner UUID; _code_no TEXT; _missing TEXT[]; _funded BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'review_orphan: not authorised' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved', 'rejected', 'under_review') THEN
    RAISE EXCEPTION 'review_orphan: unknown decision %', _decision USING ERRCODE = '22023';
  END IF;
  IF _decision = 'rejected' AND _code IS NULL THEN
    RAISE EXCEPTION 'review_orphan: rejection requires a structured code' USING ERRCODE = '22023';
  END IF;

  SELECT status, code, (monthly_need > 0 AND funded_monthly >= monthly_need)
    INTO _prev, _code_no, _funded
    FROM public.orphans WHERE id = _id;
  IF _prev IS NULL THEN
    RAISE EXCEPTION 'review_orphan: no orphan %', _id USING ERRCODE = 'P0002';
  END IF;

  IF _decision = 'approved' THEN
    _missing := public.orphan_missing_publication_docs(_id);
    IF cardinality(_missing) > 0 THEN
      RAISE EXCEPTION 'review_orphan: documents not verified (%)', array_to_string(_missing, ', ')
        USING ERRCODE = 'check_violation',
              HINT = 'وثّق شهادة الوفاة وإثبات الوصاية قبل الاعتماد.';
    END IF;
  END IF;

  /* والطفل الذي اكتمل تمويله وأُعيد للمراجعة بعد تعديلٍ يعود «مكفولاً
     بالكامل» لا «معتمَداً» — دالّة التمويل لا تمسّ حالةً خارج النشر. */
  UPDATE public.orphans SET
    status = CASE WHEN _decision = 'approved' AND COALESCE(_funded, false)
                  THEN 'fully_sponsored'::public.orphan_status
                  ELSE _decision::public.orphan_status END,
    approved_at = CASE WHEN _decision = 'approved' THEN now() ELSE NULL END,
    rejection_code = CASE WHEN _decision = 'rejected' THEN _code ELSE NULL END,
    rejection_reason = CASE WHEN _decision = 'rejected' THEN _reason ELSE NULL END,
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  WHERE id = _id;

  SELECT co.owner_id INTO _owner
    FROM public.orphans o JOIN public.care_organizations co ON co.id = o.org_id
   WHERE o.id = _id;

  IF _decision = 'approved' THEN
    PERFORM public.write_timeline(_id, 'orphan.approved', NULL);
    PERFORM public.notify(_owner, 'orphan_approved',
      'اعتُمد الملفّ ' || _code_no,
      'صار الملف منشوراً وقابلاً للكفالة.', '/org', 'orphan', _id);
  ELSIF _decision = 'rejected' THEN
    PERFORM public.write_timeline(_id, 'orphan.rejected', _code::text);
    PERFORM public.notify(_owner, 'orphan_rejected',
      'أُعيد الملفّ ' || _code_no,
      'السبب مكتوب في مساحة الجهة.',
      '/org', 'orphan', _id);
  END IF;

  PERFORM public.write_audit('orphan.' || _decision, 'orphan', _id,
    jsonb_build_object('from', _prev, 'to', _decision, 'code', _code, 'reason', _reason));
END $function$;

CREATE OR REPLACE FUNCTION public.review_orphan_edit(_orphan uuid, _decision text, _note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _p public.orphan_pending_edits; _apply JSONB := '{}'; _needs INTEGER;
        _consent public.photo_consent_state; _owner UUID; _code TEXT;
        _written CONSTANT BOOLEAN := btrim(COALESCE(_note, '')) <> '';
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'نشر التعديل قرارٌ للإدارة وحدها' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'القرار إمّا قبولٌ أو رفض' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO _p FROM public.orphan_pending_edits WHERE orphan_id = _orphan FOR UPDATE;
  SELECT count(*) INTO _needs FROM public.orphan_needs
   WHERE orphan_id = _orphan AND NOT text_reviewed;
  IF _p.orphan_id IS NULL AND _needs = 0 THEN
    RAISE EXCEPTION 'لا تعديلَ ينتظر في هذا الملفّ' USING ERRCODE = 'no_data_found';
  END IF;

  SELECT o.photo_consent, o.code, c.owner_id INTO _consent, _code, _owner
    FROM public.orphans o LEFT JOIN public.care_organizations c ON c.id = o.org_id
   WHERE o.id = _orphan;

  IF _decision = 'approved' THEN
    _apply := COALESCE(_p.changes, '{}'::jsonb);
    -- صورةٌ سُحبت موافقتها بعد أن أُمسكت لا تُنشر.
    IF _apply ? 'photo_url' AND _consent NOT IN ('granted', 'face_hidden') THEN
      _apply := _apply - 'photo_url';
    END IF;
    IF _apply <> '{}'::jsonb THEN
      UPDATE public.orphans o SET
        display_name = r.display_name, story = r.story, city = r.city, region = r.region,
        country = r.country, birth_date = r.birth_date, gender = r.gender,
        education_stage = r.education_stage, photo_url = r.photo_url, updated_at = now()
        FROM (SELECT (jsonb_populate_record(x, _apply)).*
                FROM public.orphans x WHERE x.id = _orphan) r
       WHERE o.id = _orphan;
    END IF;
    UPDATE public.orphan_needs SET text_reviewed = true
     WHERE orphan_id = _orphan AND NOT text_reviewed;
  ELSE
    -- النصّ المرفوض لا يُنشر: يبقى البند بفئته ومبلغه وعنوانٍ محايد.
    UPDATE public.orphan_needs SET title = 'بند', notes = NULL, text_reviewed = true
     WHERE orphan_id = _orphan AND NOT text_reviewed;
  END IF;

  DELETE FROM public.orphan_pending_edits WHERE orphan_id = _orphan;

  PERFORM public.write_audit('orphan.edit_' || _decision, 'orphan', _orphan,
    jsonb_build_object('fields', (SELECT jsonb_agg(k ORDER BY k)
                                    FROM jsonb_object_keys(COALESCE(_p.changes, '{}'::jsonb)) k),
                       'applied', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(_apply) k),
                       'needs', _needs, 'note', NULLIF(btrim(COALESCE(_note, '')), '')));
  IF _owner IS NOT NULL THEN
    PERFORM public.notify(_owner, 'other',
      CASE WHEN _decision = 'approved' THEN 'نُشر تعديل الملفّ ' ELSE 'لم يُنشر تعديل الملفّ ' END
        || COALESCE(_code, ''),
      CASE WHEN _decision = 'approved' THEN 'راجعت الإدارة التعديل ونشرته.'
           ELSE 'راجعت الإدارة التعديل ولم تنشره، وبقي الملفّ كما كان.' END
        || CASE WHEN _written THEN ' وملاحظتها مكتوبة في مساحة الجهة.' ELSE '' END,
      '/org', 'orphan', _orphan);
  END IF;

  RETURN jsonb_build_object('decision', _decision, 'applied',
    (SELECT COALESCE(jsonb_agg(k ORDER BY k), '[]'::jsonb) FROM jsonb_object_keys(_apply) k),
    'needs', _needs);
END $function$;

CREATE OR REPLACE FUNCTION public.review_progress_report(_id uuid, _decision text, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _orphan UUID; _period TEXT; _month TEXT; _sponsor UUID; _org_owner UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'review_progress_report: not authorised' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'review_progress_report: unknown decision %', _decision USING ERRCODE = '22023';
  END IF;
  IF _decision = 'rejected' AND btrim(COALESCE(_note, '')) = '' THEN
    RAISE EXCEPTION 'review_progress_report: rejection requires a note' USING ERRCODE = '22023';
  END IF;

  UPDATE public.progress_reports SET
    status = _decision::public.report_status,
    review_note = _note,
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    published_at = CASE WHEN _decision = 'approved' THEN now() ELSE NULL END,
    updated_at = now()
  WHERE id = _id
  RETURNING orphan_id, period INTO _orphan, _period;

  IF _orphan IS NULL THEN
    RAISE EXCEPTION 'review_progress_report: no report %', _id USING ERRCODE = 'P0002';
  END IF;

  -- الفترة نصٌّ تكتبه الجهة: لا تدخل الإشعار إلا شهراً مكتوباً كما تكتبه الشاشة.
  _month := CASE WHEN _period ~ '^\d{4}-(0[1-9]|1[0-2])$' THEN ' ' || _period ELSE '' END;

  IF _decision = 'approved' THEN
    PERFORM public.write_timeline(_orphan, 'report.published', _period);
    FOR _sponsor IN SELECT public.orphan_sponsor_ids(_orphan) LOOP
      PERFORM public.notify(
        _sponsor, 'report_published',
        'تقرير جديد عن طفل تكفله',
        'نُشر تقرير' || _month || '. تقرؤه في صفحة الكفالة.',
        COALESCE('/sponsorships/' || (SELECT s.id FROM public.sponsorships s
                   WHERE s.orphan_id = _orphan AND s.sponsor_id = _sponsor
                   ORDER BY (s.status IN ('active', 'paused')) DESC, s.created_at DESC LIMIT 1), '/dashboard'), 'progress_report', _id);
    END LOOP;
  ELSE
    PERFORM public.write_timeline(_orphan, 'report.rejected', _period);
    SELECT co.owner_id INTO _org_owner
      FROM public.orphans o JOIN public.care_organizations co ON co.id = o.org_id
     WHERE o.id = _orphan;
    PERFORM public.notify(
      _org_owner, 'report_rejected',
      'أُعيد تقرير' || _month,
      'السبب مكتوب في مساحة الجهة.',
      '/org', 'progress_report', _id);
  END IF;

  PERFORM public.write_audit('report.' || _decision, 'progress_report', _id,
    jsonb_build_object('orphan_id', _orphan, 'period', _period, 'note', _note));
END $function$;

-- وقرار الجهة نفسها كذلك: سبب الردّ أو الإيقاف قد يذكر طفلاً، وصفحتها تعرضه من سجلّ تحقّقها.
DO $patch$
DECLARE _fn CONSTANT regprocedure := 'public.review_organization(uuid,text,text)'; _def TEXT := pg_get_functiondef(_fn);
        _old CONSTANT TEXT := $a$ELSE COALESCE(_reason, 'يُرجى التواصل مع الإدارة.') END,$a$;
BEGIN
  IF (length(_def) - length(replace(_def, _old, ''))) <> length(_old) THEN
    RAISE EXCEPTION '%: السطر المقصود لم يوجد مرّةً واحدة', _fn;
  END IF;
  EXECUTE replace(_def, _old, $b$WHEN EXISTS (SELECT 1 FROM public.care_org_kyc WHERE org_id = _id)
           THEN 'السبب مكتوب في مساحة الجهة.' ELSE 'يُرجى التواصل مع الإدارة.' END,$b$);
END $patch$;

-- لا ينادي هذه أحدٌ بعد اليوم. تبقى لأنّ `types.ts` المولَّد يذكرها؛ والمسح في
-- `notices-no-child-name-verification.sql` يردّ كلّ إشعارٍ يعود إليها.
COMMENT ON FUNCTION public.sponsorship_child_name(uuid) IS
  'غير مستعملة: لا يدخل اسم طفلٍ إشعاراً. للجهة والإدارة sponsorship_file_code.';
